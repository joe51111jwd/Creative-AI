"""Paired solver variants and no-limit intervals on a frozen stream."""

import argparse
import csv
import gzip
import json
import math
import time
from dataclasses import asdict, replace
from functools import partial
from pathlib import Path
from statistics import median

from threadpoolctl import threadpool_info

from bricks.bench import DATA, truth, verify
from bricks.bench.baseline import full_answer
from bricks.bench.exam import (
    _digest,
    _processor,
    _run_method,
    _source_hashes,
    _warmup,
    single_cpu,
)
from bricks.bench.io import save_csv
from bricks.bench.stats import score_rows, timing_stats

from .judge import Options, solve

DEFAULT = Options()
OPTIONS = {
    "default": DEFAULT,
    "no-parent": replace(DEFAULT, reuse=False),
    "no-split": replace(DEFAULT, split=False),
    "no-limit": replace(DEFAULT, reuse=False),
}
OUTPUT = Path(__file__).resolve().parent / "results" / "variants"


def _variant(name, cubes, held, force, limit, memory):
    supplied = math.inf if name == "no-limit" else limit
    return solve(cubes, held, force, supplied, memory, OPTIONS[name])


def _paths(stem):
    return tuple(stem.with_suffix(suffix) for suffix in (".csv.gz", ".csv", ".meta"))


def _evaluate(rows, root, repeats):
    refs = truth(root)
    needed = {
        (m, r, s, i) for m in OPTIONS for r in range(1, repeats + 1) for s, i in refs
    }
    for row in rows:
        key = row["method"], row["repeat"], row["series"], row["index"]
        if key not in needed or row["cpu_ns"] <= 0:
            raise ValueError(f"duplicate, unrecognized or untimed row {key}")
        needed.remove(key)
        ref = refs[key[2:]]
        if row["limit"] != ref["limit"]:
            raise ValueError(f"wrong stream threshold {key}")
        full = row["method"] == "no-limit"
        target = dict(ref, limit=math.inf, wins=True) if full else ref
        score_rows([row], {key[2:]: target})
        row["request_limit"] = target["limit"]
        row["stream_winner"] = ref["wins"]
        if full:
            row["passed"] = row["passed"] and full_answer(row["lo"], row["hi"])
    if needed:
        raise ValueError(f"missing {len(needed)} archived predictions")

    summary = timing_stats(rows)
    for stat in summary:
        selection = [
            r
            for r in rows
            if r["method"] == stat["method"]
            and r["series"].startswith(stat["group"] + "-")
        ]
        full = stat["method"] == "no-limit"
        stat["median_full_ratio"] = (
            median(r["ratio"] for r in selection) if full else None
        )
        stat["max_full_ratio"] = max(r["ratio"] for r in selection) if full else None
        stat["median_child_full_ratio"] = (
            median(r["ratio"] for r in selection if r["index"]) if full else None
        )
        kids = [r for r in selection if r["index"]]
        stat["no_setup_fraction"] = sum(
            r["path"] in {"initial", "screen"} for r in kids
        ) / len(kids)
        stat["total_measured_cpu_s"] = sum(r["cpu_ns"] for r in selection) / 1e9
    return summary


def run(root, stem, repeats, cpu):
    verify(root)
    raw, summary, meta = _paths(stem)
    if repeats < 1 or any(p.exists() for p in (raw, summary, meta)):
        raise ValueError("use a fresh output stem and at least one repetition")
    stem.parent.mkdir(parents=True, exist_ok=True)
    m = {
        "benchmark": _digest(root / "FROZEN.txt"),
        "sources": _source_hashes(),
        "options": {k: asdict(v) for k, v in OPTIONS.items()},
        "repeats": repeats,
        "processor": _processor(),
        "clock": time.get_clock_info("process_time").implementation,
        "orders": [],
    }
    rows = []
    with single_cpu(cpu) as pinned:
        m["cpu"] = pinned
        methods = {k: partial(_variant, k) for k in OPTIONS}
        for fn in methods.values():
            _warmup(fn)
        counts = [q["num_threads"] for q in threadpool_info()]
        if any(c != 1 for c in counts):
            raise RuntimeError("thread pools must be single-threaded")
        m["thread_counts"] = counts
        for rep in range(repeats):
            shift = rep % len(methods)
            order = list(methods)[shift:] + list(methods)[:shift]
            m["orders"].append(order)
            for name in order:
                print(f"Measuring {name}, repetition {rep + 1}", flush=True)
                rows.extend(_run_method(name, methods[name], rep + 1, None, root))
    if m["sources"] != _source_hashes():
        raise RuntimeError("solver changed during timing")
    verify(root)
    stats = _evaluate(rows, root, repeats)
    save_csv(raw, rows)
    save_csv(summary, stats)
    m.update(predictions=_digest(raw), summary=_digest(summary))
    meta.write_text(json.dumps(m, indent=2, sort_keys=True) + "\n")
    return stats


def check(root, stem):
    """Rescore raw endpoints and reconstruct every summary cell."""
    verify(root)
    raw, summary, meta = _paths(stem)
    m = json.loads(meta.read_text())
    for key, path in (
        ("benchmark", root / "FROZEN.txt"),
        ("predictions", raw),
        ("summary", summary),
    ):
        if m[key] != _digest(path):
            raise ValueError(f"{key} checksum mismatch")
    if m["sources"] != _source_hashes() or m["options"] != {
        k: asdict(v) for k, v in OPTIONS.items()
    }:
        raise ValueError("solver sources or parameters differ from archive")
    with gzip.open(raw, "rt", newline="", encoding="utf-8") as f:
        archived = list(csv.DictReader(f))
    rows = []
    for source in archived:
        row = {k: source[k] for k in ("method", "series", "verdict", "path")}
        row.update({k: float(source[k]) for k in ("lo", "hi", "limit")})
        row.update(
            {
                k: int(v) if v else None
                for k, v in source.items()
                if k.endswith("_ns") or k in ("repeat", "index", "steps")
            }
        )
        rows.append(row)
    stats = _evaluate(rows, root, m["repeats"])
    for a, b in zip(archived, rows, strict=True):
        for k, v in b.items():
            if a[k] != ("" if v is None else str(v)):
                raise ValueError(f"wrong prediction field {k}")
    with summary.open(newline="", encoding="utf-8") as f:
        for a, b in zip(csv.DictReader(f), stats, strict=True):
            if a != {k: "" if v is None else str(v) for k, v in b.items()}:
                raise ValueError("summary differs from raw predictions")
    return stats


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=DATA)
    parser.add_argument("--stem", type=Path, default=OUTPUT)
    parser.add_argument("--repeats", type=int, default=3)
    parser.add_argument("--cpu", type=int)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    if not args.check:
        run(args.root, args.stem, args.repeats, args.cpu)
    stats = check(args.root, args.stem)
    for r in stats:
        print(
            f"{r['method']:10} {r['group']:7} {r['charged_ms']:.3f} ms/child  "
            f"{r['failures']}/{r['calls']} failures  "
            f"full median {r['median_full_ratio']}"
        )


if __name__ == "__main__":
    main()
