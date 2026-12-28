"""Matched dispersed Taylor, original residual ledger and full banded solves.

The three positions rotate on every edit and repetition. Every setup is
fresh. Checks, recording, construction of the input stream and warm-ups are
outside the timed queries. Input identities are pinned to reference-check.
Run with --check to rescore the raw archives without running a solver.
"""

from __future__ import annotations

import argparse
import gc
import gzip
import json
import os
from collections import Counter
from fractions import Fraction as F
from hashlib import sha256
from pathlib import Path
from resource import RUSAGE_SELF, getrusage
from statistics import median
from time import perf_counter_ns, process_time_ns

from flint import ctx
from threadpoolctl import threadpool_limits

from editbounds.experiments import BITS, COUNT, SEED, SIZES, hardware
from editbounds.gradient import _templates
from editbounds.patch import Ledger, template
from editbounds.quick import quick_anchor
from editbounds.reference import BandedFull
from editbounds.taylor import TaylorLedger

from .diagnostics import OUTPUTS, binary, directed, failures, interval
from .fast_audit import query_stream
from .reference_check import reference

METHODS = ("full", "ledger", "taylor")
UNITS = ("cpu", "wall")
REPEATS = 3
LABELS = ("min", "median", "p95", "max")


def require(test, why):
    if not test:
        raise ValueError(why)


def source(root, mesh, count):
    """Authenticate original compressed contents before selecting any subset."""
    tag = f"dispersed-{mesh.n}"
    manifest = json.loads((root / "reference-check.json").read_text())[tag]
    hashes = manifest["uncompressed_sha256"]
    require(not manifest["methods"]["ledger"]["failures"], "unvalidated baseline")

    def load(key):
        h = sha256()
        rows = []
        with gzip.open(root / (key + ".jsonl.gz")) as f:
            for i, line in enumerate(f):
                h.update(line)
                if i < count:
                    row = json.loads(line)
                    require(row["i"] == i, (key, "row order", i))
                    rows.append(row)
        require(
            h.hexdigest() == hashes[key] and len(rows) == count, (key, "source digest")
        )
        return rows

    originals = load(tag)
    old = load(f"ledger-{mesh.n}")
    if mesh.n == 180:
        truths = load("dispersed")
        logs = [None] * count
    else:
        truths = load("reference-" + tag)
        logs = load("audit-" + tag)
    stream = list(query_stream("ledger", mesh, count))
    targets = []
    for i, ((j, k), (_, holes)) in enumerate(stream):
        row, saved = originals[i], old[i]
        require(
            all(
                x["design"] is None and x["holes"] == list(holes) for x in (row, saved)
            ),
            (i, "different edit"),
        )
        if mesh.n == 180:
            require(
                (truths[i]["cell"], truths[i]["missing"]) == (j, k), "wrong edit path"
            )
        else:
            require(
                all(saved[key] == truths[i][key] for key in ("residual", "steps")),
                (i, "reference mismatch"),
            )
        targets.append(reference(mesh.n, row, truths[i], logs[i]))
    return stream, old, originals, truths, targets, hashes


def measure(fn, *args):
    wall = perf_counter_ns()
    cpu = process_time_ns()
    result = fn(*args)
    return result, [process_time_ns() - cpu, perf_counter_ns() - wall]


def original(mesh):
    return Ledger(quick_anchor(mesh, BITS))


def order(j):
    i = j % len(METHODS)
    return METHODS[i:] + METHODS[:i]


def evaluate(ledger, j, k):
    out = ledger.set_cell(j, k)
    return out, out.binary64()


def record(box, display):
    return {
        "lo": list(map(str, box.lo)),
        "hi": list(map(str, box.hi)),
        "double_lo": list(display[0]),
        "double_hi": list(display[1]),
    }


def pack(values):
    return {
        **record(*values["taylor"]),
        "ledger": record(*values["ledger"]),
        "dpbsv": list(values["full"]),
    }


def output_key(item):
    return tuple(
        json.dumps(item[k], sort_keys=True, separators=(",", ":"), allow_nan=False)
        for k in ("lo", "hi", "double_lo", "double_hi", "ledger", "dpbsv")
    )


def fingerprint(h, item):
    for part in output_key(item):
        h.update(part.encode())
        h.update(b"\n")


def run_one(mesh, stream, rows, rep):
    methods = {"full": BandedFull, "ledger": original, "taylor": TaylorLedger.prepare}
    live = {}
    setup = {}
    for key in order(rep):
        gc.collect()
        if key != "full":
            template.cache_clear()
        if key == "taylor":
            _templates.cache_clear()
        live[key], setup[key] = measure(methods[key], mesh)

    # Warm one removal and one return to the old field on every method.
    (j, k), ref = stream[0]
    require(k is not None, "first edit must be a removal")
    initial = {}
    invalid = []
    for key in order(rep):
        solver = live[key]
        if key == "full":
            solver.solve(*ref)
            solver.solve(None, ())
        else:
            initial[key] = solver.bounds()
            evaluate(solver, j, k)
            box, _ = evaluate(solver, j, None)
            if box != initial[key] or solver.holes() or solver.bounds() != box:
                invalid.append([-1, key, "warm reversal"])
    meta = json.loads(
        json.dumps(getattr(live["taylor"], "diagnostics", {}), default=str)
    )
    fingerprint_all = sha256()
    for i, (query, ref) in enumerate(stream):
        ns = {}
        values = {}
        for key in order(i + rep):
            solver = live[key]
            if key == "full":
                values[key], ns[key] = measure(solver.solve, *ref)
            else:
                values[key], ns[key] = measure(evaluate, solver, *query)
        # Compare active sets and test exact restoration outside the timers.
        for key in METHODS[1:]:
            solver = live[key]
            if solver.holes() != ref[1]:
                invalid.append([i, key, "active holes"])
            if not ref[1] and (
                values[key][0] != initial[key] or solver.bounds() != initial[key]
            ):
                invalid.append([i, key, "restore"])
        output = pack(values)
        fingerprint(fingerprint_all, output)
        if rep == 0:
            rows.append(
                {
                    "i": i,
                    "cell": query[0],
                    "missing": query[1],
                    "holes": list(ref[1]),
                    **output,
                    "ns": [ns],
                    "changed": [],
                }
            )
        else:
            row = rows[i]
            row["ns"].append(ns)
            if output_key(output) != output_key(row):
                row["changed"].append({"rep": rep, **output})
    return {
        "rep": rep,
        "setup_ns": setup,
        "taylor_diagnostics": meta,
        "state_failures": invalid,
        "outputs_sha256": fingerprint_all.hexdigest(),
    }


def four(xs):
    """Exact linear quantiles with index (n-1)*p."""
    v = sorted(xs)
    n = len(v) - 1
    out = {}
    for name, p in zip(LABELS, (0, 10, 19, 20), strict=True):
        i, r = divmod(n * p, 20)
        out[name] = v[i] if not r else (v[i] * (20 - r) + v[i + 1] * r) / 20
    return out


def times(rows, runs):
    stats = {}
    for j, unit in enumerate(UNITS):
        entries = []
        for rep, run in enumerate(runs):
            require(run["rep"] == rep, "wrong setup order")
            setup = {key: run["setup_ns"][key][j] for key in METHODS}
            calls = {key: [r["ns"][rep][key][j] for r in rows] for key in METHODS}
            sums = {key: sum(v) for key, v in calls.items()}
            total = {key: setup[key] + sums[key] for key in METHODS}
            part = {}
            for key, v in calls.items():
                require(min(v) > 0 and setup[key] > 0, "bad duration")
                part[key] = {
                    "setup_s": setup[key] / 1e9,
                    "query_s": sums[key] / 1e9,
                    "total_s": total[key] / 1e9,
                    "mean_ms": sums[key] / (1e6 * len(rows)),
                    **{label + "_ms": x / 1e6 for label, x in four(v).items()},
                    "full_over_online": sums["full"] / sums[key],
                    "full_over_total": total["full"] / total[key],
                    "ledger_over_online": sums["ledger"] / sums[key],
                    "ledger_over_total": total["ledger"] / total[key],
                }
            entries.append(part)
        pooled = {
            k: {name: median(r[k][name] for r in entries) for name in entries[0][k]}
            for k in METHODS
        }
        stats[unit] = {"runs": entries, "medians": pooled}
    return stats


def brackets(low, high=None):
    """Outward binary64 bounds for min, median, p95 and max."""
    if not low:
        return {}
    lower = four(low)
    upper = four(high) if high is not None else lower
    return {key: [directed(lower[key], -1), directed(upper[key], 1)] for key in LABELS}


def widths(data):
    """Rows have old and new root widths and the verified root enclosure."""
    before, after, lo, hi = zip(*data, strict=True)

    def stats(w):
        return {
            "absolute": brackets(w),
            "relative": brackets(
                [x / b for x, b in zip(w, hi, strict=True)],
                [x / a for x, a in zip(w, lo, strict=True)],
            ),
            "zero": sum(x == 0 for x in w),
        }

    pairs = list(zip(before, after, strict=True))
    return {
        "count": len(data),
        "ledger": stats(before),
        "taylor": stats(after),
        "strictly_narrower": sum(y < x for x, y in pairs),
        "unchanged": sum(y == x for x, y in pairs),
        "wider": sum(y > x for x, y in pairs),
        "width_factor": brackets([x / y for x, y in pairs if y]),
        "positive_to_zero": sum(x > 0 and not y for x, y in pairs),
        "fraction_removed": brackets([(x - y) / x for x, y in pairs if x]),
    }


def group_widths(items):
    groups = {
        "all": items,
        "active": [d for d in items if d[0]],
        "restored": [d for d in items if not d[0]],
    }
    return {
        key: {
            mode: widths([r[j] for r in group])
            for j, mode in ((1, "raw"), (2, "binary64"))
        }
        for key, group in groups.items()
        if group
    }


def bits(values):
    return tuple(x.hex() for x in values)


def check_one(record, rep, i, row, truth, target, full, issues, diag):
    actual = tuple(record["dpbsv"])
    if bits(actual) != bits(full["dpbsv"]):
        diag["dpbsv_changes"].append([rep, i])
    views = {}
    for key, method in (("ledger", record["ledger"]), ("taylor", record)):
        raw = interval(method)
        displayed = tuple(zip(method["double_lo"], method["double_hi"], strict=True))
        if len(raw) != 4 or len(displayed) != 4:
            raise ValueError("missing outputs")
        if any(bits(a) != bits(b) for a, b in zip(binary(raw), displayed, strict=True)):
            issues.append([rep, i, key, "wrong directed rounding"])
        rounded = tuple((F(a), F(b)) for a, b in displayed)
        for j, ((l, h), (a, b)) in enumerate(zip(raw, rounded, strict=True)):
            if not a <= l <= h <= b or (j == 3 and a < 0):
                issues.append([rep, i, key, "inward export", j])
            if not a <= actual[j] <= b:
                diag["outside_" + key].append([rep, i, j])
        for label, box in (("raw", raw), ("binary64", rounded)):
            if "truth" in truth:
                bad = list(failures(box, tuple(map(F, truth["truth"]))))
            else:
                bad = [
                    j
                    for j, ((l, h), (a, b)) in enumerate(zip(box, target, strict=True))
                    if not l <= a <= b <= h
                ]
            for j in bad:
                issues.append([rep, i, key, label, "reference", j])
        views[key] = (raw, rounded)
    if views["ledger"][0] != interval(row):
        issues.append([rep, i, "baseline changed"])
    width = []
    a, b = target[-1]
    require(0 < a <= b, (i, "uncertain stress reference sign"))
    for j, label in enumerate(("raw", "binary64")):
        base, new = views["ledger"][j], views["taylor"][j]
        if base[:3] != new[:3]:
            issues.append([rep, i, label, "changed linear endpoints"])
        (l, h), (x, y) = base[3], new[3]
        if not l <= x <= y <= h:
            issues.append([rep, i, label, "stress escaped baseline"])
        width.append((h - l, y - x, a, b))
    return width


def score(inputs, rows, runs):
    stream, old, full, truths, targets, hashes = inputs
    issues = []
    diag = {"dpbsv_changes": [], "outside_ledger": [], "outside_taylor": []}
    repeats = [sha256() for run in runs]
    samples = []
    hole_counts = Counter()
    for i, ((edit, (_, holes)), r) in enumerate(zip(stream, rows, strict=True)):
        require(
            r["i"] == i
            and (r["cell"], r["missing"]) == edit
            and tuple(r["holes"]) == holes
            and len(r["ns"]) == len(runs),
            (i, "wrong case"),
        )
        changed = {a["rep"]: a for a in r["changed"]}
        require(
            len(changed) == len(r["changed"])
            and all(0 < j < len(runs) for j in changed),
            "bad repetition keys",
        )
        for j, h in enumerate(repeats):
            fingerprint(h, changed.get(j, r))
        # Identical calls share an exact check. Keep and verify all outliers.
        for rep, record in ((0, r), *changed.items()):
            if rep:
                issues.append([rep, i, "different repeated outputs"])
            widths2 = check_one(
                record, rep, i, old[i], truths[i], targets[i], full[i], issues, diag
            )
            if rep == 0:
                samples.append((len(holes), *widths2))
                hole_counts[len(holes)] += 1
    for run, h in zip(runs, repeats, strict=True):
        require(h.hexdigest() == run["outputs_sha256"], "output stream mismatch")
        issues.extend([run["rep"], *v] for v in run["state_failures"])
    by_depth = {}
    for depth in sorted(hole_counts):
        selected = [raw for n, raw, _ in samples if n == depth]
        by_depth[str(depth)] = {
            "count": len(selected),
            "narrower": sum(y < x for x, y, *_ in selected),
            "width_factor": brackets([x / y for x, y, *_ in selected if y]),
        }
    return {
        "source_sha256": hashes,
        "issues": issues,
        "diagnostics": diag,
        "widths": group_widths(samples),
        "raw_by_holes": by_depth,
        "timing": times(rows, runs),
    }


def archive(path, rows):
    with (
        path.open("xb") as f,
        gzip.GzipFile(
            filename="", fileobj=f, mode="wb", compresslevel=6, mtime=0
        ) as out,
    ):
        for row in rows:
            out.write(
                (
                    json.dumps(row, allow_nan=False, separators=(",", ":")) + "\n"
                ).encode()
            )


def digest(path):
    with path.open("rb") as f:
        h = sha256()
        for block in iter(lambda: f.read(131072), b""):
            h.update(block)
    return h.hexdigest()


def code(root):
    files = [
        Path(__file__).resolve(),
        *(
            root / "editbounds" / (p + ".py")
            for p in (
                "patch",
                "quick",
                "gradient",
                "taylor",
                "reference",
                "verified",
                "binary",
                "model",
                "precision",
                "experiments",
            )
        ),
        *(
            root / "scripts" / (p + ".py")
            for p in ("reference_check", "diagnostics", "fast_audit")
        ),
    ]
    return {str(path.relative_to(root)): digest(path) for path in files}


def audit_mesh(folder, mesh, count, saved=None, pilot=False):
    inputs = source(folder, mesh, count)
    path = folder / f"taylor-{mesh.n}.jsonl.gz"
    if saved:
        require(
            saved["file"] == path.name and saved["sha256"] == digest(path),
            "changed archive",
        )
        runs = saved["runs"]
        require(
            len(runs) == REPEATS and saved["size"] == mesh.n,
            "wrong size or repetitions",
        )
        with gzip.open(path, "rt") as f:
            rows = [json.loads(line) for line in f]
    else:
        rows, runs = [], []
        for rep in range(REPEATS):
            runs.append(run_one(mesh, inputs[0], rows, rep))
            print(mesh.n, "repetition", rep + 1, "of", REPEATS, flush=True)
        if not pilot:
            archive(path, rows)
    data = score(inputs, rows, runs)
    if saved:
        require(data == saved["checks"], "different reference, timing or output checks")
    stats = data["widths"]["all"]["raw"]
    timing = data["timing"]["cpu"]["medians"]["taylor"]
    print(
        mesh.n,
        "issues",
        len(data["issues"]),
        "narrower",
        stats["strictly_narrower"],
        "median factor",
        stats["width_factor"].get("median"),
        "Taylor mean ms",
        round(timing["mean_ms"], 4),
        "full/Taylor incl setup",
        round(timing["full_over_total"], 3),
        flush=True,
    )
    return {
        "size": mesh.n,
        "file": path.name,
        "sha256": None if pilot else digest(path),
        "runs": runs,
        "checks": data,
    }


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--folder", type=Path, default=Path("results"))
    group = cli.add_mutually_exclusive_group()
    group.add_argument("--check", action="store_true")
    group.add_argument("--pilot", type=int, help="run a prefix without saving files")
    args = cli.parse_args()
    count = args.pilot if args.pilot is not None else COUNT
    require(1 <= count <= COUNT, "invalid count")
    dest = args.folder / "taylor.json"
    pilot = args.pilot is not None
    if not pilot and not args.check:
        require(
            not dest.exists()
            and not any(
                (args.folder / f"taylor-{m.n}.jsonl.gz").exists() for m in SIZES
            ),
            "existing output, use --check",
        )
    ctx.threads = 1
    root = Path(__file__).resolve().parents[1]
    with threadpool_limits(limits=1):
        metadata = {
            "count_per_mesh": COUNT,
            "seed": SEED + 1,
            "repetitions": REPEATS,
            "methods": list(METHODS),
            "time_order": list(UNITS),
            "outputs": list(OUTPUTS),
            "code_sha256": code(root),
        }
        report = json.loads(dest.read_text()) if args.check else {}
        if args.check:
            require(
                metadata == report["protocol"] and len(report["results"]) == len(SIZES),
                "changed protocol or code",
            )
        results = []
        cpu, wall = process_time_ns(), perf_counter_ns()
        for j, mesh in enumerate(SIZES):
            saved = report["results"][j] if args.check else None
            results.append(audit_mesh(args.folder, mesh, count, saved, pilot))
        if not pilot and not args.check:
            require(metadata["code_sha256"] == code(root), "code changed during run")
            report = {
                "protocol": metadata,
                "results": results,
                "hardware": hardware(),
                "affinity": sorted(os.sched_getaffinity(0)),
                "nice": os.nice(0),
                "rss_kib": getrusage(RUSAGE_SELF).ru_maxrss,
                "whole_cpu_ns": process_time_ns() - cpu,
                "whole_wall_ns": perf_counter_ns() - wall,
            }
            with dest.open("x") as f:
                json.dump(report, f, allow_nan=False, indent=2)
                f.write("\n")
        if any(r["checks"]["issues"] for r in results):
            raise ArithmeticError("failed Taylor benchmark checks")


if __name__ == "__main__":
    main()
