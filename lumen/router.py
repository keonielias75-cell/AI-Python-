"""Router: decides what kind of request this is and sends it to the matching handler.
  math    → handlers/math_solver.py
  drawing → handlers/drawing.py
  code    → handlers/code.py
  general → handlers/general.py
  agent   → handlers/agent.py   (Gemini managed agent; only when asked for explicitly)
"""
import re
import time

from .handlers.agent import handle_agent
from .handlers.code import handle_code
from .handlers.drawing import handle_drawing
from .handlers.general import handle_general
from .handlers.math_solver import extract_math, handle_math
from .prompts import MODE_TO_TYPE

HANDLERS = {"math": handle_math, "drawing": handle_drawing, "code": handle_code, "general": handle_general, "agent": handle_agent}

_F = re.ASCII | re.IGNORECASE
DRAWING = re.compile(r"\b(draw|drawing|sketch|paint|painting|picture|image|illustrat\w*|svg|logo|poster|wallpaper)\b", _F)
CODE = re.compile(r"\b(code|coding|function|program|script|javascript|typescript|python|java|c\+\+|html|css|sql|bug|debug|error|compile|algorithm|regex|api)\b|```", _F)
# "anime boy", "manga girl with red hair": a character request is a drawing even without the word "draw".
ANIME_CHARACTER = re.compile(r"\b(anime|manga|chibi)\b.*\b(boys?|girls?|guys?|man|woman|character|oc|waifu|husbando)\b", _F)
MATH = re.compile(r"\b(solve|equation|calculate|compute|simplify|evaluate|derivative|integral|algebra|geometry|fraction|percent|math)\b", _F)


def classify(request):
    """Pick a request type from an explicit type, the site's mode, or the text itself."""
    prompt = request.get("prompt") or ""
    rtype, mode = request.get("type"), request.get("mode")
    if rtype and rtype != "auto":
        return rtype
    if mode and mode in MODE_TO_TYPE and mode != "general":
        return MODE_TO_TYPE[mode]
    if DRAWING.search(prompt) or ANIME_CHARACTER.search(prompt):
        return "drawing"
    if CODE.search(prompt):
        return "code"
    try:
        has_equation = bool(extract_math(prompt))
    except Exception:
        has_equation = False
    if has_equation or MATH.search(prompt):
        return "math"
    return "general"


def solve(request, on_text=None):
    """Solve one request: { prompt, type?, mode?, images?, history?, effort?, agent_state? }.
    on_text (optional) receives the answer as it's produced (for streaming)."""
    kind = classify(request)
    started = time.perf_counter()
    result = HANDLERS[kind](
        prompt=request.get("prompt") or "",
        images=request.get("images") or [],
        history=request.get("history") or [],
        effort=request.get("effort") or "medium",
        on_text=on_text,
        **({"agent_state": request.get("agent_state")} if kind == "agent" else {}),
    )
    return {**result, "input": request.get("prompt"), "ms": round((time.perf_counter() - started) * 1000)}
