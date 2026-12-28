"""Sufficient support by marking held P1 vertices. See LocalEdit/P1.lean.

Use support_walk on a single Region. If the same held exterior is retained
across candidates, prepare it once with Foundation.prepare and use attach
on the current patch only. Unknown support is not proof of a mechanism.
"""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass
from types import MappingProxyType

from .binary import Uncertified, rational
from .general import Region, _active, _add, _elements, _node_dofs
from .model import QM


@dataclass(frozen=True)
class Walk:
    # Steps are (active element index, local index of the newly held node).
    steps: tuple
    unmarked: frozenset

    @property
    def proved(self):
        return not self.unmarked


def _validate(region):
    xyz = _active(region)
    for e in region.cells:
        mu, lam = rational(e.mu), rational(e.lam)
        if mu <= 0 or 3 * lam + 2 * mu <= 0:
            raise ValueError("invalid material for active element")
        if not QM([[1, *xyz[v]] for v in e.nodes]).det():
            raise ValueError("degenerate active tetrahedron")
    return xyz


def _walk(region, xyz, earlier):
    fixed = region.fixed
    marked = set()
    for v in xyz:
        if v in earlier:
            if xyz[v] != earlier[v]:
                raise ValueError("shared coordinate changed in a retained element")
            marked.add(v)
        elif all((v, i) in fixed for i in range(3)):
            marked.add(v)
    adjacent = {v: [] for v in xyz if v not in marked}
    need = []
    ready = deque()
    for i, cell in enumerate(region.cells):
        unknown = [v for v in cell.nodes if v not in marked]
        need.append(len(unknown))
        if len(unknown) == 1:
            ready.append(i)
        for v in unknown:
            adjacent[v].append(i)
    steps = []
    while ready:
        i = ready.popleft()
        if need[i] == 0:
            continue
        (k,) = [j for j, v in enumerate(region.cells[i].nodes) if v not in marked]
        v = region.cells[i].nodes[k]
        marked.add(v)
        steps.append((i, k))
        for t in adjacent[v]:
            need[t] -= 1
            if need[t] == 1:
                ready.append(t)
    return Walk(tuple(steps), frozenset(xyz.keys() - marked))


def support_walk(region: Region):
    """Check the active geometry, material and supports, then mark in linear work.

    Every free coordinate must be a nodal component of the given active
    tetrahedra. This function does not check load placement or equilibrium.
    """
    return _walk(region, _validate(region), {})


def _residual_nullity(region, xyz, reached):
    if reached.proved:
        return 0
    # Every null vector vanishes on held vertices. Conversely a mode of
    # this principal block extended by zero has zero total energy, and
    # hence belongs to the kernel of the full positive semidefinite K.
    free = [
        d
        for d in _node_dofs(v for v in xyz if v in reached.unmarked)
        if d not in region.fixed
    ]
    index = {d: i for i, d in enumerate(free)}
    A = QM(len(index), len(index))
    for ids, element in _elements(region, xyz, index):
        if any(i is not None for i in ids):
            _add(A, element.K, ids)
    _, rank = A.rref()
    return len(index) - rank


def nullity(region: Region):
    """Exact active nullity. The rank fallback can span the entire model."""
    xyz = _validate(region)
    return _residual_nullity(region, xyz, _walk(region, xyz, {}))


@dataclass(frozen=True, init=False)
class Foundation:
    """Reuse all held vertices in an unchanged supported exterior.

    The two regions meet by matching vertex IDs at equal coordinates and
    share displacement components at those vertices. Their supports are
    combined. Neither arbitrary transfer matrices nor modified exterior
    cells are covered by this helper.
    """

    _xyz: object
    steps: tuple

    def __init__(self, region: Region):
        xyz = _validate(region)
        result = _walk(region, xyz, {})
        if not result.proved:
            raise Uncertified("unresolved exterior support, use a rank test")
        object.__setattr__(self, "_xyz", MappingProxyType(xyz))
        object.__setattr__(self, "steps", result.steps)

    @classmethod
    def prepare(cls, region):
        return cls(region)

    def attach(self, patch: Region):
        """The operation touches only the patch plus shared-vertex lookups."""
        return _walk(patch, _validate(patch), self._xyz)

    def nullity(self, patch: Region):
        """Exact global nullity for this unchanged exterior plus patch.

        If propagation stops, only unmarked patch variables need an exact
        rank test. Loads are irrelevant. Use RationalExterior to determine
        compatibility and observability in the singular case.
        """
        xyz = _validate(patch)
        return _residual_nullity(patch, xyz, _walk(patch, xyz, self._xyz))
