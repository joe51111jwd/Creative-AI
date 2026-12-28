"""Checks for the physical non-nodal API, edge cases and exact roots."""

from itertools import permutations
from math import nextafter

import pytest
from flint import fmpq as Q

from editbounds import Bounds, Region, Tet
from editbounds.examples import cap_region
from editbounds.model import ANCHOR, Design
from editbounds.points import OutsideCell, barycentric, displacement_rows, norm_interval
from editbounds.singular import RationalExterior
from scripts.point_test import MESH, R, full, prepare, probe, weights

XYZ = {"a": (1, 2, 3), "b": (3, 2, 3), "c": (1, 6, 3), "d": (1, 2, 11)}


def test_affine_rows_and_permutations():
    target = (Q(4, 3), 3, 5)
    expected = dict(zip(XYZ, (Q(1, 3), Q(1, 6), Q(1, 4), Q(1, 4)), strict=True))
    for order in permutations(XYZ):
        region = Region(XYZ, [Tet(order)])
        assert dict(barycentric(region, 0, target)) == expected
        for axis, row in enumerate(displacement_rows(region, 0, target)):
            assert set(row) == {(i, axis) for i in XYZ}

            # A distorted physical cell and three independent affine functions.
            def field(p, axis=axis):
                x, y, z = p
                return (x - 2 * y + 3 * z, 4 * x + 2 * z + 1, -2 * x + y - 2)[axis]

            assert sum(w * field(XYZ[i]) for (i, _), w in row.items()) == field(target)


def test_membership_is_exact():
    region = Region(XYZ, [Tet(tuple(XYZ))])
    assert displacement_rows(region, 0, XYZ["a"])[1] == {("a", 1): 1}
    assert len(displacement_rows(region, 0, (1, 3, 5))[0]) == 3
    for coordinate in (nextafter(1.0, 0.0), 1 - Q(1, 2**300)):
        with pytest.raises(OutsideCell):
            displacement_rows(region, 0, (coordinate, 2, 3))
    for cell in (-1, 1):
        with pytest.raises(IndexError):
            barycentric(region, cell, (1, 2, 3))
    with pytest.raises(ValueError):
        barycentric(region, 0, (1, 2))
    with pytest.raises(ValueError):
        barycentric(region, 0, (1, 2, float("inf")))
    degenerate = Region({**XYZ, "d": (2, 3, 3)}, region.cells)
    with pytest.raises(ValueError, match="degenerate"):
        displacement_rows(degenerate, 0, (1, 2, 3))


def test_exact_interface_limits():
    # A point on a shared face gives the same nonzero row from either side.
    region = Region(
        {**XYZ, "e": (1, 2, 1)}, [Tet(tuple(XYZ)), Tet(("c", "b", "a", "e"))]
    )
    assert displacement_rows(region, 0, (2, 3, 3)) == displacement_rows(
        region, 1, (2, 3, 3)
    )
    fixed = frozenset((v, a) for v in XYZ for a in range(3))
    region = Region(XYZ, [Tet(tuple(XYZ))], fixed)
    exact = RationalExterior.prepare(Region({}, []), [])
    answer = exact.evaluate(region, displacement_rows(region, 0, (2, 3, 3)))
    assert answer.points == (0, 0, 0)
    assert norm_interval(answer.box()) == (0, 0)


def test_norm_bounds():
    b = Bounds((0, -4, -6, 0, 1), (1, 3, -4, 3, 2))
    lo, hi = norm_interval(b, bits=37)
    assert lo == 4
    assert (hi - Q(1, 2**37)) ** 2 < 61 <= hi**2
    c = Bounds((0, 3, 0, -4, 0), (0, 3, 0, -4, 0))
    assert norm_interval(c, bits=0) == (5, 5)
    with pytest.raises(ValueError):
        norm_interval(c, bits=-1)
    for i in (0, 2, -1):
        with pytest.raises(IndexError):
            norm_interval(c, i)


def test_moved_probe_against_exact():
    from editbounds.reference import ExactFull

    a, b = prepare(), ExactFull(MESH)
    seen = set()
    for h in (160, 192, 224):
        design = Design(h, ANCHOR.fins)
        local = cap_region(MESH, design)
        terms = barycentric(local, 0, R)
        assert terms == weights(design)[1]
        seen.add(terms)
        box = probe(a, design)
        truth = full(b, design)
        for i, p in enumerate((1, 1, 1, 1, 1, 1, 1, 2, 2, 4)):
            assert box.lo[i] ** p <= truth[i] <= box.hi[i] ** p
    assert len(seen) == 3
