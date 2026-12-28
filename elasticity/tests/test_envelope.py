"""Endpoints, rank changes and screening in the one-field information model."""

import pytest

from editbounds.binary import Uncertified
from editbounds.envelope import Range, envelope
from editbounds.joint import screen
from editbounds.model import EPS, QM, Q


def diag(*x):
    return QM(
        [[val if i == j else 0 for j in range(len(x))] for i, val in enumerate(x)]
    )


def test_identical_action_outside_reduction():
    e = envelope(diag(2), diag(2), [2], [4], 9, outside=True, probes=[[3]])
    assert e.compliance == Range(9, 9)
    assert e.points == (Range(6, 6),)
    assert e.exterior_factor == 1
    assert e.local_midpoint == (Q(2),)
    lo, hi = e.stress(0, 0, 1)
    assert lo <= EPS <= hi and hi - lo < Q(1, 2**127)


def test_unbounded_work_and_all_signed_alternatives():
    # v=0. H=diag(0,1,0). r=(1,0,0). One uncontrolled scalar sets k.
    # Every t>0 possible and the second coordinate ranges between +/-sqrt(t).
    e = envelope(
        diag(1, 1, 1),
        diag(0, 1, 0),
        [0] * 3,
        [0] * 3,
        0,
        [1, 0, 0],
        [[1, 0, 0], [1, 1, 0], [-1, 1, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0]],
    )
    assert e.compliance == Range(0, None)
    assert e.points == (
        Range(0, None),
        Range(Q(-1, 4), None),
        Range(None, Q(1, 4)),
        Range(None, None),
        Range(None, None),
        Range(0, 0),
    )
    assert e.stress(None, None, None) == (EPS, None)
    assert e.local_midpoint is e.exterior_factor is None


def test_singular_range_compatible_incompatible_and_joint():
    p = diag(1, 1, 1, 1)
    q = diag(1, 1, 1, 0)
    e = envelope(
        p,
        q,
        [1, 0, 0, 0],
        [1, 0, 0, 0],
        1,
        [0, 1, 0, 0],
        [[0, 0, 1, 0], [0, 0, 0, 1], [0, 1, 0, 0]],
    )
    assert e.compliance == Range(1, 2)
    assert e.points == (
        Range(0, 0, Q(1, 4)),
        Range(None, None),
        Range(Q(1, 2), Q(1, 2), Q(1, 4)),
    )
    args = dict(point=0, old_value=0, trial_work=1, limit=Q(-2, 5))
    cut = screen(e, Q(11, 10), **args)
    assert cut.discard and cut.reason == "joint" and cut.weight == Q(16, 9)
    # The tangent and interior targets are conservatively retained.
    assert not screen(e, Q(6, 5), **args).discard
    assert not screen(e, Q(3, 2), **args).discard
    assert screen(e, Q(1), **args).reason == "work"
    assert (
        screen(e, Q(2), point=2, old_value=0, trial_work=1, sign=-1, limit=-2).reason
        == "point"
    )
    with pytest.raises(ValueError):
        screen(e, 2, sign=0, **args)
    with pytest.raises(IndexError):
        screen(e, 2, **{**args, "point": -1})


def test_direct_critical_radicals():
    r = Range(Q(2), Q(2), Q(2))
    low, h = r.interval(bits=40)
    assert (h - 2) ** 2 > 2 and h + low == 4
    assert not r.contains(h) and not r.contains(low)
    assert r.contains(2) and r.contains(h - Q(1, 1 << 40))
    assert Range(Q(0), Q(0), Q(1, 4)).interval(bits=1) == (Q(-1, 2), Q(1, 2))
    assert Range(None, Q(0)).contains(-(1 << 1050))


def test_exact_kernel_modes_and_zero_old_energy():
    e = envelope(diag(1, 0), diag(1, 0), [1, 0], [1, 0], 1, probes=[[0, 1]])
    # An incompatible measurement still vanishes with zero residual.
    assert e.points == (Range(0, 0),)
    assert e.compliance == Range(1, 1)
    assert envelope(QM(0, 0), QM(0, 0), [], [], 1, outside=True).compliance == Range(
        1, 1
    )
    with pytest.raises(Uncertified):
        envelope(diag(1), diag(0), [1], [1], 1)
    with pytest.raises(ValueError):
        envelope(diag(1), diag(2), [1], [3], 1, outside=True)
    with pytest.raises(ValueError):
        envelope(diag(1), diag(2), [3], [1], 3)
    with pytest.raises(ValueError):
        envelope(diag(1), diag(2), [1], [1], 3)
    with pytest.raises(TypeError):
        envelope(diag(1), diag(2), [1], [1], 1, outside=1)


def test_exact_semidefinite_filter():
    p = diag(0, 0)
    for bad in [diag(-1, -1), QM([[1, 2], [2, 1]]), QM([[1, 1], [0, 1]]), QM(2, 3)]:
        with pytest.raises(ValueError):
            envelope(p, bad, [0, 0], [0, 0], 0)
    e = envelope(p, diag(Q(1, 2**500), 0), [0, 0], [0, 0], 0, [1, 0])
    assert e.compliance.right == 2**500


def test_old_action_point_zero_for_punctured_top_example():
    p = diag(1, 0, 1)
    q = diag(1, 1, 0)
    out = envelope(p, q, [1, 0, 0], [1, 0, 0], 1, [0, 1, 0], [[0, 0, 1]])
    assert out.compliance == Range(1, 2)
    assert out.points == (Range(None, None),)
    # Both endpoints of the third coordinate are unbounded, while the
    # upper work endpoint can only have a nonzero third coordinate.
    for c in (-5, 1, 6):
        r = QM([[0, 0, 0], [0, c * c, -c], [0, -c, 1]])
        assert (p + r).det() > 0 and (q + r).det() > 0
        x = (q + r).solve(QM([[1], [1], [0]]))
        assert x.entries() == [1, 1, c]
