"""Independent, full-size validation of the timing cases.

The LAPACK factor only proposes corrections. A final *exact* global residual
and a geometric energy inequality certify the field error. No online response,
Gram matrix, or local patch solution is used here. See report.md.
"""

from __future__ import annotations

import argparse
import gzip
import json
import time
from dataclasses import dataclass
from functools import lru_cache
from math import frexp, isfinite
from pathlib import Path

import numpy as np
from scipy.linalg import cho_solve_banded, cholesky_banded
from scipy.sparse import coo_matrix
from threadpoolctl import threadpool_limits

from .experiments import save_json, save_record
from .model import CAP_FORCE, COORDS, EPS, QM, TETS, Design, Fin, Mesh, Q, dofs
from .reference import BandedFull, exact_assemble, tensor_element, tensor_moment
from .verified import Bounds


def check_psd(A):
    """Exact symmetric elimination with explicit tests on zero pivots."""
    if A.transpose() != A:
        raise ArithmeticError("not symmetric")
    A = QM(A)
    n = A.nrows()
    for i in range(n):
        if A[i, i] < 0:
            raise ArithmeticError("negative energy")
        if A[i, i] == 0:
            if any(A[j, i] for j in range(i + 1, n)):
                raise ArithmeticError("zero pivot with nonzero column")
            continue
        for j in range(i + 1, n):
            multiplier = A[j, i] / A[i, i]
            for k in range(i + 1, n):
                A[j, k] -= multiplier * A[i, k]


@lru_cache(maxsize=1)
def intact_comparison():
    """The intact cube energy is at most 256 times any allowed punctured one."""
    A = QM(24, 24)
    D = []
    for t in TETS:
        Ke, _ = tensor_element([COORDS[i] for i in t], Q(1))
        d = QM(24, 24)
        exact_assemble(d, Ke, dofs(t))
        D.append(d)
        A += d
    for d in D:
        check_psd((A - d) * 256 - A)


def as_int(x):
    if x.q != 1:
        raise ArithmeticError("integer scaling failed")
    return int(x.p)


def gather_gradients(mesh, indices):
    """On unit Kuhn tets each derivative is the difference along one edge."""
    ix = indices.reshape(-1, 4, 3)
    neg, pos = [], []
    for j, t in enumerate(TETS):
        coords = np.array([COORDS[k] for k in t])
        edge = np.diff(coords, axis=0)
        edge_index = np.argmax(edge, axis=0)
        if not np.array_equal(edge[edge_index], np.eye(3)):
            raise ArithmeticError("unit edge identity failed")
        neg.append(ix[j::6, edge_index, :])
        pos.append(ix[j::6, edge_index + 1, :])
    return tuple(np.stack(rows, axis=1).reshape(-1, 3, 3) for rows in (neg, pos))


def square(v):
    return v * v


@dataclass(slots=True)
class CertifiedReference:
    center: tuple
    err: tuple
    moment: Q
    stress_err: Q
    residual: Q
    steps: int
    precision: int

    def failures(self, box):
        bad = [
            i
            for i in range(3)
            if box.lo[i] > self.center[i] - self.err[i]
            or box.hi[i] < self.center[i] + self.err[i]
        ]
        left, h = box.lo[3] + self.stress_err, box.hi[3] - self.stress_err
        if (left > 0 and left**4 > self.moment) or h < 0 or h**4 < self.moment:
            bad.append(3)
        return bad


class Refiner:
    """Full assembly, full refactorization, iterative refinement, exact residual."""

    def __init__(self, mesh):
        self.mesh = mesh
        self.banded = BandedFull(mesh)
        self.neg, self.pos = gather_gradients(mesh, self.banded.gather)
        Kels = []
        for t in TETS:
            Ke, _ = tensor_element([COORDS[i] for i in t], Q(1))
            Kels.append(
                np.array(
                    [as_int(v * 60) for v in Ke.entries()], dtype=np.int64
                ).reshape(12, 12)
            )
        self.local = np.array(Kels)
        self.K = self.assembly(np.arange(mesh.nc * 6, dtype=int))
        # Absolute per-element sum dominates every subset and partial matvec sum.
        max_row = int(
            self.assembly(np.arange(mesh.nc * 6), absolute=True).sum(axis=1).max()
        )
        if max_row >= 2**17:
            raise ArithmeticError("integer matvec guard")
        self.loads = {i: as_int(f * 60) for i, f in mesh.loads().items()}

    def assembly(self, tet_ids, absolute=False):
        ix = self.banded.ids[tet_ids]
        rows = np.repeat(ix, 12, axis=1).ravel()
        cols = np.tile(ix, (1, 12)).ravel()
        data = self.local[tet_ids % 6].ravel()
        use = (rows >= 0) & (cols >= 0)
        vals = np.abs(data[use]) if absolute else data[use]
        n = self.mesh.n
        result = coo_matrix((vals, (rows[use], cols[use])), shape=(n, n)).tocsr()
        result.eliminate_zeros()
        return result

    def exact_moment(self, v, scale, omitted, physical, cap):
        # All entries of v and intermediate arrays are arbitrary-precision Python ints.
        ext = np.empty(self.mesh.n + 1, dtype=object)
        ext[:-1], ext[-1] = v[: self.mesh.n], 0
        g = ext[self.pos] - ext[self.neg]
        x, y, z = g[:, 0, 0], g[:, 1, 1], g[:, 2, 2]
        q = 2 * (square(x - y) + square(y - z) + square(z - x))
        q += 3 * (
            square(g[:, 0, 1] + g[:, 1, 0])
            + square(g[:, 1, 2] + g[:, 2, 1])
            + square(g[:, 0, 2] + g[:, 2, 0])
        )
        if len(omitted):
            q[np.asarray(omitted)] = 0
        moment = Q(sum(q * q), scale**4) + EPS**4
        for ids, G, mu in cap:
            moment += tensor_moment(G, mu, [Q(v[physical[i]], scale) for i in ids])
        return moment

    def solve(self, design=None, holes=(), bits=288):
        m = self.mesh
        omitted = tuple(holes)
        if len({k // 6 for k in holes}) != len(holes) or any(
            not 0 <= k < 6 * m.nc for k in holes
        ):
            raise ValueError("expected at most one hole per cube")
        if holes and design is not None:
            raise ValueError("mixed experiment outside the validation class")
        n = m.n + (design.private if design else 0)
        loads = self.loads.copy()
        cap, physical, Kcap = [], (), None
        if holes:
            intact_comparison()
            Ku = self.K - self.assembly(np.array(holes))
        else:
            Ku = self.K
        if design:
            nodes = (*m.trace, *range(m.n // 3, n // 3))
            physical = dofs(nodes)
            Kcap = QM(len(physical), len(physical))
            pts, cells = design.geometry()
            for tet, mu in cells:
                X = [pts[i] for i in tet]
                vol6 = abs(QM([[1, *p] for p in X]).det())
                if vol6 < Q(6, 100) or not Q(1, 4) <= mu <= 2:
                    raise ValueError("out of scope for the geometric validation bound")
                if any(
                    sum((p[j] - q[j]) ** 2 for j in range(3)) > 4 for p in X for q in X
                ):
                    raise ValueError("edge exceeds 2")
                Ke, G = tensor_element(X, mu)
                exact_assemble(Kcap, Ke * 60, dofs(tet))
                cap.append((dofs(tet), G, mu))
            loads.update({m.n + i: as_int(v * 60) for i, v in enumerate(CAP_FORCE)})
        bw = max(self.banded.bw, n - min(physical) if physical else 0)
        band = np.zeros((bw, n), order="F")
        if omitted:
            trip = Ku.tocoo()
            use = trip.row >= trip.col
            band[(trip.row - trip.col)[use], trip.col[use]] = trip.data[use] / 60.0
        else:
            band[: self.banded.bw, : m.n] = self.banded.K
        for i, a in enumerate(physical):
            for j, b in enumerate(physical):
                if a >= b:
                    band[a - b, b] += float(Kcap[i, j]) / 60.0
        chol = cholesky_banded(band, lower=True, overwrite_ab=True, check_finite=False)
        scale = 1 << bits
        x = np.zeros(n, dtype=object)
        residual = np.zeros(n, dtype=object)
        for i, v in loads.items():
            residual[i] = v * scale

        def cap_product(v):
            if not physical:
                return ()
            return (Kcap * QM(len(physical), 1, [v[i] for i in physical])).entries()

        for step in range(1, 25):
            rhs = residual.astype(np.float64)
            for i, a in zip(physical, cap_product(x)):
                rhs[i] = float(Q(residual[i]) - a)
            rhs *= 1.0 / (60 * scale)
            dx = cho_solve_banded((chol, True), rhs, check_finite=False)
            top = float(np.max(np.abs(dx)))
            if not isfinite(top) or top > 2**42:
                raise ArithmeticError("failed refinement")
            if top == 0:
                break
            shift = min(bits, 43 - frexp(top)[1])
            digit = np.rint(np.ldexp(dx, shift)).astype(np.int64)
            if int(np.max(np.abs(digit))) > 2**43:
                raise ArithmeticError("digit overflow")
            multiplier = 1 << (bits - shift)
            # Max row 1-norm < 2^17, so signed int64 products and sums are safe.
            x += digit.astype(object) * multiplier
            residual[: m.n] -= (Ku @ digit[: m.n]).astype(object) * multiplier
            if shift == bits:
                break

        # Recompute the full integer residual from the final field, independently
        # of all the incremental residual updates above.
        rho = np.zeros(n, dtype=object)
        for i, v in loads.items():
            rho[i] = v * scale
        remaining = x[: m.n].copy()
        for s in range(0, bits + 80, 42):
            digit = np.asarray(remaining % (1 << 42), dtype=np.int64)
            rho[: m.n] -= (Ku @ digit).astype(object) * (1 << s)
            remaining //= 1 << 42
            if all(v == -1 or v == 0 for v in remaining):
                rho[: m.n] -= (Ku @ remaining.astype(np.int64)).astype(object) * (
                    1 << (s + 42)
                )
                break
        else:
            raise ArithmeticError("field digit overflow")
        if not np.array_equal(residual, rho):
            raise ArithmeticError("residual mismatch")
        for i, a in zip(physical, cap_product(x)):
            rho[i] = Q(rho[i]) - a
        l1 = sum(map(abs, rho), Q(0)) / (60 * scale)
        moment = self.exact_moment(x, scale, omitted, physical, cap)
        # Geometric energy bound for any connected full beam and these caps.
        C = 90 * (6 * m.nc + len(cap)) ** 2 * (16 if holes else 1)
        delta = C * C * l1
        J = Q(sum(x[i] * v for i, v in loads.items()), 60 * scale)
        Jerr = Q(sum(abs(v) for v in loads.values()), 60) * delta
        center = (J, *(Q(x[j], scale) for j in m.observations))
        return CertifiedReference(
            center, (Jerr, delta, delta), moment, 25 * C * l1, l1, step, bits
        )


def read_design(d):
    if d is None:
        return None
    return Design(
        d["height"], tuple(None if f is None else Fin(**f) for f in d["fins"])
    )


def audit_sample(folder, row):
    start = time.perf_counter()
    mesh = Mesh(**row["mesh"])
    reference = Refiner(mesh)
    failures, attempts = [], []
    max_res, err, max_steps = 0.0, [0.0] * 4, 0
    input_path = folder / row["path"]
    output_path = folder / ("audit-" + row["path"])
    count = 0
    with gzip.open(input_path, "rt") as source, gzip.open(output_path, "wt") as log:
        for line in source:
            item = json.loads(line)
            box = Bounds(tuple(map(Q, item["lo"])), tuple(map(Q, item["hi"])))
            d = read_design(item["design"])
            proof = reference.solve(d, item["holes"])
            bad = proof.failures(box)
            if bad:
                attempts.append([item["i"], bad])
                proof = reference.solve(d, item["holes"], bits=416)
                bad = proof.failures(box)
            if bad:
                failures.append([item["i"], bad])
            max_res = max(max_res, float(proof.residual))
            err = [
                max(a, float(b)) for a, b in zip(err, (*proof.err, proof.stress_err))
            ]
            max_steps = max(max_steps, proof.steps)
            save_record(
                log,
                dict(
                    i=item["i"],
                    bits=proof.precision,
                    steps=proof.steps,
                    residual=str(proof.residual),
                    failures=bad,
                ),
            )
            count += 1
            if count % 512 == 0:
                print(input_path.name, count, "unresolved", len(failures), flush=True)
    if count != row["count"]:
        raise ValueError("truncated results")
    return dict(
        mesh=asdict_local(mesh),
        mode=row["mode"],
        path=output_path.name,
        count=count,
        failures=failures,
        retries=attempts,
        max_residual=max_res,
        max_error=err,
        max_steps=max_steps,
        elapsed_s=time.perf_counter() - start,
    )


def asdict_local(mesh):
    return dict(nx=mesh.nx, ny=mesh.ny, nz=mesh.nz)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--folder", type=Path, default=Path("results"))
    parser.add_argument("--mode", choices=["cap", "dispersed", "all"], default="all")
    args = parser.parse_args()
    data = json.loads((args.folder / "speed.json").read_text())
    results = []
    with threadpool_limits(limits=1):
        for row in data:
            if args.mode in ("all", row["mode"]):
                results.append(audit_sample(args.folder, row))
                save_json(args.folder / ("audit-" + args.mode + ".json"), results)
    if any(r["failures"] for r in results):
        raise AssertionError("unresolved comparisons")


if __name__ == "__main__":
    main()
