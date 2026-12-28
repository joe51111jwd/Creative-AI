"""Specialized setup, fixed-point enclosures and integer index regressions."""
from __future__ import annotations

import math
import warnings

import numpy as np
import pytest
from threadpoolctl import threadpool_limits

from editbounds.fast import FastCache
from editbounds.model import ANCHOR, Design, Fin, Mesh, chain, dofs
from editbounds.patch import Ledger, PatchAnchor, dispersed_chain
from editbounds.quick import QuickCache, _assemble, _refine, quick_anchor
from editbounds.reference import ExactFull, exact_misses
from editbounds.verified import Cache, Uncertified


def contains(inner, outer):
    return all(a <= b <= c <= d for a,b,c,d in
               zip(outer.lo,inner.lo,inner.hi,outer.hi,strict=True))


@pytest.fixture(scope="module", autouse=True)
def one_thread():
    with threadpool_limits(limits=1):
        yield


def test_fixed_kernels():
    mesh = Mesh(3,2,2)
    anchor = Cache.prepare(mesh)
    classic = FastCache.from_cache(anchor)
    quick = QuickCache.prepare(mesh)
    exact = ExactFull(mesh)
    assert quick.radius*(1 << 56) <= 1
    for _, d in chain(16,71828):
        truth = exact.solve(d)
        narrow = anchor.evaluate(d)
        for box in [classic.fixed(d), quick.evaluate(d)]:
            assert not exact_misses(box,truth)
            assert contains(narrow,box)
    outside = Design(384,(None,)*4)
    with pytest.raises(Uncertified):
        quick.evaluate(outside)
    assert not exact_misses(classic.evaluate(outside),exact.solve(outside))
    low = Design(1, (Fin(1,1,1),)*4)
    try:
        result = quick.evaluate(low)
    except Uncertified:
        result = classic.evaluate(low)
    assert not exact_misses(result, exact.solve(low))


def test_fixed_point_coefficients_and_patches():
    m = Mesh(5,3,2)
    good = Ledger(quick_anchor(m))
    slow = Ledger(PatchAnchor.prepare(m))
    original = good.bounds()
    for j, k in dispersed_chain(m,64,12349):
        q = good.set_cell(j,k)
        b = slow.set_cell(j,k)
        assert all(a <= y and x <= c for a,c,x,y in zip(q.lo,q.hi,b.lo,b.hi,strict=True))
    assert good.bounds()==original


def test_narrow_integer_indices():
    with warnings.catch_warnings():
        warnings.simplefilter("error",RuntimeWarning)
        m = Mesh(np.int8(5),np.uint8(3),np.int64(2))
        assert type(m.n) is int and type(m.nc) is int
        ref = ExactFull(m)
        expected = ref.solve(holes=(6*29,))
        for anchor in [PatchAnchor.prepare(m),quick_anchor(m)]:
            ledger = Ledger(anchor)
            normal = ledger.set_cell(29,0)
            for dtype in (np.int8, np.uint8, np.int16, np.int32, np.int64, np.uint64):
                assert all(type(x) is int for x in m.cell(dtype(29)))
                assert all(type(x) is int for x in dofs([dtype(59)]))
                actual = ledger.set_cell(dtype(29),dtype(0))
                assert ledger.holes() == (174,)
                assert not exact_misses(actual, expected)
                assert actual == normal
                assert type(ledger.holes()[0]) is int
        with pytest.raises(TypeError):
            ledger.set_cell(1.5,2)


def test_stability_budget_integer_types():
    m = Mesh(np.int8(12),np.int8(4),np.int8(4))
    K, f, _ = _assemble(m)
    values = [_refine(K,f[:,None],t(6*m.nc)) for t in [int, np.int16, np.int64]]
    for x,p,e,steps in values:
        assert type(e) is int and e>=0
        assert np.array_equal(x,values[0][0]) and (p,e,steps)==values[0][1:]
        # Recompute the final residual from the big-int field directly.
        err = []
        for i in range(K.shape[0]):
            r = sum(int(K.data[j])*x[K.indices[j],0]
                    for j in range(K.indptr[i],K.indptr[i+1])) - int(f[i])*(1<<p)
            err.append(abs(r))
        C = 90*(6*m.nc)**2
        assert C*C*sum(err) <= e <= 60*(1<<(p-56))
        assert math.isfinite(float(e))


def test_projection_exact_load_scaling():
    from editbounds import Green, Region
    from editbounds.examples import beam_region
    mesh = Mesh(2,2,2)
    base = beam_region(mesh)
    g = Green.prepare(base, bins=3)
    patch = Region({}, [], loads={d: -3*t for d,t in base.loads.items()})
    unprojected = g.evaluate(patch=patch)
    projected = g.evaluate(patch=patch, project=True)
    # The new stress is exactly -2 times the old stress at each element.
    assert unprojected.hi[-1]-unprojected.lo[-1] > 1
    assert float(projected.hi[-1]-projected.lo[-1]) < 1e-18

