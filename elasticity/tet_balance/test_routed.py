"""Compare the compressed residual split with direct full exact assembly."""

from __future__ import annotations

import pytest
from flint import fmpq as Q
from flint import fmpq_mat as QM

from editbounds.binary import Uncertified, rational
from editbounds.model import COORDS, EPS, TETS, p1, select, vm2
from editbounds.reference import exact_misses

from . import Exterior, Region, RoutedExterior, Tet, Tree
from .test_balance import _system
from .test_response import _solve


def _model():
    xyz = dict(enumerate(COORDS))
    face = (4, 6, 7)
    fixed = {(n, j) for n in range(4) for j in range(3)}
    base = [Tet(t, Q(i + 5, 7), Q(1, 3)) for i, t in enumerate(TETS)]
    exterior = Tree(Region(xyz, base, fixed, {(5, 1): Q(1, 7)}))
    obs = [{(5, 0): 1}, {(7, 1): Q(-1, 2)}]
    xyz[8] = (2, Q(2, 3), Q(1, 3))
    apex = Tet((*face, 8), Q(2, 3), Q(-1, 5))
    old = Tree(Region(xyz, [*base, apex], fixed, {(5, 1): Q(1, 7), (8, 0): -1}))
    fields, _ = _solve(old, obs)
    # Read rounded trial fields exactly. The true residual is nonzero even on
    # exterior free nodes that are absent from every replacement patch.
    trials = [{d: float(x) for d, x in row.items() if d[0] != 8} for row in fields]
    return exterior, face, obs, trials


def _new(exterior, face, obs, jump):
    xyz = dict(exterior.coordinates)
    xyz["new"] = (2 + Q(jump) / 9, Q(2, 3) + Q(jump) / 11, Q(1, 3))
    f = {("new", 0): -1, ("new", 1): Q(jump) / 4, ("new", 2): -Q(jump) / 8}
    cap = Tet((*face, "new"), Q(2, 3) + Q(jump) / 5, Q(-1, 5))
    patch = Tree(Region(xyz, [cap], loads=f))
    cells = [c.tet for c in exterior.cells]
    full = Tree(Region(xyz, [*cells, cap], exterior.fixed, {**exterior.loads, **f}))
    local_obs = [{("new", 1): Q(jump) / 5}, {}]
    _, truth = _solve(full, [{**a, **b} for a, b in zip(obs, local_obs, strict=True)])
    return patch, local_obs, truth


def _extended(patch, observations, fields):
    ids, K = _system(patch)
    tip = [ids.index(("new", j)) for j in range(3)]
    W = QM([[rational(row.get(d, 0)) for row in fields] for d in ids])
    B = QM([[f.get(ids[i], 0) for f in [patch.loads, *observations]] for i in tip])
    A = select(K, tip, range(len(ids)))
    X = select(K, tip, tip).solve(B - A * W)
    return [{ids[i]: X[j, k] for j, i in enumerate(tip)} for k in range(len(fields))]


def _explicit(exterior, obs, trials, patch, local_obs, box, optimize):
    """Reconstruct the implied exterior load from free-row equilibrium.

    No triangle transfers or packed polynomial enter this calculation.
    """
    fields = [{d: rational(v) for d, v in row.items()} for row in trials]
    ext_r = [dict(f) for f in [exterior.loads, *obs]]
    local_r = [dict(f) for f in [patch.loads, *local_obs]]
    midpoint4 = EPS**4
    stored_stress = []
    for tree, rows in ((exterior, ext_r), (patch, local_r)):
        for i, cell in enumerate(tree.cells):
            e = p1(cell.points, cell.tet.mu, cell.tet.lam)
            ids = [(n, a) for n in cell.tet.nodes for a in range(3)]
            X = QM([[u.get(d, 0) for u in fields] for d in ids])
            Y = e.K * X
            for j, row in enumerate(rows):
                for a, d in enumerate(ids):
                    row[d] = row.get(d, 0) - Y[a, j]
            s = (e.stress * QM(12, 1, [X[a, 0] for a in range(12)])).entries()
            if tree is exterior:
                stored_stress.append(s)
            else:
                lift = box.lifts[0].parts[i]
                midpoint4 += (
                    vm2([x + y / 2 for x, y in zip(s, lift.stress, strict=True)]) ** 2
                )
                for j, row in enumerate(local_r):
                    forces = box.lifts[j].parts[i].forces
                    for a, d in enumerate(ids):
                        row[d] -= forces[a // 3][a % 3]
    outside = []
    for e, p in zip(ext_r, local_r, strict=True):
        for d, v in p.items():
            if d[0] in exterior.coordinates:
                e[d] = e.get(d, 0) + v
            else:
                assert not v
        witness = exterior.lift(e, minimize=optimize)
        assert witness.verify(e)
        outside.append(witness)
    for s, a in zip(stored_stress, outside[0].parts, strict=True):
        midpoint4 += vm2([x + y / 2 for x, y in zip(s, a.stress, strict=True)]) ** 2
    assert midpoint4 == box.midpoint4
    for i, a in enumerate(outside):
        for j, b in enumerate(outside):
            assert box.gram[i, j] == a.pair(b) + box.lifts[i].pair(box.lifts[j])


@pytest.mark.parametrize("optimize", [False, True, "all"])
def test_arbitrary_loaded_patch_and_nonzero_remote_residual(optimize):
    exterior, face, obs, fields = _model()
    cache = RoutedExterior.prepare(exterior, face, fields, obs, minimize=optimize)
    plain = Exterior.prepare(exterior, fields, obs)
    assert cache._energy.nrows() == 9 and cache._stress.nrows() == 28
    for jump in (0, Q(1, 100), 1, 4):
        patch, local_obs, truth = _new(exterior, face, obs, jump)
        with pytest.raises(Uncertified, match="unmatched exterior"):
            plain.evaluate(patch, local_obs)
        box = cache.evaluate(patch, local_obs, minimize=True)
        assert not exact_misses(box, truth)
        assert any(box.transfers[0])
        _explicit(exterior, obs, fields, patch, local_obs, box, optimize)
        extended = cache.evaluate(patch, local_obs, dirichlet=True)
        assert not exact_misses(extended, truth)
        interior = _extended(patch, local_obs, fields)
        assert extended == cache.evaluate(patch, local_obs, interior)
        assert box.linear[0] <= extended.linear[0]
        assert extended.gram[0, 0] <= box.gram[0, 0]
        if jump == 0:
            assert extended.gram[0, 0] < truth[0] * Q(1, 10**30)
        elif jump == Q(1, 100):
            assert extended.gram[0, 0] < truth[0] * Q(1, 10000)
        combined = [{**a, **b} for a, b in zip(fields, interior, strict=True)]
        _explicit(exterior, obs, combined, patch, local_obs, extended, optimize)


def test_trace_guards_and_mixed_fixed_rows():
    exterior, face, obs, fields = _model()
    patch, local_obs, _ = _new(exterior, face, obs, 1)
    cache = RoutedExterior.prepare(exterior, (*face, 5), fields, obs)
    with pytest.raises(ValueError, match="trace changed"):
        cache.evaluate(patch, local_obs)
    for trace in ((), (1, 2), (4, 6, 7, 7), (4, 6, 77)):
        with pytest.raises(ValueError):
            RoutedExterior.prepare(exterior, trace, fields, obs)
    with pytest.raises(ValueError):
        RoutedExterior.prepare(exterior, face, fields, obs, triangle=(4, 6, 5))
    with pytest.raises(Uncertified):
        RoutedExterior.prepare(patch, face)
    # A trace triangle with two supported vertices and one free vertex.
    xyz = dict(exterior.coordinates)
    xyz[9] = (0, 0, -1)
    bridge = (0, 2, 6)
    new = Tree(
        Region(
            xyz,
            [Tet((*bridge, 9))],
            {(n, j) for n in (0, 2) for j in range(3)},
            {(9, 0): 1},
        )
    )
    plan = RoutedExterior.prepare(exterior, bridge, fields, obs)
    box = plan.evaluate(new)
    full = Tree(
        Region(
            xyz,
            [*(c.tet for c in exterior.cells), new.cells[0].tet],
            exterior.fixed,
            {**exterior.loads, **new.loads},
        )
    )
    _, truth = _solve(full, obs)
    assert not exact_misses(box, truth)
