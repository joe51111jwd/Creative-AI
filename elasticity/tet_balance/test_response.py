"""Full-model references, remeshing, signed observations and stress enclosures."""

from __future__ import annotations

from fractions import Fraction
from itertools import combinations
from random import Random

import pytest
from flint import fmpq as Q
from flint import fmpq_mat as QM

from editbounds.binary import Uncertified
from editbounds.model import COORDS, EPS, TETS
from editbounds.reference import exact_misses, tensor_element, tensor_moment

from . import Exterior, Region, Tet, Tree, enclose
from .beam import Beam
from .response import _root
from .test_balance import _irregular, _system


def _solve(tree, observations):
    keys, K = _system(tree)
    rows = [tree.loads, *observations]
    F = QM([[f.get(d, 0) for f in rows] for d in keys])
    U = K.solve(F)
    assert K * U == F
    fields = [dict(zip(keys, col, strict=True)) for col in U.transpose().tolist()]
    moments = EPS**4
    for cell in tree.cells:
        _, G = tensor_element(cell.points, cell.tet.mu)
        u = [fields[0].get((n, j), 0) for n in cell.tet.nodes for j in range(3)]
        moments += tensor_moment(G, cell.tet.mu, u)
    outputs = tuple((F.transpose() * U)[i, 0] for i in range(len(rows)))
    return fields, (*outputs, moments)


def test_all_48_single_holes_against_full_exact():
    beam = Beam()
    count = 0
    for j in range(beam.mesh.nc):
        for _, truth, raw, best in beam.compare(j):
            count += 1
            assert raw.lo[0] == best.lo[0] <= truth[0] <= best.hi[0] <= raw.hi[0]
            assert raw.linear == best.linear
    assert count == 48


def test_irregular_mixed_materials_and_arbitrary_trials():
    source = _irregular(TETS, fixed={(n, j) for n in range(4) for j in range(3)})
    mesh = Region(
        source.coordinates,
        [c.tet for c in source.cells],
        source.fixed,
        {(7, 1): Q(1, 8), (4, 2): Q(-7, 5), (2, 2): 101},
    )
    tree = Tree(mesh)
    obs = [{(4, 0): -1, (6, 1): 2}, {(5, 1): 1, (3, 0): -91}]
    fields, truth = _solve(tree, obs)
    rng = Random(1239)
    trial = [
        {d: Q(rng.randint(-9, 9), rng.randint(1, 8)) for d in row} for row in fields
    ]
    for optimize in (False, True):
        for proposed in (None, trial, fields):
            box = enclose(tree, obs, proposed, minimize=optimize)
            assert not exact_misses(box, truth)
            if proposed == fields:
                assert box.hi[:3] == box.lo[:3] == truth[:3]
                assert all(l.energy == 0 for l in box.lifts)
                assert box.midpoint4 == truth[3]
                assert box.hi[3] - box.lo[3] <= Q(1, 2**128)


def _cap():
    # Replacing a loaded free apex. Its motion follows the load, preserving torque.
    base = dict(enumerate(COORDS))
    support = {(i, j) for i in range(4) for j in range(3)}
    cells = [Tet(t) for t in TETS]
    a, b = "old", ("new", 1)
    face = (4, 6, 7)
    xyz = {**base, a: (2, Q(2, 3), Q(1, 3))}
    old = [Tet((*face, a), Q(4, 3), Q(-1, 5))]
    f = {(a, 0): -1}
    obs = [{(5, 1): 1}, {(7, 2): -1, (4, 0): 1}]
    w, _ = _solve(Tree(Region(xyz, [*cells, *old], support, f)), obs)
    w = [{d: x for d, x in row.items() if d[0] != a} for row in w]
    ext = Exterior.prepare(Tree(Region(base, cells, support)), w, obs)
    xyz = {**base, b: (Q(7, 3), Q(2, 3), Q(1, 3))}
    tip = (*face, b)
    xyz["center"] = tuple(sum(Q(xyz[i][j]) for i in tip) / 4 for j in range(3))
    new = [
        Tet((*t, "center"), Q(5 + i, 7), Q(-1, 3))
        for i, t in enumerate(combinations(tip, 3))
    ]
    g = {(b, 0): -1}
    for j in range(3):
        value = (xyz[b][j] - xyz["center"][j]) / 7
        g[b, j] = g.get((b, j), 0) + value
        g["center", j] = -value
    patch = Tree(Region(xyz, new, loads=g))
    _, truth = _solve(Tree(Region(xyz, [*cells, *new], support, g)), obs)
    return ext, patch, truth


def test_local_replacement_of_loaded_apex_and_centroid_remesh():
    ext, patch, truth = _cap()
    assert not patch.stable
    assert not patch.running_intersection
    raw = ext.evaluate(patch)
    best = ext.evaluate(patch, minimize=True)
    for b in (raw, best):
        assert not exact_misses(b, truth)
    assert best.hi[0] < raw.hi[0]


def test_incompatible_trace_requests_fail_closed():
    ext, patch, _ = _cap()
    cells = [c.tet for c in patch.cells]
    x = dict(patch.coordinates)
    with pytest.raises(ValueError, match="trial changed"):
        ext.evaluate(patch, trials=[{(4, 0): 99}, {}, {}])
    with pytest.raises(ValueError, match="coordinates changed"):
        ext.evaluate(Tree(Region({**x, 4: (1, -1, 0)}, cells)))
    with pytest.raises(ValueError, match="support changed"):
        ext.evaluate(Tree(Region(x, cells, fixed={(4, 0)})))
    with pytest.raises(Uncertified):
        ext.evaluate(Tree(Region(x, cells)))
    t = Tet((0, 1, 2, 4))
    free = Tree(Region(dict(enumerate(COORDS)), [t]))
    with pytest.raises(Uncertified):
        Exterior.prepare(free, [{}])
    distant = {i + 10: p for i, p in enumerate(COORDS)}
    t = Tet((10, 11, 12, 14))
    with pytest.raises(Uncertified, match="move rigidly"):
        ext.evaluate(Tree(Region(distant, [t])))
    fixed = {(n, j) for n in (10, 11, 12) for j in range(3)}
    with pytest.raises(Uncertified, match="unmatched exterior"):
        ext.evaluate(Tree(Region(distant, [t], fixed)))


def test_input_snapshots_and_inactive_dofs():
    names = ("a", 4, (2, 3), -1)
    coords = {n: list(COORDS[i]) for n, i in zip(names, (0, 1, 2, 4), strict=True)}
    fixed = {(n, j) for n in names[:3] for j in range(3)}
    cells = [Tet(iter(names), Fraction(1, 3), "0.125")]
    t = Tree(Region(coords, (c for c in cells), iter(fixed), {(-1, 1): 0.5}))
    coords[-1][:] = [0, 0, 0]
    assert t.lift().verify()
    with pytest.raises(ValueError, match="prescribed"):
        enclose(t, trials=[{("a", 0): 1}])
    with pytest.raises(ValueError, match="absent"):
        enclose(t, trials=[{("void", 2): 0}])
    with pytest.raises(ValueError):
        enclose(t, eps=0)


def test_rational_roots_without_tolerances():
    for d in (2, 4):
        for bits in (0, 8, 128, 4096):
            for q in (Q(0), Q(1, 3), Q(2**1200, 7), Q(7, 2**1200), Q(9, 8) ** d):
                a, b = _root(q, d, bits)
                assert a**d <= q <= b**d
                assert b - a <= Q(1, 2**bits)
