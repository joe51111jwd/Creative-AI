"""Generate a full 6^4 optimality certificate from the intact Green operator.

This generator neither solves a multi-hole beam nor reads any benchmark
output. First choose two trial fields from single-site responses. Then
construct one statically admissible witness from dyadic local forces.
The Lean checker does not import the exact winning or runner-up solutions.
"""

from __future__ import annotations

from itertools import product
from time import process_time

from editbounds.experiments import EXACT_MESH, save_json
from editbounds.model import QM, TETS, UNIT, Q, dofs, scatter_add, select
from editbounds.patch import compatible_factor

from .beam_rank import CELLS, PREC, ROOT, nodes, profile
from .fields import assemble, denominator, scaled


def rows(indices, mat):
    return QM(len(indices), 1, [mat[i, 0] if i >= 0 else 0 for i in indices])


def active(cell, k):
    return dofs([EXACT_MESH.cell(cell)[i] for i in TETS[k]])


def dyadic(x):
    return Q(int((x * PREC + Q(1, 2)).floor()), PREC)


def columns(green, ix):
    return QM(
        green.nrows(),
        len(ix),
        [green[i, j] if j >= 0 else 0 for i in range(green.nrows()) for j in ix],
    )


def setup():
    K, f, u, _ = assemble(EXACT_MESH, None, ())
    ix = sorted({i for j in CELLS for i in dofs(EXACT_MESH.cell(j)) if i >= 0})
    take = QM(K.nrows(), len(ix))
    for j, i in enumerate(ix):
        take[i, j] = 1
    inv = K.solve(take)
    if K * inv != take:
        raise ArithmeticError("inverse column verification failed")

    def cols(ids):
        return columns(inv, [ix.index(i) if i >= 0 else -1 for i in ids])

    V, work = {}, {}
    I = QM(12, 12)
    for i in range(12):
        I[i, i] = 1
    for c, k in product(CELLS, range(6)):
        ids = active(c, k)
        G = cols(ids)
        block = QM(12, 12, [G[i, j] if i >= 0 else 0 for i in ids for j in range(12)])
        a = (I - block * UNIT[k].K).solve(rows(ids, u))
        v = u + G * (UNIT[k].K * a)
        if rows(ids, v) != a:
            raise ArithmeticError("bad local solve")
        V[c, k] = v
        work[c, k] = (f.transpose() * v)[0, 0]
    return u, f, cols, V, work, len(ix)


def sc(profile, choice):
    _, off, cost = profile
    return off - sum(row[k] for row, k in zip(cost, choice, strict=True))


def form_trials(u, V, work):
    ranks = []
    for c in CELLS:
        first = {}
        for k in range(6):
            first.setdefault(work[c, k], k)
        ranks.append([first[w] for w in sorted(first)])
    gaps = [work[c, r[1]] - work[c, r[0]] for c, r in zip(CELLS, ranks, strict=True)]
    t = min(range(len(gaps)), key=lambda j: gaps[j])
    preferred = tuple(row[0] for row in ranks)
    other = tuple(row[1] if j == t else row[0] for j, row in enumerate(ranks))
    x = u
    for c, k, l in zip(CELLS, preferred, other, strict=True):
        x = x + (V[c, k] + V[c, l]) / 2 - u
    p0 = profile(x.entries())
    rival = tuple(min(range(6), key=lambda k: -r[k]) for r in p0[2])
    step = QM(u.nrows(), 1)
    for c, k, l in zip(CELLS, preferred, rival, strict=True):
        step += V[c, l] - V[c, k]
    alt = []
    for j in range(5):
        p = profile((x + j * step / 4).entries())
        misses = sum(
            10000 * max(sc(p0, d), sc(p, d)) <= 6769 * 60 * PREC**2
            for d in product(range(6), repeat=4)
        )
        alt.append((misses, j, p))
    _, j, p1 = min(alt)
    return (p0, p1), dict(
        singleton_order=ranks,
        singleton_gaps=list(map(float, gaps)),
        nearest_cell=CELLS[t],
        primary=preferred,
        secondary=other,
        chaser=rival,
        quarter_steps=j,
        uncovered_at_threshold=[v[0] for v in alt],
    )


def equilibrate(u, f, cols, V, choice):
    # For an arbitrary local trial a_i, z=u+sum G_i D_i a_i has residual
    # sum D_i(z_i-a_i). Each contribution is in the range of its own
    # retained stiffness P_i, with essential supports already eliminated.
    z = u
    local = []
    for c, k in zip(CELLS, choice, strict=True):
        ids = active(c, k)
        a = QM(12, 1, list(map(dyadic, rows(ids, V[c, k]).entries())))
        z = z + cols(ids) * (UNIT[k].K * a)
        local.append(a)
    patches = []
    error = Q(0)
    for c, k, a in zip(CELLS, choice, local, strict=True):
        ids = dofs(EXACT_MESH.cell(c))
        free = [j for j, i in enumerate(ids) if i >= 0]
        idx = [ids[i] for i in free]
        P = QM(24, 24)
        for m, tet in enumerate(TETS):
            if m != k:
                scatter_add(P, UNIT[m].K, dofs(tet))
        delta = rows(active(c, k), z) - a
        b = QM(24, 1)
        for i, v in zip(dofs(TETS[k]), (UNIT[k].K * delta).entries(), strict=True):
            b[i, 0] = v
        r = select(b, free, [0])
        pc = select(P, free, free)
        y, _ = compatible_factor(pc, r)
        patch = QM(u.nrows(), 1)
        for i, j in enumerate(idx):
            patch[j, 0] = z[j, 0] + y[i, 0]
        error += (y.transpose() * r)[0, 0]
        patches.append(patch)
    low = 2 * (z.transpose() * f)[0, 0]
    # Evaluate the primal energy without forming an edited global matrix.
    for c in range(EXACT_MESH.nc):
        for k in range(6):
            if c in CELLS and k == choice[CELLS.index(c)]:
                continue
            r = rows(active(c, k), z)
            low -= (r.transpose() * UNIT[k].K * r)[0, 0]
    return [z, *patches], low, low + error


def emit():
    begin = process_time()
    u, f, cols, V, work, count = setup()
    t1 = process_time()
    profiles, info = form_trials(u, V, work)
    d = info["primary"]
    fields, lo, hi = equilibrate(u, f, cols, V, d)
    t2 = process_time()
    if hi >= Q(67673, 100000):
        raise ArithmeticError(f"incumbent too wide {float(hi)}")
    defs = [
        """module

public import LocalEdit.Beam
public import LocalEdit.ReadData

/-!
Regenerate with python -m scripts.beam_short. The data are proposed by
one intact beam setup and local computations. The two dyadic fields
supply a lower envelope. The five blocks of the equilibrated field
supply one complementary-energy upper bound.
-/
@[expose] public section
namespace LocalEdit.Beam.Cert
open LocalEdit.Trial

"""
    ]
    choices = set(product(range(6), repeat=4))
    trials = []
    scale = 60 * PREC**2
    for i, (z, offset, values) in enumerate(profiles):
        lines = ",\n  ".join("![" + ", ".join(map(str, row)) + "]" for row in values)
        defs.extend(
            [
                f"noncomputable def x{i} : Nat → Int := {nodes(z)}",
                f"def data{i} : Table := ⟨{offset},\n  {lines}⟩",
            ]
        )
        hits = {
            p: sc(profiles[i], p)
            for p in choices
            if sc(profiles[i], p) * 10000 > 6769 * scale
        }
        choices.difference_update(hits)
        trials.append(
            dict(
                extra_covered=len(hits),
                remaining=len(choices),
                min_floor_in_new_cases=min(hits.values()) / scale,
            )
        )
    den = denominator([v for field in fields for v in field.entries()])
    defs.append(f"def dualDen : ℤ := {den}")
    for name, m in zip(
        ("commonNum", "aNum", "bNum", "cNum", "dNum"), fields, strict=True
    ):
        defs.append(
            f"noncomputable def {name} : Nat → Int := "
            + nodes(scaled(v, den) for v in m.entries())
        )
    defs.append("end LocalEdit.Beam.Cert\n")
    floors = [(p, Q(max(sc(h, p) for h in profiles), scale)) for p in sorted(choices)]
    winners = [p for p, v in floors if v <= hi]
    if len(winners) != 2 or d not in winners:
        raise ArithmeticError("unexpected survivors")
    info.update(
        trials=trials,
        count=6**4,
        precision=PREC,
        columns=count,
        intact_cpu_s=t1 - begin,
        trial_and_recovery_cpu_s=t2 - t1,
        upper_checked=str(hi),
        lower_checked=str(lo),
        upper=float(hi),
        lower=float(lo),
        width=float(hi - lo),
        common_denominator_digits=len(str(den)),
        remaining_at_6769=[(p, float(v)) for p, v in floors],
        survivors=winners,
    )
    return "\n\n".join(defs), info


if __name__ == "__main__":
    src, out = emit()
    (ROOT / "LocalEdit/ShortData.lean").write_text(src)
    save_json(ROOT / "results/short.json", out)
    print({k: v for k, v in out.items() if "checked" not in k})
