"""Recreate the 54 exact inverse columns used only as proof witnesses.

The Lean file is included, so a kernel check needs no numerical packages.
This program builds a separate stiffness from signed tetrahedron gradients
and also checks the retained numbers against the measured Python run.
"""

from __future__ import annotations

import argparse
import json
import math

from .compare import ROOT
from .tiny import INITIAL, Q, Z, elements, full, require

DEST = ROOT / "geometry" / "Prepared.lean"
SCALE = 2**160


def columns():
    # Each integer entry is 6K. The right side has one 6 per column.
    a = [[0] * 54 for _ in range(54)]
    for cell in elements(INITIAL):
        for i, g in cell:
            if i < 0:
                continue
            for j, h in cell:
                if j < 0:
                    continue
                for c in range(3):
                    for b in range(3):
                        z = g[c] * h[b] + g[b] * h[c]
                        if c == b:
                            z += sum(g[t] * h[t] for t in range(3))
                        a[i + c][j + b] += z
    k = Z(a)
    load = Z([[6 * int(i == j) for j in range(54)] for i in range(54)])
    inv = k.solve(load)
    require(k * inv == load, "inverse residual")
    for j in range(54):
        r = [inv[i, j] for i in range(54)]
        d = math.lcm(*(int(x.q) for x in r))
        x = [int(z.p) * (d // int(z.q)) for z in r]
        top = math.isqrt((x[j] * SCALE**2 - 1) // d) + 1
        require(
            d > 0 and top > 0 and (top - 1) ** 2 * d < x[j] * SCALE**2 <= top**2 * d, j
        )
        yield x, d, top


def nodal(x):
    return 'fun i => (nodal% "' + " ".join(map(str, x)) + '") i.val'


def prepare():
    values = list(columns())
    x, d, _ = full(INITIAL)
    lines = [
        "module",
        "public import Weights",
        "import LocalEdit.ReadData",
        "",
        "/-!",
        "Exact witnesses for the fixed 2 × 2 × 2 grid. Regenerate with scripts.weight_data.",
        "The kernel checks all 55 fields against this grid, independently of the proposal code.",
        "-/",
        "@[expose] public section",
        "noncomputable section",
        "namespace BeamCert.Walk.Prepared",
        "open LocalEdit Matrix Response",
        "set_option maxRecDepth 65536",
        "set_option maxHeartbeats 64000000",
        "",
        "def scale : ℤ := 2^160",
        "def table : g.Dof → g.Col := ![",
        ",\n".join(f"  ⟨{nodal(z)}, {den}, {top}⟩" for z, den, top in values) + "]",
        "",
        f"def base : g.ZField := {nodal(x)}",
        f"def denominator : ℤ := {d}",
        "def w := g.values base denominator",
        "def t := g.rounded scale table",
        "",
        "theorem checked : ∀ i, g.checkCol scale i (table i) = true := by decide +kernel",
        "theorem checked_load : g.balanced g.whole load 20 base denominator = true := by decide +kernel",
        "",
        "theorem diagonal : Diagonal (g.K g.whole) t :=",
        "  g.certify (scale := scale) (by decide +kernel) table checked",
        "",
        "theorem upward (i : g.Dof) :",
        "    0 < ((table i).top : ℝ) ∧",
        "    ((((table i).top : ℝ)-1)/scale)^2 < unit g g.whole i i ∧",
        "    unit g g.whole i i ≤ (t i)^2 :=",
        "  g.col_bounds (scale := scale) (by decide +kernel) i _ (checked i)",
        "",
        "theorem intact : g.K g.whole *ᵥ w = g.values load 20 :=",
        "  g.exact_solution _ _ _ _ _ checked_load",
        "",
        "/-- The 54 fixed weights work simultaneously for any mask, force",
        "increment and subsequent signed reading. The anchor is also certified. -/",
        "theorem every_mask (m : g.Mask) (d : g.Field) :",
        "    let f := g.values load 20",
        "    (f+d) - g.K m *ᵥ w = d + (g.K g.whole - g.K m) *ᵥ w ∧",
        "    g.Simultaneous m (f+d) t w := by",
        "  refine ⟨?_,g.from_diagonal diagonal _ _ _⟩",
        "  rw [sub_mulVec,intact,add_comm _ d,add_sub_assoc]",
        "",
        "theorem original_load (m : g.Mask) : g.Simultaneous m (g.values load 20) t w :=",
        "  g.from_diagonal diagonal _ _ _",
        "",
        "end BeamCert.Walk.Prepared",
    ]
    return (
        "\n".join(lines) + "\n",
        list(map(str, (Q(h, SCALE) for _, _, h in values))),
        [str(Q(y, d)) for y in x],
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--write", action="store_true", help="replace proof source")
    args = p.parse_args()
    src, t, w = prepare()
    if args.write:
        DEST.write_text(src)
    else:
        require(DEST.read_text() == src, "Lean source")
        s = json.loads((ROOT / "results/diagonal.json").read_text())["summary"]
        require(
            s["diagonal_weights"] == t and s["intact_displacement"] == w,
            "retained data",
        )
    print("Checked 54 column proposals and the intact load.")


if __name__ == "__main__":
    main()
