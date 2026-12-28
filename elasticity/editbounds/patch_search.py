"""Interval search with several local refinement levels and no global fallback."""

from __future__ import annotations

from dataclasses import dataclass
from heapq import heapify, heappop, heappush
from operator import index

from .binary import Uncertified
from .expanding import Expanding
from .ranking import feasibility


@dataclass(frozen=True)
class Search:
    incumbent: int | None
    possible: tuple[int, ...]
    boxes: dict
    visits: tuple

    @property
    def unique(self):
        if self.incumbent is not None and self.possible == (self.incumbent,):
            return self.incumbent
        return None


def screen(problem: Expanding):
    """First-stage boxes for all cuts, with an exact reset after each cube."""
    problem._require_intact()
    boxes = {}
    for j in range(problem.mesh.nc):
        try:
            for k in range(6):
                boxes[6 * j + k] = problem.screen.set_cell(j, k)
        finally:
            current = problem.screen.set_cell(j, None)
        if current != problem.intact:
            raise Uncertified("restoration failed")
    return boxes


def select(boxes, levels, limits, oracle):
    """Minimize component 3 over the initial boxes under component limits.

    oracle(i,side) gives a Refinement of work and stress for the SAME
    model. Inconsistent enclosures or solver failure abort the decision.
    If the budget is exhausted, all still possible minimizers are returned.
    """
    boxes = dict(boxes)
    levels = tuple(map(index, levels))
    limits = tuple(limits)
    visits = []
    if None in boxes:
        raise ValueError("use integer candidate IDs")
    incumbent = None

    def eligible(i):
        nonlocal incumbent
        b = boxes[i]
        if len(b.lo) != 4:
            raise ValueError("expected four readings")
        s = feasibility(b, limits)
        if s == "feasible" and (incumbent is None or b.hi[3] < boxes[incumbent].hi[3]):
            incumbent = i
        return s != "infeasible"

    queue = [(b.lo[3], i, 0) for i, b in boxes.items() if eligible(i)]
    heapify(queue)
    while queue:
        lo, i, k = heappop(queue)
        if incumbent is not None and lo > boxes[incumbent].hi[3]:
            break
        if i == incumbent and (not queue or queue[0][0] > boxes[incumbent].hi[3]):
            # Other exhausted candidates still take part in the final test.
            # If they overlap, sharpening this incumbent could help.
            if all(
                j == i
                or b.lo[3] > boxes[i].hi[3]
                or feasibility(b, limits) == "infeasible"
                for j, b in boxes.items()
            ):
                break
        if k == len(levels):
            continue
        item = oracle(i, levels[k])
        if item.cut != i or item.side != levels[k]:
            raise Uncertified("refiner returned a different design or patch size")
        boxes[i] = item.intersect(boxes[i])
        visits.append(item)
        if eligible(i):
            heappush(queue, (boxes[i].lo[3], i, k + 1))
        elif i == incumbent:
            raise Uncertified("inconsistent feasible incumbent")
    possible = tuple(
        i
        for i, b in boxes.items()
        if (incumbent is None or b.lo[3] <= boxes[incumbent].hi[3])
        and feasibility(b, limits) != "infeasible"
    )
    return Search(incumbent, possible, boxes, tuple(visits))


def minimize_stress(problem: Expanding, limits=(), sides=(2, 3, 4)):
    """Try an all-local search. Require a non-None result.unique to claim a winner."""
    return select(screen(problem), sides, limits, problem.refine)
