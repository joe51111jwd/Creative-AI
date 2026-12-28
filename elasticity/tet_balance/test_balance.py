"""Compare force lifts to assembled exact Neumann and supported full solves."""

from __future__ import annotations

from dataclasses import replace
from itertools import combinations
from random import Random

import pytest
from flint import fmpq as Q
from flint import fmpq_mat as QM

from editbounds.binary import Uncertified
from editbounds.model import COORDS, TETS, UNIT, dofs, select
from editbounds.patch import compatible_factor, template
from editbounds.reference import tensor_element

from . import Region, Tet, Tree, enclose, triangle_transfer


def _dot(x, y):
    return sum(a * b for a, b in zip(x, y, strict=True))


def _system(tree):
    # Independent tensor assembly, including the general Lamé correction.
    ids = [
        (n, j) for n in tree.coordinates for j in range(3) if (n, j) not in tree.fixed
    ]
    ix = {d: i for i, d in enumerate(ids)}
    K = QM(len(ids), len(ids))
    for c in tree.cells:
        E, G = tensor_element(c.points, c.tet.mu)
        g = QM(12, 1, G.entries())
        E += (g * g.transpose()) * ((c.tet.lam - c.tet.mu) * c.volume)
        keys = [ix.get((n, j)) for n in c.tet.nodes for j in range(3)]
        for i, a in enumerate(keys):
            if a is None:
                continue
            for j, b in enumerate(keys):
                if b is not None:
                    K[a, b] += E[i, j]
    return ids, K


def _psd(A):
    assert A == A.transpose()
    for n in range(1, A.ncols() + 1):
        for ix in combinations(range(A.nrows()), n):
            assert select(A, ix, ix).det() >= 0


def _compare(tree, fields, *, exact):
    ids, K = _system(tree)
    D = K * fields
    loads = [dict(zip(ids, col, strict=True)) for col in D.transpose().tolist()]
    Z, rank = compatible_factor(K, D)
    assert rank == len(ids) - (0 if tree.stable else 6)
    minimum = D.transpose() * Z
    grams = []
    for optimize in (False, True):
        lifts = [tree.lift(f, minimize=optimize) for f in loads]
        for a, row in zip(lifts, loads, strict=True):
            assert a.verify(row)
            assert a.pair(a) == a.energy
            if optimize and exact:
                v = a.conforming_field()
                assert v is not None
                assert K * QM(len(ids), 1, [v[d] for d in ids]) == QM(
                    len(ids), 1, [row[d] for d in ids]
                )
        grams.append(QM([[a.pair(b) for b in lifts] for a in lifts]))
    _psd(grams[0] - grams[1])
    _psd(grams[1] - minimum)
    if exact:
        assert grams[1] == minimum
    return grams[0], grams[1], minimum


def _fields(tree, seed):
    rng = Random(seed)
    m = 3 * len(tree.coordinates) - len(tree.fixed)
    return QM(m, 3, [Q(rng.randint(-10, 10), rng.randint(1, 9)) for _ in range(3 * m)])


def test_triangle_exact_right_inverse_and_minimum_norm():
    rng = Random(6419)
    for _ in range(20):
        points = [
            [Q(rng.randint(-20, 20), rng.randint(1, 11)) for _ in range(3)]
            for _ in range(3)
        ]
        f = [rng.randint(-10, 10) for _ in range(3)]
        m = [rng.randint(-10, 10) for _ in range(3)]
        center = [sum(a) / 3 for a in zip(*points, strict=True)]
        W = QM(6, 9)
        for i, p in enumerate(points):
            x, y, z = [a - b for a, b in zip(p, center, strict=True)]
            S = QM([[0, -z, y], [z, 0, -x], [-y, x, 0]])
            for a in range(3):
                W[a, 3 * i + a] = 1
                for b in range(3):
                    W[3 + a, 3 * i + b] = S[a, b]
        v = QM(6, 1, f + m)
        t = triangle_transfer(points, f, m)
        T = QM(9, 1, [x for u in t for x in u])
        assert W * T == v
        assert T == W.transpose() * (W * W.transpose()).solve(v)
        for i, j in combinations(range(3), 2):
            d = [a - b for a, b in zip(points[i], points[j], strict=True)]
            assert _dot(d, t[i]) == _dot(d, t[j])


@pytest.mark.parametrize("missing", range(6))
def test_neumann_templates_all_columns(missing):
    tree = Tree(
        Region(
            dict(enumerate(COORDS)),
            [Tet(t) for i, t in enumerate(TETS) if i != missing],
        )
    )
    assert tree.running_intersection
    H, _, rank = template(missing)
    assert rank == 18
    keys = [divmod(i, 3) for i in dofs(TETS[missing])]
    vectors = []
    for i in range(12):
        force = {d: UNIT[missing].K[j, i] for j, d in enumerate(keys)}
        lift = tree.lift(force, minimize=True)
        assert lift.verify(force)
        assert lift.conforming_field() is not None
        vectors.append(lift)
    assert QM([[x.pair(y) for y in vectors] for x in vectors]) == H


def _irregular(tets, height=None, fixed=(), root=None):
    if height is None:
        height = Q(2, 7)
    xyz = {
        i: (
            Q(137, 11) - x / Q(3) + z / Q(7),
            Q(3, 11) + Q(2, 3) * y + Q(5, 17) * z,
            2 + z * height,
        )
        for i, (x, y, z) in enumerate(COORDS)
    }
    cells = [
        Tet(tuple(reversed(t)), Q(2 + i, 3), Q(-1, 3) if i % 2 else Q(i + 2, 4))
        for i, t in enumerate(tets)
    ]
    return Tree(Region(xyz, cells, fixed), root=root)


@pytest.mark.parametrize("root", range(5))
def test_irregular_unclamped_and_clamped_tree(root):
    cells = TETS[1:]
    patch = _irregular(cells, root=root)
    assert patch.running_intersection
    _compare(patch, _fields(patch, root), exact=True)
    held = {(n, j) for n in cells[root][:3] for j in range(3)}
    t = _irregular(cells, fixed=held, root=root)
    assert t.stable and t.clamp is not None
    _compare(t, _fields(t, 30 + root), exact=True)


def test_loop_has_upper_bound_without_tree_exactness():
    t = _irregular(TETS)
    assert not t.running_intersection
    raw, best, truth = _compare(t, _fields(t, 31), exact=False)
    assert raw != best and best != truth


def test_extreme_sliver_and_negative_lambda():
    t = _irregular(TETS[1:], height=Q(1, 2**180))
    _compare(t, _fields(t, 47), exact=True)
    cells = [Tet((0, 1, 2, 4), Q(1), Q(-2, 3) + Q(1, 2**100))]
    t = Tree(Region(dict(enumerate(COORDS)), cells))
    _compare(t, _fields(t, 72), exact=True)


def test_scalar_supports_no_held_triangle():
    xyz = dict(enumerate(((0, 0, 0), (1, 0, 0), (0, 1, 0), (0, 0, 1))))
    fixed = {(0, i) for i in range(3)} | {(1, 1), (1, 2), (2, 2)}
    t = Tree(Region(xyz, [Tet(range(4))], fixed))
    assert t.stable and t.clamp is None
    _compare(t, _fields(t, 54), exact=True)
    t = Tree(Region(xyz, [Tet(range(4))], [(0, 0)]))
    assert not t.stable
    assert t.lift({(1, 0): 1}).verify({(1, 0): 1})
    with pytest.raises(Uncertified):
        t.lift({(1, 1): 1})
    with pytest.raises(Uncertified):
        enclose(t)


def test_unbalanced_rows_and_tampered_witness_fail():
    xyz = dict(enumerate(COORDS))
    cells = [Tet(t) for t in TETS]
    t = Tree(Region(xyz, cells))
    for row in ({(0, 2): Q(1, 2**1000)}, {(4, 1): 1, (0, 1): -1}):
        with pytest.raises(Uncertified):
            t.lift(row)
    a = t.lift({(4, 0): 1, (0, 0): -1})
    with pytest.raises(Uncertified):
        a.verify({})
    with pytest.raises(Uncertified):
        replace(a, energy=a.energy + Q(1, 2**500)).verify({(4, 0): 1, (0, 0): -1})
    with pytest.raises(ValueError):
        t.lift({(99, 0): 0})
    with pytest.raises(ValueError):
        t.lift({(0, 0): float("inf")})
    with pytest.raises(ValueError):
        a.pair(Tree(Region(xyz, cells)).lift())


def test_bad_geometry_refused():
    xyz = dict(enumerate(COORDS))
    xyz[8] = (0, 0, -1)
    with pytest.raises(ValueError):
        triangle_transfer([(0, 0, 0), (1, 1, 1), (2, 2, 2)], (0, 0, 0), (0, 0, 0))
    for cells in (
        [],
        [Tet((0, 1, 2, 3))],
        [Tet(TETS[0]), Tet(TETS[0][::-1])],
        [Tet(TETS[0]), Tet(TETS[-1])],
        [Tet((0, 4, 2, 1)), Tet((0, 4, 2, 7))],
        [Tet((0, 4, 2, 1)), Tet((0, 4, 2, 7)), Tet((0, 4, 2, 8))],
        [Tet(TETS[0], 0, 1)],
        [Tet(TETS[0], 3, -2)],
    ):
        with pytest.raises(ValueError):
            Tree(Region(xyz, cells))
