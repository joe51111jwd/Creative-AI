"""Reversible stress derivative certificates, compared to full rational solves."""

from random import Random

import numpy as np
import pytest

from editbounds.model import QM, TETS, UNIT, Mesh, Q, dofs, vm2
from editbounds.patch import Ledger, dispersed_chain
from editbounds.reference import ExactFull, exact_misses
from editbounds.taylor import TaylorLedger, _forms


def test_local_quadratic_is_the_right_stress():
    rng = Random(470601)
    a, _ = _forms()
    for _ in range(15):
        v = QM(24, 1, [Q(rng.randrange(-25, 25), 7) for _ in range(24)])
        for t, k, q in zip(TETS, UNIT, a, strict=True):
            cell = QM(12, 1, [v[i, 0] for i in dofs(t)])
            assert vm2((k.stress * cell).entries()) == (v.transpose() * q * v)[0, 0]


@pytest.mark.parametrize("bits", [80, 160])
def test_updates_vs_global_and_nested(bits):
    m = Mesh(3, 2, 2)
    full = ExactFull(m)
    ledger = TaylorLedger.prepare(m, bits=bits)
    base = Ledger(ledger.anchor.original)
    empty = ledger.bounds()
    better = 0
    for j, k in dispersed_chain(m, 48, 94031, limit=12):
        # Test a whole cube cluster and even fully perforated beams.
        a = ledger.set_cell(np.int8(j), np.int8(k) if k is not None else None)
        b = base.set_cell(j, k)
        assert ledger.holes() == base.holes()
        assert a.lo[:3] == b.lo[:3] and a.hi[:3] == b.hi[:3]
        assert b.lo[3] <= a.lo[3] <= a.hi[3] <= b.hi[3]
        better += int(a.lo[3] > b.lo[3] or a.hi[3] < b.hi[3])
        assert not exact_misses(a, full.solve(holes=ledger.holes()))
        assert a == ledger.bounds()
    assert better > 5
    assert ledger.bounds() == empty and ledger.holes() == ()


def test_replacement_and_failure_are_atomic():
    m = Mesh(2, 2, 2)
    ledger = TaylorLedger.prepare(m)
    other = TaylorLedger(ledger.anchor, ledger.diagnostics)
    ledger.set_cell(5, 3)
    ledger.set_cell(6, 4)
    a = ledger.set_cell(5, 2)
    other.set_cell(5, 2)
    assert a == other.set_cell(6, 4)
    assert not exact_misses(a, ExactFull(m).solve(holes=(32, 40)))
    for cell, k in [(5, -1), (5, 6), (-1, 4), (8, 0)]:
        with pytest.raises(IndexError):
            ledger.set_cell(cell, k)
        assert ledger.bounds() == a
    assert ledger.holes() == (32, 40)


def test_clamp_single_holes_and_unclamped_readings():
    m = Mesh(2, 2, 2)
    ledger = TaylorLedger.prepare(m)
    empty = ledger.bounds()
    ref = ExactFull(m)
    for i in range(m.nc):
        for k in range(6):
            b = ledger.set_cell(i, k)
            assert not exact_misses(b, ref.solve(holes=(6 * i + k,)))
        assert ledger.set_cell(i, None) == empty


def test_sign_indefinite_moment_floor_at_low_precision():
    # A nonnegative range followed by two floating square roots can straddle
    # zero again after the first rounding. A signed floor can use zero directly.
    m = Mesh(2, 2, 2)
    ledger = TaylorLedger.prepare(m, bits=16)
    for i, k in enumerate((1, 0, 0, 3, 4, 4, 4, 1)):
        ledger.set_cell(i, k)
    b = ledger.set_cell(6, 5)
    assert ledger.holes() == (1, 6, 12, 21, 28, 34, 41, 43)
    assert not exact_misses(b, ExactFull(m).solve(holes=ledger.holes()))
