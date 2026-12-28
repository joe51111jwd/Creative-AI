"""Safe finite-set selection by interval bounds and selective reanalysis."""

from __future__ import annotations

from dataclasses import dataclass
from operator import index

from .binary import Uncertified, rational
from .verified import Bounds


@dataclass(frozen=True, slots=True)
class Limit:
    """Require a signed output, or its absolute value, to be at most cap."""

    component: int
    cap: object
    absolute: bool = False

    def __post_init__(self):
        object.__setattr__(self, "component", index(self.component))
        object.__setattr__(self, "cap", rational(self.cap))
        if type(self.absolute) is not bool:
            raise TypeError("absolute must be a bool")

    def status(self, box: Bounds):
        i = self.component
        lo, hi = box.lo[i], box.hi[i]
        if self.absolute:
            lo, hi = max(0, lo, -hi), max(abs(lo), abs(hi))
        if lo > self.cap:
            return "infeasible"
        return "feasible" if hi <= self.cap else "unknown"


def feasibility(box, limits):
    status = "feasible"
    for limit in limits:
        s = limit.status(box)
        if s == "infeasible":
            return s
        if s == "unknown":
            status = s
    return status


def intersection(a: Bounds, b: Bounds) -> Bounds:
    return Bounds(
        tuple(max(x, y) for x, y in zip(a.lo, b.lo, strict=True)),
        tuple(min(x, y) for x, y in zip(a.hi, b.hi, strict=True)),
    )


@dataclass(frozen=True, slots=True)
class Candidates:
    """The surviving IDs include every possible minimizer, including ties."""

    incumbent: object | None
    possible: tuple
    boxes: dict
    resolved: tuple
    skipped: dict

    @property
    def unique(self):
        if self.incumbent is not None and self.possible == (self.incumbent,):
            return self.incumbent
        return None


def minimize(proposals, objective, limits, refiner):
    """Select the minimum of one component under signed or absolute limits.

    Supply a dictionary of distinct non-None IDs and certified Bounds, plus
    a refining oracle for the SAME problem at each ID. An oracle failure must
    raise an exception. It may return a wider valid box. Only strict separation
    permits exclusion so that all true ties are retained. There is at most one
    oracle call per design. A nonempty possible set without a unique outcome
    indicates a tie or unresolved overlap and may need a more precise oracle.
    """
    if None in proposals:
        raise ValueError("None is reserved for an absent incumbent")
    limits = tuple(limits)
    objective = index(objective)
    boxes = dict(proposals)
    if len({len(box.lo) for box in boxes.values()}) > 1:
        raise ValueError("output dimensions differ")
    resolved, skipped = [], {}
    incumbent = None

    def consider(key, box):
        nonlocal incumbent
        status = feasibility(box, limits)
        if status == "feasible":
            if incumbent is None or box.hi[objective] < boxes[incumbent].hi[objective]:
                incumbent = key
        return status

    available = []
    for key, box in boxes.items():
        if consider(key, box) == "infeasible":
            skipped[key] = "constraints"
        else:
            available.append(key)
    available.sort(key=lambda i: boxes[i].lo[objective])
    for key in available:
        box = boxes[key]
        if incumbent is not None and box.lo[objective] > boxes[incumbent].hi[objective]:
            skipped[key] = "objective"
            continue
        refined = intersection(box, refiner(key))
        boxes[key] = refined
        resolved.append(key)
        if consider(key, refined) == "infeasible" and key == incumbent:
            raise Uncertified("inconsistent feasibility after valid intersection")
    possible = tuple(
        key
        for key, box in boxes.items()
        if feasibility(box, limits) != "infeasible"
        and (incumbent is None or box.lo[objective] <= boxes[incumbent].hi[objective])
    )
    return Candidates(incumbent, possible, boxes, tuple(resolved), skipped)
