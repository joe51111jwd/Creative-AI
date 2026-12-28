"""A small exact-arithmetic experiment with early-stopped cycle corrections."""

from __future__ import annotations

from dataclasses import dataclass

from editbounds.binary import Uncertified, rational
from editbounds.model import COORDS, TETS, Q

from . import Lift, Region, Tet, Tree
from .core import _check_dof
from .neumann import _field, _modes, _unfold, _work
from .support import reactions


@dataclass(frozen=True, slots=True)
class Prefix:
    step: int
    dimension: int
    lift: Lift
    residual2: Q

    @property
    def exact(self):
        return self.residual2 == 0


def _combine(modes, weights):
    row = {}
    for mode, w in zip(modes, weights, strict=True):
        for d, x in mode.items():
            row[d] = row.get(d, 0) + w * x
    return row


def _shift(tree, parts, direction, alpha):
    for cell, base, update in zip(tree.cells, parts, direction.parts, strict=True):
        q = [
            tuple(a + alpha * b for a, b in zip(f, g, strict=True))
            for f, g in zip(base.forces, update.forces, strict=True)
        ]
        yield cell.part(q)


def _norm2(v):
    return sum((x * x for x in v), Q(0))


def prefixes(tree: Tree, row=None, *, steps=2):
    """Yield valid upper bounds through at most the requested number of CG steps.

    Each direction is a combination of balancing modes, so an early stop leaves
    a fully equilibrated certificate. No dense reduced matrix is formed.
    """
    if not isinstance(steps, int) or steps < 0:
        raise ValueError("expected a nonnegative integer step count")
    if tree.fixed and tree.clamp is None and not tree._support:
        raise ValueError("use clamp=True to impose physical supports")
    if row is None:
        row = tree.loads
    row = {d: rational(x) for d, x in row.items()}
    for d in row:
        _check_dof(d, tree.coordinates)
    source = {d: x for d, x in row.items() if d not in tree.fixed}
    if tree._support:
        source.update(reactions(tree.coordinates, tree.fixed, source))
    unfolded, copies = _unfold(tree)
    modes = tuple(_modes(tree, copies))
    dim = len(modes)
    # Begin at the same owner assignment as the ordinary tree minimizer.
    owner = {n: unfolded.cells[e].tet.nodes[j] for n, (e, j) in tree._owners.items()}
    initial = unfolded.lift(
        {(owner[n], j): x for (n, j), x in source.items()}, minimize=True
    )
    u = _field(initial)
    r = [-_work(mode, u) for mode in modes]
    p = r.copy()
    rho = _norm2(r)
    part, cost = initial.parts, initial.energy
    for i in range(min(dim, steps) + 1):
        if i == dim and rho:
            raise Uncertified("CG failed to terminate in exact arithmetic")
        ans = tree._collect(part, row)
        if ans.energy != cost:
            raise Uncertified("wrong prefix energy")
        ans.verify(row, field=None if rho else _field(ans))
        yield Prefix(i, dim, ans, rho)
        if not rho or i == steps:
            return
        direction = unfolded.lift(_combine(modes, p), minimize=True)
        z = _field(direction)
        Ap = [_work(mode, z) for mode in modes]
        denominator = sum(a * b for a, b in zip(p, Ap, strict=True))
        if denominator <= 0 or denominator != direction.energy:
            raise Uncertified("invalid cycle direction")
        alpha = rho / denominator
        part = tuple(_shift(tree, part, direction, alpha))
        cost -= alpha * rho
        r = [a - alpha * b for a, b in zip(r, Ap, strict=True)]
        new = _norm2(r)
        p = [a + (new / rho) * b for a, b in zip(r, p, strict=True)]
        rho = new


if __name__ == "__main__":
    cube = Region(
        dict(enumerate(COORDS)), [Tet(t) for t in TETS], loads={(4, 0): 1, (0, 0): -1}
    )
    for entry in prefixes(Tree(cube), steps=3):
        print(entry.step, entry.lift.energy, float(entry.lift.energy), entry.exact)
