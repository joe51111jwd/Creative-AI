"""Validate the adaptive patch search after timing it, using all full controls."""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import statistics
from collections import Counter
from pathlib import Path

from editbounds.expanding import Refinement
from editbounds.model import Q
from editbounds.patch_search import select
from editbounds.ranking import feasibility
from editbounds.verified import Bounds

from .one_hole import read_summary, reference_box
from .patch_trials import (
    ARCHIVE,
    COUNT,
    LIMITS,
    RECORD,
    ROOT,
    SIDES,
    packbox,
    require,
    sha,
)

BASE = ROOT / "results"


def local(folder=BASE):
    """Reconstruct all final intervals with no access to exhaustive controls."""
    meta = json.loads((folder / RECORD).read_text())
    require(meta["sha256"] == sha(folder / ARCHIVE), "trace bytes")
    for path, digest in meta["sources"].items():
        require(sha(ROOT / path) == digest, path)
    require(meta["count"] == COUNT and tuple(meta["sides"]) == SIDES, "model")
    require(
        meta["work"] == str(LIMITS[0].cap)
        and meta["absolute_tip"] == str(LIMITS[1].cap),
        "limits",
    )
    with gzip.open(folder / ARCHIVE, "rb") as stream:
        raw = stream.read()
    digest = hashlib.sha256(raw).hexdigest()
    rows = [json.loads(x) for x in raw.splitlines()]
    proposals = {}
    for i, r in enumerate(rows[:COUNT]):
        require(r["i"] == i, "coverage")
        proposals[i] = Bounds(tuple(map(Q, r["lo"])), tuple(map(Q, r["hi"])))
    require(len(proposals) == COUNT, "incomplete proposal scan")

    def decode(r):
        return Refinement(
            **{
                k: v
                if k in ("cut", "side")
                else tuple(map(Q, v))
                if isinstance(v, list)
                else Q(v)
                for k, v in r.items()
            }
        )

    visited = iter(rows[COUNT:])

    def replay(i, side):
        v = decode(next(visited))
        # Check the endpoint arithmetic with exact rational comparisons.
        require(v.cut == i and v.side == side, "wrong visit order")
        require(
            min(v.radius, v.dual, v.center_error, v.qmax, v.stress[0]) >= 0,
            "invalid summary",
        )
        require(
            v.stress[0] <= v.stress[1]
            and v.work[0] <= v.work[1]
            and v.moment[0] <= v.moment[1],
            "inverted bounds",
        )
        variance = 18 * v.radius**2
        variation = v.dual * v.radius + v.center_error
        require(
            v.stress[0] ** 4 <= max(0, v.moment[0] + 4 * (v.center - variation)),
            "lower stress",
        )
        slack = (
            v.stress[1] ** 4
            - v.moment[1]
            - 4 * (v.center + variation)
            - (6 * v.qmax + variance) * variance
        )
        require(slack >= 0 and slack**2 >= 16 * v.qmax * variance**3, "upper stress")
        return v

    result = select(proposals, SIDES, LIMITS, replay)
    require(
        next(visited, None) is None and result.unique is not None, "uncertified choice"
    )
    sizes = dict(Counter(str(v.side) for v in result.visits))
    for run in meta["runs"]:
        require(
            digest == run["trace_sha256"] and result.unique == run["winner"],
            "winner or transcript",
        )
        require(
            run["visits"] == sizes
            and run["ids"] == COUNT
            and run["distinct"] == len({v.cut for v in result.visits}),
            "visits",
        )
        for k in ("cpu_ns", "wall_ns"):
            require(
                sum(run[p][k] for p in ("setup", "scan", "selection"))
                == run["total"][k],
                "timing",
            )
    # Independent sufficient test of all constraints and of the unique winner.
    top = result.boxes[result.unique]
    for i, b in result.boxes.items():
        require(
            b.hi[0] <= LIMITS[0].cap
            and max(abs(b.lo[1]), abs(b.hi[1])) <= LIMITS[1].cap,
            ("unresolved service limit", i),
        )
        if i != result.unique:
            require(top.hi[3] < b.lo[3], ("overlap", i))
    return proposals, result, meta


def widths(boxes, refs):
    def summaries(v):
        v.sort()

        def p(k):
            j, r = divmod(k * (len(v) - 1), 100)
            return v[j] if not r else v[j] + (v[j + 1] - v[j]) * r / 100

        return {"median": p(50), "p95": p(95), "max": float(v[-1])}

    result = {}
    for k, name in enumerate(("work", "uz", "uy", "stress")):
        absolute = []
        relative = []
        for i, b in boxes.items():
            w = b.hi[k] - b.lo[k]
            ref = refs[i]
            denom = min(abs(ref.lo[k]), abs(ref.hi[k]))
            require(ref.lo[k] * ref.hi[k] > 0, "cannot report relative width")
            absolute.append(float(w))
            relative.append(float(w / denom))
        result[name] = dict(absolute=summaries(absolute), relative=summaries(relative))
    return result


def misses(box, ref):
    return [k for k in range(4) if not box.lo[k] <= ref.lo[k] <= ref.hi[k] <= box.hi[k]]


def check(folder, control=BASE):
    proposals, out, meta = local(folder)
    archive, rows = read_summary(control, "full")
    _, old = read_summary(control, "search")
    refs = [reference_box(r) for r in rows]
    gaps = []
    touched = set()
    stages = Counter()
    failures = []

    def compare(box, i, stage):
        for name, rep in (("raw", box), ("display", Bounds(*box.binary64()))):
            for k in misses(rep, refs[i]):
                failures.append([i, stage, k, name])

    for i, b in proposals.items():
        require(
            all(old[i][k] == v for k, v in packbox(b).items()),
            ("previous proposals", i),
        )
        compare(b, i, "initial")
        compare(out.boxes[i], i, "final")
        if i != out.unique:
            gaps.append((out.boxes[i].lo[3] - out.boxes[out.unique].hi[3], i))
    for v in out.visits:
        touched.add(v.cut)
        stages[v.side] += 1
        compare(v.intersect(proposals[v.cut]), v.cut, v.side)
    gap, next_id = min(gaps)
    times = {}
    for name, k in (("cpu", "cpu_ns"), ("elapsed", "wall_ns")):
        total = [r["total"][k] / 1e9 for r in meta["runs"]]
        t = statistics.median(total)
        full = (archive["setup"][k] + archive["queries"][k]) / 1e9
        times[name] = dict(
            repeats_s=total,
            median_s=t,
            full_s=full,
            full_over_median=full / t,
            stages_s={
                s: statistics.median(r[s][k] for r in meta["runs"]) / 1e9
                for s in ("setup", "scan", "selection")
            },
        )
    winner = out.boxes[out.unique]
    return dict(
        winner=out.unique,
        winning_box=packbox(winner),
        winner_display=winner.binary64(),
        gap=str(gap),
        gap_display=float(gap),
        closest_lower_id=next_id,
        cut_count=len(proposals),
        visits=sorted([s, n] for s, n in stages.items()),
        touched=len(touched),
        only_initial=len(proposals) - len(touched),
        unknown_initial=[
            i for i, b in proposals.items() if feasibility(b, LIMITS) != "feasible"
        ],
        feasible_final=len(out.boxes),
        max_rss_kib=max(r["max_rss_kib"] for r in meta["runs"]),
        original_widths=widths(proposals, refs),
        final_widths=widths(out.boxes, refs),
        full_widths=widths(dict(enumerate(refs)), refs),
        times=times,
        independent_intermediate_checks=len(out.visits),
        failures=failures,
        digests={
            ARCHIVE: sha(folder / ARCHIVE),
            RECORD: sha(folder / RECORD),
            "one-hole-full.jsonl.gz": archive["sha256"],
            "one-hole-search.jsonl.gz": sha(control / "one-hole-search.jsonl.gz"),
            "scripts/patch_check.py": sha(Path(__file__)),
        },
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--folder", type=Path, default=BASE)
    p.add_argument("--save", action="store_true")
    p.add_argument("--only-local", action="store_true")
    args = p.parse_args()
    if args.only_local:
        print("Local choice", local(args.folder)[1].unique)
        return
    result = check(args.folder)
    report = args.folder / "patch-check.json"
    if args.save:
        report.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")
    else:
        require(
            json.loads(report.read_text()) == json.loads(json.dumps(result)), "summary"
        )
    print(
        {
            k: result[k]
            for k in ("winner", "visits", "gap_display", "times", "touched", "failures")
        }
    )
    require(not result["failures"], "see patch-check.json")


if __name__ == "__main__":
    main()
