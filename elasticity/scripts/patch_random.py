"""Holdout single deletions on another beam. Every case has its own full solve.

This experiment was chosen after developing the search on a 32 x 8 x 6
beam. Each fixed seed generates a cut without replacement, and a separately
drawn side length (2, 3 or 4). It does not adaptively pick winners.
"""

from __future__ import annotations

import argparse
import gzip
import json
import random
import statistics
from collections import Counter
from fractions import Fraction
from pathlib import Path

from threadpoolctl import threadpool_limits

from editbounds.expanding import Expanding, Refinement
from editbounds.model import Mesh, Q
from editbounds.refine import Refiner
from editbounds.verified import Bounds

from .one_hole import full_record, verified
from .patch_check import BASE, misses, widths
from .patch_trials import ROOT, elapsed, now, packbox, record, require, sha
from .reference_check import fourth

SHAPE = (14, 5, 4)
BEAM = Mesh(*SHAPE)
N = 1280
SEED = 2026122828
LOG = "patch-random.jsonl.gz"
META = "patch-random-timing.json"
SUMMARY = "patch-random.json"


def stream():
    rng = random.Random(SEED)
    choices = rng.sample(range(6 * BEAM.nc), N)
    return [(i, rng.randrange(2, 5)) for i in choices]


def experiment(folder):
    folder.mkdir(exist_ok=True, parents=True)
    with threadpool_limits(limits=1):
        start = now()
        problem = Expanding.prepare(BEAM)
        first = now()
        full = Refiner(BEAM)
        second = now()
        data = dict(
            shape=SHAPE,
            seed=SEED,
            count=N,
            local_setup=elapsed(start, first),
            full_setup=elapsed(first, second),
        )
        temp = folder / (LOG + ".partial")
        with gzip.open(temp, "wt", compresslevel=6) as records:
            for j, (cut, side) in enumerate(stream()):
                a = now()
                initial = problem.coarse(cut)
                b = now()
                finer = problem.refine(cut, side)
                final = finer.intersect(initial)
                final.binary64()
                c = now()
                ref = full.solve(holes=(cut,), bits=288)
                verified(ref)
                end = now()
                row = dict(
                    step=j,
                    cut=cut,
                    side=side,
                    initial=packbox(initial),
                    trial=record(finer),
                    certified=packbox(final),
                    coarse=elapsed(a, b),
                    extra=elapsed(b, c),
                    full=full_record(cut, ref, elapsed(c, end)),
                )
                records.write(json.dumps(row, separators=(",", ":")) + "\n")
                if (j + 1) % 256 == 0:
                    print(j + 1, "/", N, flush=True)
        temp.replace(folder / LOG)
        data.update(
            sha256=sha(folder / LOG),
            sources={
                str(f.relative_to(ROOT)): sha(f)
                for f in (
                    Path(__file__),
                    ROOT / "editbounds/expanding.py",
                    ROOT / "editbounds/refine.py",
                    ROOT / "scripts/patch_check.py",
                )
            },
        )
        (folder / META).write_text(json.dumps(data, indent=2) + "\n")


def restore(raw):
    return Bounds(*(tuple(map(Q, raw[k])) for k in ("lo", "hi")))


def independent(r):
    # Recompute the reference from the global summary. The geometric
    # constant refers to the number of intact cells on this holdout beam.
    c = 90 * 16 * (6 * BEAM.nc) ** 2
    rho = Q(r["residual"])
    x, y, z = map(Q, r["center"])
    moment = Fraction(r["moment"])
    require(moment >= Fraction(1, 10**12) and rho >= 0 and r["bits"] == 288, "trial")
    a, b = map(lambda t: Q(t.numerator, t.denominator), fourth(moment))
    d = c * c * rho
    w = d * Q(11, 20)
    e = 25 * c * rho
    return Bounds((x - w, y - d, z - d, a - e), (x + w, y + d, z + d, b + e))


def check(folder, save):
    meta = json.loads((folder / META).read_text())
    require(
        meta["sha256"] == sha(folder / LOG)
        and tuple(meta["shape"]) == SHAPE
        and meta["count"] == N
        and meta["seed"] == SEED,
        "holdout",
    )
    for name, digest in meta["sources"].items():
        require(digest == sha(ROOT / name), name)
    with gzip.open(folder / LOG, "rt") as records:
        rows = [json.loads(s) for s in records]
    failures = []
    tightened = Counter()
    first, final, refs = {}, {}, {}
    for j, ((i, w), r) in enumerate(zip(stream(), rows, strict=True)):
        require(
            (j, i, w, i) == (r["step"], r["cut"], r["side"], r["full"]["i"]), "order"
        )
        first[i] = restore(r["initial"])
        final[i] = restore(r["certified"])
        step = Refinement(
            **{
                k: v
                if k in ("cut", "side")
                else tuple(map(Q, v))
                if isinstance(v, list)
                else Q(v)
                for k, v in r["trial"].items()
            }
        )
        require(
            step.cut == i and step.side == w and step.intersect(first[i]) == final[i],
            "trial",
        )
        refs[i] = independent(r["full"])
        for name, b in [("original", first[i]), ("final", final[i])]:
            for f, box in [("raw", b), ("binary64", Bounds(*b.binary64()))]:
                failures.extend([j, i, w, name, f, k] for k in misses(box, refs[i]))
        for k, pair in zip((0, 3), (step.work, step.stress), strict=True):
            if not pair[0] <= refs[i].lo[k] <= refs[i].hi[k] <= pair[1]:
                failures.append([j, i, w, "refinement", "raw", k])
            tightened[str(k)] += int(
                final[i].hi[k] - final[i].lo[k] < first[i].hi[k] - first[i].lo[k]
            )
    timing = {}
    for k in ("cpu_ns", "wall_ns"):
        setup, refsetup = meta["local_setup"][k], meta["full_setup"][k]
        stage0 = [r["coarse"][k] for r in rows]
        stage1 = [r["extra"][k] for r in rows]
        full = [r["full"][k] for r in rows]
        tall = setup + sum(stage0) + sum(stage1)
        tfull = refsetup + sum(full)
        timing[k] = dict(
            setup_s=setup / 1e9,
            control_setup_s=refsetup / 1e9,
            local_s=tall / 1e9,
            control_s=tfull / 1e9,
            full_over_local=tfull / tall,
            median_query_ms=statistics.median(
                a + b for a, b in zip(stage0, stage1, strict=True)
            )
            / 1e6,
            median_control_ms=statistics.median(full) / 1e6,
        )
    summary = dict(
        seed=SEED,
        count=N,
        distinct=len(first),
        sides=dict(Counter(str(r["side"]) for r in rows)),
        coordinates=BEAM.n,
        shape=list(SHAPE),
        initial=widths(first, refs),
        final=widths(final, refs),
        reference=widths(refs, refs),
        narrower=dict(tightened),
        times=timing,
        failures=failures,
        timing_sha256=sha(folder / META),
    )
    if save:
        (folder / SUMMARY).write_text(json.dumps(summary, indent=2) + "\n")
    else:
        require(json.loads((folder / SUMMARY).read_text()) == summary, "summary")
    print({k: summary[k] for k in ("count", "distinct", "sides", "narrower", "times")})
    print("Failures", len(failures))
    require(not failures, "inspect " + str(folder / SUMMARY))


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--folder", type=Path, default=BASE)
    ap.add_argument("--run", action="store_true")
    args = ap.parse_args()
    if args.run:
        experiment(args.folder)
    check(args.folder, args.run)


if __name__ == "__main__":
    main()
