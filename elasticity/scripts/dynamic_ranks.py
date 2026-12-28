"""Regression checks for 96 two-tetrahedron P1 anchors and 288 relative edits.

Supports are homogeneous scalar constraints. The upper cell is dropped, moved
with the same vertex names and supports, or replaced with a fresh private node.
All three cases include signed loads and observations on the surviving trace.
Every fourth family is unloaded. Shear is positive and lambda ranges from
-0.6 to 100 times shear. The lower cell never changes.

An independent rational assembly checks rank and all finite outputs of
nonsingular models, including outward binary64 export. A second check compares
condensed and whole-model RationalExterior results, including compatibility,
nullity and unbounded observations. Those two rank paths share implementation.
Green requires a nonsingular anchor. Port uses shuffled coordinate restrictions.
This finite regression set does not cover all geometries or general transfers.

Run python -m scripts.dynamic_ranks --check to regenerate and check the record.
"""

from __future__ import annotations

import argparse
import json
from collections import Counter
from fractions import Fraction as F
from hashlib import sha256
from itertools import product
from pathlib import Path
from random import Random

from threadpoolctl import threadpool_limits

from audit.general_check import contains, full
from audit.oracle import require
from editbounds import Exterior, Green, Region, Tet, Uncertified
from editbounds.model import QM
from editbounds.port import Edit, Port
from editbounds.singular import NoEquilibrium, RationalExterior

SEED, ANCHORS = 218343, 96
TRACE = (0, 1, 2)
CORE, UPPER = (*TRACE, 3), (*TRACE, 4)
EDITS = ("drop", "move", "replace")
XYZ = {
    0: (0, 0, 0),
    1: (1, 0, 0),
    2: (0, 1, 0),
    3: (F(1, 3), F(1, 5), -1),
    4: (F(1, 5), F(1, 4), 1),
}


def material(rng, nodes):
    mu = F(rng.randint(1, 9), rng.randint(1, 5))
    return Tet(nodes, mu, mu * rng.choice([F(-3, 5), F(1, 7), F(4), F(0), F(100)]))


def restraints(rng, nodes):
    return {d for d in product(nodes, range(3)) if rng.random() < 0.53}


def row(rng, nodes, zero=False):
    return {
        d: F(0) if zero else F(rng.randint(-7, 7), rng.randint(1, 5))
        for d in product(nodes, range(3))
    }


def plus(a, b, sign=1):
    return {d: a.get(d, 0) + sign * b.get(d, 0) for d in set(a) | set(b)}


def combine(a, b):
    return Region(
        {**a.coordinates, **b.coordinates},
        [*a.cells, *b.cells],
        a.fixed | b.fixed,
        plus(a.loads, b.loads),
    )


def fixtures(rng, zero):
    fixed = restraints(rng, CORE)
    shared = {d for d in fixed if d[0] in TRACE}
    old_fixed = shared | restraints(rng, [4])
    bottom = Region(XYZ, [material(rng, CORE)], fixed, row(rng, CORE, zero))
    old = Region(XYZ, [material(rng, UPPER)], old_fixed, row(rng, UPPER, zero))
    probe = row(rng, CORE)
    edits = []
    for kind in EDITS:
        if kind == "drop":
            nodes = TRACE
            patch = Region({}, (), loads=row(rng, TRACE, zero))
        else:
            node = 4 if kind == "move" else 5
            nodes = (*TRACE, node)
            tip = (
                F(rng.randint(-8, 8), 5),
                F(rng.randint(-8, 8), 7),
                F(rng.choice([1, 3, 8, 500]), 32),
            )
            supports = old_fixed if kind == "move" else shared | restraints(rng, [node])
            patch = Region(
                {**XYZ, node: tip}, [material(rng, nodes)], supports, row(rng, nodes, zero)
            )
        local = row(rng, nodes)
        ordered = [d for d in product(nodes, range(3)) if d not in shared | patch.fixed]
        rng.shuffle(ordered)
        edits.append((kind, patch, local, ordered))
    return bottom, old, probe, edits


def encode(region):
    return (
        sorted(region.coordinates.items()),
        [(tet.nodes, tet.mu, tet.lam) for tet in region.cells],
        sorted(region.fixed),
        sorted(region.loads.items()),
    )


def exact(evaluate, *args):
    try:
        return evaluate(*args)
    except NoEquilibrium as exc:
        require(exc.defect != 0, "missing incompatibility witness")
        return None


def whole(model, observations):
    return RationalExterior.prepare(model, [], observations).evaluate(Region({}, ()))


def check_box(totals, name, truth, evaluate, *args, **kwargs):
    try:
        box = evaluate(*args, **kwargs)
    except Uncertified:
        require(truth is None, f"{name} refused a nonsingular case")
        totals[name]["rejected_singular"] += 1
        return
    require(truth is not None, f"{name} returned a box for a singular case")
    contains(box, truth)
    totals[name]["contained"] += 1


def port_box(port, patch, local, ordered):
    # A dropped patch retains trace coordinates, even with no local cells.
    # Forces and observation coefficients on held coordinates do no work.
    trace = port.trace_dofs
    transfer = QM(len(trace), len(ordered), [int(f == d) for f in trace for d in ordered])
    free_load = {d: x for d, x in patch.loads.items() if d in ordered}
    free_row = {d: x for d, x in local.items() if d in ordered}
    filtered = Region(patch.coordinates, patch.cells, patch.fixed, free_load)
    edit = Edit.from_region(filtered, ordered, transfer, [{}, free_row])
    return port.evaluate(edit).box()


def run():
    rng = Random(SEED)
    digest = sha256()
    totals = {name: Counter() for name in ("Exterior", "Port", "Green", "projected", "refined")}
    classes = ("nonsingular", "compatible_singular", "incompatible")
    indices = {kind: {label: [] for label in classes} for kind in EDITS}
    unavailable = []
    for i in range(ANCHORS):
        bottom, old, probe, edits = fixtures(rng, i % 4 == 0)
        base = combine(bottom, old)
        exterior = Exterior.prepare(bottom, TRACE, [probe])
        ranked = RationalExterior.prepare(bottom, TRACE, [probe])
        port = Port(RationalExterior.prepare(bottom, TRACE, [probe, {}]))
        sites = [d for d in product(reversed(UPPER), [2, 0, 1]) if d not in base.fixed]
        anchor = full([bottom, old], [probe])
        try:
            g = Green.prepare(base, [probe], sites=sites, bins=2 if i % 2 else 1)
        except Uncertified:
            require(anchor is None, f"nonsingular anchor {i} refused")
            unavailable.append(i)
            g = None
        else:
            require(anchor is not None, f"singular anchor {i} accepted")
            contains(g.evaluate(), anchor)

        for kind, patch, local, ordered in edits:
            record = (
                i,
                kind,
                encode(bottom),
                encode(old),
                sorted(probe.items()),
                encode(patch),
                sorted(local.items()),
                ordered,
            )
            digest.update(json.dumps(record, default=str, separators=(",", ":")).encode())
            truth = full([bottom, patch], [probe, local])
            result = exact(ranked.evaluate, patch, [local])
            direct = exact(whole, combine(bottom, patch), [probe, local])
            require(result == direct, f"condensed rank mismatch for {i} {kind}")
            if truth is None:
                label = "incompatible" if result is None else "compatible_singular"
                require(result is None or result.nullity > 0, "missing null mode")
            else:
                label = "nonsingular"
                require(result is not None and result.nullity == 0, "unexpected null mode")
                contains(result.box(), truth)
            indices[kind][label].append(i)
            check_box(totals, "Exterior", truth, exterior.evaluate, patch, [local])
            check_box(totals, "Port", truth, port_box, port, patch, local, ordered)
            if g is None:
                continue
            # Green takes increments and needs explicit cancellation on a
            # retired apex. Exterior instead takes the new patch load alone.
            increment = Region(
                patch.coordinates, patch.cells, patch.fixed, plus(patch.loads, old.loads, -1)
            )
            for name, projected, near in (
                ("Green", False, ()),
                ("projected", True, ()),
                ("refined", True, (0,)),
            ):
                check_box(
                    totals,
                    name,
                    truth,
                    g.evaluate,
                    [1],
                    increment,
                    extra=[local],
                    project=projected,
                    refine=near,
                )
    return {
        "seed": SEED,
        "anchors": ANCHORS,
        "cases": ANCHORS * len(EDITS),
        "inputs_sha256": digest.hexdigest(),
        "singular_anchor_ids_excluded_from_green": unavailable,
        "rank": {label: sum(len(indices[k][label]) for k in EDITS) for label in classes},
        "checks": totals,
        "anchor_ids_by_edit_and_rank": indices,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--output", type=Path, default=Path("results/dynamic-ranks.json"))
    args = parser.parse_args()
    with threadpool_limits(limits=1):
        result = run()
    if args.check:
        require(result == json.loads(args.output.read_text()), "dynamic rank record changed")
    else:
        with args.output.open("x") as stream:
            json.dump(result, stream, indent=2)
            stream.write("\n")
    print(result["rank"], result["checks"])


if __name__ == "__main__":
    main()
