"""Math handler
- Solves arithmetic, linear and quadratic equations locally (exact, free, instant)
- Higher-degree single-variable equations: numeric roots
- Anything else (word problems, calculus, photos): Gemini
"""
import math
import re
from functools import reduce

from ..ai import ask_ai, has_ai, to_api_messages
from ..prompts import SYSTEM_PROMPTS
from ..jsnum import NAN, INF, is_finite, is_integer, js_round, js_str, to_precision

AI = re.ASCII | re.IGNORECASE  # JS-style \b, \d and /i


class ParseError(ValueError):
    pass


# ---------- JS-style math (no exceptions: Infinity / NaN instead) ----------
def _div(a, b):
    if b == 0:
        if a == 0 or math.isnan(a):
            return NAN
        return math.copysign(INF, a) * math.copysign(1.0, b)
    return a / b


def _pow(a, b):
    if math.isnan(b):
        return NAN
    if b == 0:
        return 1.0
    if math.isnan(a):
        return NAN
    if abs(a) == 1 and math.isinf(b):
        return NAN  # JS: 1 ** Infinity is NaN
    try:
        return math.pow(a, b)
    except OverflowError:
        odd = is_integer(b) and abs(b) < 2**53 and int(b) % 2 == 1
        return -INF if (a < 0 and odd) else INF
    except ValueError:
        if a == 0:  # 0 ** negative
            odd = is_integer(b) and int(b) % 2 == 1
            return -INF if (odd and math.copysign(1.0, a) < 0) else INF
        return NAN  # negative base, fractional power


def _sqrt(x):
    return math.sqrt(x) if x >= 0 else NAN


def _log_with(fn):
    def f(x):
        if x > 0:
            return fn(x)
        return -INF if x == 0 else NAN
    return f


def _exp(x):
    try:
        return math.exp(x)
    except OverflowError:
        return INF


def _finite_only(fn):
    return lambda x: fn(x) if math.isfinite(x) else NAN


FUNCS = {
    "sqrt": _sqrt,
    "sin": _finite_only(math.sin),
    "cos": _finite_only(math.cos),
    "tan": _finite_only(math.tan),
    "abs": abs,
    "ln": _log_with(math.log),
    "log": _log_with(math.log10),
    "exp": _exp,
}
CONSTS = {"pi": math.pi, "π": math.pi, "e": math.e}


# ---------- Tokenizer + parser (no eval) ----------
def normalize(s):
    s = re.sub(r"[−–—]", "-", s)
    s = re.sub(r"[×·]", "*", s)
    return s.replace("÷", "/").replace("²", "^2").replace("³", "^3").replace("√", "sqrt").replace("**", "^")


def tokenize(src):
    tokens = []
    i = 0
    while i < len(src):
        ch = src[i]
        if ch.isspace():
            i += 1
            continue
        if ch in "0123456789.":
            m = re.match(r"[0-9]*\.?[0-9]+(?:e[+-]?[0-9]+)?", src[i:], re.I) or re.match(r"[0-9]+\.?", src[i:])
            if not m:
                raise ParseError(f'Bad number at "{src[i:]}"')
            tokens.append({"t": "num", "v": float(m.group(0))})
            i += len(m.group(0))
        elif re.match(r"[a-zπ]", ch, re.I):
            word = re.match(r"[a-zπ]+", src[i:], re.I).group(0).lower()
            # Known names stay whole; otherwise split "xy" into x*y.
            if word in FUNCS or word in CONSTS:
                tokens.append({"t": "id", "v": word})
                i += len(word)
            else:
                tokens.append({"t": "id", "v": word[0]})
                i += 1
        elif ch in "+-*/^()=!°":
            tokens.append({"t": ch})
            i += 1
        else:
            raise ParseError(f'Unexpected character "{ch}"')
    return tokens


def parse(src):
    """Parse into an AST: {k: "num"|"var"|"neg"|"bin"|"fn"|"fact", ...}. Returns [lhs] or [lhs, rhs]."""
    tokens = tokenize(normalize(src))
    p = 0

    def peek():
        return tokens[p]["t"] if p < len(tokens) else None

    def take():
        nonlocal p
        tk = tokens[p] if p < len(tokens) else None
        p += 1
        return tk

    def eat(t):
        if peek() != t:
            raise ParseError(f'Expected "{t}"')
        return take()

    def starts_factor(t):
        return t in ("num", "id", "(")

    def expr():
        left = term()
        while peek() in ("+", "-"):
            op = take()["t"]
            left = {"k": "bin", "op": op, "a": left, "b": term()}
        return left

    def term():
        left = unary()
        while True:
            if peek() in ("*", "/"):
                op = take()["t"]
                left = {"k": "bin", "op": op, "a": left, "b": unary()}
            elif starts_factor(peek()):
                left = {"k": "bin", "op": "*", "a": left, "b": power()}  # implicit: 2x, 3(x+1)
            else:
                return left

    def unary():
        if peek() == "-":
            take()
            return {"k": "neg", "a": unary()}
        if peek() == "+":
            take()
            return unary()
        return power()

    def power():
        base = primary()
        # Postfix: 5! (factorial) and 30° (degrees → radians)
        while peek() in ("!", "°"):
            if take()["t"] == "!":
                base = {"k": "fact", "a": base}
            else:
                base = {"k": "bin", "op": "*", "a": base, "b": {"k": "num", "v": math.pi / 180}}
        if peek() == "^":
            take()
            return {"k": "bin", "op": "^", "a": base, "b": unary()}
        return base

    def primary():
        tk = take()
        if not tk:
            raise ParseError("Unexpected end of expression")
        if tk["t"] == "num":
            return {"k": "num", "v": tk["v"]}
        if tk["t"] == "(":
            e = expr()
            eat(")")
            return e
        if tk["t"] == "id":
            if tk["v"] in FUNCS:
                if peek() == "(":
                    take()
                    arg = expr()
                    eat(")")
                else:
                    arg = power()  # √16, sqrt 2
                return {"k": "fn", "f": tk["v"], "a": arg}
            if tk["v"] in CONSTS:
                return {"k": "num", "v": CONSTS[tk["v"]]}
            return {"k": "var", "v": tk["v"]}
        raise ParseError(f'Unexpected "{tk["t"]}"')

    sides = [expr()]
    if peek() == "=":
        take()
        sides.append(expr())
    if p < len(tokens):
        raise ParseError(f'Unexpected "{tokens[p]["t"]}"')
    return sides


def variables(node, out=None):
    """Variable names in the order they appear (an ordered set)."""
    if out is None:
        out = {}
    if node["k"] == "var":
        out[node["v"]] = True
    for c in (node.get("a"), node.get("b")):
        if c:
            variables(c, out)
    return out


def factorial(n):
    if not is_integer(n) or n < 0 or n > 170:
        return NAN
    r = 1.0
    for i in range(2, int(n) + 1):
        r *= i
    return r


_BIN = {
    "+": lambda a, b: a + b,
    "-": lambda a, b: a - b,
    "*": lambda a, b: a * b,
    "/": _div,
    "^": _pow,
}


def compile_node(node):
    """Turn an AST into a fast Python function of x."""
    k = node["k"]
    if k == "num":
        v = float(node["v"])
        return lambda x: v
    if k == "var":
        return lambda x: x
    if k == "neg":
        f = compile_node(node["a"])
        return lambda x: -f(x)
    if k == "fn":
        g, f = FUNCS[node["f"]], compile_node(node["a"])
        return lambda x: g(f(x))
    if k == "fact":
        f = compile_node(node["a"])
        return lambda x: factorial(f(x))
    op, fa, fb = _BIN[node["op"]], compile_node(node["a"]), compile_node(node["b"])
    return lambda x: op(fa(x), fb(x))


def evaluate(node, x):
    return compile_node(node)(float(x))


# ---------- Number formatting ----------
def near(a, b, eps=1e-9):
    return abs(a - b) <= eps * max(1, abs(a), abs(b))


def fmt(v):
    if not is_finite(v):
        return "undefined" if math.isnan(v) else ("∞" if v > 0 else "-∞")
    if near(v, js_round(v)):
        return js_str(js_round(v))
    for d in range(2, 101):
        n = js_round(v * d)
        if near(v, n / d, 1e-10):
            return f"{js_str(n)}/{d}"
    return js_str(to_precision(v, 10))


def fmt_poly(a, b, c, v="x"):
    terms = []

    def add(coef, pw):
        if near(coef, 0):
            return
        sign = "-" if coef < 0 else "+"
        ab = abs(coef)
        if pw == 0:
            k = fmt(ab)
        elif near(ab, 1):
            k = ""
        elif "/" in fmt(ab):
            k = f"({fmt(ab)})"
        else:
            k = fmt(ab)
        body = k if pw == 0 else f"{k}{v}" if pw == 1 else f"{k}{v}²"
        terms.append((sign, body))

    add(a, 2)
    add(b, 1)
    add(c, 0)
    if not terms:
        return "0"
    return "".join(
        (("-" if s == "-" else "") + body) if i == 0 else f" {s} {body}" for i, (s, body) in enumerate(terms)
    )


# ---------- Pull the math out of a sentence ----------
def words_to_symbols(text):
    """Turn everyday wording into symbols: "15% of 80", "5 plus 3", "9 squared", "1,000", "2 + 2 = ?"."""
    t = re.sub(r"(\d),(?=\d{3}(?!\d))", r"\1", text, flags=re.ASCII)  # 1,000 → 1000
    t = re.sub(r"(\d+(?:\.\d+)?)\s*%\s*of\s+", r"(\1/100)*", t, flags=AI)
    t = re.sub(r"(\d+(?:\.\d+)?)\s*%", r"(\1/100)", t, flags=re.ASCII)
    t = re.sub(r"\s*\bto the power of\b\s*", "^", t, flags=AI)
    t = re.sub(r"\bdivided by\b", "/", t, flags=AI)
    t = re.sub(r"\b(multiplied by|times)\b", "*", t, flags=AI)
    t = re.sub(r"\bplus\b", "+", t, flags=AI)
    t = re.sub(r"\bminus\b", "-", t, flags=AI)
    t = re.sub(r"\s*\bsquared\b", "^2", t, flags=AI)
    t = re.sub(r"\s*\bcubed\b", "^3", t, flags=AI)
    t = re.sub(r"\s*\b(degrees?|deg)\b", "°", t, flags=AI)
    t = re.sub(r"\s*=\s*\?", " ", t)  # "2 + 2 = ?"
    t = re.sub(r"\s*=\s*\Z", "", t)
    t = re.sub(r"sqrt|square root of", "√", t, flags=re.I)
    return t


def _mathy(w):
    return bool(
        w
        and re.fullmatch(r"[0-9+\-−*/^().=²³×÷√π°!a-z]+", w, re.I)
        and (re.search(r"[0-9+\-−*/^()=²³×÷√π]", w) or re.fullmatch(r"[a-z]", w, re.I))
        and not re.search(r"[a-z]{2,}", re.sub(r"pi|sin|cos|tan|abs|ln|log|exp", "", w, flags=re.I), re.I)
    )


def _is_letter(w):
    return bool(w and re.fullmatch(r"[a-z]", w, re.I))


def extract_math(text):
    words = [
        re.sub(r"[.,?:;]+$", "", re.sub(r"(?<![0-9])!+$", "", w))
        for w in re.split(r"\s+", words_to_symbols(text))
    ]
    runs, cur = [], []
    for w in words + [""]:
        if _mathy(w):
            cur.append(w)
        else:
            if cur:
                runs.append(cur)
            cur = []
    runs.sort(key=lambda r: -len(" ".join(r)))
    for run in runs:
        # Drop lone letters at the edges ("for x: 3x + 2 = 11", "is a 5").
        while len(run) > 1 and _is_letter(run[0]) and not re.match(r"[=+\-*/^)]", run[1]):
            run = run[1:]
        while run and _is_letter(run[-1]) and not (len(run) >= 2 and re.search(r"[=+\-*/^]$", run[-2])):
            run = run[:-1]
        for length in range(len(run), 0, -1):
            for i in range(0, len(run) - length + 1):
                cand = " ".join(run[i : i + length])
                if not re.search(r"[0-9]", cand):
                    continue
                try:
                    sides = parse(cand)
                    vs = dict(variables(sides[0]))
                    if len(sides) > 1:
                        vs.update(variables(sides[1]))
                    if len(sides) == 1 and not vs and re.search(r"[+\-*/^√()!°]", re.sub(r"^-", "", normalize(cand))):
                        return cand
                    if len(sides) == 2 and len(vs) == 1:
                        return cand
                except Exception:
                    pass  # try a shorter slice
    return None


# ---------- Solvers ----------
def nice_answer(value, src):
    """The answer as people expect it: decimals in → decimals out, otherwise a fraction plus its decimal."""
    if math.isinf(value):
        return "undefined (you can't divide by zero)"
    if math.isnan(value):
        return "undefined — not a real number"
    f = fmt(value)
    if "/" not in f:
        return f
    dec = js_str(to_precision(value, 10))
    den = int(f.split("/")[1])
    terminates = False
    if den % 2 == 0 or den % 5 == 0:
        d = den
        for k in (2, 5):
            while d % k == 0:
                d //= k
        terminates = d == 1
    if re.search(r"[0-9]\.[0-9]", src) and terminates:
        return dec
    return f"{f} = {dec}" if terminates else f"{f} ≈ {dec}"


def solve_arithmetic(src, ast):
    value = evaluate(ast, 0)
    return {
        "kind": "arithmetic",
        "problem": src,
        "answer": nice_answer(value, src),
        "steps": [
            "Evaluate using order of operations (parentheses → powers → × ÷ → + −).",
            f"{src} = **{nice_answer(value, src)}**",
        ],
    }


def ratio(x):
    """A rational number as (numerator, denominator), or None if it isn't a simple fraction."""
    for d in range(1, 1001):
        if near(x * d, js_round(x * d), 1e-9):
            return (int(js_round(x * d)), d)
    return None


def split_root(n):
    """√n = k√m with m square-free."""
    k, m, f = 1, n, 2
    while f * f <= m:
        while m % (f * f) == 0:
            m //= f * f
            k *= f
        f += 1
    return k, m


def exact_quadratic(a, b, c):
    """Exact roots of ax² + bx + c = 0 for rational a, b, c, e.g. "1 ± √2" or "-1/2 ± (√3/2)i".
    Returns None when the roots are whole numbers/fractions or the coefficients aren't rational."""
    rs = [ratio(v) for v in (a, b, c)]
    if any(r is None for r in rs):
        return None
    L = reduce(lambda l, r: l * r[1] // math.gcd(l, r[1]), rs, 1)
    A, B, C = (n * L // d for n, d in rs)
    if A < 0:
        A, B, C = -A, -B, -C
    D = B * B - 4 * A * C
    if abs(D) > 2**53 - 1 or D == 0:
        return None
    k, m = split_root(abs(D))
    if m == 1 and D > 0:
        return None  # perfect square: roots are plain fractions
    den = 2 * A

    def radical(coef, d):
        g = math.gcd(coef, d)
        cc, dd = coef // g, d // g
        body = str(cc) if m == 1 else f"{'' if cc == 1 else cc}√{m}"
        if dd == 1:
            return body
        return f"{cc}/{dd}" if m == 1 else f"{body}/{dd}"

    real = -B / den
    re_str = "" if near(real, 0) else f"{fmt(real)} "
    if D > 0:
        g = math.gcd(math.gcd(B, k), den)
        b2, k2, d2 = -B // g, k // g, den // g
        rad = f"{'' if k2 == 1 else k2}√{m}"
        if d2 == 1:
            return f"±{rad}" if b2 == 0 else f"{b2} ± {rad}"
        return f"±{rad}/{d2}" if b2 == 0 else f"({b2} ± {rad})/{d2}"
    im = radical(k, den)
    im_str = "i" if im == "1" else f"({im})i" if re.search(r"[√/]", im) else f"{im}i"
    return f"{re_str}± {im_str}" if re_str else f"±{im_str}"


def solve_equation(src, sides, v):
    lhs_f, rhs_f = compile_node(sides[0]), compile_node(sides[1])

    def f(x):
        x = float(x)
        return lhs_f(x) - rhs_f(x)

    # Fit f to a quadratic from 3 points, then check it really is one at other points.
    f0, f1, fm1 = f(0), f(1), f(-1)
    a, b, c = (f1 + fm1) / 2 - f0, (f1 - fm1) / 2, f0
    is_poly2 = all(near(f(x), a * x * x + b * x + c, 1e-7) for x in (2, -3, 5, 0.5, 7))

    if is_poly2 and not near(a, 0):
        D = b * b - 4 * a * c
        steps = [
            f"Move everything to one side: **{fmt_poly(a, b, c, v)} = 0**",
            f"This is a quadratic with a = {fmt(a)}, b = {fmt(b)}, c = {fmt(c)}.",
            f"Discriminant: b² − 4ac = ({fmt(b)})² − 4·({fmt(a)})·({fmt(c)}) = **{fmt(D)}**",
        ]
        if D < -1e-12:
            real, im = -b / (2 * a), math.sqrt(-D) / (2 * abs(a))
            complex_ = exact_quadratic(a, b, c) or f"{'' if near(real, 0) else fmt(real) + ' '}± {'' if near(im, 1) else fmt(im)}i"
            steps.append(f"D < 0, so there are no real solutions. Complex roots: {v} = {complex_}")
            return {"kind": "quadratic", "problem": src, "answer": f"{v} = {complex_} (no real solutions)", "roots": [], "steps": steps}
        sq = math.sqrt(max(D, 0))
        r1, r2 = (-b + sq) / (2 * a), (-b - sq) / (2 * a)
        sq_str = fmt(sq) if near(sq, js_round(sq)) else f"√{fmt(D)}"
        steps.append(f"Quadratic formula: {v} = (−b ± √D) / 2a = ({fmt(-b)} ± {sq_str}) / {fmt(2 * a)}")
        roots = [r1] if near(D, 0) else sorted([r1, r2], reverse=True)
        exact = None if near(D, 0) else exact_quadratic(a, b, c)
        if exact:
            steps.append(f"Simplify the square root: {v} = **{exact}**")
        steps.append(
            f"D = 0, so there is one repeated root: {v} = **{fmt(r1)}**"
            if near(D, 0)
            else f"So {v} = **{fmt(roots[0])}** or {v} = **{fmt(roots[1])}**"
        )
        steps.append("Check: " + ", ".join(f"f({fmt(r)}) = {fmt(0 if abs(f(r)) < 1e-9 else f(r))}" for r in roots) + " ✓")
        plain = ", ".join(f"{v} = {fmt(r)}" for r in roots)
        answer = f"{v} = {exact} ({plain.replace(' = ', ' ≈ ')})" if exact else plain
        return {"kind": "quadratic", "problem": src, "answer": answer, "roots": roots, "steps": steps}

    if is_poly2 and not near(b, 0):
        x = -c / b
        move = "" if near(c, 0) else f"{'Subtract' if c > 0 else 'Add'} {fmt(abs(c))} on both sides: {fmt(b)}{v} = {fmt(-c)}. "
        divisor = f"({fmt(b)})" if (b < 0 or "/" in fmt(b)) else fmt(b)
        return {
            "kind": "linear",
            "problem": src,
            "answer": f"{v} = {fmt(x)}",
            "roots": [x],
            "steps": [
                f"Move everything to one side: **{fmt_poly(0, b, c, v)} = 0**",
                f"{move}Divide by {fmt(b)}: {v} = {fmt(-c)} / {divisor}",
                f"{v} = **{fmt(x)}**",
                f"Check: left side − right side = {fmt(0 if abs(f(x)) < 1e-9 else f(x))} ✓",
            ],
        }

    if is_poly2:
        if near(c, 0):
            return {"kind": "identity", "problem": src, "answer": f"true for every {v}", "roots": [],
                    "steps": ["Both sides simplify to the same thing, so every value works."]}
        return {"kind": "contradiction", "problem": src, "answer": "no solution", "roots": [],
                "steps": [f"Everything cancels to {fmt(c)} = 0, which is false, so there is no solution."]}

    # Not a quadratic: scan for sign changes (bisection) and for places where f only touches 0.
    roots = []

    def add(r):
        # Prefer a "nice" value (whole number, simple decimal or fraction) when it fits at least as well.
        cands = [js_round(r), js_round(r * 1e6) / 1e6]
        if ratio(to_precision(r, 9)):
            cands.append(to_precision(r, 9))
        for cand in cands:
            fc = f(cand)
            if is_finite(fc) and abs(fc) <= abs(f(r)):
                r = cand
                break
        if not any(near(q, r, 1e-6) for q in roots):
            roots.append(r)

    def scan(lo, hi, steps):
        h = (hi - lo) / steps
        x0, y0, y_prev = float(lo), f(lo), NAN
        if abs(y0) < 1e-12:
            add(float(lo))
        for i in range(1, steps + 1):
            x1 = lo + i * h  # index-based, so whole numbers are hit exactly
            y1 = f(x1)
            if is_finite(y0) and is_finite(y1):
                if abs(y1) < 1e-12:
                    add(x1)
                elif y0 * y1 < 0:
                    lo_, hi_ = x0, x1
                    for _ in range(100):
                        mid = (lo_ + hi_) / 2
                        if f(lo_) * f(mid) <= 0:
                            hi_ = mid
                        else:
                            lo_ = mid
                    r = (lo_ + hi_) / 2
                    if abs(f(r)) < 1e-6:
                        add(r)  # a real root, not a jump like 1/x at 0
                elif is_finite(y_prev) and abs(y0) <= abs(y_prev) and abs(y0) <= abs(y1) and abs(y0) < 1e-3:
                    # |f| dips toward 0 without crossing (a double root like (x-1)⁴): zoom in on the lowest point.
                    lo_, hi_ = x0 - h, x1
                    for _ in range(200):
                        m1, m2 = lo_ + (hi_ - lo_) / 3, hi_ - (hi_ - lo_) / 3
                        if abs(f(m1)) < abs(f(m2)):
                            hi_ = m2
                        else:
                            lo_ = m1
                    r = (lo_ + hi_) / 2
                    if abs(f(r)) < 1e-10:
                        add(r)
            y_prev, x0, y0 = y0, x1, y1

    MAX_SHOWN = 12  # periodic equations like sin(x) = 0.5 have endless solutions
    scan(-100, 100, 20000)
    repeating = len(roots) > MAX_SHOWN
    # Look further out (up to ±1,000,000) unless the solutions already repeat in a pattern.
    if not repeating:
        mag = 100
        while mag < 1e6:
            scan(mag, mag * 10, 9000)
            scan(-mag * 10, -mag, 9000)
            mag *= 10
    roots.sort()
    shown = sorted(sorted(roots, key=abs)[:MAX_SHOWN]) if len(roots) > MAX_SHOWN else roots
    if repeating:
        more = f", … (the solutions keep repeating in a pattern; these are the {MAX_SHOWN} closest to 0)"
    elif len(roots) > MAX_SHOWN:
        more = f", … ({len(roots)} solutions; these are the {MAX_SHOWN} closest to 0)"
    else:
        more = ""

    def show(r):
        if is_integer(r) or (ratio(r) and len(fmt(r)) < 8):
            return f"{v} = {fmt(r)}"
        return f"{v} ≈ {js_str(to_precision(r, 10))}"

    search = f"−100 ≤ {v} ≤ 100" if repeating else f"−1,000,000 ≤ {v} ≤ 1,000,000"
    steps = [
        f"This isn't a linear or quadratic equation, so solve f({v}) = left − right = 0 numerically.",
        f"Search {search} for places where f changes sign or touches 0, then zoom in on each one.",
        ("Real solutions: " + ", ".join(f"**{re.split(r' [=≈] ', show(r))[1]}**" for r in shown) + more)
        if roots
        else "f never reaches 0 there, so there is no real solution.",
    ]
    if roots:
        checks = ", ".join(
            f"f({js_str(to_precision(r, 6))}) = {'0' if abs(f(r)) < 1e-9 else js_str(to_precision(f(r), 3))}" for r in shown[:6]
        )
        steps.append(f"Check: {checks} ✓")
    return {
        "kind": "numeric",
        "problem": src,
        "answer": (", ".join(show(r) for r in shown) + more) if roots else "no real solution",
        "roots": roots,
        "steps": steps,
    }


def solve_locally(text):
    """Try to solve locally. Returns None if the problem isn't something we can do exactly."""
    src = extract_math(text)
    if not src:
        return None
    sides = parse(src)
    if len(sides) == 1:
        return solve_arithmetic(src, sides[0])
    vs = dict(variables(sides[0]))
    vs.update(variables(sides[1]))
    return solve_equation(src, sides, next(iter(vs)))


def to_markdown(sol):
    lines = [f"### Solving: `{sol['problem']}`", ""]
    lines += [f"{i + 1}. {s}" for i, s in enumerate(sol["steps"])]
    lines += ["", f"**Final answer:** {sol['answer']}"]
    return "\n".join(lines)


# ---------- Handler ----------
def handle_math(prompt="", images=None, history=None, effort=None, on_text=None, **_):
    # Photos and word problems need Gemini; plain equations we solve exactly ourselves.
    local = None
    if not images:
        try:
            local = solve_locally(prompt)
        except Exception:
            local = None
    if local:
        markdown = to_markdown(local)
        if on_text:
            on_text(markdown)
        return {"type": "math", "source": "local", "answer": local["answer"], "solution": local, "markdown": markdown}
    if has_ai():
        text = ask_ai(SYSTEM_PROMPTS["math"], to_api_messages(history, prompt, images), effort, on_text)["text"]
        return {"type": "math", "source": "ai", "answer": None, "markdown": text}
    markdown = "I can solve arithmetic and equations like `2x² + 5x − 3 = 0` offline. Word problems, calculus and photos aren't supported offline."
    if on_text:
        on_text(markdown)
    return {"type": "math", "source": "offline", "answer": None, "markdown": markdown}
