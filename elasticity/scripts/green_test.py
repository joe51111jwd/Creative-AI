"""Mixed-site perturbations against freshly solved exact rational systems.

No online timing in this experiment is used as a speed claim. CPU times diagnose
the cost of tightening the stress enclosure. See scripts/bench_cpu.py for the
setup-inclusive comparison against a floating-point banded re-solve.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from dataclasses import asdict
import gzip
from pathlib import Path
from random import Random
from time import process_time

from threadpoolctl import threadpool_limits

from editbounds import Green, Region
from editbounds.examples import beam_probes, beam_region, cap_region, with_cap
from editbounds.experiments import (BITS, EXACT_MESH, binary_box, by_out, quantiles,
                                    save_json, save_record, widths)
from editbounds.model import ANCHOR, CAP_FORCE, OUT, Q, chain
from editbounds.reference import ExactFull, exact_misses

NAMES = ("one", "four", "four_near", "projected", "two_anchors")
SEED = 2870239


def cases(mesh, count, seed):
    gen = Random(seed)
    n = mesh.nc
    for i, (_, design) in enumerate(chain(count, seed ^ 0x3F2A7)):
        kind = ("scattered", "cluster", "mixed", "drop_cap")[i % 4]
        if kind == "cluster":
            x = gen.randrange(mesh.nx)
            first = x * mesh.ny * mesh.nz
            choices = range(first, first + mesh.ny*mesh.nz)
        else:
            choices = range(n)
        cells = gen.sample(choices, gen.randint(2, 4))
        holes = tuple(sorted(6*c + gen.randrange(6) for c in cells))
        desired = {"scattered": ANCHOR, "cluster": ANCHOR,
                   "mixed": design, "drop_cap": None}[kind]
        yield i, kind, holes, desired


def patch_for(mesh, base, kind, holes, design):
    if kind in ("scattered", "cluster"):
        return holes, None
    remove = (*holes, *range(mesh.nc*6, len(base.cells)))
    if kind == "drop_cap":
        loads = {(mesh.n//3, j): -v for j, v in enumerate(CAP_FORCE)}
        return remove, Region({}, (), loads=loads)
    return remove, cap_region(mesh, design, include_load=False)


def nearby(mesh, holes, kind):
    # Evaluate the rest of each touched cube directly. For cap replacements,
    # also evaluate the cube sharing the cap base. No full mesh traversal.
    cells = {j//6 for j in holes}
    if kind in ("mixed", "drop_cap"):
        cells.add((mesh.nx-1)*mesh.ny*mesh.nz + (mesh.ny//2)*mesh.nz + mesh.nz//2)
    return tuple(sorted({6*c+k for c in cells for k in range(6)}.difference(holes)))


def run(folder, count, seed=SEED, mesh=EXACT_MESH):
    folder.mkdir(exist_ok=True, parents=True)
    base = with_cap(mesh, ANCHOR)
    ref = ExactFull(mesh)
    prep = {}
    stores = {}
    for bins in (1, 4):
        start = process_time()
        stores[bins] = Green.prepare(base, beam_probes(mesh), bins=bins, bits=BITS)
        prep[bins] = process_time()-start
    start = process_time()
    unloaded = Green.prepare(beam_region(mesh), beam_probes(mesh), bins=4, bits=BITS)
    prep["beam"] = process_time()-start
    stats = {name: [] for name in NAMES}
    rel = {name: defaultdict(list) for name in NAMES}
    cpu = {name: [] for name in NAMES}
    misses, binary_misses, full = [], [], []
    seen = set()
    counts = Counter()
    with gzip.open(folder/"green.jsonl.gz", "wt", compresslevel=6) as log:
        for i, kind, holes, design in cases(mesh, count, seed):
            seen.add((holes, design))
            counts[kind] += 1
            remove, patch = patch_for(mesh, base, kind, holes, design)
            near = nearby(mesh, holes, kind)
            t = process_time()
            truth = ref.solve(design, holes)
            full.append(process_time()-t)
            row = dict(i=i, kind=kind, holes=holes, near=near, exact_cpu_s=full[-1],
                       design=asdict(design) if design else None,
                       truth=list(map(str, truth)), variants={})
            for name, bins, refine in zip(NAMES, (1, 4, 4, 4, 4), ((), (), near, near, near), strict=True):
                if name == "two_anchors" and design is not None:
                    # Identical query to the previous variant. Charge the same CPU work.
                    cpu[name].append(cpu["projected"][-1])
                else:
                    t = process_time()
                    if name == "two_anchors":
                        box = unloaded.evaluate(holes, refine=near, project=True)
                    else:
                        box = stores[bins].evaluate(remove, patch, refine=refine, project=name=="projected")
                    cpu[name].append(process_time()-t)
                bad = exact_misses(box, truth)
                misses.extend([i, name, OUT[j]] for j in bad)
                binary_misses.extend([i, name, OUT[j]]
                                     for j in exact_misses(binary_box(box), truth))
                stats[name].append(widths(box))
                r = widths(box)[-1]/float(truth[-1])**0.25
                rel[name][kind].append(r)
                record = dict(lo=list(map(str, box.lo)), hi=list(map(str, box.hi)))
                if name == "two_anchors":
                    row.update(record)
                else:
                    row["variants"][name] = record
                row[name+"_cpu_s"] = cpu[name][-1]
            save_record(log, row)
            if (i+1) % 128 == 0:
                print(i+1, "exact misses", len(misses), "binary64", len(binary_misses),
                      "full CPU s", round(sum(full), 1), flush=True)
    result = dict(count=count, seed=seed, mesh=asdict(mesh), bits=BITS, types=counts,
                  distinct=len(seen), setup_cpu_s=prep, full_cpu_s=sum(full),
                  variants={}, misses=misses, binary64_misses=binary_misses)
    for name in NAMES:
        result["variants"][name] = dict(
            absolute_width=by_out(stats[name]), total_cpu_s=sum(cpu[name]),
            each_cpu_s=quantiles(cpu[name]),
            relative_stress_width={k: quantiles(v) for k, v in rel[name].items()},
            below_5pct_of_truth={k: sum(r <= .05 for r in v) for k, v in rel[name].items()})
    save_json(folder/"green.json", result)
    if misses or binary_misses:
        raise AssertionError("see green.json")
    return result


def stress_order(folder):
    """Sweep the amplitude of one true load change."""
    mesh = EXACT_MESH
    base = with_cap(mesh, ANCHOR)
    g = Green.prepare(base, beam_probes(mesh), bins=1)
    rows = []
    for step in range(16):
        t = Q(1, 2**step)
        patch = Region({}, (), loads={(mesh.n//3, 0): t})
        box = g.evaluate(patch=patch)
        width = box.hi[-1]-box.lo[-1]
        rows.append(dict(step=step, amplitude=float(t), width=float(width),
                         normalized=float(width/t**3)))
    save_json(folder/"cubic.json", rows)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--folder", type=Path, default=Path("results"))
    parser.add_argument("--count", type=int, default=2048)
    args = parser.parse_args()
    with threadpool_limits(limits=1):
        run(args.folder, args.count)
        stress_order(args.folder)

