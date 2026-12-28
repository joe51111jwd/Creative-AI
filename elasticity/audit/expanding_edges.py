"""Independent checks of the expanding single-cut certificate.

Run from the repository root as .venv/bin/python -m audit.expanding_edges.
Both historical snapshots are executed only on matching SHA-256.
"""

from __future__ import annotations

import json
import sys
from collections import Counter
from hashlib import sha256
from itertools import product
from pathlib import Path
from random import Random
from types import ModuleType
from unittest.mock import patch

import numpy as np
from flint import fmpq as Q
from flint import fmpq_mat as M

from editbounds import expanding as exp
from editbounds import patch_search
from editbounds.binary import Uncertified

from .general_check import contains, fraction, rejected
from .oracle import Oracle, kuhn, require, tetrahedron

SEED = 33425
SOURCES = (
    "expanding.py",
    "patch_search.py",
    "gradient.py",
    "taylor.py",
    "quick.py",
    "model.py",
    "patch.py",
    "singular.py",
)
OLD = {
    "expanding-unguarded.py.txt": "84221d56b994d74595e43cf9663c66d43d150cc919389e5d7fa7205ada4416bc",
    "patch-search-unguarded.py.txt": "914083c1691d620a3e06f720116c90826dc7a3ebe61e21fa935b68f3484c88ba",
}


def archive():
    mods = []
    for name, digest in OLD.items():
        file = Path("results/snapshot", name)
        raw = file.read_bytes()
        require(sha256(raw).hexdigest() == digest, f"stale snapshot hash for {file}")
        mod = ModuleType("editbounds." + name.split("-unguarded")[0].replace("-", "_"))
        mod.__package__ = "editbounds"
        mods.append(mod)
        with patch.dict(sys.modules, {m.__name__: m for m in mods}):
            # The source bytes must match the pinned local SHA-256 digest above.
            exec(compile(raw, str(file), "exec"), vars(mod))  # noqa: S102
    require(mods[1].Expanding is mods[0].Expanding, "archive did not match")
    return mods


def stale():
    old, search = archive()
    mesh = exp.Mesh(3, 2, 2)
    oracle = Oracle(3, 2, 2)
    obj = old.Expanding.prepare(mesh)
    guarded = exp.Expanding.prepare(mesh)
    rows = []
    for cell, k, cut in ((7, 0, 40), (5, 1, 29)):
        system = oracle.build(holes=(cut,))
        truth = system.outputs(*system.solve())
        obj.screen.set_cell(cell, k)
        historical = obj.bounds(cut, 2)
        lo, hi = fraction(historical.lo[0]), fraction(historical.hi[0])
        require(truth[0] < lo <= hi, "expected a stale work floor above the truth")
        rows.append(
            {
                "cell": cell,
                "missing": k,
                "cut": cut,
                "exact": str(truth[0]),
                "old_work": [str(lo), str(hi)],
            }
        )
        obj.screen.set_cell(cell, None)
        contains(obj.bounds(cut, 2), truth)
        state = guarded.screen.set_cell(cell, k)
        for func, args in [
            (guarded.bounds, (cut, 2)),
            (guarded.coarse, (cut,)),
            (guarded.coarse, (6 * cell + k,)),
            (patch_search.screen, (guarded,)),
        ]:
            rejected(Uncertified, func, *args)
            require(
                guarded.screen.holes() == (6 * cell + k,)
                and guarded.screen.bounds() == state,
                "guard changed the pre-existing edits",
            )
        guarded.screen.set_cell(cell, None)
        contains(guarded.bounds(cut, 2), truth)
    # Starting from a cut on the first cube previously discarded that edit silently.
    obj.screen.set_cell(0, 1)
    initial = search.screen(obj)
    require(not obj.screen.active, "unexpected historical edit preservation")
    require(initial == patch_search.screen(guarded), "single-cut screen changed")
    guarded.screen.set_cell(0, 1)
    rejected(Uncertified, patch_search.screen, guarded)
    require(guarded.screen.holes() == (1,), "screen did not preserve the pending edit")
    return {
        "counterexamples": rows,
        "guarded_refusals": 9,
        "intact_boxes_matched": len(initial),
    }


def make_tets(side):
    """Use signed normals in independently assembled, fully free cube coordinates."""
    ids = {pos: i for i, pos in enumerate(product(range(side + 1), repeat=3))}
    out = []
    for p in product(range(side), repeat=3):
        for t in kuhn():
            vertices = [tuple(a + b for a, b in zip(p, v, strict=True)) for v in t]
            out.append(tetrahedron(vertices, [ids[v] for v in vertices]))
    return out


def stiffness(els, x):
    y = [0] * len(x)
    for e in els:
        require(e.kden == 6, "unexpected unit stiffness denominator")
        for i, j, w in e.stiffness:
            y[i] += 10 * w * x[j]
    return y


def derivatives(els, x):
    """Half the fourth-moment gradient, the moment and the largest VM squared."""
    g = [0] * len(x)
    m = peak = 0
    for e in els:
        require(abs(e.sden) == 1, "unexpected unit stress denominator")
        a, b, c, d, r, f = [sum(w * x[j] for j, w in row) * e.sden for row in e.maps]
        q = (a * a + b * b + c * c - a * b - b * c - c * a) + 3 * (
            d * d + r * r + f * f
        )
        peak = max(q, peak)
        m += q * q
        for z, row in zip(
            [2 * a - b - c, 2 * b - c - a, 2 * c - a - b, 6 * d, 6 * r, 6 * f],
            e.maps,
            strict=True,
        ):
            for j, w in row:
                g[j] += w * q * z * e.sden
    require(
        sum(t * v for t, v in zip(g, x, strict=True)) == 2 * m, "Euler identity failed"
    )
    return g, m, peak


def arithmetic(side):
    rng = Random(SEED + side)
    els = make_tets(side)
    block = exp._block(side)
    n = 3 * (side + 1) ** 3
    checks = 0
    for k, bits in enumerate([0, 1, 42, 43, 112, 700]):
        hole = k + rng.randrange(side**3) * 6
        x = [rng.randint(-(1 << bits), 1 << bits) for j in range(n)]
        if bits == 42:
            x[:4] = [2**42, -(2**42), -(2**42), 2**42]
        a = np.array(x, dtype=object)
        sys = exp._system(side, hole, (True, False, False), (True, True, False))
        active = els[:hole] + els[hole + 1 :]
        require(
            sys.apply(a).tolist() == stiffness(active, x), "retained stiffness miss"
        )
        require(sys.rhs(a).tolist() == stiffness([els[hole]], x), "lost stiffness miss")
        g, m, q = derivatives(active, x)
        for err in [0, 1, 2**bits + 31]:
            got = exp._moment(block, a, err, hole)
            require(
                (g, m) == ([2 * w for w in got.gradient], got.value),
                "stress gradient or moment",
            )
            require(q <= got.high and (err or q == got.high), "sample maximum")
            z = [w + rng.randint(-err, err) for w in x]
            gn, mn, qn = derivatives(active, z)
            require(qn <= got.high, "perturbed maximum")
            require(
                2 * got.grad_error
                >= sum(abs(a - b) for a, b in zip(g, gn, strict=True)),
                "gradient change",
            )
            require(got.value_error >= abs(mn - m), "moment change")
            checks += 1
    return checks


def exact_anchors(obj, oracle):
    system = oracle.build()
    x, h = system.solve()
    b = 3 * (oracle.shape[1] + 1) * (oracle.shape[2] + 1)
    require(
        all(
            abs(obj.v[j + b] * h - x[j] * exp._B) <= obj.ev * h for j in range(oracle.n)
        ),
        "intact primal miss",
    )
    g, m, q = derivatives(system.tets, x)
    K = M([[r.get(j, 0) for j in range(oracle.n)] for r in system.K])
    rhs = M(oracle.n, 1, [30 * t for t in g])
    y = K.solve(rhs, algorithm="dixon")
    require(K * y == rhs, "nonzero adjoint residual")
    require(
        all(
            abs(obj.y[j + b] * h**3 - y[j, 0] * exp._B) <= obj.ey * h**3
            for j in range(oracle.n)
        ),
        "intact adjoint miss",
    )
    require(obj.q0 * h**2 >= q, "intact stress maximum")
    require(obj.base[0] <= Q(m, h**4) + Q(1, 1000**4) <= obj.base[1], "intact moment")


def run(nx, ny, nz):
    rng = Random(SEED)

    def extreme(self, rhs, extra, precise):
        z = np.zeros(len(rhs), dtype=object)
        for j in self.slots:
            z[j] = 2 * rng.randint(-(1 << 220), 1 << 220)
        return z

    def zero(self, rhs, extra, precise):
        return np.zeros(len(rhs), dtype=object)

    o = Oracle(nx, ny, nz)
    c = exp.Expanding.prepare(exp.Mesh(nx, ny, nz))
    exact_anchors(c, o)
    stats = Counter()
    digest = sha256()
    for side in sorted({2, min(nx, ny, nz)}):
        for a in sorted({0, nx - 1, nx // 2}):
            for i in range(6):
                cut = (
                    6
                    * (a * ny * nz + (0 if i < 3 else ny - 1) * nz + (i % 2) * (nz - 1))
                    + i
                )
                ix = np.uint8(cut) if cut <= 255 else np.int16(cut)
                system = o.build(holes=[cut])
                truth = system.outputs(*system.solve())
                digest.update(str((cut, side, *truth)).encode())
                proposals = [exp._Principal.proposal]
                if i in (1, 5):
                    proposals.extend([zero, extreme])
                for fn in proposals:
                    with patch.object(exp._Principal, "proposal", fn):
                        ans = c.refine(ix, np.int8(side))
                    require(
                        fraction(ans.work[0]) <= truth[0] <= fraction(ans.work[1]),
                        "raw work miss",
                    )
                    require(
                        0
                        <= fraction(ans.stress[0]) ** 4
                        <= truth[3]
                        <= fraction(ans.stress[1]) ** 4
                        and ans.stress[0] >= 0,
                        "raw stress miss",
                    )
                    contains(ans.intersect(c.coarse(ix)), truth)
                    require(not c.screen.active, "unrestored screen")
                    stats[fn.__name__] += 1
    return {
        "shape": o.shape,
        "exact_primal_and_adjoint_entries": 2 * o.n,
        "references_sha256": digest.hexdigest(),
        "proposals": stats,
    }


def main():
    print(
        json.dumps(
            {
                "seed": SEED,
                "sources": {
                    name: sha256(Path("editbounds", name).read_bytes()).hexdigest()
                    for name in SOURCES
                },
                "snapshots": OLD,
                "state": stale(),
                "integer_checks_by_side": {s: arithmetic(s) for s in (2, 3, 5)},
                "single_cuts": [
                    run(*shape)
                    for shape in ((2, 2, 2), (4, 3, 2), (4, 3, 3), (5, 4, 4))
                ],
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
