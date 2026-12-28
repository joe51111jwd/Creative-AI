"""Alternate all-local single-cut selection and exhaustive binary64 reanalysis.

Each timed child starts afresh and cannot access any stored answers. The
parent compares the results with the previous local transcript and full
certified intervals only after all timings have been taken.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import os
import resource
import statistics
import subprocess
import sys
from pathlib import Path

from threadpoolctl import threadpool_limits

from editbounds.model import Q
from editbounds.reference import BandedFull

from .one_hole import read_summary, reference_box
from .patch_check import BASE, local
from .patch_trials import COUNT, LIMITS, MESH, ROOT, elapsed, measure, now, require, sha

LOG = "patch-double.jsonl.gz"
RUN = "patch-double-runs.json"
OUT = "patch-double-check.json"


def exhaustive(number, folder):
    with threadpool_limits(limits=1):
        start = now()
        full = BandedFull(MESH)
        t = now()
        limit = float(LIMITS[0].cap)
        tip = float(LIMITS[1].cap)
        readings = []
        best = None
        rank = float("inf")
        for i in range(COUNT):
            row = full.solve(holes=(i,))
            readings.append(row)
            if row[0] <= limit and abs(row[1]) <= tip and row[-1] < rank:
                best = i
                rank = row[-1]
        end = now()
        raw = "".join(
            json.dumps(z, separators=(",", ":"), allow_nan=False) + "\n"
            for z in readings
        ).encode()
        if number == 1:
            with gzip.open(folder / LOG, "wb") as stream:
                stream.write(raw)
        return dict(
            affinity=sorted(os.sched_getaffinity(0)),
            winner=best,
            rows=len(readings),
            setup=elapsed(start, t),
            queries=elapsed(t, end),
            total=elapsed(start, end),
            trace_sha256=hashlib.sha256(raw).hexdigest(),
            max_rss_kib=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
        )


def run(folder, cpu):
    folder.mkdir(parents=True, exist_ok=True)
    env = {
        **os.environ,
        "OMP_NUM_THREADS": "1",
        "OPENBLAS_NUM_THREADS": "1",
        "MKL_NUM_THREADS": "1",
    }
    records = []
    for j in range(1, 4):
        parts = {}
        order = ["full", "local"] if j % 2 else ["local", "full"]
        for method in order:
            child = json.loads(
                subprocess.check_output(
                    [
                        sys.executable,
                        "-m",
                        "scripts.patch_float",
                        "--cpu",
                        str(cpu),
                        "--folder",
                        str(folder),
                        "--child",
                        method,
                        "--number",
                        str(j),
                    ],
                    text=True,
                    cwd=ROOT,
                    env=env,
                )
            )
            require(child["affinity"] == [cpu], "affinity")
            parts[method] = child
            print(j, method, child["winner"], child["total"], flush=True)
        records.append(dict(order=order, **parts))
    summary = dict(
        runs=records,
        sha256=sha(folder / LOG),
        sources={
            str(p.relative_to(ROOT)): sha(p)
            for p in [
                Path(__file__),
                ROOT / "editbounds/reference.py",
                ROOT / "scripts/patch_trials.py",
            ]
        },
    )
    (folder / RUN).write_text(json.dumps(summary, indent=2) + "\n")


def check(folder, save):
    summary = json.loads((folder / RUN).read_text())
    for p, d in summary["sources"].items():
        require(sha(ROOT / p) == d, "source " + p)
    require(sha(folder / LOG) == summary["sha256"], "input log")
    with gzip.open(folder / LOG, "rb") as f:
        raw = f.read()
    answers = [json.loads(r) for r in raw.splitlines()]
    require(len(answers) == COUNT, "coverage")
    coarse, out, prior = local(BASE)
    certified, cases = read_summary(BASE, "full")
    digest = hashlib.sha256(raw).hexdigest()
    same = prior["runs"][0]["trace_sha256"]
    runs = summary["runs"]
    for j, r in enumerate(runs):
        require(
            r["order"] == (["full", "local"] if j % 2 == 0 else ["local", "full"]),
            "order",
        )
        require(
            r["full"]["trace_sha256"] == digest and r["local"]["trace_sha256"] == same,
            "inconsistent trial outputs",
        )
        require(r["full"]["rows"] == r["local"]["ids"] == COUNT, "coverage")
        require(r["local"]["winner"] == out.unique, "local disagreement")
        for k in ("cpu_ns", "wall_ns"):
            require(
                r["full"]["setup"][k] + r["full"]["queries"][k]
                == r["full"]["total"][k],
                "full clock",
            )
            require(
                sum(r["local"][g][k] for g in ("setup", "scan", "selection"))
                == r["local"]["total"][k],
                "local clock",
            )
    errors, near, local_outside, raw_outside = [], [], [], []
    delta = [Q(0)] * 4
    ref_out = [0] * 4
    best = min(
        (v[-1], i)
        for i, v in enumerate(answers)
        if v[0] <= float(LIMITS[0].cap) and abs(v[1]) <= float(LIMITS[1].cap)
    )[1]
    require(all(r["full"]["winner"] == best for r in runs), "floating selection")
    for i, vals in enumerate(answers):
        require(len(vals) == 4, "row")
        ref = reference_box(cases[i])
        a, b = ref.binary64()
        l, h = out.boxes[i].binary64()
        for k, y in enumerate(vals):
            q = Q(*y.as_integer_ratio())
            delta[k] = max(delta[k], abs(q - ref.lo[k]), abs(q - ref.hi[k]))
            ref_out[k] += int(not ref.lo[k] <= q <= ref.hi[k])
            if not a[k] <= y <= b[k]:
                errors.append([i, k])
            if not l[k] <= y <= h[k]:
                local_outside.append([i, k])
            if not out.boxes[i].lo[k] <= q <= out.boxes[i].hi[k]:
                raw_outside.append([i, k])
            if not coarse[i].lo[k] <= q <= coarse[i].hi[k]:
                near.append([i, k])
    metrics = {}
    for name, k in [("cpu", "cpu_ns"), ("elapsed", "wall_ns")]:
        a = [r["full"]["total"][k] / 1e9 for r in runs]
        b = [r["local"]["total"][k] / 1e9 for r in runs]
        speed = [x / y for x, y in zip(a, b, strict=True)]
        metrics[name] = dict(
            full=a,
            local=b,
            ratios=speed,
            median_full=statistics.median(a),
            median_local=statistics.median(b),
            median_of_ratios=statistics.median(speed),
        )
    info = dict(
        ids=len(answers),
        true_winner=out.unique,
        float_winner=best,
        stats=metrics,
        outside_global_raw_counts=ref_out,
        outside_global_display_count=len(errors),
        max_abs=[float(x) for x in delta],
        outside_coarse=near,
        outside_final=raw_outside,
        outside_final_display=local_outside,
        runs_sha256=sha(folder / RUN),
        full_sha256=certified["sha256"],
    )
    if save:
        (folder / OUT).write_text(json.dumps(info, indent=2) + "\n")
        # Every full-solver value is archived. Include the explicit indices
        # of the discrepancies with the narrowest reference brackets as well.
        with gzip.open(folder / "patch-double-differences.csv.gz", "wt") as stream:
            stream.write("id,component\n")
            stream.writelines(f"{i},{k}\n" for i, k in errors)
    else:
        require(json.loads((folder / OUT).read_text()) == info, "different report")
        with gzip.open(folder / "patch-double-differences.csv.gz", "rt") as stream:
            require(stream.readline() == "id,component\n", "header")
            require(
                errors == [list(map(int, x.split(","))) for x in stream],
                "difference list",
            )
    print(
        {
            k: info[k]
            for k in (
                "ids",
                "true_winner",
                "float_winner",
                "stats",
                "outside_global_display_count",
            )
        }
    )
    print("Outside local display", len(local_outside))


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--cpu", type=int, default=min(os.sched_getaffinity(0)))
    p.add_argument("--folder", type=Path, default=BASE)
    p.add_argument("--run", action="store_true")
    p.add_argument("--child", choices=["local", "full"], help=argparse.SUPPRESS)
    p.add_argument("--number", type=int, help=argparse.SUPPRESS)
    args = p.parse_args()
    folder = args.folder.resolve()
    if args.child is not None:
        os.sched_setaffinity(0, {args.cpu})
        fn = measure if args.child == "local" else exhaustive
        print(json.dumps(fn(args.number, folder)))
        return
    if args.run:
        run(folder, args.cpu)
    check(folder, args.run)


if __name__ == "__main__":
    main()
