"""Check the raw rational and displayed binary64 comparisons for the P1 streams.

Run `python -B audit/raw_vs_display.py [--check]` from the project root.
Only `--record` writes the two companion files. Uses the standard library.

The [original log](../results/double-outside.csv.gz) records DPBSV outputs
outside the displayed intervals. Each of those also misses the raw interval
on the same side. [Additional cases](raw_vs_display.csv) miss the raw
interval but equal an outward endpoint. The two logs form a disjoint list
of all raw misses, keyed by (method, base_free, row, output), row zero-based.

Each comparison uses the saved binary64 approximation from the base series,
reused for the same edit across methods. Edits may recur in a stream.
The CSV direction refers to the raw interval. A miss compares an unverified
floating solve to an enclosure. This audit does not recompute physical truth.
"""

import argparse
import csv
import gzip
import hashlib
import io
import json
import math
from collections import Counter
from fractions import Fraction
from pathlib import Path

SOURCE = Path(__file__).resolve()
RESULTS = SOURCE.parents[1] / "results"
ORIGINAL = RESULTS / "double-outside.csv.gz"
CSV = SOURCE.with_suffix(".csv")
REPORT = SOURCE.with_suffix(".json")
OUTPUTS = ("compliance", "tip_z", "mid_y", "stress4")
GROUPS = (("cap", "quick", "fast"), ("dispersed", "ledger"))
SIZES = (180, 1440, 6048)
ROWS = 2048


def require(condition, detail):
    if not condition:
        raise ValueError(detail)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def ratio(text):
    a, sep, b = text.partition("/")
    p, q = int(a), int(b) if sep else 1
    require(q > 0, text)
    return p, q


def gap(value, rational):
    """Sign of binary64 minus rational, via exact integer cross products."""
    u, v = value.as_integer_ratio()
    p, q = rational
    return u * q - p * v


def outward(rational, sign):
    """Prove both outwardness and minimality using adjacent floats."""
    x = rational[0] / rational[1]
    if sign * gap(x, rational) < 0:
        x = math.nextafter(x, sign * math.inf)
    neighbor = math.nextafter(x, -sign * math.inf)
    require(sign * gap(x, rational) >= 0 > sign * gap(neighbor, rational), rational)
    return x


def rows(path):
    with gzip.open(path, "rt", encoding="utf8") as stream:
        for i, line in zip(range(ROWS), stream, strict=True):
            row = json.loads(line)
            require(row["i"] == i, (path, i))
            yield row


def check_series(method, n, data, base, original, extra, per_output):
    counts = Counter(
        boxes=0,
        comparisons=0,
        raw_outside=0,
        display_outside=0,
        raw_only=0,
        raw_outside_boxes=0,
        display_outside_boxes=0,
        boxes_with_raw_only=0,
    )
    reference = (
        "exact" if n == 180 else ("nested residual" if method == "fast" else "residual")
    )
    for row, ref in zip(data, base, strict=True):
        prefix = method, n, row["i"]
        require(all(row[k] == ref[k] for k in ("i", "design", "holes")), prefix)
        raw, shown = [], []
        for j, (label, lower, upper, x) in enumerate(
            zip(OUTPUTS, row["lo"], row["hi"], ref["dpbsv"], strict=True)
        ):
            key = (*prefix, label)
            require(isinstance(x, float) and math.isfinite(x), key)
            a, b = ratio(lower), ratio(upper)
            require(a[0] * b[1] <= b[0] * a[1], key)
            lo, hi = outward(a, -1), outward(b, 1)
            if data is base:
                require((lo, hi) == (row["double_lo"][j], row["double_hi"][j]), key)
            side = "below" if gap(x, a) < 0 else "above" if gap(x, b) > 0 else ""
            display = "below" if x < lo else "above" if x > hi else ""
            require(not display or display == side, key)
            counts["comparisons"] += 1
            per_output[label]["comparisons"] += 1
            if not side:
                continue
            raw.append(j)
            per_output[label]["raw_outside"] += 1
            endpoint = lo if side == "below" else hi
            if display:
                shown.append(j)
                per_output[label]["display_outside"] += 1
                expected = [
                    *map(str, key),
                    side,
                    repr(x),
                    repr(endpoint),
                    repr(abs(x - endpoint)),
                    reference,
                ]
                require(next(original, None) == expected, ("original CSV", key))
            else:
                require(x == endpoint, key)
                per_output[label]["raw_only"] += 1
                exact = Fraction(lower if side == "below" else upper)
                extra.writerow(
                    [
                        *key,
                        side,
                        repr(x),
                        x.hex(),
                        lower,
                        upper,
                        repr(lo),
                        repr(hi),
                        str(abs(Fraction(x) - exact)),
                        1,
                        0,
                        reference,
                    ]
                )
        require(row["outside"] == shown, ("displayed flags", prefix))
        counts["boxes"] += 1
        counts["raw_outside"] += len(raw)
        counts["display_outside"] += len(shown)
        counts["raw_only"] += len(raw) - len(shown)
        counts["raw_outside_boxes"] += bool(raw)
        counts["display_outside_boxes"] += bool(shown)
        counts["boxes_with_raw_only"] += raw != shown
    return counts


def replay():
    buf = io.StringIO(newline="")
    extra = csv.writer(buf, lineterminator="\n")
    fields = ["method", "base_free", "row", "output", "direction", "dpbsv"]
    extra.writerow(
        [
            *fields,
            "dpbsv_hex",
            "raw_lower",
            "raw_upper",
            "display_lower",
            "display_upper",
            "raw_excess_exact",
            "raw_outside",
            "display_outside",
            "reference",
        ]
    )
    total, series = Counter(), {}
    outputs = {
        label: Counter(comparisons=0, raw_outside=0, display_outside=0, raw_only=0)
        for label in OUTPUTS
    }
    hashes = {ORIGINAL.name: digest(ORIGINAL)}
    with gzip.open(ORIGINAL, "rt", encoding="utf8", newline="") as stream:
        original = csv.reader(stream)
        require(
            next(original) == [*fields, "outward_endpoint", "excess", "reference"],
            "unexpected original log header",
        )
        for n in SIZES:
            for group in GROUPS:
                base = list(rows(RESULTS / f"{group[0]}-{n}.jsonl.gz"))
                for method in group:
                    tag = f"{method}-{n}"
                    path = RESULTS / f"{tag}.jsonl.gz"
                    hashes[path.name] = digest(path)
                    data = base if method == group[0] else rows(path)
                    counts = check_series(
                        method, n, data, base, original, extra, outputs
                    )
                    series[tag] = counts
                    total.update(counts)
        require(next(original, None) is None, "unmatched original CSV entry")
    require(
        (
            total["comparisons"],
            total["raw_outside"],
            total["display_outside"],
            total["raw_only"],
            series["cap-180"]["raw_only"],
        )
        == (122880, 27730, 27643, 87, 87),
        total,
    )
    payload = buf.getvalue().encode("utf8")
    report = {
        "scope": "One comparison per method, base_free, row and output. Methods reuse each base DPBSV solve. stress4 is the regularized fourth root.",
        "metric": "Outside means strictly below or above a closed interval. Raw uses rational endpoints. Display uses the nearest outward binary64 endpoints.",
        "interpretation": "These are differences from an unverified floating solve. The audit checks the recorded values and flags, without a new truth solve.",
        "union": f"All raw misses are disjointly listed in results/{ORIGINAL.name} (also displayed misses) and audit/{CSV.name} (raw only).",
        "boxes": "Each box contains four comparisons. Boxes with a raw-only case can also have a displayed miss on another output.",
        "base_solve_rows": len(GROUPS) * len(SIZES) * ROWS,
        "display_only": 0,
        "total": total,
        "by_series": series,
        "by_output": outputs,
        "inputs_in_results_sha256": hashes,
        "script_sha256": digest(SOURCE),
        "additional_csv_sha256": hashlib.sha256(payload).hexdigest(),
    }
    return report, payload


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument(
        "--check", action="store_true", help="verify saved records (default)"
    )
    mode.add_argument(
        "--record", action="store_true", help="write both companion files"
    )
    args = parser.parse_args()
    report, payload = replay()
    encoded = (json.dumps(report, sort_keys=True, indent=2) + "\n").encode("utf8")
    if args.record:
        CSV.write_bytes(payload)
        REPORT.write_bytes(encoded)
    else:
        require(CSV.read_bytes() == payload, f"{CSV.name} differs from replay")
        require(REPORT.read_bytes() == encoded, f"{REPORT.name} differs from replay")
    print(
        "Recorded" if args.record else "Verified",
        json.dumps(report["total"], sort_keys=True),
    )


if __name__ == "__main__":
    main()
