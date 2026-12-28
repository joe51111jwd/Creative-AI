"""Certified joint rejection from a work interval and a signed point reading.

The input to this routine is the *unrounded* Range data from envelope().
All thresholds and both old-field evaluations must be exact or rigorously
replaced before using this helper. See LocalEdit.Joint.screen.
"""

from __future__ import annotations

from dataclasses import dataclass
from operator import index

from .binary import rational
from .envelope import Envelope
from .model import Q


@dataclass(frozen=True)
class Decision:
    reason: str
    weight: Q | None = None

    @property
    def discard(self):
        return self.reason != "retain"


def screen(prediction: Envelope, best, *, point, old_value, trial_work, limit, sign=1):
    """Minimize compliance under sign * point <= limit.

    best is a certified feasible upper work bound. old_value is this probe
    evaluated on the OLD solution, without sign. trial_work = F_new^T v_old
    includes the actual load change. Both are available from local data.
    A rejected candidate cannot strictly improve the incumbent. Passing the
    test leaves the question open.
    """
    j = index(point)
    if not 0 <= j < len(prediction.points):
        raise IndexError("invalid observation number")
    sign = index(sign)
    if sign not in (-1, 1):
        raise ValueError("sign must be -1 or 1")
    limit, best, old, trial = map(rational, (limit, best, old_value, trial_work))
    work = prediction.compliance
    g = prediction.points[j]
    if work.left >= best:
        return Decision("work")
    lower = g.left if sign == 1 else (-g.right if g.right is not None else None)
    if lower is not None and lower > limit and (lower - limit) ** 2 > g.radius2:
        return Decision("point", Q(0))
    # The coupled test below uses the finite ellipse only.
    if work.right is None or g.left is None or g.right is None or best >= work.right:
        return Decision("retain")
    if work.left and not trial:
        raise ValueError("trial work cannot vanish for a positive work floor")
    base = sign * old * work.left / trial if trial else Q(0)
    a = work.right - work.left
    b = 4 * g.radius2 / a
    h = 2 * (sign * g.left - base)
    if a * b < h * h:
        raise ValueError("inconsistent old field, trial work or point")
    t = best - work.left
    z = limit - base
    m = h - 2 * z
    n = a - 2 * t
    # The squared separation margin is concave in the nonnegative weight.
    # For 0<t<a its vertex provides the only additional witness needed.
    lmb = (m * n - a * h) / (4 * t * (a - t))
    if lmb > 0:
        margin = m + lmb * n
        if margin > 0 and margin**2 > a * (b + 2 * lmb * h + lmb**2 * a):
            return Decision("joint", lmb)
    return Decision("retain")
