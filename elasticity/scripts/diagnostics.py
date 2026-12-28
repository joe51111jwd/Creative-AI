"""Independent endpoint audit using only the Python standard library.

Check archived exact rational references and original binary64 comparison
flags. For the two larger beams check the validation records plus the
nesting inequalities. This reader never calls FLINT, NumPy or a solver.
The full numerical re-solves are separate, see the reproduction guide.
"""

from __future__ import annotations

import argparse
import csv
import gzip
import json
import math
from collections import Counter
from fractions import Fraction
from pathlib import Path

OUTPUTS = ("compliance", "tip_z", "mid_y", "stress4")


def records(root, name, count=2048):
    with gzip.open(root / f"{name}.jsonl.gz", "rt") as stream:
        items = [json.loads(line) for line in stream]
    if len(items) != count or any(
        item.get("i", j) != j for j, item in enumerate(items)
    ):
        raise ValueError(f"unexpected row order or count in {name}")
    return items


def directed(value, direction):
    x = float(value)
    if (direction > 0 and x < value) or (direction < 0 and x > value):
        x = math.nextafter(x, direction * math.inf)
    return x


def interval(item):
    return tuple(zip(map(Fraction, item["lo"]), map(Fraction, item["hi"]), strict=True))


def binary(box):
    return tuple((directed(lo, -1), directed(hi, 1)) for lo, hi in box)


def failures(box, truth):
    if len(box) != 4 or len(truth) != 4:
        raise ValueError("expected four outputs")
    for j, ((lo, hi), y) in enumerate(zip(box, truth, strict=True)):
        if j == 3:
            if not (0 <= lo <= hi and lo**4 <= y <= hi**4):
                yield j
        elif not lo <= y <= hi:
            yield j


def stats(xs):
    vals = sorted(xs)

    def quantile(q):
        t = q * (len(vals) - 1)
        k = math.floor(t)
        return vals[k] + (t - k) * (vals[math.ceil(t)] - vals[k])

    return [quantile(q) for q in (0.5, 0.95, 1)]


class Audit:
    def __init__(self):
        self.misses = []
        self.studies = {}
        self.comparisons = {}
        self.flags = 0
        self.failures = []

    def series(self, name, tests):
        bad = len(self.misses)
        ns = 0
        tight = [0] * 4
        widths = [[] for _ in OUTPUTS]
        rel = [[] for _ in OUTPUTS]
        doubles = [[] for _ in OUTPUTS]
        for i, item, expected in tests:
            ns += 1
            y = tuple(map(Fraction, expected))
            b = interval(item)
            display = binary(b)
            exact_display = tuple((Fraction(a), Fraction(z)) for a, z in display)
            for mode, box in (("rational", b), ("binary64", exact_display)):
                for j in failures(box, y):
                    self.misses.append([name, i, OUTPUTS[j], mode])
            for j, ((lo, hi), (a, z)) in enumerate(zip(b, display, strict=True)):
                if "binary_lo" in item:
                    if (
                        float.fromhex(item["binary_lo"][j]),
                        float.fromhex(item["binary_hi"][j]),
                    ) != (a, z):
                        raise ValueError((name, i, j, "display"))
                widths[j].append(float(hi - lo))
                actual = abs(float(y[j])) ** (0.25 if j == 3 else 1)
                if actual:
                    rel[j].append(float(hi - lo) / actual)
                doubles[j].append(z - a)
                if j == 3:
                    left, right = Fraction(a) ** 4, Fraction(z) ** 4
                else:
                    left, right = Fraction(a), Fraction(z)
                if (left == right == y[j]) or (
                    math.nextafter(a, math.inf) == z and left < y[j] < right
                ):
                    tight[j] += 1
        self.studies[name] = dict(
            boxes=ns,
            endpoint_misses=len(self.misses) - bad,
            tightest_binary64=tight,
            raw_absolute=[stats(v) for v in widths],
            raw_relative_nonzero=[stats(v) if v else None for v in rel],
            nonzero_counts=[len(v) for v in rel],
            binary64_absolute=[stats(v) for v in doubles],
        )

    def exact(self, root):
        for name in ("exact", "dispersed", "green", "port", "quartic"):
            data = records(root, name, 1024 if name == "quartic" else 2048)
            if name == "green":
                for label in data[0]["variants"]:
                    self.series(
                        "green/" + label,
                        (
                            (i, r["variants"][label], r["truth"])
                            for i, r in enumerate(data)
                        ),
                    )
                name = "green/two_anchors"
            if name == "quartic":
                for label in ("projected", "grouped", "gram"):
                    self.series(
                        "quartic/" + label,
                        ((i, r[label], r["truth"]) for i, r in enumerate(data)),
                    )
                continue
            if name == "dispersed":
                other = records(root, "interactions")
                if any(
                    x["holes"] != y["holes"] for x, y in zip(data, other, strict=True)
                ):
                    raise ValueError("interaction edit mismatch")
                for step in range(3):
                    self.series(
                        f"interaction/{step + 1}",
                        (
                            (i, r["boxes"][step], data[i]["truth"])
                            for i, r in enumerate(other)
                        ),
                    )
            self.series(name, ((i, r, r["truth"]) for i, r in enumerate(data)))
        for name in ("quick", "ledger", "fast"):
            data = records(root, name + "-180")
            full = records(root, "dispersed" if name == "ledger" else "exact")
            if any(
                x["holes"] != y.get("holes", []) or x["design"] != y.get("design")
                for x, y in zip(data, full, strict=True)
            ):
                raise ValueError("reference edit mismatch")
            self.series(name, ((i, r, full[i]["truth"]) for i, r in enumerate(data)))

    def double_comparisons(self, root, stream):
        writer = csv.writer(stream)
        writer.writerow(
            [
                "method",
                "base_free",
                "row",
                "output",
                "direction",
                "dpbsv",
                "outward_endpoint",
                "excess",
                "reference",
            ]
        )
        for n in (180, 1440, 6048):
            for base, methods in [
                ("cap", ["cap", "quick", "fast"]),
                ("dispersed", ["dispersed", "ledger"]),
            ]:
                full = records(root, f"{base}-{n}")
                audit = records(root, f"audit-{base}-{n}")
                if n == 180:
                    exact = records(root, "exact" if base == "cap" else "dispersed")
                    for d, e in zip(full, exact, strict=True):
                        if (
                            d["design"] != e.get("design")
                            or d["holes"] != e.get("holes", [])
                            or interval(d) != interval(e)
                        ):
                            raise ValueError(
                                ("reference enclosure mismatch", base, d["i"])
                            )
                for method in methods:
                    tag = f"{method}-{n}"
                    series = full if method == base else records(root, tag)
                    rows = 0
                    counts = Counter()
                    largest = [0.0] * 4
                    for i, (r, ref, check) in enumerate(
                        zip(series, full, audit, strict=True)
                    ):
                        if ref["design"] != r["design"] or ref["holes"] != r["holes"]:
                            raise ValueError((tag, i, "case"))
                        b = interval(r)
                        for j, ((lo, hi), (a, z)) in enumerate(
                            zip(b, interval(ref), strict=True)
                        ):
                            if not lo <= a <= z <= hi:
                                self.failures.append([tag, i, j, "nesting"])
                        for t in ("failures", "binary_failures", "not_nested"):
                            if r.get(t) or check.get(t):
                                self.failures.append([tag, i, t])
                        display = binary(b)
                        if method == base and display != tuple(
                            zip(ref["double_lo"], ref["double_hi"], strict=True)
                        ):
                            raise ValueError((tag, i, "rounding"))
                        flags = []
                        for j, ((lo, hi), v) in enumerate(
                            zip(display, ref["dpbsv"], strict=True)
                        ):
                            if lo <= v <= hi:
                                continue
                            flags.append(j)
                            counts[OUTPUTS[j]] += 1
                            side, endpoint = ("below", lo) if v < lo else ("above", hi)
                            excess = abs(v - endpoint)
                            largest[j] = max(largest[j], excess)
                            reference = (
                                "exact"
                                if n == 180
                                else (
                                    "nested residual"
                                    if method == "fast"
                                    else "residual"
                                )
                            )
                            writer.writerow(
                                [
                                    method,
                                    n,
                                    i,
                                    OUTPUTS[j],
                                    side,
                                    repr(v),
                                    repr(endpoint),
                                    repr(excess),
                                    reference,
                                ]
                            )
                        if r["outside"] != flags:
                            raise ValueError(
                                (tag, i, "reported flags", r["outside"], flags)
                            )
                        rows += bool(flags)
                        self.flags += len(flags)
                    self.comparisons[tag] = dict(
                        rows=rows,
                        components=[counts[k] for k in OUTPUTS],
                        max_excess=largest,
                    )


def main(root):
    reader = Audit()
    reader.exact(root)
    print(
        "Rational and outward binary64 recheck",
        len(reader.studies),
        "series",
        len(reader.misses),
        "misses",
        flush=True,
    )
    with gzip.open(root / "double-outside.csv.gz", "wt", newline="") as out:
        reader.double_comparisons(root, out)
    print(
        reader.flags,
        "individual rounded full-solve discrepancies",
        len(reader.failures),
        "failed witness or nesting checks",
    )
    result = dict(
        outputs=OUTPUTS,
        summaries=["median", "p95", "max"],
        reference="Exact rational values for first three columns and for the fourth power of stress. Relative widths use absolute nonzero exact outputs.",
        exact_series=reader.studies,
        exact_misses=reader.misses,
        display_comparisons=reader.comparisons,
        recorded_discrepancies=reader.flags,
        witness_or_nesting_failures=reader.failures,
    )
    (root / "diagnostics.json").write_text(
        json.dumps(result, indent=2, allow_nan=False) + "\n"
    )
    if reader.misses or reader.failures:
        raise SystemExit("See diagnostics.json")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--folder", type=Path, default=Path("results"))
    main(parser.parse_args().folder)
