"""Connected solid/void designs and load cases. No solvers or reference data."""

from dataclasses import dataclass, replace

import numpy as np
from scipy.ndimage import label


@dataclass(frozen=True)
class Wish:
    shape: tuple
    feet: tuple
    pad: tuple
    side: int
    fixed_cubes: np.ndarray
    held: np.ndarray
    force: np.ndarray


@dataclass(frozen=True)
class Member:
    a: tuple
    b: tuple
    radius: float
    plate: bool


def make_wish(rng, h):
    """Two square clamped wall patches and one uniformly loaded end patch."""
    if h < 6 or h % 6:
        raise ValueError("H must be a positive multiple of six")
    s = h // 6
    shape = (2 * h, h, h)
    held = np.zeros(tuple(i + 1 for i in shape), dtype=bool)
    force = np.zeros((*held.shape, 3))
    fixed = np.zeros(shape, dtype=bool)

    def pick(low=0, high=h):
        return int(rng.integers(low, high - s + 1))

    feet = ((pick(0, h // 3), pick()), (pick(h // 2), pick()))
    for y, z in feet:
        fixed[0, y : y + s, z : z + s] = True
        held[0, y : y + s + 1, z : z + s + 1] = True
    pad = y, z = (pick(), pick())
    fixed[-1, y : y + s, z : z + s] = True
    direction = rng.standard_normal(3) * (0.4, 1, 1)
    direction /= np.linalg.norm(direction)
    # Integral of each bilinear trace shape over the loaded surface.
    w = np.ones(s + 1) / s
    w[[0, -1]] *= 0.5
    force[-1, y : y + s + 1, z : z + s + 1] = np.outer(w, w)[..., None] * direction
    return Wish(shape, feet, pad, s, fixed, held, force)


def initial(rng, wish):
    length, h, _ = wish.shape
    anchors = [
        (x, y + wish.side / 2, z + wish.side / 2)
        for x, (y, z) in zip((0, 0, length), (*wish.feet, wish.pad))
    ]
    mid = tuple(rng.uniform((0.25, 0.1, 0.1), (0.75, 0.9, 0.9)) * wish.shape)
    return tuple(Member(p, mid, 0.09 * h, False) for p in anchors) + (
        Member(anchors[0], anchors[2], 0.07 * h, bool(rng.integers(2))),
    )


def mutate(rng, wish, members):
    """Modify one primitive, keeping between two and fourteen members."""
    n, h = len(members), wish.shape[1]
    kinds = ["move", "thickness"]
    if n < 14:
        kinds.append("add")
    if n > 2:
        kinds.append("remove")
    op = kinds[rng.integers(len(kinds))]
    i = int(rng.integers(n))
    m = members[i]
    if op == "move":
        key = "ab"[rng.integers(2)]
        p = np.array(getattr(m, key)) + rng.normal(0, 0.08 * h, size=3)
        new = replace(m, **{key: tuple(np.clip(p, 0, wish.shape))})
    elif op == "thickness":
        r = m.radius * np.exp(rng.normal(0, 0.25))
        new = replace(m, radius=float(np.clip(r, 0.04 * h, 0.2 * h)))
    elif op == "add":
        ends = list(dict.fromkeys(p for bar in members for p in (bar.a, bar.b)))
        a, b = rng.choice(len(ends), size=2, replace=False)
        new = Member(ends[a], ends[b], rng.uniform(0.04, 0.1) * h, bool(rng.integers(2)))
        return op, members + (new,)
    else:
        return op, members[:i] + members[i + 1 :]
    return op, members[:i] + (new,) + members[i + 1 :]


def rasterize(wish, members):
    """Union of capsules, including ellipsoidal ones for the plates."""
    cubes = wish.fixed_cubes.copy()
    for member in members:
        reach = np.array((1, 2.2, 0.5) if member.plate else (1, 1, 1)) * member.radius
        a, b = np.asarray(member.a), np.asarray(member.b)
        lo = np.maximum(np.floor(np.minimum(a, b) - reach).astype(int), 0)
        hi = np.minimum(np.ceil(np.maximum(a, b) + reach).astype(int), wish.shape)
        cuts = tuple(slice(l, r) for l, r in zip(lo, hi))
        # Transform both segment and voxel centers to unit-radius coordinates.
        v = (b - a) / reach
        w = [(x + 0.5 - p) / r for x, p, r in zip(np.ogrid[cuts], a, reach)]
        den = np.dot(v, v)
        t = np.clip(sum(d * x for d, x in zip(v, w)) / den, 0, 1) if den else 0
        cubes[cuts] |= sum((x - d * t) ** 2 for d, x in zip(v, w)) <= 1
    return cubes


def connected(cubes):
    """The default ndimage stencil uses face neighbors only."""
    return label(cubes)[1] == 1
