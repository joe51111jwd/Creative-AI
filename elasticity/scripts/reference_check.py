"""Reconstitute every reference interval and compare it to the candidate.

Standard library only. Assumes the archived full-system trial summaries,
including the residual one-norm, are correct. Run scripts.large_truth to
repeat their computation. All containment and width inequalities use exact
rational arithmetic, including the check after outward binary64 rounding.
"""

from __future__ import annotations

import argparse
import csv
import gzip
import hashlib
import json
import math
from contextlib import ExitStack
from fractions import Fraction as Q
from itertools import repeat
from pathlib import Path

from .diagnostics import OUTPUTS, binary, directed, interval

SIZE = {180: 30, 1440: 320, 6048: 1536}
N = 2048
ROOT_BITS = 384


def require(cond, why):
    if not cond:
        raise ValueError(why)


def fourth(m):
    require(m >= 0, "negative fourth moment")
    unit = 1 << ROOT_BITS
    k = math.isqrt(math.isqrt((m.numerator << (4 * ROOT_BITS)) // m.denominator))
    a = Q(k, unit)
    b = a if a**4 == m else Q(k + 1, unit)
    require(0 <= a <= b and a**4 <= m <= b**4, "fourth root")
    return a, b


def reference(size, row, saved, log):
    cap = row["design"]
    holes = row["holes"]
    if size == 180:
        require(cap == saved.get("design") and holes == saved.get("holes", []), "input")
        a, b, c, moment = map(Q, saved["truth"])
        return ((a, a), (b, b), (c, c), fourth(moment))
    require(
        all(log[k] == saved[k] for k in ("i", "residual", "steps", "bits"))
        and not log["failures"],
        ("repeated solve mismatch", size, row["i"]),
    )
    count = SIZE[size]
    require(
        len({i // 6 for i in holes}) == len(holes)
        and all(0 <= i < 6 * count for i in holes),
        "hole pattern",
    )
    require(not (holes and cap), "mixed reference")
    added = 2 + sum(f is not None for f in cap["fins"]) if cap else 0
    # Base forces have norm 11/20, apex forces add 8/5.
    forces = Q(11, 20) + (Q(8, 5) if cap else 0)
    c = 90 * (6 * count + added) ** 2 * (16 if holes else 1)
    residual = Q(saved["residual"])
    require(residual >= 0, "residual")
    delta = c * c * residual
    center = tuple(map(Q, saved["center"]))
    spread = (delta * forces, delta, delta)
    a, b = fourth(Q(saved["moment"]))
    err = 25 * c * residual
    return (
        *((x - e, x + e) for x, e in zip(center, spread, strict=True)),
        (a - err, b + err),
    )


def quantile(xs, p):
    t = (len(xs) - 1) * p
    i = math.floor(t)
    return xs[i] + (t - i) * (xs[math.ceil(t)] - xs[i])


def ranges(items):
    low = sorted(lo for lo, _ in items)
    high = sorted(hi for _, hi in items)
    return {
        k: [directed(quantile(low, p), -1), directed(quantile(high, p), 1)]
        for k, p in (("median", Q(1, 2)), ("p95", Q(19, 20)), ("max", Q(1)))
    }


class Study:
    def __init__(self, name):
        self.name = name
        self.widths = [[] for _ in OUTPUTS]
        self.absolute = [[] for _ in OUTPUTS]
        self.tight = [0] * 4
        self.outside = [0] * 4
        self.failures = []

    def add(self, item, source, target, inner):
        i = item["i"]
        box = interval(item)
        require(len(box) == 4, "number of components")
        display = binary(box)
        flags = []
        if "double_lo" in item:
            require(
                display
                == tuple(zip(item["double_lo"], item["double_hi"], strict=True)),
                (i, "binary64 export"),
            )
        for j, ((left, h), (x, y), (a, b), pair) in enumerate(
            zip(box, display, target, inner, strict=True)
        ):
            if not left <= a <= b <= h:
                self.failures.append((i, OUTPUTS[j], "raw inclusion"))
            if not x <= left <= h <= y:
                self.failures.append((i, OUTPUTS[j], "outward rounding"))
            if not x <= a <= b <= y:
                self.failures.append((i, OUTPUTS[j], "binary inclusion"))
            if (x, y) == pair:
                self.tight[j] += 1
            if not x <= source["dpbsv"][j] <= y:
                flags.append(j)
                self.outside[j] += 1
            self.absolute[j].append((h - left, h - left))
            require(a * b > 0, (self.name, i, j, "undefined relative width"))
            self.widths[j].append(
                ((h - left) / max(abs(a), abs(b)), (h - left) / min(abs(a), abs(b)))
            )
        require(flags == item["outside"], (self.name, i, flags))

    def finish(self):
        return dict(
            failures=self.failures,
            tightest_binary64=self.tight,
            outside=self.outside,
            relative=[ranges(d) for d in self.widths],
            absolute=[ranges(d) for d in self.absolute],
        )


def check_one(size, kind, source, truths, out):
    key = f"{kind}-{size}"
    methods = (kind, "quick", "fast") if kind == "cap" else (kind, "ledger")
    tag = f"reference-{key}" if size != 180 else ("exact" if kind == "cap" else kind)
    studies = {m: Study(m) for m in methods}
    max_ref_width = [Q(0)] * 4
    not_nearest, outside, ambiguous = [0] * 4, [0] * 4, []
    hashes = {}
    with ExitStack() as context:

        def stream(name, folder=source):
            path = folder / (name + ".jsonl.gz")
            digest = hashlib.sha256()
            hashes[name] = digest
            f = context.enter_context(gzip.open(path))
            for line in f:
                digest.update(line)
                yield json.loads(line)

        inputs = [stream(f"{m}-{size}") for m in methods]
        refs = stream(tag, truths if size != 180 else source)
        logs = stream(f"audit-{key}") if size != 180 else repeat(None, N)
        for i, saved, log, *items in zip(range(N), refs, logs, *inputs, strict=True):
            row = items[0]
            require(
                saved["i"] == i
                and all(
                    z["i"] == i
                    and z["design"] == row["design"]
                    and z["holes"] == row["holes"]
                    for z in items
                ),
                "wrong edit",
            )
            require((kind == "cap") == bool(row["design"]), (key, i))
            target = reference(size, row, saved, log)
            inner = list(binary(target))
            for j, ((a, b), (x, y), v) in enumerate(
                zip(target, inner, row["dpbsv"], strict=True)
            ):
                max_ref_width[j] = max(max_ref_width[j], b - a)
                unique = x == a == b == y or (
                    x < a <= b < y and math.nextafter(x, math.inf) == y
                )
                rounded = float(a) == float(b)
                require(math.isfinite(v), (key, i, j, "DPBSV"))
                if not unique or not rounded:
                    ambiguous.append([i, OUTPUTS[j], unique, rounded])
                    if not unique:
                        inner[j] = None
                diff = rounded and v != float(a)
                off = unique and not x <= v <= y
                not_nearest[j] += diff
                outside[j] += off
                if out:
                    out.writerow(
                        [
                            key,
                            i,
                            OUTPUTS[j],
                            v.hex(),
                            x.hex(),
                            y.hex(),
                            float(a).hex() if rounded else "",
                            int(diff),
                            int(off),
                        ]
                    )
            for method, item in zip(methods, items, strict=True):
                if "residual" in item:
                    require(
                        item["residual"] == saved["residual"]
                        and item["steps"] == saved["steps"],
                        (key, i, method),
                    )
                studies[method].add(item, row, target, inner)
    return dict(
        count=N,
        max_ref_width=[directed(z, 1) for z in max_ref_width],
        ambiguous=ambiguous,
        dpbsv_not_nearest=not_nearest,
        dpbsv_outside_tight=outside,
        methods={k: s.finish() for k, s in studies.items()},
        uncompressed_sha256={k: h.hexdigest() for k, h in hashes.items()},
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=Path("results"))
    parser.add_argument("--truths", type=Path)
    parser.add_argument("--save", type=Path, help="write the summary and rounding log")
    parser.add_argument("--size", type=int, choices=list(SIZE))
    parser.add_argument("--mode", choices=["cap", "dispersed"])
    args = parser.parse_args()
    data = {}
    with ExitStack() as context:
        stream = None
        if args.save:
            args.save.mkdir(exist_ok=True, parents=True)
            stream = csv.writer(
                context.enter_context(
                    gzip.open(args.save / "reference-rounding.csv.gz", "wt", newline="")
                )
            )
            stream.writerow(
                [
                    "walk",
                    "case",
                    "output",
                    "dpbsv",
                    "lower",
                    "upper",
                    "nearest",
                    "different_nearest",
                    "outside_tight",
                ]
            )
        for size in SIZE:
            if args.size and size != args.size:
                continue
            for key in ("cap", "dispersed"):
                if args.mode and key != args.mode:
                    continue
                study = check_one(
                    size, key, args.source, args.truths or args.source, stream
                )
                data[f"{key}-{size}"] = study
                print(
                    key,
                    size,
                    "reference ambiguities",
                    len(study["ambiguous"]),
                    "DPBSV outside smallest",
                    sum(study["dpbsv_outside_tight"]),
                    "candidate failures",
                    sum(len(z["failures"]) for z in study["methods"].values()),
                    flush=True,
                )
    if args.save:
        (args.save / "reference-check.json").write_text(
            json.dumps(data, indent=2) + "\n"
        )
    else:
        path = args.source / "reference-check.json"
        expected = json.loads(path.read_text())
        for k, v in data.items():
            require(v == expected[k], ("unexpected audit change", k))
    require(
        not any(y["failures"] for d in data.values() for y in d["methods"].values()),
        "failed inclusion(s)",
    )


if __name__ == "__main__":
    main()
