"""Anime portrait drawer: an original character in modern anime cel style, as an SVG bust portrait.

The style rules (learned from anime reference art) and where each one is drawn:
1. EYES carry the face: big, tall, set low on the head (on the halfway line of the face).
   Iris = a dark-top → bright-bottom gradient, big pupil, a dark lid shadow across the top,
   two white highlights. A THICK black upper lash line with a flick at the outer corner;
   only a thin lower lid line. Thin eyebrows drawn OVER the bangs (an anime convention).     → draw_eye()
2. FACE: wide cheeks narrowing to a pointed V chin; the nose is a tiny tick, the mouth a short
   curve; light blush with hatch lines.                                                     → face()
3. HAIR is made of CLUMPS that end in sharp points: back hair, a crown, bangs over the
   forehead, side locks framing the face. Three tones: base, cel shadow, and a shiny
   "angel ring" highlight band; thin strand lines inside the clumps.                        → hair_*()
4. CEL SHADING: flat colors plus ONE hard-edged shadow tone: the bangs cast a jagged shadow on
   the forehead, the chin casts one on the neck, one side of the jaw is in shade.
5. LINE ART: dark warm outlines, heavier on the outside of shapes, thin inside.
6. Accessories and clothes with fold lines (choker, straps, an open jacket).
7. A bright background: sky gradient, soft clouds, sparkles, light rays.

BOY vs GIRL: the same face plan, with these changes for a boy (style = "boy"):
- eyes narrower and sharper, smaller iris, thin lash line with no flick, one highlight   → BOY_EYE / draw_eye()
- brows thick, straight and low, close to the eyes                                       → brows()
- longer face with an angular jaw and a flatter chin; little or no blush                 → BOY_FACE / face()
- short spiky hair ending at the nape, short side locks, a few spikes on the crown       → hair_*()
- thicker neck with an Adam's apple, broad square shoulders                              → body()
- crew-neck T-shirt under the open jacket instead of a tank top and choker               → clothes()

Everything is in a 1024×1024 canvas; the face is centered on x = 512 and mirrored where symmetric.
"""
import re

W = 1024
CX = 512
LINE = "#2a1a1e"
HEAD_SCALE = 1.14  # anime heads are big for the body

HAIR = {  # name: (base, shadow, highlight)
    "silver": ("#d9dde4", "#a7adbb", "#ffffff"), "white": ("#eef0f4", "#c3c8d4", "#ffffff"),
    "blonde": ("#f6d77a", "#d9a94a", "#fff4c9"), "pink": ("#f7a8c8", "#d97aa3", "#ffe0ee"),
    "black": ("#2e2c38", "#1a1922", "#6c6a86"), "brown": ("#8a5a3c", "#5f3b26", "#c79a72"),
    "red": ("#d8463f", "#a12b2b", "#ff9a86"), "blue": ("#5b8fe0", "#3a62b0", "#b9d4ff"),
    "purple": ("#9d7ad8", "#6c4fae", "#dccbff"), "green": ("#5fbf8f", "#3b8d66", "#c4f2da"),
    "orange": ("#f39a4a", "#c86c25", "#ffd3a8"),
}
EYES = {  # name: (dark top, bright bottom)
    "gold": ("#a8620a", "#ffd23f"), "amber": ("#a8620a", "#ffd23f"), "yellow": ("#a8620a", "#ffe44d"),
    "blue": ("#1d4fa8", "#6fd2ff"), "cyan": ("#11789a", "#7ff0ff"), "green": ("#1c6b3e", "#8be08a"),
    "red": ("#7a0f1f", "#ff5a5a"), "purple": ("#4b237f", "#c08cff"), "brown": ("#4a2a16", "#b9783f"),
    "pink": ("#8a2350", "#ff9ccc"), "grey": ("#3b4250", "#aab4c4"), "gray": ("#3b4250", "#aab4c4"),
}
SKIN = ("#ffe9dc", "#f5c3b0", "#ffb3b3")  # base, cel shadow, blush


def _f(v):
    return f"{v:.1f}".rstrip("0").rstrip(".")


def P(*pts):
    """'x,y x,y …' helper for readability."""
    return " ".join(f"{_f(x)} {_f(y)}" for x, y in pts)


def mirror_path(d):
    """Mirror an absolute path (M/L/C/Q/Z with numbers only) across x = 512."""
    out, toks, i, is_x = [], re.findall(r"[MLCQZ]|-?\d+(?:\.\d+)?", d), 0, True
    for t in toks:
        if t in "MLCQZ":
            out.append(t)
            is_x = True
        else:
            v = float(t)
            out.append(_f(W - v) if is_x else _f(v))
            is_x = not is_x
    return " ".join(out)


def spike(x0, x1, root_y, tx, ty, bend=0.0, root_y1=None):
    """One hair clump: a root from (x0, root_y) to (x1, root_y1) that tapers to a sharp tip (tx, ty).
    bend pushes both sides sideways, so the clump curves like a lock of hair."""
    ry1 = root_y if root_y1 is None else root_y1
    c0 = ((x0 + tx) / 2 + bend - (x1 - x0) * 0.15, (root_y + ty) / 2)
    c1 = ((x1 + tx) / 2 + bend + (x1 - x0) * 0.15, (ry1 + ty) / 2)
    return f"M{P((x0, root_y))} Q{P(c0, (tx, ty))} Q{P(c1, (x1, ry1))} Z"


def spike_sides(x0, x1, root_y, tx, ty, bend=0.0, root_y1=None):
    """The two outer edges of spike() as an open path: outline a clump without a line across its root."""
    return spike(x0, x1, root_y, tx, ty, bend, root_y1)[:-2]


# ---------- Reading the prompt ----------
def read_prompt(prompt):
    t = prompt.lower()

    def pick(table, pattern, default):
        for name in table:
            if re.search(pattern.format(name), t):
                return name
        return default

    boy = re.search(r"\b(boys?|guys?|man|men|male|husbando|bishounen|bishonen|prince|dude|he|him|his|boyfriend)\b", t)
    girl = re.search(r"\b(girls?|woman|women|female|waifu|princess|lady|she|her|girlfriend)\b", t)
    style = "boy" if boy and not (girl and girl.start() < boy.start()) else "girl"
    hair = pick(HAIR, r"\b{}(?:e)?[- ]?(?:haired|hair)\b", None) or pick(HAIR, r"\b{}\b(?![- ]?eye)", None) \
        or ("black" if style == "boy" else "silver")
    eyes = pick(EYES, r"\b{}[- ]?eye", None) or ("gold" if hair in ("silver", "white", "black") else "blue")
    if re.search(r"\b(grin\w*|laugh\w*|happy|excited|fangs?)\b", t):
        mood = "grin"
    elif re.search(r"\b(serious|calm|neutral|cool|stoic)\b", t):
        mood = "neutral"
    else:
        mood = "smile"
    if re.search(r"\b(sunset|dusk|evening|golden)\b", t):
        sky = "sunset"
    elif re.search(r"\b(night|moon|stars?)\b", t):
        sky = "night"
    elif re.search(r"\b(plain|grey|gray|studio|character sheet)\b", t):
        sky = "plain"
    else:
        sky = "day"
    return {"style": style, "hair": hair, "eyes": eyes, "mood": mood, "sky": sky}


def wants_anime(prompt):
    return bool(re.search(r"\b(anime|manga|waifu|chibi|kawaii|otaku|cel[- ]shad\w*)\b", prompt, re.I))


# ---------- Background ----------
def background(sky):
    tops = {"day": ("#2f7fd9", "#9fd3f5", "#e9f6ff"), "sunset": ("#5a3d8f", "#f08a6b", "#ffd9a0"),
            "night": ("#0d1430", "#24346b", "#3f4f8a"), "plain": ("#d7d8dc", "#d7d8dc", "#e4e5e8")}[sky]
    out = [
        f'<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{tops[0]}"/>'
        f'<stop offset=".6" stop-color="{tops[1]}"/><stop offset="1" stop-color="{tops[2]}"/></linearGradient>',
        f'<rect width="{W}" height="{W}" fill="url(#sky)"/>',
    ]
    if sky == "plain":
        return out
    glow = {"day": "#ffffff", "sunset": "#ffe2a8", "night": "#e8ecff"}[sky]
    out.append(f'<radialGradient id="sun"><stop offset="0" stop-color="{glow}"/><stop offset=".35" stop-color="{glow}" stop-opacity=".9"/>'
               f'<stop offset="1" stop-color="{glow}" stop-opacity="0"/></radialGradient>')
    out.append(f'<circle cx="190" cy="{830 if sky != "night" else 170}" r="{260 if sky != "night" else 120}" fill="url(#sun)"/>')
    if sky == "night":
        stars = [(80, 90), (300, 60), (860, 110), (950, 260), (120, 320), (760, 50), (900, 420), (60, 520), (980, 600), (250, 250)]
        out += [f'<circle cx="{x}" cy="{y}" r="{1.5 + (x % 3)}" fill="#fff" opacity=".85"/>' for x, y in stars]
        return out
    # Light rays.
    for x0, w, op in ((230, 3, .55), (320, 2, .35), (130, 2, .3)):
        out.append(f'<path d="M{x0} 0 L{x0 - 60} 820" stroke="#fff" stroke-width="{w}" opacity="{op}"/>')
    # Puffy clouds: clusters of circles with a flat cel-shaded bottom.
    cloud, shade = ("#ffffff", "#d6e3f5") if sky == "day" else ("#ffd2c2", "#e7a2a6")
    for cx, cy, s in ((60, 760, 1.2), (980, 700, 1.0), (930, 300, .7), (40, 210, .6)):
        balls = [(-80, 20, 60), (-30, -20, 75), (40, -5, 70), (95, 25, 55), (0, 40, 70)]
        for dx, dy, r in balls:
            out.append(f'<circle cx="{_f(cx + dx * s)}" cy="{_f(cy + dy * s + 14 * s)}" r="{_f(r * s)}" fill="{shade}"/>')
        for dx, dy, r in balls:
            out.append(f'<circle cx="{_f(cx + dx * s)}" cy="{_f(cy + dy * s)}" r="{_f(r * s)}" fill="{cloud}" opacity=".95"/>')
    # Sparkles.
    for x, y, r in ((300, 140, 4), (420, 90, 3), (860, 520, 5), (110, 470, 3), (980, 160, 3), (760, 230, 4), (200, 600, 3)):
        out.append(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#e8fbff" opacity=".8"/>')
    return out


# ---------- Body, clothes ----------
BOY_TORSO = ("M458 680 C430 730 320 748 200 786 C130 812 100 905 84 1024 L940 1024 "
             "C924 905 894 812 824 786 C704 748 594 730 566 680 Z")


def body(style="girl"):
    s, sh = SKIN[0], SKIN[1]
    out = []
    if style == "boy":  # broad, square shoulders and a thicker neck
        torso, neck, nx = BOY_TORSO, "M452 560 L446 705 Q512 740 578 705 L572 560 Z", 14
    else:
        torso = ("M466 680 C440 740 330 762 232 800 C168 826 138 905 118 1024 L906 1024 "
                 "C886 905 856 826 792 800 C694 762 584 740 558 680 Z")
        neck, nx = "M470 560 L465 705 Q512 735 559 705 L554 560 Z", 0
    out.append(f'<path d="{torso}" fill="{s}" stroke="{LINE}" stroke-width="4" stroke-linejoin="round"/>')
    out.append(f'<path d="{neck}" fill="{s}" stroke="{LINE}" stroke-width="4"/>')
    # Cel shadow the chin casts on the neck, and the shaded side of the neck.
    out.append(f'<path d="M{467 - nx} 585 Q512 668 {557 + nx} 585 L{557 + nx} 655 Q512 705 {466 - nx} 655 Z" fill="{sh}"/>')
    out.append(f'<path d="M{540 + nx} 640 L{557 + nx} 640 L{559 + nx} 705 L{540 + nx} 712 Z" fill="{sh}"/>')
    if style == "boy":  # Adam's apple
        out.append(f'<path d="M504 676 Q512 668 520 676" fill="none" stroke="{LINE}" stroke-width="2.2" stroke-linecap="round" opacity=".6"/>')
    # Collarbones and the pit of the neck.
    out.append(f'<path d="M400 812 Q440 800 488 812 M624 812 Q584 800 536 812 M505 760 Q512 772 519 760" '
               f'fill="none" stroke="{LINE}" stroke-width="2.2" stroke-linecap="round" opacity=".55"/>')
    return out


def boy_clothes():
    """Crew-neck T-shirt under an open jacket on broad shoulders."""
    out = []
    shirt = ("M200 786 C130 812 100 905 84 1024 L940 1024 C924 905 894 812 824 786 "
             "C740 760 640 746 598 732 Q512 776 426 732 C384 746 284 760 200 786 Z")
    out.append(f'<path d="{shirt}" fill="#f1f1f4" stroke="{LINE}" stroke-width="4" stroke-linejoin="round"/>')
    out.append(f'<path d="M426 732 Q512 776 598 732" fill="none" stroke="#c9c9d3" stroke-width="9"/>')  # ribbed collar
    out.append(f'<path d="M426 732 Q512 776 598 732" fill="none" stroke="{LINE}" stroke-width="3"/>')
    # Cel shadow on the shirt under the collar and a couple of folds.
    out.append('<path d="M440 750 Q512 800 584 750 Q512 790 440 750 Z" fill="#d4d4de"/>')
    out.append(f'<path d="M420 900 Q470 930 520 910 M560 960 Q600 940 640 965" fill="none" stroke="#b9b9c6" stroke-width="3" stroke-linecap="round"/>')
    jacket_l = "M200 786 C130 812 100 905 84 1024 L340 1024 C334 940 322 870 300 800 C284 784 240 778 214 782 Z"
    for d in (jacket_l, mirror_path(jacket_l)):
        out.append(f'<path d="{d}" fill="#34323f" stroke="{LINE}" stroke-width="4" stroke-linejoin="round"/>')
    stripe = "M196 800 C150 846 130 930 122 1024"
    for d in (stripe, mirror_path(stripe)):
        out.append(f'<path d="{d}" fill="none" stroke="#e9a93b" stroke-width="8"/>')
    folds = "M306 880 Q294 940 306 1010 M270 860 Q250 930 264 1000"
    for d in (folds, mirror_path(folds)):
        out.append(f'<path d="{d}" fill="none" stroke="{LINE}" stroke-width="2" opacity=".6"/>')
    collar = "M214 782 C246 764 284 768 304 788 L300 836 C290 812 262 796 214 782 Z"
    for d in (collar, mirror_path(collar)):
        out.append(f'<path d="{d}" fill="#43404f" stroke="{LINE}" stroke-width="3" stroke-linejoin="round"/>')
    return out


def clothes(hair_shadow, style="girl"):
    if style == "boy":
        return boy_clothes()
    out = []
    # Dark tank top with straps.
    top = "M352 1024 L370 900 Q512 972 654 900 L672 1024 Z"
    out.append(f'<path d="{top}" fill="#24232b" stroke="{LINE}" stroke-width="4" stroke-linejoin="round"/>')
    out.append(f'<path d="M372 906 Q512 976 652 906" fill="none" stroke="#4a4856" stroke-width="3"/>')  # rim light
    for d in ("M392 790 L414 788 L392 906 L372 900 Z", "M610 788 L632 790 L652 900 L632 906 Z"):
        out.append(f'<path d="{d}" fill="#24232b" stroke="{LINE}" stroke-width="3" stroke-linejoin="round"/>')
    # Open jacket hanging off the shoulders, with a colored stripe and fold lines.
    jacket_l = "M232 800 C168 826 138 905 118 1024 L332 1024 C326 940 318 870 302 806 C290 796 262 792 246 796 Z"
    for d in (jacket_l, mirror_path(jacket_l)):
        out.append(f'<path d="{d}" fill="#34323f" stroke="{LINE}" stroke-width="4" stroke-linejoin="round"/>')
    stripe = "M226 812 C186 850 166 930 156 1024"
    for d in (stripe, mirror_path(stripe)):
        out.append(f'<path d="{d}" fill="none" stroke="#e9a93b" stroke-width="7"/>')
    folds = "M300 880 Q290 940 300 1010 M268 860 Q250 930 262 1000"
    for d in (folds, mirror_path(folds)):
        out.append(f'<path d="{d}" fill="none" stroke="{LINE}" stroke-width="2" opacity=".6"/>')
    collar = "M246 796 C270 780 300 784 318 800 L300 840 C292 818 274 806 246 796 Z"
    for d in (collar, mirror_path(collar)):
        out.append(f'<path d="{d}" fill="#43404f" stroke="{LINE}" stroke-width="3" stroke-linejoin="round"/>')
    # Choker with a small ring.
    out.append(f'<path d="M466 648 Q512 668 558 648 L559 670 Q512 690 465 670 Z" fill="#1c1b22" stroke="{LINE}" stroke-width="2"/>')
    out.append('<circle cx="512" cy="694" r="9" fill="none" stroke="#e9b949" stroke-width="3.5"/>')
    return out


# ---------- Head ----------
FACE = ("M354 360 C354 296 412 212 512 206 C612 212 670 296 670 360 C670 440 656 500 622 546 "
        "C586 592 546 614 512 620 C478 614 438 592 402 546 C368 500 354 440 354 360 Z")


# A boy's face: longer, with an angular jaw corner and a flatter, wider chin.
BOY_FACE = ("M356 360 C356 296 412 212 512 206 C612 212 668 296 668 360 L662 470 C658 500 648 520 632 540 "
            "L548 614 Q512 630 476 614 L392 540 C376 520 366 500 362 470 Z")


def face(style="girl"):
    s, sh, blush = SKIN
    shape = BOY_FACE if style == "boy" else FACE
    out = [f'<clipPath id="faceclip"><path d="{shape}"/></clipPath>']
    # Ears (mostly hidden by side locks).
    ear = "M360 420 C336 410 326 440 334 470 C340 495 356 505 368 498 Z"
    for d in (ear, mirror_path(ear)):
        out.append(f'<path d="{d}" fill="{s}" stroke="{LINE}" stroke-width="3"/>')
    out.append(f'<path d="{shape}" fill="{s}" stroke="{LINE}" stroke-width="4.5" stroke-linejoin="round"/>')
    # Shaded side of the jaw (light comes from the upper left).
    out.append(f'<path d="M662 470 C654 510 632 540 600 566 C622 530 642 500 650 470 Z" fill="{sh}" clip-path="url(#faceclip)"/>')
    if style == "boy":  # no blush; a longer nose line with a small shadow
        out.append(f'<path d="M522 494 L512 528 L524 531" fill="none" stroke="{LINE}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" opacity=".8"/>')
        out.append(f'<path d="M524 500 L516 526 L526 528 Z" fill="{sh}"/>')
        return out
    # Blush with hatching.
    for cx in (430, 594):
        out.append(f'<ellipse cx="{cx}" cy="522" rx="38" ry="13" fill="{blush}" opacity=".45"/>')
        out.append(f'<path d="M{cx - 18} 528 l8 -12 M{cx - 4} 528 l8 -12 M{cx + 10} 528 l8 -12" stroke="#e98a8a" stroke-width="2" stroke-linecap="round" opacity=".7"/>')
    # Nose: a tiny tick and a dot of shadow.
    out.append(f'<path d="M518 512 L512 528 L520 530" fill="none" stroke="{LINE}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" opacity=".75"/>')
    return out


def mouth(mood, style="girl"):
    if style == "boy":  # smaller and flatter; the grin is a lopsided open smirk
        if mood == "grin":
            return [f'<path d="M486 566 Q516 596 546 560 Q514 574 486 566 Z" fill="#a8303f" stroke="{LINE}" stroke-width="3" stroke-linejoin="round"/>',
                    f'<path d="M490 567 Q514 575 542 563 L540 570 Q514 580 492 572 Z" fill="#fff"/>']  # top teeth
        if mood == "neutral":
            return [f'<path d="M496 570 L528 568" stroke="{LINE}" stroke-width="3" stroke-linecap="round"/>']
        return [f'<path d="M494 568 Q514 576 534 564" fill="none" stroke="{LINE}" stroke-width="3" stroke-linecap="round"/>']
    if mood == "grin":
        return [f'<path d="M478 562 Q512 600 548 560 Q512 572 478 562 Z" fill="#a8303f" stroke="{LINE}" stroke-width="3" stroke-linejoin="round"/>',
                '<path d="M500 584 Q512 592 526 584 Q512 588 500 584 Z" fill="#ff8f9a"/>',
                f'<path d="M486 564 L492 576 L497 566 Z" fill="#fff" stroke="{LINE}" stroke-width="1.2"/>']  # little fang
    if mood == "neutral":
        return [f'<path d="M498 568 L526 567" stroke="{LINE}" stroke-width="3" stroke-linecap="round"/>']
    return [f'<path d="M490 562 Q512 578 536 560" fill="none" stroke="{LINE}" stroke-width="3.2" stroke-linecap="round"/>']


BOY_EYE = "M-52 -8 C-36 -30 24 -36 54 -18 C58 0 52 14 42 22 C10 28 -22 27 -44 16 C-52 6 -54 0 -52 -8 Z"


def eye_defs(eyes, style="girl"):
    dark, bright = EYES[eyes]
    white = BOY_EYE if style == "boy" else \
        "M-48 -16 C-32 -40 22 -44 50 -24 C56 0 50 24 40 36 C10 44 -22 42 -42 24 C-50 8 -50 -4 -48 -16 Z"
    return [
        f'<clipPath id="eyeclip"><path d="{white}"/></clipPath>',
        f'<linearGradient id="iris" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{dark}"/>'
        f'<stop offset=".55" stop-color="{bright}" stop-opacity=".85"/><stop offset="1" stop-color="{bright}"/></linearGradient>',
    ], white


def draw_boy_eye(cx, cy, flip, white, mood):
    """A boy's eye: narrow and sharp, smaller iris, thin lash line, one highlight."""
    sx = -1 if flip else 1
    squint = 5 if mood == "grin" else 0
    g = [f'<g transform="translate({cx} {cy}) scale({sx * 1.08} 1.08)">']
    g.append(f'<path d="{white}" fill="#ffffff"/>')
    g.append('<g clip-path="url(#eyeclip)">')
    g.append(f'<ellipse cx="4" cy="2" rx="25" ry="30" fill="url(#iris)" stroke="{LINE}" stroke-width="3"/>')
    g.append(f'<ellipse cx="4" cy="4" rx="9" ry="14" fill="{LINE}" opacity=".9"/>')
    g.append(f'<path d="M-60 -60 L60 -60 L60 -8 C30 -24 -20 -22 -60 -2 Z" fill="{LINE}" opacity=".4"/>')  # lid shadow
    g.append('</g>')
    g.append('<ellipse cx="-6" cy="-6" rx="6" ry="7" fill="#fff"/>')
    # Thin upper lash line that thickens a little toward the outer corner; no flick, no lashes.
    g.append(f'<path d="M-56 {-2 + squint} C-40 -30 22 -40 56 -20 L58 -12 C30 -30 -22 -28 -50 {2 + squint} Z" fill="{LINE}"/>')
    g.append(f'<path d="M-30 -38 Q14 -48 46 -32" fill="none" stroke="{LINE}" stroke-width="2" stroke-linecap="round" opacity=".55"/>')  # lid crease
    g.append(f'<path d="M-18 25 Q14 30 40 21" fill="none" stroke="{LINE}" stroke-width="2" stroke-linecap="round" opacity=".6"/>')  # lower lid
    g.append('</g>')
    return g


def draw_eye(cx, cy, flip, white, mood, style="girl"):
    """One eye in local coords: +x points away from the nose. flip mirrors it for the other side."""
    if style == "boy":
        return draw_boy_eye(cx, cy, flip, white, mood)
    sx = -1 if flip else 1
    squint = 6 if mood == "grin" else 0
    g = [f'<g transform="translate({cx} {cy}) scale({sx * 1.12} 1.12)">']
    g.append(f'<path d="{white}" fill="#ffffff"/>')
    g.append('<g clip-path="url(#eyeclip)">')
    g.append(f'<ellipse cx="2" cy="6" rx="31" ry="40" fill="url(#iris)" stroke="{LINE}" stroke-width="3"/>')
    g.append(f'<ellipse cx="2" cy="10" rx="13" ry="20" fill="{LINE}" opacity=".9"/>')
    g.append('<ellipse cx="2" cy="30" rx="20" ry="8" fill="#ffffff" opacity=".25"/>')  # light bouncing up from the bottom
    g.append(f'<path d="M-60 -60 L60 -60 L60 -14 C30 -30 -20 -30 -60 -10 Z" fill="{LINE}" opacity=".35"/>')  # lid shadow
    g.append('</g>')
    g.append('<ellipse cx="-11" cy="-6" rx="9" ry="12" fill="#fff"/><circle cx="16" cy="26" r="4.5" fill="#fff"/>')
    # Thick upper lash line, thickest at the outer corner, ending in a flick.
    g.append(f'<path d="M-54 -6 C-40 -40 20 -50 52 -28 L70 -34 L60 -20 C58 -16 56 -12 54 -8 '
             f'C30 -34 -22 -34 -48 {-4 + squint} Z" fill="{LINE}"/>')
    g.append(f'<path d="M-36 -48 Q10 -60 48 -42" fill="none" stroke="{LINE}" stroke-width="2" stroke-linecap="round" opacity=".6"/>')  # lid crease
    g.append(f'<path d="M-26 40 Q10 48 40 36" fill="none" stroke="{LINE}" stroke-width="2.2" stroke-linecap="round" opacity=".75"/>')  # lower lid
    g.append(f'<path d="M40 36 L48 30" stroke="{LINE}" stroke-width="2.4" stroke-linecap="round"/>')
    g.append('</g>')
    return g


def brows(mood, color, style="girl"):
    lift = -6 if mood == "grin" else 0
    if style == "boy":  # thick, straight and low, angled down toward the nose
        b = f"M394 {398 + lift} L402 {388 + lift} Q444 {380 + lift} 488 {394 + lift} L486 {402 + lift} Q444 {392 + lift} 394 {398 + lift} Z"
        return [f'<path d="{d}" fill="{color}" stroke="{color}" stroke-width="2" stroke-linejoin="round"/>'
                for d in (b, mirror_path(b))]
    b = f"M398 {378 + lift} Q440 {360 + lift} 482 {374 + lift}"
    return [f'<path d="{d}" fill="none" stroke="{color}" stroke-width="4.5" stroke-linecap="round" opacity=".9"/>'
            for d in (b, mirror_path(b))]


# ---------- Hair ----------
def hairline_y(x):
    return 236 + ((x - CX) / 175) ** 2 * 70


BANGS = [  # (root left x, root right x, tip x, tip y, bend)
    (318, 400, 348, 452, -10), (364, 452, 400, 392, -6), (414, 500, 448, 418, -2),
    (466, 546, 494, 386, 0), (500, 566, 520, 448, 4), (536, 620, 578, 392, 6),
    (584, 666, 630, 414, 8), (628, 710, 680, 458, 12),
]


BOY_BANGS = [  # shorter, spikier, swept to the left
    (318, 400, 326, 424, -16), (364, 452, 384, 378, -14), (414, 500, 428, 410, -12),
    (466, 546, 474, 370, -10), (500, 566, 512, 414, -8), (536, 620, 556, 384, -6),
    (584, 666, 616, 404, 4), (628, 710, 686, 434, 12),
]


def hair_back(base, shadow, style="girl"):
    if style == "boy":  # short: ends in spikes at the nape, just below the ears
        d = ("M512 178 C372 178 300 256 298 392 C296 440 302 480 314 520 L334 496 L346 540 L370 508 L384 548 "
             "L420 520 L604 520 L640 548 L654 508 L678 540 L690 496 L710 520 C722 480 728 440 726 392 C724 256 652 178 512 178 Z")
        return [f'<path d="{d}" fill="{shadow}" stroke="{LINE}" stroke-width="4.5" stroke-linejoin="round"/>']
    d = ("M512 178 C372 178 292 256 290 392 C288 492 296 590 306 700 L332 652 L346 726 L378 664 L394 732 "
         "L430 680 L440 742 L466 700 L558 700 L584 742 L594 680 L630 732 L646 664 L678 726 L692 652 L718 700 "
         "C728 590 736 492 734 392 C732 256 652 178 512 178 Z")
    return [f'<path d="{d}" fill="{shadow}" stroke="{LINE}" stroke-width="4.5" stroke-linejoin="round"/>']


def hair_front(base, shadow, light, style="girl"):
    out = []
    bangs = BOY_BANGS if style == "boy" else BANGS
    crown = "M300 420 C282 262 380 168 512 164 C644 168 742 262 724 420 C700 330 640 262 512 252 C384 262 324 330 300 420 Z"
    roots = [(x0, x1, hairline_y(x0) - 44, tx, ty, b, hairline_y(x1) - 44) for x0, x1, tx, ty, b in bangs]
    bang_paths = [spike(x0, x1, y0, tx, ty, b, y1) for x0, x1, y0, tx, ty, b, y1 in roots]
    bang_edges = [spike_sides(x0, x1, y0, tx, ty, b, y1) for x0, x1, y0, tx, ty, b, y1 in roots]
    # Cel shadow the bangs cast on the forehead: the same clumps, lower, clipped to the face.
    out.append('<g clip-path="url(#faceclip)" transform="translate(0 22)">' +
               "".join(f'<path d="{d}" fill="{SKIN[1]}"/>' for d in bang_paths) + "</g>")
    out.append(f'<path d="{crown}" fill="{base}" stroke="{LINE}" stroke-width="4.5" stroke-linejoin="round"/>')
    # Side locks in front of the cheeks (left one longer, right one tucked: a little asymmetry).
    if style == "boy":  # short side locks that stop at the cheekbone, ears showing
        locks = [spike(298, 372, 300, 330, 530, -12, 330), spike(652, 726, 330, 694, 512, 12, 300)]
    else:
        locks = [spike(300, 380, 300, 352, 660, -14, 330), spike(352, 404, 360, 380, 598, -4, 380),
                 spike(644, 724, 330, 672, 640, 14, 300), spike(620, 672, 380, 644, 580, 4, 360)]
    shading = '<linearGradient id="clump" x1="0" y1="0" x2="0" y2="1">' \
              f'<stop offset="0" stop-color="{base}"/><stop offset=".55" stop-color="{base}"/><stop offset="1" stop-color="{shadow}"/></linearGradient>'
    out.insert(0, shading)
    for d in locks:
        out.append(f'<path d="{d}" fill="url(#clump)" stroke="{LINE}" stroke-width="3.6" stroke-linejoin="round"/>')
    # Bangs, strands and shine stay inside the head's silhouette; its outline is redrawn on top.
    top_edge = "M300 420 C282 262 380 168 512 164 C644 168 742 262 724 420"
    out.append(f'<clipPath id="hairclip"><path d="{top_edge} L740 1024 L284 1024 Z"/></clipPath>')
    out.append('<g clip-path="url(#hairclip)">')
    for d, edge in zip(bang_paths, bang_edges):
        out.append(f'<path d="{d}" fill="url(#clump)"/>')
        out.append(f'<path d="{edge}" fill="none" stroke="{LINE}" stroke-width="3.6" stroke-linejoin="round" stroke-linecap="round"/>')
    # A cap in the hair color hides where the clumps start, so the bangs grow out of the head.
    cap_line = " ".join(f"L{P((x, hairline_y(x) - 16))}" for x in range(724, 296, -12))
    out.append(f'<path d="{top_edge} {cap_line} Z" fill="{base}"/>')
    # Strand lines down the middle of each clump.
    for x0, x1, tx, ty, b in bangs:
        mx, my = (x0 + x1) / 2, hairline_y((x0 + x1) / 2) - 10
        out.append(f'<path d="M{P((mx, my))} Q{P(((mx + tx) / 2 + b, (my + ty) / 2))} {P((tx + (mx - tx) * .25, ty - (ty - my) * .25))}" '
                   f'fill="none" stroke="{shadow}" stroke-width="2.2" stroke-linecap="round"/>')
    # Shiny "angel ring" highlight across the crown.
    ring = []
    for i, x in enumerate(range(380, 650, 22)):
        y = hairline_y(x) - 22 + (6 if i % 2 else 0)
        lean = (x - CX) * 0.08
        ring.append(spike(x - 5, x + 5, y, x + lean, y + 30 + (i % 3) * 6, 0))
        ring.append(spike(x - 4, x + 4, y, x - lean * 0.5, y - 18 - (i % 2) * 6, 0))
    out.append(f'<path d="{" ".join(ring)}" fill="{light}" opacity=".7"/>')
    out.append("</g>")
    out.append(f'<path d="{top_edge}" fill="none" stroke="{LINE}" stroke-width="4.5" stroke-linecap="round"/>')
    if style == "boy":  # spikes sticking up from the crown; their roots sit inside the head and cover its outline
        for args in ((420, 476, 206, 396, 160, -8, 192), (474, 540, 186, 470, 140, -4, 184), (540, 600, 190, 580, 150, 6, 204)):
            out.append(f'<path d="{spike(*args)}" fill="{base}"/>')
            out.append(f'<path d="{spike_sides(*args)}" fill="none" stroke="{LINE}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>')
    return out


# ---------- Whole picture ----------
def compose_anime(prompt="draw an anime girl"):
    """Draw an original anime character. "boy", "guy", "he"… in the prompt give the boy style; otherwise a girl."""
    o = read_prompt(prompt)
    base, shadow, light = HAIR[o["hair"]]
    style = o["style"]
    eye_d, white = eye_defs(o["eyes"], style)
    defs = eye_d
    parts = []
    parts += background(o["sky"])
    head = f'<g transform="translate(512 640) scale({HEAD_SCALE}) translate(-512 -640)">'
    parts += [head] + hair_back(base, shadow, style) + ["</g>"]
    parts += body(style)
    parts += clothes(shadow, style)
    parts.append(head)
    parts += face(style)
    for cx, flip in ((432, True), (592, False)):
        parts += draw_eye(cx, 458 if style == "girl" else 462, flip, white, o["mood"], style)
    parts += mouth(o["mood"], style)
    parts += hair_front(base, shadow, light, style)
    parts += brows(o["mood"], LINE if o["hair"] in ("black", "brown") else shadow, style)
    if style == "girl":  # little earring stud peeking out under the right side lock
        parts.append('<circle cx="676" cy="508" r="6" fill="#e9b949" stroke="#2a1a1e" stroke-width="2"/>')
    parts.append("</g>")

    svg = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">\n'
           f'<defs>{"".join(defs)}</defs>\n' + "\n".join(parts) + "\n</svg>")
    mood = {"grin": "a playful grin", "smile": "a soft smile", "neutral": "a calm expression"}[o["mood"]]
    caption = (f"An original anime-style {style} portrait: {o['hair']} hair, {o['eyes']} eyes and {mood}, "
               f"cel-shaded, against a {o['sky']} background.")
    return {"svg": svg, "caption": caption, "anime": o}
