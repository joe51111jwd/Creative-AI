"""Deterministic adversarial families for the frozen brick certificate."""
from __future__ import annotations

from itertools import product
from random import Random
import math
import struct
import sys

import numpy as np
from scipy.ndimage import label

from .brick_oracle import CORNERS, FACES, MAX, active_nodes

EXHAUSTIVE = 255*6


def random_source(seed, index):
    return Random((seed << 64) + index)


def layout(x, i):
    """Vary strides independently of shape, values and order."""
    if i % 4 == 1:
        return np.asfortranarray(x)
    if i % 4 == 2:
        return x[..., ::-1].copy()[..., ::-1]
    if i % 4 == 3:
        y = np.empty((*x.shape[:-1], 2*x.shape[-1]), dtype=x.dtype)[..., ::2]
        y[...] = x
        return y
    return x


def wall(cubes, face):
    held = np.zeros(tuple(n+1 for n in cubes.shape), bool)
    axis, side = face
    held.swapaxes(axis, 0)[-side] = True
    return held


def attach(held, anchor, face):
    axis, side = face
    for corner in CORNERS:
        if corner[axis] == side:
            held[tuple(a+b for a, b in zip(anchor, corner, strict=True))] = True


def root_each(cubes, rng, double=False):
    comp, count = label(cubes)
    held = np.zeros(tuple(n+1 for n in cubes.shape), bool)
    for c in range(1, count+1):
        group = np.argwhere(comp == c)
        for _ in range(1+double):
            attach(held, rng.choice(group), rng.choice(FACES))
    return held


def permute(cubes, held, rng):
    axes = rng.sample(range(3), 3)
    out = cubes.transpose(axes), held.transpose(axes)
    for i in range(3):
        if rng.randrange(2):
            out = tuple(np.flip(x, axis=i) for x in out)
    return out


def small(rng):
    shape = rng.choice(((1, 1, 1), (2, 1, 1), (2, 2, 1), (3, 2, 1), (2, 2, 2),
                        (3, 3, 2), (4, 2, 2), (2, 3, 3)))
    c = np.zeros(shape, bool)
    c.flat[rng.sample(range(c.size), rng.randint(1, min(6, c.size)))] = True
    policy = rng.randrange(10)
    if policy < 2:
        h = wall(c, rng.choice(FACES))
    else:
        h = root_each(c, rng, policy == 3)
        if policy in (4, 5):
            extra = rng.sample(range(h.size), rng.randrange(h.size))
            h.flat[extra] = True
        if policy == 6:
            # Only one free vertex remains, possibly at a corner shared by eight cubes.
            eligible = np.flatnonzero(active_nodes(c) & ~h)
            if len(eligible):
                h.fill(True)
                h.flat[rng.choice(eligible)] = False
    return 'small', *permute(c, h, rng)


def larger(rng, index):
    kind = ('filament', 'bridge', 'comb', 'labyrinth', 'perforated',
            'cavity', 'islands', 'slab', 'corner')[index]
    x, y, z = rng.randint(5, 14), rng.randint(4, 9), rng.randint(3, 7)
    if kind == 'filament':
        c = np.ones((rng.choice((3, 7, 16, 31, 64, 127, 255, 511)), 1, 1), bool)
    elif kind == 'bridge':
        c = np.ones((x+4, y, z), bool)
        c[2:-2] = False
        c[:, rng.randrange(y), rng.randrange(z)] = True
    elif kind == 'comb':
        c = np.zeros((2*x, y, 2), bool)
        c[:, 0, 0] = True
        c[1::2, :, 0] = True
        c[1::4, -1, 1] = True
    elif kind == 'labyrinth':
        c = np.zeros((x, 2*y-1, 1), bool)
        c[:, ::2] = True
        c[-1, 1::4] = True
        c[0, 3::4] = True
    elif kind == 'perforated':
        c = np.ones((x, y, z), bool)
        c[1::2, 1::2, :] = False
        c[2::4, :, 1::3] = False
    elif kind == 'cavity':
        c = np.ones((x, y, z), bool)
        c[1:-1, 1:-1, 1:-1] = False
    elif kind == 'islands':
        c = np.zeros((x, y, 1), bool)
        c[:, ::2, 0] = True
    elif kind == 'slab':
        c = np.ones((x, y, 1), bool)
    else:
        c = np.zeros((x, 4, 4), bool)
        c[:x//2, :2, :2] = True
        c[x//2:, 2:, 2:] = True
    if kind in ('filament', 'bridge', 'comb', 'labyrinth', 'islands'):
        h = wall(c, (0, 0))
        if rng.randrange(3) == 0:
            h[-1] = True
    else:
        h = root_each(c, rng, rng.randrange(2))
    return kind, *permute(c, h, rng)


def unstable(rng):
    mode = rng.choice(('unanchored', 'edge', 'point', 'isolated', 'three_pins'))
    c = np.zeros((4, 4, 4), bool)
    c[0, 0, 0] = True
    h = wall(c, (0, 0))
    if mode == 'unanchored':
        h.fill(False)
    elif mode == 'edge':
        c[1, 1, 0] = True
    elif mode == 'point':
        c[1, 1, 1] = True
    elif mode == 'isolated':
        c[3, 3, 3] = True
    else:
        # Three noncollinear support nodes are mechanically enough for one
        # cube, but outside the specified complete-face proof.
        h[0, 1, 1] = False
    return mode, *permute(c, h, rng)


def geometry(rng, i):
    if i < EXHAUSTIVE:
        mask, face = divmod(i, 6)
        c = np.array([bool((mask+1) & (1 << j)) for j in range(8)]).reshape(2, 2, 2)
        return 'exhaustive', c, wall(c, FACES[face])
    j = (i-EXHAUSTIVE) % 20
    if j < 9:
        return small(rng)
    if j < 18:
        return larger(rng, j-9)
    return unstable(rng)


def binary(word):
    return struct.unpack('>d', struct.pack('>Q', word))[0]


def tiny(rng):
    return binary(rng.choice((1, 2, 3, (1 << 52)-1, rng.getrandbits(52) or 1)))


def huge(rng):
    return binary(0x7FEFFFFFFFFFFFFF-rng.randrange(256))


def arbitrary(rng):
    return binary((rng.randrange(2047) << 52) + rng.getrandbits(52))


def force(rng, n, mode):
    family = ('point', 'paired', 'dyadic', 'subnormal', 'maxfinite', 'mixed',
              'binary', 'boundary', 'fraction', 'zero')[mode]
    f = np.zeros(n)
    if family == 'zero' or n == 0:
        f.fill(-0.0)
        return family, f
    if family in ('point', 'paired'):
        n_active = 1 if family == 'point' else 2
    elif family in ('subnormal', 'maxfinite', 'mixed', 'binary'):
        n_active = min(n, rng.choice((2, 3, 5, 7, n)))
    else:
        n_active = rng.randint(1, n)
    ix = rng.sample(range(n), n_active)
    for j, i in enumerate(ix):
        if family == 'point':
            v = rng.choice((0.1, 1.0, math.pi, arbitrary(rng)))
        elif family == 'paired':
            v = 1.0 if not j else -math.nextafter(1., 2.)
        elif family == 'dyadic':
            v = math.ldexp(rng.randrange(1 << 20)+1., rng.randint(-50, 20))
        elif family == 'subnormal':
            v = tiny(rng)
        elif family == 'maxfinite':
            v = MAX if not j else huge(rng)
        elif family == 'mixed':
            v = (tiny(rng), huge(rng), 0.1)[j % 3]
        elif family == 'binary':
            v = arbitrary(rng)
        elif family == 'boundary':
            v = math.ldexp(1., rng.choice((-1074, -1022, -511, -53, -1, 0, 511, 1023)))
            v = math.nextafter(v, 0. if j % 2 else MAX)
        else:
            v = rng.choice((0.1, 1/3, 1/7, math.nextafter(1., 2.), 3/16))
        f[i] = v if family == 'paired' or rng.randrange(2) else -v
    return family, f


def make_problem(grid, family, i, rng):
    if family in ('exhaustive', 'small') or not grid.n:
        name, f = force(rng, grid.n, rng.randrange(10))
        return name, grid.exact(f)
    kind = rng.choice(('random', 'affine', 'alternating', 'point', 'rotation', 'near_max'))
    x = np.zeros(grid.n, dtype=np.int64)
    if kind in ('random', 'near_max'):
        magnitude = (1 << 20) if kind == 'random' else (1 << 32)
        gen = np.random.default_rng(rng.getrandbits(64))
        x = gen.integers(-magnitude, magnitude+1, size=grid.n, dtype=np.int64)
    elif kind in ('affine', 'rotation'):
        p, q, r = np.unravel_index(grid.free, grid.held.shape)
        v = x.reshape(-1, 3)
        v[:, 0] = r-q
        v[:, 1] = p-r
        v[:, 2] = q-p
        if kind == 'affine':
            v[:, 2] += 1+3*r+p-7*q
    elif kind == 'alternating':
        x[::2] = 1 << 20
        x[1::2] = -(1 << 20)
    if not np.any(x):
        x[rng.randrange(grid.n)] = 1

    def choose(hi):
        return rng.choice((-1074, -1073, -1022, -560, -512, -49, -12, 0, 1, 373, 492,
                           512, hi-1, hi, rng.randint(-1074, hi)))

    return kind, grid.manufactured(x, choose)


def proposals(problem, rng):
    u, f = problem.trial, problem.force
    yield 'nearest', u
    yield 'reversed', -u
    with np.errstate(under='ignore'):
        yield 'toward_zero', np.nextafter(u, 0.)
    yield 'zero', np.zeros_like(u)
    extreme = np.zeros_like(u)
    if not len(u):
        return
    extreme[::2], extreme[1::2] = MAX, -MAX
    yield 'max_alternating', extreme
    # Split signs and include both tiny and huge components.
    impulse = np.zeros_like(u)
    impulse[rng.randrange(len(u))] = tiny(rng)
    impulse[rng.randrange(len(u))] = -arbitrary(rng)
    yield 'impulse', impulse
    if rng.randrange(2):
        yield 'subnormal', np.full_like(u, tiny(rng))
    else:
        amp = max(map(abs, f), default=0.)
        shift = math.frexp(amp)[1]-52 if amp else 0
        # A trial just to one side of an integer-witness rounding boundary.
        try:
            val = math.ldexp((1872/5)*(rng.randint(1, 1024)+.5), shift)
        except OverflowError:
            val = MAX
        half = np.full_like(u, val)
        half[1::2] = math.nextafter(val, 0.)
        yield 'near_half', half
    if len(u) <= 300:
        v = np.array([arbitrary(rng)*rng.choice((-1, 1)) for _ in range(len(u))])
        yield 'random_words', v


def malformed_cases(cls):
    """Cheap probes of unsupported arrays, shapes, forces and topologies."""
    c = np.ones((1, 1, 1), bool)
    h = wall(c, (0, 0))
    f = np.zeros((*h.shape, 3))
    probes = [(~c, h, f), (c, ~np.ones_like(h), f), (c.astype(int), h, f),
              (c, h.astype(int), f), (c, h, f.astype(np.float32)),
              (c, h, f[..., 1:]), (c, h[0], f), (c[0], h, f)]
    for val in (1., -1., sys.float_info.min, binary(1), math.nan, math.inf, -math.inf):
        g = f.copy()
        g[0, 0, 0, 0] = val
        probes.append((c, h, g))
        if not math.isfinite(val):
            r = f.copy()
            r[1, 0, 0, 2] = val
            probes.append((c, h, r))
    padded = np.zeros((2, 2, 2), dtype=bool)
    padded[0, 0, 0] = True
    h2 = wall(padded, (0, 0))
    g2 = np.zeros((*h2.shape, 3))
    g2[-1, -1, -1, -1] = binary(1)
    probes.append((padded, h2, g2))
    for args in probes:
        try:
            cls(*args)
        except ValueError:
            continue
        raise AssertionError('malformed input accepted')
    f[1, 0, 0, 0] = 1.
    cert = cls(c, h, f)
    failures = [np.ones(13), np.ones((12, 1)), np.ones((1, 2, 2, 3))]
    failures += [np.full(12, v) for v in (math.nan, math.inf, -math.inf)]
    for v in failures:
        try:
            cert.bounds(v)
        except (ValueError, ArithmeticError):
            continue
        raise AssertionError('malformed displacement accepted')
    return len(probes)+len(failures)
