"""Explicit reanalysis policy. Read the signed boxes before testing a threshold."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

from .general import rational
from .verified import Bounds, Uncertified


@dataclass(frozen=True)
class Policy:
    """Absolute tolerance per output and a common nonnegative relative tolerance."""

    absolute: tuple
    relative: object = 0

    def too_wide(self, b: Bounds) -> bool:
        if len(self.absolute) != len(b.lo):
            raise ValueError("specify the tolerance of every output")
        rel = rational(self.relative)
        a = tuple(map(rational, self.absolute))
        if min(*a, rel) < 0:
            raise ValueError("negative tolerance")
        # The smaller endpoint magnitude, or zero on a sign crossing, makes
        # the relative part conservative for every value in the box.
        for lo, hi, tol in zip(b.lo, b.hi, a, strict=True):
            scale = 0 if lo <= 0 <= hi else min(abs(lo), abs(hi))
            if hi - lo > tol + rel * scale:
                return True
        return False

    def action(
        self,
        candidate: Bounds | None,
        incumbent: Bounds | None = None,
        *,
        stress_limit=None,
        require_verdict=False,
    ) -> Literal["discard", "resolve", "update", "retain"]:
        """Prune only when proven. A None candidate means certification failed."""
        if candidate is None:
            return "resolve"
        limit = None if stress_limit is None else rational(stress_limit)
        if incumbent is not None:
            if candidate.discard(incumbent, stress_limit=limit):
                return "discard"
        elif limit is not None and candidate.lo[-1] > limit:
            return "discard"
        if self.too_wide(candidate):
            return "resolve"
        feasible = limit is None or candidate.hi[-1] <= limit
        if feasible and (incumbent is None or candidate.hi[0] < incumbent.lo[0]):
            return "update"
        return "resolve" if require_verdict else "retain"

    def inspect(
        self, evaluate, *args, incumbent=None, stress_limit=None, require_verdict=False
    ):
        """Use a verified full solve or a model-validity check on a 'resolve' result."""
        try:
            candidate = evaluate(*args)
        except Uncertified:
            return "resolve", None
        return self.action(
            candidate,
            incumbent,
            stress_limit=stress_limit,
            require_verdict=require_verdict,
        ), candidate
