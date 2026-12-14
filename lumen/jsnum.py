"""JavaScript-style number helpers, so the Python port prints numbers exactly like the original site.

JS and Python differ in small ways: Math.round rounds .5 up (Python rounds to even),
String(1e21) is "1e+21", (2.5).toFixed(0) is "3", and 1/0 is Infinity instead of an error.
"""
import math
from decimal import ROUND_HALF_UP, Decimal

INF = math.inf
NAN = math.nan


def is_finite(v) -> bool:
    return isinstance(v, (int, float)) and math.isfinite(v)


def js_round(v: float) -> float:
    """Math.round: halves go up (toward +∞)."""
    if not math.isfinite(v):
        return v
    return float(math.floor(v + 0.5))


def js_str(v) -> str:
    """String(number) in JavaScript."""
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, int):
        return str(v)
    if math.isnan(v):
        return "NaN"
    if math.isinf(v):
        return "Infinity" if v > 0 else "-Infinity"
    if v == 0:
        return "0"
    a = abs(v)
    if 1e-7 <= a < 1e21:
        if v == int(v):
            return str(int(v))
        s = format(Decimal(repr(v)), "f")
        return s
    # Exponent form, JS style: 1.5e-7, 1e+21
    mant, exp = repr(v).split("e") if "e" in repr(v) else (repr(v), "0")
    if mant.endswith(".0"):
        mant = mant[:-2]
    e = int(exp)
    return f"{mant}e{'+' if e >= 0 else '-'}{abs(e)}"


def to_precision(v: float, p: int) -> float:
    """+v.toPrecision(p): round to p significant digits, back to a number."""
    if not math.isfinite(v):
        return v
    return float(f"{v:.{p}g}")


def to_fixed(v: float, digits: int) -> str:
    """Number.prototype.toFixed (ties round away from zero, on the exact binary value)."""
    q = Decimal(1).scaleb(-digits)
    if v == 0:
        v = 0.0  # JS prints -0 as "0"
    d = Decimal(v).quantize(q, rounding=ROUND_HALF_UP)
    s = format(d, "f")
    return s


def is_integer(v) -> bool:
    """Number.isInteger."""
    return isinstance(v, (int, float)) and math.isfinite(v) and v == int(v)
