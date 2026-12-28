"""Small independent checks for the *uncertified* cap timing comparators."""

from dataclasses import replace

import numpy as np
import pytest

from editbounds import Bounds
from editbounds.binary import rational
from editbounds.model import ANCHOR, Design, Fin, Mesh, Q, dofs
from editbounds.reference import BandedFull, ExactFull, moment_array
from scripts.float_trace import (
    Archive,
    FloatTrace,
    Reassembled,
    _contract,
    _distances,
    _errors,
    _exterior,
    _gram,
    _scan,
)


@pytest.mark.parametrize("mesh", (Mesh(2, 2, 2), Mesh(5, 3, 2)))
def test_banded_trace_system(mesh):
    # The load is on the trace for the first mesh and away from it on the second.
    body = BandedFull(mesh)
    K = np.zeros((mesh.n, mesh.n))
    for offset, values in enumerate(body.K):
        j = np.arange(mesh.n - offset)
        K[j, j + offset] = K[j + offset, j] = values[: len(j)]
    t = np.array(dofs(mesh.trace))
    r = np.setdiff1d(np.arange(mesh.n), t)
    (S, b, c0, rows), (field, _, _) = _exterior(mesh)
    assert np.all(field[-1] == 0)
    c, H = field[:-1, 0], field[:-1, 1:]
    np.testing.assert_array_equal(c[t], 0)
    np.testing.assert_array_equal(H[t], np.eye(12))
    np.testing.assert_allclose(K[r] @ c, body.f[r], atol=1e-12)
    np.testing.assert_allclose(K[r] @ H, 0, atol=1e-12)
    np.testing.assert_allclose(K[t] @ H, S, atol=1e-12)
    np.testing.assert_allclose(body.f[t] - K[t] @ c, b, atol=1e-12)
    assert c0 == pytest.approx(body.f @ c, abs=1e-12)
    np.testing.assert_array_equal(rows, field[list(mesh.observations)])


def test_scan_and_gram_match_independent_exterior_contraction():
    rng = np.random.default_rng(17821)
    _, exterior = _exterior(Mesh(3, 3, 2))
    response, gather, grad = exterior
    for center in (np.zeros(12), rng.normal(size=12)):
        gram = _gram(*exterior, center)
        assert gram.shape == (91, 91)
        for x in [center, *rng.normal(size=(8, 12))]:
            u = response @ np.r_[1.0, x]
            expected = moment_array(u[gather], grad, 1.0).sum()
            assert _scan(*exterior, x) == pytest.approx(expected, rel=3e-13)
            assert _contract(gram, center, x) == pytest.approx(expected, rel=3e-12)


def test_cap_topologies_and_exact_full_values():
    mesh = Mesh(2, 2, 2)
    scan = FloatTrace.prepare(mesh, packed=False)
    gram = FloatTrace.prepare(mesh, packed=True)
    full = BandedFull(mesh)
    exact = ExactFull(mesh)
    fins = (Fin(73, 32, 96), Fin(88, 80, 232), Fin(105, 62, 311), Fin(142, 91, 492))
    designs = [ANCHOR, Design(162, (None,) * 4), Design(220, fins)]
    for j in range(4):
        designs.append(
            Design(173 + j, tuple(f if i == j else None for i, f in enumerate(fins)))
        )
    for d in designs:
        truth = list(map(float, exact.solve(d)))
        truth[-1] **= 0.25
        a, b = scan.solve(d), gram.solve(d)
        assert a[:3] == b[:3]
        assert Reassembled(mesh).solve(d) == full.solve(d)
        for values in (a, b, full.solve(d)):
            np.testing.assert_allclose(values, truth, rtol=5e-12, atol=1e-12)
    assert gram.payload_bytes == (144 + 12 + 1 + 26 + 12 + 91 * 91) * 8
    assert FloatTrace.prepare(Mesh(3, 2, 2)).payload_bytes == gram.payload_bytes
    with pytest.raises(TypeError):
        gram.solve(None)


def test_error_limits_and_signed_outputs():
    bounds = Bounds((3, -4, -1, 0), (3, -2, 2, 0))
    values = (2.9, -3.0, 1.0, np.nextafter(0.0, 1.0))
    low, high, relative = _distances(bounds, values)
    for i, value in enumerate(map(rational, values)):
        errors = [abs(value - side[i]) for side in (bounds.lo, bounds.hi)]
        assert rational(low[i]) <= min(errors)
        assert rational(high[i]) >= max(errors)
    assert low[1] == low[2] == 0
    assert rational(low[3]) == Q(1, 2**1074)
    assert relative[2:] == [None, None]
    assert relative[1] == 0.5


def test_comparison_rejects_mismatched_results():
    b = Bounds((1, 1, 1, 1), (1, 1, 1, 1))
    archive = Archive([ANCHOR], [b], [b], [(1.0,) * 4], [(Q(1),) * 4], {})
    row = {
        "i": 0,
        "full": [1.0] * 4,
        "rebuild": [1.0] * 4,
        "scan": [1.0] * 4,
        "gram": [1.0] * 4,
        "scan_moment": 1.0,
        "gram_moment": 1.0,
        "quick": {
            "lo": ["1"] * 4,
            "hi": ["1"] * 4,
            "binary_lo": [1.0] * 4,
            "binary_hi": [1.0] * 4,
        },
    }
    assert _errors([row], archive)["quick_nested"] == 1
    bad = replace(archive, tight=[Bounds((0, 0, 0, 0), (1, 1, 1, 1))])
    with pytest.raises(ArithmeticError, match="nesting"):
        _errors([row], bad)
    row["quick"]["binary_hi"][0] = 2.0
    with pytest.raises(ArithmeticError, match="endpoints"):
        _errors([row], archive)


def test_timing_accounting_and_balanced_order():
    from scripts.float_trace import METHODS, ORDERS, _times

    def measured(us):
        return {"cpu": us * 1000, "wall": us * 2000}

    setup = {method: measured(4) for method in METHODS}
    warm = {method: measured(1) for method in METHODS}
    isolated = {method: measured(6) for method in ("scan", "gram")}
    run = {"setup_ns": setup, "warmup_ns": warm, "isolated_stress_ns": isolated}
    timing = {"common_local": measured(13), "quick": measured(51)}
    timing.update(scan=measured(7), gram=measured(11))
    rows = [{"ns": {method: measured(us) for method in METHODS}} for us in (2, 8)]
    times = _times(rows, run, timing)
    for clock, factor in (("cpu", 1), ("wall", 2)):
        block = times[clock]
        for kind in METHODS:
            assert block[kind]["total_s"] == pytest.approx(14e-6 * factor)
            assert block[kind]["mean_us"] == 5 * factor
        assert block["full"]["cold_s"] == pytest.approx(15e-6 * factor)
        assert block["scan"]["cold_s"] == pytest.approx(35e-6 * factor)
        assert block["gram"]["cold_s"] == pytest.approx(39e-6 * factor)
        assert block["quick"]["cold_s"] == pytest.approx(66e-6 * factor)
        assert block["scan"]["isolated_stress_mean_us"] == 3 * factor

    for rep in range(3):
        cycle = [ORDERS[(37 * i + 11 * rep) % len(ORDERS)] for i in range(len(ORDERS))]
        assert len(set(cycle)) == 120
        for position in range(len(METHODS)):
            column = [order[position] for order in cycle]
            assert all(column.count(method) == 24 for method in METHODS)
