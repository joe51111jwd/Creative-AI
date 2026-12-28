"""An edge-based certificate for selected large cap and dispersed reference solves.

Run from the root with python -m audit.large_edges --check. The replay checks
the entire geometry and the retained integer displacement witnesses. Producing
fresh witnesses additionally uses SuperLU for proposals. There are no imports
from the FEM implementations, the original refiner or the existing audit oracle.
"""

from __future__ import annotations

import argparse
import gzip
import json
from collections import Counter
from dataclasses import dataclass
from functools import lru_cache
from hashlib import sha256
from itertools import combinations, product
from math import isqrt, lcm, ldexp
from pathlib import Path

from flint import fmpq as Q
from flint import fmpq_mat as M

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
RESULTS = ROOT / "results"
MESHES = {1440: (16, 5, 4), 6048: (32, 8, 6)}
COUNT, TRIALS, KEEP, BITS = 2048, 32, 4, 384
EPS4 = Q(1, 10**12)
NODES = tuple(product((0, 1), repeat=3))
# Local vertex numbers are 4*x+2*y+z. Templates are ordered by the six walks.
TETS = ((0, 4, 6, 7), (0, 4, 5, 7), (0, 2, 6, 7), (0, 2, 3, 7), (0, 1, 5, 7), (0, 1, 3, 7))
EDGES = tuple(combinations(range(4), 2))
SHEARS = ((0, 1), (1, 2), (0, 2))


def require(ok, why):
    if not ok:
        raise ArithmeticError(why)


def ceiling(q):
    return int((q.p + q.q - 1) // q.q)


def sqrt_ceiling(q):
    a = isqrt(int(q.p // q.q))
    return a + int(a * a < q)


def root4(q, bits=448):
    a = isqrt(isqrt((int(q.p) << (4 * bits)) // int(q.q)))
    left = Q(a, 1 << bits)
    return left, left if left**4 == q else Q(a + 1, 1 << bits)


def diff(p, q):
    return tuple(a - b for a, b in zip(p, q, strict=True))


def determinant(pts):
    return M([[1, *p] for p in pts]).det()


def rows(A):
    """Small sparse rows, returned as exact integers over one denominator."""
    den = lcm(*(int(v.q) for v in A.entries()))
    return den, tuple(
        tuple((j, int(v.p) * (den // int(v.q))) for j, v in enumerate(row) if v)
        for row in A.tolist()
    )


@dataclass(frozen=True)
class Element:
    den: int
    stiffness: tuple
    eden: int
    strain: tuple
    stress: tuple


@lru_cache(maxsize=768)
def element(points, mu):
    """Reconstruct the six tensor strains from the six squared-edge variations."""
    L = M(6, 12)
    ext = []
    for k, (i, j) in enumerate(EDGES):
        d = diff(points[j], points[i])
        ext.append([*(x * x for x in d), *(2 * d[a] * d[b] for a, b in SHEARS)])
        for m, v in enumerate(d):
            L[k, 3 * j + m], L[k, 3 * i + m] = v, -v
    S = M(ext).solve(L)
    require(M(ext) * S == L, "edge recovery")
    # Tensor shears, with lambda = mu. Store mu * epsilon first.
    T = S * mu
    sd, ss = rows(T)
    V = abs(determinant(points)) / 6
    sigma = M(T)
    for j in range(12):
        tr = sum(T[i, j] for i in range(3))
        for i in range(6):
            sigma[i, j] = 2 * T[i, j] + (tr if i < 3 else 0)
    sigma_rows = tuple(
        tuple((j, int((v * sd).p)) for j, v in enumerate(row) if v) for row in sigma.tolist()
    )
    require(all((v * sd).q == 1 for v in sigma.entries()), "stress coefficient")
    work = M(sigma)
    for i in range(3, 6):
        for j in range(12):
            work[i, j] *= 2
    K = S.transpose() * work * V
    require(K == K.transpose() and K.rank() == 6, "element symmetry or rank")
    den, entries = rows(K)
    return Element(den, entries, sd, ss, sigma_rows)


def local_ids(t):
    return tuple(3 * i + r for i in t for r in range(3))


@lru_cache(maxsize=1)
def cube_matrices():
    matrices = []
    for t in TETS:
        p = tuple(NODES[j] for j in t)
        e = element(p, Q(1))
        R = M(24, 24)
        ids = local_ids(t)
        for i, row in enumerate(e.stiffness):
            for j, c in row:
                R[ids[i], ids[j]] = Q(c, e.den)
        matrices.append(R)
    return matrices


def column_constants():
    """Exact bounds for the three component rows at each grid-column corner.

    A longitudinal increment uses just one x displacement difference. A
    transverse increment subtracts the apparent rotation of the left face.
    With k downstream cells, each current x increment enters that rotation
    k times. The resulting rows vanish on every rigid motion of the cube.
    """
    width = max(s[0] for s in MESHES.values())
    # Coordinate j on the left face is 2*y+z. Right face adds four nodes.
    A = M(12 * width, 24)
    for k, c, r in product(range(width), range(4), range(3)):
        i = 12 * k + 3 * c + r
        A[i, 3 * (4 + c) + r], A[i, 3 * c + r] = 1, -1
        if r:
            h = 2 if r == 1 else 1
            other = c ^ h
            sign = 1 if other > c else -1
            # J - sign*k*(D_other-D_c)
            A[i, 3 * other], A[i, 3 * c] = sign * (k + 1), -sign * (k + 1)
            A[i, 3 * (4 + other)], A[i, 3 * (4 + c)] = -sign * k, sign * k
    # Pin the translation and three scalar rotations only for local solves.
    pins = {0, 1, 2, 3 * 4 + 1, 3 * 4 + 2, 3 * 2 + 2}
    free = [i for i in range(24) if i not in pins]
    rhs = M([[A[j, i] for j in range(A.nrows())] for i in free])
    patterns = []
    for skip in range(-1, 6):
        K = sum((K for i, K in enumerate(cube_matrices()) if i != skip), M(24, 24))
        D = M([[K[i, j] for j in free] for i in free])
        require(D.det() > 0 and K.rank() == 18, "local cube support")
        X = D.solve(rhs)
        V = M(24, A.nrows())
        for i, f in enumerate(free):
            for j in range(A.nrows()):
                V[f, j] = X[i, j]
        # Verify the six skipped equations too.
        require(K * V == A.transpose(), "local test force imbalance")
        powers = [sum(A[i, j] * V[j, i] for j in range(24)) for i in range(A.nrows())]
        require(min(powers) > 0, "nonpositive dual energy")
        patterns.append(powers)
    result = {}
    for n, (nx, _, _) in MESHES.items():
        for punctured in (False, True):
            accepted = patterns if punctured else patterns[:1]
            budgets = [
                sum(max(p[12 * k + i] for p in accepted) for k in range(nx)) for i in range(12)
            ]
            result[n, punctured] = (sqrt_ceiling(max(budgets)), max(budgets))
    return result


def cap_nodes(design):
    # Coordinates in the local frame attached to the end-face unit square.
    h = design["height"]
    fins = design["fins"]
    require(type(h) is int and 160 <= h <= 224 and len(fins) == 4, "cap geometry")
    p = [(Q(0), Q(y), Q(z)) for y, z in ((0, 0), (1, 0), (1, 1), (0, 1))]
    p.append((Q(h, 256), Q(1, 2), Q(1, 2)))
    cells = [((0, 1, 2, 4), Q(1)), ((0, 2, 3, 4), Q(1))]
    # Normal rays to the square sides in boundary order.
    for j, ((y, z), fin) in enumerate(
        zip(((0, -1), (1, 0), (0, 1), (-1, 0)), fins, strict=True)
    ):
        if fin is None:
            continue
        depth, offset, mu = (fin[k] for k in ("depth", "offset", "shear"))
        require(
            all(type(a) is int for a in (depth, offset, mu))
            and 64 <= depth <= 144
            and 32 <= offset <= 96
            and 96 <= mu <= 512,
            "fin data",
        )
        r = Q(1, 2) + Q(offset, 256)
        tip = (Q(depth, 256), Q(1, 2) + y * r, Q(1, 2) + z * r)
        tri = (p[j], p[(j + 1) % 4], p[4])
        # The side plane separates this fin from the main pyramid.
        det = determinant((*tri, tip))
        require(
            all(
                det * determinant((*tri, p[m])) < 0
                for m in range(4)
                if m not in (j, (j + 1) % 4)
            ),
            "fin cuts primary cap",
        )
        # Distinct side cones have disjoint interiors.
        for _, u, v in (*tri, tip):
            a, b = u - Q(1, 2), v - Q(1, 2)
            require(y * a + z * b >= abs(y * b - z * a), "fin leaves side sector")
        cells.append(((j, (j + 1) % 4, 4, len(p)), Q(mu, 256)))
        p.append(tip)
    return tuple(p), tuple(cells)


@lru_cache(maxsize=16384)
def cap_step(points, mu):
    det = determinant(points)
    v = abs(det) / 6
    edge2 = max(sum(a * a for a in diff(points[i], points[j])) for i, j in EDGES)
    require(v >= Q(1, 100) and Q(1, 4) <= mu <= 2 and edge2 <= 4, "material, edge or volume")
    # Project the new vertex onto its three incident independent directions.
    D = M([list(diff(points[3], q)) for q in points[:3]])
    W = D.inv()
    require(abs(D.det()) == 6 * v, "cap projection rank")
    norms = [sum(map(abs, row)) for row in D.tolist()]
    sq = [sum(a * a for a in row) for row in D.tolist()]
    weights = tuple(tuple(map(abs, row)) for row in W.tolist())
    return v, edge2, det > 0, sqrt_ceiling(1 / (2 * mu * v)), norms, sq, weights


def geometry(design, beam_cap):
    if design is None:
        return beam_cap, 5, (), (), ()
    p, tets = cap_nodes(design)
    constants = [beam_cap] * 4
    vol, edge, orient = [], [], []
    vm = 5  # sqrt(3*1/(1/6)) < 5
    for ids, mu in tets:
        v, e, positive, g, one, sq, W = cap_step(tuple(p[i] for i in ids), mu)
        vol.append(v)
        edge.append(e)
        orient.append(positive)
        vm = max(vm, sqrt_ceiling(3 * mu / v))
        if ids[3] < len(constants):
            continue  # second tetrahedron sharing the apex
        require(ids[3] == len(constants), "out of order cap node")
        b = [one[j] * constants[ids[j]] + sq[j] * g for j in range(3)]
        constants.append(
            ceiling(max(sum(x * y for x, y in zip(row, b, strict=True)) for row in W))
        )
    require(len(constants) == len(p), "uncontrolled cap displacement")
    return max(constants), vm, tuple(vol), tuple(edge), tuple(orient)


def add(K, ids, el, scale):
    require(scale % el.den == 0, "stiffness scale")
    factor = scale // el.den
    for i, row in enumerate(el.stiffness):
        ii = ids[i]
        if ii < 0:
            continue
        dst = K[ii]
        for j, c in row:
            jj = ids[j]
            if jj >= 0:
                dst[jj] = dst.get(jj, 0) + c * factor


def flatten(nodes):
    return tuple(i for node in nodes for i in node)


class Grid:
    """The native ordering uses z,y,x component blocks and x fastest in each."""

    def __init__(self, n):
        nx, ny, nz = MESHES[n]
        self.n = n
        self.node = {(0, y, z): (-1, -1, -1) for y, z in product(range(ny + 1), range(nz + 1))}
        canonical = []
        for x, y, z in product(range(1, nx + 1), range(ny + 1), range(nz + 1)):
            index = x - 1 + nx * (y + (ny + 1) * z)
            ids = (index + 2 * (n // 3), index + n // 3, index)
            self.node[x, y, z] = ids
            canonical.extend(ids)
        self.canonical = tuple(canonical)
        self.load = self.node[nx, ny, nz]
        self.obs = (self.node[nx, 0, 0][2], self.node[nx // 2, ny, 0][1])
        self.trace = [
            self.node[nx, ny // 2 + y, nz // 2 + z] for y, z in ((0, 0), (1, 0), (1, 1), (0, 1))
        ]
        self.six = [{} for _ in range(n)]
        self.beam = []
        for x, y, z in product(range(nx), range(ny), range(nz)):
            corners = [self.node[x + a, y + b, z + c] for a, b, c in NODES]
            for tet in TETS:
                # Relabel each tetrahedron using an odd permutation.
                order = (tet[1], tet[0], tet[2], tet[3])
                ids = flatten(corners[i] for i in order)
                el = element(tuple(NODES[i] for i in order), Q(1))
                self.beam.append((ids, el))
                add(self.six, ids, el, 6)
        self.six = [{j: v for j, v in row.items() if v} for row in self.six]
        require(sorted(canonical) == list(range(n)), "degree-of-freedom permutation")
        require(len(self.beam) == 6 * nx * ny * nz, "element count")

    def build(self, item):
        d, h = item["design"], item["holes"]
        holes = set(h)
        require(
            len(holes) == len(h) == len({j // 6 for j in h}) <= 16
            and all(type(j) is int and 0 <= j < len(self.beam) for j in h),
            "hole index or multiplicity",
        )
        nodes = self.trace.copy()
        mapping = list(self.canonical)
        cap = []
        if d is not None:
            require(not holes, "mixed cap and holes")
            points, cells = cap_nodes(d)
            for i in range(len(points) - 4):
                base = self.n + 3 * i
                nodes.append((base + 2, base + 1, base))
                mapping.extend(nodes[-1])
            for tet, mu in cells:
                t = (tet[0], tet[2], tet[1], tet[3])
                cap.append(
                    (flatten(nodes[j] for j in t), element(tuple(points[j] for j in t), mu))
                )
        scale = lcm(60, *(el.den for _, el in cap))
        K = [{j: v * (scale // 6) for j, v in row.items()} for row in self.six]
        K.extend({} for _ in range(len(mapping) - self.n))
        for i in holes:
            add(K, *self.beam[i], -scale)
        for ids, el in cap:
            add(K, ids, el, scale)
        f = dict(zip(self.load, (scale // 5, scale // 10, -scale // 4), strict=True))
        if d is not None:
            f.update(zip(nodes[4], (-scale // 2, scale // 10, -scale), strict=True))
        cells = [t for i, t in enumerate(self.beam) if i not in holes] + cap
        return System(K, f, scale, self.obs, cells, mapping)


class System:
    def __init__(self, K, f, scale, obs, cells, mapping):
        self.K, self.f, self.scale, self.obs, self.cells = K, f, scale, obs, cells
        self.canonical = mapping
        self.inverse = [-1] * len(K)
        for i, j in enumerate(mapping):
            self.inverse[j] = i
        require(min(self.inverse) >= 0, "incomplete canonical map")
        self.stress_scale = lcm(*(el.eden for _, el in cells))

    def canonical_system(self):
        """Scaled stiffness and force, then the two observation indices."""
        pos = self.inverse
        K = [{pos[j]: v for j, v in self.K[i].items() if v} for i in self.canonical]
        f = {pos[i]: v for i, v in self.f.items()}
        return K, f, tuple(pos[j] for j in self.obs)

    def canonical_stress(self, scale=None):
        """Per active element, the six integer rows xx yy zz xy yz xz."""
        if scale is None:
            scale = self.stress_scale
        require(type(scale) is int and scale > 0, "stress scale")
        for ids, el in self.cells:
            require(scale % el.eden == 0, "stress scale not divisible")
            factor = scale // el.eden
            yield tuple(
                {self.inverse[ids[j]]: v * factor for j, v in row if ids[j] >= 0}
                for row in el.stress
            )

    def native(self, y):
        require(len(y) == len(self.K) and all(type(x) is int for x in y), "integer field")
        return [y[i] for i in self.inverse]

    def residual(self, x, power):
        return [
            self.f.get(i, 0) * power - sum(c * x[j] for j, c in row.items())
            for i, row in enumerate(self.K)
        ]

    def outputs(self, x, power):
        work = Q(sum(x[i] * c for i, c in self.f.items()), self.scale * power)
        center = [work, *(Q(x[i], power) for i in self.obs)]
        v = x + [0]  # -1 indexes this clamped entry
        acc = Counter()
        for ids, el in self.cells:
            a, b, c, d, e, f = (sum(v[ids[j]] * coef for j, coef in row) for row in el.strain)
            # VM^2 = 6 ||mu epsilon||^2 - 2 tr(mu epsilon)^2.
            q = 6 * (a * a + b * b + c * c + 2 * (d * d + e * e + f * f)) - 2 * (a + b + c) ** 2
            acc[el.eden] += q * q
        moment = EPS4 + sum(Q(value, (power * den) ** 4) for den, value in acc.items())
        return center, moment

    def propose(self, bits=BITS):
        """Floating point proposes corrections. Every residual is recomputed in Z."""
        import numpy as np
        from scipy.sparse import csr_matrix
        from scipy.sparse.linalg import splu

        data, ind, ptr = [], [], [0]
        for row in self.K:
            for j, c in row.items():
                if c:
                    data.append(c / self.scale)
                    ind.append(j)
            ptr.append(len(data))
        n = len(self.K)
        matrix = csr_matrix((data, ind, ptr), shape=(n, n)).tocsc()
        lu = splu(matrix, permc_spec="MMD_AT_PLUS_A", diag_pivot_thresh=0.0)
        scale = 1 << bits
        den = self.scale * scale
        x = [0] * n
        r = [self.f.get(i, 0) * scale for i in range(n)]
        for step in range(1, 21):
            dx = lu.solve(np.asarray([c / den for c in r]))
            if not np.isfinite(dx).all():
                raise ArithmeticError("nonfinite proposal")
            x = [a + round(ldexp(b, bits)) for a, b in zip(x, dx, strict=True)]
            r = self.residual(x, scale)
            norm = sum(map(abs, r))
            if (norm << 336) <= den:
                return [x[i] for i in self.canonical], step
        raise ArithmeticError("target residual not reached")


def read(path):
    digest = sha256()
    data = []
    with gzip.open(path, "rb") as stream:
        for i, line in enumerate(stream):
            digest.update(line)
            item = json.loads(line)
            require(item["i"] == i, "archive order")
            data.append(item)
    require(len(data) == COUNT, "incomplete archive")
    return data, digest.hexdigest()


def shape_key(row):
    return json.dumps((row["design"], row["holes"]), separators=(",", ":"), sort_keys=True)


def choose(mode, n, items, features):
    """Draw distinct systems, removing designs covered by the prior residual audit."""
    key = f"{mode}-{n}.jsonl.gz"
    audit = json.loads((HERE / "residual.json").read_text())
    old = next(a["ids"] for a in audit["sample"] if a["file"] == key)
    banned = {shape_key(items[i]) for i in old}
    positions = {}
    for i, row in enumerate(items):
        k = shape_key(row)
        if k not in banned:
            positions.setdefault(k, i)
    candidates = sorted(
        positions.values(), key=lambda i: sha256((key + "#" + str(i)).encode()).digest()
    )
    ids = []

    def pick(metric):
        available = [i for i in candidates if i not in ids]
        ids.append(max(available, key=lambda i: metric(features[i])))

    if mode == "cap":
        pick(lambda f: -f["count"])
        pick(lambda f: f["count"])
        pick(lambda f: -f["min_volume"])
        pick(lambda f: f["stability"])
        for k in ("edge2", "min_volume", "max_shear", "min_shear", "height", "stability"):
            pick(lambda f, k=k: f[k])
            pick(lambda f, k=k: -f[k])
    else:
        pick(lambda f: (-f["count"], f["start"]))
        pick(lambda f: (f["count"], f["end"]))
        pick(lambda f: f["start"])
        pick(lambda f: f["end"])
        for kind in range(6):
            pick(lambda f, kind=kind: f["deleted"][kind])
        for k in range(1, 17):
            pick(lambda f, k=k: -abs(f["count"] - k))
    picked = set(ids)
    ids.extend(i for i in candidates if i not in picked)
    ids = ids[:TRIALS]
    require(len(set(ids)) == TRIALS, "insufficient distinct cases")
    return ids


def inspect(mode, n, items, constants):
    nx, ny, nz = MESHES[n]
    info = []
    tets = 6 * nx * ny * nz
    signs = [determinant(tuple(NODES[j] for j in t)) for t in TETS]
    require(signs.count(1) == signs.count(-1) == 3, "unit orientations")
    positive = negative = 0
    for row in items:
        d, h = row["design"], row["holes"]
        require((mode == "cap") == (d is not None) and not (d and h), "mixed cases")
        require(
            len(h) == len({i // 6 for i in h}) <= 16
            and h == sorted(h)
            and all(type(i) is int and 0 <= i < tets for i in h),
            "hole data",
        )
        C, vm, vol, edge, orient = geometry(d, constants[n, bool(h)][0])
        C0 = 90 * (tets + len(vol)) ** 2 * (16 if h else 1)
        require(0 < C <= C0 and 0 < vm <= 25, "stability or stress coefficient")
        positive += tets // 2 - sum(signs[i % 6] > 0 for i in h) + sum(orient)
        negative += tets // 2 - sum(signs[i % 6] < 0 for i in h) + len(orient) - sum(orient)
        a = {
            "stability": C,
            "vm": vm,
            "archive_constant": C0,
            "cells": tets - len(h) + len(vol),
        }
        if d:
            m = [256] + [fin["shear"] for fin in d["fins"] if fin]
            a.update(
                count=len(vol) - 2,
                min_volume=min(vol),
                edge2=max(edge),
                min_shear=min(m),
                max_shear=max(m),
                height=d["height"],
            )
        else:
            face = 6 * ny * nz
            a.update(
                count=len(h),
                start=sum(i < face for i in h),
                end=sum(i >= tets - face for i in h),
                deleted=[sum(i % 6 == j for i in h) for j in range(6)],
            )
        info.append(a)
    require(sum(f["cells"] for f in info) == positive + negative, "orientation count")
    stats = {
        "orientations": [positive, negative],
        "max_C": max(f["stability"] for f in info),
        "min_C0": min(f["archive_constant"] for f in info),
        "max_VM": max(f["vm"] for f in info),
        "max_fins_or_holes": max(f["count"] for f in info),
    }
    if mode == "cap":
        stats.update(
            min_volume=str(min(f["min_volume"] for f in info)),
            max_edge_squared=str(max(f["edge2"] for f in info)),
            min_mu=str(Q(min(f["min_shear"] for f in info), 256)),
            max_mu=str(Q(max(f["max_shear"] for f in info), 256)),
        )
    else:
        stats.update(holes_by_tet=[sum(f["deleted"][i] for f in info) for i in range(6)])
    return stats, info


def field_record(mode, n, item, features, system, y, steps):
    x = system.native(y)
    power = 1 << BITS
    residual = system.residual(x, power)
    center, moment = system.outputs(x, power)
    return {
        "mode": mode,
        "n": n,
        "i": item["i"],
        "bits": BITS,
        "steps": steps,
        "dofs": len(x),
        "elements": len(system.cells),
        "matrix_scale": system.scale,
        "stress_scale": system.stress_scale,
        "rho_numerator": sum(map(abs, residual)),
        "center": list(map(str, center)),
        "moment": str(moment),
        "load_l1": str(Q(sum(map(abs, system.f.values())), system.scale)),
        "stability": features["stability"],
        "vm": features["vm"],
        "archive_constant": features["archive_constant"],
        "field_sha256": sha256(json.dumps(y, separators=(",", ":")).encode()).hexdigest(),
    }


def compare(item, reference, feat, rec):
    """Strict nesting, testing the root by integer powers against the original moment."""
    require(rec["i"] == item["i"] == reference["i"], "misindexed reference")
    require(
        rec["elements"] == feat["cells"]
        and rec["bits"] == BITS
        and rec["dofs"] == rec["n"] + (3 * (1 + feat["count"]) if item["design"] else 0),
        "size",
    )
    require(
        all(rec[k] == feat[k] for k in ("stability", "vm", "archive_constant")), "constants"
    )
    norm = Q(rec["load_l1"])
    require(norm == Q(43 if item["design"] else 11, 20), "load norm")
    rho = Q(rec["rho_numerator"], rec["matrix_scale"] << BITS)
    old = Q(reference["residual"])
    require(0 <= rho <= Q(1, 1 << 336) and old > 0, "residual")
    C0 = feat["archive_constant"]
    M0 = Q(reference["moment"])
    M = Q(rec["moment"])
    require(M >= EPS4 and M0 >= EPS4, "stress moment")
    lower, upper = root4(M)
    require(0 <= lower <= upper and lower**4 <= M <= upper**4, "root")
    # Apply the same coefficient to both trials. Check the new tighter
    # bound first, then the archived one, always with exact rational tests.
    for C, G in ((feat["stability"], feat["vm"]), (C0, 25)):
        for j, factor in enumerate((norm, Q(1), Q(1))):
            center = Q(rec["center"][j])
            delta = factor * C * C * rho
            gap = abs(center - Q(reference["center"][j]))
            require(gap + delta < factor * C * C * old, "linear reference nesting")
        # h0 = fourthRoot(M0). Prove h0-d0 < lower-d and upper+d < h0+d0.
        d, d0 = G * C * rho, G * C * old
        require(lower > d and (lower - d + d0) ** 4 > M0, "stress lower nesting")
        edge = upper + d - d0
        require(edge < 0 or edge**4 < M0, "stress upper nesting")
    return rho, old


def verify_canonical(system, rec, y):
    """Re-read the exported sparse rows. Check stress from full tensor components."""
    K, f, obs = system.canonical_system()
    D = 1 << rec["bits"]
    rho = sum(
        abs(sum(v * y[j] for j, v in row.items()) - D * f.get(i, 0)) for i, row in enumerate(K)
    )
    require(rho == rec["rho_numerator"], "canonical residual")
    work = Q(sum(a * y[i] for i, a in f.items()), D * rec["matrix_scale"])
    require([str(work), *(str(Q(y[i], D)) for i in obs)] == rec["center"], "canonical readings")
    total = 0
    for rows in system.canonical_stress():
        a, b, c, d, e, f = (sum(v * y[j] for j, v in row.items()) for row in rows)
        total += (
            3 * (a * a + b * b + c * c + 2 * (d * d + e * e + f * f)) - (a + b + c) ** 2
        ) ** 2
    moment = EPS4 + Q(total, 4 * (rec["stress_scale"] * D) ** 4)
    require(moment == Q(rec["moment"]), "canonical stress mismatch")


FIELDS = "large_edges_fields.jsonl.gz"
SUMMARY = "large_edges.json"


def streams():
    constants = column_constants()
    for n in MESHES:
        grid = Grid(n)
        for mode in ("cap", "dispersed"):
            print(mode, n, "checking full input geometry", flush=True)
            name = f"{mode}-{n}.jsonl.gz"
            items, source_hash = read(RESULTS / name)
            stats, features = inspect(mode, n, items, constants)
            ids = choose(mode, n, items, features)
            C, S = constants[n, mode == "dispersed"]
            metadata = {
                "n": n,
                "mode": mode,
                "source_sha256": source_hash,
                "base_constant": C,
                "base_squared_budget": str(S),
                "geometry": stats,
                "ids": ids,
            }
            yield grid, items, features, metadata


def store_fields(folder):
    path = folder / FIELDS
    tmp = path.with_suffix(".partial")
    require(not path.exists(), "witness file exists")
    with gzip.open(tmp, "xt", compresslevel=6) as out:
        for grid, items, features, metadata in streams():
            for i in metadata["ids"][:KEEP]:
                system = grid.build(items[i])
                y, steps = system.propose()
                rec = field_record(
                    metadata["mode"], grid.n, items[i], features[i], system, y, steps
                )
                verify_canonical(system, rec, y)
                out.write(json.dumps({"record": rec, "y": y}, separators=(",", ":")) + "\n")
                print("retained", metadata["mode"], grid.n, i, "steps", steps, flush=True)
    tmp.rename(path)


def retained(folder=HERE):
    fields = {}
    digest = sha256()
    with gzip.open(folder / FIELDS, "rb") as stream:
        for line in stream:
            digest.update(line)
            row = json.loads(line)
            rec, y = row["record"], row["y"]
            key = rec["mode"], rec["n"], rec["i"]
            require(
                key not in fields
                and rec["field_sha256"]
                == sha256(json.dumps(y, separators=(",", ":")).encode()).hexdigest(),
                "field mismatch",
            )
            fields[key] = (rec, y)
    require(len(fields) == 4 * KEEP, "field count")
    return fields, digest.hexdigest()


def witnesses(folder=HERE):
    """Yield (metadata, System, integer field) in canonical node-major xyz order.

    The vector y represents displacement y/2**rec["bits"]. The matrix and
    force returned by system.canonical_system() use rec["matrix_scale"].
    system.canonical_stress() uses rec["stress_scale"]; a multiple is allowed.
    """
    fields, _ = retained(folder)
    for n in MESHES:
        grid = Grid(n)
        for mode in ("cap", "dispersed"):
            items, _ = read(RESULTS / f"{mode}-{n}.jsonl.gz")
            for (label, size, i), (rec, y) in fields.items():
                if (label, size) == (mode, n):
                    system = grid.build(items[i])
                    require(
                        (system.scale, system.stress_scale)
                        == (rec["matrix_scale"], rec["stress_scale"]),
                        "invalid scales",
                    )
                    yield rec, system, y


def test_sample(folder, generate=False):
    """Check 128 exact interval comparisons and the retained primal vectors."""
    fields, digest = retained(folder)
    path = folder / SUMMARY
    if generate:
        require(not path.exists(), "summary file exists")
        previous = None
    else:
        previous = json.loads(path.read_text())
    result = {
        "bits": BITS,
        "sources": 4 * COUNT,
        "sample": 4 * TRIALS,
        "fields": 4 * KEEP,
        "fields_sha256": digest,
        "streams": [],
    }
    for j, (grid, items, features, metadata) in enumerate(streams()):
        mode, n = metadata["mode"], metadata["n"]
        refs, ref_hash = read(RESULTS / f"reference-{mode}-{n}.jsonl.gz")
        metadata["reference_sha256"] = ref_hash
        cases = []
        ratios = []
        for pos, i in enumerate(metadata["ids"]):
            if pos < KEEP:
                frozen, y = fields.pop((mode, n, i))
                system = grid.build(items[i])
                rec = field_record(mode, n, items[i], features[i], system, y, frozen["steps"])
                require(rec == frozen, "retained reassembly")
                verify_canonical(system, rec, y)
            elif generate:
                system = grid.build(items[i])
                y, steps = system.propose()
                rec = field_record(mode, n, items[i], features[i], system, y, steps)
            else:
                rec = previous["streams"][j]["records"][pos]
            require(rec["n"] == n and rec["mode"] == mode, "trial dataset")
            rho, old = compare(items[i], refs[i], features[i], rec)
            ratios.append(rho / old)
            cases.append(rec)
            if (pos + 1) % 8 == 0:
                print("nested", mode, n, pos + 1, flush=True)
        metadata["records"] = cases
        metadata["max_residual_ratio"] = str(max(ratios))
        metadata["equations"] = sum(r["dofs"] for r in cases)
        metadata["elements"] = sum(r["elements"] for r in cases)
        result["streams"].append(metadata)
    require(not fields, "unconsumed witnesses")
    if generate:
        with path.open("x") as f:
            f.write(json.dumps(result, indent=2) + "\n")
    else:
        require(previous == result, "metadata changed")
    print(
        result["sample"],
        "trial comparisons checked against references,",
        result["fields"],
        "integer fields reassembled",
        flush=True,
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--folder", type=Path, default=HERE)
    modes = p.add_mutually_exclusive_group()
    modes.add_argument(
        "--check", action="store_true", help="replay the recorded comparison (default)"
    )
    modes.add_argument(
        "--fields", action="store_true", help="generate the 16 retained fields only"
    )
    modes.add_argument(
        "--generate", action="store_true", help="generate missing fields and new sample log"
    )
    args = p.parse_args()
    if args.fields or args.generate:
        import scipy.sparse.linalg  # noqa: F401 -- initialize BLAS before setting limits
        from threadpoolctl import threadpool_limits

        args.folder.mkdir(exist_ok=True, parents=True)
        with threadpool_limits(limits=1):
            if args.fields or not (args.folder / FIELDS).exists():
                store_fields(args.folder)
            if args.generate:
                test_sample(args.folder, True)
    else:
        test_sample(args.folder)


if __name__ == "__main__":
    main()
