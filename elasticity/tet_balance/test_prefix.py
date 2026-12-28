"""Every exact-arithmetic cycle iterate must be an upper certificate."""

from __future__ import annotations

from itertools import pairwise

import pytest

from editbounds.model import COORDS, TETS

from . import Neumann, Region, Tet, Tree
from .prefix import prefixes


@pytest.mark.parametrize(
    "fixed", [(), ((0, 0),), tuple((n, j) for n in range(4) for j in range(3))]
)
def test_steps_monotone_certified(fixed):
    t = Tree(
        Region(
            dict(enumerate(COORDS)),
            [Tet(t) for t in TETS],
            fixed,
            {(4, 0): 1, (0, 0): -1},
        )
    )
    exact = Neumann(t)
    truth = exact.lift().energy
    stages = list(prefixes(t, steps=exact.dimension))
    assert stages[0].lift.energy == t.lift(minimize=True).energy
    assert stages[-1].exact and stages[-1].lift.energy == truth
    assert all(a.lift.energy > b.lift.energy for a, b in pairwise(stages))
    assert len(stages) >= 3
    early = list(prefixes(t, steps=1))
    assert len(early) == 2 and not early[1].exact
    assert truth < early[1].lift.energy < stages[0].lift.energy
    for entry in stages:
        assert entry.lift.verify()


def test_tree_needs_no_step():
    tree = Tree(
        Region(
            dict(enumerate(COORDS)),
            [Tet(t) for t in TETS[1:]],
            loads={(4, 0): 1, (0, 0): -1},
        )
    )
    (answer,) = list(prefixes(tree))
    assert answer.exact and answer.dimension == answer.step == 0
