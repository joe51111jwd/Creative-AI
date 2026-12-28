"""Blind, single-thread CPU measurements followed by reference scoring."""

import csv
import gzip
import hashlib
import json
import os
import platform
import time
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
from threadpoolctl import threadpool_info, threadpool_limits

from .baseline import baseline
from .io import BENCH, DATA, iter_cases, save_csv, truth, verify
from .stats import score_rows, timing_stats, timing_table

DIAGNOSTICS = (
    "steps",
    "checks",
    "stride",
    "assembly_ns",
    "certificate_setup_ns",
    "amg_setup_ns",
    "setup_ns",
    "proof_ns",
    "cg_ns",
    "path",
)


@contextmanager
def single_cpu(cpu=None):
    """Pin to one allowed CPU on Linux, also restricting loaded thread pools."""
    old = os.sched_getaffinity(0) if hasattr(os, "sched_getaffinity") else None
    if old is not None:
        if cpu is None:
            cpu = min(old)
        if cpu not in old:
            raise ValueError(f"CPU {cpu} unavailable, allowed CPUs are {sorted(old)}")
    elif cpu is not None:
        raise ValueError("explicit CPU affinity unavailable on this platform")
    try:
        if old is not None:
            os.sched_setaffinity(0, {cpu})
        with threadpool_limits(limits=1):
            yield cpu
    finally:
        if old is not None:
            os.sched_setaffinity(0, old)


def _processor():
    path = Path("/proc/cpuinfo")
    if path.is_file():
        for line in path.read_text().splitlines():
            if line.startswith("model name"):
                return line.partition(":")[2].strip()
    return platform.processor() or platform.machine()


def _source_hashes():
    sources = BENCH.parent / "solver"
    return {
        p.relative_to(sources).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
        for p in sorted(sources.rglob("*"))
        if p.is_file()
        and p.suffix in {".py", ".cpp", ".c", ".hpp", ".h", ".json"}
        and "__pycache__" not in p.parts
    }


def _warmup(judge):
    cubes = np.ones((2, 2, 2), dtype=bool)
    held = np.zeros((3, 3, 3), dtype=bool)
    held[0] = True
    force = np.zeros((3, 3, 3, 3))
    force[2, 0, 0, 0] = 1
    judge(cubes, held, force, np.inf, {})


def _run_method(name, judge, repeat, group, root):
    """Keep timing separate from scoring. There is no reference table here."""
    results = []
    memory = {}

    def finish_series():
        start = time.process_time_ns()
        memory.clear()
        duration = time.process_time_ns() - start
        results[-1]["teardown_ns"] += duration
        results[-1]["cpu_ns"] += duration

    for case in iter_cases(group, root):
        series, index, cubes, held, force, limit = case
        if index == 0 and results:
            finish_series()
        message = ""
        start = time.process_time_ns()
        if index == 0:
            memory = {}
        try:
            lo, hi, verdict = judge(cubes, held, force, limit, memory)
        except Exception as ex:  # noqa: BLE001 -- count every solver exception as a failed call.
            # An error counts as a failure, never as a skipped child.
            lo, hi, verdict = 0.0, np.inf, "unresolved"
            message = f"{type(ex).__name__}: {ex}"
            memory.clear()
        elapsed = time.process_time_ns() - start
        diagnostics = memory if name == "baseline" else memory.get("diagnostics", {})
        results.append(
            {
                "method": name,
                "repeat": repeat,
                "series": series,
                "index": index,
                "height": cubes.shape[1],
                "serial": int(series.split("-")[1]),
                "limit": limit,
                "lo": float(lo),
                "hi": float(hi),
                "verdict": verdict,
                "cpu_ns": elapsed,
                "teardown_ns": 0,
                "error": message or diagnostics.get("error", ""),
                **{k: diagnostics.get(k) for k in DIAGNOSTICS},
            }
        )
    if results:
        finish_series()
    return results


def _paths(output):
    plain = output.with_suffix("") if output.suffix == ".gz" else output
    if plain.suffix != ".csv":
        raise ValueError("choose a .csv or .csv.gz output file")
    return (
        plain.with_name(plain.stem + "-summary.csv"),
        plain.with_suffix(".json"),
        plain.with_suffix(".md"),
    )


def _digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def exam(method="both", root=DATA, repeats=3, output=None, *, group=None, cpu=None):
    """Run warmups and timed trials. Save raw rows, metadata and summary."""
    root = Path(root)
    if method not in ("baseline", "judge", "both") or repeats < 1:
        raise ValueError("select baseline, judge or both and at least one repetition")
    verify(root)
    settings = json.loads((root / "settings.json").read_text())
    if output is None:
        compress = group == "h12" or set(settings["counts"]) == {"h12"}
        output = root / (f"{method}.csv.gz" if compress else f"{method}.csv")
    output = Path(output)
    summary, metadata, report = _paths(output)
    for path in (output, summary, metadata, report):
        if path.exists():
            raise FileExistsError(f"choose a fresh output stem, {path} exists")
    output.parent.mkdir(parents=True, exist_ok=True)
    methods = {}
    if method != "judge":
        methods["baseline"] = baseline
    if method != "baseline":
        from bricks.solver import judge

        methods["judge"] = judge
    details = {
        "created_utc": datetime.now(UTC).isoformat(),
        "frozen_sha256": _digest(root / "FROZEN.txt"),
        "solver_sha256": _source_hashes(),
        "system": platform.system(),
        "machine": platform.machine(),
        "processor": _processor(),
        "kernel": platform.release(),
        "python": platform.python_version(),
        "clock": "time.process_time_ns",
        "repeats": repeats,
        "mode": method,
        "group": group,
        "warmup": "each solver on separate 2x2x2 solid, clamped x=0, no retained state",
        "order": "baseline before judge on odd runs, judge before baseline on even runs",
    }
    with single_cpu(cpu) as pinned:
        for fn in methods.values():
            _warmup(fn)
        details["cpu"] = pinned
        details["threadpools"] = [
            {
                key: p.get(key)
                for key in ("internal_api", "version", "architecture", "num_threads")
            }
            for p in threadpool_info()
        ]
        if any(p["num_threads"] != 1 for p in details["threadpools"]):
            raise RuntimeError("a native thread pool still has more than one thread")
        rows = []
        for repeat in range(1, repeats + 1):
            order = list(methods) if repeat % 2 else list(reversed(methods))
            for name in order:
                print(f"Timing {name}, repetition {repeat} of {repeats}", flush=True)
                rows.extend(_run_method(name, methods[name], repeat, group, root))
    verify(root)
    if details["solver_sha256"] != _source_hashes():
        raise RuntimeError("solver sources changed during timing")
    refs = truth(root, group)
    for name in methods:
        for repeat in range(1, repeats + 1):
            keys = [
                (r["series"], r["index"])
                for r in rows
                if r["method"] == name and r["repeat"] == repeat
            ]
            if len(keys) != len(refs) or set(keys) != set(refs):
                raise RuntimeError("timed stream differs from reference keys")
    score_rows(rows, refs)
    for row in rows:
        row["seed"] = settings["seed"]
    stats = timing_stats(rows)
    save_csv(output, rows)
    save_csv(summary, stats)
    details.update(raw_sha256=_digest(output), summary_sha256=_digest(summary))
    metadata.write_text(json.dumps(details, indent=2, sort_keys=True) + "\n")
    table = timing_table(stats)
    report.write_text(
        "# Single-core brick timings\n\n"
        + table
        + f"\n\nEach time is the median of {repeats} run means. "
        "The first timing column charges the initial design to the children of each wish. "
        "Speedup uses that column. Failed calls include wrong verdicts, unproved decisions, "
        "reference misses beyond 1e-7 relative and initial intervals wider than 1.05. "
        "The raw table also records interval misses with zero tolerance.\n"
    )
    print(table, flush=True)
    return stats


def check_results(root, output):
    """Recheck every archived verdict, timing aggregate and case ID."""
    root, output = Path(root), Path(output)
    verify(root)
    summary, metadata, _ = _paths(output)
    details = json.loads(metadata.read_text())
    for key, path in (("frozen", root / "FROZEN.txt"), ("raw", output), ("summary", summary)):
        if details[key + "_sha256"] != _digest(path):
            raise ValueError(f"wrong {key} digest in {metadata}")
    refs = truth(root, details["group"])
    seed = json.loads((root / "settings.json").read_text())["seed"]
    methods = ("baseline", "judge") if details["mode"] == "both" else (details["mode"],)
    needed = {
        (m, r, s, i) for m in methods for r in range(1, details["repeats"] + 1) for s, i in refs
    }
    rows = []
    opener = gzip.open if output.suffix == ".gz" else open
    with opener(output, "rt", encoding="utf-8", newline="") as f:
        for raw in csv.DictReader(f):
            key = raw["method"], int(raw["repeat"]), raw["series"], int(raw["index"])
            if key not in needed:
                raise ValueError(f"duplicate or unexpected prediction {key}")
            needed.remove(key)
            ref = refs[key[2:]]
            if (
                float(raw["C"]) != ref["C"]
                or float(raw["limit"]) != ref["limit"]
                or int(raw["seed"]) != seed
                or int(raw["serial"]) != int(key[2].split("-")[1])
            ):
                raise ValueError(f"prediction and reference differ {key}")
            row = {
                "method": key[0],
                "repeat": key[1],
                "series": key[2],
                "index": key[3],
                "lo": float(raw["lo"]),
                "hi": float(raw["hi"]),
                "verdict": raw["verdict"],
                "cpu_ns": int(raw["cpu_ns"]),
            }
            for name in DIAGNOSTICS:
                if name != "path":
                    row[name] = int(raw[name]) if raw[name] else None
            score_rows([row], refs)
            if (
                raw["passed"] != str(row["passed"])
                or raw["correct"] != str(row["correct"])
                or raw["decisive"] != str(row["decisive"])
                or row["cpu_ns"] <= 0
            ):
                raise ValueError(f"incorrect score or timing {key}")
            rows.append(row)
    if needed:
        raise ValueError("missing predictions")
    stats = timing_stats(rows)
    with summary.open(newline="", encoding="utf-8") as f:
        for archived, recomputed in zip(csv.DictReader(f), stats, strict=True):
            if archived != {
                k: (str(v) if v is not None else "") for k, v in recomputed.items()
            }:
                raise ValueError("timing summary does not match raw data")
    return stats
