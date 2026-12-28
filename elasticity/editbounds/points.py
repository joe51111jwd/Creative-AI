"""Exact P1 sampling in a supplied active tetrahedron, including vector norms."""

from __future__ import annotations

from math import isqrt
from operator import index

from flint import fmpq as Q
from flint import fmpq_mat as QM

from .binary import rational
from .general import Region
from .verified import Bounds


class OutsideCell(ValueError):
    """Locate the point again. A point in a void has no material displacement."""


def barycentric(region: Region, cell: int, point):
    """Return (node, weight) pairs. Coordinates use the same units as the mesh.

    Cell is the caller's zero-based containing-element hint. A negative weight
    is an error, even when it differs from zero by less than a floating ulp.
    The cost of locating the element is separate from interpolation.
    """
    i = index(cell)
    if not 0 <= i < len(region.cells):
        raise IndexError("the containing cell must be active")
    nodes = region.cells[i].nodes
    xyz = tuple(tuple(map(rational, region.coordinates[v])) for v in nodes)
    x = tuple(map(rational, point))
    if len(x) != 3 or any(len(r) != 3 for r in xyz):
        raise ValueError("expected three spatial coordinates")
    a = QM([[1, *v] for v in xyz]).transpose()
    b = QM(4, 1, [1, *x])
    if not a.det():
        raise ValueError("degenerate tetrahedron")
    w = a.solve(b)
    if a * w != b:
        raise ArithmeticError("failed to reproduce the input point")
    if any(v < 0 for v in w.entries()):
        raise OutsideCell("point outside this active tetrahedron")
    return tuple(zip(nodes, w.entries(), strict=True))


def displacement_rows(region: Region, cell: int, point):
    """Three sparse measurement rows in x, y, z order for a physical point."""
    terms = barycentric(region, cell, point)
    return tuple({(v, j): w for v, w in terms if w} for j in range(3))


def norm_interval(box: Bounds, start: int = 1, *, bits: int = 160):
    """Enclose the magnitude of three consecutive point components in a box.

    start is the absolute tuple index. Index 0 holds compliance, index -1
    the smooth stress. Roots are rounded to multiples of 2^(-bits).
    """
    i, b = index(start), index(bits)
    if not 1 <= i or i + 3 > len(box.lo) - 1:
        raise IndexError("need three displacement components")
    if b < 0:
        raise ValueError("negative precision")
    lower, upper = Q(0), Q(0)
    for j in range(i, i + 3):
        a, z = box.lo[j], box.hi[j]
        lower += 0 if a <= 0 <= z else min(a * a, z * z)
        upper += max(a * a, z * z)

    def floor_root(q):
        return isqrt((int(q.p) << (2 * b)) // int(q.q))

    scale = 1 << b
    hi = floor_root(upper)
    if Q(hi, scale) ** 2 < upper:
        hi += 1
    return Q(floor_root(lower), scale), Q(hi, scale)
