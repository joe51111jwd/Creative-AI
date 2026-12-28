"""Validate the exact duplicate-vertex completion independently of its derivation."""

from __future__ import annotations

import pytest
from flint import fmpq_mat as QM

from editbounds.binary import Uncertified
from editbounds.model import COORDS, TETS
from editbounds.patch import compatible_factor
from editbounds.reference import exact_misses

from . import Neumann, Region, Tet, Tree
from .test_balance import _fields, _irregular, _system
from .test_response import _cap


@pytest.mark.parametrize(
    "support",
    [
        (),
        ((3, 0),),
        ((0, 0), (0, 1), (0, 2), (3, 1), (4, 1)),
        tuple((n, j) for n in (0, 3, 4) for j in range(3)),
        tuple((n, j) for n in (0, 1, 2, 3) for j in range(3)),
        tuple((n, j) for n in (0, 4, 6) for j in range(3)),
    ],
)
def test_duplicate_and_redundant_modes(support):
    t = _irregular(TETS, fixed=support)
    solver = Neumann(t)
    assert solver.duplicates == 1
    assert solver.dimension >= 3
    ids, K = _system(t)
    D = K * _fields(t, 71)
    Z, _ = compatible_factor(K, D)
    costs = D.transpose() * Z
    solutions = []
    for i, col in enumerate(D.transpose().tolist()):
        row = dict(zip(ids, col, strict=True))
        a = solver.lift(row)
        assert a.energy <= t.lift(row, minimize=True).energy
        assert a.energy == costs[i, i]
        v = a.conforming_field()
        assert K * QM(len(ids), 1, [v[d] for d in ids]) == QM(len(ids), 1, col)
        assert a.verify(row, field=v)
        solutions.append(a)
    assert QM([[x.pair(y) for y in solutions] for x in solutions]) == costs


def test_reduced_dimension_and_failure_modes():
    xyz = dict(enumerate(COORDS))
    cells = [Tet(t) for t in TETS]
    f = {(4, 0): 1, (0, 0): -1}
    tree = Tree(Region(xyz, cells, loads=f))
    with pytest.raises(Uncertified, match="budget"):
        Neumann(tree, max_modes=2)
    solver = Neumann(tree, max_modes=3)
    assert solver.dimension == 3
    a = solver.lift()
    assert a.energy < tree.lift(minimize=True).energy
    assert a.verify(field=solver.solve())
    with pytest.raises(Uncertified, match="incompatible"):
        a.verify(field={})
    with pytest.raises(Uncertified):
        solver.lift({(0, 1): 1})
    fixed = {(n, j) for n in range(4) for j in range(3)}
    t = Tree(Region(xyz, cells, fixed=fixed, loads=f))
    t2 = Tree(Region(xyz, cells[1:], loads=f))
    assert Neumann(t).dimension == 3 + 3
    assert Neumann(t2).dimension == 0
    assert Neumann(t2).lift().energy == t2.lift(minimize=True).energy
    with pytest.raises(ValueError):
        Neumann(Tree(Region(xyz, cells, fixed=fixed), clamp=False))


def test_cyclic_remesh_against_full_reference():
    ext, patch, truth = _cap()
    assert Neumann(patch).duplicates == 2
    best = ext.evaluate(patch, minimize="all")
    assert not exact_misses(best, truth)
    assert best.hi[0] <= ext.evaluate(patch, minimize=True).hi[0]
    for a in best.lifts:
        assert a.conforming_field() is not None
