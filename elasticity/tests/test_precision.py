"""Deterministic interleavings for precision ownership and local edit snapshots."""

from concurrent.futures import ThreadPoolExecutor
from itertools import product
from threading import Event

from flint import ctx
from flint import fmpq as Q
from flint import fmpq_mat as QM

from editbounds import Green, Region, Tet, green, precision
from editbounds.port import Edit, Port, Trial
from editbounds.singular import RationalExterior

TIMEOUT = 10
FREE = (3, 2)


def supported_tet():
    xyz = dict(enumerate([(0, 0, 0), (1, 0, 0), (0, 1, 0), (0, 0, 1)]))
    fixed = set(product(xyz, range(3))) - {FREE}
    return Region(xyz, [Tet(tuple(xyz))], fixed, {FREE: 1})


def test_overlapping_green_calls_preserve_precision(monkeypatch):
    """Force contention without waiting for a second lock owner inside the first."""
    original = ctx.prec
    high, low = [Green.prepare(supported_tet(), bits=b) for b in (200, 80)]
    patch = Region({}, (), loads={FREE: Q(1, 7)})
    expected = [g.evaluate(patch=patch) for g in (high, low)]
    inside, attempted = Event(), Event()
    lock, solve = precision._lock, green.solve
    contended, observed = [], []

    class LockProbe:
        def __enter__(self):
            # Signal the attempt BEFORE blocking, so the first solve can finish.
            acquired = lock.acquire(blocking=False)
            if inside.is_set() and not attempted.is_set():
                contended.append(not acquired)
                attempted.set()
            if not acquired:
                assert lock.acquire(timeout=TIMEOUT), "precision lock was never released"
            return self

        def __exit__(self, *exc):
            lock.release()

    def observed_solve(matrix, load):
        observed.append(ctx.prec)
        if not inside.is_set():
            with precision.workprec(112):
                assert ctx.prec == 112, "same-thread nested precision did not take effect"
            inside.set()
            assert attempted.wait(TIMEOUT), "second Green solve did not attempt the lock"
            assert ctx.prec == 200, "first solve lost its requested precision"
        return solve(matrix, load)

    monkeypatch.setattr(precision, "_lock", LockProbe())
    monkeypatch.setattr(green, "solve", observed_solve)
    with ThreadPoolExecutor(max_workers=2) as pool:
        first = pool.submit(high.evaluate, patch=patch)
        assert inside.wait(TIMEOUT), "first Green solve never reached the local system"
        second = pool.submit(low.evaluate, patch=patch)
        actual = [f.result(timeout=2 * TIMEOUT) for f in (first, second)]
    assert contended == [True], "the second call bypassed precision ownership"
    assert observed == [200, 80], "local systems used the wrong working precision"
    assert ctx.prec == original, "a Green evaluation leaked process-wide Arb precision"
    assert actual == expected, "overlapping read-only queries differ from serial results"


def test_port_check_uses_one_transfer_snapshot(monkeypatch):
    """Force a write between system assembly and output evaluation.

    Concurrent mutation is outside the API contract. This regression checks
    that a single check nevertheless uses the same transfer at both stages.
    """
    port = Port(RationalExterior.prepare(supported_tet(), [3], [{FREE: 1}]))
    edit = Edit(QM([[1]]), QM([[1]]), QM([[0]]), QM([[0]]))
    third = Q(1, 3)
    trial = Trial(QM([[2 * third]]), QM([[2 * third]]), QM([[0]]))
    expected = port.check(edit, trial).box()
    assert expected.lo[:2] == expected.hi[:2] == (2 * third, 2 * third)
    assembled, changed = Event(), Event()
    system = Port.system

    def paused_system(self, local):
        result = system(self, local)
        assembled.set()
        assert changed.wait(TIMEOUT), "transfer write never completed"
        return result

    with monkeypatch.context() as patch, ThreadPoolExecutor(max_workers=1) as pool:
        patch.setattr(Port, "system", paused_system)
        pending = pool.submit(port.check, edit, trial)
        try:
            assert assembled.wait(TIMEOUT), "port system was never assembled"
            edit.R[0, 0] = 2
        finally:
            changed.set()
        actual = pending.result(timeout=TIMEOUT).box()
    assert actual == expected, "the port combined two different transfers in one certificate"
    changed_trial = Trial(QM([[third]]), trial.v, trial.rho)
    fresh = port.check(edit, changed_trial).box()
    assert fresh.lo[:2] == fresh.hi[:2] == (4 * third, 4 * third)
