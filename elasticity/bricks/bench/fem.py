"""Two independent 3D unit-brick assemblies for E = 1 and nu = 3/10."""

from itertools import product

import numpy as np
from numba import njit
from scipy import sparse

OFFSETS = np.array(list(product((0, 1), repeat=3)), dtype=np.int32)


def stiffness_gauss():
    """Engineering strain Voigt convention, 2x2x2 Gauss rule on [0,1]^3."""
    nu = 0.3
    lam, mu = nu / ((1 + nu) * (1 - 2 * nu)), 1 / (2 * (1 + nu))
    D = np.diag([2 * mu] * 3 + [mu] * 3)
    D[:3, :3] += lam
    K = np.zeros((24, 24))
    for point in product((0.5 - 0.5 / np.sqrt(3), 0.5 + 0.5 / np.sqrt(3)), repeat=3):
        p = np.asarray(point)
        B = np.zeros((6, 24))
        for a, vertex in enumerate(OFFSETS):
            vals = np.where(vertex, p, 1 - p)
            dx, dy, dz = (2 * vertex - 1) * np.prod(vals) / vals
            B[:, 3 * a : 3 * a + 3] = [
                [dx, 0, 0],
                [0, dy, 0],
                [0, 0, dz],
                [dy, dx, 0],
                [dz, 0, dx],
                [0, dz, dy],
            ]
        K += (B.T @ D @ B) / 8
    return (K + K.T) * 0.5


def stiffness_integer():
    """Exact tensor-product integration, scaled by 72*26 = 1872.

    The 1D shape-function integrals have denominators 6 (neither
    differentiated), 2 (one derivative), and 1 (both derivatives).
    For G_ij = integral d_i N_a d_j N_b, 72 * G_ij is integral.
    Lambda = 15/26 and mu = 10/26.
    """
    out = np.empty((24, 24), dtype=np.int32)
    for a, u in enumerate(OFFSETS):
        for b, v in enumerate(OFFSETS):
            G = np.empty((3, 3), dtype=np.int32)
            for i, j in product(range(3), repeat=2):
                num, den = (2 * u[i] - 1) * (2 * v[j] - 1), 1
                for k in range(3):
                    if k != i and k != j:
                        den *= 3 if u[k] == v[k] else 6
                    elif i != j:
                        den *= 2
                if 72 % den:
                    raise ArithmeticError("unexpected nonintegral tensor-product weight")
                G[i, j] = num * (72 // den)
            out[3 * a : 3 * a + 3, 3 * b : 3 * b + 3] = (
                15 * G + 10 * G.T + 10 * np.trace(G) * np.eye(3, dtype=np.int32)
            )
    return out


KE = stiffness_gauss()
SCALE = 1872
KE_INT = stiffness_integer()
if not np.allclose(KE, KE_INT / SCALE, rtol=0, atol=2e-16):
    raise ArithmeticError("inconsistent Q1 stiffness matrices")
BLOCKS = np.ascontiguousarray(KE.reshape(8, 3, 8, 3).transpose(0, 2, 1, 3))
SLOT = 13 + (OFFSETS[None, :, :] - OFFSETS[:, None, :]) @ np.array([9, 3, 1], dtype=np.int32)


def check_inputs(cubes, held, force):
    if (
        not all(isinstance(a, np.ndarray) for a in (cubes, held, force))
        or cubes.ndim != 3
        or cubes.dtype != np.bool_
        or min(cubes.shape) < 1
        or held.shape != tuple(i + 1 for i in cubes.shape)
        or held.dtype != np.bool_
        or force.shape != (*held.shape, 3)
        or force.dtype != np.float64
        or not np.isfinite(force).all()
        or not np.any(force)
    ):
        raise ValueError("expected boolean cells/held and a nonzero, finite float64 nodal load")
    if held.size > 2**24:
        raise ValueError("grid exceeds the supported certificate size")


def _nodes(cubes, held, force):
    check_inputs(cubes, held, force)
    _, ny, nz = held.shape
    strides = np.asarray((ny * nz, nz, 1), dtype=np.int32)
    bases = np.argwhere(cubes).astype(np.int32) @ strides
    ids = bases[:, None] + (OFFSETS @ strides)
    active = np.zeros(held.size, dtype=bool)
    active[ids] = True
    free = active & ~held.ravel()
    if np.any(held.ravel() & ~active) or not held.any():
        raise ValueError("support must be nonempty and on active nodes")
    if force.reshape(-1, 3)[~free].any():
        raise ValueError("load must act only on active free nodes")
    indices = np.flatnonzero(free).astype(np.int32)
    lookup = np.full(held.size, -1, dtype=np.int32)
    lookup[indices] = np.arange(len(indices), dtype=np.int32)
    return indices, lookup[ids]


# Keep compilation process-local. Pytest can import the namespace as bench.fem.
@njit
def _assemble_blocks(elems, n, blocks, slot):
    """Assemble exactly one sorted BSR row for each free node."""
    slots = np.zeros((n, 27), dtype=np.int32)
    for e in elems:
        for a in range(8):
            if e[a] >= 0:
                for b in range(8):
                    if e[b] >= 0:
                        slots[e[a], slot[a, b]] = e[b] + 1
    nblocks = np.count_nonzero(slots)
    indices = np.empty(nblocks, dtype=np.int32)
    indptr = np.empty(n + 1, dtype=np.int32)
    next_block = 0
    for i in range(n):
        indptr[i] = next_block
        for j in range(27):
            if slots[i, j]:
                indices[next_block] = slots[i, j] - 1
                slots[i, j] = next_block
                next_block += 1
    indptr[n] = next_block
    data = np.zeros((nblocks, 3, 3))
    for e in elems:
        for a in range(8):
            if e[a] >= 0:
                for b in range(8):
                    if e[b] >= 0:
                        t = slots[e[a], slot[a, b]]
                        for i in range(3):
                            for j in range(3):
                                data[t, i, j] += blocks[a, b, i, j]
    return data, indices, indptr


def assemble(cubes, held, force):
    """Fast Gauss assembly. Returns K, f, ordered array of flat free-node IDs."""
    free, elems = _nodes(cubes, held, force)
    n = len(free)
    data = _assemble_blocks(elems, n, BLOCKS, SLOT)
    K = sparse.bsr_array(data, shape=(3 * n, 3 * n))
    return K, force.reshape(-1, 3)[free].ravel(), free


def assemble_integer(cubes, held, force):
    """Independent scalar COO assembly in int32, exact through accumulation.

    Ordering uses ndarray slices over shifted node grids instead of strides.
    Each entry gets at most eight local contributions.
    """
    check_inputs(cubes, held, force)
    active = np.zeros_like(held)
    slices = [
        tuple(slice(int(o), int(o) + n) for o, n in zip(off, cubes.shape)) for off in OFFSETS
    ]
    for cut in slices:
        active[cut] |= cubes
    free = active & ~held
    if not np.any(held) or np.any(held & ~active) or np.any(force[~free]):
        raise ValueError("unsupported load or constraint")
    node = np.full_like(held, -1, dtype=np.int32)
    node[free] = np.arange(free.sum(), dtype=np.int32)
    f = force[free].ravel()
    cells = np.stack([node[cut][cubes] for cut in slices], axis=-1)
    dofs = (3 * cells[:, :, None] + np.arange(3, dtype=np.int32)).reshape(-1, 24)
    # One extra scalar DOF collects all rows/columns to be eliminated.
    dofs[dofs < 0] = len(f)
    ii, jj = np.nonzero(KE_INT)
    vals = np.tile(KE_INT[ii, jj], len(dofs))
    rows, cols = dofs[:, ii].ravel(), dofs[:, jj].ravel()
    K = sparse.coo_array((vals, (rows, cols)), shape=(len(f) + 1,) * 2).tocsr()
    K = K[:-1, :-1]
    K.eliminate_zeros()
    return K, f, np.flatnonzero(free)


def rigid_modes(free, shape):
    """Six rigid displacement fields, restricted to the active free nodes."""
    xyz = np.column_stack(np.unravel_index(free, shape)).astype(float)
    xyz -= xyz.mean(axis=0)
    x, y, z = xyz.T
    B = np.zeros((3 * len(free), 6))
    B[:, :3] = np.tile(np.eye(3), (len(free), 1))
    B[1::3, 3], B[2::3, 3] = -z, y
    B[0::3, 4], B[2::3, 4] = z, -x
    B[0::3, 5], B[1::3, 5] = -y, x
    return B
