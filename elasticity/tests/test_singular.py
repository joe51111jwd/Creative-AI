"""Singular edits can still have unique compliance, stress and relative motion."""

from itertools import product

import pytest
from flint import fmpq as Q

from editbounds import Region, Tet, Uncertified
from editbounds.examples import beam_probes, beam_region, cap_region
from editbounds.model import ANCHOR, EPS, Mesh, chain
from editbounds.reference import ExactFull, exact_misses
from editbounds.singular import NoEquilibrium, RationalExterior, root_interval

XYZ = dict(enumerate(((0, 0, 0), (1, 0, 0), (0, 1, 0), (0, 0, 1))))
TET = Tet((0, 1, 2, 3))
LOAD = {(1, 0): 1, (0, 0): -1}
FIELDS = [{(1, 0): 1}, LOAD, {(1, 1): 1, (0, 1): -1}, {}]
EMPTY = Region({}, [])


def test_incompatible_and_balanced():
    ext = RationalExterior.prepare(EMPTY, [])
    with pytest.raises(NoEquilibrium) as r:
        ext.evaluate(Region(XYZ, [TET], loads={(1, 1): 1}))
    assert r.value.mode[1, 1] == r.value.defect != 0 and r.value.stage == "condensed"
    # A force couple with nonzero moment is also inadmissible.
    with pytest.raises(NoEquilibrium):
        ext.evaluate(Region(XYZ, [TET], loads={(1, 1): 1, (0, 1): -1}))
    balanced = Region(XYZ, [TET], loads=LOAD)
    out = ext.evaluate(balanced, FIELDS)
    assert out.nullity == 6
    assert out.compliance == Q(12, 5)
    assert out.points == (None, out.compliance, None, 0)
    assert out.moment == EPS**4 + 6**4
    with pytest.raises(Uncertified):
        out.box()
    b = out.box(keep=[1, 3])
    assert b.lo[:3] == (Q(12, 5), Q(12, 5), 0)
    assert b.lo[-1] ** 4 <= out.moment <= b.hi[-1] ** 4
    for size in range(5):
        base = RationalExterior.prepare(balanced, range(size), FIELDS)
        assert base.evaluate(EMPTY) == out
    # If the only candidate load is incompatible on an interior free mode,
    # no patch on the chosen trace can cure it.
    with pytest.raises(NoEquilibrium) as r:
        RationalExterior.prepare(Region(XYZ, [TET], loads={(1, 1): 1}), [0])
    assert r.value.stage == "exterior" and r.value.mode[1, 1] == r.value.defect != 0


def test_remove_final_support_and_reconnect():
    ext = RationalExterior.prepare(
        Region(XYZ, [TET], loads={(3, 2): 1}), [0, 1, 2], [{(3, 2): 1}]
    )
    with pytest.raises(NoEquilibrium):
        ext.evaluate(EMPTY)
    patch = {0: XYZ[0], 1: XYZ[1], 2: XYZ[2], 4: (0, 0, -1)}
    fixed = frozenset(product([4], range(3)))
    under = ext.evaluate(Region(patch, [Tet((0, 1, 2, 4))], fixed), [{(1, 0): 1}])
    # Three rotations about node 4 remain. Axial displacement at node 3 is unique.
    assert under.nullity == 3 and under.points == (under.compliance, None)
    full = Region(
        {**patch, 5: (1, 0, -1), 6: (0, 1, -1)},
        [Tet((0, 1, 2, 4)), Tet((1, 2, 4, 5)), Tet((2, 4, 5, 6))],
        frozenset(product([4, 5, 6], range(3))),
    )
    anchored = ext.evaluate(full)
    assert anchored.nullity == 0 and 0 < anchored.compliance <= under.compliance
    with pytest.raises(ValueError):
        ext.evaluate(Region(patch, [], loads={(4, 0): 1}))


def test_empty_and_zero_modes():
    ext = RationalExterior.prepare(EMPTY, [])
    assert ext.evaluate(EMPTY).compliance == 0
    fixed = frozenset(product(XYZ, range(3)))
    prescribed = Region(XYZ, [TET], fixed, LOAD)
    for result in [
        ext.evaluate(prescribed, FIELDS),
        RationalExterior.prepare(prescribed, [0], FIELDS).evaluate(EMPTY),
    ]:
        assert result.nullity == 0 and result.moment == EPS**4
        assert result.points == (0, 0, 0, 0)
    # A hinge line has a single free mode of rotation.
    hinge = Region(XYZ, [TET], frozenset(product([0, 1], range(3))))
    out = ext.evaluate(hinge, [{(2, 2): 1}, {(2, 1): 1}])
    assert out.points == (None, 0) and out.nullity == 1


def test_rank_route_beam():
    mesh = Mesh(2, 2, 2)
    ext = RationalExterior.prepare(beam_region(mesh), mesh.trace, beam_probes(mesh))
    full = ExactFull(mesh)
    for d in [None, ANCHOR, *(v for _, v in chain(8, 911))]:
        got = ext.evaluate(EMPTY if d is None else cap_region(mesh, d))
        truth = full.solve(d)
        assert got.nullity == 0
        assert (got.compliance, *got.points, got.moment) == truth
        assert not exact_misses(got.box(), truth)


def test_integer_roots():
    for p in [0, 1, 2, 3, 128, 512]:
        for v in [
            Q(0),
            Q(1),
            Q(1, 3),
            Q(1, 4) ** 4,
            Q(1, 10**1200),
            Q(10**1200),
            Q(29, 7),
        ]:
            a, b = root_interval(v, p)
            assert a**4 <= v <= b**4 and b - a <= Q(1, 1 << p)
            assert (b == a) == (a**4 == v)
