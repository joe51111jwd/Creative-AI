"""Independent aggregation of the one-hole trials and search archives.

No imports from the production search, ranking, solver, or model. The archived
residuals are tested for arithmetic consistency. The independent estimates come
solely from the two cut_search_{all,direct} trial generators.
"""

from __future__ import annotations

import argparse
import json
from collections import Counter, defaultdict
from hashlib import sha256
from pathlib import Path

from .cut_search_all import (
    ALL,
    COUNT,
    HERE,
    PATHS,
    SHAPE,
    STABILITY,
    VM,
    D,
    N,
    Q,
    enclose,
    item,
    require,
    vertices,
)
from .cut_search_direct import DIRECT, choose, read
from .cut_search_time import TIP, WORK, rank
from .large_edges import (
    BITS,
    RESULTS,
    Grid,
    column_constants,
    compare,
    inspect,
    root4,
)
from .large_edges_lattice import trial

REPORT = "cut_search.json"
METHODS = ("full", "search")


def digest(file):
    return sha256(file.read_bytes()).hexdigest()


def compact(box):
    return [[str(lo), str(hi)] for lo, hi in box]


def nested(x, b):
    return all(
        c <= a <= d and c <= z <= d and a <= z for (a, z), (c, d) in zip(x, b, strict=True)
    )


def allowed(box):
    return box[0][1] <= WORK and box[1][0] >= -TIP and box[1][1] <= TIP


def decode(row):
    iv = tuple(zip(map(Q, row["lo"]), map(Q, row["hi"]), strict=True))
    require(len(iv) == 4 and all(a <= b for a, b in iv), "interval order")
    return iv


def source(name):
    root = RESULTS / ("one-hole-" + name)
    stats = json.loads(root.with_suffix(".json").read_text())
    file = root.with_suffix(".jsonl.gz")
    require(
        stats["count"] == COUNT
        and stats["bits"] == 288
        and tuple(stats["mesh"]) == SHAPE
        and Q(stats["work_limit"]) == WORK
        and Q(stats["absolute_tip_limit"]) == TIP
        and stats["sha256"] == digest(file),
        "model, thresholds or file digest",
    )
    rows = read(file)
    if name == "full":
        for k in ("cpu_ns", "wall_ns"):
            require(sum(r[k] for r in rows) == stats["queries"][k], "sum of solve times")
    return rows, stats


def report_id(i):
    pts = vertices(i)
    return {
        "id": i,
        "cube": i // 6,
        "position": i % 6,
        "corner": list(pts[0]),
        "vertices": list(map(list, pts)),
    }


def interval(center, moment, rho, c, g, bits):
    a, b = root4(moment, bits)
    require(0 <= a <= b and a**4 <= moment <= b**4, "fourth-root bracket")
    err = c * c * rho
    vm = g * c * rho
    j, p, q = map(Q, center)
    return (
        (j - Q(11, 20) * err, j + Q(11, 20) * err),
        (p - err, p + err),
        (q - err, q + err),
        (a - vm, b + vm),
    )


def archived(i, rec):
    require(
        rec["i"] == i
        and rec["bits"] == 288
        and rec["steps"] > 0
        and rec["cpu_ns"] > 0
        and rec["wall_ns"] > 0,
        "control identifier, timing, or precision",
    )
    tight, m, r = trial(item(i), rec, {"stability": STABILITY, "vm": VM})
    raw = interval(
        rec["center"], Q(rec["moment"]), Q(rec["residual"]), 90 * COUNT**2 * 16, 25, 384
    )
    require(nested(tight, raw) and allowed(raw), "control bounds or feasibility")
    return raw, m, r


def selective(rows, meta):
    """A posteriori separation and cutoff check independent of optimizer implementation."""
    intact = decode(meta["intact"])
    boxes = list(map(decode, rows))
    require(allowed(intact), "intact")
    for (lo, hi), cap in ((intact[0], WORK), ((-intact[1][1], -intact[1][0]), TIP)):
        require(
            cap <= Q(101, 100) * lo and Q(101, 100) * hi < cap + Q(1, 100000),
            "limit calibration",
        )
    order = sorted(range(COUNT), key=lambda i: boxes[i][-1][0])
    unknown = [i for i, b in enumerate(boxes) if not allowed(b)]
    for i, b in enumerate(boxes):
        require(
            b[0][0] <= WORK and b[1][1] >= -TIP and b[1][0] <= TIP,
            "unexpected constraint exclusion",
        )
    effective = boxes.copy()
    resolved = []
    for i in order:
        if "fresh" in rows[i]:
            require("reject" not in rows[i], "simultaneous accept and reject")
            resolved.append(i)
            effective[i] = archived(i, rows[i]["fresh"])[0]
            require(nested(effective[i], boxes[i]), "fresh interval outside proposal")
        else:
            require(rows[i]["reject"] == "objective", "wrong rejection")
    n = len(resolved)
    winner = min(range(COUNT), key=lambda i: effective[i][3][1])
    bound = effective[winner][3][1]
    required = [i for i in order if boxes[i][3][0] <= bound]
    gap = min(b[3][0] for i, b in enumerate(effective) if i != winner) - bound
    require(
        winner == meta["winner"]
        and meta["choices"] == [winner]
        and resolved == required == meta["refinement_order"]
        and n == meta["calls"]
        and meta["skipped"] == {"objective": COUNT - n, "constraints": 0}
        and gap > 0
        and all(map(allowed, effective)),
        "search cutoff, feasibility, or separation",
    )
    return (
        boxes,
        intact,
        {
            "winner": winner,
            "calls": n,
            "objective_skips": COUNT - n,
            "gap_lower": str(gap),
            "unknown": unknown,
            "work_straddles": [i for i, b in enumerate(boxes) if b[0][0] <= WORK < b[0][1]],
            "absolute_tip_straddles": [
                i for i, b in enumerate(boxes) if max(map(abs, b[1])) > TIP
            ],
            "last_refined": resolved[-1],
            "first_rejected": order[n],
        },
    )


def direct_audit(records, boxes, search, proposals, intact):
    selected = choose(boxes, search)
    require([row["i"] for row in records] == list(selected), "direct sample")
    items = list(map(item, selected))
    _, features = inspect("dispersed", N, items, column_constants())
    bounds = {}
    count = 0
    for rec, entry, feat in zip(records, items, features, strict=True):
        i = entry["i"]
        require(
            rec["selection"] == selected[i]
            and rec["steps"] > 0
            and rec["bits"] == BITS
            and rec["stability"] == feat["stability"]
            and rec["vm"] == VM
            and rec["dofs"] == N
            and rec["elements"] == COUNT - (i != -1)
            and rec["matrix_scale"] == 60
            and rec["stress_scale"] == 2
            and rec["rho_numerator"] > 0
            and Q(rec["load_l1"]) == Q(11, 20),
            "direct trial metadata",
        )
        rho = Q(rec["rho_numerator"], 60 << BITS)
        box = interval(rec["center"], Q(rec["moment"]), rho, feat["stability"], VM, 448)
        require(allowed(box), "direct feasibility")
        bounds[i] = box
        if i == -1:
            require(nested(box, intact), "intact discrepancy")
        else:
            require(
                nested(box, boxes[i]) and nested(box, proposals[i]), "direct enclosure mismatch"
            )
            if "fresh" in search[i]:
                compare(entry, search[i]["fresh"], feat, rec)
                count += 1
    winners = sorted((i for i in selected if i != -1), key=lambda i: bounds[i][3][0])
    first, second = winners[:2]
    require(bounds[first][3][1] < bounds[second][3][0], "direct rank")
    return (
        bounds,
        features,
        {
            "cut_ids": list(selected)[:-1],
            "intact": True,
            "fresh_repeats": count,
            "equations": sum(r["dofs"] for r in records),
            "active_tetrahedra": sum(r["elements"] for r in records),
            "max_residual": str(Q(max(r["rho_numerator"] for r in records), 60 << BITS)),
            "first": first,
            "second": second,
            "first_interval": compact(bounds[first]),
            "second_interval": compact(bounds[second]),
            "gap_lower": str(bounds[second][3][0] - bounds[first][3][1]),
        },
    )


def aliases(keys):
    groups = defaultdict(list)
    for i, k in enumerate(keys):
        groups[k].append(i)
    twins = [v for v in groups.values() if len(v) > 1]
    require(twins == [[j, j + 2] for j in range(3, 288, 6)], "unexpected repeated systems")
    return len(twins)


def distinct_systems():
    """Count equal free stiffness deletions and verify matching stress maps."""
    grid = Grid(N)

    def term(i, stress=False):
        idx, e = grid.beam[i]
        rows = e.stress if stress else e.stiffness
        return (
            e.eden if stress else e.den,
            tuple(
                sorted(
                    (j if stress else idx[j], idx[k], a)
                    for j, row in enumerate(rows)
                    if stress or idx[j] >= 0
                    for k, a in row
                    if idx[k] >= 0
                )
            ),
        )

    pairs = aliases(term(i) for i in range(COUNT))
    for k in range(3, 288, 6):
        require(term(k, True) == term(k + 2, True), "aliased cut has different stress")
    return COUNT - pairs


def extremes(iv, intact):
    aw = [b[0] for b in iv]
    at = [(-b[1][1], -b[1][0]) for b in iv]
    require(min(p[0] for p in at) > 0, "signed tip position")
    out = {}
    for label, bound in (("work", aw), ("absolute_tip", at)):
        i = max(range(COUNT), key=lambda i: bound[i][0])
        require(
            max(b for j, (a, b) in enumerate(bound) if j != i) < bound[i][0],
            "unresolved extreme",
        )
        out["largest_" + label] = {"id": i, "interval": list(map(str, bound[i]))}
    below = sum(b[3][1] < intact[3][0] for b in iv)
    above = sum(b[3][0] > intact[3][1] for b in iv)
    out["stress_vs_intact"] = {"below": below, "above": above, "overlap": COUNT - below - above}
    return out


def collect(folder, preliminary=False):
    inputs = [
        RESULTS / f"one-hole-{label}.{ext}"
        for label in (["search"] if preliminary else METHODS)
        for ext in ("json", "jsonl.gz")
    ] + [folder / ALL, folder / DIRECT]

    def hashes():
        return {file.name: digest(file) for file in inputs}

    sources = hashes()
    search, meta = source("search")
    proposals, intact, stats = selective(search, meta)
    dense = read(folder / ALL)
    boxes = list(map(enclose, dense))
    dense_result = rank(boxes)
    require(dense_result["first"] == stats["winner"], "search vs independent enumeration")
    records = read(folder / DIRECT, check=False)
    independent, features, dstats = direct_audit(records, boxes, search, proposals, intact)
    first, second = dense_result["first"], dense_result["second"]
    require((dstats["first"], dstats["second"]) == (first, second), "independent top two")
    require(
        all(
            max(a, c) <= min(b, d)
            for box, prop in zip(boxes, proposals, strict=True)
            for (a, b), (c, d) in zip(box, prop, strict=True)
        ),
        "disjoint independent and Taylor intervals",
    )
    result = {
        "input_sha256": sources,
        "selective": stats,
        "direct": dstats,
        "geometry": [{**report_id(i), "path": PATHS[i % 6]} for i in (first, second)],
        "all": {
            **dense_result,
            **extremes(boxes, independent[-1]),
            "width_max": [str(max(box[j][1] - box[j][0] for box in boxes)) for j in range(4)],
            "residual_max": str(Q(max(r["rho60"] for r in dense), 60 * D)),
            "clamp_pairs": aliases(row["sha256"] for row in dense),
            "distinct_systems": distinct_systems(),
        },
    }
    if not preliminary:
        control, control_meta = source("full")
        full = []
        residues = Counter()
        copies = 0

        def signature(r):
            return (tuple(r["center"]), r["moment"], r["residual"], r["steps"], r["bits"])

        for i, r in enumerate(control):
            b, m, x = archived(i, r)
            residues[f"{x} mod {m}"] += 1
            require(
                nested(b, proposals[i]) and nested(b, boxes[i]), ("control outside bounds", i)
            )
            require(intact[0][1] < b[0][0], ("unexpected work decrease", i))
            if "fresh" in search[i]:
                require(signature(search[i]["fresh"]) == signature(r), "refinement discrepancy")
                copies += 1
            full.append(b)
        require(copies == meta["calls"], "refinement coverage")
        for rec, feature in zip(records, features, strict=True):
            i = rec["i"]
            if i != -1:
                compare(item(i), control[i], feature, rec)
        ranking = rank(full)
        require((ranking["first"], ranking["second"]) == (first, second), "full top two")
        more = extremes(full, independent[-1])
        for key in ("largest_work", "largest_absolute_tip"):
            require(more[key]["id"] == result["all"][key]["id"], "boundary extrema")
        result["full"] = {
            **ranking,
            **more,
            "tested_output_pairs": COUNT * 4,
            "repeated_trials": copies,
            "residual_remainders": dict(residues),
            "clamp_pairs": aliases(signature(r) for r in control),
            "work_increased": len(full),
            "queries": control_meta["queries"],
        }
    require(hashes() == sources, "source changed during comparison")
    return result


def published(report):
    """Optional check of the human-facing winner data against reconstructed intervals."""
    data = json.loads((RESULTS / "one-hole.json").read_text())
    ids = [x["id"] for x in report["geometry"]]
    full = report["full"]
    selected = report["selective"]
    require(
        data["count"] == COUNT
        and data["winner"] == report_id(ids[0])
        and data["runner_up"] == report_id(ids[1])
        and data["full_solves"] == selected["calls"]
        and data["skipped"] == {"constraints": 0, "objective": selected["objective_skips"]}
        and data["search_gap_lower"] == selected["gap_lower"]
        and data["objective_gap_lower"] == full["gap_lower"]
        and data["max_work_upper"] == full["largest_work"]["interval"][1]
        and data["max_tip_upper"] == full["largest_absolute_tip"]["interval"][1]
        and Q(data["work_limit"]) == WORK
        and Q(data["absolute_tip_limit"]) == TIP
        and data["unresolved_at_start"] == selected["unknown"]
        and data["identical_repeats"] == full["repeated_trials"]
        and not data["repeat_differences"]
        and not data["binary64_failures"]
        and not data["method_failures"],
        "published aggregate mismatch",
    )
    for file, h in report["input_sha256"].items():
        if file.startswith("one-hole-"):
            require(data["digests"][file] == h, "publication digest")
    truth, stats = source("full")
    search = json.loads((RESULTS / "one-hole-search.json").read_text())
    initial = decode(search["intact"])
    b = archived(ids[0], truth[ids[0]])[0]
    runner = archived(ids[1], truth[ids[1]])[0]
    for name, box in (("before", initial), ("winner_values", b), ("runner_up_values", runner)):
        require(decode(data[name]) == box, "published interval endpoints")
        display = [
            tuple(Q(*x.as_integer_ratio()) for x in pair)
            for pair in zip(*data[name]["display"], strict=True)
        ]
        require(nested(box, display), "published binary64 interval")
    require(
        Q(data["stress_reduction_lower"]) == 1 - b[3][1] / initial[3][0]
        and Q(data["work_increase_upper"]) == b[0][1] / initial[0][0] - 1,
        "relative effects",
    )
    for k, name in (("cpu_ns", "cpu"), ("wall_ns", "elapsed")):
        t = data["times"][name]
        ctrl = (stats["setup"][k] + stats["queries"][k]) / 1e9
        selective_time = search["total"][k] / 1e9
        require(
            t["control_s"] == ctrl
            and t["search_s"] == selective_time
            and t["all_local_s"] == (search["setup"][k] + search["scan"][k]) / 1e9
            and t["speedup"] == ctrl / selective_time,
            "time report",
        )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--folder", type=Path, default=HERE)
    p.add_argument(
        "--published", action="store_true", help="also verify the final one-hole.json"
    )
    mode = p.add_mutually_exclusive_group()
    mode.add_argument("--record", action="store_true")
    mode.add_argument("--check", action="store_true")
    mode.add_argument(
        "--preliminary", action="store_true", help="before exhaustive control is available"
    )
    args = p.parse_args()
    out = collect(args.folder, args.preliminary)
    if args.published:
        require(not args.preliminary, "full analysis required")
        published(out)
    file = args.folder / REPORT
    if args.record:
        with file.open("x") as stream:
            stream.write(json.dumps(out, indent=2) + "\n")
    elif not args.preliminary:
        require(json.loads(file.read_text()) == out, "changed summary")
    print(
        "verified",
        out["all"]["feasible"],
        "cases, top IDs",
        out["all"]["first"],
        out["all"]["second"],
    )
    if not args.preliminary:
        print("control", out["full"]["tested_output_pairs"], "intervals checked")


if __name__ == "__main__":
    main()
