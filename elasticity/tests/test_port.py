"""Exact regression tests for the checked LocalEdit.Port.guaranteed formulas."""

from __future__ import annotations

from dataclasses import replace
from itertools import product

import numpy as np
import pytest
from flint import fmpq as Q
from flint import fmpq_mat as QM

from editbounds import Region, Tet, Uncertified
from editbounds.examples import beam_probes, beam_region, cap_region
from editbounds.model import ANCHOR, COORDS, EPS, TETS, Mesh, vm2
from editbounds.port import Edit, Port, Trial
from editbounds.reference import ExactFull, exact_misses
from editbounds.singular import RationalExterior
from editbounds.verified import VM, upper_pairs


def _empty(k=0):
    ext = RationalExterior.prepare(Region({}, []), [], [{} for _ in range(k)])
    return Port(ext)


def _scalar():
    L = QM(6, 1, [2, 0, 0, 0, 0, 0])
    return Edit(QM(0, 1), QM([[2]]), QM([[3]]), QM([[-2]]), [L])


def test_exact_boundary_and_negative_moment_floor(monkeypatch):
    p = _empty(1)

    # The checker has no need for a numerical solve.
    def forbidden(*args, **kwargs):
        raise AssertionError("unexpected solve")

    monkeypatch.setattr(np.linalg, "solve", forbidden)
    t = Trial(np.array([[0.5]]), np.array([1.25]), [0.25])
    c = p.check(_scalar(), t)
    assert c.row_sums == (0,) and c.residual == (Q(1, 4),) and c.slack == (0,)
    assert c.lo == (3, -3, 0)
    assert c.hi[:2] == (Q(9, 2), -2)
    assert c.moment == EPS**4 + Q(625, 16)
    assert c.moment_radius == Q(671, 16)
    assert c.hi[-1] ** 4 >= EPS**4 + 81
    assert c.box().lo == c.lo


@pytest.mark.parametrize("bad", [0, 1, 2])
def test_strict_defect_even_at_exact_solution(bad):
    with pytest.raises(Uncertified, match="defect"):
        _empty(1).check(_scalar(), Trial([[bad]], [1.5], [0]))


def test_inward_rounding_bad_shapes_and_bad_radii():
    p, e = _empty(1), _scalar()
    t = Trial([[0.25]], [1.25], [0.25])
    assert p.check(e, t).slack == (0,)
    with pytest.raises(Uncertified, match="residual"):
        p.check(e, replace(t, rho=[np.nextafter(0.25, 0)]))
    with pytest.raises(Uncertified, match="negative"):
        p.check(e, replace(t, rho=[-1]))
    for bad in (
        replace(t, v=[np.nan]),
        replace(t, P=[[np.inf]]),
        replace(t, P=[0.25]),
        replace(t, v=[1, 2]),
        replace(t, rho=[]),
    ):
        with pytest.raises(ValueError):
            p.check(e, bad)
    with pytest.raises(ValueError):
        p.check(e, t, bits=-1)
    with pytest.raises(ValueError):
        p.propose(e, radius_bits=-1)


def test_component_coupling_and_algebraic_uniqueness():
    p = _empty(1)
    D = QM([[1, Q(1, 2)], [0, 1]])
    edit = Edit(QM(0, 2), D, QM([[0], [1]]), QM([[1, 0]]))
    t = Trial(np.eye(2), [0, 0], [0, 1])
    with pytest.raises(Uncertified, match="residual"):
        p.check(edit, t)
    exact = p.check(edit, replace(t, rho=[0.5, 1]))
    assert exact.row_sums == (Q(1, 2), 0)
    assert exact.slack == (0, 0)
    assert exact.lo[1] == -Q(1, 2)
    good = p.propose(edit, P=np.eye(2), v=[0, 0], radius_bits=2)
    assert good.rho.entries() == [Q(1, 2), 1]
    assert p.check(edit, good).hi[0] == 1


def test_subnormal_and_zero_defect():
    p = _empty()
    x = Q(1, 2**1074)
    edit = Edit(QM(0, 1), QM([[1]]), QM([[x]]), QM(0, 1))
    t = Trial([[1]], [float.fromhex("0x1p-1074")], [0])
    c = p.check(edit, t)
    assert c.lo[0] == x * x == c.hi[0]
    with pytest.raises(Uncertified):
        p.check(edit, replace(t, v=[0]))


def test_singular_elimination_or_local_block_refused():
    ext = RationalExterior.prepare(Region(dict(enumerate(COORDS)), [Tet(TETS[0])]), [])
    assert ext.old_nullity
    with pytest.raises(Uncertified, match="singular"):
        Port(ext)
    p = _empty()
    e = Edit(QM(0, 2), QM([[1, 2], [2, 4]]), QM(2, 1), QM(0, 2))
    with pytest.raises(Uncertified):
        p.evaluate(e)
    with pytest.raises(Uncertified):
        p.check(e, Trial(np.eye(2), [0, 0], [0, 0]))


def test_zero_dimensional_system_with_and_without_trace():
    p = _empty()
    edit = Edit(QM(0, 0), QM(0, 0), QM(0, 1), QM(0, 0))
    result = p.evaluate(edit)
    assert result.hi[0] == 0 and result.row_sums == ()
    assert result.lo[1] <= EPS <= result.hi[1]
    base, trace, obs = _cube()
    a = RationalExterior.prepare(base, trace, obs)
    fixed = set(product(trace, range(3))) | base.fixed
    truth = RationalExterior.prepare(replace(base, fixed=fixed), [], obs).evaluate(
        Region({}, [])
    )
    e = Edit(QM(len(a.free), 0), QM(0, 0), QM(0, 1), QM(2, 0))
    got = Port(a).evaluate(e)
    assert got.lo[:3] == got.hi[:3] == (truth.compliance, *truth.points)
    assert got.moment == truth.moment and not got.moment_radius


def _cube():
    fixed = set(product(range(4), range(3)))
    loads = {(5, 1): Q(-1, 7), (4, 2): Q(3, 5)}
    region = Region(dict(enumerate(COORDS)), [Tet(t) for t in TETS], fixed, loads)
    return region, (4, 6, 7), [{(5, 0): 1}, {(7, 1): Q(-1, 3)}]


def _spread(A, r):
    return [sum(abs(A[i, j]) * x for j, x in enumerate(r)) for i in range(A.nrows())]


def _prod(x, r, y, s):
    return abs(x) * s + r * (abs(y) + s)


def _quad(H, x, r):
    d = _spread(H, r)
    return sum(
        _prod(a, r[i], sum(H[i, j] * v for j, v in enumerate(x)), d[i])
        for i, a in enumerate(x)
    )


def test_rectangular_signed_map_and_lean_formulas():
    a = RationalExterior.prepare(*_cube())
    p = Port(a)
    R = QM([[Q(i - 3, 7), Q((-1) ** i, 5)] for i in range(9)])
    L = QM([[Q(i - 3, 5), Q((-1) ** i, 2)] for i in range(6)])
    e = Edit(R, QM([[2, -1], [-1, 3]]), QM([[1], [-1]]), QM([[1, 0], [0, -3]]), [L])
    A, F = p.system(e)
    v = QM([[-1], [2]])
    t = p.propose(e, P=A.inv(), v=v)
    c = p.check(e, t)
    rho = t.rho.entries()
    z = [Q(1), *(R * v).entries()]
    rz = [Q(0), *_spread(R, rho)]
    w = [z[i] * z[j] for i, j in upper_pairs(10)]
    rw = [_prod(z[i], rz[i], z[j], rz[j]) for i, j in upper_pairs(10)]
    s = (L * v).entries()
    u = _quad(VM, s, _spread(L, rho))
    assert c.moment_radius == _quad(a.gram, w, rw) + _prod(vm2(s), u, vm2(s), u)
    for i, row in enumerate(a.rows):
        rad = (
            sum(abs(x) * y for x, y in zip(row, rz, strict=True)) + _spread(e.q, rho)[i]
        )
        assert c.hi[i + 1] - c.lo[i + 1] == 2 * rad
    exact = p.check(e, Trial(t.P, A.solve(F), [0, 0]))
    assert exact.moment_radius == 0
    assert not exact_misses(c, (*exact.lo[:3], exact.moment))
    # Later mutation of the preparation must not affect the online copy.
    a.gram[0, 0] += 17
    a.S[0, 0] += 12
    assert p.check(e, t) == c


def test_real_cap_against_tensor_solve():
    mesh = Mesh(2, 2, 2)
    cache = RationalExterior.prepare(beam_region(mesh), mesh.trace, beam_probes(mesh))
    p = Port(cache)
    part = cap_region(mesh, ANCHOR)
    dofs = [(n, j) for n in part.coordinates for j in range(3)]
    R = QM([[int(d == a) for d in dofs] for a in p.trace_dofs])
    edit = Edit.from_region(part, dofs, R, [{}, {}])
    c = p.evaluate(edit)
    ref = ExactFull(mesh).solve(ANCHOR)
    assert not exact_misses(c, ref)
    A, f = p.system(edit)
    x = A.solve(f)
    exact = p.check(edit, Trial(c.trial.P, x, QM(A.nrows(), 1)))
    assert exact.lo[:3] == exact.hi[:3] == ref[:3] and exact.moment == ref[3]
    assert all(
        abs(x[i, 0] - c.trial.v[i, 0]) <= c.trial.rho[i, 0] for i in range(A.nrows())
    )
    for bad in (dofs[:-1], [*dofs, dofs[0]]):
        with pytest.raises(ValueError):
            Edit.from_region(part, bad, R)
    with pytest.raises(ValueError):
        p.evaluate(Edit.from_region(part, dofs, R))
    with pytest.raises(ValueError):
        p.check(replace(edit, R=QM(0, len(dofs))), c.trial)
    with pytest.raises(ValueError):
        replace(edit, stress=[QM(5, len(dofs))])
    with pytest.raises(TypeError):
        replace(edit, D=np.eye(len(dofs)))


def test_left_defect_and_exact_row_cancellation():
    p = _empty()
    e = Edit(QM(0, 2), QM([[32, 0], [0, 1]]), QM(2, 1), QM(0, 2))
    # Switching left and right products would reverse these decisions.
    P = QM([[Q(1, 32), Q(1, 16)], [0, 1]])
    good = Trial(P, [0, 0], [0, 0])
    assert p.check(e, good).row_sums == (Q(1, 16), 0)
    with pytest.raises(Uncertified, match="defect"):
        p.check(e, replace(good, P=P.transpose()))
    # Opposite signs in the first defect row. The exact absolute sum is
    # one. A 2^-2000 decrease in the off-diagonal entry makes it admissible.
    delta = Q(1, 2**2000)
    near = QM([[(1 - delta) / 32, 1 - delta], [0, 1]])
    with pytest.raises(Uncertified, match="defect"):
        p.check(e, replace(good, P=near))
    near[0, 1] -= delta
    assert p.check(e, replace(good, P=near)).row_sums == (1 - delta, 0)


def test_exact_external_trial_rescues_an_underflowed_system():
    eps = Q(3, 16)
    p = Port(RationalExterior.prepare(Region({}, []), (), eps=eps))
    tiny = Q(1, 2**1100)
    e = Edit(QM(0, 1), QM([[tiny]]), QM([[tiny]]), QM(0, 1))
    # The default binary64 input system rounds to zero, so no proposal.
    with pytest.raises(Uncertified):
        p.evaluate(e)
    t = p.propose(e, P=[[2**1100]])
    c = p.check(e, t, bits=4)
    assert c.lo == c.hi == (tiny, eps)
    low, high = c.box().binary64()
    assert low[0] == 0 and high[0] == float.fromhex("0x1p-1074")


def test_singular_trace_stabilized_by_local_edit():
    # The lone exterior tetrahedron can move rigidly. A positive local
    # operator on its trace supplies support. Only A must be positive definite.
    vertices = TETS[0]
    coords = {i: COORDS[i] for i in vertices}
    base = Region(coords, [Tet(vertices)])
    cache = RationalExterior.prepare(base, vertices[:3])
    assert cache.old_nullity == 0 and cache.S.det() == 0
    p = Port(cache)
    eye = QM([[int(i == j) for j in range(9)] for i in range(9)])
    load = QM(9, 1, [1, 0, -1] * 3)
    edit = Edit(eye, eye, load, QM(0, 9))
    # The exact solution is a rigid translation. Every stress vanishes.
    answer = p.check(edit, Trial((cache.S + eye).inv(), load, [0] * 9))
    assert answer.lo[0] == answer.hi[0] == 6
    assert answer.moment == EPS**4 and answer.moment_radius == 0


def test_delete_patch_retains_the_free_trace():
    # A reordered copy of T and a permutation R keep the trace free.
    # X empty would instead tie every exterior trace displacement to zero.
    mesh = Mesh(2, 2, 2)
    beam = beam_region(mesh)
    probes = beam_probes(mesh)
    p = Port(RationalExterior.prepare(beam, mesh.trace, probes))
    dofs = p.trace_dofs[::-1]
    R = QM([[int(t == d) for d in dofs] for t in p.trace_dofs])
    removed = Edit.from_region(Region({}, []), dofs, R, observations=({}, {}))
    R[0, len(dofs) - 1] = 0  # Changing the constructor input leaves the edit intact.
    assert removed.R[0, len(dofs) - 1] == 1
    c = p.evaluate(removed)
    assert not exact_misses(c, ExactFull(mesh).solve())
