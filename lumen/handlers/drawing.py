"""Drawing handler
- With Gemini: Gemini draws a full SVG from the description
- Offline: composes a scene from keywords (sky, sun/moon, mountains,
  snow, trees, cabin, water, flowers, stars…)
Every SVG is sanitized before it is returned.
"""
import re

from ..ai import ask_ai, has_ai, to_api_messages
from ..jsnum import to_fixed
from .anime import compose_anime, wants_anime
from .human_body import compose_human_body, wants_human_body
from ..prompts import SYSTEM_PROMPTS
from ..safe_svg import extract_svg, sanitize_svg

M32 = 0xFFFFFFFF


def _imul(a, b):
    return (a * b) & M32


def rng(seed_text):
    """Deterministic randomness: the same prompt always gives the same picture (same numbers as the JS version)."""
    h = 2166136261
    for ch in seed_text:
        code = ord(ch)
        if code > 0xFFFF:  # JS charCodeAt(0) of an astral character is its high surrogate
            code = 0xD800 + ((code - 0x10000) >> 10)
        h = _imul(h ^ code, 16777619)
    state = [h]

    def r():
        h = state[0]
        h = _imul(h ^ (h >> 15), 2246822507)
        h = _imul(h ^ (h >> 13), 3266489909)
        h ^= h >> 16
        state[0] = h
        return h / 4294967296

    return r


def has(text, *words):
    return any(re.search(rf"\b{w}", text, re.ASCII | re.IGNORECASE) for w in words)


def read_scene(prompt):
    t = prompt.lower()
    if has(t, "night", "moon", "star", "midnight"):
        time = "night"
    elif has(t, "sunset", "sunrise", "dusk", "dawn", "evening", "golden"):
        time = "sunset"
    else:
        time = "day"
    snow = has(t, "snow", "winter", "ice", "frozen", "christmas")
    return {
        "time": time,
        "snow": snow,
        "mountains": has(t, "mountain", "hill", "alps", "peak", "valley") or snow,
        "water": has(t, "lake", "ocean", "sea", "river", "beach", "pond", "water"),
        "beach": has(t, "beach", "desert", "sand"),
        "house": has(t, "cabin", "house", "home", "cottage", "hut", "barn"),
        "glow": has(t, "glow", "cozy", "warm", "light", "window") or time != "day",
        "trees": has(t, "tree", "forest", "wood", "pine", "cabin", "park", "jungle") or (snow and not has(t, "beach")),
        "flowers": has(t, "flower", "garden", "meadow", "spring", "tulip", "rose"),
        "clouds": time == "day" or has(t, "cloud"),
    }


PALETTES = {
    "day": {"sky": ["#5aa9f0", "#bfe3ff"], "body": "#fff6c9", "mtn": ["#6d7fa6", "#4a5a80"], "ground": "#5fae5a"},
    "sunset": {"sky": ["#2b2a6b", "#ef6f6c", "#ffc27a"], "body": "#ffe08a", "mtn": ["#5a3f73", "#3b2a55"], "ground": "#4c6b46"},
    "night": {"sky": ["#070b24", "#1d2b5c"], "body": "#f3f0d7", "mtn": ["#2b3560", "#1b2245"], "ground": "#24374a"},
}


def _f0(v):
    return to_fixed(v, 0)


def compose_svg(prompt):
    s = read_scene(prompt)
    r = rng(prompt)
    pal = PALETTES[s["time"]]
    out = []
    horizon = 660 if s["water"] else 700
    ground_color = "#eef3fb" if s["snow"] else "#e8cf98" if s["beach"] else pal["ground"]

    n = len(pal["sky"])
    sky_stops = "".join(f'<stop offset="{to_fixed(i / (n - 1), 2)}" stop-color="{c}"/>' for i, c in enumerate(pal["sky"]))
    out.append(f"""<defs>
  <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">{sky_stops}</linearGradient>
  <linearGradient id="water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{pal['sky'][-1]}" stop-opacity=".9"/><stop offset="1" stop-color="{pal['mtn'][1]}"/></linearGradient>
  <linearGradient id="mtnA" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{pal['mtn'][0]}"/><stop offset="1" stop-color="{pal['mtn'][1]}"/></linearGradient>
  <radialGradient id="glow"><stop offset="0" stop-color="{pal['body']}" stop-opacity=".9"/><stop offset="1" stop-color="{pal['body']}" stop-opacity="0"/></radialGradient>
  <radialGradient id="window"><stop offset="0" stop-color="#ffe9a8"/><stop offset=".6" stop-color="#ffb347"/><stop offset="1" stop-color="#ff8c1a" stop-opacity="0"/></radialGradient>
  <filter id="soft"><feGaussianBlur stdDeviation="6"/></filter>
</defs>""")
    out.append('<rect width="1024" height="1024" fill="url(#sky)"/>')

    if s["time"] == "night":
        for _ in range(90):
            cx, cy, rad, op = _f0(r() * 1024), _f0(r() * 520), to_fixed(r() * 1.8 + 0.4, 1), to_fixed(r() * 0.6 + 0.4, 2)
            out.append(f'<circle cx="{cx}" cy="{cy}" r="{rad}" fill="#fff" opacity="{op}"/>')

    # Sun or moon, with a soft halo.
    bx = 250 + r() * 520
    by = horizon - 150 if s["time"] == "sunset" else 190
    out.append(f'<circle cx="{_f0(bx)}" cy="{by}" r="210" fill="url(#glow)"/>')
    if s["time"] == "night":
        # Crescent moon: a full disc with a second disc masked out of it.
        out.append(f'<mask id="crescent"><rect width="1024" height="1024" fill="#fff"/><circle cx="{_f0(bx + 26)}" cy="{by - 14}" r="52" fill="#000"/></mask>')
        out.append(f'<circle cx="{_f0(bx)}" cy="{by}" r="58" fill="{pal["body"]}" mask="url(#crescent)"/>')
    else:
        out.append(f'<circle cx="{_f0(bx)}" cy="{by}" r="78" fill="{pal["body"]}"/>')

    if s["clouds"] and s["time"] != "night":
        for _ in range(3):
            cx, cy, w = 120 + r() * 780, 110 + r() * 200, 1 + r() * 0.6
            out.append(
                f'<g opacity=".85" fill="#fff" filter="url(#soft)"><ellipse cx="{_f0(cx)}" cy="{_f0(cy)}" rx="{_f0(90 * w)}" ry="30"/>'
                f'<ellipse cx="{_f0(cx + 50)}" cy="{_f0(cy - 22)}" rx="{_f0(60 * w)}" ry="32"/></g>'
            )

    if s["mountains"]:
        for layer, base, height, fill in ((0, horizon, 430, "url(#mtnA)"), (1, horizon + 10, 300, pal["mtn"][1])):
            d = f"M0 {base}"
            peaks = []
            step = 128 + layer * 40
            for x in range(0, 1025, step):
                y = base - height * (0.45 + r() * 0.55)
                peaks.append((x + 64, y))
                d += f" L{x + 64} {_f0(y)} L{x + 128 + layer * 40} {_f0(base - height * 0.25 * r())}"
            out.append(f'<path d="{d} L1024 {base} Z" fill="{fill}" opacity="{1 if layer else 0.85}"/>')
            if s["snow"] and layer == 0:
                for px, py in peaks:
                    out.append(f'<path d="M{px} {_f0(py)} l-38 60 l18 -8 l20 16 l20 -16 l18 8 Z" fill="#f4f8ff"/>')

    if s["water"]:
        out.append(f'<rect y="{horizon}" width="1024" height="{1024 - horizon}" fill="url(#water)"/>')
        out.append(f'<ellipse cx="{_f0(bx)}" cy="{horizon + 70}" rx="70" ry="160" fill="{pal["body"]}" opacity=".25" filter="url(#soft)"/>')
        for _ in range(14):
            x, y, w = _f0(r() * 900), _f0(horizon + 20 + r() * 300), _f0(40 + r() * 120)
            out.append(f'<rect x="{x}" y="{y}" width="{w}" height="3" rx="1.5" fill="#fff" opacity=".25"/>')
        out.append(f'<path d="M0 {horizon + 210} Q 512 {horizon + 150} 1024 {horizon + 230} L1024 1024 L0 1024 Z" fill="{ground_color}"/>')
    else:
        out.append(f'<path d="M0 {horizon} Q 300 {horizon - 40} 600 {horizon} T 1024 {horizon - 10} L1024 1024 L0 1024 Z" fill="{ground_color}"/>')

    ground_y = horizon + 200 if s["water"] else horizon

    if s["trees"]:
        pine = s["snow"] or s["mountains"] or bool(re.search(r"pine|forest", prompt, re.I))
        for _ in range(9):
            x, scale, y = r() * 1024, 0.6 + r() * 0.8, ground_y + 20 + r() * 120
            head = f'<g transform="translate({_f0(x)} {_f0(y)}) scale({to_fixed(scale, 2)})">'
            if pine:
                cap = '<path d="M0 -190 L-22 -140 L22 -140 Z" fill="#f4f8ff"/>' if s["snow"] else ""
                out.append(f'{head}<rect x="-8" y="-20" width="16" height="30" fill="#4a3425"/><path d="M0 -190 L-70 -20 L70 -20 Z" fill="#1f4d3a"/><path d="M0 -190 L-50 -90 L50 -90 Z" fill="#2a6a4d"/>{cap}</g>')
            else:
                out.append(f'{head}<rect x="-9" y="-60" width="18" height="70" fill="#5b3b28"/><circle cy="-110" r="70" fill="#3f8f4a"/><circle cx="-30" cy="-90" r="45" fill="#4ea45a"/></g>')

    if s["house"]:
        hx, hy = 420 + r() * 120, ground_y + 140
        planks = "".join(f'<rect x="-110" y="{-120 + i * 22}" width="220" height="3" fill="#5e3720"/>' for i in range(6))
        glow = '<circle cx="-62" cy="-70" r="70" fill="url(#window)" opacity=".8"/><circle cx="62" cy="-70" r="70" fill="url(#window)" opacity=".8"/>' if s["glow"] else ""
        pane = "#ffd27a" if s["glow"] else "#9cc6e8"
        out.append(f"""<g transform="translate({_f0(hx)} {_f0(hy)})">
  <rect x="-110" y="-120" width="220" height="130" fill="#7a4a2e"/>
  {planks}
  <path d="M-140 -115 L0 -230 L140 -115 Z" fill="{'#f4f8ff' if s['snow'] else '#4a2c1d'}"/>
  <rect x="50" y="-215" width="26" height="60" fill="#5e3720"/>
  <rect x="-25" y="-60" width="50" height="70" fill="#3b2416"/>
  {glow}
  <rect x="-85" y="-92" width="46" height="40" fill="{pane}" stroke="#3b2416" stroke-width="5"/>
  <rect x="39" y="-92" width="46" height="40" fill="{pane}" stroke="#3b2416" stroke-width="5"/>
</g>""")

    if s["flowers"]:
        colors = ["#ff6b8b", "#ffd166", "#c77dff", "#ff9f43", "#ffffff"]
        for i in range(40):
            x, y = r() * 1024, ground_y + 60 + r() * (1024 - ground_y - 80)
            out.append(f'<circle cx="{_f0(x)}" cy="{_f0(y)}" r="{to_fixed(5 + r() * 6, 1)}" fill="{colors[i % len(colors)]}"/>')

    if s["snow"]:
        for _ in range(120):
            cx, cy, rad, op = _f0(r() * 1024), _f0(r() * 1024), to_fixed(r() * 3 + 1, 1), to_fixed(r() * 0.5 + 0.4, 2)
            out.append(f'<circle cx="{cx}" cy="{cy}" r="{rad}" fill="#fff" opacity="{op}"/>')

    svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">\n' + "\n".join(out) + "\n</svg>"
    parts = [k for k, v in s.items() if v is True and k not in ("glow", "clouds")]
    caption = f"A {s['time']} scene{' with ' + ', '.join(parts) if parts else ''}."
    return {"svg": svg, "scene": s, "caption": caption}


# ---------- Handler ----------
def handle_drawing(prompt="", images=None, history=None, effort=None, on_text=None, **_):
    # Anime characters: the cel-shaded portrait drawer (see anime.py). Checked first: "anime girl" is also a person.
    # People and the human body: the proportion-based figure drawer (see human_body.py).
    composer = compose_anime if wants_anime(prompt) else compose_human_body if wants_human_body(prompt) else None
    if not images and composer:
        result = composer(prompt)
        markdown = "```svg\n" + result["svg"] + "\n```\n\n" + result["caption"]
        if on_text:
            on_text(markdown)
        return {"type": "drawing", "source": "local", "svg": sanitize_svg(result["svg"]),
                "caption": result["caption"], "markdown": markdown}
    if has_ai():
        text = ask_ai(SYSTEM_PROMPTS["drawing"], to_api_messages(history, prompt, images), effort, on_text)["text"]
        svg = sanitize_svg(extract_svg(text) or "")
        if svg:
            caption = re.sub(r"```svg[\s\S]*?```", "", text, count=1, flags=re.I).strip()
            return {"type": "drawing", "source": "ai", "svg": svg, "caption": caption,
                    "markdown": "```svg\n" + svg + "\n```\n\n" + caption}
        # Gemini didn't return a usable SVG: fall through to the offline composer.
    result = compose_svg(prompt)
    markdown = "```svg\n" + result["svg"] + "\n```\n\n" + result["caption"]
    if on_text:
        on_text(markdown)
    return {"type": "drawing", "source": "local", "svg": sanitize_svg(result["svg"]), "caption": result["caption"],
            "scene": result["scene"], "markdown": markdown}
