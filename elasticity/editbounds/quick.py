"""A second, fast, validated preprocessing route for the structured P1 beam.

A banded Cholesky solver proposes digits. Exact integer residuals and the same
geometric stability bound used in the reference audit certify all response
columns. The separate Arb preparation in verified.py avoids that estimate.
"""

from __future__ import annotations

import ctypes as ct
import os
import subprocess
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from flint import arb as Ball
from flint import arb_mat as Mat
from scipy.linalg import cho_solve_banded, cholesky_banded
from scipy.sparse import coo_matrix

from .fast import _I32, _I64, INPUTS, SCALE, _encode, _fixed
from .model import ANCHOR, COORDS, TETS, UNIT, Mesh, Q, dofs
from .precision import workprec
from .verified import Cache, Uncertified


@lru_cache(maxsize=1)
def compile_quick():
    src = Path(__file__).with_name("fast_setup.cpp")
    with TemporaryDirectory(prefix="edit-setup-") as d:
        dest = Path(d) / "quick.so"
        subprocess.run(
            [
                os.environ.get("CXX", "c++"),
                "-std=c++20",
                "-O3",
                "-shared",
                "-fPIC",
                "-Wall",
                "-Wextra",
                "-Werror",
                str(src),
                "-o",
                str(dest),
            ],
            check=True,
        )
        lib = ct.CDLL(str(dest))
        lib.cap_bounds.argtypes = [
            ct.POINTER(_I64),
            _I32,
            ct.POINTER(_I32),
            _I32,
            ct.POINTER(_I64),
            _I32,
        ]
        lib.cap_bounds.restype = _I32
        ptr = np.ctypeslib.ndpointer
        lib.cap_contract.argtypes = [
            ptr(np.int64, ndim=3, flags="C_CONTIGUOUS, ALIGNED"),
            _I32,
            ptr(np.int32, ndim=3, flags="C_CONTIGUOUS, ALIGNED"),
            _I32,
            ptr(np.int64, ndim=1, flags="C_CONTIGUOUS, ALIGNED"),
            ptr(np.int64, ndim=2, flags="C_CONTIGUOUS, ALIGNED, WRITEABLE"),
        ]
        lib.cap_contract.restype = _I32
        return lib


def _integer(x):
    if x.q != 1:
        raise Uncertified("expected integral assembly data")
    return int(x.p)


def _assemble(mesh):
    """Exact 60 K, 60 f, and the list of directed unit edges for each gradient."""
    if max(mesh.n, mesh.nc * 6) > 1_000_000:
        raise Uncertified("mesh exceeds the integer assembly envelope")
    nodes = np.array([mesh.cell(i) for i in range(mesh.nc)], dtype=np.int64)
    idx = (3 * nodes[:, np.array(TETS), None] + np.arange(3)).reshape((-1, 12))
    rows, cols = np.repeat(idx, 12, axis=1).ravel(), np.tile(idx, (1, 12)).ravel()
    valid = (rows >= 0) & (cols >= 0)
    vals = np.array(
        [_integer(q * 60) for v in UNIT for q in v.K.entries()], dtype=np.int64
    )
    # At most 144 contributions per tetrahedron, each bounded in absolute value.
    if np.max(abs(vals)) > 1000:
        raise Uncertified("element coefficient range")
    K = coo_matrix(
        (np.tile(vals, mesh.nc)[valid], (rows[valid], cols[valid])),
        shape=(mesh.n, mesh.n),
        dtype=np.int64,
    ).tocsr()
    K.eliminate_zeros()
    f = np.zeros(mesh.n, dtype=np.int64)
    for i, y in mesh.loads().items():
        f[i] = _integer(y * 60)
    ed = np.empty((mesh.nc, 6, 3, 3, 2), dtype=np.int32)
    ids = idx.reshape(mesh.nc, 6, 4, 3)
    for k, tet in enumerate(TETS):
        walk = np.diff(np.array([COORDS[i] for i in tet]), axis=0)
        order = walk.argmax(axis=0)
        if not np.array_equal(walk[order], np.eye(3)):
            raise Uncertified("non-axial walk")
        ed[:, k, :, :, 0] = ids[:, k, order, :]
        ed[:, k, :, :, 1] = ids[:, k, order + 1, :]
    ed[ed < 0] = mesh.n
    return K, f, ed.reshape(-1, 9, 2)


def _refine(A, F, element_count):
    """Maintain R = 2^p F - A X exactly. Only a floating proposal enters."""
    coo = A.tocoo()
    lower = coo.row >= coo.col
    gap = coo.row[lower] - coo.col[lower]
    band = np.zeros((int(gap.max()) + 1, A.shape[0]), order="F")
    band[gap, coo.col[lower]] = coo.data[lower]
    factor = cholesky_banded(band, lower=True, overwrite_ab=True, check_finite=True)
    maxrow = int(abs(A).sum(axis=1).max())
    if maxrow >= 1 << 17 or A.dtype != np.int64 or F.dtype != np.int64:
        raise Uncertified("integer coefficient envelope")
    residual = F.copy()
    x = np.zeros(F.shape, dtype=object)
    p = 0
    # The trace is held fixed in each error field, hence the same displacement
    # bound as for the clamped solid applies to the exterior principal block.
    C = 90 * int(element_count) ** 2
    for step in range(1, 17):
        correction = cho_solve_banded(
            (factor, True), residual.astype(np.float64), check_finite=False
        )
        if not np.all(np.isfinite(correction)):
            raise Uncertified("nonfinite correction")
        top = float(np.max(np.abs(correction)))
        _, exp = np.frexp(top)
        peak = int(np.abs(residual).max())
        shift = min(32, 43 - int(exp), 61 - peak.bit_length())
        if shift < 1:
            raise Uncertified("integer correction too large")
        proposal = np.rint(np.ldexp(correction, shift))
        if np.abs(proposal).max() > 2**44 or peak << shift >= 1 << 62:
            raise Uncertified("integer update guard")
        delta = np.ascontiguousarray(proposal, dtype=np.int64)
        # A completed or partial row sum is <2^61. The other term is <2^62.
        residual = (residual << shift) - A @ delta
        x = (x << shift) + delta
        p += shift
        err = C * C * int(A.shape[0]) * int(np.abs(residual).max())
        if p >= 48 and err * (1 << 56) <= (60 << p):
            return x, p, err, step
    raise Uncertified("remaining global residual too large")


def _center_and_rows(mesh, X, exponent, err, K, f, trace, rest, bits):
    """Use only interface, load and probe rows of X to form the small system."""
    scale = 1 << exponent
    radius = Q(err, 60 * scale)
    order = {int(i): j for j, i in enumerate(rest)}
    trace_index = {int(i): j for j, i in enumerate(trace)}

    @lru_cache(maxsize=None)
    def row(i):
        if i in trace_index:
            return [Ball(int(j == 1 + trace_index[i])) for j in range(13)]
        return [Ball(Q(int(v), scale), radius) for v in X[order[i]]]

    S = Mat(12, 12)
    b = Mat(12, 1)
    for i, t in enumerate(trace):
        b[i, 0] = Ball(Q(int(f[t]), 60))
        for r in range(K.indptr[t], K.indptr[t + 1]):
            j = int(K.indices[r])
            a = Ball(Q(int(K.data[r]), 60))
            x = row(j)
            b[i, 0] -= a * x[0]
            for k in range(12):
                S[i, k] += a * x[k + 1]
    c0 = sum((Ball(Q(int(f[i]), 60)) * row(int(i))[0] for i in f.nonzero()[0]), Ball(0))
    points = Mat([row(i) for i in mesh.observations])
    # No Gram matrix is used to find a convenient central trace displacement.
    partial = Cache(S, b, c0, points, Mat(0, 0), bits)
    u, _, _ = partial._local(ANCHOR)
    center = [
        Ball(Q((u[i, 0].mid().fmpq() * (1 << 24)).floor(), 1 << 24)) for i in range(12)
    ]
    prefix = [
        z
        for v in (*S.entries(), *b.entries(), c0, *points.entries(), *center)
        for z in _encode(v)
    ]
    if len(prefix) != 390 or prefix[-24::2] != prefix[-23::2]:
        raise Uncertified("invalid polynomial center")
    return prefix


@dataclass(slots=True)
class QuickCache:
    """The online state contains only 4,030 signed words plus diagnostics."""

    _data: object
    _run: object
    bits: int
    steps: int
    exponent: int
    radius: Q

    @classmethod
    def prepare(cls, mesh: Mesh, bits=160):
        lib = compile_quick()
        K, f, edges = _assemble(mesh)
        trace = np.asarray(dofs(mesh.trace), dtype=np.int32)
        rest = np.setdiff1d(np.arange(mesh.n), trace)
        A = K[rest][:, rest]
        F = np.column_stack((f[rest], -K[rest][:, trace].toarray()))
        X, p, err, steps = _refine(A, F, 6 * mesh.nc)
        with workprec(bits):
            prefix = _center_and_rows(mesh, X, p, err, K, f, trace, rest, bits)
        # Enclose each component of each response by a fixed-point pair.
        pad = (err + 59) // 60
        shift = p - 48
        field = np.zeros((mesh.n + 1, 13, 2), dtype=np.int64)
        try:
            field[rest, :, 0] = ((X - pad) >> shift).astype(np.int64)
            field[rest, :, 1] = (-((-X - pad) >> shift)).astype(np.int64)
        except OverflowError as exc:
            raise Uncertified("response field range") from exc
        if np.any(field == np.iinfo(np.int64).min):
            raise Uncertified("signed response range")
        field[trace, 1 + np.arange(12), :] = SCALE
        center = np.array(prefix[-24::2], dtype=np.int64)
        coeffs = np.empty((1820, 2), dtype=np.int64)
        if not (edges.shape == (6 * mesh.nc, 9, 2) and center.shape == (12,)):
            raise Uncertified("shape guard")
        status = lib.cap_contract(field, len(field), edges, len(edges), center, coeffs)
        if status:
            raise Uncertified(f"integer moment preparation failed with status {status}")
        data = prefix + coeffs.ravel().tolist()
        if len(data) != INPUTS:
            raise Uncertified("wrong packed length")
        return cls(
            (_I64 * INPUTS)(*data), lib.cap_bounds, bits, steps, p, Q(err, 60 << p)
        )

    def evaluate(self, design):
        return _fixed(self._run, self._data, self.bits, design)


def quick_anchor(mesh: Mesh, bits=160):
    """Prepare the ledger with three verified banded response columns."""
    from .patch import PatchAnchor

    K, f, _ = _assemble(mesh)
    F = np.zeros((mesh.n, 3), dtype=np.int64)
    F[:, 0] = f
    for t, index in enumerate(mesh.observations, 1):
        F[index, t] = 60
    X, p, err, _ = _refine(K, F, 6 * mesh.nc)
    scale = 1 << p
    radius = Q(err, 60 * scale)
    with workprec(bits):
        U = [[Ball(0) for _ in range(3)] for _ in range(mesh.block)]
        U.extend([[Ball(Q(x, scale), radius) for x in row] for row in X.tolist()])
        return PatchAnchor._from_fields(mesh, U, bits)
