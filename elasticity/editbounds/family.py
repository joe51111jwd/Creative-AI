"""Rigorous trial-work lower bounds for whole families of designs."""

from __future__ import annotations

from dataclasses import dataclass
from operator import index

from .binary import Uncertified, rational
from .model import Q


def energy_budget(fixed_upper, energies, costs, capacity, price):
    """Upper bound on a trial energy with mandatory and optional material.

    Every optional fraction x_j lies in [0,1] and sum(x_j cost_j) <= capacity.
    The load work is common to every candidate. A price can be selected by
    sorting upper energy per cost. Any nonnegative price gives a valid bound.
    """
    c, t = rational(capacity), rational(price)
    if c < 0 or t < 0:
        raise ValueError("expected nonnegative capacity and price")
    score = rational(fixed_upper) + t * c
    for value, cost in zip(energies, costs, strict=True):
        score += max(Q(0), rational(value) - t * rational(cost))
    return score


def work_floor(work_low, work_high, energy_upper):
    """The interval encloses load work summed over all included load cases."""
    a, b, s = map(rational, (work_low, work_high, energy_upper))
    if a > b:
        raise ValueError("inverted work interval")
    if s <= 0:
        raise Uncertified("positive trial energy upper bound required")
    return max(Q(0), a, -b) ** 2 / s


@dataclass
class OneOfSix:
    """Select one true tetrahedron deletion from each of several distinct cubes."""

    cells: tuple
    losses: tuple
    low: Q
    high: Q

    @classmethod
    def prepare(cls, anchor, cells):
        from .patch import Ledger

        cells = tuple(map(index, cells))
        if len(set(cells)) != len(cells):
            raise ValueError("distinct cubes required")
        original = Ledger(anchor).bounds()
        # Each local term bounds the energy that is certainly removed when
        # the same reference displacement is tried on the descendant.
        from .precision import workprec

        with workprec(anchor.bits):
            losses = tuple(
                tuple(max(Q(0), anchor.term(c, k)[0][0]) for k in range(6))
                for c in cells
            )
        return cls(cells, losses, original.lo[0], original.hi[0])

    def floor(self, prefix):
        """A bound valid for every completion of the prefix."""
        if len(prefix) > len(self.cells) or any(not 0 <= k < 6 for k in prefix):
            raise ValueError("bad prefix")
        decrease = sum(
            (
                row[index(prefix[i])] if i < len(prefix) else min(row)
                for i, row in enumerate(self.losses)
            ),
            Q(0),
        )
        return max(
            self.low + decrease, work_floor(self.low, self.high, self.high - decrease)
        )

    def search(self, evaluate):
        """Minimize compliance, discarding a branch only with an upper witness.

        Returns all cuts and evaluations. If boxes overlap at a possible
        optimum the caller must refine those contenders or keep the tie.
        """
        best, winner = None, None
        cuts, evaluated = {}, {}

        def visit(prefix):
            nonlocal best, winner
            bound = self.floor(prefix)
            if best is not None and bound >= best.hi[0]:
                cuts[prefix] = (bound, winner, best.hi[0])
                return
            depth = len(prefix)
            if depth == len(self.cells):
                holes = tuple(
                    6 * j + k for j, k in zip(self.cells, prefix, strict=True)
                )
                candidate = evaluate(holes)
                evaluated[prefix] = candidate
                if best is None or candidate.hi[0] < best.hi[0]:
                    best, winner = candidate, prefix
                return
            for k in sorted(range(6), key=self.losses[depth].__getitem__):
                visit((*prefix, k))

        visit(())
        rivals = {
            p: box
            for p, box in evaluated.items()
            if p != winner and box.lo[0] < best.hi[0]
        }
        return winner, best, cuts, evaluated, rivals
