"""Generate the kernel-checked certificate for all 6^4 deletion choices.

This optional strengthening solves a few complete states to certify the gap. Lean
defines its own model and verifies these witnesses, independently of the
program that found them. No benchmark archive is an input to the proof.
"""

from __future__ import annotations

from pathlib import Path

from editbounds.experiments import EXACT_MESH, save_json
from editbounds.model import QM, TETS, UNIT, Q, dofs

from .fields import assemble, denominator, scaled

CELLS = (0, 5, 12, 29)
BEST = (3, 0, 4, 2)
TIED = (5, 0, 4, 2)
NEXT = (4, 0, 4, 2)
INCOMPATIBLE = ((3, 0, 4, 1), (3, 1, 4, 2))
PREC = 1 << 20
ROOT = Path(__file__).resolve().parents[1]


def solve(choice):
    holes = tuple(6 * j + k for j, k in zip(CELLS, choice, strict=True))
    _, f, u, _ = assemble(EXACT_MESH, None, holes)
    return u.entries(), (f.transpose() * u)[0, 0]


def profile(u):
    m = EXACT_MESH
    z = [int((v * PREC + Q(1, 2)).floor()) for v in u]
    energy = []
    for j in range(m.nc):
        nodes = m.cell(j)
        group = []
        for k, t in enumerate(TETS):
            ids = dofs([nodes[v] for v in t])
            x = QM(12, 1, [z[i] if i >= 0 else 0 for i in ids])
            val = (x.transpose() * UNIT[k].K * x)[0, 0] * 60
            if val.q != 1:
                raise ArithmeticError("bad work scale")
            group.append(int(val.p))
        energy.append(group)
    fixed = sum(sum(e) for j, e in enumerate(energy) if j not in CELLS)
    offset = 2 * PREC * sum(int(f * 60) * z[j] for j, f in m.loads().items()) - fixed
    costs = [[sum(energy[j]) - v for v in energy[j]] for j in CELLS]
    return z, offset, costs


def nodes(data):
    return 'nodal% "' + " ".join(map(str, data)) + '"'


def exact_field(u, name):
    d = denominator(u)
    return f"noncomputable def {name} : FieldData := ⟨{nodes(scaled(v, d) for v in u)}, {d}⟩"


def emit():
    winners, cb = solve(BEST)
    same, ct = solve(TIED)
    runner, cr = solve(NEXT)
    if same != winners or cb != ct or cr - cb <= Q(7, 100000):
        raise ArithmeticError("incorrect proposal")
    base = """module

public import LocalEdit.Beam
public import LocalEdit.ReadData

/-!
Proposed exact solutions for the independently checked sharp gap and lower bound on the number of trials.
Regenerate using python -m scripts.beam_rank. The checker works directly
on the unit-edge geometry in LocalEdit.Beam, without an assembled K.
-/
@[expose] public section
namespace LocalEdit.Beam.Cert
open LocalEdit.Trial

"""
    # The optimum of the mean trial score for these two losers is below
    # even the winning compliance. One fixed trial cannot certify both.
    mixed = QM(EXACT_MESH.n, EXACT_MESH.n)
    for choice in INCOMPATIBLE:
        holes = tuple(6 * j + k for j, k in zip(CELLS, choice, strict=True))
        K, f, _, _ = assemble(EXACT_MESH, None, holes)
        mixed += K
    mid = mixed.solve(2 * f)
    cm = (f.transpose() * mid)[0, 0]
    assert cm < Q(676, 1000)
    defs = [
        base,
        exact_field(winners, "best"),
        exact_field(runner, "third"),
        exact_field(mid.entries(), "paired"),
    ]
    defs.append("end LocalEdit.Beam.Cert\n")
    report = dict(
        best=BEST,
        tied=TIED,
        next=NEXT,
        best_value=str(cb),
        next_value=str(cr),
        gap=str(cr - cb),
        base_C=float(cb),
        next_C=float(cr),
        gap_float=float(cr - cb),
        incompatible=INCOMPATIBLE,
        mean_upper=str(cm),
        mean_upper_float=float(cm),
        precision=PREC,
        threshold=0.6769,
        count=6**4,
    )
    return "\n\n".join(defs), report


if __name__ == "__main__":
    source, result = emit()
    (ROOT / "LocalEdit/RankData.lean").write_text(source)
    save_json(ROOT / "results/rank.json", result)
    print(
        {
            k: v
            for k, v in result.items()
            if k not in ["best_value", "next_value", "gap", "mean_upper"]
        }
    )
