"""Human body drawer: a pen-and-ink figure sheet, drawn the way the HumanBody/ reference sheets are.

What the references do, and how this file follows them:
1. Proportions in HEADS. An adult is 8 heads tall:
     1 chin · 2 chest · 3 navel/waist · 4 crotch · ~4.6 fingertips · 5¾ knees · 8 soles.
2. Widths in heads: a man's shoulders are ~2 heads across and his hips are narrow;
   a woman's shoulders are narrower, her waist is small and her hips are the widest point.
3. The OUTLINE follows the muscles: the deltoid rounds the shoulder, the biceps and forearm
   bulge and taper to the wrist, the outer thigh swells below the hip, the inner thigh swells
   just above the knee, the knee narrows, and the calf bulges (higher on the inside) before the ankle.
4. A front view is symmetric: draw one side through the landmarks, then mirror it.
5. Arms hang slightly away from the body: elbows at the waist, wrists at the crotch.
6. Shading is HATCHING: short parallel ink lines along the inside of every edge, heavier on
   the side away from the light, with cross-hatching in the darkest places.
7. Light anatomy lines inside the shape (collarbones, chest, abs, kneecaps, shins on the front;
   spine, shoulder blades, lower back and the folds under the buttocks on the back) and a dotted
   center line, like the construction lines on the fashion-figure sheet.
8. A sheet shows each body from the back and the front.

All points are (x, y) in head units: x is the distance from the center line, y is down from the top of the head.
"""
import re

INK = "#22252b"
GUIDE = "#8a96a3"

# ---------- Landmarks (right half, in heads) ----------
# Body outline: neck → trapezius → shoulder → armpit → ribs → waist → hip → outer thigh → knee
# → calf → ankle → foot → inner ankle → inner calf → inner knee → inner thigh → crotch.
MALE_BODY = [
    (0.21, 0.86), (0.23, 1.10), (0.30, 1.25), (0.52, 1.37), (0.80, 1.48), (0.82, 1.72),
    (0.76, 1.98), (0.77, 2.25), (0.72, 2.60), (0.62, 2.98), (0.63, 3.22), (0.68, 3.50),
    (0.71, 3.80), (0.74, 4.10), (0.70, 4.55), (0.62, 5.00), (0.52, 5.45), (0.47, 5.72),
    (0.46, 5.95), (0.50, 6.20), (0.53, 6.45), (0.49, 6.85), (0.40, 7.25), (0.34, 7.60),
    (0.40, 7.84), (0.41, 7.97), (0.31, 8.04), (0.18, 8.05), (0.08, 8.02), (0.06, 7.92),
    (0.09, 7.78), (0.12, 7.60), (0.14, 7.25), (0.17, 6.85), (0.20, 6.40), (0.15, 6.05),
    (0.12, 5.80), (0.15, 5.50), (0.14, 5.10), (0.10, 4.55), (0.06, 4.25), (0.0, 4.08),
]
FEMALE_BODY = [
    (0.16, 0.90), (0.17, 1.18), (0.24, 1.30), (0.42, 1.40), (0.68, 1.50), (0.68, 1.72),
    (0.63, 1.98), (0.63, 2.25), (0.58, 2.62), (0.48, 2.98), (0.52, 3.25), (0.66, 3.62),
    (0.76, 3.95), (0.77, 4.20), (0.71, 4.60), (0.60, 5.05), (0.47, 5.48), (0.42, 5.75),
    (0.41, 5.98), (0.45, 6.25), (0.47, 6.48), (0.43, 6.88), (0.34, 7.28), (0.29, 7.60),
    (0.35, 7.84), (0.36, 7.97), (0.27, 8.04), (0.16, 8.05), (0.07, 8.02), (0.05, 7.92),
    (0.08, 7.78), (0.10, 7.60), (0.12, 7.28), (0.15, 6.88), (0.17, 6.42), (0.12, 6.05),
    (0.09, 5.80), (0.12, 5.50), (0.11, 5.10), (0.08, 4.60), (0.05, 4.30), (0.0, 4.12),
]
# Arm outline (closed): shoulder → deltoid → outer arm → elbow → forearm → wrist → hand
# → fingertips → inner hand → inner forearm → inner elbow → biceps → armpit.
MALE_ARM = [
    (0.60, 1.40), (0.86, 1.46), (1.01, 1.60), (1.05, 1.85), (1.00, 2.15), (0.99, 2.50),
    (0.95, 2.88), (1.01, 3.10), (1.01, 3.40), (0.94, 3.90), (0.97, 4.08), (0.99, 4.35),
    (0.93, 4.60), (0.87, 4.66), (0.81, 4.58), (0.79, 4.32), (0.80, 4.08), (0.82, 3.92),
    (0.80, 3.45), (0.78, 3.12), (0.80, 2.90), (0.77, 2.55), (0.75, 2.22), (0.76, 1.98), (0.70, 1.78),
]
FEMALE_ARM = [
    (0.48, 1.42), (0.72, 1.48), (0.84, 1.61), (0.87, 1.85), (0.84, 2.20), (0.84, 2.52),
    (0.85, 2.90), (0.91, 3.15), (0.93, 3.50), (0.96, 3.92), (0.99, 4.10), (1.00, 4.32),
    (0.96, 4.55), (0.91, 4.61), (0.86, 4.55), (0.84, 4.30), (0.85, 4.10), (0.86, 3.92),
    (0.81, 3.52), (0.76, 3.18), (0.72, 2.92), (0.68, 2.52), (0.65, 2.20), (0.63, 1.98), (0.60, 1.80),
]
# Head: an egg, widest at the temples, narrowing to the chin at y = 1 (a squarer jaw for the man).
MALE_HEAD = [(0.0, 0.0), (0.22, 0.05), (0.33, 0.25), (0.34, 0.48), (0.32, 0.68), (0.26, 0.86), (0.12, 0.98), (0.0, 1.0)]
FEMALE_HEAD = [(0.0, 0.02), (0.21, 0.06), (0.31, 0.26), (0.31, 0.48), (0.28, 0.68), (0.20, 0.87), (0.08, 0.98), (0.0, 1.0)]
FEMALE_HAIR_BACK = [(0.0, -0.06), (0.30, -0.02), (0.42, 0.25), (0.45, 0.62), (0.45, 1.00), (0.42, 1.24),
                    (0.27, 1.28), (0.20, 1.02), (-0.20, 1.02), (-0.27, 1.28), (-0.42, 1.24), (-0.45, 1.00),
                    (-0.45, 0.62), (-0.42, 0.25), (-0.30, -0.02)]

LANDMARKS = [(0, "Top of head"), (1, "Chin"), (2, "Chest"), (3, "Navel"), (4, "Crotch"),
             (5, "Mid-thigh"), (6, "Below knees"), (7, "Lower legs"), (8, "Feet")]


# ---------- Geometry helpers ----------
def mirror(points):
    return [(-x, y) for x, y in points]


def loop(half):
    """A closed outline from the right half: down the right side, back up the mirrored left side."""
    return half + list(reversed(mirror(half)))[1:]


def relaxed(arm, spread=0.04):
    """Swing a hanging arm a little away from the body: the further down, the further out."""
    return [(x + spread * max(0.0, y - 1.9), y) for x, y in arm]


def smooth_path(points, closed=True):
    """A smooth SVG path through the points (Catmull-Rom spline as cubic Béziers)."""
    n = len(points)
    get = (lambda i: points[i % n]) if closed else (lambda i: points[max(0, min(n - 1, i))])
    out = [f"M{points[0][0]:.1f} {points[0][1]:.1f}"]
    for i in range(n if closed else n - 1):
        p0, p1, p2, p3 = get(i - 1), get(i), get(i + 1), get(i + 2)
        c1 = (p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)
        c2 = (p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)
        out.append(f"C{c1[0]:.1f} {c1[1]:.1f} {c2[0]:.1f} {c2[1]:.1f} {p2[0]:.1f} {p2[1]:.1f}")
    return " ".join(out) + (" Z" if closed else "")


class Figure:
    """Turns head units into canvas pixels for one figure."""

    def __init__(self, cx, top, head, uid):
        self.cx, self.top, self.h, self.uid = cx, top, head, uid
        self.shapes = 0

    def p(self, x, y):
        return (self.cx + x * self.h, self.top + y * self.h)

    def path(self, points, closed=True):
        return smooth_path([self.p(x, y) for x, y in points], closed)

    def line(self, points, cls="mus"):
        return f'<path class="{cls}" d="{self.path(points, closed=False)}"/>'

    def both(self, points, cls="mus"):
        """The same line on the right side and, mirrored, on the left."""
        return self.line(points, cls) + self.line(mirror(points), cls)

    def inked(self, points, fill="#fdfbf7", hatch=True):
        """A closed shape: paper fill, hatching along the inside of its edge, then the ink outline."""
        d = self.path(points)
        out = f'<path d="{d}" fill="{fill}"/>'
        if hatch:
            self.shapes += 1
            cid = f"c{self.uid}-{self.shapes}"
            out += (
                f'<clipPath id="{cid}"><path d="{d}"/></clipPath>'
                f'<g clip-path="url(#{cid})" mask="url(#light-{self.uid})">'
                f'<path d="{d}" fill="none" stroke="url(#hatch)" stroke-width="{0.20 * self.h:.1f}"/>'
                f'<path d="{d}" fill="none" stroke="url(#xhatch)" stroke-width="{0.08 * self.h:.1f}"/></g>'
            )
        return out + f'<path class="edge" d="{d}"/>'


# ---------- Heads ----------
def draw_head(fig, male, back):
    head = MALE_HEAD if male else FEMALE_HEAD
    out = []
    for s in (1, -1):  # ears
        out.append(fig.inked([(s * 0.30, 0.47), (s * 0.38, 0.44), (s * 0.40, 0.56), (s * 0.36, 0.69), (s * 0.29, 0.70)], hatch=False))
    out.append(fig.inked(loop(head), hatch=False))

    if back:
        # From behind, hair covers the whole skull.
        if male:
            cap = [(0.0, -0.05), (0.25, 0.0), (0.36, 0.22), (0.36, 0.55), (0.30, 0.70), (0.0, 0.74),
                   (-0.30, 0.70), (-0.36, 0.55), (-0.36, 0.22), (-0.25, 0.0)]
        else:
            cap = [(0.0, -0.06), (0.27, 0.0), (0.37, 0.24), (0.40, 0.62), (0.40, 1.05), (0.30, 1.20),
                   (0.0, 1.16), (-0.30, 1.20), (-0.40, 1.05), (-0.40, 0.62), (-0.37, 0.24), (-0.27, 0.0)]
        out.append(f'<path d="{fig.path(cap)}" class="hair"/>')
        for k in range(-3, 4):  # hair strands
            x = k * 0.08
            out.append(fig.line([(x * 0.4, 0.02), (x, 0.35), (x * 1.05, 0.68 if male else 1.1)], "strand"))
        return "".join(out)

    # Hair on the front of the head.
    if male:
        hair = [(0.0, -0.05), (0.24, -0.01), (0.35, 0.18), (0.35, 0.38), (0.31, 0.30), (0.24, 0.18),
                (0.08, 0.15), (-0.10, 0.17), (-0.24, 0.18), (-0.31, 0.30), (-0.35, 0.38), (-0.35, 0.18), (-0.24, -0.01)]
    else:
        hair = [(0.0, -0.06), (0.26, -0.01), (0.36, 0.22), (0.35, 0.50), (0.30, 0.32), (0.18, 0.18),
                (0.02, 0.15), (-0.16, 0.19), (-0.29, 0.33), (-0.35, 0.50), (-0.36, 0.22), (-0.26, -0.01)]
    out.append(f'<path d="{fig.path(hair)}" class="hair"/>')
    for k in (-2, -1, 1, 2):
        out.append(fig.line([(k * 0.05, -0.02), (k * 0.10, 0.10)], "strand"))

    # Face: eyes on the halfway line, nose at ¾ of the head, mouth just below.
    for s in (1, -1):
        out.append(fig.line([(s * 0.05, 0.50), (s * 0.12, 0.47), (s * 0.20, 0.50)], "face"))  # upper lid
        out.append(fig.line([(s * 0.07, 0.505), (s * 0.13, 0.52), (s * 0.19, 0.505)], "fine"))  # lower lid
        ex, ey = fig.p(s * 0.125, 0.495)
        out.append(f'<circle cx="{ex:.1f}" cy="{ey:.1f}" r="{0.024 * fig.h:.1f}" fill="{INK}"/>')
        brow = [(s * 0.05, 0.43), (s * 0.13, 0.405), (s * 0.22, 0.43)] if male else [(s * 0.06, 0.435), (s * 0.14, 0.41), (s * 0.21, 0.44)]
        out.append(fig.line(brow, "brow"))
        out.append(fig.line([(s * 0.06, 0.73), (s * 0.04, 0.755)], "fine"))  # nostril wing
    out.append(fig.line([(0.02, 0.55), (0.035, 0.70), (0.05, 0.74)], "fine"))  # side of the nose
    out.append(fig.line([(-0.025, 0.762), (0.0, 0.768), (0.025, 0.762)], "fine"))
    out.append(fig.line([(-0.09, 0.845), (-0.03, 0.835), (0.0, 0.842), (0.03, 0.835), (0.09, 0.845)], "face"))  # lips
    out.append(fig.line([(-0.06, 0.875), (0.0, 0.885), (0.06, 0.875)], "fine"))
    if male:
        out.append(fig.both([(0.25, 0.80), (0.16, 0.93)], "fine"))  # jaw
    return "".join(out)


# ---------- Anatomy lines ----------
def front_lines(fig, male, kx):
    out = [fig.both([(0.07, 1.42), (0.30, 1.47), (0.56, 1.43)])]  # collarbones
    out.append(fig.both([(0.07, 1.02), (0.12, 1.25), (0.05, 1.40)], "fine"))  # neck muscles
    if male:
        out.append(fig.both([(0.03, 1.66), (0.18, 2.04), (0.46, 2.06), (0.68, 1.84)]))  # chest
        out.append(fig.line([(0.0, 2.10), (0.0, 2.92)]))  # centre of the abs
        for y in (2.32, 2.60, 2.86):
            out.append(fig.both([(0.04, y), (0.16, y + 0.04), (0.26, y)], "fine"))  # abs
        out.append(fig.both([(0.27, 2.20), (0.29, 2.95), (0.26, 3.25)], "fine"))  # edge of the abs
        out.append(fig.both([(0.60, 2.28), (0.52, 2.36)], "fine"))  # ribs (serratus)
        out.append(fig.both([(0.62, 2.48), (0.54, 2.55)], "fine"))
        out.append(fig.both([(0.56, 3.25), (0.34, 3.60), (0.12, 3.95)]))  # hip lines
        out.append(fig.both([(0.62, 3.95), (0.40, 4.70), (0.20, 5.40)], "fine"))  # sartorius
        out.append(fig.both([(0.60, 4.40), (0.52, 5.00), (0.43, 5.45)]))  # outer thigh
        out.append(fig.both([(0.15, 5.10), (0.22, 5.40), (0.18, 5.55)]))  # inner knee muscle
        out.append(fig.both([(0.88, 1.68), (0.86, 2.08)]))  # deltoid
        out.append(fig.both([(0.84, 2.25), (0.85, 2.70)], "fine"))  # biceps
        out.append(fig.both([(0.95, 3.10), (0.90, 3.60)], "fine"))  # forearm
    else:
        out.append(fig.both([(0.05, 1.80), (0.13, 2.14), (0.32, 2.22), (0.50, 2.07), (0.58, 1.86)]))  # chest
        out.append(fig.line([(0.0, 2.35), (0.0, 2.85)], "fine"))
        out.append(fig.both([(0.42, 3.35), (0.26, 3.70), (0.10, 3.98)]))  # hip lines
        out.append(fig.both([(0.58, 4.50), (0.47, 5.05), (0.38, 5.45)], "fine"))  # thigh
        out.append(fig.both([(0.12, 5.15), (0.18, 5.42), (0.15, 5.55)], "fine"))
    nx, ny = fig.p(0, 3.0)
    out.append(f'<ellipse cx="{nx:.1f}" cy="{ny:.1f}" rx="{0.022 * fig.h:.1f}" ry="{0.035 * fig.h:.1f}" class="mus"/>')  # navel
    for s in (1, -1):
        knee = [(s * (kx - 0.09), 5.68), (s * kx, 5.60), (s * (kx + 0.09), 5.68), (s * (kx + 0.07), 5.86),
                (s * kx, 5.92), (s * (kx - 0.07), 5.86)]
        out.append(f'<path class="mus" d="{fig.path(knee)}"/>')  # kneecaps
        out.append(fig.line([(s * (kx + 0.03), 6.10), (s * kx, 6.80), (s * (kx - 0.05), 7.40)], "fine"))  # shins
        out.append(fig.line([(s * (kx - 0.12), 7.62), (s * (kx - 0.15), 7.70)], "fine"))  # ankle bone
    return "".join(out)


def back_lines(fig, male, kx):
    out = [fig.line([(0.0, 1.15), (0.0, 3.55)], "guide")]  # spine
    if male:
        out.append(fig.both([(0.05, 1.20), (0.40, 1.40), (0.30, 1.90), (0.02, 2.40)]))  # trapezius
        out.append(fig.both([(0.22, 1.62), (0.52, 1.60), (0.55, 1.95), (0.28, 2.18)]))  # shoulder blades
        out.append(fig.both([(0.74, 2.05), (0.50, 2.70), (0.18, 3.20)]))  # lats
        out.append(fig.both([(0.10, 2.55), (0.12, 3.35)], "fine"))  # lower back
    else:
        out.append(fig.both([(0.20, 1.62), (0.44, 1.62), (0.46, 1.92), (0.26, 2.10)], "fine"))  # shoulder blades
        out.append(fig.both([(0.08, 2.60), (0.10, 3.30)], "fine"))
    out.append(fig.both([(0.13, 3.42), (0.15, 3.47)]))  # dimples
    out.append(fig.line([(0.0, 3.62), (0.0, 4.08)]))  # cleft
    glute = 0.62 if male else 0.70
    out.append(fig.both([(0.03, 4.12), (0.25, 4.30), (glute - 0.05, 4.18)]))  # folds under the buttocks
    out.append(fig.both([(0.12, 3.55), (glute * 0.75, 3.62), (glute, 3.90)], "fine"))
    out.append(fig.both([(kx, 4.40), (kx, 5.40)], "fine"))  # hamstrings
    for s in (1, -1):
        out.append(fig.line([(s * (kx - 0.10), 5.86), (s * kx, 5.83), (s * (kx + 0.10), 5.86)]))  # back of knee
        out.append(fig.line([(s * (kx - 0.02), 6.05), (s * (kx - 0.12), 6.45), (s * (kx - 0.06), 6.95)], "fine"))  # calves
        out.append(fig.line([(s * (kx + 0.04), 6.05), (s * (kx + 0.13), 6.40), (s * (kx + 0.04), 6.95)], "fine"))
        out.append(fig.line([(s * (kx - 0.03), 7.00), (s * (kx - 0.02), 7.62)], "fine"))  # Achilles tendon
    out.append(fig.both([(0.84, 2.88), (0.90, 2.92)]))  # elbows
    return "".join(out)


# ---------- One figure ----------
def draw_figure(fig, sex, view):
    male = sex == "male"
    back = view == "back"
    body = MALE_BODY if male else FEMALE_BODY
    arm = relaxed(MALE_ARM if male else FEMALE_ARM)
    kx = 0.29 if male else 0.25
    out = []

    sx, sy = fig.p(0, 8.04)
    out.append(f'<ellipse cx="{sx:.1f}" cy="{sy:.1f}" rx="{0.78 * fig.h:.1f}" ry="{0.08 * fig.h:.1f}" fill="url(#ground)"/>')
    if not male and not back:  # long hair falls behind the neck
        out.append(f'<path d="{fig.path(FEMALE_HAIR_BACK)}" class="hair"/>')

    out.append(fig.inked(loop(body)))
    out.append(fig.inked(arm))
    out.append(fig.inked(mirror(arm)))
    out.append(draw_head(fig, male, back))
    out.append(back_lines(fig, male, kx) if back else front_lines(fig, male, kx))

    # Hands: thumb and fingers; toes on the front, heels on the back.
    hx = (0.89 if male else 0.93) + 0.10
    for s in (1, -1):
        out.append(fig.line([(s * (hx - 0.07), 4.06), (s * (hx - 0.04), 4.22), (s * (hx - 0.05), 4.36)], "fine"))
        for dx in (-0.03, 0.01, 0.05):
            out.append(fig.line([(s * (hx + dx), 4.42), (s * (hx + dx - 0.005), 4.58)], "fine"))
        if back:
            out.append(fig.line([(s * (0.19 if male else 0.17), 7.88), (s * (0.21 if male else 0.19), 8.0)], "fine"))
        else:
            base = 0.22 if male else 0.19
            for dx in (-0.08, -0.03, 0.03, 0.09):
                out.append(fig.line([(s * (base + dx), 7.94), (s * (base + dx), 8.01)], "fine"))

    out.append(fig.line([(0, -0.15), (0, 8.15)], "guide"))  # center line
    return "\n".join(out)


# ---------- Whole sheet ----------
def wants_human_body(prompt):
    """True for requests like "draw the human body", "draw a man", "full body girl"."""
    t = prompt.lower()
    if re.search(r"\bbody of water\b", t):
        return False
    return bool(re.search(
        r"\b(human|anatomy|anatomical|figure|full[- ]?body|body|person|people|man|men|woman|women|boys?|girls?|guys?|lady|ladies|males?|females?)\b",
        t,
    ))


def which_figures(prompt):
    """(sex, view) pairs to draw, back view first like the reference sheet."""
    t = prompt.lower()
    male = bool(re.search(r"\b(man|men|boys?|guys?|males?)\b", t))
    female = bool(re.search(r"\b(woman|women|girls?|lady|ladies|females?)\b", t))
    sexes = ["male"] if male and not female else ["female"] if female and not male else ["male", "female"]
    front_only = re.search(r"\bfront\b", t) and not re.search(r"\bback\b", t)
    back_only = re.search(r"\bback\b", t) and not re.search(r"\bfront\b", t)
    views = ["front"] if front_only else ["back"] if back_only else ["back", "front"]
    return [(sex, view) for sex in sexes for view in views]


def compose_human_body(prompt="draw the human body"):
    """A pen-and-ink figure sheet: each body from the back and the front, 8 heads tall, with a ruler."""
    figures = which_figures(prompt)
    n = len(figures)
    head = 96
    top = 64
    left, right = 150, 1004
    step = (right - left) / n
    centers = [left + step * (i + 0.5) for i in range(n)]

    defs = [
        '<style>'
        f'.edge{{fill:none;stroke:{INK};stroke-width:2.2;stroke-linejoin:round;stroke-linecap:round}}'
        f'.mus{{fill:none;stroke:{INK};stroke-width:1.5;stroke-linecap:round;opacity:.7}}'
        f'.fine{{fill:none;stroke:{INK};stroke-width:1.1;stroke-linecap:round;opacity:.55}}'
        f'.face{{fill:none;stroke:{INK};stroke-width:1.7;stroke-linecap:round}}'
        f'.brow{{fill:none;stroke:{INK};stroke-width:2.4;stroke-linecap:round;opacity:.8}}'
        f'.hair{{fill:url(#hair);stroke:{INK};stroke-width:2.2;stroke-linejoin:round}}'
        '.strand{fill:none;stroke:#f4efe6;stroke-width:1;stroke-linecap:round;opacity:.35}'
        f'.guide{{fill:none;stroke:{GUIDE};stroke-width:1.1;stroke-dasharray:2 5;stroke-linecap:round}}'
        '.label{font:500 14px Inter,Helvetica,Arial,sans-serif;fill:#525a66}'
        '.title{font:600 17px Inter,Helvetica,Arial,sans-serif;fill:#22252b}'
        '</style>',
        '<linearGradient id="paper" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fdfcf9"/><stop offset="1" stop-color="#f3f0ea"/></linearGradient>',
        f'<pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(40)"><line x1="0" y1="0" x2="0" y2="5" stroke="{INK}" stroke-width="1.05"/></pattern>',
        f'<pattern id="xhatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(-40)"><line x1="0" y1="0" x2="0" y2="5" stroke="{INK}" stroke-width="1"/></pattern>',
        '<linearGradient id="hair" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a4038"/><stop offset="1" stop-color="#23201d"/></linearGradient>',
        '<radialGradient id="ground"><stop offset="0" stop-color="#22252b" stop-opacity=".22"/><stop offset="1" stop-color="#22252b" stop-opacity="0"/></radialGradient>',
    ]
    # Light from the upper left: hatching is faint on the left of each figure and strong on the right.
    for i, cx in enumerate(centers):
        w = 1.15 * head
        defs.append(
            f'<linearGradient id="lg-{i}" gradientUnits="userSpaceOnUse" x1="{cx - w:.0f}" y1="0" x2="{cx + w:.0f}" y2="0">'
            '<stop offset="0" stop-color="#3a3a3a"/><stop offset=".45" stop-color="#808080"/><stop offset="1" stop-color="#fff"/></linearGradient>'
            f'<mask id="light-{i}" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024">'
            f'<rect width="1024" height="1024" fill="url(#lg-{i})"/></mask>'
        )

    body = ['<rect width="1024" height="1024" fill="url(#paper)"/>']
    ruler_x = 118
    for k, name in LANDMARKS:
        y = top + k * head
        body.append(f'<line x1="{ruler_x}" y1="{y}" x2="1010" y2="{y}" stroke="{GUIDE}" stroke-width="1" stroke-dasharray="2 7" opacity=".45"/>')
        body.append(f'<line x1="{ruler_x - 7}" y1="{y}" x2="{ruler_x + 7}" y2="{y}" stroke="{INK}" stroke-width="2"/>')
        body.append(f'<text class="label" x="{ruler_x - 13}" y="{y + 5}" text-anchor="end">{name}</text>')
        if k < 8:
            body.append(f'<text class="label" x="{ruler_x + 10}" y="{y + head / 2 + 5}" opacity=".7">{k + 1}</text>')
    body.append(f'<line x1="{ruler_x}" y1="{top}" x2="{ruler_x}" y2="{top + 8 * head}" stroke="{INK}" stroke-width="2"/>')

    for i, (cx, (sex, view)) in enumerate(zip(centers, figures)):
        body.append(draw_figure(Figure(cx, top, head, i), sex, view))
        title = f"{'Male' if sex == 'male' else 'Female'} · {view}"
        body.append(f'<text class="title" x="{cx:.0f}" y="{top + 8 * head + 48}" text-anchor="middle">{title}</text>')
    body.append(f'<text class="label" x="577" y="{top + 8 * head + 84}" text-anchor="middle">'
                '8 heads tall · back and front views · dotted lines mark the center and the spine</text>')

    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">\n'
        f'<defs>{"".join(defs)}</defs>\n' + "\n".join(body) + "\n</svg>"
    )
    names = sorted({s for s, _ in figures}, reverse=True)
    views = sorted({v for _, v in figures})
    caption = (f"A pen-and-ink human body sheet ({' and '.join(names)}), "
               f"{' and '.join(views)} view{'s' if len(views) > 1 else ''}, 8 heads tall.")
    return {"svg": svg, "caption": caption}
