"""Integer witness replay, small exact comparisons and public API regressions."""

import json
import math
import platform
from collections import deque
from fractions import Fraction
from itertools import product
from pathlib import Path

import numpy as np
import pytest

from . import Certificate, judge
from .element import CORNERS, A
from .judge import _decision


def add(x, y):
    return tuple(a + b for a, b in zip(x, y, strict=True))


def replay(cubes, held, force, field):
    """Slow Python-integer replay. Sum each subtree directly about its face."""
    cells = [tuple(map(int, p)) for p in np.argwhere(cubes)]
    vertices = {c: [add(c, u) for u in CORNERS] for c in cells}
    free = sorted({v for c in cells for v in vertices[c] if not held[v]})
    idx = {v: i for i, v in enumerate(free)}
    f = [float(a) for v in free for a in force[v]]
    s = min(
        52 - math.frexp(max(map(abs, f)))[1], 54 - math.frexp(max(map(abs, field)))[1]
    )
    d = Fraction(2) ** s
    X = [round(math.ldexp(float(v), s) * (5 / 1872)) for v in field]
    Y = [0] * len(X)
    for c in cells:
        ids = [
            3 * idx[v] + a if v in idx else None for v in vertices[c] for a in range(3)
        ]
        xx = [X[i] if i is not None else 0 for i in ids]
        for i, row in zip(ids, A.tolist(), strict=True):
            if i is not None:
                Y[i] += sum(a * x for a, x in zip(row, xx, strict=True))
    Q = sum(x * y for x, y in zip(X, Y, strict=True))
    fmin = fmax = 0
    g = [0] * len(X)
    err = [0] * len(free)
    for i, (u, x, y) in enumerate(zip(f, X, Y, strict=True)):
        l = math.floor(Fraction(u) * d)
        h = math.ceil(Fraction(u) * d)
        fmin += min(x * l, x * h)
        fmax += max(x * l, x * h)
        g[i] = l + h - 2 * y
        err[i // 3] += h - l

    dirs = tuple(product(range(3), range(2)))

    def center(c, a, b):
        return tuple(2 * c[j] + (2 * b if j == a else 1) for j in range(3))

    edges = {}
    queue = deque()
    for c in cells:
        for a, b in dirs:
            if all(held[v] for v in vertices[c] if v[a] == c[a] + b):
                edges[c] = None, center(c, a, b)
                queue.append(c)
                break
    donors = {c: [] for c in cells}
    owners = set()
    order = []
    while queue:
        c = queue.popleft()
        order.append(c)
        for v in vertices[c]:
            if v in idx and v not in owners:
                owners.add(v)
                donors[c].append(v)
        for a, b in dirs:
            other = list(c)
            other[a] += 2 * b - 1
            other = tuple(other)
            if other in vertices and other not in edges:
                edges[other] = c, center(c, a, b)
                queue.append(other)
    assert len(order) == len(cells)
    D = max(cubes.shape)
    bound = 2 * D * sum(abs(z) + err[i // 3] for i, z in enumerate(g))
    k = max(bound.bit_length() - 48, 0)

    def sq(z, rad):
        return ((abs(z) + rad + (1 << k) - 1) >> k) ** 2

    T = 2 * sum(sq(z, err[i // 3]) for i, z in enumerate(g))
    for c in reversed(order):
        parent, p = edges[c]
        F = [0] * 3
        M = [0] * 3
        E = 0
        for v in donors[c]:
            i = idx[v]
            E += err[i]
            r = [2 * v[a] - p[a] for a in range(3)]
            t = g[3 * i : 3 * i + 3]
            for a in range(3):
                b = (a + 1) % 3
                e = (a + 2) % 3
                F[a] += t[a]
                M[a] += r[b] * t[e] - r[e] * t[b]
        T += sum(sq(u, E) for u in F) + sum(sq(u, 2 * D * E) for u in M)
        if parent is not None:
            donors[parent].extend(donors[c])
    return Q, fmin, fmax, T, s, k


def test_element_and_spectrum():
    data = json.loads(Path(__file__).with_name("element.json").read_text())
    assert A.tolist() == data
    assert np.array_equal(A, A.T)
    assert np.all(abs(A).sum(axis=1) == 472)
    # Exact annihilating polynomial plus traces of powers determine multiplicities.
    multiplicities = {0: 6, 24: 2, 44: 3, 72: 3, 96: 1, 144: 8, 468: 1}
    I = np.eye(24, dtype=object)
    T = I
    B = I
    for k, root in enumerate(multiplicities):
        assert np.trace(B) == sum(m * lam**k for lam, m in multiplicities.items())
        T = T @ (A - root * I)
        B = B @ A
    assert np.all(T == 0)


@pytest.mark.parametrize("axis,side", list(product(range(3), range(2))))
def test_subtree_and_integer_sums(axis, side):
    rng = np.random.default_rng([740, axis, side])
    cubes = np.ones((4, 3, 3), bool)
    cubes[1:3, 1, 1] = False
    held = np.zeros((5, 4, 4), bool)
    wall = [slice(None)] * 3
    wall[axis] = 0 if not side else -1
    held[tuple(wall)] = True
    f = rng.normal(size=(*held.shape, 3))
    f[held] = 0.0
    for exponent in (-600, 0, 430):
        force = np.ldexp(f, exponent)
        cert = Certificate(cubes, held, force)
        v = np.ldexp(rng.normal(size=3 * len(cert.free)), exponent)
        expected = replay(cubes, held, force, v)
        assert cert._sums(v) == expected
        Q, a, b, T, s, k = expected
        d = Fraction(2) ** s
        floor = Fraction(1872 * max(0, a, -b) ** 2, 5 * Q) / d**2
        ceiling = Fraction(1872 * (2 * b - Q) + 78 * (T << (2 * k)), 5) / d**2
        lo, hi = cert.bounds(v)
        assert 0 <= lo <= floor <= ceiling <= hi
        assert math.nextafter(lo, math.inf) > floor
        assert math.nextafter(hi, -math.inf) < ceiling
        assert cert.bounds(v, upper=False) == (lo, math.inf)


def make_cube():
    c = np.ones((1, 1, 1), bool)
    h = np.zeros((2, 2, 2), bool)
    h[0] = True
    f = np.zeros((*h.shape, 3))
    f[1, 1, 1, 2] = 1.0
    return c, h, f


def test_exact_tiny_and_stream():
    from audit.brick_oracle import Grid

    c, h, f = make_cube()
    grid = Grid(c, h)
    exact = grid.exact(f[~h].ravel())
    cert = Certificate(c, h, f)
    for trial in [exact.trial, -exact.trial, np.zeros(12), np.arange(12)]:
        lo, hi = cert.bounds(trial)
        assert lo <= exact.truth <= hi
        assert (lo, hi) == cert.bounds(grid.unpack(trial, fill=999.0))
    mem = {}
    for bound, verdict in [
        (math.inf, "wins"),
        (exact.truth * 2, "wins"),
        (exact.truth / 2, "loses"),
    ]:
        lo, hi, result = judge(c, h, f, bound, mem)
        assert result == verdict and lo <= exact.truth <= hi
        if bound == math.inf:
            assert Fraction(hi) <= Fraction(lo) * Fraction(21, 20)
    assert _decision(1.0, 2.0, (2, 1)) == "unresolved"
    assert _decision(1.0, 2.0, (1, 1)) == "loses"
    assert _decision(1.0, 2.0, ((1 << 64) + 1, 1 << 64)) == "unresolved"
    assert _decision(1.0, 2.0, ((1 << 65) + 1, 1 << 64)) == "wins"


def test_unsupported_geometry_and_force_fail_closed():
    c, h, f = make_cube()
    h[0, 0, 0] = False
    with pytest.raises(ValueError, match="clamped"):
        Certificate(c, h, f)
    assert judge(c, h, f, 1.0, {}) == (0.0, math.inf, "unresolved")
    h[0] = True
    f[0, 0, 0, 0] = 1.0
    with pytest.raises(ValueError, match="outside"):
        Certificate(c, h, f)
    f.fill(0)
    assert judge(c, h, f, math.inf, {}) == (0.0, 0.0, "wins")
    assert judge(c, h, f, 0.0, {}) == (0.0, 0.0, "loses")
    f[-1, 1, 1, 1] = np.nan
    assert judge(c, h, f, 1.0, {}) == (0.0, math.inf, "unresolved")


def test_thin_bridge_and_two_anchored_components():
    c = np.zeros((10, 5, 4), bool)
    c[:3] = True
    c[-3:] = True
    c[:, 1, 2] = True
    h = np.zeros((11, 6, 5), bool)
    h[0] = True
    f = np.zeros((*h.shape, 3))
    f[-1, -1, -1, 2] = 1.0
    memo = {}
    lo, hi, verdict = judge(c, h, f, math.inf, memo)
    assert verdict == "wins" and 0 < lo <= hi <= 1.05 * lo
    c[5] = False
    assert judge(c, h, f, lo, memo) == (0.0, math.inf, "unresolved")
    h[-1] = True
    f.fill(0.0)
    f[-2, 0, 0, 0] = 1.0
    assert judge(c, h, f, math.inf, {})[2] == "wins"


@pytest.mark.skipif(
    platform.machine() not in {"x86_64", "amd64"}, reason="x86 MXCSR probe"
)
def test_mxcsr_regression(tmp_path):
    from audit.brick_ieee import helper
    from audit.brick_oracle import Grid

    c, h, _ = make_cube()
    grid = Grid(c, h)
    v = np.zeros(12)
    v[-1] = math.ldexp(1.0, -515)
    v[-4] = -math.nextafter(v[-1], 0.0)
    problem = grid.exact(v)
    force = grid.unpack(v)
    cert = Certificate(c, h, force)
    env = helper(tmp_path)
    for rnd, mode in product(range(4), repeat=2):
        assert env.choose(rnd, mode) == 0
        try:
            if mode:
                with pytest.raises(ArithmeticError, match="gradual"):
                    cert.bounds(-problem.trial)
                with pytest.raises(ArithmeticError, match="gradual"):
                    Certificate(c, h, force)
                result = judge(c, h, force, 1.0, {})
                assert result == (0.0, math.inf, "unresolved")
            else:
                endpoints = cert.bounds(-problem.trial)
        finally:
            assert env.restore() == 0
        if not mode:
            assert Fraction(endpoints[0]) <= problem.truth <= Fraction(endpoints[1])


def test_zero_residual_dyadic_and_outward_rounding():
    """The exact FE equation can produce a zero-width public interval."""
    from audit.brick_oracle import Grid

    c, h, _ = make_cube()
    grid = Grid(c, h)
    x = np.array([3, -5, 7, 2, 8, -4, 0, 1, 5, 3, 4, -2], dtype=np.int64)
    force = grid.unpack(np.ldexp(5.0 * grid.multiply(x), -15))
    v = np.ldexp(1872.0 * x, -15)
    true = grid.exact(force[~h].ravel()).truth
    cert = Certificate(c, h, force)
    assert cert._sums(v)[3] == 0
    lo, hi = cert.bounds(v)
    assert Fraction(lo) == true == Fraction(hi)


def test_close_parallel_arms_with_split_coarse_support():
    """Two nearby arms have different loads but share no tip nodes."""
    from .judge import Options, solve

    c = np.zeros((16, 5, 2), bool)
    c[:, 0, :] = True
    c[:, 3, :] = True
    c[:2, :, :] = True
    h = np.zeros((17, 6, 3), bool)
    h[0] = True
    f = np.zeros((*h.shape, 3))
    f[-1, 0, 1, 1] = 1.0
    f[-1, 4, 1, 1] = -1.0
    results = []
    for split in (True, False):
        lo, hi, verdict = solve(c, h, f, math.inf, {}, Options(stride=3, split=split))
        assert verdict == "wins"
        results.append((lo, hi))
    assert max(lo for lo, _ in results) <= min(hi for _, hi in results)
