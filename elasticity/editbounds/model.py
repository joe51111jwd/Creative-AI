"""Exact P1 tetrahedron data, geometry and reproducible design streams."""

from __future__ import annotations

from dataclasses import dataclass
from itertools import permutations, product
from operator import index
from random import Random

from flint import arb as Ball
from flint import fmpq as Q
from flint import fmpq_mat as QM

from .binary import rational

COORDS = tuple(product(range(2), repeat=3))
SIDES = tuple(permutations(range(3)))
TETS = tuple(
    tuple(sum(1 << (2 - i) for i in p[:k]) for k in range(4)) for p in SIDES
)  # Freudenthal subdivision along the 000--111 diagonal
OUT = ("compliance", "tip_z", "mid_y", "stress4")
EPS = Q(1, 1000)
BASE_FORCE = (Q(1, 5), Q(1, 10), Q(-1, 4))
CAP_FORCE = (Q(-1, 2), Q(1, 10), Q(-1))
FACES = ((0, 1, 2, 4), (0, 2, 3, 4))


def dofs(nodes):
    return tuple(3 * i + j for i in map(index, nodes) for j in range(3))


def select(A, rows, cols):
    return type(A)(len(rows), len(cols), [A[i, j] for i in rows for j in cols])


def scatter_add(A, block, ids):
    for i, r in enumerate(ids):
        for j, c in enumerate(ids):
            A[r, c] += block[i, j]


@dataclass(frozen=True, slots=True)
class Element:
    K: QM
    stress: QM
    vol: Q


def p1(xyz, mu=1, lam=None):
    """Rational geometry, engineering shears. Default lambda equals mu."""
    mu = rational(mu)
    lam = mu if lam is None else rational(lam)
    if mu <= 0 or 3 * lam + 2 * mu <= 0:
        raise ValueError("need positive shear and bulk moduli, omit absent elements")
    coordinates = [tuple(map(rational, p)) for p in xyz]
    if len(coordinates) != 4 or any(len(p) != 3 for p in coordinates):
        raise ValueError("need four points with three coordinates each")
    M = QM([[1, *p] for p in coordinates])
    v = abs(M.det()) / 6
    if v == 0:
        raise ValueError("degenerate tetrahedron")
    inv = M.inv()
    b = QM(6, 12)
    for i in range(4):
        x, y, z = (inv[k, i] for k in (1, 2, 3))
        a = 3 * i
        b[0, a], b[1, a + 1], b[2, a + 2] = x, y, z
        b[3, a], b[3, a + 1] = y, x
        b[4, a + 1], b[4, a + 2] = z, y
        b[5, a], b[5, a + 2] = z, x
    c = (
        QM(
            [
                [3, 1, 1, 0, 0, 0],
                [1, 3, 1, 0, 0, 0],
                [1, 1, 3, 0, 0, 0],
                [0, 0, 0, 1, 0, 0],
                [0, 0, 0, 0, 1, 0],
                [0, 0, 0, 0, 0, 1],
            ]
        )
        * mu
    )
    if lam != mu:
        for i in range(3):
            for j in range(3):
                c[i, j] += lam - mu
    stress = c * b
    return Element((b.transpose() * stress) * v, stress, v)


UNIT = tuple(p1([COORDS[i] for i in t]) for t in TETS)


def vm2(s):
    """Squared von Mises stress. Works with rationals and Arb balls."""
    a, b, c, d, e, f = (v if isinstance(v, (Q, Ball)) else rational(v) for v in s)
    return ((a - b) * (a - b) + (b - c) * (b - c) + (c - a) * (c - a)) / 2 + 3 * (
        d * d + e * e + f * f
    )


@dataclass(frozen=True, slots=True)
class Mesh:
    nx: int
    ny: int
    nz: int

    def __post_init__(self):
        # Do not allow a NumPy scalar to wrap the element count or the
        # exact integer stability bound in derived expressions.
        for name in ("nx", "ny", "nz"):
            object.__setattr__(self, name, index(getattr(self, name)))
        if min(self.nx, self.ny, self.nz) < 2:
            raise ValueError("each dimension must have at least 2 cells")

    @property
    def block(self):
        return 3 * (self.ny + 1) * (self.nz + 1)

    @property
    def n(self):
        return self.nx * self.block

    @property
    def nc(self):
        return self.nx * self.ny * self.nz

    def node(self, x, y, z):
        """The constrained x=0 slice has negative indices, never passed to NumPy."""
        x, y, z = index(x), index(y), index(z)
        if not (0 <= x <= self.nx and 0 <= y <= self.ny and 0 <= z <= self.nz):
            raise IndexError((x, y, z))
        return (x - 1) * (self.block // 3) + y * (self.nz + 1) + z

    def cell(self, j):
        j = index(j)
        if not 0 <= j < self.nc:
            raise IndexError(j)
        x, yz = divmod(j, self.ny * self.nz)
        y, z = divmod(yz, self.nz)
        return tuple(self.node(x + i, y + k, z + offset) for i, k, offset in COORDS)

    @property
    def trace(self):
        i, j = self.ny // 2, self.nz // 2
        return tuple(
            self.node(self.nx, i + u, j + v)
            for u, v in ((0, 0), (1, 0), (1, 1), (0, 1))
        )

    @property
    def observations(self):
        return (
            3 * self.node(self.nx, 0, 0) + 2,
            3 * self.node(self.nx // 2, self.ny, 0) + 1,
        )

    @property
    def loaded(self):
        # Corner opposite the tip_z observation, on the same end section.
        return self.node(self.nx, self.ny, self.nz)

    def loads(self):
        return dict(zip(dofs([self.loaded]), BASE_FORCE))


@dataclass(frozen=True, slots=True)
class Fin:
    """Integer multiples of 1/256. Offset is outwards from a base edge."""

    depth: int
    offset: int
    shear: int

    def __post_init__(self):
        for name in ("depth", "offset", "shear"):
            object.__setattr__(self, name, index(getattr(self, name)))
        if min(self.depth, self.offset, self.shear) <= 0:
            raise ValueError("a present fin needs positive geometry and modulus")


@dataclass(frozen=True, slots=True)
class Design:
    """Two permanent tets and up to four removable side tets."""

    height: int
    fins: tuple[Fin | None, ...]

    def __post_init__(self):
        object.__setattr__(self, "height", index(self.height))
        object.__setattr__(self, "fins", tuple(self.fins))
        if self.height <= 0 or len(self.fins) != 4:
            raise ValueError("invalid cap")
        if any(f is not None and not isinstance(f, Fin) for f in self.fins):
            raise TypeError("each fin must be a Fin or None")

    @property
    def private(self):
        return 3 + 3 * sum(f is not None for f in self.fins)

    def geometry(self):
        # Local frame on x=nx. Each fin lies in its own azimuthal sector.
        pts = [
            (0, 0, 0),
            (0, 1, 0),
            (0, 1, 1),
            (0, 0, 1),
            (Q(self.height, 256), Q(1, 2), Q(1, 2)),
        ]
        cells = [(f, Q(1)) for f in FACES]
        for i, fin in enumerate(self.fins):
            if fin is None:
                continue
            w, h = Q(fin.offset, 256), Q(1, 2)
            u, v = ((h, -w), (1 + w, h), (h, 1 + w), (-w, h))[i]
            cells.append(((i, (i + 1) % 4, 4, len(pts)), Q(fin.shear, 256)))
            pts.append((Q(fin.depth, 256), u, v))
        return pts, cells

    def elements(self):
        pts, cells = self.geometry()
        return [(dofs(t), p1([pts[i] for i in t], mu)) for t, mu in cells]


ANCHOR = Design(192, (Fin(108, 64, 256), None, Fin(98, 52, 200), None))


def chain(count, seed):
    """One local operation per step, applied to the previous design."""
    rng = Random(seed)
    cur = ANCHOR
    for _ in range(count):
        h, fins = cur.height, list(cur.fins)
        filled = [i for i, f in enumerate(fins) if f is not None]
        vacant = [i for i, f in enumerate(fins) if f is None]
        kind = rng.choice(
            ["move"] * 3 + ["add"] * bool(vacant) * 4 + ["remove"] * bool(filled) * 4
        )
        if kind == "move":
            step = rng.choice([-1, 1]) * rng.randint(1, 8)
            h += step if 160 <= h + step <= 224 else -step
        elif kind == "add":
            fins[rng.choice(vacant)] = Fin(
                rng.randint(64, 144), rng.randint(32, 96), rng.randint(96, 512)
            )
        else:
            fins[rng.choice(filled)] = None
        cur = Design(h, tuple(fins))
        yield kind, cur
