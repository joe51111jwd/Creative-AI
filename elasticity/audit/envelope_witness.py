"""Reconstruct all optional endpoints by a global rank-one relaxation.

No editbounds or scripts imports. Uses full old fields and matrix information
to check the archived endpoint constructions, independently of the local
predictor. This audit is not an online algorithm or a timing comparison.
"""

from __future__ import annotations

import gzip
import json
from collections import Counter
from fractions import Fraction as F
from hashlib import sha256
from math import gcd

import flint
from flint import fmpz, fmpz_mat

from .envelope_fields_audit import (
    DATA,
    GAPS,
    MANIFEST,
    PATCHES,
    SCALE,
    Beam,
    digest,
    edits,
    require,
    solution,
)
from .oracle import add_to

EPS = F(1, 1000)
GRID = 1 << 128


def dot(x, y):
    return sum(a * b for a, b in zip(x, y, strict=True))


def apply(rows, x):
    return [sum(v * x[j] for j, v in row.items()) for row in rows]


def grids(y, p):
    """Find and certify both adjacent multiples of 2^-128 about a root."""
    require(y >= 0 and p in (2, 4), "invalid radical")
    a, b = y.numerator * GRID**p, y.denominator
    k = int(fmpz(a // b).root(p))
    require(k**p * b <= a < (k + 1) ** p * b, "bad integer root")
    return F(k, GRID), F(k + (k**p * b < a), GRID)


def stress(elements, x, d):
    """Direct fourth moment of the von Mises stresses at x/d."""
    total = 0
    for el in elements:
        require(256 % el.sden == 0, "bad stress scale")
        a, b, c, p, q, r = [
            sum(x[j] * v for j, v in row) * (256 // el.sden) for row in el.maps
        ]
        total += (
            (a - b) ** 2 + (b - c) ** 2 + (c - a) ** 2 + 6 * (p * p + q * q + r * r)
        ) ** 2
    return F(total, 4 * (256 * d) ** 4)


def residual_energy(cells, mu256, actual, trial, d):
    """Element-error energy through inverse Hooke law on stresses.

    Unit-grid volume 1/6 and lambda = mu give sigma:epsilon/6 =
    (5*sigma:sigma - trace(sigma)^2)/(60*mu). Both displacement fields may
    have independent integer scales. All stress rows use scale 256.
    """
    z, t = actual
    residual = [w * d - v * t for w, v in zip(z, trial, strict=True)]
    scale = t * d
    groups = Counter()
    for i, el in enumerate(cells):
        a, b, c, p, q, r = [
            sum(residual[j] * v for j, v in row) * (256 // el.sden) for row in el.maps
        ]
        measure = (
            5 * (a * a + b * b + c * c + 2 * (p * p + q * q + r * r)) - (a + b + c) ** 2
        )
        groups[mu256[i] if mu256 else 256] += measure
    return sum(F(m, 60 * 256 * mu * scale**2) for mu, m in groups.items())


def solve_multiple(L, h, energy, load, probes):
    """Use the same row operations on [L,h; h',-energy] and all three RHS.

    Return exact solutions with zero free variables. Trailing rows of the
    jointly reduced right hand sides characterize consistency, including
    consistency of arbitrary combinations of the load and signed probes.
    """
    n = len(L)
    keep = [i for i in range(n) if L[i] or h[i] or load[i] or i in probes]
    M = [[L[i].get(j, 0) for j in keep] + [h[i]] for i in keep]
    M.append([h[j] for j in keep] + [-energy])
    rhs = [[load[i], *(SCALE * int(i == p) for p in probes)] for i in keep] + [[0] * 3]
    N = len(M)
    mat = fmpz_mat([a + b for a, b in zip(M, rhs, strict=True)])
    reduced, den, rank = mat.rref()
    d = int(den)
    R = [[int(y) for y in row] for row in reduced.tolist()[:rank]]
    pivots = [next(i for i, v in enumerate(r) if v) for r in R]
    r = sum(i < N for i in pivots)
    require(
        pivots == sorted(set(pivots))
        and d
        and all(row[p] == d for p, row in zip(pivots, R, strict=True)),
        "non-echelon output",
    )
    tail = [tuple(row[N + j] for row in R[r:]) for j in range(3)]
    # Exhibit null vectors directly for any incompatible RHS. A nonzero
    # pairing proves obstruction without trusting a numerical rank threshold.
    if r < rank:
        witnesses = []
        for i in sorted(set(range(N)) - set(pivots)):
            z = [0] * N
            z[i] = d
            for p, row in zip(pivots[:r], R[:r], strict=True):
                z[p] = -row[i]
            pairings = [dot(z, b) for b in zip(*rhs, strict=True)]
            if any(pairings):
                require(all(dot(row, z) == 0 for row in M), "bad null vector")
                witnesses.append(pairings)
        checked = list(zip(*witnesses, strict=True))
        require(
            len(checked) == 3
            and all(any(a) == any(b) for a, b in zip(tail, checked, strict=True)),
            "missing null obstruction",
        )
        tail = checked
    states = []
    for j, z in enumerate(tail):
        if any(z):
            states.append(None)
            continue
        num = [0] * N
        for p, row in zip(pivots[:r], R[:r], strict=True):
            num[p] = row[N + j]
        require(
            all(dot(a, num) == d * b[j] for a, b in zip(M, rhs, strict=True)),
            "saddle residual",
        )
        m = gcd(d, *num)
        x = [0] * (n + 1)
        for i, v in zip([*keep, n], num, strict=True):
            x[i] = v // m
        states.append((x, d // m))
    return states, tail


def independent(a, b):
    i = next(i for i, v in enumerate(a) if v)
    return any(a[i] * v != b[i] * u for u, v in zip(a, b, strict=True))


def patch(box, beam, model, old, edit, patch_size, truth, counts, actual):
    """Use the global old field to form rank-one exterior energy directly."""
    x, d = old
    kind, e, num, _ = edit
    absent = set(GAPS) - {e} if kind == "add" else {e} if kind == "remove" else set()
    indices = (j for j in range(72) if j not in absent)
    L = [{} for _ in x]
    changed = []
    mu256 = []
    outside = []
    for j, t in zip(indices, model.tets, strict=True):
        active = (j == e, j // 6 == e // 6, (j // 6) % 4 == (e // 6) % 4)[patch_size]
        if active:
            changed.append(t)
            mu256.append(num if j == e else 256)
            add_to(L, t, SCALE // t.kden)
        else:
            outside.append(t)
    load = [model.f.get(i, 0) for i in range(len(x))]
    kx = apply(model.K, x)
    beta = dot(x, kx)
    fx = dot(load, x)
    lower = F(fx**2, SCALE * beta)
    require(lower == box[0][0] and lower <= truth[0], "wrong Rayleigh endpoint")
    counts["Rayleigh"] += 1
    h = [a - b for a, b in zip(kx, apply(L, x), strict=True)]
    energy = dot(h, x)
    require(energy > 0, "zero true exterior energy")
    states, tail = solve_multiple(L, h, energy, load, beam.probes)
    if states[0] is None:
        counts["work_unbounded"] += 1
        for p, z in zip(beam.probes, tail[1:], strict=True):
            if any(z):
                require(independent(tail[0], z), "unexpected one-sided signed case")
                counts["two_free_directions"] += 1
            else:
                require(any(a for i, a in enumerate(kx) if i != p), "constant probe")
                counts["load_free_probe_fixed"] += 1
        require(
            box == [(lower, None), (None, None), (None, None), (EPS, None)],
            "bad singular box",
        )
        return None
    counts["work_finite"] += 1
    y, q = states[0]
    upper = F(dot(load, y[:-1]), SCALE * q)
    width = upper - lower
    require(
        upper == box[0][1] and upper >= truth[0] and width > 0, "wrong relaxed endpoint"
    )
    mid = [w * beta + v * fx * q for w, v in zip(y[:-1], x, strict=True)]
    den = 2 * beta * q
    alpha = F(d * y[-1], 2 * q) + F(d * fx, 2 * beta)
    error = residual_energy(changed, mu256, actual, mid, den)
    error += residual_energy(
        outside, None, actual, [alpha.numerator * v for v in x], alpha.denominator * d
    )
    require(4 * error == width, "energy split identity")
    counts["energy_identity"] += 1
    for j, p in enumerate(beam.probes, 1):
        probe = states[j]
        if probe is None:
            require(box[j] == (None, None), "unexpected bounded probe")
            counts["probe_free"] += 1
        else:
            counts["probe_finite"] += 1
            g, t = probe
            center = F(mid[p], den)
            radius2 = width * (F(g[p], t) - F(SCALE * x[p] ** 2, beta)) / 4
            require(
                (truth[j] - center) ** 2 <= radius2, "outside exact signed interval"
            )
            rad = grids(radius2, 2)[1]
            require(box[j] == (center - rad, center + rad), "wrong probe radius")
    c = 18 * max(F(1), F(num, 256))
    center4 = EPS**4 + stress(changed, mid, den) + alpha**4 * stress(outside, x, d)
    lo, hi = grids(center4, 4)
    err = grids(c * width / 4, 2)[1]
    cap = grids(EPS**4 + (c * upper) ** 2, 4)[1]
    require(box[3] == (max(EPS, lo - err), min(cap, hi + err)), "wrong stress box")
    counts["cap_stricter"] += cap < hi + err
    counts["floor_stricter"] += EPS > lo - err
    return hi, err, cap


def witness():
    flint.ctx.threads = 1
    report = json.loads(MANIFEST.read_text())["audit"]
    require(report["expected"]["archive_sha256"] == digest(DATA), "archive changed")
    special = {r["i"] for r in report["escapes"]}
    beam = Beam()
    old = {}
    for name in ("remove", "add"):
        x, d, *_ = solution(beam.build(name), beam.probes)
        old[name] = x, d
    counts = Counter()
    details = {}
    h = sha256()
    with gzip.open(DATA, "rt") as f:
        for i, (line, edit) in enumerate(zip(f, edits(), strict=True)):
            row = json.loads(line)
            require(row["i"] == i and tuple(row["edit"]) == edit, "edit mismatch")
            model = beam.build(*edit)
            ref = old["add" if edit[0] == "add" else "remove"]
            z, q, truth, _ = solution(model, beam.probes)
            require(truth == tuple(map(F, row["truth"])), "wrong independent state")
            for j, label in enumerate(PATCHES):
                box = [
                    tuple(None if v is None else F(v) for v in span)
                    for span in row["patches"][label]["bounds"]
                ]
                info = patch(box, beam, model, ref, edit, j, truth, counts, (z, q))
                if info:
                    h.update((" ".join(map(str, info)) + "\n").encode())
                if i in special and j:
                    details.setdefault(i, {})[label] = dict(
                        zip(("center_hi", "error", "cap"), map(str, info), strict=True)
                    )
    require(
        counts["Rayleigh"] == report["expected"]["boxes"], "incomplete witness stream"
    )
    return {
        "counts": dict(counts),
        "exceptions": details,
        "stress_terms_sha256": h.hexdigest(),
    }


if __name__ == "__main__":
    print(json.dumps(witness(), indent=2))
