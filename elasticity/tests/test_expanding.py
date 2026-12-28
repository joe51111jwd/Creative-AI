"""Single-cut patch guarantees, a stale-state regression and strict pruning."""

from random import Random

import numpy as np
import pytest

from editbounds.binary import Uncertified
from editbounds.expanding import Expanding, Refinement, _block, _moment, _system
from editbounds.model import Mesh, Q
from editbounds.patch_search import minimize_stress, screen, select
from editbounds.ranking import Limit
from editbounds.reference import ExactFull, exact_misses
from editbounds.verified import Bounds


@pytest.fixture(scope="module")
def beam():
    mesh = Mesh(3, 2, 2)
    return Expanding.prepare(mesh), ExactFull(mesh)


@pytest.mark.parametrize(("prior", "new"), [(42, 40), (31, 29), (0, 71)])
def test_dirty_screen_refuses_before_mutating(beam, prior, new):
    problem, full = beam
    prev = problem.screen.set_cell(*divmod(prior, 6))
    try:
        for fn in (
            lambda: problem.bounds(new, 2),
            lambda: problem.coarse(new),
            lambda: screen(problem),
        ):
            with pytest.raises(Uncertified):
                fn()
            assert (
                problem.screen.holes() == (prior,) and problem.screen.bounds() == prev
            )
    finally:
        assert problem.screen.set_cell(prior // 6, None) == problem.intact
    assert not exact_misses(problem.bounds(new, 2), full.solve(holes=(new,)))


def test_entire_small_beam_against_fresh_solves(beam):
    problem, full = beam
    values = {}
    first = screen(problem)
    for i, box in first.items():
        assert problem.coarse(i) == box
        improved = problem.refine(np.int8(i), np.int8(2)).intersect(box)
        assert improved.lo[1:3] == box.lo[1:3] and improved.hi[1:3] == box.hi[1:3]
        assert all(
            x <= a <= b <= y
            for x, a, b, y in zip(box.lo, improved.lo, improved.hi, box.hi, strict=True)
        )
        values[i] = full.solve(holes=(i,))
        assert not exact_misses(improved, values[i])
        assert not exact_misses(Bounds(*improved.binary64()), values[i])
    result = minimize_stress(problem, sides=(2,))
    exact = min(row[3] for row in values.values())
    winners = {i for i, row in values.items() if row[3] == exact}
    assert winners.issubset(result.possible)
    assert problem.screen.bounds() == problem.intact


def test_reject_bad_edits(beam):
    problem, _ = beam
    for cut in (-1, 72):
        with pytest.raises(IndexError):
            problem.bounds(cut, 2)
    for w in [1, 3]:
        with pytest.raises(ValueError):
            problem.bounds(25, w)
    with pytest.raises(TypeError):
        problem.refine(2.0, 2)
    assert problem.screen.bounds() == problem.intact


def test_exact_polynomial_derivative_and_limb_product():
    rng = Random(47123)
    block = _block(2)
    patch = _system(2, 13, (False, True, False), (False, False, True))
    n = patch.K.shape[0]
    x = np.array([rng.randrange(-(2**158), 2**158) for _ in range(n)], dtype=object)
    y = np.array([rng.randrange(-30, 30) for _ in range(n)], dtype=object)
    assert (patch.apply(x) == patch.K.toarray().astype(object) @ x).all()
    for hole in (None, 13):
        m = _moment(block, x, 0, hole)
        # Centered five-point stencil, exact for a fourth-degree polynomial.
        d, e, f, g = (_moment(block, x + k * y, 0, hole).value for k in (-2, -1, 1, 2))
        assert d - 8 * e + 8 * f - g == 48 * (m.gradient @ y)
        assert m.grad_error == m.value_error == 0


def test_ties_and_overlap_are_retained():
    def unused(*args):
        pytest.fail(str(args))

    box = Bounds((0, 0, 0, 2), (1, 0, 0, 2))
    assert select({2: box, 4: box}, (), (), unused).possible == (2, 4)
    assert select({2: box}, (), (Limit(0, Q(1, 2)),), unused).unique is None
    assert not select({2: box}, (), (Limit(0, -1),), unused).possible
    with pytest.raises(ValueError):
        select({None: box}, (), (), unused)
    with pytest.raises(ValueError):
        select({2: Bounds((0, 0), (0, 1))}, (), (), unused)


def test_general_refinement_rule_preserves_every_minimum():
    rng = Random(2320201)
    for _ in range(250):
        supply = {}
        truth = {}
        proposals = {}
        for i in range(rng.randrange(1, 33)):
            c, s = rng.randrange(0, 12), rng.randrange(0, 8)
            u = rng.randrange(-2, 5)
            if c <= 7 and abs(u) <= 3:
                truth[i] = s
            proposals[i] = Bounds((c - 2, u, 0, s - 2), (c + 2, u, 0, s + 2))
            for w in (2, 3):
                r = rng.randrange(0, 4 - w + 1)
                supply[i, w] = Refinement(
                    i, w, (c - r, c + r), (s - r, s + r), 0, 0, 0, 0, (0, 0), 0
                )
        res = select(
            proposals,
            (2, 3),
            (Limit(0, 7), Limit(1, 3, True)),
            lambda i, w: supply[i, w],
        )
        assert len(res.visits) <= 2 * len(proposals)
        winners = {i for i, s in truth.items() if s == min(truth.values())}
        assert winners.issubset(res.possible)
        if res.unique is not None:
            assert winners == {res.unique}
