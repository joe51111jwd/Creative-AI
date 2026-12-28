"""Which single cut minimizes global smooth stress under two service limits?

This study uses a full global verified solve for each of the 9,216 possible
single deletions as a control. The separate search cannot read that control.
Its load, thresholds and design set are fixed before evaluating any winner.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import os
import time
from pathlib import Path

from threadpoolctl import threadpool_limits

from editbounds.model import Mesh, Q
from editbounds.ranking import Limit, feasibility, minimize
from editbounds.refine import Refiner
from editbounds.singular import root_interval
from editbounds.taylor import TaylorLedger
from editbounds.verified import Bounds

MESH = Mesh(32, 8, 6)
COUNT = 6 * MESH.nc
WORK_LIMIT = Q(256687, 100000)
TIP_LIMIT = Q(734288, 100000)
BITS = 288
ROOT = Path(__file__).resolve().parents[1]
LIMITS = (Limit(0, WORK_LIMIT), Limit(1, TIP_LIMIT, absolute=True))


def require(condition, message):
    if not condition:
        raise ArithmeticError(message)


def now():
    return time.process_time_ns(), time.perf_counter_ns()


def elapsed(start):
    cpu, wall = now()
    return {"cpu_ns": cpu - start[0], "wall_ns": wall - start[1]}


def verified(ref):
    a, b = root_interval(ref.moment, 384)
    lo = [x - e for x, e in zip(ref.center, ref.err, strict=True)]
    hi = [x + e for x, e in zip(ref.center, ref.err, strict=True)]
    return Bounds((*lo, a - ref.stress_err), (*hi, b + ref.stress_err))


def solve(refiner, i):
    start = now()
    ref = refiner.solve(holes=(i,), bits=BITS)
    box = verified(ref)
    return box, ref, elapsed(start)


def full_record(i, ref, ns):
    return {
        "i": i,
        "center": list(map(str, ref.center)),
        "moment": str(ref.moment),
        "residual": str(ref.residual),
        "bits": ref.precision,
        "steps": ref.steps,
        **ns,
    }


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def write(path, data):
    path.write_text(json.dumps(data, indent=2, allow_nan=False) + "\n")


def record(stream, row):
    stream.write(json.dumps(row, separators=(",", ":"), allow_nan=False) + "\n")


def machine():
    return {
        "count": COUNT,
        "bits": BITS,
        "mesh": [MESH.nx, MESH.ny, MESH.nz],
        "work_limit": str(WORK_LIMIT),
        "absolute_tip_limit": str(TIP_LIMIT),
        "affinity": sorted(os.sched_getaffinity(0))
        if hasattr(os, "sched_getaffinity")
        else None,
    }


def control(folder):
    path = folder / "one-hole-full.jsonl.gz"
    temp = path.with_suffix(".partial")
    stats = machine()
    start = now()
    refiner = Refiner(MESH)
    stats["setup"] = elapsed(start)
    stats["queries"] = {"cpu_ns": 0, "wall_ns": 0}
    with gzip.open(temp, "wt", compresslevel=5) as stream:
        for i in range(COUNT):
            _, ref, ns = solve(refiner, i)
            record(stream, full_record(i, ref, ns))
            for k, v in ns.items():
                stats["queries"][k] += v
            if (i + 1) % 384 == 0:
                print("full", i + 1, elapsed(start), flush=True)
    stats["with_log"] = elapsed(start)
    temp.replace(path)
    stats["sha256"] = digest(path)
    write(folder / "one-hole-full.json", stats)
    print(stats, flush=True)


def search(folder):
    """Generate every proposal independently of the full control."""
    path = folder / "one-hole-search.jsonl.gz"
    start = now()
    ledger = TaylorLedger.prepare(MESH)
    intact = ledger.bounds()
    stats = machine()
    stats["intact"] = dict(lo=list(map(str, intact.lo)), hi=list(map(str, intact.hi)))
    stats["setup"] = elapsed(start)
    scan = now()
    proposals = {}
    for i in range(COUNT):
        j, k = divmod(i, 6)
        proposals[i] = ledger.set_cell(j, k)
        if k == 5:
            reset = ledger.set_cell(j, None)
            require(reset == intact, ("failed restoration", j))
    stats["scan"] = elapsed(scan)
    print("scan", stats["scan"], flush=True)
    stage = now()
    refiner = Refiner(MESH)
    stats["full_setup"] = elapsed(stage)
    refined = {}

    def fresh(i):
        result, trial, ns = solve(refiner, i)
        refined[i] = trial, ns
        if len(refined) % 192 == 0:
            print("refined", len(refined), i, elapsed(start), flush=True)
        return result

    out = minimize(proposals, 3, LIMITS, fresh)
    stats["total"] = elapsed(start)
    stats["choices"] = list(out.possible)
    stats["winner"] = out.unique
    stats["calls"] = len(refined)
    stats["skipped"] = {
        s: sum(k == s for k in out.skipped.values())
        for s in ("objective", "constraints")
    }
    stats["refinement_order"] = list(refined)
    require(tuple(refined) == out.resolved, "ordering")
    with gzip.open(path, "wt", compresslevel=5) as stream:
        for i, box in proposals.items():
            row = dict(i=i, lo=list(map(str, box.lo)), hi=list(map(str, box.hi)))
            if i in refined:
                row["fresh"] = full_record(i, *refined[i])
            else:
                row["reject"] = out.skipped[i]
            record(stream, row)
    stats["with_log"] = elapsed(start)
    stats["sha256"] = digest(path)
    write(folder / "one-hole-search.json", stats)
    print(
        "winner and number of oracle calls",
        out.unique,
        len(refined),
        stats["total"],
        flush=True,
    )


def read_summary(folder, name):
    path = folder / f"one-hole-{name}.jsonl.gz"
    info = json.loads((folder / f"one-hole-{name}.json").read_text())
    require(info["sha256"] == digest(path), "file hash " + name)
    require(all(info[k] == v for k, v in machine().items() if k != "affinity"), "model")
    with gzip.open(path, "rt") as stream:
        rows = [json.loads(t) for t in stream]
    require([r["i"] for r in rows] == list(range(COUNT)), "coverage")
    return info, rows


def reference_box(r):
    """Recompute from the exact global trial statistics, independently of Refiner."""
    require(r["bits"] == BITS and r["steps"] > 0, "precision")
    scale = 1 << BITS
    centers = [Q(x) for x in r["center"]]
    rho = Q(r["residual"])
    moment = Q(r["moment"])
    require(
        len(centers) == 3 and rho >= 0 and moment >= Q(1, 10**12), "invalid receipt"
    )
    require(
        (60 * scale * rho).q == 1 and (60 * scale * centers[0]).q == 1,
        "residual denominator",
    )
    require(all((scale * x).q == 1 for x in centers[1:]), "displacement denominator")
    require(((moment - Q(1, 10**12)) * scale**4).q == 1, "moment denominator")
    # The geometric stability constant is multiplied by 16 after deletion.
    c = 90 * COUNT**2 * 16
    d = c**2 * rho
    err = Q(11, 20) * d
    e = 25 * c * rho
    a, b = root_interval(moment, 384)
    require(0 <= a <= b and a**4 <= moment <= b**4, "root check")
    x, y, z = centers
    return Bounds((x - err, y - d, z - d, a - e), (x + err, y + d, z + d, b + e))


def selective(folder):
    """Replay the selection without reading a single control result."""
    from editbounds.ranking import intersection

    summary, rows = read_summary(folder, "search")
    initial = Bounds(*[tuple(map(Q, summary["intact"][t])) for t in ("lo", "hi")])
    for a, b, cap in (
        (initial.lo[0], initial.hi[0], WORK_LIMIT),
        (-initial.hi[1], -initial.lo[1], TIP_LIMIT),
    ):
        require(
            cap <= Q(101, 100) * a and Q(101, 100) * b < cap + Q(1, 100000),
            "calibration",
        )
    proposals = {
        r["i"]: Bounds(*[tuple(map(Q, r[t])) for t in ("lo", "hi")]) for r in rows
    }

    def oracle(i):
        e = rows[i]["fresh"]
        require(e["i"] == i and e["cpu_ns"] > 0 and e["wall_ns"] > 0, "local id/time")
        b = reference_box(e)
        require(intersection(proposals[i], b) == b, ("local reference outside", i))
        return b

    choices = minimize(proposals, 3, LIMITS, oracle)
    require(
        choices.unique == summary["winner"] and choices.unique is not None, "winner"
    )
    require(list(choices.resolved) == summary["refinement_order"], "execution order")
    require(len(choices.resolved) == summary["calls"], "count")
    require(summary["choices"] == [choices.unique], "active set")
    require(
        summary["skipped"]
        == {
            s: sum(v == s for v in choices.skipped.values())
            for s in ("objective", "constraints")
        },
        "prune count",
    )
    require(len(choices.resolved) + len(choices.skipped) == COUNT, "partition")
    for i, box in choices.boxes.items():
        row = rows[i]
        if i in choices.skipped:
            require(
                row["reject"] == choices.skipped[i] and "fresh" not in row, "reject"
            )
        else:
            require("fresh" in row and "reject" not in row, "refine")
        # Verify the final result separately from the selection bookkeeping.
        require(
            box.hi[0] <= WORK_LIMIT
            and max(abs(box.lo[1]), abs(box.hi[1])) <= TIP_LIMIT,
            ("unproved feasibility", i),
        )
        if i != choices.unique:
            require(
                box.lo[-1] > choices.boxes[choices.unique].hi[-1], ("separation", i)
            )
    return summary, rows, initial, proposals, choices


def short(box):
    return {
        "lo": list(map(str, box.lo)),
        "hi": list(map(str, box.hi)),
        "display": box.binary64(),
    }


def check(folder, save):
    summary, rows, initial, proposals, out = selective(folder)
    control_stats, truth = read_summary(folder, "full")
    full = [reference_box(r) for r in truth]
    winner = out.unique
    method_failures, display_failures, repeat_differences = [], [], []
    for i, b in enumerate(full):
        require(feasibility(b, LIMITS) == "feasible", ("unexpected feasibility", i))
        original = proposals[i]
        exported = Bounds(*original.binary64())
        for j in range(4):
            if not original.lo[j] <= b.lo[j] <= b.hi[j] <= original.hi[j]:
                method_failures.append([i, j])
            if not exported.lo[j] <= b.lo[j] <= b.hi[j] <= exported.hi[j]:
                display_failures.append([i, j])
        if "fresh" in rows[i] and b != out.boxes[i]:
            repeat_differences.append(i)
    order = sorted(range(COUNT), key=lambda i: full[i].lo[-1])
    require(winner == order[0], "disagreement with control")
    first, second, third = order[:3]
    require(
        full[first].hi[-1] < full[second].lo[-1]
        and full[second].hi[-1] < full[third].lo[-1],
        "top two unresolved",
    )
    for k in ("cpu_ns", "wall_ns"):
        require(
            sum(r[k] for r in truth) == control_stats["queries"][k], "time accounting"
        )
    times = {}
    for k, metric in (("cpu_ns", "cpu"), ("wall_ns", "elapsed")):
        control_s = (control_stats["setup"][k] + control_stats["queries"][k]) / 1e9
        search_s = summary["total"][k] / 1e9
        times[metric] = {
            "control_s": control_s,
            "search_s": search_s,
            "all_local_s": (summary["setup"][k] + summary["scan"][k]) / 1e9,
            "speedup": control_s / search_s,
        }

    def geometry(i):
        j, k = divmod(i, 6)
        from editbounds.model import COORDS, TETS

        x, yz = divmod(j, MESH.ny * MESH.nz)
        y, z = divmod(yz, MESH.nz)
        return {
            "id": i,
            "cube": j,
            "corner": [x, y, z],
            "position": k,
            "vertices": [
                [x + a, y + b, z + c] for a, b, c in (COORDS[r] for r in TETS[k])
            ],
        }

    gap = full[second].lo[3] - full[first].hi[3]
    result = {
        "count": COUNT,
        "winner": geometry(winner),
        "runner_up": geometry(second),
        "full_solves": summary["calls"],
        "skipped": summary["skipped"],
        "search_gap_lower": str(
            min(b.lo[-1] for i, b in out.boxes.items() if i != winner)
            - out.boxes[winner].hi[-1]
        ),
        "objective_gap_lower": str(gap),
        "control_gap_display": float(gap),
        "before": short(initial),
        "winner_values": short(full[first]),
        "runner_up_values": short(full[second]),
        "max_work_upper": str(max(b.hi[0] for b in full)),
        "max_tip_upper": str(max(max(abs(b.lo[1]), abs(b.hi[1])) for b in full)),
        "stress_reduction_lower": str(
            (initial.lo[-1] - full[first].hi[-1]) / initial.lo[-1]
        ),
        "work_increase_upper": str((full[first].hi[0] - initial.lo[0]) / initial.lo[0]),
        "identical_repeats": summary["calls"] - len(repeat_differences),
        "repeat_differences": repeat_differences,
        "work_limit": str(WORK_LIMIT),
        "absolute_tip_limit": str(TIP_LIMIT),
        "unresolved_at_start": [
            i for i, b in proposals.items() if feasibility(b, LIMITS) != "feasible"
        ],
        "method_failures": method_failures,
        "binary64_failures": display_failures,
        "times": times,
        "digests": {
            f.name: digest(f)
            for f in [
                *(
                    folder / f"one-hole-{method}.{ext}"
                    for method in ("full", "search")
                    for ext in ("json", "jsonl.gz")
                ),
                *(
                    ROOT / "editbounds" / f"{name}.py"
                    for name in (
                        "ranking",
                        "refine",
                        "gradient",
                        "taylor",
                        "patch",
                        "quick",
                        "model",
                    )
                ),
                Path(__file__),
            ]
        },
    }
    report = folder / "one-hole.json"
    if save:
        write(report, result)
    else:
        # The displayed dyadic data are tuples before serialization.
        require(
            json.loads(report.read_text()) == json.loads(json.dumps(result)),
            "summary mismatch",
        )
    print(
        {
            "winner": winner,
            "calls": summary["calls"],
            "times": times,
            "misses": len(method_failures) + len(display_failures),
            "differences": len(repeat_differences),
        },
        flush=True,
    )
    require(
        not method_failures and not display_failures and not repeat_differences,
        "see summary",
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("control", "search", "check"))
    parser.add_argument("--folder", type=Path, default=ROOT / "results")
    parser.add_argument("--save", action="store_true")
    args = parser.parse_args()
    args.folder.mkdir(parents=True, exist_ok=True)
    with threadpool_limits(limits=1):
        if args.mode == "control":
            control(args.folder)
        elif args.mode == "search":
            search(args.folder)
        else:
            check(args.folder, args.save)


if __name__ == "__main__":
    main()
