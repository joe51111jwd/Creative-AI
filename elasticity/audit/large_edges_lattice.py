"""Necessary integrality, repetition and compliance-order tests for trial summaries.

No numerical solver is invoked. The exact integer tests cannot replace a trial
field and its equilibrium equations. See LARGE_EDGES.md for the derivations.
"""

from __future__ import annotations

import argparse
import json
from collections import Counter
from functools import cache, lru_cache
from itertools import product
from math import gcd, lcm

from .large_edges import (
    BITS,
    EPS4,
    HERE,
    MESHES,
    RESULTS,
    Q,
    cap_nodes,
    column_constants,
    inspect,
    read,
    require,
    root4,
    shape_key,
)

REPORT = HERE / "large_edges_lattice.json"


def integer(q):
    require(q.q == 1, "off the trial lattice")
    return int(q.p)


@lru_cache(maxsize=8192)
def tetra_scales(vertices, m):
    """Upper denominators using only integer edge determinants and minors."""
    x0, *points = vertices
    a, b, c = ([p[i] - x0[i] for i in range(3)] for p in points)

    def cross(u, v):
        return tuple(u[i] * v[j] - u[j] * v[i] for i, j in ((1, 2), (2, 0), (0, 1)))

    minors = (*cross(b, c), *cross(c, a), *cross(a, b))
    det = abs(sum(a[i] * minors[i] for i in range(3)))
    require(det > 0 and m > 0, "invalid cap determinant")
    g = gcd(*minors)
    stiff = 6 * 256**2 * det
    return stiff // gcd(stiff, m * g * g), det // gcd(det, m * g)


@lru_cache(maxsize=4096)
def scales(shape):
    design = json.loads(shape)
    A, S = 6, 1  # integer stress map for unit grid displacements
    if design is not None:
        points, cells = cap_nodes(design)
        vertices = [tuple(integer(x * 256) for x in point) for point in points]
        for t, mu in cells:
            k, s = tetra_scales(tuple(vertices[i] for i in t), integer(mu * 256))
            A, S = lcm(A, k), lcm(S, s)
    return A, S


@cache
def allowed_signs(cap, L_over_A, power, L):
    numerators = (4, 2, -5, -10, 2, -20) if cap else (4, 2, -5)
    return {
        sum(g * x for g, x in zip(sign, numerators, strict=True)) * (L // 20) * power % L_over_A
        for sign in product((-1, 1), repeat=len(numerators))
    }


def trial(item, rec, feature):
    require(
        item["i"] == rec["i"] and rec["bits"] == 288 and rec["bits"] < BITS,
        "wrong trial index or precision",
    )
    power = 1 << rec["bits"]
    d = item["design"]
    A, S = scales(json.dumps(d, sort_keys=True))
    L = lcm(A, 20)
    J, p, q = map(Q, rec["center"])
    M, rho = Q(rec["moment"]), Q(rec["residual"])
    require(M >= EPS4 and rho >= 0 and J > 0, "invalid trial data")
    integer(J * power * 20)
    integer(p * power)
    integer(q * power)
    integer((M - EPS4) * (power * S) ** 4)
    residual = integer(rho * power * L)
    divisor = L // A
    require(
        residual % divisor in allowed_signs(d is not None, divisor, power, L),
        "impossible signed residual sum",
    )
    # Use the alternate grid-column stability estimate for all consistency tests.
    C, G = feature["stability"], feature["vm"]
    delta = C * C * rho
    load = Q(43 if d else 11, 20)
    a, b = root4(M)
    box = (
        (J - load * delta, J + load * delta),
        (p - delta, p + delta),
        (q - delta, q + delta),
        (a - G * C * rho, b + G * C * rho),
    )
    return box, divisor, residual % divisor


def equivalent(row, n):
    """At x=0 both paths ending in x have only one free vertex, the same one."""
    _, ny, nz = MESHES[n]
    if row["design"]:
        return shape_key(row)
    return tuple(k - 2 if k // 6 < ny * nz and k % 6 == 5 else k for k in row["holes"])


def direction(old, new):
    """+1 expects compliance increase, -1 decrease, 0 makes no assertion."""
    a, b = old["design"], new["design"]
    if a is None:
        require(
            b is None and len(set(old["holes"]) ^ set(new["holes"])) == 1,
            "unexpected dispersed transition",
        )
        return 1 if len(new["holes"]) > len(old["holes"]) else -1
    if a["height"] != b["height"]:
        require(a["fins"] == b["fins"], "simultaneous movement and fin change")
        return 0
    changed = [(f, g) for f, g in zip(a["fins"], b["fins"], strict=True) if f != g]
    require(len(changed) == 1, "unexpected cap transition")
    f, g = changed[0]
    require((f is None) != (g is None), "fin replacement")
    return 1 if g is None else -1


def stream(n, mode, constants):
    name = f"{mode}-{n}.jsonl.gz"
    items, source = read(RESULTS / name)
    refs, reference = read(RESULTS / ("reference-" + name))
    _, features = inspect(mode, n, items, constants)
    counts = Counter()
    residues = Counter()
    repeated = {}
    classes = {}
    previous = None
    for row, rec, feature in zip(items, refs, features, strict=True):
        bounds, mod, r = trial(row, rec, feature)
        counts["tested"] += 1
        residues[f"{r} mod {mod}"] += 1
        key = shape_key(row)
        signature = (tuple(rec["center"]), rec["moment"], rec["residual"], rec["steps"])
        if key in repeated:
            counts["repeated_inputs"] += 1
            counts["identical_replays"] += int(repeated[key] == signature)
        else:
            repeated[key] = signature
        cls = equivalent(row, n)
        if cls in classes:
            common = []
            for (l, h), (a, b) in zip(classes[cls], bounds, strict=True):
                require(max(l, a) <= min(h, b), "disjoint duplicate interval")
                common.append((max(l, a), min(h, b)))
            classes[cls] = tuple(common)
            counts["repeated_physical_systems"] += 1
        else:
            classes[cls] = bounds

        if previous is not None:
            prior, work = previous
            sign = direction(prior, row)
            if sign:
                left, right = (work, bounds[0]) if sign > 0 else (bounds[0], work)
                require(left[0] <= right[1], "compliance reversal")
                if left[1] < right[0]:
                    counts["strict_increase" if sign > 0 else "strict_decrease"] += 1
                else:
                    counts["overlap"] += 1
            else:
                counts["motion_skipped"] += 1
        previous = (row, bounds[0])
    return {
        "mode": mode,
        "n": n,
        "source_sha256": source,
        "reference_sha256": reference,
        "counts": dict(counts),
        "residues": dict(residues),
        "distinct_classes": len(classes),
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    mode = p.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true", help="check recorded summary (default)")
    mode.add_argument("--record", action="store_true", help="create initial summary")
    args = p.parse_args()
    constants = column_constants()
    streams = [stream(n, m, constants) for n in MESHES for m in ("cap", "dispersed")]
    total = Counter()
    for trial_set in streams:
        total.update(trial_set["counts"])
    out = {"counts": dict(total), "streams": streams}
    if args.record:
        with REPORT.open("x") as f:
            f.write(json.dumps(out, indent=2) + "\n")
    else:
        require(json.loads(REPORT.read_text()) == out, "summary changed")
    print(json.dumps(out["counts"], indent=2))


if __name__ == "__main__":
    main()
