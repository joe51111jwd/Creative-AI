"""Transactional, fixed-volume swaps of tetrahedral holes in a clamped P1 beam."""

from __future__ import annotations

from dataclasses import dataclass
from operator import index
from time import perf_counter_ns, process_time_ns

from .binary import Uncertified, rational
from .decision import Policy
from .examples import beam_probes, beam_region
from .green import Green
from .model import Q
from .patch import Ledger, PatchAnchor
from .reference import ExactFull
from .singular import root_interval
from .verified import Bounds

# Accepted candidates need useful signed readings as well as a strict verdict.
DEFAULT = Policy((Q(1, 10**6),) * 3 + (Q(1, 100),))


def checked_holes(mesh, holes):
    h = tuple(sorted(map(index, holes)))
    if not h or h[0] < 0 or h[-1] >= 6 * mesh.nc:
        raise ValueError("at least one active hole, all in range, required")
    if len({i // 6 for i in h}) != len(h):
        raise ValueError("at most one missing tetrahedron per cube")
    return h


def swapped(mesh, holes, restore, remove):
    a, b = index(restore), index(remove)
    if a not in holes or b in holes:
        raise ValueError("restore one absent tetrahedron and delete a present one")
    return checked_holes(mesh, [b, *(j for j in holes if j != a)])


def _exact_box(y, limit):
    """The fourth power test is exact even if the stress is on the limit."""
    lo, hi = root_interval(y[-1], 128)
    if y[-1] <= limit**4:
        hi = min(hi, limit)
    return Bounds((*y[:3], lo), (*y[:3], hi))


def _edit(anchor, current, holes):
    """Stage the changes on a separate reversible ledger. Never touch current."""
    fresh = Ledger(anchor)
    if current is not None:
        fresh.active = current.active.copy()
        fresh.total = current.total
    desired = {h // 6: h % 6 for h in holes}
    for cell in sorted(fresh.active.keys() - desired.keys()):
        fresh.set_cell(cell, None)
    for cell, k in desired.items():
        if cell not in fresh.active or fresh.active[cell][0] != k:
            fresh.set_cell(cell, k)
    if fresh.holes() != holes:
        raise ArithmeticError("incorrect staged holes")
    return fresh


@dataclass(frozen=True, slots=True)
class _State:
    holes: tuple
    box: Bounds
    ledger: Ledger | None


@dataclass(frozen=True, slots=True)
class Probe:
    name: str
    box: Bounds | None
    truth: tuple | None
    cpu_ns: int
    wall_ns: int


@dataclass(frozen=True, slots=True)
class Decision:
    candidate: tuple
    action: str
    reason: str
    probes: tuple[Probe, ...]

    @property
    def stage(self):
        return self.probes[-1].name


class Stream:
    """Minimize compliance subject to a stress cap and fixed missing volume.

    Initial states are checked by fresh exact solves until a feasible one is
    found. Rejecting or failing a transaction preserves the complete parent.
    The optional Green stage evaluates all current holes against a fixed intact
    beam, even when the parent was obtained from many earlier accepted swaps.
    """

    def __init__(
        self,
        mesh,
        starts,
        stress_limit,
        *,
        projected=True,
        policy=DEFAULT,
        bins=4,
        bits=160,
    ):
        self.mesh = mesh
        self.limit = rational(stress_limit)
        if self.limit < 0:
            raise ValueError("negative stress limit")
        self.policy = policy
        self.full = ExactFull(mesh)
        self.startup = []
        for draw in starts:
            holes = checked_holes(mesh, draw)
            if self.startup and len(holes) != len(self.startup[0][0]):
                raise ValueError("all initial states must have the same volume")
            y = self.full.solve(holes=holes)
            self.startup.append((holes, y))
            if y[-1] <= self.limit**4:
                break
        else:
            raise Uncertified("no feasible initial state")
        self.anchor = PatchAnchor.prepare(mesh, bits=bits)
        try:
            ledger = _edit(self.anchor, None, holes)
        except Uncertified:
            ledger = None
        self._head = _State(holes, _exact_box(y, self.limit), ledger)
        self.green = None
        if projected:
            self.green = Green.prepare(
                beam_region(mesh), beam_probes(mesh), bins=bins, bits=bits
            )

    @property
    def holes(self):
        return self._head.holes

    @property
    def incumbent(self):
        return self._head.box

    def step(self, restore, remove):
        """Perform one candidate transaction and return the complete evidence."""
        parent = self._head
        best = parent.box
        candidate = swapped(self.mesh, parent.holes, restore, remove)
        probes = []
        staged = None

        def finish(action, reason, box=None):
            result = Decision(candidate, action, reason, tuple(probes))
            if action == "update":
                if box is None or box.hi[-1] > self.limit:
                    raise ArithmeticError("update without feasibility proof")
                self._head = _State(candidate, box, staged)
            return result

        for label in ("ledger", "green") if self.green is not None else ("ledger",):
            cpu, wall = process_time_ns(), perf_counter_ns()
            try:
                if label == "ledger":
                    staged = _edit(self.anchor, parent.ledger, candidate)
                    box = staged.bounds()
                else:
                    near = [
                        6 * (h // 6) + k
                        for h in candidate
                        for k in range(6)
                        if k != h % 6
                    ]
                    box = self.green.evaluate(candidate, refine=near, project=True)
            except Uncertified:
                box = None
            action = self.policy.action(
                box, best, stress_limit=self.limit, require_verdict=True
            )
            probes.append(
                Probe(
                    label, box, None, process_time_ns() - cpu, perf_counter_ns() - wall
                )
            )
            if action == "discard":
                if box.lo[-1] > self.limit:
                    return finish(action, "stress")
                return finish(
                    action, "worse" if box.lo[0] > best.hi[0] else "nonimproving"
                )
            if action == "update":
                return finish(action, "improvement", box)

        # A full resolution is binding regardless of the requested width.
        # Never guess the parent value from a floating or interval midpoint.
        def resolve(d, name):
            cpu, wall = process_time_ns(), perf_counter_ns()
            try:
                y = self.full.solve(holes=d)
            except (ArithmeticError, ValueError):
                y = None
            probes.append(
                Probe(name, None, y, process_time_ns() - cpu, perf_counter_ns() - wall)
            )
            return y

        y = resolve(candidate, "exact")
        if y is None:
            return finish("undecided", "exact_failure")
        if y[-1] > self.limit**4:
            return finish("discard", "stress")
        if y[0] < best.lo[0]:
            return finish("update", "improvement", _exact_box(y, self.limit))
        if y[0] > best.hi[0]:
            return finish("discard", "worse")
        if best.lo[0] == best.hi[0]:
            return finish("discard", "tie")
        incumbent = resolve(parent.holes, "parent")
        if incumbent is None:
            return finish("undecided", "parent_failure")
        if y[0] < incumbent[0]:
            return finish("update", "improvement", _exact_box(y, self.limit))
        return finish("discard", "tie" if y[0] == incumbent[0] else "worse")
