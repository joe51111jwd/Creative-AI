"""Validate both fast paths against archived and fresh full-system references.

Generate the case files before timing. The two fast methods have different
preprocessing. They are checked here against both previously certified boxes
and either a full rational solution or a new full residual certificate.
"""
from __future__ import annotations

import argparse
from collections import Counter
from dataclasses import asdict
import gzip
import json
from pathlib import Path

from threadpoolctl import threadpool_limits

from editbounds.binary import rational
from editbounds.experiments import (BITS, COUNT, EXACT_MESH, OUT, SEED, SIZES, binary_box,
                                    by_out, save_json, save_record, scaled_widths, widths)
from editbounds.fast import FastCache
from editbounds.model import ANCHOR, Q, chain
from editbounds.patch import Ledger, dispersed_chain, template
from editbounds.quick import QuickCache, quick_anchor
from editbounds.reference import exact_misses
from editbounds.refine import Refiner
from editbounds.verified import Bounds


def query_stream(name, mesh, count=COUNT):
    if name in ("quick", "fast"):
        for _, design in chain(count, SEED):
            yield (design,), (design, ())
        return
    active = {}
    for cell, k in dispersed_chain(mesh, count, SEED+1):
        if k is None:
            del active[cell]
        else:
            active[cell] = 6*cell+k
        yield (cell, k), (None, tuple(sorted(active.values())))


def prepare(name, mesh):
    if name == "quick":
        return QuickCache.prepare(mesh, BITS).evaluate
    if name == "fast":
        return FastCache.prepare(mesh, BITS).fixed
    if name == "ledger":
        template.cache_clear()
        return Ledger(quick_anchor(mesh, BITS)).set_cell
    raise ValueError(name)


def read(folder, name, count=COUNT):
    with gzip.open(folder/f"{name}.jsonl.gz", "rt") as f:
        items = [json.loads(line) for line in f]
    if [r["i"] for r in items] != list(range(count)):
        raise ValueError(f"missing or reordered cases in {name}")
    return items


def box_at(item):
    return Bounds(tuple(map(Q,item["lo"])), tuple(map(Q,item["hi"])))


def audit(folder, name, mesh, validate):
    base_name = "dispersed" if name == "ledger" else "cap"
    source = read(folder, f"{base_name}-{mesh.n}")
    full = None
    if mesh == EXACT_MESH:
        truth = read(folder, "dispersed" if name=="ledger" else "exact")
    elif validate:
        full = Refiner(mesh)
    evaluate = prepare(name,mesh)
    sums = Counter()
    failed, non_nested, binary_failed, pruning = [], [], [], []
    allwidth, scaled, gap = [], [], []
    meta = {}
    if name == "quick":
        quick = evaluate.__self__
        meta = dict(refinement_steps=quick.steps, exponent=quick.exponent,
                    assumed_radius=str(quick.radius))
    if mesh == EXACT_MESH and name != "ledger":
        best = evaluate(ANCHOR)
        bestC = Q(json.loads((folder/"exact.json").read_text())["anchor_truth"][0])
        limit = Q(json.loads((folder/"exact.json").read_text())["stress_limit"])
        # A looser stress upper endpoint can straddle the original design limit.
        # Use its own upper endpoint for this independent screening demonstration.
        limit = max(limit,best.hi[-1])
        meta["stress_limit"] = str(limit)
    path = folder/f"{name}-{mesh.n}.jsonl.gz"
    with gzip.open(path, "wt", compresslevel=5) as out:
        for i, ((q,(design,holes)), item) in enumerate(zip(query_stream(name,mesh), source, strict=True)):
            desc = asdict(design) if design else None
            if desc:
                desc['fins'] = list(desc['fins'])
            if item["design"] != desc or item["holes"] != list(holes):
                raise RuntimeError("case mismatch")
            box = evaluate(*q)
            display = binary_box(box)
            original = box_at(item)
            if original.binary64() != (tuple(item["double_lo"]),tuple(item["double_hi"])):
                raise RuntimeError("original binary export differs")
            nested = [j for j in range(4) if not
                      (box.lo[j] <= original.lo[j] <= original.hi[j] <= box.hi[j])]
            non_nested.extend([i,OUT[j]] for j in nested)
            if any(l > a or b > h for l,a,b,h in zip(display.lo,box.lo,box.hi,display.hi,strict=True)):
                raise RuntimeError("inward binary rounding")
            extra = {}
            if mesh == EXACT_MESH:
                x = truth[i]
                if x.get("design") != desc or x.get("holes",[]) != list(holes):
                    raise RuntimeError("wrong exact reference")
                target = tuple(map(Q,x["truth"]))
                bad = exact_misses(box,target)
                bad_display = exact_misses(display,target)
                if name != "ledger":
                    if box.discard(best, stress_limit=limit):
                        verdict = "stress" if box.lo[-1] > limit else "objective"
                        if target[-1] <= limit**4 and target[0] < bestC:
                            pruning.append(i)
                    elif box.hi[-1] <= limit and box.hi[0] < best.lo[0]:
                        verdict = "update"
                        best, bestC = box, target[0]
                        meta["best_id"] = i
                        meta["best_compliance"] = str(bestC)
                    else:
                        verdict = "retain"
                    extra["verdict"] = verdict
                    sums[verdict] += 1
            elif full is not None:
                witness = full.solve(design,holes)
                bad = witness.failures(box)
                bad_display = witness.failures(display)
                extra.update(residual=str(witness.residual), steps=witness.steps)
            else:
                bad, bad_display = nested, nested
            failed.extend([i,OUT[j]] for j in bad)
            binary_failed.extend([i,OUT[j]] for j in bad_display)
            approx = item["dpbsv"]
            distances = [float(max(Q(0), l-rational(y), rational(y)-h))
                         for y,l,h in zip(approx,display.lo,display.hi,strict=True)]
            outside = [j for j,x in enumerate(distances) if x>0]
            gap.append(distances)
            allwidth.append(widths(box))
            scaled.append(scaled_widths(box))
            save_record(out, dict(i=i, design=desc, holes=holes,
                                  lo=list(map(str,box.lo)),hi=list(map(str,box.hi)),
                                  outside=outside, not_nested=nested, failures=bad,
                                  binary_failures=bad_display, **extra))
            if (i+1)%512 == 0:
                print(name, mesh.n, i+1, "failures",len(failed),
                      "non-nested",len(non_nested),flush=True)
    return dict(name=name, mesh=asdict(mesh), count=len(source), path=path.name,
                check="exact" if mesh == EXACT_MESH else "residual" if full is not None else "nested",
                absolute_width=by_out(allwidth), scaled_width=by_out(scaled),
                dpbsv_distance=by_out(gap), dpbsv_outside=dict(zip(
                    OUT,[sum(x>0 for x in v) for v in zip(*gap)],strict=True)),
                failures=failed,binary_failures=binary_failed,not_nested=non_nested,
                screening=sums,false_prunes=pruning,**meta)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--folder",type=Path,default=Path("results"))
    p.add_argument("--only",choices=["quick","ledger","fast"])
    p.add_argument("--nested-only",action="store_true")
    a=p.parse_args()
    choices = [a.only] if a.only else ["quick","ledger","fast"]
    with threadpool_limits(limits=1):
        for name in choices:
            data=[]
            for mesh in SIZES:
                # FastCache and Cache use the same global high precision data.
                # Directly prove containment of the stricter archived certificate.
                data.append(audit(a.folder,name,mesh,not a.nested_only and name!="fast"))
                save_json(a.folder/f"audit-{name}.json", data)
            if any(r["failures"] or r["binary_failures"] or r["false_prunes"] for r in data):
                raise RuntimeError("see per-path records for failures")


if __name__ == "__main__":
    main()

