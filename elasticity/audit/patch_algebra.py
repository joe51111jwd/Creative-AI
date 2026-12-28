"""Check Expanding.refine against 24 exact solutions on a 3 × 2 × 2 beam.

Reconstruct each tetrahedron from affine interpolation and physical stress,
then solve the intact, cut, adjoint and local Neumann problems in rationals.
Check dyadic budgets, both midpoint identities, the stress remainder and
the final work and rooted bounds. Twelve side-two patches meet the clamp
and twelve are free. Run with python -m audit.patch_algebra.
"""

from __future__ import annotations

from itertools import permutations, product

from flint import fmpq as Q
from flint import fmpq_mat as M

from editbounds.expanding import _B as B
from editbounds.expanding import (
    _BITS_LOCAL,
    Expanding,
    _block,
    _indices,
    _moment,
    _right_sizing,
    _system,
)
from editbounds.model import Mesh

# Lexicographic node order and all six monotone paths of a cube.
TETS = [(0, a, a + b, 7) for a, b, _ in permutations((4, 2, 1))]
REG = Q(1, 1000) ** 4
CASES = tuple(6 * cube + k for cube in (0, 3, 8, 11) for k in range(6))


def vq(x):
    return M(len(x), 1, list(map(Q, x)))


def dot(x, y):
    return (x.transpose() * y)[0, 0]


def pick(x, s):
    return M(len(s), 1, [x[int(i), 0] for i in s])


def principal(K, s):
    return M(len(s), len(s), [K[int(i), int(j)] for i in s for j in s])


def full(x, s, n):
    v = M(n, 1)
    for i, j in enumerate(s):
        v[int(j), 0] = x[i, 0]
    return v


def absmax(x):
    return max(map(abs, x.entries()), default=Q(0))


def abssum(x):
    return sum(map(abs, x.entries()))


# Build via affine interpolation and exact physical stress. No K, gradient or
# integer stencil helper from the solver enters the oracle.
def template(t):
    """Build each stiffness and von Mises form by polarization on basis fields."""
    coords = list(product(range(2), repeat=3))
    p = M([[1, *coords[i]] for i in t]).inv()
    base = []
    for j in range(12):
        node, c = divmod(j, 3)
        d = [[p[i + 1, node] * int(c == k) for i in range(3)] for k in range(3)]
        tr = sum(d[k][k] for k in range(3))
        stress = [
            [d[i][k] + d[k][i] + int(i == k) * tr for k in range(3)] for i in range(3)
        ]
        base.append((d, stress))

    def inner(d, s):
        return sum(d[i][k] * s[i][k] for i in range(3) for k in range(3))

    def vmi(s, t):
        return Q(3, 2) * inner(s, t) - Q(1, 2) * sum(s[k][k] for k in range(3)) * sum(
            t[k][k] for k in range(3)
        )

    return (
        M([[inner(d, s) / 6 for _, s in base] for d, _ in base]),
        M([[vmi(s, t) for _, t in base] for _, s in base]),
    )


TEMPLATES = [template(t) for t in TETS]


def assembly(dims):
    nx, ny, nz = dims
    n = 3 * (nx + 1) * (ny + 1) * (nz + 1)
    K = M(n, n)
    data = []
    for X, Y, Z in product(range(nx), range(ny), range(nz)):
        ids = [
            ((X + a) * (ny + 1) + (Y + b)) * (nz + 1) + (Z + c)
            for a, b, c in product(range(2), repeat=3)
        ]
        for tt, (ke, ve) in zip(TETS, TEMPLATES, strict=True):
            s = [3 * ids[i] + c for i in tt for c in range(3)]
            for j1, i1 in enumerate(s):
                for j2, i2 in enumerate(s):
                    K[i1, i2] += ke[j1, j2]
            data.append((s, ke, ve))
    return K, data


def drop(data, n, hole):
    s, ke, _ = data[hole]
    D = M(n, n)
    for i, k in enumerate(s):
        for j, index in enumerate(s):
            D[k, index] = ke[i, j]
    return D


def moment(data, x, hole=None):
    """Return the unregularized fourth moment, quarter-gradient and peak square."""
    g = M(x.nrows(), 1)
    m = Q(0)
    peak = Q(0)
    for h, (s, _, H) in enumerate(data):
        if h == hole:
            continue
        a = pick(x, s)
        ha = H * a
        q = dot(a, ha)
        assert q >= 0
        peak = max(peak, q)
        m += q * q
        for i, k in enumerate(s):
            g[k, 0] += q * ha[i, 0]
    return m, g, peak


def solved(A, F, slots):
    return full(principal(A, slots).solve(pick(F, slots)), slots, A.nrows())


def energy(A, x):
    return dot(x, A * x)


def run():
    if not __debug__:
        raise RuntimeError("this audit requires Python assertions")
    mesh = Mesh(3, 2, 2)
    solver = Expanding.prepare(mesh)
    K, data = assembly((3, 2, 2))
    Kb, blockdata = assembly((2, 2, 2))
    n = K.nrows()
    nb = Kb.nrows()
    assert mesh.block == 27 and B == 1 << 112
    free = range(27, n)
    f = M(n, 1)
    for j, vj in enumerate((Q(1, 5), Q(1, 10), Q(-1, 4))):
        f[n - 3 + j, 0] = vj
    v = solved(K, f, free)
    m0, g, peak0 = moment(data, v)
    y = solved(K, g, free)
    assert absmax(v * B - vq(solver.v)) <= solver.ev
    assert absmax(y * B - vq(solver.y)) <= solver.ey
    assert solver.base[0] <= m0 + REG <= solver.base[1]
    assert solver.q0 >= peak0

    def case(hole):
        block = _block(2)
        start, h, lo, hi = _right_sizing(mesh, hole, 2)
        ids = _indices(mesh, start, block)
        origin = 0 if hole < 24 else 1
        assert start == (origin, 0, 0) and h == hole - 24 * origin
        assert ids.tolist() == list(range(27 * origin, 27 * origin + nb))
        assert bool(lo[0]) == (origin == 0)
        sfree = range(27, nb) if origin == 0 else range(nb)
        p = _system(2, h, lo, hi)
        lost = drop(data, n, hole)
        D = drop(blockdata, nb, h)
        P = Kb - D
        A = M(K)
        for i, a0 in enumerate(ids):
            for j, b0 in enumerate(ids):
                A[int(a0), int(b0)] -= Kb[i, j]
        u = solved(K - lost, f, free)
        e = u - v
        x = pick(e, ids)
        rv = pick(v, ids)
        ry = pick(y, ids)
        F = D * rv
        ky = D * ry
        # Check the free rigid modes even on rows omitted by the numerical gauge.
        pn = solved(P, F, p.N.slots)
        assert absmax(pick(P * pn - F, sfree)) == 0
        assert absmax(pick(A * e + full(P * x - F, ids, n), free)) == 0

        # Primal integer right-hand side, fields and unscaled energy estimates.
        v0, y0 = solver.v[ids], solver.y[ids]
        df = sum(abs(p.drop.ravel())) * solver.ev
        dky = sum(abs(p.drop.ravel())) * solver.ey
        F0, KY0 = p.rhs(v0), p.rhs(y0)
        assert abssum(60 * B * F - vq(F0)) <= df
        assert abssum(60 * B * ky - vq(KY0)) <= dky
        nz, dz, pnz, pdz, eta, gap = p.pair(F0, df, 0)
        Z, d = (vq(vector) / B for vector in (nz, dz))
        assert 60 * B * P * Z == vq(pnz)
        assert 60 * B * P * d == vq(pdz)
        assert absmax(pick(A * full(d, ids, n), free)) == 0
        assert energy(P, pn - Z) <= eta**2
        assert energy(P, Z - d) <= gap**2
        t = (d + Z) / 2
        assert B * t == vq((dz + nz) // 2)
        assert 60 * B * P * t == vq((pdz + pnz) // 2)
        assert 4 * (energy(A, e) + energy(P, x - (pn + d) / 2)) == energy(P, pn - d)
        assert energy(A, e) + energy(P, x - t) == energy(P, Z - d) / 4 + dot(
            x - d, F - P * Z
        )

        # Quarter-gradients are scaled by B cubed. The deleted sample vanishes.
        old = _moment(block, v0, solver.ev)
        new = _moment(block, v0 + (dz + nz) // 2, solver.ev, h)
        m_old, g_old, q_old = moment(blockdata, rv)
        m_new, g_new, q_new = moment(blockdata, rv + t, h)
        for expected, mom, grad, peak in (
            (old, m_old, g_old, q_old),
            (new, m_new, g_new, q_new),
        ):
            assert abssum(B**3 * grad - vq(expected.gradient)) <= expected.grad_error
            assert abs(B**4 * mom - expected.value) <= expected.value_error
            assert B**2 * peak <= expected.high
        rhs = (KY0 << (2 * _BITS_LOCAL)) + 60 * (new.gradient - old.gradient)
        dh = dky * B**2 + 60 * (old.grad_error + new.grad_error)
        hstar = ky + g_new - g_old
        assert abssum(vq(rhs) - 60 * B**3 * hstar) <= dh
        qw, bw, pqw, pbw, theta, dualgap = p.pair(rhs, dh, 2 * _BITS_LOCAL)
        q, b = (vq(vector) / B for vector in (qw, bw))
        assert 60 * B * P * q == vq(pqw)
        assert 60 * B * P * b == vq(pbw)
        w = solved(P, hstar, p.N.slots)
        assert absmax(pick(P * w - hstar, sfree)) == 0
        assert absmax(pick(A * full(b, ids, n), free)) == 0
        assert energy(P, w - q) <= theta**2
        assert energy(P, q - b) <= dualgap**2

        # The reported radius and center must apply to the actual shifted field.
        res = solver.refine(hole, 2)
        assert res.radius == gap / 2 + eta and res.dual == dualgap + theta
        assert energy(A, e) + energy(P, x - t) <= res.radius**2
        c = dot(ry, F) - dot(g_old - ky, t) + dot(F - P * t, b)
        T = dot(g, e) - dot(g_old, x) + dot(g_new, x - t)
        assert T - c == dot(x - t, P * (w - b))
        assert abs(c - res.center) <= res.center_error
        assert abs(T - res.center) <= res.dual * res.radius + res.center_error
        assert res.moment[0] <= m0 - m_old + m_new + REG <= res.moment[1]
        assert res.qmax >= q_new and res.qmax >= peak0
        m1, _, _ = moment(data, u, hole)
        rem = m1 - (m0 - m_old + m_new) - 4 * T
        assert rem >= 0
        # Compare with the exact Taylor remainder by squaring only a positive excess.
        variance = 18 * res.radius**2
        excess = rem - variance * (6 * res.qmax + variance)
        assert excess <= 0 or excess**2 <= 16 * res.qmax * variance**3
        assert 0 <= res.stress[0] <= res.stress[1]
        assert res.stress[0] ** 4 <= m1 + REG <= res.stress[1] ** 4

        # Test the conforming floor and the Neumann ceiling before rounding.
        work = dot(f, u)
        assert work == dot(f, v) + dot(rv, F) + dot(x, F)
        assert (
            2 * dot(d, F) - energy(P, d)
            <= dot(x, F)
            <= 2 * dot(Z, F) - energy(P, Z) + eta**2
        )
        assert res.work[0] <= work <= res.work[1]
        return int(lo[0])

    clamped = 0
    for hole in CASES:
        try:
            clamped += case(hole)
        except AssertionError as err:
            raise AssertionError(f"exact expansion check failed at cut {hole}") from err
    assert clamped == 12 and len(CASES) == 24
    print(
        f"Passed {len(CASES)} exact expansion checks ({clamped} clamped, {len(CASES) - clamped} free)."
    )


if __name__ == "__main__":
    run()
