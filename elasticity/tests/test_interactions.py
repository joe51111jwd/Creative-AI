"""Test certified arbitrary local trials even when an iteration diverges."""

from itertools import product

import numpy as np
import pytest
from flint import ctx

from editbounds import Uncertified
from editbounds.interactions import Atlas, InteractingFamily
from editbounds.model import Mesh
from editbounds.reference import ExactFull, exact_misses


@pytest.fixture(scope="module")
def data():
    mesh = Mesh(2, 2, 2)
    sites = (0, 1, 4, 7)
    return Atlas.prepare(mesh, sites), ExactFull(mesh)


def test_arbitrary_iterates(data):
    atlas, ref = data
    holes = (1, 8, 29, 45)
    truth = ref.solve(holes=holes)
    before = ctx.prec
    base = atlas.evaluate(holes)
    for alpha in (1, 0, -12, 20, "9/10"):
        boxes = atlas.iterate(reversed(holes), steps=3, omega=alpha)
        assert ctx.prec == before and boxes[0] == base
        for b in boxes:
            assert not exact_misses(b, truth)
        for a, b in zip(boxes, boxes[1:]):
            for l, L, H, h in zip(a.lo, b.lo, b.hi, a.hi, strict=True):
                assert l <= L <= H <= h


def test_refusals_and_identity(data):
    atlas, ref = data
    assert not exact_misses(atlas.evaluate(()), ref.solve())
    h = (np.int8(24),)
    assert not exact_misses(atlas.evaluate(h, steps=np.int8(2)), ref.solve(holes=(24,)))
    with pytest.raises(Uncertified):
        atlas.evaluate((15,))
    with pytest.raises(Uncertified):
        InteractingFamily.prepare(atlas, (2,))
    with pytest.raises(ValueError):
        InteractingFamily.prepare(atlas, (-1,))
    with pytest.raises(ValueError):
        atlas.evaluate((-1,))
    with pytest.raises(ValueError):
        atlas.evaluate((0, 1))
    with pytest.raises(ValueError):
        atlas.evaluate((1,), 0)
    with pytest.raises(ValueError):
        Atlas.prepare(atlas.mesh, [1, 1])
    with pytest.raises(ValueError):
        InteractingFamily.prepare(atlas, [0, 0])


def test_pair_floor(data):
    atlas, ref = data
    family = InteractingFamily.prepare(atlas, (0, 7))
    vals = {}
    for a, b in product(range(6), repeat=2):
        c = ref.solve(holes=(a, 42 + b))[0]
        vals[a, b] = c
        assert family.floor(()) <= family.floor((a,)) <= family.floor((a, b)) <= c
    for bad in ((0, 7), (0, 2, 5), (-1,)):
        with pytest.raises(ValueError):
            family.floor(bad)
    w, b, cuts, visited, rivals = family.search(atlas.evaluate)
    assert b == visited[w]
    assert min(vals[k] for k in [w, *rivals]) == min(vals.values())
    for d, c in vals.items():
        ancestor = [p for p in cuts if p == d[: len(p)]]
        assert len(ancestor) + (d in visited) == 1
        if ancestor:
            floor, old, high = cuts[ancestor[0]]
            assert vals[old] <= high <= floor <= c
