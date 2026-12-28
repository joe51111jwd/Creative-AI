"""Independent exact arithmetic for unit Q1 brick adversarial tests.

The stiffness is integrated with a tensor Simpson rule. Each derivative
product is at most quadratic in each coordinate, so this rule integrates
it exactly. No lower- or upper-bound implementation is imported here.
"""
from __future__ import annotations

from dataclasses import dataclass
from fractions import Fraction as F
from itertools import product
import math
import sys

from flint import fmpq as Q, fmpq_mat as M
import numpy as np
from scipy.ndimage import label

CORNERS = tuple(product(range(2), repeat=3))
FACES = tuple(product(range(3), range(2)))
MAX = sys.float_info.max


def check(ok, reason):
    if not ok:
        raise AssertionError(reason)


def integrate():
    """Return the integer matrix A for stiffness (5/1872) A.

    On the unit cube E = 1 and nu = 3/10 give lambda = 15/26, mu = 10/26.
    A shape-function gradient at an integration point is a multiple of 1/4.
    We sum lambda div(u) div(v) + 2 mu sym(grad u):sym(grad v).
    """
    num = np.zeros((24, 24), dtype=np.int64)
    for q in product(range(3), repeat=3):
        g = np.zeros((24, 3, 3), dtype=np.int64)
        w = math.prod((1, 4, 1)[i] for i in q)
        for i, corner in enumerate(CORNERS):
            shp = [t if bit else 2-t for bit, t in zip(corner, q, strict=True)]
            for a in range(3):
                deriv = (2*corner[a]-1)*math.prod(shp[b] for b in range(3) if b != a)
                for b in range(3):
                    g[3*i+b, b, a] = deriv
        div = g.trace(axis1=1, axis2=2)
        twice = (g + g.swapaxes(1, 2)).reshape(24, 9)
        num += w*(15*np.outer(div, div)+5*(twice@twice.T))
    den = 26*16*6**3*5//1872
    check(np.all(num % den == 0), 'inexact integration scale')
    return num//den


A = integrate()


def exact_psd_rank(a):
    """Symmetric elimination with exact Schur complements."""
    v = [[F(int(z.p), int(z.q)) for z in row] for row in a.tolist()]
    check(v == list(map(list, zip(*v))), 'not symmetric')
    rank = 0
    for i, row in enumerate(v):
        if row[i] == 0:
            check(not any(row[i:]), 'zero pivot with a nonzero off-diagonal entry')
            continue
        check(row[i] > 0, 'negative pivot')
        rank += 1
        for j in range(i+1, len(v)):
            factor = v[j][i]/row[i]
            if factor:
                for k in range(i+1, len(v)):
                    v[j][k] -= factor*row[k]
    return rank


def local_lemma():
    """Recheck the exact coercivity and rigid-mode calculations."""
    body = M(A.tolist())
    check(np.all(np.abs(A).sum(axis=1) == 472), 'unexpected stiffness row norm')
    rows = []
    for x, y, z in CORNERS:
        rows.extend(([1, 0, 0, 0, z, -y], [0, 1, 0, -z, 0, x], [0, 0, 1, y, -x, 0]))
    rigid = M(rows)
    check(rigid.rank() == 6 and body*rigid == M(24, 6), 'incorrect rigid modes')
    rank = exact_psd_rank(body)
    check(rank == 18, 'unexpected rank')
    identity = M(np.eye(24, dtype=np.int64).tolist())
    trans = rigid.transpose()
    t = 16*(identity-rigid*(trans*rigid).inv()*trans)
    check(t == t.transpose() and t*t == 16*t and t*rigid == M(24, 6),
          'invalid projected operator')
    check(all(v.q == 1 for v in t.entries()), 'scaled projector not integral')
    # 5*T^T*T <= 78*256*(5/1872)*A iff 2*A - 3*T is PSD.
    gap = exact_psd_rank(2*body-3*t)
    return {'element_rank': rank, 'rigid_rank': 6, 'coercivity_gap_rank': gap,
            'max_integer_row_norm': 472}


def slices(shape, bits):
    return tuple(slice(i, i+n) for n, i in zip(shape, bits, strict=True))


def active_nodes(cubes):
    nodes = np.zeros(tuple(n+1 for n in cubes.shape), dtype=bool)
    for delta in CORNERS:
        nodes[slices(cubes.shape, delta)] |= cubes
    return nodes


def anchored(cubes, held):
    """Check each 6-connected component for an entirely fixed square."""
    components, count = label(cubes)
    if not count:
        return False
    roots = np.zeros_like(cubes)
    for axis, side in FACES:
        roots |= np.logical_and.reduce([held[slices(cubes.shape, b)] for b in CORNERS
                                        if b[axis] == side])
    return len(np.unique(components[roots & cubes])) == count


def power2(k):
    return F(1 << k) if k >= 0 else F(1, 1 << -k)


def clip(q):
    try:
        v = float(q)
    except OverflowError:
        v = MAX if q > 0 else -MAX
    if math.isinf(v):
        return math.copysign(MAX, v)
    return v


def integer_field(f):
    """The common denominator is the largest binary64 denominator."""
    pairs = [float(x).as_integer_ratio() for x in f]
    d = max((b for a, b in pairs), default=1)
    return [a*(d//b) for a, b in pairs], d


@dataclass
class Problem:
    """The true compliance is exact. The trial is an optional approximation."""
    force: np.ndarray
    truth: F
    trial: np.ndarray
    method: str


class Grid:
    """Independent lexicographic active DOFs and local gather map."""
    def __init__(self, cubes, held):
        self.cubes = cubes
        self.held = held
        self.active = active_nodes(cubes)
        self.free = np.flatnonzero(self.active & ~held)
        self.n = 3*len(self.free)
        d = np.full(held.shape, self.n, dtype=np.int64)
        d.ravel()[self.free] = np.arange(0, self.n, 3)
        start = np.stack([d[slices(cubes.shape, b)][cubes] for b in CORNERS], axis=1)
        self.gather = (start[..., None]+np.arange(3)).reshape(-1, 24)
        self.use = self.gather < self.n
        self.shape = (*held.shape, 3)

    def unpack(self, v, fill=0.0):
        f = np.full(self.shape, fill, dtype=np.float64)
        f.reshape(-1, 3)[self.free] = v.reshape(-1, 3)
        return f

    def dense(self):
        k = np.zeros((self.n, self.n), dtype=np.int64)
        for dofs, use in zip(self.gather, self.use, strict=True):
            ix = dofs[use]
            k[np.ix_(ix, ix)] += A[np.ix_(use, use)]
        return k

    def multiply(self, x):
        # Every free coordinate gets at most eight local rows, each with
        # absolute sum 472. Integer operations below stay within int64.
        check(x.dtype == np.int64 and np.all(x >= -(1 << 46)) and np.all(x <= 1 << 46),
              'out of range for independent integer matvec')
        padded = np.concatenate((x, np.zeros(3, dtype=np.int64)))
        local = padded[self.gather] @ A
        result = np.zeros(self.n, dtype=np.int64)
        np.add.at(result, self.gather[self.use], local[self.use])
        return result

    def exact(self, f):
        """Full rational solve using a denominator-cleared force."""
        if not np.any(f):
            return Problem(f, F(0), np.zeros(self.n), 'zero')
        b, d = integer_field(f)
        k = M(self.dense().tolist())
        rhs = M(self.n, 1, b)
        z = k.solve(rhs, algorithm='dixon')
        check(k*z == rhs, 'nonzero exact residual')
        u = z*Q(1872, 5*d)
        c = (rhs.transpose()*u)[0, 0]/d
        check(c > 0, 'nonpositive compliance with a nonzero force')
        return Problem(f, F(int(c.p), int(c.q)), np.array([clip(x) for x in u.entries()]),
                       'rational')

    def manufactured(self, x, chooser):
        """Choose u = 1872 x 2^p, giving f = 5 A x 2^p exactly.

        Integer inputs are small enough that both quantities are binary64,
        even with the chosen extreme shift or when all values are subnormal.
        """
        check(x.size == self.n and np.max(np.abs(x), initial=0) <= 1 << 32,
              'manufactured field too large')
        a = x*1872
        b = self.multiply(x)*5
        largest = int(max(np.max(np.abs(a), initial=0), np.max(np.abs(b), initial=0)))
        check(largest < 1 << 53 and largest > 0, 'bad manufactured case')
        p = int(chooser(1024-largest.bit_length()))
        check(-1074 <= p <= 1024-largest.bit_length(), 'bad binary shift')
        u, f = np.ldexp(a.astype(float), p), np.ldexp(b.astype(float), p)
        # Check the entire force vector, not a floating residual norm.
        actual, den = integer_field(f)
        scale = power2(p)
        check(all(int(fi)*den*scale.numerator == q*scale.denominator
                  for fi, q in zip(b, actual, strict=True)), 'manufactured load lost precision')
        work = sum(int(ui)*int(fi) for ui, fi in zip(a, b, strict=True))
        check(work > 0, 'nonpositive manufactured energy')
        return Problem(f, work*power2(2*p), u, 'manufactured')
