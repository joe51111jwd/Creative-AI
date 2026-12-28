"""Check the hypotheses of the clamped-grid support argument on archived inputs.

The proof is universal in the positive moduli, grid size, hole choices and tip
geometry. This reconstruction checks model selection and propagation separately
in Python. It does not parse or prove equality to Lean's sparse numerical inputs.
"""

from __future__ import annotations

import argparse
import gzip
import json
from collections import Counter
from dataclasses import replace
from hashlib import sha256
from pathlib import Path

from editbounds.examples import beam_region, cap_region
from editbounds.model import TETS, Mesh, Q, p1
from editbounds.refine import read_design
from editbounds.support import Foundation
from scripts.envelope_test import GAPS
from scripts.port_test import _designs

TABLE = (
    (0, 4, 6, 7),
    (0, 4, 5, 7),
    (0, 2, 6, 7),
    (0, 2, 3, 7),
    (0, 1, 5, 7),
    (0, 1, 3, 7),
)


def models(case, meta, records):
    if case == "port":
        m = Mesh(2, 2, 2)
        for i, (r, d) in enumerate(
            zip(records[1024:], _designs(meta["seed"] + 1, 1024), strict=True)
        ):
            if r["index"] != i or r["group"] != "cap":
                raise ValueError("port order")
            yield m, (), d, None
    elif case == "envelope":
        m = Mesh(3, 2, 2)
        for r in records:
            kind, e, num, _ = r["edit"]
            h = (
                [e]
                if kind == "remove"
                else sorted(set(GAPS) - {e})
                if kind == "add"
                else []
            )
            yield m, h, None, (e, Q(num, 256)) if num else None
    else:
        m = Mesh(**meta["mesh"])
        for r in records:
            yield m, r.get("holes", ()), read_design(r.get("design")), None


def check_steps(region, steps, known):
    held = set(known)
    for cell, k in steps:
        t = region.cells[cell].nodes
        if [j for j, v in enumerate(t) if v not in held] != [k]:
            raise ValueError("invalid propagation step")
        held.add(t[k])
    if not set(region.coordinates) <= held:
        raise ValueError("unreached vertex")
    return held


def validate(name, meta, records):
    cache = {}
    stats = Counter()
    count = 0
    for m, holes, design, changed in models(name, meta, records):
        if m not in cache:
            region = beam_region(m)
            for i, cell in enumerate(region.cells):
                if cell.nodes != tuple(m.cell(i // 6)[k] for k in TABLE[i % 6]):
                    raise ValueError("unexpected diagonal")
                el = p1([region.coordinates[v] for v in cell.nodes])
                if el.vol != Q(1, 6):
                    raise ValueError("wrong volume")
            if region.fixed != frozenset(
                (v, j) for v in region.coordinates if v < 0 for j in range(3)
            ):
                raise ValueError("unexpected fixed face")
            cache[m] = (region, {})
        region, known = cache[m]
        if len(set(i // 6 for i in holes)) != len(holes) or any(
            not 0 <= i < 6 * m.nc for i in holes
        ):
            raise ValueError("outside the one-loss rule")
        key = (tuple(holes), changed)
        if key not in known:
            t = list(region.cells)
            if changed:
                j, mu = changed
                if mu <= 0 or j in holes:
                    raise ValueError("nonpositive material")
                t[j] = replace(t[j], mu=mu, lam=mu)
            body = replace(
                region, cells=[el for j, el in enumerate(t) if j not in holes]
            )
            base = Foundation.prepare(body)
            seed = {v for v in body.coordinates if v < 0}
            check_steps(body, base.steps, seed)
            known[key] = base
        base = known[key]
        stats["grid_marks"] += len(base.steps)
        stats["elements"] += 6 * m.nc - len(holes)
        stats["holes"] += len(holes)
        if design is not None:
            patch = cap_region(m, design)
            result = base.attach(patch)
            if not result.proved:
                raise ArithmeticError("unresolved cap")
            check_steps(patch, result.steps, m.trace)
            stats["cap_marks"] += len(result.steps)
            stats["elements"] += len(patch.cells)
        count += 1
    if (
        count
        != {
            "exact": 2048,
            "points": 1024,
            "dispersed": 2048,
            "green": 2048,
            "quartic": 1024,
            "envelope": 1152,
            "port": 1024,
        }[name]
    ):
        raise ValueError("row count")
    return dict(count=count, **stats)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--folder", type=Path, default=Path("results"))
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    if TETS != TABLE:
        raise ValueError("different triangulation")
    summary = {}
    for case in (
        "exact",
        "points",
        "dispersed",
        "green",
        "quartic",
        "envelope",
        "port",
    ):
        src = args.folder / f"{case}.jsonl.gz"
        data = json.loads((args.folder / f"{case}.json").read_text())
        with gzip.open(src, "rt") as f:
            rows = list(map(json.loads, f))
        stats = validate(case, data, rows)
        print(case, stats, flush=True)
        summary[case] = {**stats, "input_sha256": sha256(src.read_bytes()).hexdigest()}
    out = args.folder / "support.json"
    if args.check:
        if summary != json.loads(out.read_text()):
            raise ValueError("different support study")
    else:
        out.write_text(json.dumps(summary, indent=2) + "\n")


if __name__ == "__main__":
    main()
