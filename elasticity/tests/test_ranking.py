"""Selection with mixed inequality constraints, ties and imperfect oracles."""

import itertools
from random import Random

import numpy as np
import pytest

from editbounds.binary import Uncertified
from editbounds.ranking import Limit, feasibility, intersection, minimize
from editbounds.verified import Bounds


def point(a, b):
    return Bounds((a, b), (a, b))


def test_decision_with_strict_minimum():
    data = {
        "cheap": Bounds((1, 5), (5, 8)),
        "over": Bounds((-8, -12), (2, -11)),
        "next": Bounds((3, 4), (4, 6)),
        "loses": Bounds((9, -2), (10, -1)),
    }
    calls = []

    def refine(i):
        calls.append(i)
        return point(2, 8)

    r = minimize(data, 0, [Limit(1, 10, True)], refine)
    assert calls == ["cheap"]
    assert r.unique == "cheap"
    assert r.possible == ("cheap",)
    assert r.skipped == {
        "over": "constraints",
        "next": "objective",
        "loses": "objective",
    }


def test_partial_overlap_and_tie():
    both = {0: point(1, -5), 1: point(1, 5)}
    r = minimize(both, 0, [Limit(1, 5, True)], both.__getitem__)
    assert r.unique is None and r.possible == (0, 1)
    partial = {1: Bounds((1, -8), (10, 3))}
    und = minimize(partial, -2, [Limit(1, 2, True)], partial.__getitem__)
    assert und.incumbent is None and und.unique is None and und.possible == (1,)
    out = minimize(both, 0, [Limit(1, 4, True)], lambda i: pytest.fail(i))
    assert out.possible == () and out.incumbent is None


def test_validation():
    with pytest.raises(ValueError):
        minimize({None: point(2, 5)}, 0, [], lambda i: point(1, 2))
    with pytest.raises(Uncertified):
        minimize({1: point(1, 2)}, 0, [], lambda i: point(2, 2))
    with pytest.raises(ValueError):
        intersection(point(1, 2), Bounds((1, 2, 3), (1, 2, 3)))
    with pytest.raises(ValueError):
        minimize({1: point(1, 2), 2: Bounds((1, 2, 3), (1, 2, 3))}, 0, [], None)
    with pytest.raises(TypeError):
        Limit(0, 3, absolute=1)
    a = 2**53
    assert feasibility(point(a + 1, 0), [Limit(0, np.float64(a))]) == "infeasible"
    assert Limit(np.int8(1), 128, True).status(point(0, np.int8(-128))) == "feasible"


@pytest.mark.parametrize(
    "signed,precise", list(itertools.product((True, False), repeat=2))
)
def test_every_possible_winner_is_retained(signed, precise):
    rng = Random(2143)
    for _ in range(120):
        world, estimates, fine = {}, {}, {}
        cap = rng.randrange(-3, 9)
        for k in range(rng.randrange(1, 32)):
            a, b = rng.randrange(-5, 6), rng.randrange(-9, 10)
            u, v = rng.randrange(0, 7), rng.randrange(0, 5)
            estimates[k] = Bounds((a - u, b - v), (a + u, b + v))
            fine[k] = point(a, b) if precise else Bounds((a - v, b - u), (a + v, b + u))
            if (b if signed else abs(b)) <= cap:
                world[k] = a
        result = minimize(estimates, 0, [Limit(1, cap, not signed)], fine.__getitem__)
        winners = {k for k, a in world.items() if a == min(world.values())}
        assert winners <= set(result.possible)
        assert not winners.intersection(result.skipped)
        if precise:
            assert set(result.possible) == winners
        if result.unique is not None:
            assert winners == {result.unique}
