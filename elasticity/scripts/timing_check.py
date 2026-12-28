"""Regenerate the timing report with the Python standard library alone.

Use exact archived rationals to reconstruct all binary64 endpoints and
compare them with the full-solve results. Check raw interleaved samples,
quartiles and ratios independently of scripts.bench_cpu and NumPy.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import math
from pathlib import Path
from statistics import median

from .diagnostics import binary, interval

LABELS = {
    "full": "Full DPBSV",
    "cap": "Trace, 160 bits",
    "quick": "Trace, fixed point",
    "dispersed": "Ledger, Arb setup",
    "ledger": "Ledger, residual setup",
}
UNITS = ("cpu", "wall")
SCALE = 10**9


def require(cond, error):
    if not cond:
        raise ValueError(error)


def rows(path, n, take=False):
    with gzip.open(path, "rt") as f:
        values = []
        for i, s in enumerate(f):
            if take and i >= n:
                break
            item = json.loads(s)
            require(item["i"] == i, "index mismatch " + str(path))
            values.append(item)
        require(len(values) == n, "unexpected count " + str(path))
        return values


def quantile(xs, p):
    v = sorted(xs)
    k = (len(v) - 1) * p
    i = math.floor(k)
    return v[i] + (v[math.ceil(k)] - v[i]) * (k - i)


def check(actual, expected):
    if isinstance(expected, dict):
        require(actual.keys() == expected.keys(), (actual.keys(), expected.keys()))
        for k, v in expected.items():
            check(actual[k], v)
    elif isinstance(expected, float):
        require(
            math.isclose(actual, expected, rel_tol=2e-14, abs_tol=1e-14),
            (actual, expected),
        )
    else:
        require(actual == expected, (actual, expected))


def calculated(log, run, methods, metric):
    t = {m: [r[m][metric] for r in log] for m in methods}
    n = len(log)
    require(
        all(type(x) is int and x > 0 for xs in t.values() for x in xs), "invalid time"
    )
    cost = {m: sum(t[m]) for m in methods}
    prep = {m: run["setup_ns"][m][metric] for m in methods}
    compile_time = run["compile_ns"][metric]
    require(
        all(x > 0 for x in prep.values())
        and (compile_time > 0) == ("quick" in methods),
        "setup",
    )
    result = {}
    for m in methods:
        one = compile_time if m == "quick" else 0
        total = cost["full"] + prep["full"]
        gap = cost["full"] - cost[m]

        def threshold(extra):
            if gap <= 0:
                return None
            return max(1, (n * (prep[m] - prep["full"] + extra) + gap - 1) // gap)

        ms = [x / 1000000 for x in t[m]]
        result[m] = dict(
            setup_s=prep[m] / SCALE,
            total_online_s=cost[m] / SCALE,
            mean_ms=cost[m] / n / 1000000,
            query_ms=dict(
                min=min(ms), median=median(ms), p95=quantile(ms, 0.95), max=max(ms)
            ),
            online_ratio=cost["full"] / cost[m],
            incl_setup_ratio=total / (cost[m] + prep[m]),
            incl_compile_ratio=total / (cost[m] + prep[m] + one),
            break_even=threshold(0),
            break_even_incl_compile=threshold(one),
        )
    return result


def verify(folder, source, study, partial):
    n = study["count"]
    repeats = study["repeats"]
    require(
        all(i["num_threads"] == 1 for i in study["hardware"]["threads"]), "thread count"
    )
    require(
        len(study["affinity"]) == 1 and study["metrics"] == list(UNITS),
        "timing conditions",
    )
    runs = study["results"]
    if not partial:
        require(n == 2048 and repeats == 3, "incomplete repeats")
        require(
            [(r["mesh"], r["mode"]) for r in runs]
            == [
                (mesh, mode)
                for mesh in (180, 1440, 6048)
                for mode in ("cap", "dispersed")
            ],
            "missing runs",
        )
    changes = []
    hashes = {}
    components = 0
    off = 0
    calls = 0
    for case in runs:
        mesh, mode = case["mesh"], case["mode"]
        methods = ("full", mode, "quick" if mode == "cap" else "ledger")
        saved = {m: rows(source / f"{m}-{mesh}.jsonl.gz", n, True) for m in methods[1:]}
        limits = []
        for i in range(n):
            a, b = [saved[m][i] for m in methods[1:]]
            require(
                (a["design"], a["holes"]) == (b["design"], b["holes"]),
                "different input streams",
            )
            bounds = [tuple(zip(*binary(interval(obj)), strict=True)) for obj in (a, b)]
            require(
                bounds[0] == (tuple(a["double_lo"]), tuple(a["double_hi"])),
                "binary64 export",
            )
            limits.append(bounds)
        require(len(case["runs"]) == repeats, "repetition count")
        for k, run in enumerate(case["runs"]):
            require(
                run["rep"] == k and run["path"] == f"timing-{mode}-{mesh}-{k}.jsonl.gz",
                "log",
            )
            path = folder / run["path"]
            log = rows(path, n)
            hashes[run["path"]] = hashlib.sha256(path.read_bytes()).hexdigest()
            calls += len(log)
            require(not run["certificate_changes"], "certificate change")
            seen = []
            tallies = {m: [0] * 4 for m in methods[1:]}
            for i, record in enumerate(log):
                require(record["rep"] == k, "repetition id")
                y = saved[mode][i]["dpbsv"]
                if "changed_dpbsv" in record:
                    require(record["changed_dpbsv"] != y, "spurious solver change")
                    y = record["changed_dpbsv"]
                    changes.append([mesh, mode, k, i])
                    seen.append(i)
                require(
                    len(y) == 4 and all(map(math.isfinite, y)), "invalid double solve"
                )
                for m, (lo, hi) in zip(methods[1:], limits[i], strict=True):
                    require(
                        set(record[m]) == {"cpu", "wall", "dpbsv_outside"},
                        "unexpected box change",
                    )
                    bad = [j for j in range(4) if not lo[j] <= y[j] <= hi[j]]
                    require(
                        bad == record[m]["dpbsv_outside"], "changed discrepancy flags"
                    )
                    if "changed_dpbsv" not in record:
                        require(
                            bad == saved[m][i]["outside"],
                            "different comparison with same solver",
                        )
                    components += 4
                    off += len(bad)
                    for j in bad:
                        tallies[m][j] += 1
            require(
                tallies == run["dpbsv_outside"] and seen == run["solver_changes"],
                "summary discrepancy",
            )
            for g in UNITS:
                check(run[g], calculated(log, run, methods, g))
        for g in UNITS:
            for m in methods:
                vals = [r[g][m] for r in case["runs"]]
                pooled = {
                    k: median(x[k] for x in vals)
                    for k in vals[0]
                    if k != "query_ms" and all(x[k] is not None for x in vals)
                }
                for q in ("median", "p95", "max"):
                    pooled["query_" + q + "_ms"] = median(
                        x["query_ms"][q] for x in vals
                    )
                check(case["medians"][g][m], pooled)
    return dict(
        timing_sha256=hashlib.sha256((folder / "timing.json").read_bytes()).hexdigest(),
        files=hashes,
        rows=calls,
        queries=3 * calls,
        comparisons=components,
        outside=off,
        changed_dpbsv=changes,
        certificate_changes=[],
    )


def render(study, result):
    n, reps = study["count"], study["repeats"]
    hw = study["hardware"]
    lines = [
        "# Single-thread timings against full reanalysis",
        "",
        f"Each comparison used {n:,} archived edits, repeated {reps} times. The methods took turns going first, with the order rotating every edit. All methods evaluated work, two signed displacements and a smooth stress measure over the whole active model. The local methods also produced outward binary64 intervals. The full method used an independent banded double-precision Cholesky factorization (LAPACK DPBSV) and a scan of all element stresses. Its output has no certified error bound.",
        "",
        f"The host was an {hw['cpu']}, with one CPU affinity and one BLAS thread on a shared Linux machine. CPython {hw['python']}, NumPy {hw['numpy']}, SciPy {hw['scipy']} and python-flint {hw['flint']} were used. The timings include setup of the fixed part for each method. Each size is the number of scalar free coordinates before attaching the cap. The cap adds 3 to 15. Remote deletions in the other walk leave the coordinate set unchanged.",
        "",
        "## Reading the tables",
        "",
        "Ratios are full divided by local. A ratio below one favors the full solve. Each entry is the median across repeats of the indicated quantity, including ratios formed **within each repeat**. Setup and mean are shown separately. Online covers queries alone. Prepared includes setup and all queries. Cold adds the measured compilation cost of the fixed-point trace. The ledger uses no such compilation. A dash in a break-even column means no measured saving per query. A finite count is the additional setup cost divided by mean saving, rounded up to at least one. It extrapolates the same workload.",
        "",
        "Generation of candidate designs, one warm-up per method, log I/O and comparisons outside the timed calls are excluded. The full fixed beam assembly is reused. No reuse of the edited factorization is assumed. A floating condensation baseline and a comparison with direct stress scans are [reported separately](trace-methods.md).",
        "",
    ]
    for metric, title in [("cpu", "Process CPU"), ("wall", "Elapsed time")]:
        lines.extend(
            [
                f"## {title}",
                "",
                "| DOFs | Walk | Method | Setup s | Mean ms | p95 ms | Online | Prepared | Cold | Break-even | Cold count |",
                "|---:|---|---|---:|---:|---:|---:|---:|---:|---:|---:|",
            ]
        )
        for case in study["results"]:
            for key, s in case["medians"][metric].items():
                prefix = f"| {case['mesh']:,} | {case['mode']} | {LABELS[key]} | {s['setup_s']:.4f} | {s['mean_ms']:.4f} | {s['query_p95_ms']:.4f} |"
                if key == "full":
                    lines.append(prefix + " 1 | 1 | 1 | — | — |")
                else:
                    lines.append(
                        prefix
                        + f" {s['online_ratio']:.3g}× | {s['incl_setup_ratio']:.3g}× | {s['incl_compile_ratio']:.3g}× | {s.get('break_even', '—')} | {s.get('break_even_incl_compile', '—')} |"
                    )
        lines.append("")
    lines.extend(
        [
            "## Variation between repeats",
            "",
            "| DOFs | Walk | Method | Prepared CPU ratios | Prepared elapsed ratios |",
            "|---:|---|---|---|---|",
        ]
    )
    for case in study["results"]:
        for m in case["medians"]["cpu"]:
            if m != "full":
                cells = [
                    ", ".join(
                        f"{r[g][m]['incl_setup_ratio']:.3g}×" for r in case["runs"]
                    )
                    for g in UNITS
                ]
                lines.append(
                    f"| {case['mesh']:,} | {case['mode']} | {LABELS[m]} | "
                    + " | ".join(cells)
                    + " |"
                )
    lines.extend(
        [
            "",
            "## Compilation and raw logs",
            "",
            "The benchmark compiles the fixed-point helper from source at the start of each cap repeat. The compiler's child CPU time is added for the CPU comparison. Cold time excludes Python startup and imports. All preparation and query totals, compiler charges and timing flags are in [the main data file](timing.json).",
            "",
            "| DOFs | Walk | Median compile CPU s | Median compile wall s | Raw runs |",
            "|---:|---|---:|---:|---|",
        ]
    )
    for case in study["results"]:
        reps = case["runs"]
        cells = (
            [f"{median(r['compile_ns'][g] for r in reps) / SCALE:.3f}" for g in UNITS]
            if case["mode"] == "cap"
            else ["—", "—"]
        )
        refs = " · ".join(f"[{r['rep'] + 1}]({r['path']})" for r in reps)
        lines.append(
            f"| {case['mesh']:,} | {case['mode']} | {cells[0]} | {cells[1]} | {refs} |"
        )
    lines.extend(
        [
            "",
            f"The [standard-library check](timing-check.json) covered {result['rows']:,} interleaved rows and {result['queries']:,} timed calls. There were no recorded changes in certified boxes and {len(result['changed_dpbsv']):,} changes in full-solve values compared with the original run. We independently recomputed {result['comparisons']:,} comparisons to ordinary floats from the archived rationals, including {result['outside']:,} outside flags across repeats. The [original difference log](double-outside.csv.gz) includes a further fast variant. A flag is a disagreement with a rounded numerical solve. True containment is checked separately in the [study](README.md#ordinary-floating-point-differences).",
            "",
        ]
    )
    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--folder", type=Path, default=Path("results"))
    parser.add_argument("--source", type=Path, default=Path("results"))
    parser.add_argument("--partial", action="store_true")
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    study = json.loads((args.folder / "timing.json").read_text())
    result = verify(args.folder, args.source, study, args.partial)
    md = render(study, result)
    for name, text in [
        ("timing.md", md),
        ("timing-check.json", json.dumps(result, indent=2) + "\n"),
    ]:
        if args.write:
            (args.folder / name).write_text(text)
        else:
            require((args.folder / name).read_text() == text, "different " + name)
    print({k: v for k, v in result.items() if k not in ("files", "timing_sha256")})


if __name__ == "__main__":
    main()
