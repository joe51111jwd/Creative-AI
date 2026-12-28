"""Quick independent check of two primary archives. Standard library only.

Use --against DIR to compare to fresh runs there. This module checks recorded
truth against every raw interval and the logic of each step. It does not
construct a stiffness matrix, solve a system or verify the stored fields.
"""

from __future__ import annotations

import argparse
import gzip
import json
import math
from collections import Counter
from fractions import Fraction as Q
from hashlib import sha256
from pathlib import Path

RESULTS = Path(__file__).resolve().parents[1] / "results"
OUTPUTS = ("work", "tip_z", "mid_y", "smooth")
DENOTE = ("lo", "truth", "hi")
CAP = dict(
    height=192,
    fins=[
        dict(depth=108, offset=64, shear=256),
        None,
        dict(depth=98, offset=52, shear=200),
        None,
    ],
)


def require(ok, detail):
    if not ok:
        raise ValueError(detail)


def rows(folder, name):
    with gzip.open(folder / (name + ".jsonl.gz"), "rt", encoding="utf8") as f:
        for i, line in enumerate(f):
            r = json.loads(line)
            require(r["i"] == i, (name, i, "index"))
            for clock in ("cert_s", "full_s"):
                dt = r.pop(clock)
                require(math.isfinite(dt) and dt >= 0, (name, i, clock))
            yield r


def codes(x):
    return json.dumps(x, sort_keys=True, separators=(",", ":"), allow_nan=False)


def cap_transition(old, new):
    height, fins = new["height"], new["fins"]
    require(len(fins) == 4 and 160 <= height <= 224, "invalid cap")
    if old["height"] != height:
        require(old["fins"] == fins and abs(old["height"] - height) <= 8, "bad move")
        return "move"
    change = [(u, v) for u, v in zip(old["fins"], fins, strict=True) if u != v]
    require(len(change) == 1, "one changed fin required")
    a, b = change[0]
    if b is None:
        return "remove"
    require(
        a is None
        and 64 <= b["depth"] <= 144
        and 32 <= b["offset"] <= 96
        and 96 <= b["shear"] <= 512,
        "bad addition",
    )
    return "add"


def inspect(name, against=None):
    """Inspect every archived row. Count comparisons per method, per step."""
    meta = json.loads((RESULTS / (name + ".json")).read_text())
    reference = rows(against, name) if against else None
    old = CAP
    live = {}
    seen, ops, verdicts, root = set(), Counter(), Counter(), sha256()
    misses, mismatches, discards = [], [], []
    previous = None
    restored = 0
    if name == "exact":
        best = -1
        c, *_, s4 = map(Q, meta["anchor_truth"])
        ceiling = Q(meta["anchor_hi"][0])
        limit = Q(meta["stress_limit"])
        require(c <= ceiling and 0 <= s4 <= limit**4, "initial incumbent")
    count = 0
    for i, r in enumerate(rows(RESULTS, name)):
        count += 1
        canonical = codes(r)
        root.update((canonical + "\n").encode())
        if reference is not None:
            actual = next(reference, None)
            if actual is None or codes(actual) != canonical:
                mismatches.append(i)
        a, y, b = [tuple(map(Q, r[k])) for k in DENOTE]
        require(len(a) == len(y) == len(b) == 4, (i, "output count"))
        for j, key in enumerate(OUTPUTS):
            ok = (
                (0 <= a[j] <= b[j] and a[j] ** 4 <= y[j] <= b[j] ** 4)
                if j == 3
                else a[j] <= y[j] <= b[j]
            )
            if not ok:
                misses.append([i, key])
        if name == "exact":
            op = cap_transition(old, r["design"])
            old = r["design"]
            seen.add(codes(old))
            require(r["kind"] == op and r["prior_best"] == best, (i, "history"))
            if a[3] > limit:
                decision = "infeasible"
            elif a[0] >= ceiling:
                decision = "no_improvement"
            elif b[3] <= limit and b[0] < ceiling:
                decision = "incumbent"
                best, ceiling, c = i, b[0], y[0]
                require(c <= ceiling and y[3] <= limit**4, (i, "incumbent"))
            else:
                decision = "retain"
            if (
                decision in ("infeasible", "no_improvement")
                and y[3] <= limit**4
                and y[0] < c
            ):
                discards.append(i)
            require(r["decision"] == decision, (i, "screen"))
            verdicts[decision] += 1
        else:
            cell, k = r["cell"], r["missing"]
            require(0 <= cell < 30, (i, "cube"))
            if k is None:
                require(cell in live, (i, "restoration"))
                del live[cell]
                op = "restore"
            else:
                require(0 <= k < 6 and cell not in live, (i, "deletion"))
                live[cell] = 6 * cell + k
                op = "remove"
            holes = sorted(live.values())
            require(len(holes) <= 16 and r["holes"] == holes, (i, "active set"))
            seen.add(tuple(holes))
            if not live:
                restored += 1
                require(previous is None or previous == (a, y, b), (i, "drift"))
                previous = a, y, b
        ops[op] += 1
    if reference is not None:
        require(next(reference, None) is None, "extra rows in fresh run")
    require(
        count == meta["count"] == 2048
        and ops == meta["operations"]
        and len(seen) == meta["distinct_designs"],
        (name, "coverage"),
    )
    if name == "exact":
        require(verdicts == meta["screening"] and best == meta["best_id"], "decisions")
    else:
        require(not live and restored == meta["cancellations"] == 64, "cycles")
    return dict(
        steps=count,
        distinct=len(seen),
        operations=dict(ops),
        raw_scalar_checks=4 * count,
        misses=misses,
        wrong_discards=discards,
        decisions=dict(verdicts),
        identical_intact_visits=restored,
        sha256_without_clocks=root.hexdigest(),
        different_rows=mismatches if reference is not None else None,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--against", type=Path, help="directory containing both new .jsonl.gz files"
    )
    args = parser.parse_args()
    report = {k: inspect(k, args.against) for k in ("exact", "dispersed")}
    print(json.dumps(report, indent=2))
    if any(
        r["misses"] or r["wrong_discards"] or r["different_rows"]
        for r in report.values()
    ):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
