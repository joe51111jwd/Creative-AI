"""Audit every leaf of a discrete branch-and-bound problem by exact full solves."""

from __future__ import annotations

import gzip
from itertools import product
from pathlib import Path
from time import process_time

from threadpoolctl import threadpool_limits

from editbounds import Green
from editbounds.examples import beam_probes, beam_region
from editbounds.experiments import EXACT_MESH, OUT, save_json, save_record
from editbounds.family import OneOfSix
from editbounds.quick import quick_anchor
from editbounds.reference import ExactFull, exact_misses


def run(folder=Path("results"), mesh=EXACT_MESH, cells=(0, 5, 12, 29)):
    start = process_time()
    region = beam_region(mesh)
    anchor = quick_anchor(mesh)
    family = OneOfSix.prepare(anchor, cells)
    sites = sorted(
        {
            (node, j)
            for cell in cells
            for node in mesh.cell(cell)
            for j in range(3)
            if (node, j) not in region.fixed
        }
    )
    response = Green.prepare(region, beam_probes(mesh), sites=sites)
    prep = process_time() - start
    t0 = process_time()
    winner, best, cuts, leaves, rivals = family.search(response.evaluate)
    search = process_time() - t0
    report = dict(
        cells=cells,
        count=6 ** len(cells),
        branch_cuts=len(cuts),
        skipped=6 ** len(cells) - len(leaves),
        evaluated=len(leaves),
        unresolved=list(rivals),
        winner=winner,
        best_compliance=float(best.hi[0]),
        prep_cpu_s=prep,
        search_cpu_s=search,
        mistakes=[],
        false_prunes=[],
        floor_misses=[],
        proof=[
            dict(prefix=p, lower=str(low), incumbent=q, upper=str(u))
            for p, (low, q, u) in cuts.items()
        ],
    )
    ref = ExactFull(mesh)
    minimum, exact_winner = None, None
    full_cpu = 0
    exact_seen = {}
    with gzip.open(folder / "family.jsonl.gz", "wt", compresslevel=5) as out:
        for i, p in enumerate(product(range(6), repeat=len(cells))):
            holes = tuple(6 * j + k for j, k in zip(cells, p, strict=True))
            before = process_time()
            y = ref.solve(holes=holes)
            full_cpu += process_time() - before
            exact_seen[p] = y[0]
            if minimum is None or y[0] < minimum:
                minimum, exact_winner = y[0], p
            cover = [p[:k] for k in range(len(p) + 1) if p[:k] in cuts]
            if len(cover) + int(p in leaves) != 1:
                raise RuntimeError("inconsistent search tree")
            extras = {}
            if p in leaves:
                box = leaves[p]
                report["mistakes"].extend([i, OUT[j]] for j in exact_misses(box, y))
                extras = dict(lo=list(map(str, box.lo)), hi=list(map(str, box.hi)))
            else:
                lower, previous, upper = cuts[cover[0]]
                if lower > y[0]:
                    report["floor_misses"].append(i)
                if y[0] < upper or upper != leaves[previous].hi[0]:
                    report["false_prunes"].append(i)
                extras = dict(cut=cover[0])
            save_record(
                out, dict(i=i, choice=p, holes=holes, truth=list(map(str, y)), **extras)
            )
    report.update(
        exact_cpu_s=full_cpu,
        exact_winner=exact_winner,
        all_minimizers=[p for p, v in exact_seen.items() if v == minimum],
        next_gap=float(min(v for v in exact_seen.values() if v > minimum) - minimum),
        exact_C=str(minimum),
        optimum_verified=exact_seen[winner] == minimum,
    )
    save_json(folder / "family.json", report)
    print({k: v for k, v in report.items() if k not in ["exact_C", "proof"]})
    if (
        report["mistakes"]
        or report["false_prunes"]
        or report["floor_misses"]
        or not report["optimum_verified"]
    ):
        raise RuntimeError("invalid screening result")


if __name__ == "__main__":
    with threadpool_limits(limits=1):
        run()
