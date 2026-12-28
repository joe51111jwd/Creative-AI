"""Compare exact membership with the four historical signed-cap problems.

The incumbent is each other archived row in turn. Its solved work sets the
strict cutoff, its signed reading the closed cap. A positive answer concerns
a supported PSD completion only. No stress constraint is imposed here.
"""

from __future__ import annotations

import argparse
import gzip
import json
import os
from collections import Counter
from hashlib import sha256
from pathlib import Path
from resource import RUSAGE_SELF, getrusage
from time import perf_counter_ns, process_time_ns

import flint

from editbounds.joint_exact import prepare
from editbounds.model import QM, UNIT, Q
from editbounds.reference import ExactFull, exact_assemble
from editbounds.singular import root_interval

from .envelope_test import (
    COUNT,
    NAMES,
    PROBES,
    M,
    dipole,
    element_ids,
    full,
    material,
    patch,
    stream,
)

CASES = tuple((j, s) for j in range(2) for s in (1, -1))
CODES = {"retain": 0, "work": 1, "point": 2, "joint": 3, "tangent": 4}


def make_rule(anchor, edit):
    """A single strip setup, exact old quantities and two unsigned probes."""
    v, work, _ = anchor
    op, e, num, force = edit
    ids = {j: element_ids(j) for j in patch(e, "strip")}
    selected = sorted(
        set(PROBES).union(i for row in ids.values() for i in row if i >= 0)
    )
    addr = {i: j for j, i in enumerate(selected)}
    n = len(selected)
    P, H = QM(n, n), QM(n, n)
    for j, row in ids.items():
        old = material(op, j)
        new = Q(num, 256) if e == j else old
        loc = [addr.get(i, -1) for i in row]
        for target, mu in ((P, old), (H, new)):
            if mu:
                exact_assemble(target, UNIT[j % 6].K, loc, mu)
    f = M.loads()
    df = dipole(e, force)
    probe_rows = [[int(i == p) for i in selected] for p in PROBES]
    return prepare(
        P,
        H,
        [v[i] for i in selected],
        [f.get(i, 0) for i in selected],
        work,
        [df.get(i, 0) for i in selected],
        probe_rows,
        outside=not f.keys() <= addr.keys(),
    )


def compare_box(model, row):
    # This archive has only finite strip intervals. Validate all three
    # relevant marginal ranges independently of any threshold decisions.
    a = model.points[0].a
    if a is None or any(rule.a != a for rule in model.points):
        raise ValueError("unexpected work range")
    boxes = [(model.gamma, model.gamma + a)]
    for rule in model.points:
        if rule.shape not in ("ellipse", "line", "constant"):
            raise ValueError("unexpected probe range")
        center = rule.eta + rule.h / 2
        rad = root_interval((a * rule.b / 4) ** 2, 128)[1]
        boxes.append((center - rad, center + rad))
    if [[str(x) for x in pair] for pair in boxes] != row["patches"]["strip"]["bounds"][
        :3
    ]:
        raise ValueError("strip intervals changed")


def quadratic_cut(rule):
    """Check a nondegenerate section via a concave quadratic, no radical.

    This is the independent scalar test used by the Lean Cut argument.
    It shares only the exact section coefficients with the decision rule.
    """
    a, h = rule.a, rule.h
    if rule.shape == "ellipse":
        p, q, scale = rule.D * a, rule.D, a
    elif rule.shape == "parabola":
        p, q, scale = rule.b, Q(0), Q(1)
    else:
        raise ValueError("need a nondegenerate section")
    slope2 = 2 * (q + h * h)

    def test(best, limit):
        if best <= rule.gamma:
            return False
        if limit > rule.eta:
            return True
        z = scale * (limit - rule.eta)
        U = best - rule.gamma
        if a is not None:
            U = min(U, a)
        at_end = h * U - z
        if at_end < 0 or U * (p - q * U) > at_end * at_end:
            return True
        vertex = p + 2 * h * z
        return 0 < vertex < slope2 * U and 2 * slope2 * z * z < vertex * vertex

    return test


def run(folder, count=COUNT):
    cpu, wall = process_time_ns(), perf_counter_ns()
    path = folder / "envelope.jsonl.gz"
    digest = sha256(path.read_bytes()).hexdigest()
    summary = json.loads((folder / "envelope.json").read_text())
    old = json.loads((folder / "joint-pairs.json").read_text())
    if (
        digest != summary["sha256"]
        or summary["cases"] != COUNT
        or digest != old["archive_sha256"]
    ):
        raise ValueError("different source archive")
    with gzip.open(path, "rt") as f:
        rows = [json.loads(line) for line in f]
    for i, (row, edit) in enumerate(zip(rows, stream(COUNT), strict=True)):
        if row["i"] != i or row["edit"] != list(edit):
            raise ValueError("incorrect edit sequence")
    rows = rows[:count]
    truth = [list(map(Q, row["truth"][:3])) for row in rows]
    thresholds = [[(t[0], s * t[1 + j]) for t in truth] for j, s in CASES]
    setup = process_time_ns()
    base = ExactFull(M)
    intact, gapped = full(base), full(base, gapped=True)
    anchor_ns = process_time_ns() - setup
    prepare_ns = query_ns = cut_ns = 0
    cut_misses = []
    shapes = Counter()
    tally = [Counter() for _ in CASES]
    joint = []
    tangent = []
    false = []
    positives = [0] * len(CASES)
    h = sha256()
    for i, row in enumerate(rows):
        item = row["edit"]
        start = process_time_ns()
        model = make_rule(gapped if item[0] == "add" else intact, item)
        rules = [model.signed(j, s) for j, s in CASES]
        prepare_ns += process_time_ns() - start
        compare_box(model, row)
        shapes.update(rule.shape for rule in rules)
        for p, rule in enumerate(rules):
            table = thresholds[p]
            work, point = table[i]
            reason = rule.reason
            start = process_time_ns()
            answers = [
                reason(best, cap) for k, (best, cap) in enumerate(table) if i != k
            ]
            query_ns += process_time_ns() - start
            start = process_time_ns()
            test = quadratic_cut(rule)
            extra = [test(best, cap) for k, (best, cap) in enumerate(table) if i != k]
            cut_ns += process_time_ns() - start
            h.update(bytes(CODES[key] for key in answers))
            tally[p].update(answers)
            for offset, key in enumerate(answers):
                k = offset + int(offset >= i)
                if extra[offset] != (key == "retain"):
                    cut_misses.append([i, k, p, key])
                best, cap = table[k]
                if work < best and point <= cap:
                    positives[p] += 1
                    if key != "retain":
                        false.append([i, k, p, key])
                if key == "joint":
                    joint.append([i, k, p])
                elif key == "tangent":
                    tangent.append([i, k, p])
        if (i + 1) % 128 == 0 or i + 1 == count:
            print(
                i + 1, "/", count, "query seconds", round(query_ns / 1e9, 3), flush=True
            )
    totals = sum(tally, Counter())
    decisions = len(CASES) * count * (count - 1)
    if sum(totals.values()) != decisions:
        raise ArithmeticError("incorrect decision count")
    old_keys = sorted(
        [x["candidate"], x["incumbent"], x["problem"]]
        for x in old["joint_cases"]
        if max(x["candidate"], x["incumbent"]) < count
    )
    report = {
        "archive_sha256": digest,
        "candidates": count,
        "decisions": decisions,
        "totals": totals,
        "shapes": shapes,
        "strict_improvements": sum(positives),
        "discards": decisions - totals["retain"],
        "false_discards": false,
        "quadratic_disagreements": cut_misses,
        "problems": [
            {
                "name": NAMES[j + 1],
                "sign": s,
                "tally": tally[p],
                "strict_improvements": positives[p],
            }
            for p, (j, s) in enumerate(CASES)
        ],
        "coupled_ids_match": old_keys == sorted(joint),
        "tangent_ids": tangent,
        "tally_matches": [
            tally[p] == Counter(case["tally"]) for p, case in enumerate(old["problems"])
        ]
        if count == COUNT
        else None,
        "codes": CODES,
        "codes_sha256": h.hexdigest(),
    }
    report["run"] = {
        "anchor_ns": anchor_ns,
        "prepare_ns": prepare_ns,
        "query_ns": query_ns,
        "quadratic_ns": cut_ns,
        "total_cpu_ns": process_time_ns() - cpu,
        "total_wall_ns": perf_counter_ns() - wall,
        "rss_kib": getrusage(RUSAGE_SELF).ru_maxrss,
        "affinity": sorted(os.sched_getaffinity(0)),
        "nice": os.nice(0),
        "flint": flint.__version__,
    }
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--folder", type=Path, default=Path("results"))
    parser.add_argument("--pilot", type=int)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    if args.pilot is not None and (not 1 < args.pilot < COUNT or args.check):
        parser.error("pilot requires 2..1151 rows and no --check")
    flint.ctx.threads = 1
    data = run(args.folder, args.pilot or COUNT)
    dest = args.folder / "joint-exact.json"
    print(json.dumps(data, indent=2))
    if args.check:
        saved = json.loads(dest.read_text())
        saved.pop("run")
        if saved != {k: v for k, v in data.items() if k != "run"}:
            raise ValueError("different exact decisions")
    elif args.pilot is None:
        with dest.open("x") as f:
            json.dump(data, f, indent=2)
            f.write("\n")
    if data["quadratic_disagreements"]:
        raise ArithmeticError("independent quadratic disagreement")
    if data["false_discards"]:
        raise ArithmeticError("unsafe discard")


if __name__ == "__main__":
    main()
