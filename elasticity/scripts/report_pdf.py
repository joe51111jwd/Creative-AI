"""Build the illustrated technical brief from the recorded results.

Optional dependencies: ReportLab, pypdf, DejaVu and Noto fonts.
Run from the project root. No fresh simulations or proof runs are triggered.
"""

from __future__ import annotations

import json
import math
import os
from pathlib import Path

from reportlab.lib.colors import HexColor
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

ROOT = Path(__file__).resolve().parents[1]
DIR = ROOT / "output" / "pdf"
OUT = DIR / "elasticity-bounds.pdf"
FONT = Path(os.environ.get("FONT_ROOT", "/usr/share/fonts/truetype"))
INK = "#102D3A"
TEAL = "#006F68"
SEA = "#47B6A6"
MINT = "#E5F4F0"
TINT = "#F0F5F5"
ORANGE = "#BC4728"
CORAL = "#F08054"
SAND = "#FAEEE6"
SLATE = "#476271"
FOG = "#D6E1E3"
PAPER = "#FFFFFF"
SKY = "#3873A2"
SOFT = "#EDF3FA"
W, H = 612, 792
LEFT, RIGHT, WIDTH = 46, W - 46, W - 92
PAGES = 16


def load(name):
    return json.loads((ROOT / "results" / (name + ".json")).read_text())


def rgb(color):
    return HexColor(color)


def fonts():
    for name, path in [
        ("Sans", "noto/NotoSans-Regular.ttf"),
        ("Bold", "noto/NotoSans-Bold.ttf"),
        ("Title", "noto/NotoSerifDisplay-Bold.ttf"),
        ("Serif", "noto/NotoSerif-Regular.ttf"),
        ("Mono", "dejavu/DejaVuSansMono.ttf"),
        ("Math", "dejavu/DejaVuSans.ttf"),
        ("MathB", "dejavu/DejaVuSans-Bold.ttf"),
    ]:
        pdfmetrics.registerFont(TTFont(name, str(FONT / path)))


def length(txt, size=10, font="Sans"):
    return pdfmetrics.stringWidth(txt, font, size)


def label(x, y, s, size=10, font="Sans", color=INK, align="left", limit=None):
    s = str(s)
    if limit is not None and length(s, size, font) > limit + 0.01:
        raise ValueError((page_no, s, length(s, size, font), limit))
    f = pdfmetrics.getFont(font)
    for symbol in s:
        if ord(symbol) not in f.face.charToGlyph:
            raise ValueError(("unavailable glyph", font, symbol, s))
    c.setFont(font, size)
    c.setFillColor(rgb(color))
    draw = {
        "left": c.drawString,
        "right": c.drawRightString,
        "center": c.drawCentredString,
    }[align]
    draw(x, H - y, s)


def paragraph(x, y, w, s, size=10.8, lead=15.8, color=INK, font="Sans", last=None):
    lb = y
    for block in s.split("\n"):
        lines = []
        line = ""
        for word in block.split():
            text = line + " " + word if line else word
            if line and length(text, size, font) > w:
                lines.append(line)
                line = word
            else:
                line = text
        if line:
            lines.append(line)
        for text in lines:
            label(x, y, text, size, font, color, limit=w)
            lb = y
            y += lead
        y += lead * 0.32
    if last and lb > last + 0.1:
        raise ValueError(("paragraph overflow", page_no, s[:35], lb, last))
    return lb


def rect(x, y, w, h, color):
    c.setFillColor(rgb(color))
    c.rect(x, H - y - h, w, h, stroke=0, fill=1)


def rule(x1, y1, x2, y2, color=FOG, weight=0.7, dash=None):
    c.saveState()
    c.setStrokeColor(rgb(color))
    c.setLineWidth(weight)
    if dash:
        c.setDash(dash)
    c.line(x1, H - y1, x2, H - y2)
    c.restoreState()


def poly(points, fill=None, edge=None, weight=0.7, close=True):
    shape = c.beginPath()
    for j, (x, y) in enumerate(points):
        (shape.moveTo if j == 0 else shape.lineTo)(x, H - y)
    if close:
        shape.close()
    if fill:
        c.setFillColor(rgb(fill))
    if edge:
        c.setStrokeColor(rgb(edge))
        c.setLineWidth(weight)
    c.drawPath(shape, stroke=bool(edge), fill=bool(fill))


def dot(x, y, r, color, edge=None, weight=0.7):
    c.setFillColor(rgb(color))
    if edge:
        c.setStrokeColor(rgb(edge))
        c.setLineWidth(weight)
    c.circle(x, H - y, r, stroke=bool(edge), fill=1)


def arrow(x, y, x2, y2, color=INK, weight=1.3):
    angle = math.atan2(y2 - y, x2 - x)
    scale = 6.8
    rule(x, y, x2, y2, color, weight)
    poly(
        [(x2, y2)]
        + [
            (x2 - scale * math.cos(angle + t), y2 - scale * math.sin(angle + t))
            for t in (-0.41, 0.41)
        ],
        color,
    )


def group(x, y, s, color=TEAL):
    label(x, y, s.upper(), 9.0, "Bold", color)


def section(y, title, x=LEFT):
    label(x, y, title, 15.4, "Bold", INK)


def start(num, tag, title, subtitle):
    global page_no
    page_no = num
    key = f"p{num}"
    c.bookmarkPage(key)
    c.addOutlineEntry(title, key, 0)
    rect(0, 0, W, H, PAPER)
    rect(LEFT, 31, 14, 7, TEAL)
    label(67, 38, "ELASTICITY     /     LOCAL EDITS", 8.4, "Bold", INK)
    label(RIGHT, 38, f"{num:02d}     /     {tag.upper()}", 8.4, "Bold", SLATE, "right")
    rule(LEFT, 50, RIGHT, 50)
    label(LEFT, 92, title, 26.2, "Title", INK, limit=WIDTH)
    paragraph(LEFT, 119, WIDTH, subtitle, 11.5, 16.1, SLATE, last=152)


def finish(source):
    rule(LEFT, 744, RIGHT, 744)
    label(LEFT, 763, source, 8.1, "Sans", SLATE, limit=457)
    label(RIGHT, 763, f"{page_no:02d}  /  {PAGES}", 8.4, "Bold", TEAL, "right")
    c.showPage()


def table(y, cols, rows, rh=26, fs=10, head=9.05, first=1, highlight=(), x=LEFT):
    width = sum(n for _, n in cols)
    if width + x > RIGHT + 0.1:
        raise ValueError((width + x, "table"))
    rect(x, y, width, 25, INK)
    xx = x
    for j, (name, w) in enumerate(cols):
        left = j < first
        label(
            xx + 8 if left else xx + w - 8,
            y + 16.6,
            name,
            head,
            "Bold",
            PAPER,
            "left" if left else "right",
            w - 14,
        )
        xx += w
    for i, row in enumerate(rows):
        assert len(row) == len(cols)
        y0 = y + 25 + i * rh
        if i in highlight:
            rect(x, y0, width, rh, MINT)
        elif i % 2 == 1:
            rect(x, y0, width, rh, TINT)
        xx = x
        for j, (text, (_, w)) in enumerate(zip(row, cols, strict=True)):
            left = j < first
            face = "Bold" if i in highlight else "Sans"
            label(
                xx + 8 if left else xx + w - 8,
                y0 + rh * 0.5 + fs * 0.34,
                text,
                fs,
                face,
                TEAL if i in highlight else INK,
                "left" if left else "right",
                w - 14,
            )
            xx += w
        rule(x, y0 + rh, x + width, y0 + rh, FOG, 0.45)
    return y + 25 + rh * len(rows)


def callout(y, height, heading, body, color=TEAL, bg=MINT):
    rect(LEFT, y, WIDTH, height, bg)
    rect(LEFT, y, 3.1, height, color)
    label(LEFT + 15, y + 21, heading, 11.5, "Bold", color, limit=WIDTH - 28)
    paragraph(LEFT + 15, y + 40, WIDTH - 30, body, 10.2, 14.5, INK, last=y + height - 8)


def beam():
    # Oblique diagram of the triangulated beam with a cap on the end section.
    def pt(x, y, z):
        return (85 + 59 * x + 23 * y, 385 + 5 * x - 14 * y - 38 * z)

    def face(corners, col):
        vv = [pt(*p) for p in corners]
        poly(vv, col, "#5A8491", 0.69)
        rule(*vv[0], *vv[2], "#7BA5AC", 0.49)

    for x in range(5):
        for y in range(3):
            face(
                [(x, y, 2), (x + 1, y, 2), (x + 1, y + 1, 2), (x, y + 1, 2)], "#E6F4F1"
            )
        for z in range(2):
            face(
                [(x, 0, z), (x + 1, 0, z), (x + 1, 0, z + 1), (x, 0, z + 1)], "#CBDFE4"
            )
    for y in range(3):
        for z in range(2):
            face(
                [(5, y, z), (5, y + 1, z), (5, y + 1, z + 1), (5, y, z + 1)], "#A8C7CE"
            )
    # The four trace vertices are on the x=5 end face.
    t = [pt(5, y, z) for y, z in [(1, 1), (2, 1), (2, 2), (1, 2)]]
    apex = pt(5.8, 1.5, 1.5)
    for i, col in zip([1, 2, 3, 0], ["#DF7249", "#FFCBAB", "#FBA271", "#F5824D"]):
        poly([t[i], t[(i + 1) % 4], apex], col, ORANGE, 1)
    for x, y in t + [apex]:
        dot(x, y, 2.6, ORANGE, PAPER, 0.55)
    for z in range(3):
        for y in range(4):
            if y == 0 or z == 2:
                dot(*pt(0, y, z), 2.6, TEAL, PAPER)
    rule(*pt(0, 0, 0), *pt(0, 0, 2), TEAL, 2.7)
    rule(*pt(0, 0, 2), *pt(0, 3, 2), TEAL, 2.7)
    for z in [i / 5 for i in range(10)]:
        x, y = pt(0, 0, z)
        rule(x - 8, y + 4, x, y - 2, TEAL, 1)
    rule(118, 287, 98, 260, TEAL, 0.9)
    label(64, 251, "Clamped face", 9.6, "Bold", TEAL)
    rule(287, 309, 294, 274, SLATE, 0.8)
    label(236, 264, "Unchanged exterior", 9.6, "Bold", SLATE)
    rule(*apex, 513, 305, ORANGE, 0.8)
    label(544, 295, "Edited cap", 9.6, "Bold", ORANGE, "right")
    arrow(apex[0] + 3, apex[1] + 4, apex[0] + 3, apex[1] + 51, ORANGE, 1.7)
    label(apex[0] + 12, apex[1] + 50, "Load", 9.1, "Bold", ORANGE)
    x, y = pt(5, 0, 0)
    dot(x, y, 3.4, INK, PAPER, 0.9)
    rule(x, y, x - 17, y + 15, INK, 0.8)
    label(x - 22, y + 19, "Displacement probe", 9.2, "Bold", INK, "right")


def cover():
    global page_no
    page_no = 1
    c.bookmarkPage("p1")
    c.addOutlineEntry("Certified bounds after a local edit", "p1", 0)
    rect(0, 0, W, H, PAPER)
    rect(0, 0, W, 8, TEAL)
    group(LEFT, 46, "Computational mechanics   /   Research brief")
    label(RIGHT, 46, "28 DEC 2026", 9, "Bold", SLATE, "right")
    label(LEFT, 102, "Certified bounds after", 34, "Title", INK)
    label(LEFT, 143, "a local edit", 34, "Title", INK)
    paragraph(
        LEFT,
        177,
        WIDTH,
        "A small interface solve can certify work, point motion and stress across an edited 3D finite-element solid. It needs information about the unchanged exterior.",
        12.35,
        18.4,
        SLATE,
        last=218,
    )
    rect(LEFT, 229, WIDTH, 221, TINT)
    beam()
    group(LEFT, 481, "Measured on a beam with 6,048 free body coordinates")
    items = [
        ("26.8×", "Local cap edits"),
        ("13.8×", "Dispersed edits"),
        ("17.3×", "Single-cut search"),
    ]
    for j, (num, text) in enumerate(items):
        x = LEFT + 178 * j
        if j:
            rule(x - 13, 496, x - 13, 556)
        label(x, 527, num, 26, "Title", TEAL if j < 2 else INK)
        label(x, 550, text, 10.3, "Bold", INK)
    paragraph(
        LEFT,
        581,
        WIDTH,
        "Elapsed speedups include setup against ordinary banded reanalysis. Each walk tested 2,048 edits with the helper compiled. The complete search certified the best of 9,216 removals using intact fields and local patches. No edited design needed a global solve to choose the winner.",
        10.6,
        15.9,
        last=633,
    )
    callout(
        649,
        78,
        "The guarantee concerns the discrete model",
        "The old displacement field alone cannot give a finite ceiling for every local deletion. A continuum guarantee needs additional data and a separate error estimate.",
    )
    finish(
        "Main results     results/README.md    /    Proofs     report.md and LEAN.md"
    )


def display(y, equation, size=12.2, x=LEFT, w=WIDTH, bg=TINT, color=INK):
    rect(x, y, w, 37, bg)
    label(x + w / 2, y + 23, equation, size, "Math", color, "center", limit=w - 16)


def local():
    start(
        2,
        "Prepared exterior",
        "Make the exterior reusable",
        "Keep every cell that can change in a patch. This includes all cells incident to a moving vertex. Only the patch and its interface enter the next solve.",
    )
    group(LEFT, 168, "01    Eliminate the unchanged interior once")
    paragraph(
        LEFT,
        190,
        WIDTH,
        "Write the fixed equilibrium as Ay + Bt = f, with interior displacement y, interface displacement t and positive definite A. Store the responses c and L, the condensed stiffness S and interface load b. Use one factorization with one more right-hand side than there are trace coordinates.",
        last=239,
    )
    display(239, "y = c + Lt             Ac = f             AL = -B             t = Rx")
    group(LEFT, 302, "02    Solve for the changed coordinates")
    paragraph(
        LEFT,
        323,
        WIDTH,
        "The new patch has stiffness D, load g and displacement x. The tie R maps x to the fixed trace. Substitution gives both the reduced equilibrium and the work identity. A linear probe in the exterior becomes an affine function of t. Recompute any changed interpolation weights.",
        last=361,
    )
    display(
        372,
        "M = D + RᵀSR           J = g + Rᵀb           Mx = J           C = fᵀc + Jᵀx",
        11.8,
    )
    group(LEFT, 435, "03    Recover the stress measure without scanning the exterior")
    paragraph(
        LEFT,
        456,
        WIDTH,
        "Use one constant stress per affine tetrahedron. Each exterior squared von Mises stress is a quadratic in z = (1,t). List the distinct products of two entries of z in a vector a. If a sample has coefficients d, its fourth power is (dᵀa)². Store the sum H of the matrices ddᵀ.",
        font="Math",
        size=10.15,
        lead=15.6,
        last=505,
    )
    display(
        519,
        "Sε⁴ = ε⁴ + aᵀHa + Σlocal VM(σ)⁴                    ε = 0.001",
        12.4,
        bg=MINT,
        color=TEAL,
    )
    paragraph(
        LEFT,
        580,
        WIDTH,
        "This smooth fourth norm bounds the largest sampled stress from above. It changes with sample count. Failing its limit need not violate a limit on the maximum. The stress polynomial can be recentered and grouped without changing the result.",
        last=618,
    )
    callout(
        644,
        83,
        "When does the cost stay local?",
        "For a selector tie, k local coordinates, r trace coordinates and m patch cells, dense work scales as k³ + (1 + r)⁴ + m at fixed precision. A 12-coordinate trace needs 1,820 grouped coefficients. A large interface can erase the savings.",
    )
    finish(
        "Derivation     report.md, sections 1-3     /     Lean     Port, Packed, Quartic and VerifiedQuery"
    )


def neck():
    # Projection of the actual family. The drawing exaggerates small widths.
    rect(LEFT, 158, WIDTH, 164, TINT)
    group(LEFT + 16, 181, "One deleted cell can expose a distant weak section")
    unit = 35.5
    x0 = 93
    base = 277
    points = []
    for j, w in enumerate([1, 1, 1, 1, 1, 0.29, 0.29, 2.42, 1, 1, 1, 1, 1]):
        x = x0 + j * unit
        points.append([(x, base), (x - 13, base - 11), (x + 4, base - 29 * w)])
    for i in range(12):
        lhs, r = points[i], points[i + 1]
        col = TEAL if i in (4, 5, 6, 7) else SKY
        poly([lhs[1], r[1], r[2], lhs[2]], MINT if col == TEAL else SOFT, col, 0.72)
        rule(*lhs[2], *r[1], col, 0.5)
        poly(
            [lhs[0], r[0], r[2], lhs[2]],
            "#A9DED2" if col == TEAL else "#C7DBEC",
            col,
            0.73,
        )
        rule(*lhs[2], *r[0], col, 0.53)
    a = points[0]
    apex = (x0 - unit, base)
    for i in [0, 2, 1]:
        rule(*apex, *a[i], ORANGE, 1.1, [2, 2])
        rule(*a[i], *a[(i + 1) % 3], ORANGE, 0.84)
    a = points[-1]
    apex = (x0 + 13 * unit, base)
    poly([a[2], apex, a[0]], "#AFC9D4", SLATE, 1.1)
    for p in [a[0], a[1], apex]:
        dot(*p, 2.8, INK, PAPER, 0.6)
    label(65, 218, "Delete", 9.3, "Bold", ORANGE)
    rule(80, 223, 75, 267, ORANGE, 0.8)
    label(193, 218, "Thin slab", 9.3, "Bold", TEAL)
    rule(234, 220, 289, 264, TEAL, 0.8)
    label(490, 218, "Supports", 9.3, "Bold", INK)
    rule(513, 223, 532, 273, INK, 0.8)
    for n, title in enumerate(["Uniform group", "Variable group", "Uniform group"]):
        lhs = x0 + n * 4 * unit
        r = lhs + 4 * unit
        rule(lhs + 1, 289, r - 1, 289, SLATE, 0.6)
        label((lhs + r) / 2, 306, title, 8.85, "Bold", SLATE, "center")


def limit():
    start(
        3,
        "Information limit",
        "Why the old solution can fail",
        "Imagine an algorithm that can read any remote group of elements it chooses. It has the entire old field, loads, stresses, reactions and total volume, with no prepared geometric summary.",
    )
    neck()
    section(351, "A supported 3D counterexample")
    paragraph(
        LEFT,
        374,
        WIDTH,
        "Stack triangular sections in four-slab groups. Widths 1, h, h, 3 - 2h, 1 keep the volume fixed. End tetrahedra restrain a solid under two unit axial forces. The old field translates every section by one unit, so all intervening stresses vanish, whatever the hidden widths.",
        last=410,
    )
    paragraph(
        LEFT,
        438,
        WIDTH,
        "Remove the left end cell. Six scalar restraints on the right still give uniqueness. Equilibrium across the thin slabs and continuity across cell faces now imply the following lower bounds. Here u is the axial displacement of the left load point.",
        last=474,
    )
    display(
        485,
        "C ≥ 4 + Σ 1/(3h)           u = C - 2           Sε⁴ ≥ Σ [(1 - h)/(2h)]⁴",
        12.1,
    )
    paragraph(
        LEFT,
        548,
        WIDTH,
        "An unread width can approach zero without changing any answer the algorithm has seen. No finite upper bound survives. Even with widths restricted to 1 or 1/256, a deterministic rule that always estimates any one output within a factor of two must inspect over two thirds of the groups on the uniform solid.",
        last=603,
    )
    callout(
        627,
        98,
        "A separate obstruction applies to the continuum",
        "An extra smooth displacement supported inside a constant-material P1 cell has zero mean gradient. Its associated force can do zero work on every discrete test while changing the exact solution arbitrarily. A continuum bound needs resolved load, geometry and error data.",
        ORANGE,
        SAND,
    )
    finish(
        "Construction     report.md, section 9     /     Lean     VectorSolid, VectorCuts, SolidProbe and RandomProbe"
    )


def ellipse():
    # Exact completion example with old v=f=0, old and new patch matrices I.
    x0, y0, scale = 78, 346, 174

    def xx(t):
        return x0 + scale * t

    def yy(z):
        return y0 - scale * z

    rect(LEFT, 236, 226, 229, TINT)
    dot(xx(0.5), yy(0), scale / 2, "#BCE8DE", TEAL, 1.35)
    rect(xx(0), yy(-0.3), 0.1 * scale, 0.265 * scale, "#F5B69B")
    for t, z in [(0.1, -0.3)]:
        rule(xx(t), yy(0.505), xx(t), yy(-0.565), ORANGE, 0.85, [3, 2])
        rule(xx(-0.06), yy(z), xx(1), yy(z), ORANGE, 0.85, [3, 2])
    rule(xx(0), yy(0.573), xx(0), yy(-0.57), INK, 0.85)
    rule(xx(-0.1), yy(0), xx(1.04), yy(0), INK, 0.85)
    label(60, 251, "z", 9.4, "Bold", SLATE)
    label(264, 342, "t", 9.4, "Bold", SLATE, "right")
    for z in [0.5, -0.5]:
        label(72, yy(z) + 3, str(z).replace("0.", "."), 8.2, "Sans", SLATE, "right")
        rule(75, yy(z), 81, yy(z), INK, 0.7)
    for t in [0, 0.5, 1]:
        label(xx(t) - 3, yy(0) + 12, str(t), 8.4, "Sans", INK, "center")
    label(xx(0.49), yy(0.17), "Possible", 9.4, "Bold", TEAL, "center")
    label(xx(0.1) + 6, yy(0.505) + 3, "0.1", 8.55, "Bold", ORANGE)
    dot(xx(0.1), yy(-0.3), 3.4, PAPER, ORANGE, 1.65)
    rule(xx(0.1) + 3, yy(-0.3) + 3, 125, 443, ORANGE, 0.85)
    label(130, 448, "Excluded contact", 9.2, "Bold", ORANGE)
    label(251, yy(-0.3) + 14, "-0.3", 9, "Bold", ORANGE, "right")


def envelope():
    start(
        4,
        "One exact old field",
        "How far can one field take us?",
        "Keep the old load, displacement and work and the old and new patch matrices. Allow any symmetric positive semidefinite exterior that fits those data and supports both designs.",
    )
    paragraph(
        LEFT,
        172,
        WIDTH,
        "For old patch P, field v and load f, write w = f - Pv. If d = vᵀw is positive, the exterior dominates wwᵀ/d by Cauchy-Schwarz. The remaining stiffness is positive semidefinite and annihilates v. For d = 0 the known lower matrix is zero. The possible outputs can now be characterized exactly.",
        font="Math",
        size=10,
        lead=15.8,
        last=222,
    )
    ellipse()
    group(291, 252, "Why a joint test is stronger")
    paragraph(
        291,
        275,
        275,
        "Take both patches equal to the identity, old load zero and a new unit load along the first axis. For work t and second displacement z, the closure of the possible pairs is a disk.",
        size=10.3,
        lead=14.5,
        last=324,
    )
    label(428, 350, "(t - 1/2)² + z² ≤ 1/4", 13.4, "MathB", TEAL, "center")
    paragraph(
        291,
        376,
        275,
        "Require t < 0.1 and z at most -0.3. Both separate ranges pass. The target touches the disk only at t = 0.1, which fails strict improvement. The exact rule detects this contact using rational inequalities.",
        size=10.3,
        lead=14.6,
        last=449,
    )
    section(498, "Finite ranges on 1,152 edits")
    table(
        515,
        [
            ("Known patch", 179),
            ("Work", 78),
            ("End z", 79),
            ("Near y", 83),
            ("Stress", 101),
        ],
        [
            ("One tetrahedron", "768", "0", "18", "768"),
            ("Its cube", "1,152", "0", "394", "1,152"),
            ("Strip to clamp", "1,152", "1,152", "1,152", "1,152"),
        ],
        rh=24,
        highlight=(2,),
    )
    paragraph(
        LEFT,
        639,
        WIDTH,
        "Counts require two finite endpoints. The 384 removals all lacked a finite work ceiling on the smallest patch. All 18,488 reported finite endpoints contained the correct side of each exact solution. Stress uses an additional old moment and an energy constant. The work and signed ranges are sharp for the matrix relaxation. A realizable mesh can be more restrictive.",
        size=10.45,
        lead=15.3,
        last=715,
    )
    finish(
        "Theory     envelope.md     /     Experiments     results/envelope.md and results/joint-exact.md"
    )


def removal():
    start(
        5,
        "True voids",
        "Delete material exactly",
        "Discard the element stiffness and its stress sample. Retire unused coordinates. Before proceeding, specify what happens to any load or requested measurement on removed material.",
    )
    group(LEFT, 168, "First classify the edited equilibrium")
    table(
        183,
        [("Condition for a symmetric PSD stiffness", 241), ("Consequence", 279)],
        [
            ("A null mode does work against the force", "No equilibrium exists."),
            (
                "Balanced force, probe sees a null mode",
                "Signed readings fill the real line.",
            ),
            (
                "Balanced force, probe kills all null modes",
                "That signed reading is unique.",
            ),
        ],
        fs=9.75,
        rh=24,
        first=2,
    )
    paragraph(
        LEFT,
        303,
        WIDTH,
        "For a balanced force all solutions differ by a zero-energy mode. Work is unchanged by orthogonality. Each remaining cell has strictly positive energy on nonzero strain, so all solutions give the same active stresses. An exact rank test handles partial restraints and disconnected parts.",
        size=10.3,
        lead=15,
        last=349,
    )
    section(387, "A cheaper bound for dispersed holes")
    paragraph(
        LEFT,
        411,
        WIDTH,
        "Start with the intact solution and unit-load adjoints for the probes. In a cube with one tetrahedron removed, let D be its lost stiffness and P the stiffness of the five survivors. Solve PZ = D on the cube. These corrections balance the missing forces, even though P itself has rigid modes.",
        size=10.6,
        lead=15.4,
        last=462,
    )
    paragraph(
        LEFT,
        487,
        WIDTH,
        "For the actual load F and trial v let L = 2Fᵀv - vᵀKv. Let H be the sum of the local correction energies. Completing the square gives the work interval and the energy distance to the midpoint of trial and corrected local fields.",
        font="Math",
        size=10.05,
        lead=15.4,
        last=535,
    )
    display(
        550,
        "L ≤ C ≤ L + H                |Sε - Sε(midpoint)| ≤ √(c* H) / 2",
        12,
        bg=MINT,
        color=TEAL,
    )
    paragraph(
        LEFT,
        612,
        WIDTH,
        "The stress factor c* is the largest 3μ/V over active cells. A small volume V can make this bound loose. A similar cross term controls signed probes.",
        size=10.5,
        lead=15.4,
        last=631,
    )
    callout(
        650,
        78,
        "When the local check applies",
        "The tested ledger allows one missing cell per six-tetrahedron unit cube and unchanged forces. More general cuts require a new balance proof, a prepared trace or a verified full solve.",
    )
    finish(
        "Proofs     report.md, sections 4 and 6     /     Lean     Alternative, Perforated, Midpoint and Complementary"
    )


def hole_chart():
    d = load("dispersed")["widths_by_hole_count"]
    rect(LEFT, 160, WIDTH, 212, TINT)
    label(
        61, 181, "Absolute interval width by number of active holes", 10.2, "Bold", INK
    )
    for x, color, txt in [(405, TEAL, "Median"), (487, ORANGE, "95th pct.")]:
        rule(x, 177, x + 15, 177, color, 1.9)
        label(x + 20, 181, txt, 8.8, "Bold", color)
    for j, (name, key, maximum) in enumerate(
        [("Compliance", "compliance", 0.30), ("Stress", "stress4", 2.4)]
    ):
        left = 92 + 253 * j
        top = 216
        sx, sy = 196 / 16, 110 / maximum
        label(left, 205, name, 9.6, "Bold", SLATE)
        for i in range(4):
            t = i * maximum / 3
            y = top + 110 - sy * t
            rule(left, y, left + 196, y, FOG if i else SLATE, 0.6)
            label(left - 7, y + 3, f"{t:.1f}", 8.3, "Sans", SLATE, "right")
        for i in [0, 4, 8, 12, 16]:
            label(left + sx * i, 343, i, 8.4, "Sans", SLATE, "center")
        label(left + 98, 360, "Active holes", 8.65, "Bold", SLATE, "center")
        for stat, color in [("p95", ORANGE), ("median", TEAL)]:
            pts = [
                (left + sx * i, top + 110 - sy * d[str(i)][key][stat])
                for i in range(17)
            ]
            assert min(p[1] for p in pts) >= top
            poly(pts, None, color, 1.55, False)
            for x, y in pts:
                dot(x, y, 2.0, color, PAPER, 0.4)


def chain():
    start(
        6,
        "Long chains",
        "When to solve again",
        "Keep a fixed reference design. A trace query starts anew from that reference. A deletion ledger records the contributions of currently missing cells and cancels them exactly on restoration.",
    )
    hole_chart()
    paragraph(
        LEFT,
        398,
        WIDTH,
        "In 2,048 random steps on the small beam, all 64 returns to the intact body reproduced the same bounds. With bounded contributions, work and signed widths grow at most linearly in the active hole count, and stress width at most as its square root, before numerical rounding.",
        size=10.5,
        lead=15.4,
        last=449,
    )
    section(475, "A decision rule for minimization")
    rows = [
        (
            "01",
            "Discard",
            "If the lower work bound reaches the feasible incumbent's upper bound, strict improvement is impossible. A constraint lower bound above its limit also eliminates a candidate.",
        ),
        (
            "02",
            "Refine",
            "If the decision overlaps, tighten the local solve, raise precision or enlarge the patch. Intersect valid bounds for the same physical problem.",
        ),
        (
            "03",
            "Re-solve",
            "Switch when support or certification fails, the edit leaves the cache, or required widths or decisions remain unresolved at the local budget.",
        ),
    ]
    for i, (n, verb, txt) in enumerate(rows):
        y = 503 + 48 * i
        label(LEFT, y, n, 10.15, "Bold", TEAL)
        label(70, y, verb, 10.8, "Bold", INK)
        paragraph(144, y, 422, txt, size=9.7, lead=13.5, last=y + 29)
    callout(
        647,
        80,
        "A search that actually changed the next proposal",
        "The fast search used 27 full solves to start and 141 for 1,024 swaps. It accepted the same 29 moves as exhaustive reanalysis. Work fell 1.6244%. CPU time fell from 61.93 to 11.58 seconds.",
    )
    finish(
        "Chain data     results/dispersed.json     /     Search     results/stream.md     /     Rule     report.md, section 7"
    )


def legend(x, y, color, name):
    rect(x, y - 7, 9, 7, color)
    label(x + 14, y, name, 8.85, "Bold", SLATE)


def tightening_chart():
    records = load("taylor")["results"]
    rect(LEFT, 160, WIDTH, 220, TINT)
    label(
        61,
        183,
        "Median stress interval width as a share of the verified value",
        10.3,
        "Bold",
        INK,
    )
    legend(62, 204, SKY, "Original ledger")
    legend(175, 204, TEAL, "With stress adjoint")
    left = 154
    unit = 314 / 110
    for i in [0, 25, 50, 75, 100]:
        x = left + i * unit
        rule(x, 218, x, 349, FOG, 0.75)
        label(x, 366, f"{i}%", 8.5, "Sans", SLATE, "center")
    for j, row in enumerate(records):
        y = 221 + 45 * j
        label(61, y + 19, f"{row['size']:,} DOFs", 9.4, "Bold", INK)
        for n, (key, col) in enumerate([("ledger", SKY), ("taylor", TEAL)]):
            ratio = row["checks"]["widths"]["all"]["raw"][key]["relative"]["median"][0]
            bar = ratio * unit * 100
            ky = y + n * 15
            rect(left, ky, bar, 11, col)
            label(left + bar + 6, ky + 9, f"{ratio * 100:.3g}%", 9.25, "Bold", col)


def taylor():
    start(
        7,
        "Sharper stress bounds",
        "One more field for stress",
        "An additional adjoint controls the part of the change aligned with the existing stress. An explicit bound covers the nonlinear remainder.",
    )
    tightening_chart()
    paragraph(
        LEFT,
        406,
        WIDTH,
        "Prepare the intact adjoint for one quarter of the stress fourth moment. On each edited cube, balance its lost forces and the change of the moment gradient at the midpoint. Only three additional pairs of numbers are needed per outstanding hole.",
        last=453,
    )
    group(LEFT, 478, "Why the remainder matters")
    paragraph(
        LEFT,
        501,
        WIDTH,
        "Let q be a squared midpoint stress, d the squared stress of the error and b the corresponding inner product. Then b² is at most qd. The true squared stress is q + 2b + d. After removing its contribution to the linear term, the fourth power leaves",
        size=10.65,
        lead=15.6,
        last=547,
    )
    display(
        556,
        "(q + 2b + d)² - q² - 4qb  =  (2b + d)² + 2qd  ≥  0",
        12.1,
        bg=MINT,
        color=TEAL,
    )
    paragraph(
        LEFT,
        613,
        WIDTH,
        "If Q bounds all q and V bounds the sum of d, the total remainder is at most (6Q + 4√(QV) + V)V. Intersect with the original bounds. This cannot make them wider.",
        size=10.05,
        lead=15.2,
        font="Math",
        last=631,
    )
    callout(
        650,
        78,
        "Every active case improved",
        "All 5,952 states with holes gave narrower stress intervals. The 192 intact returns tied. At 6,048 coordinates, median width fell to 1.36%, the 95th percentile to 5.36% and the maximum to 9.57%. Work and motion bounds were unchanged.",
    )
    finish(
        "Derivation     taylor.md     /     Lean     Taylor.guaranteed     /     Data     results/taylor.md"
    )


def accuracy():
    start(
        8,
        "Validation",
        "What the tests established",
        "Each main walk used 2,048 random edits. The cap walk made 691 additions, 691 deletions and 666 boundary moves. The other walk made 1,024 cuts and 1,024 restorations.",
    )
    group(LEFT, 167, "Median relative widths on the 6,048-coordinate beam")
    table(
        181,
        [
            ("Method", 165),
            ("Work", 82),
            ("Tip z", 83),
            ("Midspan y", 95),
            ("Stress", 95),
        ],
        [
            ("Fixed-point cap", "2.73e-11", "6.57e-11", "9.90e-10", "3.27e-9"),
            ("Simple ledger", "0.154%", "0.207%", "1.48%", "30.6%"),
            ("Stress adjoint", "0.154%", "0.207%", "1.48%", "1.36%"),
        ],
        rh=25,
        highlight=(2,),
    )
    paragraph(
        LEFT,
        304,
        WIDTH,
        "Width means the full interval length divided by the absolute reference value, before rounding for display. Near zero it can be misleading. A small-beam midspan reading had a relative width of about 138,500. Use an absolute tolerance as well.",
        size=10.4,
        lead=15.3,
        last=351,
    )
    section(376, "How the references were built")
    details = [
        (
            "Exact",
            "On the 180-coordinate body, each step received a full rational re-solve. The comparison used exact work, signed readings and fourth powers. All 4,096 main transitions passed.",
        ),
        (
            "Larger",
            "At 1,440 and 6,048 coordinates, fresh global factorizations were refined and their residuals recomputed exactly. The widest reference interval was below 8e-61.",
        ),
        (
            "Interior",
            "A separate 1,024-edit test tracked one interior point in the exterior and another in the moving patch. All 10,240 intervals passed, including displacement magnitudes.",
        ),
    ]
    for i, (name, txt) in enumerate(details):
        y = 405 + i * 60
        label(LEFT, y, name, 10.45, "Bold", TEAL)
        paragraph(130, y, 434, txt, size=10.2, lead=14.8, last=y + 31)
    paragraph(
        LEFT,
        590,
        WIDTH,
        "The five original variants covered 30,720 four-output boxes across all sizes. The stress-adjoint test added 6,144 boxes on the same dispersed walks. No verified reference escaped any of them.",
        size=10.55,
        lead=15.3,
        last=627,
    )
    callout(
        645,
        84,
        "When a full floating solve falls outside",
        "Of 122,880 comparisons, 27,730 floating values fell outside the raw bounds and 27,643 outside the outward binary64 displays. Some bounds were tighter than the solver error. Every verified reference was inside both intervals. Both lists are archived.",
        ORANGE,
        SAND,
    )
    finish(
        "Results     results/references.md     /     Logs     results/double-outside.csv.gz and audit/raw_vs_display.csv"
    )


def time_chart():
    main = load("timing")["results"]
    refine = load("taylor")["results"]
    rect(LEFT, 159, WIDTH, 252, TINT)
    label(
        60,
        181,
        "Full elapsed time divided by certified elapsed time",
        10.25,
        "Bold",
        INK,
    )
    legend(61, 202, TEAL, "Cap")
    legend(120, 202, SKY, "Simple ledger")
    legend(225, 202, ORANGE, "Stress adjoint")
    left = 149
    scale = 343 / 28
    for j in [0, 5, 10, 15, 20, 25]:
        x = left + j * scale
        rule(x, 218, x, 381, FOG, 0.75)
        label(x, 397, f"{j}×", 8.45, "Sans", SLATE, "center")
    rule(left + scale, 218, left + scale, 381, SLATE, 0.7, [1.5, 2])
    label(left + scale + 6, 216, "Break-even", 7.75, "Sans", SLATE)
    for i, n in enumerate([180, 1440, 6048]):
        y = 222 + i * 56
        label(60, y + 25, f"{n:,} DOFs", 9.55, "Bold", INK)
        ratios = []
        for mode, key in (("cap", "quick"), ("dispersed", "ledger")):
            r = next(a for a in main if a["mesh"] == n and a["mode"] == mode)
            ratios.append(r["medians"]["wall"][key]["incl_setup_ratio"])
        t = next(a for a in refine if a["size"] == n)
        ratios.append(
            t["checks"]["timing"]["wall"]["medians"]["taylor"]["full_over_total"]
        )
        for k, (col, value) in enumerate(zip([TEAL, SKY, ORANGE], ratios, strict=True)):
            ky = y + 14 * k
            rect(left, ky, value * scale, 10.3, col)
            label(left + value * scale + 5, ky + 8.2, f"{value:.3g}×", 8.8, "Bold", col)


def performance():
    start(
        9,
        "Speed",
        "What a speedup includes",
        "These elapsed ratios charge setup over 2,048 proposals. Each method evaluates all four outputs. The full baseline reuses the fixed assembly and refactors the entire edited stiffness by banded Cholesky.",
    )
    time_chart()
    paragraph(
        LEFT,
        438,
        WIDTH,
        "Methods took turns going first on a shared AMD EPYC 9V74 host, with one CPU affinity and one BLAS thread. Each result is the median of ratios from three repeats. The stress-adjoint study had a separate interleaved baseline. A result below one favors the full solve.",
        size=10.5,
        lead=15.3,
        last=487,
    )
    group(LEFT, 512, "How much setup changes the cap comparison")
    table(
        527,
        [
            ("Body coordinates", 157),
            ("Queries only", 105),
            ("With setup", 109),
            ("With compilation", 149),
        ],
        [
            (
                f"{r['mesh']:,}",
                *(
                    f"{r['medians']['wall']['quick'][k]:.3g}×"
                    for k in ("online_ratio", "incl_setup_ratio", "incl_compile_ratio")
                ),
            )
            for r in load("timing")["results"]
            if r["mode"] == "cap"
        ],
        rh=23,
        highlight=(2,),
    )
    callout(
        643,
        85,
        "A strong unverified baseline",
        "With both helpers compiled, ordinary floating condensation took about 18% of the certified CPU time on 1,024 edits of the largest cap. Charging compilation reversed the order. The floating estimates give no enclosure guarantee.",
        ORANGE,
        SAND,
    )
    finish(
        "Timing protocols     results/timing.md, results/taylor.md and results/trace-methods.md"
    )


def patch_blocks():
    rec = load("patch-check")
    rect(LEFT, 159, WIDTH, 209, TINT)
    group(61, 181, "Patch refinements during the 9,216-cut search")
    rect(382, 174, 11, 8, CORAL)
    label(399, 181, "Cube containing the winning cut", 8.5, "Bold", INK)
    for side, calls in rec["visits"]:
        x0 = 138 + 168 * (side - 2)
        y0 = 253
        d = 19

        def pt(i, j, k):
            return (
                x0 + d * ((i - side / 2) + 0.58 * (j - side / 2)),
                y0
                + d
                * (
                    0.18 * (i - side / 2)
                    - 0.41 * (j - side / 2)
                    - 0.84 * (k - side / 2)
                ),
            )

        for i in range(side):
            for j in range(side):
                a, b, c0, e = (
                    pt(i, 0, j),
                    pt(i + 1, 0, j),
                    pt(i + 1, 0, j + 1),
                    pt(i, 0, j + 1),
                )
                poly([a, b, c0, e], "#C9E0E6", "#528392", 0.55)
                poly(
                    [
                        pt(side, i, j),
                        pt(side, i + 1, j),
                        pt(side, i + 1, j + 1),
                        pt(side, i, j + 1),
                    ],
                    "#9CBFCB",
                    "#528392",
                    0.55,
                )
                top = [
                    pt(i, j, side),
                    pt(i + 1, j, side),
                    pt(i + 1, j + 1, side),
                    pt(i, j + 1, side),
                ]
                col = CORAL if i == j == side // 2 else "#E2F6F3"
                poly(top, col, "#528392", 0.6)
                rule(*top[0], *top[2], "#B34629" if col == CORAL else "#86B4BA", 0.42)
        label(x0, 325, f"{side} × {side} × {side}", 11.1, "Bold", INK, "center")
        label(
            x0,
            345,
            f"{calls} " + ("queries" if calls > 1 else "query"),
            10,
            "Bold",
            TEAL,
            "center",
        )


def patch_page():
    start(
        10,
        "Local refinement",
        "Expand the patch when needed",
        "The first estimate may leave several cuts in contention. A larger neighborhood lets the displacement and stress adjoint respond more accurately to each removal.",
    )
    patch_blocks()
    group(LEFT, 396, "What the two local problems tell us")
    paragraph(
        LEFT,
        418,
        WIDTH,
        "Balance the forces lost at the cut twice. First allow the patch boundary to move, removing any rigid modes. Then fix the interface to the exterior. Average the two displacement corrections. The energy error of this midpoint, including the entire exterior, is half the energy distance between the two corrections for exact solves.",
        size=10.45,
        lead=15.45,
        last=473,
    )
    paragraph(
        LEFT,
        498,
        WIDTH,
        "Repeat with the stress adjoint and the change of the moment gradient. The product of the two error bounds controls the linear term. Add the nonlinear remainder from page 7. With approximate solves, include residual and input error allowances on both fields.",
        size=10.45,
        lead=15.45,
        last=543,
    )
    section(577, "A second beam with 1,280 random deletions")
    table(
        591,
        [("Median width", 172), ("Work", 150), ("Smooth stress", 198)],
        [
            ("First estimate", "0.05153%", "0.2247%"),
            ("After one larger patch", "0.001461%", "0.006113%"),
        ],
        rh=22,
        fs=9.65,
        highlight=(1,),
    )
    paragraph(
        LEFT,
        683,
        WIDTH,
        "All 1,280 distinct cuts on this 1,260-coordinate beam tightened both intervals. Every result passed a fresh verified re-solve. Total elapsed time including setup was 26.62 seconds locally and 59.99 seconds for full verification. The signed point intervals stayed unchanged.",
        size=10.25,
        lead=15.0,
        last=727,
    )
    finish(
        "Patch proof     expanding.md and examples/Patch.lean     /     Holdout     results/patch-random.json"
    )


def finite():
    start(
        11,
        "Complete search",
        "Which tetrahedron to remove?",
        "Minimize smooth stress across 9,216 single deletions on the largest beam. Work may reach 2.56687 and absolute tip z motion 7.34288, about 1% above their intact values.",
    )
    rec = load("one-hole")
    local_check = load("patch-check")
    paired = load("patch-double-check")["stats"]
    n, kept = rec["count"], local_check["touched"]
    win = rec["winner"]
    assert win["id"] == 8889 and rec["runner_up"]["id"] == 8887 and n - kept == 8511
    rect(LEFT, 161, WIDTH, 108, TINT)
    group(62, 185, "Depth of the local search")
    w = WIDTH - 32
    rect(62, 199, w * (n - kept) / n, 22, TEAL)
    rect(62 + w * (n - kept) / n, 199, w * kept / n, 22, CORAL)
    label(73, 214, "92.4% needed no refinement", 10.35, "Bold", PAPER)
    label(
        62,
        247,
        "8,511 excluded using just their first lower bound",
        10.35,
        "Bold",
        TEAL,
    )
    label(548, 247, "705 refined", 10.35, "Bold", ORANGE, "right")
    section(300, "The best cut and the nearest competitor")
    table(
        316,
        [
            ("Tetrahedron ID", 158),
            ("Work", 106),
            ("Tip z", 117),
            ("Smooth stress", 139),
        ],
        [
            ("Intact reference", "2.54145584", "-7.27018663", "0.867974295"),
            ("8,889", "2.54275760", "-7.27021503", "0.867861159"),
            ("8,887", "2.54251406", "-7.27009251", "0.867898941"),
        ],
        rh=23.2,
        highlight=(1,),
    )
    paragraph(
        LEFT,
        435,
        WIDTH,
        "Both cuts are in cube (30, 6, 5), using zero-based indices. The objective improved by about 0.0130% over the intact beam. All candidates satisfy the two service limits. Fresh verified re-solves of all 9,216 cases agreed with the selection.",
        size=10.35,
        lead=15.3,
        last=478,
    )
    group(LEFT, 504, "Time to select the best cut, including preparation")
    table(
        516,
        [("Method", 275), ("Edited full solves", 128), ("Elapsed s", 117)],
        [
            (
                "Exhaustive verified refactorization",
                "9,216",
                f"{rec['times']['elapsed']['control_s']:,.2f}",
            ),
            (
                "Screen then verified refactorization",
                "654",
                f"{rec['times']['elapsed']['search_s']:,.2f}",
            ),
            (
                "Exhaustive ordinary refactorization",
                "9,216",
                f"{paired['elapsed']['median_full']:,.2f}",
            ),
            (
                "Screen then local patches",
                "0",
                f"{paired['elapsed']['median_local']:,.2f}",
            ),
        ],
        rh=21.7,
        fs=9.55,
        highlight=(3,),
    )
    paragraph(
        LEFT,
        651,
        WIDTH,
        "The last two rows are separate medians over three paired runs. The median paired speedup was 17.3×. The first two rows each cover a single sweep with much narrower full-solve intervals. A separate verified rank-six update method took 12.55 seconds and used 147 MiB.",
        size=10.3,
        lead=15.1,
        last=718,
    )
    finish(
        "Search     results/one-hole.md     /     Independent check     audit/CUT_SEARCH.md     /     LocalCuts.lean"
    )


def proofs():
    start(
        12,
        "Verification",
        "What Lean proves",
        "The proof library covers the discrete mathematics. Numerical witnesses check particular evaluations. Each rests on explicit hypotheses about the data supplied to it.",
    )
    group(LEFT, 168, "A certificate for a small solve")
    paragraph(
        LEFT,
        189,
        WIDTH,
        "Let Mx = J be the condensed equation, v a proposed solution, P a proposed inverse and r a nonnegative vector of radii. Use entrywise absolute values. Verify a strict contraction and an invariant interval on the actual data.",
        size=10.55,
        lead=15.4,
        last=234,
    )
    display(
        242,
        "T = |I - PM|             max row sum(T) < 1             Tr + |P(J - Mv)| ≤ r",
        11.1,
        bg=MINT,
        color=TEAL,
    )
    paragraph(
        LEFT,
        304,
        WIDTH,
        "A nonzero null vector contradicts the row bound at its largest component. A largest positive excess of the solution error above r also contradicts that bound. The port theorem lifts the result to the full equilibrium and all three output types.",
        size=10.6,
        lead=15.3,
        last=349,
    )
    group(LEFT, 379, "Where to inspect the proof")
    rows = [
        ("Port.guaranteed", "Full equilibrium and all output bounds"),
        ("Alternative.classify", "Unique or unbounded displacement"),
        ("Solid.inspect_two_thirds", "Adaptive lower bound for hidden geometry"),
        ("Taylor.guaranteed", "Stress derivative and nonlinear remainder"),
        ("Patch.guaranteed", "Larger patches and numerical error budgets"),
        ("Ranking.unique", "Strict winner from a complete interval table"),
    ]
    table(
        394,
        [("Theorem in LocalEdit", 212), ("Conclusion", 308)],
        rows,
        rh=19.8,
        fs=9.65,
        first=2,
    )
    paragraph(
        LEFT,
        560,
        WIDTH,
        "Independent assembly reproduced the systems for 13,312 fields, over two million equilibrium rows and 31,744 four-output boxes. Nine goals were compared against separately stated challenges. Six checkers accepted the main proof export.",
        size=10.35,
        lead=15.3,
        last=609,
    )
    callout(
        630,
        98,
        "Limits of the formal check",
        "For the 9,216 cuts, five measurements per trial remain hypotheses. A separate integer audit matched all 46,080 values. On the smaller walk on page 14, Lean checked each complete field. Python execution, timings and the general continuum error remain outside these proofs.",
        ORANGE,
        SAND,
    )
    finish(
        "Proof guide     LEAN.md     /     Trust assumptions     validation.md     /     Commands     REPRODUCE.md"
    )


def stability_page():
    start(
        13,
        "Grid proof",
        "How length affects stability",
        "Take n unit cubes along the beam, with any positive number across each side. Clamp the first face. Keep at least five of the six tetrahedra in every cube.",
    )
    group(LEFT, 167, "A bound for every nodal component")
    display(
        181,
        "max |vᵢ|  ≤  (9 + 12n) √n  ·  √E(v)             E(v) = vᵀKv",
        11.7,
        bg=MINT,
        color=TEAL,
    )
    paragraph(
        LEFT,
        242,
        WIDTH,
        "Lean checks the six tetrahedral orientations and strain matrices for unit Lamé parameters. Reinserting a missing tetrahedron costs a factor below 11 in cube energy. Along one row, sum the axial differences first. That bounds the cross terms in the shear strains and then every transverse displacement.",
        size=10.4,
        lead=15.2,
        last=294,
    )
    section(320, "Bending shows the exponent is sharp")
    rect(LEFT, 337, WIDTH, 152, TINT)

    # Displaced unit-height n=8 beam in the xy plane. The plot uses the
    # actual nodal map, with one common displacement scale in x and y.
    def bend(x, y):
        return (80 + 37 * (x + 0.05 * (0.5 - y) * x), 455 - 37 * (y + 0.05 * x * x / 2))

    for y in (0, 1):
        rule(80, 455 - 37 * y, 376, 455 - 37 * y, SLATE, 0.8, [3, 3])
    for x in range(1, 9):
        a, b, d, e = bend(x - 1, 0), bend(x, 0), bend(x, 1), bend(x - 1, 1)
        poly([a, b, d, e], "#D1E9E6", TEAL, 0.9)
        rule(*a, *d, "#89BEB5", 0.65)
    for x in range(9):
        for y in (0, 1):
            dot(*bend(x, y), 1.9, TEAL)
    rule(80, 410, 80, 463, INK, 2)
    for y in range(414, 464, 7):
        rule(73, y + 3, 80, y - 3, SLATE, 0.75)
    tx, ty = bend(8, 0)
    dot(tx, ty, 3.5, ORANGE, PAPER, 0.7)
    rule(tx + 4, ty, 415, ty, ORANGE, 0.75)
    arrow(405, 454, 405, ty + 2, ORANGE, 1.25)
    rule(376, 455, 415, 455, ORANGE, 0.75)
    label(431, 405, "Tip motion", 9.5, "Bold", ORANGE)
    label(431, 428, "n² / 2", 15, "MathB", INK)
    label(431, 448, "Energy  n", 9.6, "Bold", TEAL)
    label(65, 359, "Intact 8 × 1 × 1 example", 10, "Bold", INK)
    label(65, 375, "Dashed lines show the undeformed edges.", 8.9, "Sans", SLATE)
    label(65, 479, "Nodal test field shown at 5% of its amplitude", 8.6, "Sans", SLATE)
    paragraph(
        LEFT,
        514,
        WIDTH,
        "On a one-cube cross section set nodal displacements to ((1/2 − y)x, x²/2, 0). Each tetrahedron has unit elastic density. The ratio of tip displacement to the square root of the total energy is n√n / 2. No bound valid for all such beams can use a smaller power of n with a length-independent prefactor.",
        size=10.1,
        lead=15.4,
        last=564,
        font="Math",
    )
    paragraph(
        LEFT,
        588,
        WIDTH,
        "For n = 32 the proved constant is below 2,224. The original large-beam residual checks used 122,305,904,640 with holes. All measured results here retain the original constants.",
        size=10.15,
        lead=14.7,
        last=618,
    )
    callout(
        640,
        87,
        "From a global residual to error bars",
        "For any trial field, multiply the residual one-norm by the square of this constant to bound each point component error. Multiply it by 25 times the constant to bound the smooth stress error. These checks concern the stated grid without a cap.",
    )
    finish(
        "Derivation     grid.md     /     Proofs     certificates/Affine.lean, Stability.lean and Bending.lean"
    )


def walk_page():
    start(
        14,
        "Checked decisions",
        "One walk, three winners",
        "Lean checked a 2 × 2 × 2 beam from the grid through equilibrium to the output intervals. Each of the 1,024 edits removed or restored one tetrahedron.",
    )
    s = load("tiny")["summary"]
    choice = load("tiny-choice")
    assert not s["issues"] and s["rows"] == s["distinct_masks"] == 1024
    assert (
        choice["outcome"]["winner"] == 690
        and choice["outcome"]["counts"]["pruned"] == 350
    )
    group(LEFT, 169, "The complete check")
    for j, (v, k) in enumerate(
        [
            ("55,296", "Equilibrium equations"),
            ("16,384", "Scalar containments"),
            ("0", "Missed bounds"),
        ]
    ):
        x = LEFT + 178 * j
        if j:
            rule(x - 13, 183, x - 13, 230)
        label(x, 208, v, 21.5, "Title", TEAL)
        label(x, 226, k, 9.65, "Bold", INK)
    paragraph(
        LEFT,
        256,
        WIDTH,
        "The count covers two methods, four outputs and both raw and displayed intervals. These bounds can be wide. For the adjoint version the median relative widths were 21% for work, 121% and 336% for the two readings, and 44% for stress.",
        size=10.25,
        lead=15,
        last=288,
    )
    section(324, "A constrained choice at equal volume")
    paragraph(
        LEFT,
        347,
        WIDTH,
        "Among the 359 designs with seven missing tetrahedra, minimize work. Require stress at most 0.9, absolute midspan y at most 0.03 and absolute tip z at most 0.145. The thresholds were selected after inspecting the walk.",
        size=10.25,
        lead=15.1,
        last=379,
    )
    table(
        396,
        [
            ("Step", 55),
            ("Work", 94),
            ("Tip z", 92),
            ("Midspan y", 96),
            ("Stress", 83),
            ("At 0.145", 100),
        ],
        [
            ("690", "0.213785", "-0.144780", "-0.024038", "0.856086", "Winner"),
            ("372", "0.215591", "-0.144392", "-0.021778", "0.861553", "Feasible"),
            ("366", "0.213206", "-0.147795", "-0.023414", "0.859363", "Fails tip"),
        ],
        rh=21.2,
        fs=9.1,
        highlight=(0,),
    )
    paragraph(
        LEFT,
        506,
        WIDTH,
        "Solve the design with the smallest work upper bound first. It is feasible. Rounding its work upward to 0.21379 discards 350 candidates by their lower bounds. With eight more solves the result was 2.93× faster than all 359 exact solves, including preparation and all 1,024 updates.",
        10.1,
        14.9,
        last=552,
    )
    group(LEFT, 580, "Who wins as the tip limit increases?  /  Schematic")
    # Each left endpoint belongs to its new winner.
    first, second, third = 139, 265, 409
    rule(48, 622, first, 622, SLATE, 1.5, [3, 3])
    rule(first, 622, second, 622, ORANGE, 3.2)
    rule(second, 622, third, 622, TEAL, 3.2)
    rule(third, 622, 552, 622, SKY, 3.2)
    arrow(533, 622, 560, 622, SKY, 2.0)
    label(88, 610, "Infeasible", 9.5, "Bold", SLATE, "center")
    for x, color, value, center, name in [
        (first, ORANGE, "0.144391701", 202, "Step 372"),
        (second, TEAL, "0.144779635", 337, "Step 690"),
        (third, SKY, "0.147794994", 480, "Step 366"),
    ]:
        dot(x, 622, 4.9, color, PAPER, 0.75)
        label(center, 610, name, 10.3, "Bold", color, "center")
        label(x, 643, value, 9.4, "Mono", SLATE, "center")
    paragraph(
        LEFT,
        674,
        WIDTH,
        "Markers label rounded readings. Each new winner takes over at its exact tip magnitude. The nine solves suffice for the last two ranges. A separate exhaustive Lean check gives the first winner and proves infeasibility below its threshold. All claims concern the same 359 designs.",
        10.25,
        15,
        last=723,
    )
    finish(
        "Measurements     results/tiny.md     /     Decisions     search/Verdict.lean and search/Full.lean"
    )


def layers_page():
    start(
        15,
        "The continuous solid",
        "When the mesh misses the answer",
        "On this layered solid, every nodal displacement was exact. Work, average motion and stress still differed from the continuous answers on all 1,024 edits.",
    )
    data = load("layers")["summary"]
    assert not data["continuous_misses"] and data["q1_mismatches"] == 0
    assert data["equations"] == 127980
    group(LEFT, 171, "Axial stress along the original eight layers")
    x0, x1 = 78, 550
    y0, y1 = 197, 302
    for j in range(9):
        x = x0 + (x1 - x0) * j / 8
        rule(x, y0, x, y1, FOG, 0.52)
        if j % 2 == 0:
            label(x, y1 + 16, f"{j / 16:g}", 8.8, "Sans", SLATE, "center")
    for j in range(3):
        y = y0 + (y1 - y0) * j / 2
        label(x0 - 8, y + 3, f"{2 - j / 4:g}", 8.8, "Sans", SLATE, "right")
        rule(x0, y, x1, y, FOG, 0.65)
    for j in range(8):
        x = x0 + (x1 - x0) * j / 8
        y = y0 + (y1 - y0) * (j + 0.5) / 8
        rule(x + 0.6, y, x + (x1 - x0) / 8 - 0.6, y, ORANGE, 2.6)
    rule(x0, y0, x1, y1, TEAL, 1.85)
    label(LEFT, 339, "Position from clamp", 9, "Sans", SLATE)
    for x, col, txt in [
        (203, TEAL, "Continuous stress  2 − x"),
        (394, ORANGE, "Q1 stress per layer"),
    ]:
        rule(x, 335, x + 20, 335, col, 2.35)
        label(x + 26, 339, txt, 9, "Math", INK)
    paragraph(
        LEFT,
        367,
        WIDTH,
        "A unit body force and a tip traction of 2 minus the length give a known solution. The clamped bar has zero Poisson ratio. Each trilinear brick recovers the mean stress of its layer. The difference from the sloping line contributes to the work even though its integral is zero.",
        size=10.45,
        lead=15.1,
        last=414,
    )
    group(LEFT, 438, "Full interval width relative to the continuous value")
    rows = []
    for title, k in [
        ("Work", "compliance"),
        ("Tip face mean", "tip"),
        ("Volume mean", "mean"),
        ("Smooth stress", "smooth"),
    ]:
        vals = data["relative_width"][k]
        rows.append(
            (
                title,
                *[f"{100 * vals[s]:.4g}%" for s in ("median", "p95", "maximum")],
                f"{data['q1_differs_from_continuum'][k]:,}",
            )
        )
    table(
        451,
        [
            ("Output", 126),
            ("Median", 84),
            ("95th pct.", 86),
            ("Maximum", 88),
            ("Q1 differs on", 136),
        ],
        rows,
        rh=21,
        fs=9.65,
        highlight=(1,),
    )
    paragraph(
        LEFT,
        582,
        WIDTH,
        "All 4,096 intervals enclosed the analytic answers. Separate full 3D solves confirmed the discrete values over 127,980 equations. The smooth stress uses the fourth powers of von Mises stress on half-layer averages. Changing the averaging regions can change the result for the same solid.",
        size=10.2,
        lead=14.6,
        last=623,
    )
    callout(
        636,
        94,
        "What transfers to other solids",
        "Lean verified bounds for work, bounded linear readings and smooth stress when the supplied stresses balance every continuum test. A mesh in nodal equilibrium alone gives no such guarantee. The layered solution and the numerical checks are separate from the abstract proof.",
    )
    finish(
        "Model and formulas     continuum.md     /     Proof     continuum/Transfer.lean     /     Data     results/layers.json"
    )


def next_steps():
    start(
        16,
        "Using the results",
        "Choosing a method",
        "The choice depends on where future edits can occur, the accuracy required and how many proposals can share the same preparation.",
    )
    choices = [
        (
            "A fixed region",
            "Prepare the exterior and retain all trace coordinates. Each query solves only for that trace and the current local unknowns.",
        ),
        (
            "Many possible sites",
            "Store selected inverse columns. The solve grows with the net edited coordinates. Exact stress can require storage quartic in the number of prepared sites.",
        ),
        (
            "Scattered holes",
            "Use a force balance certificate. Add the stress adjoint near a stress limit. Rebuild when the patch cannot balance the lost forces.",
        ),
        (
            "Only one field",
            "Use the one-field ranges when the old solution is exact and the work and force data are available. Accept that some ends may be infinite.",
        ),
    ]
    y = 168
    for i, (tag, detail) in enumerate(choices):
        y0 = y + i * 58
        if i:
            rule(LEFT, y0 - 14, RIGHT, y0 - 14)
        label(LEFT, y0 + 3, tag, 10.35, "Bold", TEAL, limit=151)
        paragraph(208, y0 + 3, 358, detail, 10.05, 14.1, last=y0 + 33)
    section(416, "What comes from earlier work")
    paragraph(
        LEFT,
        438,
        WIDTH,
        "Schur complements, low-rank updates and static condensation supply the algebra. Reduced bases use related offline computations. Dual-weighted residuals motivate the extra adjoint. Complementary energy and verified linear algebra supply rigorous error control.",
        size=10.35,
        lead=15.2,
        last=482,
    )
    paragraph(
        LEFT,
        500,
        WIDTH,
        "This project combines a global stress polynomial, reversible local balance, a certified stress derivative and explicit limits on what the old field can reveal. The report compares these constructions with the literature. No priority claim is made.",
        size=10.35,
        lead=15.2,
        last=543,
    )
    rect(LEFT, 558, WIDTH, 117, INK)
    label(61, 579, "Start in the project folder", 10.5, "Bold", PAPER)
    for j, cmd in enumerate(
        [
            "python -m pip install -r requirements.txt",
            "python -m scripts.demo",
            "python -m scripts.check_evidence",
            "lake build LocalEdit",
        ]
    ):
        label(61, 601 + j * 18, cmd, 9.9, "Mono", "#B4F3DE")
    paragraph(
        LEFT,
        700,
        WIDTH,
        "Use Python 3.12 and the pinned Lean toolchain. The demo runs small comparisons. The evidence command checks archived records. Replaying proofs requires the separate commands in REPRODUCE.md.",
        size=9.85,
        lead=14.2,
        last=731,
    )
    finish(
        "Method comparison and references     report.md, section 10     /     Practical guide     README.md"
    )


def main():
    from pypdf import PdfReader

    global c
    fonts()
    DIR.mkdir(parents=True, exist_ok=True)
    c = canvas.Canvas(str(OUT), pagesize=(W, H), invariant=1, pageCompression=1)
    c.setTitle("Certified bounds after a local edit")
    c.setSubject(
        "A finite-element reanalysis algorithm, its limits, Lean proofs and verified experiments"
    )
    c.setCreator("Research brief on discrete elasticity")
    c.setAuthor("OpenAI Codex")
    for page in (
        cover,
        local,
        limit,
        envelope,
        removal,
        chain,
        taylor,
        accuracy,
        performance,
        patch_page,
        finite,
        proofs,
        stability_page,
        walk_page,
        layers_page,
        next_steps,
    ):
        page()
    c.save()
    pdf = PdfReader(OUT)
    assert len(pdf.pages) == len(pdf.outline) == PAGES
    for i, page in enumerate(pdf.pages, 1):
        txt = page.extract_text()
        assert len(txt) > 540 and f"{i:02d}  /  {PAGES}" in txt, (i, len(txt))
    print(OUT, OUT.stat().st_size, len(pdf.pages), "pages")


if __name__ == "__main__":
    main()
