"""Independent tensor differentiation, rational solves and residual checks."""

import json
from dataclasses import replace
from random import Random

import numpy as np
import pytest
from flint import arb, ctx
from threadpoolctl import threadpool_limits

from editbounds import Uncertified, gradient
from editbounds.binary import rational
from editbounds.model import EPS, QM, Mesh, Q
from editbounds.patch import PatchAnchor
from editbounds.precision import workprec
from editbounds.quick import _assemble, quick_anchor
from editbounds.reference import ExactFull


@pytest.fixture(scope="module", autouse=True)
def single_thread():
    with threadpool_limits(limits=1):
        yield


def _tensor_truth(m):
    """Differentiate the deviatoric tensor directly, without Voigt matrices."""
    full = ExactFull(m)
    f = QM(m.n, 1)
    for i, t in m.loads().items():
        f[i, 0] = t
    v = full.K.solve(f, algorithm="dixon")
    g = QM(m.n, 1)
    moment = largest = Q(0)
    for ids, G, mu, _ in full.elements:
        u = QM(4, 3, [v[i, 0] if i >= 0 else 0 for i in ids])
        grad = u.transpose() * G
        dev = (grad + grad.transpose()) * mu
        mean = sum(dev[i, i] for i in range(3)) / 3
        for i in range(3):
            dev[i, i] -= mean
        q = Q(3, 2) * sum(a * a for a in dev.entries())
        largest = max(largest, q)
        moment += q * q
        # d(q²/4) = 3 mu q dev : d grad. G contains four shape gradients.
        local = (G * dev) * (3 * mu * q)
        for i, a in zip(ids, local.entries(), strict=True):
            if i >= 0:
                g[i, 0] += a
    y = full.K.solve(g, algorithm="dixon")
    assert full.K * v == f and full.K * y == g
    assert (f.transpose() * y)[0, 0] == (v.transpose() * g)[0, 0] == moment
    return v.entries(), g.entries(), y.entries(), largest


@pytest.mark.parametrize(
    "m,make",
    [(Mesh(2, 2, 2), PatchAnchor.prepare), (Mesh(np.int8(3), 2, 3), quick_anchor)],
)
def test_exact_tensor_and_two_global_solves(m, make):
    anchor = make(m)
    before = ctx.prec
    y, info = gradient.prepare(anchor)
    assert ctx.prec == before
    assert json.loads(json.dumps(info, allow_nan=False)) == info
    assert len(y) == len(anchor.U) == m.n + m.block
    assert all(t == arb(0) for t in y[: m.block])
    v, g, truth, largest = _tensor_truth(m)
    with workprec(400):
        for a, b in zip(y[m.block :], truth, strict=True):
            assert (
                abs(a.mid().fmpq() - b)
                <= a.rad().fmpq()
                <= rational(info["max_radius"])
            )
    assert rational(info["max_radius"]) < Q(1, 10**20)
    assert largest <= rational(info["vm2_max_upper"]) < largest + Q(1, 10**15)

    # Directly reconstruct both residuals, including the large shift needed
    # to preserve *all* D**3-scaled adjoint load digits.
    A, f, _ = _assemble(m)
    factor = gradient._factor(A)
    d = 1 << info["field_bits"]
    fp = [int(i) * d for i in f]
    x, rp, _ = gradient._trial(A, factor, fp, 0)
    primal_error = max(abs(Q(a, d) - b) for a, b in zip(x, v, strict=True))
    assert primal_error <= rational(info["primal_radius"])
    gx, _, _ = gradient._gradient(m, x, 0)
    actual = sum(abs(Q(a, d**3) - b) for a, b in zip(gx, g, strict=True))
    assert actual <= rational(info["gradient_l1_radius"])
    fa = [60 * i for i in gx]
    z, ra, _ = gradient._trial(A, factor, fa, 2 * info["field_bits"])
    for w, scale, load, norm in ((x, 1, fp, rp), (z, d * d, fa, ra)):
        assert type(norm) is int and all(type(i) is int for i in w)
        values = [
            sum(
                int(A.data[j]) * w[A.indices[j]]
                for j in range(A.indptr[i], A.indptr[i + 1])
            )
            for i in range(m.n)
        ]
        assert (
            sum(abs(t - scale * s) for t, s in zip(load, values, strict=True)) == norm
        )


def test_nonlinear_budget_including_vanishing_primal():
    m = Mesh(2, 2, 2)
    rng = Random(186231)
    for power, error in [(0, 1), (209, 1 << 182), (111, 1 << 147)]:
        x = [rng.randrange(1 << power) - ((1 << power) // 2) for _ in range(m.n)]
        g, budget, max_q = gradient._gradient(m, x, error)
        for _ in range(12):
            trial = [a + rng.choice((-error, error)) for a in x]
            actual, zero, q = gradient._gradient(m, trial, 0)
            assert zero == 0 and q <= max_q
            assert sum(abs(a - b) for a, b in zip(g, actual, strict=True)) <= budget


def test_bad_proposals_and_bad_input_fail_closed(monkeypatch):
    anchor = quick_anchor(Mesh(2, 2, 2))
    with pytest.raises(TypeError):
        gradient.prepare(anchor.mesh)
    with pytest.raises(ValueError):
        gradient.prepare(replace(anchor, U=anchor.U[1:]))
    for value in (0.0, np.nan):
        monkeypatch.setattr(
            gradient,
            "cho_solve_banded",
            lambda _, rhs, bad=value: np.full(rhs.shape, bad),
        )
        with pytest.raises(Uncertified):
            gradient.prepare(anchor)


def test_target_beam_and_euler_identity():
    m = Mesh(32, 8, 6)
    anchor = quick_anchor(m)
    y, info = gradient.prepare(anchor)
    assert info["max_radius"] < 1e-4
    assert 0 < info["vm2_max_upper"] < 1
    with workprec(320):
        work = sum(arb(t) * y[m.block + i] for i, t in m.loads().items())
        assert work.overlaps(anchor.base[3] - arb(EPS**4))
        assert all(t.rad().fmpq() <= rational(info["max_radius"]) for t in y)
