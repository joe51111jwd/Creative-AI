"""Adverse geometry. Every family has a genuine single-cell cross section."""

from dataclasses import dataclass, replace

import numpy as np


@dataclass(frozen=True)
class Neck:
    family: str
    start: int
    stop: int
    center_y: int
    center_z: int
    offset_y: int
    offset_z: int
    radius_y: int
    radius_z: int


def adverse_initial(rng, wish, serial):
    length, h, _ = wish.shape
    family = ("bridge", "arm", "tip")[serial % 3]
    a, b = {
        "bridge": (length // 2 - 2, length // 2 + 2),
        "arm": (3, length - 3),
        "tip": (length - 4, length - 2),
    }[family]
    return Neck(
        family, a, b, int(rng.integers(3, h - 3)), int(rng.integers(3, h - 3)), 0, 0, 2, 2
    )


def adverse_mutate(rng, wish, neck):
    """Move the neck or thicken, shorten or shift the shoulder."""
    length, h, _ = wish.shape
    ranges = {
        "center_y": (3, h - 4),
        "center_z": (3, h - 4),
        "offset_y": (-1, 1),
        "offset_z": (-1, 1),
        "radius_y": (1, 3),
        "radius_z": (1, 3),
    }
    mid = length // 2
    if neck.family == "bridge":
        ranges.update(start=(mid - 5, mid), stop=(mid + 1, mid + 5))
    elif neck.family == "arm":
        ranges.update(start=(2, length // 4), stop=(length - length // 4, length - 2))
    else:
        ranges.update(start=(length - 6, length - 3))
    key = list(ranges)[rng.integers(len(ranges))]
    lo, hi = ranges[key]
    old = getattr(neck, key)
    k = int(rng.integers(lo, hi))
    k += k >= old
    return key, replace(neck, **{key: k})


def adverse_rasterize(wish, neck):
    """A 1x1 strut between wider solids, with no alternate load path."""
    n = neck
    y, z = n.center_y, n.center_z
    cells = wish.fixed_cubes.copy()

    def cover(i, points):
        # Connect fixed feet (or loaded pad) to the shoulder at the end slice.
        lo, hi = np.min(points, axis=0), np.max(points, axis=0) + wish.side
        cells[i, min(lo[0], y) : max(hi[0], y + 1), min(lo[1], z) : max(hi[1], z + 1)] = True

    cover(0, wish.feet)
    cover(-1, [wish.pad])
    ys = slice(y - n.radius_y, y + n.radius_y + 1)
    zs = slice(z - n.radius_z, z + n.radius_z + 1)
    cells[1 : n.start, ys, zs] = True
    cells[n.stop : -1, ys, zs] = True
    cells[n.start : n.stop, y + n.offset_y, z + n.offset_z] = True
    return cells
