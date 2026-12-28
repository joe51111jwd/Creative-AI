"""Whole-family pruning and selection of a reanalysis budget."""

from itertools import product

import numpy as np
import pytest
from flint import fmpq as Q

from editbounds import Bounds, Uncertified
from editbounds.decision import Policy
from editbounds.family import OneOfSix, energy_budget, work_floor
from editbounds.model import Mesh
from editbounds.patch import Ledger, PatchAnchor
from editbounds.reference import ExactFull


def test_budget_and_negative_work():
    energies = (Q(2), Q(11), Q(7), Q(3))
    costs = (Q(1), Q(3), Q(2), Q(2))
    # Continuous fractions include the optimum x=(0,1,1/2,0).
    for price in [0, 1, "7/2", Q(4), 11]:
        limit = energy_budget(3, energies, costs, 4, price)
        for f in product([0, Q(1, 2), Q(1)], repeat=4):
            if sum(a * b for a, b in zip(costs, f, strict=True)) <= 4:
                assert 3 + sum(a * b for a, b in zip(energies, f, strict=True)) <= limit
    assert energy_budget(3, energies, costs, 4, "7/2") == Q(35, 2)
    assert work_floor(-3, -2, 8) == work_floor(2, 3, 8) == Q(1, 2)
    assert work_floor(-4, 3, 4) == 0
    with pytest.raises(Uncertified):
        work_floor(1, 2, 0)
    with pytest.raises(ValueError):
        work_floor(2, 1, 1)
    with pytest.raises(ValueError):
        energy_budget(1, [1], [2], 4, -1)
    with pytest.raises(ValueError):
        energy_budget(1, [1, 2], [2], 4, 3)


def test_exact_descendant_minima():
    mesh = Mesh(2, 2, 2)
    anchor = PatchAnchor.prepare(mesh)
    ref = ExactFull(mesh)
    family = OneOfSix.prepare(anchor, [np.int8(0), np.uint8(7)])
    vals = {}
    for a, b in product(range(6), repeat=2):
        c = ref.solve(holes=(a, 42 + b))[0]
        vals[a, b] = c
        assert family.floor(()) <= family.floor((a,)) <= family.floor((a, b)) <= c

    def evaluate(holes):
        a, b = holes
        c = vals[a, b - 42]
        return Bounds((c, Q(0)), (c, Q(0)))

    w, b, cuts, visited, rivals = family.search(evaluate)
    assert vals[w] == min(vals.values()) == b.lo[0]
    assert not rivals
    assert len(visited) + sum(6 ** (2 - len(p)) for p in cuts) == 36
    for p, (lower, incumbent, high) in cuts.items():
        assert all(
            v >= lower >= high >= vals[incumbent]
            for d, v in vals.items()
            if d[: len(p)] == p
        )
    with pytest.raises(ValueError):
        OneOfSix.prepare(anchor, [1, 1])
    for p in [(0, 1, 2), (6,), (-1,)]:
        with pytest.raises(ValueError):
            family.floor(p)


def test_typed_counters_do_not_wrap_at_element_128():
    mesh = Mesh(np.int8(5), np.int8(3), np.int8(2))
    a = PatchAnchor.prepare(mesh)
    ledger = Ledger(a)
    b = ledger.set_cell(np.int8(29), np.int8(0))
    assert ledger.holes() == (174,)
    assert b == Ledger(a).set_cell(29, 0)
    c = OneOfSix.prepare(a, [np.int8(29)])
    assert c.floor((np.int8(0),)) <= ExactFull(mesh).solve(holes=(174,))[0]


def test_policy_with_sign_change_and_guard():
    policy = Policy((0, 0, 0), relative=1)
    b = Bounds((Q(4), Q(-1), Q(1)), (Q(4), Q(1), Q(1)))
    assert policy.too_wide(b)
    assert policy.action(b, stress_limit=Q(1, 2)) == "discard"
    assert policy.action(b) == "resolve"

    def invalid():
        raise Uncertified("no verified enclosure")

    assert policy.inspect(invalid) == ("resolve", None)
