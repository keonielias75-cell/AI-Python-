/* =========================================================
   Lumen AI — offline brain (works without an API key)
   - detectMode(): decides if a request is math, drawing, code or general
   - Math: arithmetic with steps, linear & quadratic equations, numeric roots
   - Drawing: builds an SVG scene from the words in the request
   - Code: ready-made runnable programs, or runs code the user pastes
   ========================================================= */
(function () {
  "use strict";

  /* =========================================================
     Mode detection
     ========================================================= */
  const IMAGE_RE = /\b(draw|drawing|drawl|paint|painting|sketch|illustrat\w*|picture|image|art of|artwork|wallpaper|scene of)\b/i;
  const CODE_RE = /```|\b(code|coding|program|programming|function|script|website|web ?site|web ?page|landing page|homepage|portfolio|web ?app|app|apps|application|html|css|javascript|typescript|python|java|react|node|bug|debug|algorithm|calculator app|to-?do|fizzbuzz|fibonacci|palindrome|game)\b|c\+\+/i;
  const MATH_WORDS = /\b(solve|equation|calculate|compute|evaluate|simplify|math|algebra|percent|square root|sqrt|quadratic|what is \d|how much is)\b/i;

  function detectMode(text) {
    if (IMAGE_RE.test(text) && !/\b(code|html|svg code)\b/i.test(text)) return "image";
    if (CODE_RE.test(text)) return "code";
    if (MATH_WORDS.test(text) || findMath(text)) return "homework";
    return "general";
  }

  /* =========================================================
     Math: tokenizer, parser, evaluator, LaTeX printer
     ========================================================= */
  const FUNCS = {
    sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, exp: Math.exp, ln: Math.log, log: Math.log10,
    floor: Math.floor, ceil: Math.ceil, round: Math.round,
    sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  };
  const CONSTS = { pi: Math.PI, e: Math.E };
  const NAMES = Object.keys(FUNCS).concat(Object.keys(CONSTS)).sort((a, b) => b.length - a.length);
  const TRIG = new Set(["sin", "cos", "tan"]);
  const ATRIG = new Set(["asin", "acos", "atan"]);
  const VAR_LETTERS = new Set(["x", "y", "z", "n", "t"]);
  let degrees = false; // trig in degrees when the request mentions ° / degrees
  let fractions = false; // the problem uses "/", so show fractions in the working

  function tokenize(s) {
    const raw = [];
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      if (/[0-9.]/.test(c)) {
        const m = s.slice(i).match(/^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i);
        if (!m) throw new Error("Bad number");
        raw.push({ t: "num", v: parseFloat(m[0]) });
        i += m[0].length;
        continue;
      }
      if (/[a-z]/i.test(c)) {
        const word = s.slice(i).match(/^[a-z]+/i)[0].toLowerCase();
        let j = 0;
        while (j < word.length) {
          const rest = word.slice(j);
          const name = NAMES.find((n) => rest.startsWith(n));
          if (name) { raw.push({ t: FUNCS[name] ? "fn" : "const", v: name }); j += name.length; }
          else { raw.push({ t: "var", v: rest[0] }); j++; }
        }
        i += word.length;
        continue;
      }
      if ("+-*/^()!%".includes(c)) { raw.push({ t: c }); i++; continue; }
      throw new Error("Unexpected character " + c);
    }
    // Implicit multiplication: 2x, 3(4), (1)(2), 2pi, x sqrt(4)
    const out = [];
    for (const tok of raw) {
      const prev = out[out.length - 1];
      if (
        prev &&
        ["num", "var", "const", ")", "!", "%"].includes(prev.t) &&
        ["num", "var", "const", "fn", "("].includes(tok.t) &&
        !(prev.t === "num" && tok.t === "num")
      ) out.push({ t: "*", implicit: true });
      out.push(tok);
    }
    return out;
  }

  function parse(tokens) {
    let i = 0;
    const peek = () => tokens[i];
    const next = () => tokens[i++];
    const is = (t) => peek() && peek().t === t;
    const expect = (t) => { if (!is(t)) throw new Error("Expected " + t); i++; };

    function expr() {
      let n = term();
      while (is("+") || is("-")) n = { k: "bin", op: next().t, l: n, r: term() };
      return n;
    }
    function term() {
      let n = unary();
      while (is("*") || is("/")) {
        const tok = next();
        n = { k: "bin", op: tok.t, l: n, r: unary(), implicit: !!tok.implicit };
      }
      return n;
    }
    function unary() {
      if (is("-")) { next(); const a = unary(); return a.k === "num" ? { k: "num", v: -a.v } : { k: "neg", a }; }
      if (is("+")) { next(); return unary(); }
      return power();
    }
    function power() {
      const base = postfix();
      if (is("^")) { next(); return { k: "bin", op: "^", l: base, r: unary() }; }
      return base;
    }
    function postfix() {
      let n = primary();
      while (is("!") || is("%")) n = { k: next().t === "!" ? "fact" : "pct", a: n };
      return n;
    }
    function primary() {
      const tok = next();
      if (!tok) throw new Error("Unexpected end");
      if (tok.t === "num") return { k: "num", v: tok.v };
      if (tok.t === "var") return { k: "var", v: tok.v };
      if (tok.t === "const") return { k: "const", v: tok.v };
      if (tok.t === "fn") {
        if (is("(")) { next(); const a = expr(); expect(")"); return { k: "fn", v: tok.v, a }; }
        return { k: "fn", v: tok.v, a: power() };
      }
      if (tok.t === "(") { const a = expr(); expect(")"); return { k: "paren", a }; }
      throw new Error("Unexpected " + tok.t);
    }

    const tree = expr();
    if (i < tokens.length) throw new Error("Unexpected " + tokens[i].t);
    return tree;
  }

  function factorial(n) {
    if (n < 0 || !Number.isInteger(n) || n > 170) return NaN;
    let r = 1;
    for (let k = 2; k <= n; k++) r *= k;
    return r;
  }

  function ev(n, x) {
    switch (n.k) {
      case "num": return n.v;
      case "var": return x;
      case "const": return CONSTS[n.v];
      case "paren": return ev(n.a, x);
      case "neg": return -ev(n.a, x);
      case "pct": return ev(n.a, x) / 100;
      case "fact": return factorial(ev(n.a, x));
      case "fn": {
        let a = ev(n.a, x);
        if (degrees && TRIG.has(n.v)) a = (a * Math.PI) / 180;
        let r = FUNCS[n.v](a);
        if (degrees && ATRIG.has(n.v)) r = (r * 180) / Math.PI;
        return r;
      }
      case "bin": {
        const l = ev(n.l, x), r = ev(n.r, x);
        if (n.op === "+") return l + r;
        if (n.op === "-") return l - r;
        if (n.op === "*") return l * r;
        if (n.op === "/") return r === 0 ? NaN : l / r;
        return Math.pow(l, r);
      }
    }
    return NaN;
  }

  function varsOf(n, set = new Set()) {
    if (n.k === "var") set.add(n.v);
    if (n.a) varsOf(n.a, set);
    if (n.l) { varsOf(n.l, set); varsOf(n.r, set); }
    return set;
  }

  /* ---------- Number formatting ---------- */
  function clean(v) {
    if (!isFinite(v)) return v;
    if (Math.abs(v - Math.round(v)) < 1e-9) return Math.round(v) || 0;
    return +v.toPrecision(12);
  }

  function fmtNum(v) {
    if (Number.isNaN(v)) return "\\text{undefined}";
    if (!isFinite(v)) return v > 0 ? "\\infty" : "-\\infty";
    v = clean(v);
    if (Number.isInteger(v) && Math.abs(v) < 1e15) return String(v);
    let s = String(+v.toPrecision(10));
    if (s.includes("e")) {
      const [m, e] = s.split("e");
      s = `${m} \\times 10^{${+e}}`;
    }
    return s;
  }

  function toFrac(v) {
    if (!isFinite(v)) return null;
    const sign = v < 0 ? -1 : 1;
    v = Math.abs(v);
    let h0 = 0, h1 = 1, k0 = 1, k1 = 0, b = v;
    for (let i = 0; i < 20; i++) {
      const a = Math.floor(b);
      [h0, h1] = [h1, a * h1 + h0];
      [k0, k1] = [k1, a * k1 + k0];
      if (k1 > 1000) return null;
      if (Math.abs(v - h1 / k1) < 1e-9) return { p: sign * h1, q: k1 };
      b = 1 / (b - a);
      if (!isFinite(b)) break;
    }
    return null;
  }

  /** Exact-looking value: integer, fraction, or decimal. */
  function valTex(v) {
    v = clean(v);
    if (Number.isInteger(v)) return String(v);
    const f = toFrac(v);
    if (f) return `${f.p < 0 ? "-" : ""}\\frac{${Math.abs(f.p)}}{${f.q}}`;
    return fmtNum(v);
  }

  /** Value with a decimal hint when it's a fraction. */
  function valTexFull(v) {
    const t = valTex(v);
    return t.includes("\\frac") ? `${t} \\approx ${fmtNum(+v.toFixed(6))}` : t;
  }

  const wrap = (t) => `\\left(${t}\\right)`;
  const inner = (n) => (n.k === "paren" ? n.a : n);
  const isNegNum = (n) => n.k === "num" && n.v < 0;

  function tex(n) {
    switch (n.k) {
      case "num": {
        // Results worked out from fractions are shown as fractions (1/3 + 1/6 → 1/2).
        const fr = n.derived && fractions && toFrac(n.v);
        return fr && fr.q > 1 && fr.q <= 100 ? valTex(n.v) : fmtNum(n.v);
      }
      case "var": return n.v;
      case "const": return n.v === "pi" ? "\\pi" : "e";
      case "paren": return wrap(tex(n.a));
      case "neg": return "-" + (n.a.k === "bin" && "+-".includes(n.a.op) ? wrap(tex(n.a)) : tex(n.a));
      case "pct": return tex(n.a) + "\\%";
      case "fact": return (["num", "var", "const", "paren"].includes(n.a.k) && !isNegNum(n.a) ? tex(n.a) : wrap(tex(n.a))) + "!";
      case "fn": {
        const a = tex(inner(n.a));
        const deg = degrees && TRIG.has(n.v) ? "^\\circ" : "";
        if (n.v === "sqrt") return `\\sqrt{${a}}`;
        if (n.v === "cbrt") return `\\sqrt[3]{${a}}`;
        if (n.v === "abs") return `\\left|${a}\\right|`;
        if (n.v === "floor") return `\\lfloor ${a} \\rfloor`;
        if (n.v === "ceil") return `\\lceil ${a} \\rceil`;
        if (n.v === "log") return `\\log_{10}${wrap(a)}`;
        if (n.v === "round") return `\\operatorname{round}${wrap(a)}`;
        if (n.v === "exp") return `e^{${a}}`;
        const name = { asin: "\\arcsin", acos: "\\arccos", atan: "\\arctan" }[n.v] || "\\" + n.v;
        return `${name}${wrap(a + deg)}`;
      }
      case "bin": {
        const side = (c) => (isNegNum(c) ? wrap(tex(c)) : tex(c));
        if (n.op === "+") return `${tex(n.l)} + ${side(n.r)}`;
        if (n.op === "-") return `${tex(n.l)} - ${n.r.k === "bin" && "+-".includes(n.r.op) ? wrap(tex(n.r)) : side(n.r)}`;
        if (n.op === "*") {
          const powOfVar = n.r.k === "bin" && n.r.op === "^" && ["var", "const"].includes(n.r.l.k);
          const juxt = n.implicit && ["num", "var", "const"].includes(n.l.k) && (["var", "const", "fn", "paren"].includes(n.r.k) || powOfVar);
          return juxt ? `${side(n.l)}${tex(n.r)}` : `${side(n.l)} \\times ${side(n.r)}`;
        }
        if (n.op === "/") return `\\frac{${tex(inner(n.l))}}{${tex(inner(n.r))}}`;
        const simpleBase = ["var", "const", "paren"].includes(n.l.k) || (n.l.k === "num" && n.l.v >= 0);
        return `{${simpleBase ? tex(n.l) : wrap(tex(n.l))}}^{${tex(inner(n.r))}}`;
      }
    }
    return "";
  }

  /** One order-of-operations step: evaluate the first sub-expression whose parts are all numbers. */
  function reduceOnce(n) {
    if (n.k === "num") return null;
    if (n.k === "const") return { k: "num", v: CONSTS[n.v] };
    if (n.k === "var") return null;
    const kids = n.k === "bin" ? [n.l, n.r] : [n.a];
    if (kids.every((c) => c.k === "num")) return { k: "num", v: ev(n, 0), derived: true };
    if (n.k === "paren") {
      const a = reduceOnce(n.a);
      return a && a.k === "num" ? a : a ? { ...n, a } : null; // drop brackets around a single number
    }
    if (n.k === "bin") {
      const l = reduceOnce(n.l);
      if (l) return { ...n, l };
      const r = reduceOnce(n.r);
      return r ? { ...n, r } : null;
    }
    const a = reduceOnce(n.a);
    return a ? { ...n, a } : null;
  }

  /* ---------- Pull the math out of a sentence ---------- */
  function prepare(text) {
    let s = " " + text.toLowerCase() + " ";
    degrees = /°|\bdeg(ree)?s?\b/.test(s);
    s = s
      .replace(/°|\bdeg(ree)?s?\b/g, " ")
      .replace(/[×✕✖]/g, "*").replace(/÷/g, "/").replace(/[−–—]/g, "-")
      .replace(/√/g, " sqrt ").replace(/²/g, "^2").replace(/³/g, "^3").replace(/π/g, "pi")
      .replace(/(\d),(?=\d{3}\b)/g, "$1")
      .replace(/'s\b/g, " is")
      .replace(/\bsquare root of\b/g, " sqrt ").replace(/\bcube root of\b/g, " cbrt ")
      .replace(/\bplus\b/g, "+").replace(/\bminus\b/g, "-")
      .replace(/\b(times|multiplied by)\b/g, "*").replace(/\bdivided by\b/g, "/")
      .replace(/\bsquared\b/g, "^2").replace(/\bcubed\b/g, "^3")
      .replace(/\bto the power of\b/g, "^").replace(/\b(equals|is equal to)\b/g, "=")
      .replace(/%\s*of\b/g, "%*")
      .replace(/(\d)\s+x\s+(\d)/g, "$1*$2"); // "3 x 4" means times

    // Split into runs of math. Unknown words and other characters break a run.
    const segments = [];
    let cur = "";
    const flush = () => { if (cur.trim()) segments.push(cur.trim()); cur = ""; };
    const re = /[a-z]+|[0-9.+\-*/^()!%=\s]|./g;
    let m;
    while ((m = re.exec(s))) {
      const tok = m[0];
      if (/^[a-z]+$/.test(tok)) {
        const before = s[m.index - 1] || " ", after = s[m.index + tok.length] || " ";
        const touching = /[0-9.+\-*/^()=]/.test(before) || /[0-9.+\-*/^()=]/.test(after);
        const known = FUNCS[tok] || CONSTS[tok] || (tok.length === 1 && (VAR_LETTERS.has(tok) || touching));
        // also accept letter runs glued to numbers that decompose into names/vars, e.g. "sqrtx"
        if (known) cur += tok;
        else flush();
      } else if (/[0-9.+\-*/^()!%=\s]/.test(tok)) cur += tok;
      else flush();
    }
    flush();
    return segments;
  }

  function findMath(text) {
    const segs = prepare(text)
      .map((s) => s.replace(/^[=+*/^%\s]+|[=+\-*/^\s]+$/g, "").trim())
      .filter((s) => /\d/.test(s))
      .sort((a, b) => b.length - a.length);
    for (const seg of segs) {
      const parts = seg.split("=");
      if (parts.length > 2) continue;
      try {
        const L = parse(tokenize(parts[0]));
        const R = parts.length === 2 ? parse(tokenize(parts[1])) : null;
        // A lone number ("I'm 15") isn't a math problem.
        if (!R && L.k === "num" && !/[+\-*/^]/.test(seg)) continue;
        return { L, R, src: seg };
      } catch { /* try the next segment */ }
    }
    return null;
  }

  /* ---------- Polynomial helpers ---------- */
  function asQuadratic(f) {
    const c = f(0), f1 = f(1), fm = f(-1);
    if (![c, f1, fm].every(isFinite)) return null;
    const a = (f1 + fm) / 2 - c, b = (f1 - fm) / 2;
    for (const x of [2, -3, 0.5, 7]) {
      const y = f(x), p = a * x * x + b * x + c;
      if (!isFinite(y) || Math.abs(y - p) > 1e-7 * Math.max(1, Math.abs(y))) return null;
    }
    return { a: clean(a), b: clean(b), c: clean(c) };
  }

  function polyTex(a, b, c, v) {
    const terms = [];
    const coef = (k) => (k === 1 ? "" : k === -1 ? "-" : valTex(k));
    if (a) terms.push(`${coef(a)}${v}^2`);
    if (b) terms.push(`${coef(b)}${v}`);
    if (c || !terms.length) terms.push(valTex(c));
    return terms.join(" + ").replace(/\+ -/g, "- ");
  }

  const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));

  function simplifySqrt(n) {
    let k = 1, m = n;
    for (let d = 2; d * d <= m; d++) while (m % (d * d) === 0) { m /= d * d; k *= d; }
    return { k, m };
  }

  /**
   * Real roots of f, searched from −1,000,000 to 1,000,000.
   * Finds sign changes (bisection) and roots that only touch 0, like (x − 1)⁴.
   * Returns { roots (closest to 0 first, at most 10), repeating, total }.
   */
  const MAX_ROOTS = 10;
  function numericRoots(f) {
    const roots = [];
    const push = (r) => {
      r = clean(r);
      for (const cand of [Math.round(r), Math.round(r * 1e6) / 1e6]) {
        if (isFinite(f(cand)) && Math.abs(f(cand)) <= Math.abs(f(r))) { r = cand; break; }
      }
      if (!roots.some((q) => Math.abs(q - r) < 1e-6 * Math.max(1, Math.abs(r)))) roots.push(r);
    };
    const scan = (lo, hi, steps) => {
      const h = (hi - lo) / steps;
      let px = lo, py = f(lo), ppy = NaN;
      if (isFinite(py) && Math.abs(py) < 1e-12) push(lo);
      for (let i = 1; i <= steps && roots.length < 2000; i++) {
        const x = lo + i * h, y = f(x); // index-based, so whole numbers are hit exactly
        if (isFinite(y) && Math.abs(y) < 1e-12) push(x);
        else if (isFinite(py) && isFinite(y) && Math.sign(py) !== Math.sign(y) && py !== 0) {
          let a = px, b = x, fa = py;
          for (let k = 0; k < 100; k++) {
            const mid = (a + b) / 2, fm = f(mid);
            if (Math.sign(fm) === Math.sign(fa)) { a = mid; fa = fm; } else b = mid;
          }
          const r = (a + b) / 2;
          if (Math.abs(f(r)) < 1e-6) push(r); // skips jumps across asymptotes
        } else if (isFinite(ppy) && isFinite(py) && isFinite(y) && Math.abs(py) <= Math.abs(ppy) && Math.abs(py) <= Math.abs(y) && Math.abs(py) < 1e-3) {
          // |f| dips toward 0 without crossing: zoom in on the lowest point.
          let a = px - h, b = x;
          for (let k = 0; k < 200; k++) {
            const m1 = a + (b - a) / 3, m2 = b - (b - a) / 3;
            Math.abs(f(m1)) < Math.abs(f(m2)) ? (b = m2) : (a = m1);
          }
          const r = (a + b) / 2;
          if (Math.abs(f(r)) < 1e-10) push(r);
        }
        ppy = py; px = x; py = y;
      }
    };
    scan(-100, 100, 40000);
    const repeating = roots.length > MAX_ROOTS; // e.g. sin(x) = 0.5: endless solutions
    if (!repeating) for (let mag = 100; mag < 1e6; mag *= 10) { scan(mag, mag * 10, 9000); scan(-mag * 10, -mag, 9000); }
    const total = roots.length;
    const shown = [...roots].sort((p, q) => Math.abs(p) - Math.abs(q)).slice(0, MAX_ROOTS).sort((p, q) => p - q);
    return { roots: shown, repeating, total };
  }

  /* ---------- Writing up the solutions ---------- */
  function solveArithmetic(L) {
    const value = ev(L, 0);
    const steps = [];
    let cur = L, last = tex(L), next;
    while ((next = reduceOnce(cur)) && steps.length < 14) {
      cur = next;
      const t = tex(cur);
      if (t !== last) { steps.push(t); last = t; }
    }
    let out = `## 🧮 Calculation\n\n$$${tex(L)}$$\n\n`;
    if (steps.length >= 2) {
      out += `### Step by step (order of operations)\n\n`;
      steps.forEach((t, i) => (out += `${i + 1}. $= ${t}$\n`));
      out += `\n`;
    }
    let ans = fmtNum(value);
    const f = toFrac(value);
    if (f && f.q > 1 && (fractions || String(clean(value)).length > 8)) {
      const exact = String(clean(value)).length <= 8;
      ans = `${f.p < 0 ? "-" : ""}\\frac{${Math.abs(f.p)}}{${f.q}} ${exact ? "=" : "\\approx"} ${fmtNum(+value.toFixed(8))}`;
    }
    out += `### ✅ Final answer\n\n$$${tex(L)} = ${ans}$$`;
    if (Number.isNaN(value)) out += `\n\n> The result is **undefined** — for example, dividing by zero or taking the square root of a negative number.`;
    return out;
  }

  function solveEquation(L, R, v, assumedZero) {
    const f = (x) => ev(L, x) - ev(R, x);
    const eq = `${tex(L)} = ${tex(R)}`;
    let out = `## 🧮 Solving for $${v}$\n\n$$${eq}$$\n\n`;
    if (assumedZero) out += `> There was no "=" sign, so I'm finding where the expression equals 0.\n\n`;

    const check = (r) => {
      const lv = ev(L, r), rv = ev(R, r);
      return `- $${v} = ${valTex(r)}$: left side $= ${fmtNum(lv)}$, right side $= ${fmtNum(rv)}$ ✓`;
    };

    const q = asQuadratic(f);

    if (q && q.a === 0) {
      const { b, c } = q;
      if (b === 0) {
        return out + (c === 0
          ? `Both sides are always equal, so **every value of $${v}$ is a solution** (infinitely many solutions).`
          : `Simplifying gives $${valTex(c)} = 0$, which is never true — **there is no solution**.`);
      }
      const r = clean(-c / b);
      out += `### Step 1: Move everything to one side and simplify\n$$${polyTex(0, b, c, v)} = 0$$\n\n`;
      out += `### Step 2: Get the $${v}$ term by itself\n$$${b === 1 ? "" : b === -1 ? "-" : valTex(b)}${v} = ${valTex(-c)}$$\n\n`;
      if (b !== 1) out += `### Step 3: Divide both sides by $${valTex(b)}$\n$$${v} = \\frac{${valTex(-c)}}{${valTex(b)}} = ${valTex(r)}$$\n\n`;
      out += `### ✅ Final answer\n$$${v} = ${valTexFull(r)}$$\n\n**Check:**\n${check(r)}`;
      return out;
    }

    if (q) {
      const { a, b, c } = q;
      const D = clean(b * b - 4 * a * c);
      const p = (k) => (k < 0 ? `(${valTex(k)})` : valTex(k));
      out += `### Step 1: Write it in standard form $a${v}^2 + b${v} + c = 0$\n$$${polyTex(a, b, c, v)} = 0$$\n`;
      out += `So $a = ${valTex(a)}$, $b = ${valTex(b)}$, $c = ${valTex(c)}$.\n\n`;
      out += `### Step 2: Use the quadratic formula\n$$${v} = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$$\n\n`;
      out += `### Step 3: Find the discriminant\n$$b^2 - 4ac = ${p(b)}^2 - 4(${valTex(a)})(${valTex(c)}) = ${valTex(D)}$$\n\n`;

      if (D < 0) {
        const re = clean(-b / (2 * a)), im = clean(Math.sqrt(-D) / Math.abs(2 * a));
        // Exact imaginary part when it's a square root: √3/2 instead of 0.866…
        let imTex = valTex(im);
        if ([a, b, c].every(Number.isInteger) && Number.isInteger(D)) {
          const { k, m } = simplifySqrt(-D), g = gcd(k, Math.abs(2 * a)), nk = k / g, den = Math.abs(2 * a) / g;
          if (m > 1) imTex = den === 1 ? `${nk === 1 ? "" : nk}\\sqrt{${m}}` : `\\frac{${nk === 1 ? "" : nk}\\sqrt{${m}}}{${den}}`;
        }
        if (imTex === "1") imTex = "";
        out += `The discriminant is **negative**, so there are no real solutions — the answers are complex numbers.\n\n`;
        out += `### Step 4: Plug in\n$$${v} = \\frac{${valTex(-b)} \\pm \\sqrt{${valTex(D)}}}{${valTex(2 * a)}} = ${re ? valTex(re) + " \\pm " : "\\pm "}${imTex}i$$\n\n`;
        out += `### ✅ Final answer\n$$${v} = ${re ? valTex(re) + " + " : ""}${imTex}i \\quad\\text{or}\\quad ${v} = ${re ? valTex(re) + " - " : "-"}${imTex}i$$`;
        return out;
      }

      if (D === 0) {
        const r = clean(-b / (2 * a));
        out += `The discriminant is **0**, so there is exactly one (repeated) solution.\n\n`;
        out += `### Step 4: Plug in\n$$${v} = \\frac{${valTex(-b)}}{${valTex(2 * a)}} = ${valTex(r)}$$\n\n`;
        out += `### ✅ Final answer\n$$${v} = ${valTexFull(r)}$$\n\n**Check:**\n${check(r)}`;
        return out;
      }

      const s = Math.sqrt(D);
      const r1 = clean((-b + s) / (2 * a)), r2 = clean((-b - s) / (2 * a));
      const roots = [r1, r2].sort((x, y) => y - x);
      out += `The discriminant is **positive**, so there are two real solutions.\n\n`;
      out += `### Step 4: Plug in\n$$${v} = \\frac{${valTex(-b)} \\pm \\sqrt{${valTex(D)}}}{${valTex(2 * a)}}$$\n\n`;

      const intCoefs = [a, b, c].every(Number.isInteger);
      const perfect = Number.isInteger(clean(s));
      if (perfect) {
        out += `Since $\\sqrt{${valTex(D)}} = ${valTex(clean(s))}$:\n\n`;
        out += `- $${v} = \\frac{${valTex(-b)} + ${valTex(clean(s))}}{${valTex(2 * a)}} = ${valTex(clean((-b + s) / (2 * a)))}$\n`;
        out += `- $${v} = \\frac{${valTex(-b)} - ${valTex(clean(s))}}{${valTex(2 * a)}} = ${valTex(clean((-b - s) / (2 * a)))}$\n\n`;
        out += `### ✅ Final answer\n$$${v} = ${valTexFull(roots[0])} \\quad\\text{or}\\quad ${v} = ${valTexFull(roots[1])}$$\n\n`;
        if (intCoefs && roots.every((r) => toFrac(r))) {
          const factor = (r) => (r < 0 ? `(${v} + ${valTex(-r)})` : r === 0 ? v : `(${v} - ${valTex(r)})`);
          out += `> **Tip:** You can check by factoring: $${a === 1 ? "" : a === -1 ? "-" : valTex(a)}${factor(roots[0])}${factor(roots[1])} = 0$\n\n`;
        }
      } else if (intCoefs && Number.isInteger(D)) {
        const { k, m } = simplifySqrt(D);
        let den = 2 * a, nb = -b, nk = k;
        const g = gcd(gcd(Math.abs(nb), nk), Math.abs(den));
        nb /= g; nk /= g; den /= g;
        if (den < 0) { den = -den; nb = -nb; }
        const rad = `${nk === 1 ? "" : nk}\\sqrt{${m}}`;
        const top = nb ? `${nb} \\pm ${rad}` : `\\pm ${rad}`;
        const exact = den === 1 ? top : `\\frac{${top}}{${den}}`;
        out += `Simplify $\\sqrt{${D}}${k > 1 ? ` = ${k}\\sqrt{${m}}` : ""}$:\n$$${v} = ${exact}$$\n\n`;
        out += `### ✅ Final answer\n$$${v} = ${exact}$$\n$$${v} \\approx ${fmtNum(+roots[0].toFixed(6))} \\quad\\text{or}\\quad ${v} \\approx ${fmtNum(+roots[1].toFixed(6))}$$\n\n`;
      } else {
        out += `### ✅ Final answer\n$$${v} \\approx ${fmtNum(+roots[0].toFixed(6))} \\quad\\text{or}\\quad ${v} \\approx ${fmtNum(+roots[1].toFixed(6))}$$\n\n`;
      }
      out += `**Check:**\n${roots.map(check).join("\n")}`;
      return out;
    }

    // Not a polynomial of degree ≤ 2: search for roots numerically.
    const { roots, repeating, total } = numericRoots(f);
    out += `This isn't a linear or quadratic equation, so I searched for solutions numerically between $${repeating ? "-100" : "-1{,}000{,}000"}$ and $${repeating ? "100" : "1{,}000{,}000"}$.\n\n`;
    if (!roots.length) return out + `### ✅ Result\nThe two sides never become equal, so there is **no real solution**.`;
    out += `### ✅ Solutions found\n${roots.map((r) => `- $${v} ${toFrac(r) ? "=" : "\\approx"} ${toFrac(r) ? valTex(r) : fmtNum(+r.toFixed(8))}$`).join("\n")}\n\n`;
    if (repeating) out += `> The solutions keep repeating in a pattern, so there are infinitely many. These are the ${roots.length} closest to $0$.\n\n`;
    else if (total > roots.length) out += `> There are ${total} solutions; these are the ${roots.length} closest to $0$.\n\n`;
    out += `**Check:**\n${roots.slice(0, 4).map(check).join("\n")}`;
    return out;
  }

  function solveMath(text) {
    const found = findMath(text);
    if (!found) return null;
    const { L, R, src } = found;
    fractions = src.includes("/");
    const vars = new Set([...varsOf(L), ...(R ? varsOf(R) : [])]);
    if (vars.size > 1) {
      return `I found the expression $${tex(L)}${R ? " = " + tex(R) : ""}$, but it has more than one unknown (${[...vars].join(", ")}). ` +
        `Offline I can solve equations with **one** unknown.`;
    }
    const v = [...vars][0];
    if (!R && !v) return solveArithmetic(L);
    if (!v) {
      const lv = ev(L, 0), rv = ev(R, 0);
      const same = Math.abs(lv - rv) < 1e-9 * Math.max(1, Math.abs(lv));
      return `## 🧮 Checking the statement\n\n$$${tex(L)} = ${tex(R)}$$\n\n- Left side: $${fmtNum(lv)}$\n- Right side: $${fmtNum(rv)}$\n\n### ✅ Answer\nThe statement is **${same ? "true" : "false"}**.`;
    }
    return solveEquation(L, R || { k: "num", v: 0 }, v, !R);
  }

  /* =========================================================
     Drawing: build an SVG scene from keywords
     ========================================================= */
  function hashStr(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rng(seed) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // variant > 0 gives a different take on the same prompt (layout, time of day, shape) for the board.
  function drawScene(prompt, variant = 0, parts = false) {
    const p = " " + prompt.toLowerCase() + " ";
    const has = (...words) => words.some((w) => new RegExp("\\b" + w).test(p));
    const rand = rng(hashStr(p) + variant * 7919);
    const R = (a, b) => a + rand() * (b - a);
    const f = (n) => Math.round(n * 10) / 10;

    const space = has("space", "planet", "galaxy", "rocket", "astronaut", "universe", "saturn", "spaceship");
    const rainy = !space && has("rain", "storm", "thunder", "cloudy");
    const snowy = !space && has("snow", "winter", "christmas", "frozen", "ice");
    let night = space || has("night", "moon", "midnight", "stars", "starry");
    let sunset = !night && has("sunset", "sunrise", "dusk", "dawn", "evening", "golden");
    // The user didn't say what time it is: vary it across the board (day → sunset → night).
    if (variant && !space && !rainy && !night && !sunset) {
      const t = ["day", "sunset", "night"][variant % 3];
      night = t === "night";
      sunset = t === "sunset";
    }
    const water = !space && has("ocean", "sea", "beach", "lake", "island", "boat", "ship", "sail", "river", "water", "coast", "wave", "pond");
    const beach = water && has("beach", "island", "tropical", "palm", "coast");
    const desert = !space && !water && has("desert", "dune", "sahara", "cactus");
    const city = !space && has("city", "skyline", "building", "town", "skyscraper", "downtown");
    let mountains = !space && (has("mountain", "hill", "peak", "alps", "volcano", "valley") || (snowy && !water && !city));
    const pNoPalms = p.replace(/palm trees?/g, "palms");
    let trees = !space && /\b(tree|forest|wood|park|pine|jungle|nature)/.test(pNoPalms);
    const palms = !space && (has("palm", "tropical") || beach);
    const house = !space && has("house", "cabin", "cottage", "home", "hut", "barn", "village", "farm");
    const flowers = !space && has("flower", "garden", "meadow", "spring", "tulip", "rose", "field");
    const birds = !space && has("bird", "seagull", "flock");
    const boat = water && has("boat", "ship", "sail", "yacht");
    const rocket = space && has("rocket", "spaceship", "astronaut", "launch");
    const cactus = desert;

    const recognized = space || rainy || snowy || night || sunset || water || desert || city || mountains || trees || palms || house || flowers || birds;
    if (!recognized) { mountains = true; trees = true; }

    const HORIZON = 620;
    const defs = [];
    const layers = [];
    const drew = [];

    // ----- Sky -----
    const sky = space ? ["#02030a", "#0b1030", "#1d1446"]
      : night ? ["#050b1f", "#0f1d45", "#2a3f78"]
      : sunset ? ["#2b1b5a", "#c2537a", "#f5a35c", "#ffd59a"]
      : rainy ? ["#4f5865", "#7d8793", "#aab2bb"]
      : ["#3a86d4", "#79b9ef", "#d3ecff"];
    defs.push(`<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">${sky.map((c, i) => `<stop offset="${f(i / (sky.length - 1))}" stop-color="${c}"/>`).join("")}</linearGradient>`);
    defs.push(`<radialGradient id="glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff6d6" stop-opacity=".9"/><stop offset="1" stop-color="#ffcf7a" stop-opacity="0"/></radialGradient>`);
    defs.push(`<radialGradient id="warm" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffd27a" stop-opacity=".85"/><stop offset="1" stop-color="#ffd27a" stop-opacity="0"/></radialGradient>`);
    layers.push(`<rect width="1024" height="1024" fill="url(#sky)"/>`);
    drew.push(space ? "outer space" : night ? "a night sky" : sunset ? "a sunset sky" : rainy ? "a stormy sky" : "a blue sky");

    // ----- Stars -----
    if (night) {
      let s = "";
      for (let i = 0; i < 160; i++) s += `<circle cx="${f(R(0, 1024))}" cy="${f(R(0, space ? 1024 : HORIZON))}" r="${f(R(0.6, 2.2))}" opacity="${f(R(0.3, 1))}"/>`;
      layers.push(`<g fill="#fff">${s}</g>`);
      drew.push("stars");
    }

    // ----- Sun / moon -----
    if (night && !space) {
      layers.push(`<circle cx="790" cy="190" r="150" fill="url(#glow)" opacity=".35"/><circle cx="790" cy="190" r="62" fill="#f4f1d8"/><circle cx="770" cy="175" r="12" fill="#ddd8bb"/><circle cx="808" cy="212" r="8" fill="#ddd8bb"/><circle cx="805" cy="165" r="6" fill="#ddd8bb"/>`);
      drew.push("the moon");
    } else if (sunset) {
      layers.push(`<circle cx="512" cy="${HORIZON - 20}" r="260" fill="url(#glow)"/><circle cx="512" cy="${HORIZON - 20}" r="95" fill="#ffe7a8"/>`);
      drew.push("the setting sun");
    } else if (!space && !rainy) {
      layers.push(`<circle cx="800" cy="180" r="190" fill="url(#glow)" opacity=".8"/><circle cx="800" cy="180" r="70" fill="#fff3b0"/>`);
      drew.push("the sun");
    }

    // ----- Clouds -----
    if (!space && !night) {
      const col = rainy ? "#6b7480" : sunset ? "#f7c6b8" : "#ffffff";
      const n = rainy ? 7 : 4;
      let c = "";
      for (let i = 0; i < n; i++) {
        const cx = R(60, 960), cy = R(70, rainy ? 300 : 360), s = R(0.7, 1.4);
        c += `<g transform="translate(${f(cx)} ${f(cy)}) scale(${f(s)})" opacity="${rainy ? 0.95 : 0.9}"><ellipse cx="0" cy="0" rx="70" ry="32"/><ellipse cx="-45" cy="10" rx="48" ry="26"/><ellipse cx="48" cy="8" rx="52" ry="28"/><ellipse cx="5" cy="-22" rx="45" ry="32"/></g>`;
      }
      layers.push(`<g fill="${col}">${c}</g>`);
      drew.push(rainy ? "rain clouds" : "clouds");
    }

    // ----- Space scene -----
    if (space) {
      defs.push(`<radialGradient id="planet" cx=".35" cy=".35" r=".75"><stop offset="0" stop-color="#ffb36b"/><stop offset=".6" stop-color="#c2537a"/><stop offset="1" stop-color="#3a1a5a"/></radialGradient>`);
      defs.push(`<radialGradient id="planet2" cx=".35" cy=".35" r=".75"><stop offset="0" stop-color="#9fe3ff"/><stop offset="1" stop-color="#2a4f9a"/></radialGradient>`);
      defs.push(`<clipPath id="ringFront"><rect x="-200" y="680" width="1100" height="300"/></clipPath>`);
      const ring = `<ellipse cx="320" cy="680" rx="330" ry="70" fill="none" stroke="#f5d39a" stroke-width="14"/>`;
      layers.push(`<g transform="rotate(-18 320 680)" opacity=".45">${ring}</g>`);
      layers.push(`<circle cx="320" cy="680" r="180" fill="url(#planet)"/>`);
      layers.push(`<g transform="rotate(-18 320 680)" clip-path="url(#ringFront)" opacity=".85">${ring}</g>`);
      layers.push(`<circle cx="820" cy="230" r="70" fill="url(#planet2)"/>`);
      drew.push("a ringed planet", "a small blue planet");
      if (rocket) {
        layers.push(`<g transform="translate(700 560) rotate(35)">
          <path d="M0 -150 C 45 -100 50 -20 40 60 L -40 60 C -50 -20 -45 -100 0 -150Z" fill="#eef1f7"/>
          <circle cx="0" cy="-60" r="22" fill="#5ec8f2" stroke="#8b96ad" stroke-width="6"/>
          <path d="M-40 20 L-80 90 L-40 70Z M40 20 L80 90 L40 70Z" fill="#ef6b6b"/>
          <path d="M-25 62 Q0 170 25 62Z" fill="#ffb14a"/><path d="M-12 62 Q0 120 12 62Z" fill="#fff3b0"/>
        </g>`);
        drew.push("a rocket");
      }
    }

    // ----- Mountains -----
    function range(base, lo, hi, n, color, caps) {
      const pts = [[0, base]];
      const step = 1024 / n;
      for (let i = 0; i <= n; i++) {
        const x = i * step + R(-step * 0.15, step * 0.15);
        pts.push([x, R(lo, hi)]);
        if (i < n) pts.push([x + step / 2, Math.min(base, R(hi + 30, hi + 120))]);
      }
      pts.push([1024, base]);
      let out = `<path d="M${pts.map(([x, y]) => `${f(x)} ${f(y)}`).join(" L")} L1024 1024 L0 1024Z" fill="${color}"/>`;
      if (caps) {
        for (let i = 1; i < pts.length - 1; i += 2) {
          const [px, py] = pts[i], L = pts[i - 1], Rn = pts[i + 1];
          if (py > base - 170) continue;
          const A = [px + (Rn[0] - px) * 0.28, py + (Rn[1] - py) * 0.28];
          const C = [px + (L[0] - px) * 0.28, py + (L[1] - py) * 0.28];
          const B = [px, (A[1] + C[1]) / 2 - 6];
          out += `<path d="M${f(px)} ${f(py)} L${f(A[0])} ${f(A[1])} L${f((A[0] + B[0]) / 2)} ${f(B[1] + 10)} L${f(B[0])} ${f(B[1])} L${f((C[0] + B[0]) / 2)} ${f(B[1] + 12)} L${f(C[0])} ${f(C[1])}Z" fill="#f4f6ff" opacity=".92"/>`;
        }
      }
      return out;
    }
    if (mountains) {
      const far = night ? "#22325e" : sunset ? "#7a5a96" : rainy ? "#6f7a88" : "#8ea6c8";
      const near = night ? "#162345" : sunset ? "#55407a" : rainy ? "#56606d" : "#617ca3";
      layers.push(range(HORIZON + 10, 250, 380, 4, far, true));
      layers.push(range(HORIZON + 30, 340, 460, 5, near, snowy || !desert));
      drew.push(snowy ? "snowy mountains" : "mountains");
    }

    // ----- City skyline -----
    if (city) {
      const bcol = night ? "#121829" : sunset ? "#3a2a4f" : "#56657d";
      const lit = night ? "#ffd66b" : sunset ? "#ffcf8a" : "#b9d3ee";
      let b = "", x = -10;
      while (x < 1024) {
        const w = R(55, 120), h = R(140, 380), top = HORIZON + 20 - h;
        b += `<rect x="${f(x)}" y="${f(top)}" width="${f(w)}" height="${f(h + 10)}" fill="${bcol}"/>`;
        for (let wy = top + 14; wy < HORIZON - 4; wy += 22)
          for (let wx = x + 10; wx < x + w - 14; wx += 18)
            if (rand() < (night ? 0.5 : 0.35)) b += `<rect x="${f(wx)}" y="${f(wy)}" width="8" height="11" fill="${lit}" opacity="${night ? 0.9 : 0.6}"/>`;
        x += w + R(2, 10);
      }
      layers.push(b);
      drew.push("a city skyline");
    }

    // ----- Ground -----
    const landObjects = house || trees || flowers || palms;
    let groundTop = null;
    if (space) {
      // no ground
    } else if (water) {
      const wc = night ? ["#0f2148", "#050b1f"] : sunset ? ["#7a5690", "#2b1f4a"] : rainy ? ["#56657a", "#2f3a48"] : ["#3c8fd0", "#0e3f6b"];
      defs.push(`<linearGradient id="water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${wc[0]}"/><stop offset="1" stop-color="${wc[1]}"/></linearGradient>`);
      layers.push(`<rect y="${HORIZON}" width="1024" height="${1024 - HORIZON}" fill="url(#water)"/>`);
      let w = "";
      for (let i = 0; i < 60; i++) {
        const y = R(HORIZON + 10, 1000), x = R(0, 1000), len = R(20, 80) * (0.5 + (y - HORIZON) / 400);
        w += `<path d="M${f(x)} ${f(y)} h${f(len)}" />`;
      }
      layers.push(`<g stroke="#ffffff" stroke-width="3" stroke-linecap="round" opacity=".25">${w}</g>`);
      const lightX = sunset ? 512 : night ? 790 : rainy ? null : 800;
      if (lightX) {
        let r = "";
        for (let y = HORIZON + 12; y < 900; y += 16) {
          const half = 18 + (y - HORIZON) * 0.25 * R(0.4, 1);
          r += `<path d="M${f(lightX - half)} ${y} h${f(half * 2)}"/>`;
        }
        layers.push(`<g stroke="${night ? "#f4f1d8" : "#fff1b8"}" stroke-width="5" stroke-linecap="round" opacity=".45">${r}</g>`);
      }
      drew.push(beach ? "the ocean" : "water");
      if (beach || landObjects) {
        groundTop = 840;
        const land = beach ? (night ? "#8b7a5e" : "#f1d39a") : snowy ? "#eef2ff" : night ? "#1f3d2a" : "#5aa64a";
        layers.push(`<path d="M0 ${groundTop + 20} C 250 ${groundTop - 30}, 600 ${groundTop + 40}, 1024 ${groundTop - 10} V1024 H0Z" fill="${land}"/>`);
        if (beach) drew.push("a sandy beach");
      }
    } else {
      const g = snowy ? (night ? ["#9fb0d6", "#5d6b96"] : ["#f4f6ff", "#cdd6ee"])
        : desert ? (night ? ["#8a6a48", "#5c442c"] : ["#f3c77f", "#d99b4e"])
        : night ? ["#1f3d2a", "#142a1d"] : sunset ? ["#6b6f3a", "#3e4a27"] : rainy ? ["#4f7a45", "#365a30"] : ["#79c35f", "#4a9d3f"];
      layers.push(`<path d="M0 ${HORIZON + 20} C 220 ${HORIZON - 30}, 420 ${HORIZON + 50}, 640 ${HORIZON + 10} S 1024 ${HORIZON - 10}, 1024 ${HORIZON + 20} V1024 H0Z" fill="${g[0]}"/>`);
      layers.push(`<path d="M0 ${HORIZON + 130} C 300 ${HORIZON + 70}, 600 ${HORIZON + 170}, 1024 ${HORIZON + 100} V1024 H0Z" fill="${g[1]}"/>`);
      groundTop = HORIZON + 40;
      drew.push(snowy ? "snowy hills" : desert ? "sand dunes" : "green hills");
    }

    // ----- Things standing on the ground (drawn back to front) -----
    const items = [];
    if (groundTop !== null) {
      const yMin = groundTop + 10, yMax = 980;
      const houseX = 300 + R(-60, 60);
      const houseY = Math.min(yMax - 30, groundTop + 170);
      const nearHouse = (x, y) => house && Math.abs(x - houseX) < 230 && Math.abs(y - houseY) < 200;

      if (house) items.push({ y: houseY, svg: houseSvg(houseX, houseY) });
      if (trees) {
        const count = has("forest", "wood", "jungle") ? 16 : 7;
        for (let i = 0; i < count; i++) {
          const x = R(20, 1004), y = R(yMin, yMax);
          if (nearHouse(x, y)) continue;
          items.push({ y, svg: pineSvg(x, y, 0.5 + (y - yMin) / (yMax - yMin) * 0.8) });
        }
        drew.push(has("forest", "wood") ? "a forest" : "pine trees");
      }
      if (palms) {
        for (const x of [130 + R(-40, 40), 880 + R(-40, 40)]) items.push({ y: yMax - 20, svg: palmSvg(x, Math.min(yMax, groundTop + 120)) });
        drew.push("palm trees");
      }
      if (cactus) {
        for (let i = 0; i < 3; i++) { const x = R(80, 940), y = R(yMin + 40, yMax); items.push({ y, svg: cactusSvg(x, y, 0.6 + (y - yMin) / 600) }); }
        drew.push("cacti");
      }
      if (flowers) {
        let fl = "";
        const cols = ["#ff6b8b", "#ffd166", "#c77dff", "#ff9f1c", "#ffffff", "#ef476f"];
        for (let i = 0; i < 70; i++) {
          const x = R(0, 1024), y = R(yMin + 30, 1010), s = 0.6 + (y - yMin) / 500;
          if (nearHouse(x, y)) continue;
          fl += `<path d="M${f(x)} ${f(y)} v${f(-18 * s)}" stroke="#2f7a3a" stroke-width="${f(2 * s)}"/><circle cx="${f(x)}" cy="${f(y - 20 * s)}" r="${f(6 * s)}" fill="${cols[Math.floor(R(0, cols.length))]}"/><circle cx="${f(x)}" cy="${f(y - 20 * s)}" r="${f(2.2 * s)}" fill="#fff3b0"/>`;
        }
        items.push({ y: 1000, svg: fl });
        drew.push("flowers");
      }
    }
    items.sort((a, b) => a.y - b.y).forEach((it) => layers.push(it.svg));

    function houseSvg(x, y) {
      const glowing = night || sunset || rainy;
      const roofSnow = snowy ? `<path d="M${x - 140} ${y - 148} L${x} ${y - 250} L${x + 140} ${y - 148} L${x + 126} ${y - 140} L${x} ${y - 236} L${x - 126} ${y - 140}Z" fill="#f4f6ff"/>` : "";
      const smoke = night || snowy ? `<g fill="#dfe3ee" opacity=".45"><circle cx="${x + 82}" cy="${y - 262}" r="14"/><circle cx="${x + 96}" cy="${y - 292}" r="18"/><circle cx="${x + 84}" cy="${y - 330}" r="22"/></g>` : "";
      drew.push(has("cabin") ? "a cabin" : "a house");
      return `<g>
        ${glowing ? `<circle cx="${x - 40}" cy="${y - 60}" r="150" fill="url(#warm)"/>` : ""}
        <rect x="${x + 60}" y="${y - 240}" width="36" height="70" fill="#4a2c20"/>
        ${smoke}
        <rect x="${x - 115}" y="${y - 150}" width="230" height="150" fill="${has("cabin") ? "#6b4330" : "#e7d3b5"}"/>
        ${has("cabin") ? `<g stroke="#4f2f22" stroke-width="4">${[1, 2, 3, 4, 5].map((i) => `<path d="M${x - 115} ${y - 150 + i * 25} h230"/>`).join("")}</g>` : ""}
        <path d="M${x - 140} ${y - 140} L${x} ${y - 240} L${x + 140} ${y - 140}Z" fill="${has("cabin") ? "#3b2418" : "#a8413a"}"/>
        ${roofSnow}
        <rect x="${x + 25}" y="${y - 90}" width="50" height="90" fill="#3b2418"/><circle cx="${x + 65}" cy="${y - 45}" r="4" fill="#e9c46a"/>
        <rect x="${x - 85}" y="${y - 110}" width="70" height="56" fill="${glowing ? "#ffd27a" : "#9fd3f5"}" stroke="#3b2418" stroke-width="6"/>
        <path d="M${x - 50} ${y - 110} v56 M${x - 85} ${y - 82} h70" stroke="#3b2418" stroke-width="5"/>
      </g>`;
    }
    function pineSvg(x, y, s) {
      const c = night ? "#173a26" : sunset ? "#2d4a2a" : snowy ? "#2c5e3f" : "#2f7a3e";
      const c2 = night ? "#1f4a31" : sunset ? "#3a5c34" : snowy ? "#37704c" : "#3b9150";
      const tri = (w, top, bot, col) => `<path d="M${f(x - w * s)} ${f(y - bot * s)} L${f(x)} ${f(y - top * s)} L${f(x + w * s)} ${f(y - bot * s)}Z" fill="${col}"/>`;
      const snowTip = snowy ? `<path d="M${f(x - 16 * s)} ${f(y - 165 * s)} L${f(x)} ${f(y - 195 * s)} L${f(x + 16 * s)} ${f(y - 165 * s)}Z" fill="#f4f6ff"/>` : "";
      return `<g><rect x="${f(x - 7 * s)}" y="${f(y - 30 * s)}" width="${f(14 * s)}" height="${f(30 * s)}" fill="#5a3a2a"/>${tri(55, 90, 25, c)}${tri(45, 140, 65, c2)}${tri(34, 195, 110, c)}${snowTip}</g>`;
    }
    function palmSvg(x, y) {
      const leaf = night ? "#1d4a30" : "#2f9a4a";
      let leaves = "";
      for (const a of [-160, -120, -60, -20, 20, -90]) leaves += `<ellipse cx="${x + 10}" cy="${y - 330}" rx="95" ry="20" fill="${leaf}" transform="rotate(${a} ${x + 10} ${y - 330}) translate(70 0)"/>`;
      return `<g><path d="M${x - 14} ${y} C ${x - 20} ${y - 120}, ${x + 30} ${y - 220}, ${x + 4} ${y - 330} L${x + 18} ${y - 330} C ${x + 46} ${y - 220}, ${x} ${y - 120}, ${x + 14} ${y}Z" fill="#8a5a36"/>${leaves}<circle cx="${x + 2}" cy="${y - 318}" r="10" fill="#5a3a20"/><circle cx="${x + 20}" cy="${y - 320}" r="10" fill="#5a3a20"/></g>`;
    }
    function cactusSvg(x, y, s) {
      const c = night ? "#2a5a3a" : "#3f9a55";
      const r = (rx, ry, w, h) => `<rect x="${f(x + rx * s)}" y="${f(y + ry * s)}" width="${f(w * s)}" height="${f(h * s)}" rx="${f((w * s) / 2)}" fill="${c}"/>`;
      return `<g>${r(-14, -160, 28, 160)}${r(-50, -110, 22, 60)}${r(-50, -70, 50, 20)}${r(28, -130, 22, 60)}${r(0, -90, 50, 20)}</g>`;
    }

    // ----- Extras -----
    if (boat) {
      const bx = 640, by = HORIZON + 70;
      layers.push(`<g><path d="M${bx - 90} ${by} L${bx + 90} ${by} L${bx + 65} ${by + 32} L${bx - 65} ${by + 32}Z" fill="#7a3b2a"/><path d="M${bx} ${by} V${by - 150}" stroke="#4a2c20" stroke-width="6"/><path d="M${bx + 4} ${by - 145} L${bx + 4} ${by - 12} L${bx + 85} ${by - 12}Z" fill="#fbf7ee"/><path d="M${bx - 4} ${by - 120} L${bx - 4} ${by - 12} L${bx - 60} ${by - 12}Z" fill="#f1e7d2"/></g>`);
      drew.push("a sailboat");
    }
    if (birds) {
      let b = "";
      for (let i = 0; i < 6; i++) { const x = R(150, 850), y = R(120, 380), s = R(0.6, 1.2); b += `<path d="M${f(x)} ${f(y)} q ${f(14 * s)} ${f(-12 * s)} ${f(28 * s)} 0 q ${f(14 * s)} ${f(-12 * s)} ${f(28 * s)} 0"/>`; }
      layers.push(`<g fill="none" stroke="${night ? "#cfd6ea" : "#2b2f3a"}" stroke-width="4" stroke-linecap="round">${b}</g>`);
      drew.push("birds");
    }
    if (rainy) {
      let r = "";
      for (let i = 0; i < 170; i++) { const x = R(0, 1050), y = R(0, 1024); r += `<path d="M${f(x)} ${f(y)} l-10 28"/>`; }
      layers.push(`<g stroke="#d7e1ec" stroke-width="2.5" stroke-linecap="round" opacity=".55">${r}</g>`);
      drew.push("rain");
    }
    if (snowy) {
      let s = "";
      for (let i = 0; i < 150; i++) s += `<circle cx="${f(R(0, 1024))}" cy="${f(R(0, 1024))}" r="${f(R(1.5, 5))}" opacity="${f(R(0.5, 1))}"/>`;
      layers.push(`<g fill="#fff">${s}</g>`);
      drew.push("falling snow");
    }

    // Pins come in different shapes, like a Pinterest board: square, 4:5 and 2:3 crops of the scene.
    const w = [1024, 820, 683, 1024, 768, 683][variant % 6], x = (1024 - w) / 2;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} 0 ${w} 1024" width="${w}" height="1024">\n<defs>${defs.join("")}</defs>\n${layers.join("\n")}\n</svg>`;
    const list = [...new Set(drew)];
    const caption = recognized
      ? `Here's your picture — I drew ${list.slice(0, -1).join(", ")}${list.length > 1 ? " and " : ""}${list[list.length - 1]}.`
      : `Here's a landscape. Offline I can draw skies, sun and moon, mountains, water and beaches, cities, forests, houses, flowers, snow, rain, space and rockets — I couldn't match anything else in your request.`;
    if (parts) return { svg, caption, recognized };
    return "```svg\n" + svg + "\n```\n" + caption;
  }

  /* A board of several takes on the same request, plus a link to real examples on Pinterest. */
  const BOARD_SIZE = 6;
  function drawBoard(prompt) {
    // Check the sketch list first (sketch-list.js): draw it if it's on the list, otherwise kindly decline.
    const check = window.SketchList ? window.SketchList.checkSketch(prompt) : { ok: true, entry: { draw: null } };
    if (!check.ok) return check.message;
    const pins = Array.from({ length: BOARD_SIZE }, (_, v) =>
      check.entry.draw ? window.SketchList.renderSketch(check.entry, prompt, v) : { ...drawScene(prompt, v, true), recognized: true });
    const subject = prompt.replace(/^\s*(please\s+)?(can you\s+)?(draw|paint|sketch|make|create|show)\s+(me\s+)?(an?\s+)?/i, "").replace(/[?.!]+$/, "").trim() || "landscape";
    const q = encodeURIComponent(subject + " drawing");
    const note = "";
    return pins.map((pin) => "```svg\n" + pin.svg + "\n```").join("\n") +
      `\nHere's a board of ${BOARD_SIZE} takes on your picture — different layouts, colors and times of day. Hover a pin to download it.` + note +
      `\n\n[🔎 See real examples on Pinterest](https://www.pinterest.com/search/pins/?q=${q})`;
  }

  /* =========================================================
     Code: run pasted code, or return a ready-made program
     ========================================================= */
  function guessLang(code) {
    if (/^\s*<(!doctype|html|head|body|div|p|h1|canvas|svg|script|style|button|ul)\b/i.test(code)) return "html";
    if (/^\s*(def |print\(|import \w+$|from \w+ import|elif |for \w+ in |while .*:$|class \w+.*:$)/m.test(code) && !/[;{}]\s*$/m.test(code)) return "python";
    return "javascript";
  }

  function extractUserCode(text) {
    const fenced = text.match(/```(\w*)\n?([\s\S]*?)```/);
    if (fenced) return { lang: fenced[1] || guessLang(fenced[2]), code: fenced[2].trim() };
    const looksLikeCode = text.includes("\n") && (/[;{}]\s*$/m.test(text) || /^\s*(def|print|import|for|while|class|function|const|let|var|console)\b/m.test(text) || /<\w+[^>]*>[\s\S]*<\/\w+>/.test(text));
    if (looksLikeCode) return { lang: guessLang(text), code: text.trim() };
    return null;
  }

  const TEMPLATES = [
    {
      match: /calculator/,
      title: "calculator app",
      lang: "html",
      code: `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Calculator</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #1e1f2b; font-family: system-ui, sans-serif; }
  .calc { width: 300px; padding: 20px; border-radius: 22px; background: #2b2d3c; box-shadow: 0 20px 40px #0006; }
  .screen { height: 72px; margin-bottom: 14px; padding: 0 14px; border-radius: 12px; background: #15161f; color: #fff;
            font-size: 34px; display: flex; align-items: center; justify-content: flex-end; overflow: hidden; }
  .keys { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
  button { height: 60px; border: none; border-radius: 14px; font-size: 22px; background: #3b3e52; color: #fff; cursor: pointer; }
  button:hover { filter: brightness(1.2); }
  .op { background: #8b7cf6; } .eq { background: #5ec8f2; color: #15161f; } .clear { background: #ef6b6b; }
</style>
</head>
<body>
  <div class="calc">
    <div class="screen" id="screen">0</div>
    <div class="keys" id="keys">
      <button class="clear" data-k="C">C</button><button data-k="(">(</button><button data-k=")">)</button><button class="op" data-k="/">÷</button>
      <button data-k="7">7</button><button data-k="8">8</button><button data-k="9">9</button><button class="op" data-k="*">×</button>
      <button data-k="4">4</button><button data-k="5">5</button><button data-k="6">6</button><button class="op" data-k="-">−</button>
      <button data-k="1">1</button><button data-k="2">2</button><button data-k="3">3</button><button class="op" data-k="+">+</button>
      <button data-k="0">0</button><button data-k=".">.</button><button data-k="⌫">⌫</button><button class="eq" data-k="=">=</button>
    </div>
  </div>
<script>
  const screen = document.getElementById("screen");
  let expr = "";

  function press(key) {
    if (key === "C") expr = "";
    else if (key === "⌫") expr = expr.slice(0, -1);
    else if (key === "=") {
      // Only digits, operators, dots and brackets are allowed before evaluating.
      if (!/^[\\d+\\-*/().\\s]+$/.test(expr)) return;
      try {
        const result = Function('"use strict"; return (' + expr + ")")();
        console.log(expr + " = " + result);
        expr = String(+result.toFixed(10));
      } catch {
        screen.textContent = "Error";
        expr = "";
        return;
      }
    } else expr += key;
    screen.textContent = expr || "0";
  }

  document.getElementById("keys").addEventListener("click", (e) => {
    if (e.target.dataset.k) press(e.target.dataset.k);
  });
  document.addEventListener("keydown", (e) => {
    if (/^[\\d+\\-*/().]$/.test(e.key)) press(e.key);
    else if (e.key === "Enter") press("=");
    else if (e.key === "Backspace") press("⌫");
    else if (e.key === "Escape") press("C");
  });
</script>
</body>
</html>`,
      notes: [
        "**Layout:** a CSS grid makes the 4×5 keypad.",
        "**Input:** every button has a `data-k` value; one click listener handles them all. The keyboard works too (Enter, Backspace, Esc).",
        "**Safety:** the expression is checked to contain only numbers and operators before it's evaluated.",
        "Each result is also logged to the console, so it shows up in the output panel.",
      ],
    },
    {
      match: /\bto-?do|task list|checklist/,
      title: "to-do app",
      lang: "html",
      code: `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>To-Do List</title>
<style>
  body { margin: 0; min-height: 100vh; background: linear-gradient(135deg, #8b7cf6, #5ec8f2); font-family: system-ui, sans-serif; display: grid; place-items: start center; padding-top: 40px; }
  .card { width: min(420px, 92vw); background: #fff; border-radius: 18px; padding: 22px; box-shadow: 0 20px 40px #0003; }
  h1 { margin: 0 0 14px; font-size: 24px; }
  form { display: flex; gap: 8px; }
  input { flex: 1; padding: 11px 12px; border: 1px solid #ddd; border-radius: 10px; font-size: 15px; }
  button { border: none; border-radius: 10px; padding: 0 16px; background: #8b7cf6; color: #fff; font-size: 15px; cursor: pointer; }
  ul { list-style: none; padding: 0; margin: 16px 0 8px; }
  li { display: flex; align-items: center; gap: 10px; padding: 10px 4px; border-bottom: 1px solid #eee; }
  li span { flex: 1; }
  li.done span { text-decoration: line-through; color: #999; }
  li .del { background: none; color: #ef6b6b; font-size: 18px; padding: 0 6px; }
  .count { color: #777; font-size: 13px; }
</style>
</head>
<body>
  <div class="card">
    <h1>📝 My To-Do List</h1>
    <form id="form">
      <input id="input" placeholder="Add a task…" autocomplete="off">
      <button>Add</button>
    </form>
    <ul id="list"></ul>
    <div class="count" id="count"></div>
  </div>
<script>
  const tasks = [
    { text: "Finish math homework", done: true },
    { text: "Read chapter 4", done: false },
  ];
  const list = document.getElementById("list");

  function render() {
    list.innerHTML = "";
    tasks.forEach((task, i) => {
      const li = document.createElement("li");
      li.className = task.done ? "done" : "";
      li.innerHTML = '<input type="checkbox"><span></span><button class="del" title="Delete">✕</button>';
      li.querySelector("span").textContent = task.text; // textContent keeps user text safe
      li.querySelector("input").checked = task.done;
      li.querySelector("input").onchange = () => { task.done = !task.done; render(); };
      li.querySelector(".del").onclick = () => { tasks.splice(i, 1); render(); };
      list.appendChild(li);
    });
    const left = tasks.filter((t) => !t.done).length;
    document.getElementById("count").textContent = left + " of " + tasks.length + " tasks left";
    console.log("Tasks:", tasks.map((t) => (t.done ? "✓ " : "☐ ") + t.text).join(", "));
  }

  document.getElementById("form").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = document.getElementById("input");
    if (!input.value.trim()) return;
    tasks.push({ text: input.value.trim(), done: false });
    input.value = "";
    render();
  });

  render();
</script>
</body>
</html>`,
      notes: [
        "**State:** tasks live in one array; `render()` redraws the list from it every time something changes.",
        "**Safety:** task text is set with `textContent`, so typing HTML into the box can't break the page.",
        "Try adding, ticking and deleting tasks in the preview.",
      ],
    },
    {
      match: /\bgame\b|guess/,
      title: "number guessing game",
      lang: "html",
      code: `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Guess the Number</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #101425; color: #fff; font-family: system-ui, sans-serif; text-align: center; }
  .box { padding: 30px; border-radius: 20px; background: #1b2140; width: min(360px, 90vw); }
  input { width: 120px; padding: 10px; font-size: 22px; text-align: center; border-radius: 10px; border: none; }
  button { margin-left: 6px; padding: 11px 18px; font-size: 16px; border: none; border-radius: 10px; background: #5ec8f2; cursor: pointer; }
  #msg { min-height: 28px; margin-top: 16px; font-size: 18px; }
</style>
</head>
<body>
  <div class="box">
    <h1>🎯 Guess the Number</h1>
    <p>I'm thinking of a number from 1 to 100.</p>
    <input id="guess" type="number" min="1" max="100"><button id="go">Guess</button>
    <div id="msg"></div>
    <p id="tries"></p>
  </div>
<script>
  let secret = Math.floor(Math.random() * 100) + 1;
  let tries = 0;
  const msg = document.getElementById("msg");

  function check() {
    const g = Number(document.getElementById("guess").value);
    if (!g || g < 1 || g > 100) { msg.textContent = "Enter a number from 1 to 100."; return; }
    tries++;
    if (g === secret) {
      msg.textContent = "🎉 Correct! It was " + secret + ". New number chosen!";
      console.log("Won in " + tries + " tries");
      secret = Math.floor(Math.random() * 100) + 1;
      tries = 0;
    } else {
      msg.textContent = g < secret ? "⬆ Higher!" : "⬇ Lower!";
    }
    document.getElementById("tries").textContent = tries ? "Tries: " + tries : "";
  }
  document.getElementById("go").onclick = check;
  document.getElementById("guess").addEventListener("keydown", (e) => e.key === "Enter" && check());
</script>
</body>
</html>`,
      notes: [
        "A random number from 1 to 100 is picked with `Math.random()`.",
        "Each guess gives a hint (higher or lower) and counts your tries.",
        "When you win, a new number is chosen so you can play again.",
      ],
    },
    {
      match: /website|web ?site|web ?page|landing|homepage|portfolio/,
      title: "website",
      lang: "html",
      code: `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>My Website</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, sans-serif; color: #1a1d26; }
  nav { display: flex; justify-content: space-between; align-items: center; padding: 18px 6vw; }
  nav a { margin-left: 20px; color: inherit; text-decoration: none; font-weight: 500; }
  .logo { font-weight: 800; font-size: 20px; }
  .hero { padding: 80px 6vw; text-align: center; color: #fff; background: linear-gradient(135deg, #8b7cf6, #5ec8f2); }
  .hero h1 { font-size: clamp(32px, 6vw, 56px); margin: 0 0 12px; }
  .hero p { font-size: 18px; opacity: .9; margin: 0 0 26px; }
  .btn { display: inline-block; padding: 13px 26px; border-radius: 999px; background: #fff; color: #5b4bd6; font-weight: 700; text-decoration: none; }
  .features { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 20px; padding: 60px 6vw; }
  .feature { padding: 24px; border-radius: 16px; background: #f4f4fb; }
  .feature h3 { margin-top: 0; }
  footer { padding: 30px; text-align: center; color: #777; }
</style>
</head>
<body>
  <nav>
    <div class="logo">✦ Brightside</div>
    <div><a href="#features">Features</a><a href="#contact">Contact</a></div>
  </nav>

  <section class="hero">
    <h1>Build something amazing</h1>
    <p>A simple, modern website made with HTML and CSS.</p>
    <a class="btn" href="#features" id="cta">Get started</a>
  </section>

  <section class="features" id="features">
    <div class="feature"><h3>⚡ Fast</h3><p>Plain HTML and CSS load instantly on any device.</p></div>
    <div class="feature"><h3>📱 Responsive</h3><p>The layout adapts from phones to large screens.</p></div>
    <div class="feature"><h3>🎨 Easy to style</h3><p>Change the colors in one gradient to rebrand it.</p></div>
  </section>

  <footer id="contact">© 2026 Brightside · hello@example.com</footer>

<script>
  document.getElementById("cta").addEventListener("click", () => console.log("Get started clicked!"));
</script>
</body>
</html>`,
      notes: [
        "**Nav bar, hero, features and footer** — the usual sections of a landing page.",
        "**Responsive:** the features grid uses `auto-fit` so it wraps on small screens, and the title uses `clamp()` to scale.",
        "To make it yours, change the text and the two colors in the gradient.",
      ],
    },
    {
      match: /palindrome/,
      title: "palindrome checker",
      lang: "javascript",
      py: `def is_palindrome(text):
    """True if text reads the same forwards and backwards (ignores case, spaces, punctuation)."""
    clean = "".join(ch.lower() for ch in text if ch.isalnum())
    return clean == clean[::-1]

for word in ["Racecar", "A man, a plan, a canal: Panama", "hello"]:
    print(f"{word!r}: {is_palindrome(word)}")`,
      code: `/**
 * Returns true if the text reads the same forwards and backwards.
 * Ignores letter case, spaces and punctuation.
 */
function isPalindrome(text) {
  const clean = text.toLowerCase().replace(/[^a-z0-9]/g, "");
  let left = 0;
  let right = clean.length - 1;
  while (left < right) {
    if (clean[left] !== clean[right]) return false;
    left++;
    right--;
  }
  return true;
}

for (const word of ["Racecar", "A man, a plan, a canal: Panama", "hello"]) {
  console.log(\`"\${word}": \${isPalindrome(word)}\`);
}`,
      notes: [
        "**Normalize** the text so `\"A man, a plan\"` becomes `\"amanaplan\"`.",
        "**Compare** characters from both ends moving inward — it stops at the first mismatch.",
      ],
    },
    {
      match: /fibonacci/,
      title: "Fibonacci sequence",
      lang: "javascript",
      py: `def fibonacci(n):
    """Return the first n Fibonacci numbers."""
    seq = [0, 1]
    while len(seq) < n:
        seq.append(seq[-1] + seq[-2])
    return seq[:n]

print("First 15 Fibonacci numbers:")
print(fibonacci(15))`,
      code: `// Returns the first n Fibonacci numbers.
function fibonacci(n) {
  const seq = [0, 1];
  while (seq.length < n) {
    seq.push(seq[seq.length - 1] + seq[seq.length - 2]);
  }
  return seq.slice(0, n);
}

console.log("First 15 Fibonacci numbers:");
console.log(fibonacci(15).join(", "));`,
      notes: [
        "Each number is the sum of the two before it: 0, 1, 1, 2, 3, 5, 8…",
        "It builds the list in a loop, which is much faster than the recursive version.",
      ],
    },
    {
      match: /fizz ?buzz/,
      title: "FizzBuzz",
      lang: "javascript",
      py: `for i in range(1, 21):
    if i % 15 == 0:
        print("FizzBuzz")
    elif i % 3 == 0:
        print("Fizz")
    elif i % 5 == 0:
        print("Buzz")
    else:
        print(i)`,
      code: `for (let i = 1; i <= 20; i++) {
  if (i % 15 === 0) console.log("FizzBuzz");
  else if (i % 3 === 0) console.log("Fizz");
  else if (i % 5 === 0) console.log("Buzz");
  else console.log(i);
}`,
      notes: [
        "`%` gives the remainder, so `i % 3 === 0` means \"divisible by 3\".",
        "Check 15 first, because numbers divisible by 15 are divisible by both 3 and 5.",
      ],
    },
    {
      match: /\bsort/,
      title: "sorting example",
      lang: "javascript",
      py: `def bubble_sort(items):
    items = list(items)
    for end in range(len(items) - 1, 0, -1):
        for i in range(end):
            if items[i] > items[i + 1]:
                items[i], items[i + 1] = items[i + 1], items[i]
    return items

nums = [42, 7, 19, 3, 88, 25]
print("Before:", nums)
print("After: ", bubble_sort(nums))`,
      code: `function bubbleSort(items) {
  const arr = [...items];
  for (let end = arr.length - 1; end > 0; end--) {
    for (let i = 0; i < end; i++) {
      if (arr[i] > arr[i + 1]) [arr[i], arr[i + 1]] = [arr[i + 1], arr[i]];
    }
  }
  return arr;
}

const nums = [42, 7, 19, 3, 88, 25];
console.log("Before:", nums.join(", "));
console.log("After: ", bubbleSort(nums).join(", "));
// Built-in way: numbers need a compare function
console.log("Built-in:", [...nums].sort((a, b) => a - b).join(", "));`,
      notes: [
        "Bubble sort swaps neighbors that are out of order; the biggest value \"bubbles\" to the end each pass.",
        "In real code use the built-in `sort` — with `(a, b) => a - b` for numbers.",
      ],
    },
    {
      match: /hello world|hello,? world|first program/,
      title: "Hello World",
      lang: "javascript",
      py: `name = "World"\nprint(f"Hello, {name}!")`,
      code: `const name = "World";\nconsole.log(\`Hello, \${name}!\`);`,
      notes: ["The classic first program: it prints a greeting."],
    },
  ];

  function answerCode(text) {
    const user = extractUserCode(text);
    if (user) {
      return `Here's your code — I'm running it now, and the output is printed right below it.\n\n\`\`\`${user.lang}\n${user.code}\n\`\`\`\n\n` +
        `*Offline mode can run code but can't review or explain it.*`;
    }
    const t = text.toLowerCase();
    const tpl = TEMPLATES.find((x) => x.match.test(t));
    if (tpl) {
      const py = /python/.test(t) && tpl.py;
      const lang = py ? "python" : tpl.lang;
      const code = py ? tpl.py : tpl.code;
      const lead = lang === "html"
        ? `Here's a working **${tpl.title}** in a single HTML file. The live preview is right under the code, so you can try it.`
        : `Here's a **${tpl.title}** in ${py ? "Python" : "JavaScript"}. The output is printed right under the code.`;
      return `${lead}\n\n\`\`\`${lang}\n${code}\n\`\`\`\n\n**How it works**\n${tpl.notes.map((n) => `- ${n}`).join("\n")}\n\n` +
        `*Offline template.*`;
    }
    return `I'm in **offline mode**, so I can't write new code from scratch yet. Here's what works right now:\n\n` +
      `- **Ready-made programs:** "build a calculator app", "make a to-do app", "make a website", "make a game", "fizzbuzz in python", "fibonacci", "palindrome checker", "sort a list"\n` +
      `- **Run your own code:** paste JavaScript, HTML or Python (ideally in a \`\`\` code block) and I'll run it and print the output.\n\n` +
      `Offline I can build the ready-made apps above.`;
  }

  /* =========================================================
     General / fallback
     ========================================================= */
  function capabilities(greeting) {
    return `${greeting ? "Hi there! 👋 " : ""}I'm running in **offline mode**. Right now I can:\n\n` +
      `- 🧮 **Solve math with steps** — \`(12 + 8) × 3 − 4²\`, \`2x + 5 = 17\`, \`x^2 - 5x + 6 = 0\`, \`15% of 80\`, \`sqrt(144)\`, \`sin(30°)\`\n` +
      `- 🎨 **Draw pictures** — "draw a cabin in snowy mountains at night", "draw a beach at sunset with a boat"\n` +
      `- 💻 **Build apps and run code** — "build a calculator app", "make a website", "fizzbuzz in python" — the output is printed right under the code\n` +
      `- ▶ **Run your own code** — paste JavaScript, HTML or Python\n\n` +
      `Lumen runs offline, so it can't answer general questions, essays or explanations.`;
  }

  function answer(mode, text, hasImages) {
    if (hasImages) return `Lumen runs offline and can't read photos. Type the problem out instead.`;
    if (mode === "image") return drawBoard(text);
    if (mode === "code") return answerCode(text);
    const math = solveMath(text);
    if (math) return math;
    return capabilities(/^\s*(hi|hello|hey|yo|good (morning|afternoon|evening))\b/i.test(text));
  }

  window.LocalAI = { detectMode, answer, solveMath, drawScene, drawBoard };
})();
