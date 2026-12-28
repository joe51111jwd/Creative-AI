"""The tests include independent tensors, rational solves and adverse inputs."""
from __future__ import annotations

from fractions import Fraction
from itertools import product
import math

import numpy as np
import pytest
from flint import arb, arb_mat, fmpq as Q, fmpq_mat as QM, ctx
from threadpoolctl import threadpool_limits

from editbounds import Bounds, Exterior, Region, Tet, Uncertified
from editbounds.decision import Policy
from editbounds.examples import beam_region as exterior_mesh, cap_region as cap_mesh
from editbounds.model import (ANCHOR, COORDS, EPS, TETS, UNIT,
                              Design, Fin, Mesh, chain, p1, vm2)
from editbounds.patch import Ledger, PatchAnchor, compatible_factor, dispersed_chain, template
from editbounds.reference import BandedFull, ExactFull, exact_misses, tensor_element, tensor_moment
from editbounds.refine import Refiner, intact_comparison
from editbounds.verified import Cache, _directed, solve


@pytest.fixture(scope="module", autouse=True)
def single_thread():
    with threadpool_limits(limits=1):
        yield


@pytest.fixture(scope="module")
def mesh():
    return Mesh(4, 2, 2)


@pytest.fixture(scope="module")
def exact(mesh):
    return ExactFull(mesh)


@pytest.fixture(scope="module")
def cache(mesh):
    return Cache.prepare(mesh)


@pytest.fixture(scope="module")
def patch_anchor(mesh):
    return PatchAnchor.prepare(mesh)


def test_unit_element():
    for i, t in enumerate(TETS):
        k, g = tensor_element([COORDS[j] for j in t], Q(1))
        assert k == UNIT[i].K and k.rank() == 6 and k == k.transpose()
        assert UNIT[i].vol == Q(1, 6)
        assert template(i)[2] == 18
        u = QM(12, 1, [j**3-2*j for j in range(12)])
        assert vm2((UNIT[i].stress*u).entries())**2 == tensor_moment(g, Q(1), u.entries())
    intact_comparison()


def test_isotropic_and_invalid_geometry():
    xyz = [(0, 0, 0), (1, 0, 0), (0, 1, 0), (0, 0, 1)]
    tet = p1(xyz, Q(2), Q(-1))
    dilation = QM(12, 1, [a for row in xyz for a in row])
    assert (tet.stress*dilation).entries() == [1, 1, 1, 0, 0, 0]
    for invalid in [dict(mu=0), dict(lam=-1), dict(mu=-1)]:
        with pytest.raises(ValueError):
            p1(xyz, **invalid)
    with pytest.raises(ValueError):
        p1([(0, 0, 0)]*4)


def test_void_and_hinges():
    with pytest.raises(Uncertified):
        solve(arb_mat([[1,0],[0,0]]), arb_mat([[2],[1]]))
    with pytest.raises(Uncertified):
        compatible_factor(QM([[1,0],[0,0]]), QM([[0],[1]]))
    exterior = Exterior.prepare(Region({}, []), [])
    xyz = dict(enumerate([(0, 0, 0), (1, 0, 0), (0, 1, 0), (0, 0, 1)]))
    for constraints in [frozenset(), frozenset(product([0,1], range(3)))]:
        floating = Region(xyz, [Tet((0, 1, 2, 3))], constraints, {(2,0):1})
        with pytest.raises(Uncertified):
            exterior.evaluate(floating)
    vanished = Region(xyz, [], loads={(2,0):1})
    with pytest.raises(ValueError):
        exterior.evaluate(vanished)
    empty = exterior.evaluate(Region(xyz, []))
    assert empty.hi[0] == 0 and empty.lo[1] <= EPS <= empty.hi[1]


def test_binary():
    for q in [Q(-1,7), Q(1,3), Q(1,2**1080), Q(-1,2**1080), Q(0), Q(2**1000)]:
        for upper in (False,True):
            a = _directed(q, upper)
            z = Q(*a.as_integer_ratio())
            assert z >= q if upper else z <= q
    with pytest.raises(Uncertified):
        _directed(Q(10**350), True)


def test_constitutive_patch_exact(mesh, cache, exact):
    d0 = Design(192, (None,)*4)
    d1 = Design(192, (Fin(92,64,420),)*4)
    a, b = cache.evaluate(d0), cache.evaluate(d1)
    assert b.hi[0] < a.lo[0]  # adding unloaded fins increases stiffness
    for d in [d0, d1, ANCHOR, *(x for _, x in chain(12, 712))]:
        before = ctx.prec
        box = cache.evaluate(d)
        assert ctx.prec == before
        assert not exact_misses(box, exact.solve(d))
        assert all(l <= h and math.isfinite(h-l) for l, h in zip(*box.binary64()))
    assert cache.evaluate(ANCHOR) == cache.evaluate(ANCHOR)


def test_multi_hole_reversal(exact, patch_anchor, mesh):
    ledger = Ledger(patch_anchor)
    start = ledger.bounds()
    for i, k in dispersed_chain(mesh, 20, 58, limit=5):
        b = ledger.set_cell(i, k)
        assert b == ledger.bounds()
        assert not exact_misses(b, exact.solve(holes=ledger.holes()))
    assert ledger.bounds() == start
    ledger.set_cell(4, 1)
    b = ledger.set_cell(4, 5)
    assert not exact_misses(b, exact.solve(holes=(29,)))
    with pytest.raises(IndexError):
        ledger.set_cell(4, -1)
    assert ledger.bounds() == b


def test_full_refinement(mesh, exact):
    refine = Refiner(mesh)
    double = BandedFull(mesh)
    for d, holes in [(ANCHOR, ()), (None, (4, 18, 44)), (None, ())]:
        p = refine.solve(d, holes)
        y = exact.solve(d, holes)
        yf = double.solve(d, holes)
        np.testing.assert_allclose(yf, [*(float(x) for x in y[:3]), float(y[3])**.25],
                                   rtol=1e-10, atol=1e-12)
        for v, w, bound in zip(p.center, y[:3], p.err, strict=True):
            assert abs(v-w) <= bound
        with ctx.workprec(480):
            true_s = arb(y[3]).sqrt().sqrt()
            pred_s = arb(p.moment).sqrt().sqrt()
            assert abs(true_s-pred_s) <= arb(p.stress_err)


def test_general_on_beam(mesh, exact):
    observations = [{divmod(j,3):1} for j in mesh.observations]
    ext = Exterior.prepare(exterior_mesh(mesh), mesh.trace, observations)
    for _, d in chain(10, 86871):
        patch = cap_mesh(mesh, d)
        box = ext.evaluate(patch)
        assert not exact_misses(box, exact.solve(d))
    assert not exact_misses(ext.evaluate(Region({}, [])), exact.solve())
    patch = cap_mesh(mesh, ANCHOR)
    patch.coordinates[mesh.trace[0]] = (0,0,0)
    with pytest.raises(ValueError):
        ext.evaluate(patch)


def test_handworked_tetra_and_tiny_modulus():
    coords = {0:(0,0,0), 1:(0,1,0), 2:(0,0,1), 3:(1,0,0)}
    fixed = frozenset(product([0,1,2], range(3)))
    sensor = {(3,0):1}
    cache = Exterior.prepare(Region({},[]), [])
    for mu in [1, Fraction(1, 10**30), "1.25"]:
        r = Region(coords, [Tet((0,1,2,3), mu, mu)], fixed, sensor)
        box = cache.evaluate(r, [sensor, {(3,0):Fraction(-1,2)}])
        mu_q = Q(str(Fraction(mu)))
        val = Q(2)/mu_q
        assert not exact_misses(box, (val,val,-val/2, EPS**4 + 4**4))


def test_decision():
    best = Bounds((Q(3), Q(1)), (Q(4), Q(2)))
    weak = Bounds((Q(4), Q(0)), (Q(10), Q(2)))
    strong = Bounds((Q(1), Q(0)), (Q(2), Q(1)))
    uncertain = Bounds((Q(2), Q(1)), (Q(4), Q(3)))
    policy = Policy((1,1), "1/100")
    assert policy.action(weak, best, stress_limit=Q(2)) == "discard"
    assert policy.action(strong, best, stress_limit=Q(2)) == "update"
    assert policy.action(uncertain, best) == "resolve"
    assert policy.action(None) == "resolve"
    assert policy.action(best, best) == "retain"
    assert policy.action(best, best, require_verdict=True) == "resolve"
    with pytest.raises(ValueError):
        weak.discard(best, stress_limit=arb("2 +/- 1.1"))
    with pytest.raises(ValueError):
        weak.discard(best, stress_limit=Q(1))


def test_monotonicity_under_addition(mesh, cache):
    # Same height, force, observations and original solid. No load follows a deleted node.
    small = Design(180, (None,)*4)
    d = Design(small.height, (Fin(100,40,200), None, None, None))
    assert cache.evaluate(d).hi[0] < cache.evaluate(small).lo[0]

