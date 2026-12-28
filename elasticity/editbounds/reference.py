"""Independent full re-solves. No condensation, Gram cache or low-rank update.

Exact checks use rational arithmetic and the tensor formula for the element
stiffness. Timings use an independently assembled double-precision banded SPD
solve. Both keep the fixed mesh assembly, then refactor the *entire* matrix.
"""

from __future__ import annotations

import numpy as np
from scipy.linalg import solveh_banded

from .model import CAP_FORCE, COORDS, EPS, QM, TETS, Design, Mesh, Q, dofs


def tensor_element(coords, mu):
    """Gradient of each barycentric coordinate via a 3-by-3 edge system."""
    edge = QM([[p[j] - coords[0][j] for j in range(3)] for p in coords[1:]])
    v = abs(edge.det()) / 6
    G = edge.inv().transpose()
    g = [[-sum(G[i, j] for i in range(3)) for j in range(3)]] + G.tolist()
    k = QM(12, 12)
    for a in range(4):
        for b in range(4):
            prod = sum(x * y for x, y in zip(g[a], g[b]))
            for i in range(3):
                for j in range(3):
                    k[3 * a + i, 3 * b + j] = (
                        v
                        * mu
                        * (
                            g[a][i] * g[b][j]
                            + g[a][j] * g[b][i]
                            + (prod if i == j else 0)
                        )
                    )
    return k, QM(g)


def tensor_moment(G, mu, values):
    """Fourth power via 3/2 times the squared Frobenius norm of deviatoric stress."""
    grad = QM(4, 3, values).transpose() * G
    sigma = (grad + grad.transpose()) * mu
    tr = sum(sigma[i, i] for i in range(3))
    for j in range(3):
        sigma[j, j] -= tr / 3
    q = Q(3, 2) * sum(x * x for x in sigma.entries())
    return q * q


def exact_assemble(K, element, ix, sign=1):
    for i, row in enumerate(ix):
        if row >= 0:
            for j, col in enumerate(ix):
                if col >= 0:
                    K[row, col] += sign * element[i, j]


class ExactFull:
    """Small meshes. Outputs are C, two signed displacements and stress^4."""

    def __init__(self, mesh: Mesh):
        self.mesh = mesh
        self.K = QM(mesh.n, mesh.n)
        self.elements = []
        for j in range(mesh.nc):
            nodes = mesh.cell(j)
            for t in TETS:
                ix = dofs([nodes[i] for i in t])
                Ke, G = tensor_element([COORDS[i] for i in t], Q(1))
                self.elements.append((ix, G, Q(1), Ke))
                exact_assemble(self.K, Ke, ix)

    def solve(self, design: Design | None = None, holes=()):
        m = self.mesh
        n = m.n + (design.private if design is not None else 0)
        f = QM(n, 1)
        for i, val in m.loads().items():
            f[i, 0] = val
        if design is None:
            K = QM(self.K)
        else:
            pad = n - m.n
            K = QM(
                [row + [0] * pad for row in self.K.tolist()]
                + [[0] * n for _ in range(pad)]
            )
        omitted = set(holes)
        for k in omitted:
            ix, _, _, Ke = self.elements[k]
            exact_assemble(K, Ke, ix, -1)
        extra = []
        if design is not None:
            nodes = (*m.trace, *range(m.n // 3, n // 3))
            pts, cells = design.geometry()
            for t, mu in cells:
                ix = dofs([nodes[i] for i in t])
                Ke, G = tensor_element([pts[i] for i in t], mu)
                extra.append((ix, G, mu, Ke))
                exact_assemble(K, Ke, ix)
            for j, val in enumerate(CAP_FORCE):
                f[m.n + j, 0] = val
        u = K.solve(f, algorithm="dixon")
        if K * u != f:
            raise ArithmeticError("nonzero exact reference residual")
        values = u.entries()
        moment = EPS**4
        for j, (ix, G, mu, _) in enumerate(self.elements + extra):
            if j not in omitted:
                moment += tensor_moment(
                    G, mu, [values[i] if i >= 0 else Q(0) for i in ix]
                )
        return ((f.transpose() * u)[0, 0], *(values[i] for i in m.observations), moment)


def exact_misses(box, truth):
    """Test without taking a floating root or applying any tolerance."""
    bad = [k for k in range(3) if not (box.lo[k] <= truth[k] <= box.hi[k])]
    if (box.lo[3] > 0 and box.lo[3] ** 4 > truth[3]) or (
        box.hi[3] < 0 or box.hi[3] ** 4 < truth[3]
    ):
        bad.append(3)
    return bad


def element_array(x, mu):
    """Separate batched, double-precision tensor assembly for the timing solver."""
    edges = x[:, 1:] - x[:, :1]
    vol = np.abs(np.linalg.det(edges)) / 6
    g = np.linalg.inv(edges).transpose(0, 2, 1)
    g = np.concatenate([-g.sum(axis=1, keepdims=True), g], axis=1)
    prod = np.einsum("nai,nbi->nab", g, g)
    stiff = (
        np.einsum("nab,ij->naibj", prod, np.eye(3))
        + np.einsum("nai,nbj->naibj", g, g)
        + np.einsum("naj,nbi->naibj", g, g)
    ).reshape(-1, 12, 12)
    return stiff * (mu * vol)[:, None, None], g


def moment_array(local_u, grads, mu):
    """One value for every active tetrahedron, computed from its full displacement."""
    grad = local_u.reshape(-1, 4, 3).transpose(0, 2, 1) @ grads
    d0, d1, d2 = grad[:, 0, 0], grad[:, 1, 1], grad[:, 2, 2]
    sh = (
        (grad[:, 0, 1] + grad[:, 1, 0]) ** 2
        + (grad[:, 1, 2] + grad[:, 2, 1]) ** 2
        + (grad[:, 2, 0] + grad[:, 0, 2]) ** 2
    )
    q = (2 * ((d0 - d1) ** 2 + (d1 - d2) ** 2 + (d2 - d0) ** 2) + 3 * sh) * mu**2
    return q * q


def band_indices(idx):
    i, j = np.tril_indices(12)
    rows, cols = idx[:, i], idx[:, j]
    ok = (rows >= 0) & (cols >= 0)
    return ((np.abs(rows - cols)[ok], np.minimum(rows, cols)[ok]), (i, j, ok))


class BandedFull:
    """Reuse just the fixed assembly. Re-factor every candidate with LAPACK DPBSV."""

    def __init__(self, mesh: Mesh):
        self.mesh = mesh
        ids = np.asarray([mesh.cell(i) for i in range(mesh.nc)])[:, np.asarray(TETS)]
        self.ids = (3 * ids[..., None] + np.arange(3)).reshape(-1, 12)
        coords = np.array(COORDS, dtype=float)[np.asarray(TETS)]
        stiff, grad = element_array(coords, np.ones(6))
        self.stiff = stiff
        self.grad = np.tile(grad, (mesh.nc, 1, 1))
        ii, (i, j, ok) = band_indices(self.ids)
        self.bw = int(ii[0].max() + 1)
        self.K = np.zeros((self.bw, mesh.n), order="F")
        np.add.at(self.K, ii, np.tile(stiff[:, i, j], (mesh.nc, 1))[ok])
        self.f = np.zeros(mesh.n)
        for k, v in mesh.loads().items():
            self.f[k] = float(v)
        self.gather = np.where(self.ids < 0, mesh.n, self.ids)

    def solve(self, design: Design | None = None, holes=()):
        m = self.mesh
        if design is not None:
            n = m.n + design.private
            f = np.zeros(n)
            f[: m.n] = self.f
            f[m.n : m.n + 3] = CAP_FORCE
            nodes = np.array((*m.trace, *range(m.n // 3, n // 3)))
            pts, cells = design.geometry()
            t = np.array([c for c, _ in cells])
            mu = np.array([v for _, v in cells], dtype=float)
            local = (3 * nodes[t, None] + np.arange(3)).reshape(-1, 12)
            stiff, g = element_array(np.array(pts, dtype=float)[t], mu)
            ii, (i, j, ok) = band_indices(local)
            bw = max(self.bw, int(ii[0].max() + 1))
            K = np.zeros((bw, n), order="F")
            K[: self.bw, : m.n] = self.K
            np.add.at(K, ii, stiff[:, i, j][ok])
        else:
            K, f = self.K.copy(order="F"), self.f
        if len(holes):
            ks = np.array(tuple(holes), dtype=int)
            ii, (i, j, ok) = band_indices(self.ids[ks])
            np.add.at(K, ii, -self.stiff[ks % 6][:, i, j][ok])
        u = solveh_banded(K, f, lower=True, overwrite_ab=True, check_finite=False)
        v = np.empty(m.n + 1)
        v[: m.n], v[-1] = u[: m.n], 0
        moments = moment_array(v[self.gather], self.grad, 1.0)
        if len(holes):
            moments[ks] = 0.0
        h = float(EPS) ** 4 + moments.sum()
        if design is not None:
            h += moment_array(u[local], g, mu).sum()
        return (float(f @ u), *(float(u[j]) for j in m.observations), float(h**0.25))
