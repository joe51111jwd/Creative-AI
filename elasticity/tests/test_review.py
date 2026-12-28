"""Small cross-API checks at moving, shared, unsupported and retired nodes."""

from dataclasses import replace
from itertools import product

import pytest

from audit.general_check import contains, fraction, full
from editbounds import Bounds, Exterior, Green, Region, Tet, Uncertified
from editbounds.correction import correct
from editbounds.decision import Policy
from editbounds.model import QM, Q
from editbounds.port import Edit, Port
from editbounds.singular import NoEquilibrium, RationalExterior

XYZ = {0: (0, 0, 0), 1: (1, 0, 0), 2: (0, 1, 0), 3: (0, 0, 1), 4: (0, 0, -1)}
TOP = Tet((0, 1, 2, 3), Q(4, 3), Q(-3, 7))
BOTTOM = Tet((0, 2, 1, 4), Q(7, 9), Q(5, 8))
FIX = frozenset(product((0, 1), range(3))) | {(2, 2)}
EMPTY = Region({}, ())
TRACE = (2, 0, 1)
EPS = Q(3, 8)


def test_overlap_partial_support_and_merged_readings():
    # The loads at (2,x) cancel. Existing and new fixed loads have no work.
    a = Region(XYZ, [TOP], FIX, {(2, 0): 1, (3, 2): Q(-2, 13), (0, 1): 99})
    b = Region(
        XYZ,
        [BOTTOM],
        FIX | {(4, 0)},
        {(2, 0): -1, (2, 1): Q(1, 7), (4, 0): 27, (4, 2): 2},
    )
    obs = [{(2, 1): 1, (3, 2): -1}, {(2, 0): 3}, {(0, 1): 1}]
    local = [{(2, 1): -1, (4, 2): 1}, {(2, 0): -3}, {(4, 0): 1}]
    y = full([a, b], [*obs, *local], fraction(EPS))
    ext = Exterior.prepare(a, TRACE, obs, eps=EPS)
    contains(ext.evaluate(b, local), y)
    exact = RationalExterior.prepare(a, TRACE, obs, eps=EPS)
    contains(exact.evaluate(b, local).box(), y)
    # Only the free old coordinates touched by this patch are prepared.
    g = Green.prepare(a, obs, sites=[(2, 1), (2, 0)], eps=EPS)
    for near in [(), (0,)]:
        contains(g.evaluate(patch=b, extra=local, refine=near, project=True), y)
    p = Port(exact)
    dofs = ((4, 2), (2, 1), (4, 1), (2, 0))
    R = QM([[int(t == d) for d in dofs] for t in p.trace_dofs])
    e = Edit.from_region(b, dofs, R, local)
    merged = (y[0], *(y[1 + i] + y[4 + i] for i in range(3)), y[-1])
    trial = p.propose(e, v=[0] * len(dofs))
    for steps in (0, 1, 2):
        c = correct(p, e, trial, steps=steps)
        contains(c.box(), merged)
        assert c.lo[2:4] == c.hi[2:4] == (0, 0)
    for bad in (
        replace(b, fixed=FIX - {(2, 2)}),
        replace(b, coordinates={**XYZ, 2: (0, 1, Q(1, 2**180))}),
    ):
        for solve in (ext.evaluate, exact.evaluate):
            with pytest.raises(ValueError):
                solve(bad)
        with pytest.raises(ValueError):
            g.evaluate(patch=bad)


def test_net_edits_reuse_one_anchor_across_orphans_and_retirement():
    # Both free and prescribed disappearing loads require explicit cancellation.
    fixed = FIX | {(3, 0)}
    loads = {(3, 0): Q(7, 11), (3, 1): Q(3, 13), (2, 0): 1, (4, 2): -2}
    base = Region(XYZ, [TOP, BOTTOM], fixed, loads)
    g = Green.prepare(base, bins=2, eps=EPS)
    extra = [{(2, 1): 1, (4, 0): -2}]
    original = full([base], extra, fraction(EPS))
    remain = Region(XYZ, [BOTTOM], FIX, {d: v for d, v in loads.items() if d[0] != 3})
    desired = full([remain], extra, fraction(EPS))
    drop = Region({}, [], loads={d: -v for d, v in loads.items() if d[0] == 3})
    for _ in range(2):
        contains(g.evaluate([0], drop, extra=extra, project=True), desired)
        contains(g.evaluate(extra=extra, project=True), original)
    for d in drop.loads:
        error = dict(drop.loads)
        error[d] += Q(1, 2**180)
        with pytest.raises(ValueError):
            g.evaluate([0], replace(drop, loads=error))
        with pytest.raises(ValueError):
            g.evaluate([0], drop, extra=[{d: 1}])
        with pytest.raises(ValueError):
            Green.prepare(base, [{d: 1}]).evaluate([0], drop)
    moved = Region({**XYZ, 3: (Q(1, 5), 0, 2)}, [TOP], fixed)
    # All incident cells are replaced. Existing loads follow their original IDs.
    whole = replace(base, coordinates=moved.coordinates)
    contains(g.evaluate([0], moved, extra=extra), full([whole], extra, fraction(EPS)))
    cancelled = Region({}, [], loads={d: -v for d, v in loads.items()})
    contains(
        g.evaluate([0, 1], cancelled, extra=[{}], project=True),
        (0, 0, fraction(EPS) ** 4),
    )
    contains(g.evaluate(extra=extra), original)


def test_opposite_trace_loads_and_rigid_modes():
    a = Region(XYZ, [TOP], loads={(2, 2): 1})
    b = Region(XYZ, [BOTTOM], loads={(2, 2): -1})
    obs = [{(2, 2): 1}, {(1, 0): 1, (0, 0): -1}]
    r = RationalExterior.prepare(a, TRACE, obs, eps=EPS)
    outcome = r.evaluate(b, [{(2, 2): -1}])
    assert outcome.nullity == 6 and outcome.points == (None, 0, None)
    assert outcome.compliance == 0 and outcome.moment == EPS**4
    with pytest.raises(Uncertified):
        outcome.box()
    contains(outcome.box(keep=[1]), (0, 0, fraction(EPS) ** 4))
    with pytest.raises(NoEquilibrium) as failure:
        r.evaluate(replace(b, loads={(2, 2): Q(-1) + Q(1, 2**200)}))
    assert failure.value.stage == "condensed" and failure.value.defect
    with pytest.raises(Uncertified):
        Exterior.prepare(a, TRACE).evaluate(b)


def test_empty_and_fully_prescribed_policy_edges():
    a = Region(XYZ, [TOP], frozenset(product(TOP.nodes, range(3))), {(2, 1): 1})
    b = Region(XYZ, [BOTTOM], frozenset(product(BOTTOM.nodes, range(3))), {(4, 0): 11})
    obs = [{(2, 1): 1}]
    for base, trace, patch, rows in ((EMPTY, (), EMPTY, [{}]), (a, TRACE, b, obs)):
        y = (0, 0, 0, fraction(EPS) ** 4)
        exact = RationalExterior.prepare(base, trace, rows, eps=EPS)
        contains(exact.evaluate(patch, rows).box(), y)
        arb = Exterior.prepare(base, trace, rows, eps=EPS)
        contains(arb.evaluate(patch, rows), y)
        p = Port(exact)
        e = Edit.from_region(patch, (), QM(0, 0), rows)
        box = correct(p, e, p.propose(e), steps=2).box()
        contains(box, (0, 0, fraction(EPS) ** 4))
        policy = Policy((0, 0, 0))
        assert policy.action(box, stress_limit=EPS) == "update"
        assert policy.action(box, box, stress_limit=EPS) == "discard"
        assert policy.action(box, stress_limit=EPS - Q(1, 2**200)) == "discard"
        assert policy.action(None, box, stress_limit=EPS) == "resolve"
        crossed = Bounds((0, -1, EPS), (1, 1, EPS))
        assert Policy((2, 0, 2), 100).too_wide(crossed)
        assert policy.action(crossed, require_verdict=True) == "resolve"


def test_moving_loaded_observed_vertex_and_spatial_reinterpolation():
    # Prepared coefficients follow IDs. For the same spatial point after
    # doubling height, interpolate midway along the edge to node 3.
    a = Region(XYZ, [Tet((0, 1, 2, 3))], set(product(range(3), range(3))), {(3, 2): 1})
    material = {(3, 2): 1}
    spatial = {(0, 2): Q(1, 2), (3, 2): Q(1, 2)}
    g = Green.prepare(a, [material])
    raised = replace(a, coordinates={**XYZ, 3: (0, 0, 2)}, loads={})
    box = g.evaluate([0], raised, extra=[spatial])
    assert all(
        l <= x <= h for l, h, x in zip(box.lo[:3], box.hi[:3], (4, 4, 2), strict=True)
    )
    contains(box, full([replace(raised, loads=a.loads)], [material, spatial]))
    with pytest.raises(ValueError, match="bad observation"):
        g.evaluate(extra=[{(3, 3): 1}])


def test_fixed_rows_are_checked_before_reduction():
    a = Region(XYZ, [TOP], FIX, {(0, 1): "0.125"})
    assert a.loads[(0, 1)] == Q(1, 8)
    bad = [{(0, 1): float("inf")}]
    for api in (Exterior, RationalExterior):
        with pytest.raises(ValueError, match="finite"):
            api.prepare(a, TRACE, bad)
        with pytest.raises(ValueError, match="finite"):
            api.prepare(a, TRACE).evaluate(EMPTY, bad)
    with pytest.raises(ValueError, match="finite"):
        Green.prepare(a, bad)
    with pytest.raises(ValueError, match="finite"):
        Green.prepare(a).evaluate(extra=bad)
