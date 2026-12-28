"""Transactional correctness under actual solves, hard boundaries and failures."""

from dataclasses import replace

import pytest

from editbounds import Bounds, Green, Uncertified
from editbounds.model import Mesh, Q
from editbounds.patch import Ledger
from editbounds.reference import ExactFull, exact_misses
from editbounds.stream import Stream, _edit, _exact_box, swapped
from scripts import stream_test as study

SMALL = Mesh(2, 2, 2)


def _failure(*args, **kwargs):
    raise Uncertified("deliberate failed certificate")


def test_startup_and_illegal_swaps():
    # First state violates the cap. All draws must satisfy the same volume.
    limit = Q(9, 10)
    s = Stream(SMALL, [(47,), (3,)], limit, projected=False)
    assert len(s.startup) == 2 and s.holes == (3,)
    head = s._head
    for a, b in [(3, 3), (0, 8), (3, -1), (3, 48)]:
        with pytest.raises(ValueError):
            s.step(a, b)
        assert s._head is head
    with pytest.raises(ValueError):
        swapped(SMALL, (1, 8), 8, 2)
    with pytest.raises(ValueError):
        Stream(SMALL, [(47,), (3, 6)], limit)
    with pytest.raises(ValueError):
        Stream(SMALL, [()], limit)
    with pytest.raises(ValueError):
        Stream(SMALL, [(2, 3)], limit)
    with pytest.raises(Uncertified):
        Stream(SMALL, [(47,)], limit)
    with pytest.raises(ValueError):
        Stream(SMALL, [(47,)], -1)


def test_true_tie_with_identical_active_element_contributions():
    # Two permutations on the clamped face have identical reduced responses.
    s = Stream(SMALL, [(3,)], 1, bins=1)
    old = s._head
    d = s.step(3, 5)
    assert (d.stage, d.action, d.reason) == ("exact", "discard", "tie")
    assert d.probes[-1].truth == s.startup[0][1]
    assert s._head is old
    assert s._head.ledger.holes() == (3,)


def test_lower_compliance_infeasible_and_stress_equality():
    limit = Q(8226, 10000)
    s = Stream(SMALL, [(6,)], limit, bins=1)
    prior = s._head
    d = s.step(6, 30)
    y = ExactFull(SMALL).solve(holes=(30,))
    assert y[0] < s.incumbent.lo[0] and y[-1] > limit**4
    assert (d.stage, d.action, d.reason) == ("green", "discard", "stress")
    assert d.probes[-1].box.lo[-1] > limit
    assert prior is s._head
    box = _exact_box((*y[:3], limit**4), limit)
    assert box.hi[-1] == limit


@pytest.mark.parametrize("origin,target", [(47, 6), (2, 4)])
def test_commit_and_rollback_on_real_swaps(origin, target):
    s = Stream(SMALL, [(origin,)], 1, bins=1)
    old = s._head
    move = s.step(origin, target)
    assert move.stage == "green" and move.action == "update"
    assert old.ledger.holes() == (origin,) and s.holes == (target,)
    current = s._head
    ledger = current.ledger
    rebuilt = _edit(s.anchor, None, s.holes)
    assert ledger.active == rebuilt.active and ledger.total == rebuilt.total
    y = ExactFull(SMALL).solve(holes=s.holes)
    assert not exact_misses(current.box, y)
    assert not exact_misses(ledger.bounds(), y)
    for _ in range(3):
        d = s.step(target, origin)
        assert d.action == "discard" and d.reason == "worse"
        assert s._head is current
        assert ledger.active == rebuilt.active and ledger.total == rebuilt.total


def test_empty_certificates_and_failed_exact_call_are_safe(monkeypatch):
    s = Stream(SMALL, [(47,)], 1, bins=1)
    head = s._head
    monkeypatch.setattr(Ledger, "bounds", _failure)
    monkeypatch.setattr(Green, "evaluate", _failure)
    with monkeypatch.context() as patch:
        patch.setattr(s.full, "solve", _failure)
        d = s.step(47, 6)
        assert d.action == "undecided" and d.reason == "exact_failure"
        assert s._head is head
    d = s.step(47, 6)
    assert d.action == "update" and d.stage == "exact"
    assert [q.name for q in d.probes] == ["ledger", "green", "exact"]
    assert s.holes == (6,) and s._head.ledger.holes() == (6,)


def test_exact_parent_refinement_and_transaction_identity(monkeypatch):
    s = Stream(SMALL, [(6,)], 1, projected=False)
    monkeypatch.setattr(Ledger, "bounds", _failure)
    b = s.incumbent
    wide = Bounds((0, *b.lo[1:]), (1, *b.hi[1:]))
    prior = s._head = replace(s._head, box=wide)
    d = s.step(6, 47)
    assert d.stage == "parent" and d.reason == "worse"
    assert s._head is prior
    solve = s.full.solve

    def parent_failure(holes):
        if holes == (6,):
            raise ArithmeticError("parent unavailable")
        return solve(holes=holes)

    with monkeypatch.context() as patch:
        patch.setattr(s.full, "solve", parent_failure)
        d = s.step(6, 30)
        assert d.action == "undecided" and s._head is prior
    d = s.step(6, 30)
    assert d.stage == "parent" and d.action == "update"
    assert s._head is not prior and s.holes == (30,)


def test_unavailable_stage_rebuilds_ledger_later(monkeypatch):
    s = Stream(SMALL, [(47,)], 1, projected=False)
    with monkeypatch.context() as patch:
        patch.setattr(Ledger, "set_cell", _failure)
        assert s.step(47, 6).action == "update"
        assert s._head.ledger is None
    assert s.step(6, 30).action == "update"
    assert s._head.ledger.holes() == (30,)


def test_deterministic_moves_without_replacement():
    gen = study._Moves()
    start = next(study._starts())
    moves = {gen.draw(start) for _ in range(1096)}
    assert len(moves) == 1096
    assert len({swapped(study.MESH, start, *move) for move in moves}) == 1096
    with pytest.raises(RuntimeError):
        gen.draw(start)


def test_study_reconstructs_all_decisions_and_detects_bad_boxes(monkeypatch):
    for name, value in (("MESH", SMALL), ("BINS", 1), ("CAP", Q(1)), ("BUDGET", 2)):
        monkeypatch.setattr(study, name, value)
    count = 8
    runs = {mode: study._policy(mode, count)[1] for mode in study.MODES}
    starts, refs, _, _ = study._control(count)
    setup = [(h, study._text(y)) for h, y in starts]
    rows = [
        {
            "i": i,
            "candidate": h,
            "truth": study._text(y),
            **{m: runs[m][i] for m in runs},
        }
        for i, (h, y) in enumerate(refs)
    ]
    result = study._score(rows, setup)
    assert not result["errors"] and result["stats"]["projected"]["updates"] >= 1
    broken = rows[0]["projected"]["probes"][0]
    broken["lo"][0] = broken["hi"][0] = "99"
    assert any("miss" in e for e in study._score(rows, setup)["errors"])
