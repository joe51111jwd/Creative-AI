"""Geometry and solver statistics. Times are in milliseconds per child."""

from collections import defaultdict
from statistics import mean, median

import numpy as np

from .baseline import full_answer
from .io import DATA, GROUPS, truth


def stream_stats(root=DATA):
    references = truth(root)
    rows = []
    for group in GROUPS:
        calls = [r for (s, i), r in references.items() if s.startswith(group + "-")]
        kids = [r for r in calls if r["index"]]
        if not kids:
            continue
        margin = [abs(r["C"] / r["limit"] - 1) for r in kids]
        changes = [r["added"] + r["removed"] for r in kids]
        rows.append(
            {
                "group": group,
                "parents": len(calls) - len(kids),
                "children": len(kids),
                "wins": sum(r["wins"] for r in kids),
                "within_2pct": sum(d < 0.02 for d in margin),
                "min_margin": min(margin),
                "mean_ndof": mean(r["ndof"] for r in kids),
                "min_ndof": min(r["ndof"] for r in kids),
                "max_ndof": max(r["ndof"] for r in kids),
                "mean_volume": mean(r["volume"] for r in kids),
                "median_changed": median(changes),
                "min_changed": min(changes),
                "max_changed": max(changes),
                "single_change": sum(x == 1 for x in changes),
                "add_only": sum(r["removed"] == 0 for r in kids),
                "remove_only": sum(r["added"] == 0 for r in kids),
                "mixed": sum(bool(r["added"] and r["removed"]) for r in kids),
                "proposals": sum(r["proposals"] for r in kids),
                "ties": sum(r["ties"] for r in kids),
                "max_relres": max(r["relres"] for r in calls),
                "max_relres_pcg": max(r["relres_pcg"] for r in calls),
                "max_disagreement": max(abs(r["C_pcg"] / r["C"] - 1) for r in calls),
            }
        )
    return rows


def score_rows(results, refs):
    """Score only after collecting all predictions. Keep raw error magnitudes."""
    for row in results:
        ref = refs[row["series"], row["index"]]
        lo, hi, C = row["lo"], row["hi"], ref["C"]
        verdict = row["verdict"]
        valid = 0 <= lo < np.inf and lo <= hi
        err = max(0, lo / C - 1, 1 - hi / C) if valid else np.inf
        decisive = (verdict == "wins" and hi < ref["limit"]) or (
            verdict == "loses" and lo >= ref["limit"]
        )
        correct = verdict == ("wins" if ref["wins"] else "loses")
        width = hi / lo if valid and lo > 0 else np.inf
        passed = (
            valid
            and err <= 1e-7
            and decisive
            and correct
            and (row["index"] > 0 or full_answer(lo, hi))
        )
        row.update(
            C=C,
            wins=ref["wins"],
            ndof=ref["ndof"],
            volume=ref["volume"],
            added=ref["added"],
            removed=ref["removed"],
            parent=ref["parent"],
            mutation=ref["mutation"],
            ratio=width,
            violation=err,
            correct=correct,
            decisive=decisive,
            passed=passed,
        )
    return results


def timing_stats(results):
    """Compute the median of per-repeat means, charging all seed solves."""
    out = []
    buckets = defaultdict(list)
    for row in results:
        buckets[row["method"], row["series"].split("-")[0]].append(row)
    for (method, group), calls in buckets.items():
        reps = sorted({r["repeat"] for r in calls})
        kids = [r for r in calls if r["index"]]
        seeds = [r for r in calls if not r["index"]]
        n = len(kids) // len(reps)
        m = len(seeds) // len(reps)
        if not m or not n:
            raise ValueError("benchmark requires initial and child calls")

        def costs(rows, denominator, key="cpu_ns", reps=reps):
            return [
                sum(r.get(key) or 0 for r in rows if r["repeat"] == rep) / (1e6 * denominator)
                for rep in reps
            ]

        charged = costs(calls, n)
        latencies = defaultdict(list)
        for r in kids:
            latencies[r["series"], r["index"]].append(r["cpu_ns"] / 1e6)
        sample = [median(xs) for xs in latencies.values()]
        if len(sample) != n or any(len(xs) != len(reps) for xs in latencies.values()):
            raise ValueError("incomplete repetitions")
        data = {
            "method": method,
            "group": group,
            "children": n,
            "parents": m,
            "repeats": len(reps),
            "calls": len(calls),
            "failures": sum(not r["passed"] for r in calls),
            "wrong_verdicts": sum(not r["correct"] for r in calls),
            "outside_without_tolerance": sum(r["violation"] > 0 for r in calls),
            "max_violation": max(r["violation"] for r in calls),
            "median_seed_ratio": median(r["ratio"] for r in seeds),
            "max_seed_ratio": max(r["ratio"] for r in seeds),
            "charged_ms": median(charged),
            "child_ms": median(costs(kids, n)),
            "seed_ms": median(costs(seeds, m)),
            "all_per_call_ms": median(costs(calls, m + n)),
            "child_latency_median_ms": median(sample),
            "child_latency_p95_ms": float(np.quantile(sample, 0.95)),
        }
        for key in (
            "assembly_ns",
            "certificate_setup_ns",
            "amg_setup_ns",
            "setup_ns",
            "proof_ns",
            "cg_ns",
        ):
            if any(r.get(key) is not None for r in calls):
                data[key.replace("_ns", "_ms")] = median(costs(calls, n, key))
            else:
                data[key.replace("_ns", "_ms")] = None
        steps = [r["steps"] for r in kids if r.get("steps") is not None]
        data["mean_child_steps"] = mean(steps) if steps else None
        for rep, time in zip(reps, charged):
            data[f"charged_repeat_{rep}_ms"] = time
        out.append(data)
    by_group = {r["group"]: r for r in out if r["method"] == "baseline"}
    for r in out:
        baseline = by_group.get(r["group"])
        r["speedup"] = (
            baseline["charged_ms"] / r["charged_ms"]
            if baseline and not baseline["failures"] and not r["failures"]
            else None
        )
    return out


def timing_table(stats):
    header = [
        (
            "| Method | Set | Children | ms/child incl. seeds | ms/child alone | ms/seed | "
            "Speedup | Failed / calls |"
        ),
        "|---|---|---:|---:|---:|---:|---:|---:|",
    ]
    for r in stats:
        gain = f"{r['speedup']:.2f}×" if r["speedup"] is not None else "—"
        header.append(
            f"| {r['method']} | {r['group']} | {r['children']} | {r['charged_ms']:.3f} | "
            f"{r['child_ms']:.3f} | {r['seed_ms']:.3f} | {gain} | "
            f"{r['failures']} / {r['calls']} |"
        )
    return "\n".join(header)
