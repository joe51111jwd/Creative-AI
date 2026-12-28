"""Independently re-create the complete Pointwise Lean input text.

No generated Lean files, archived nodal vectors or expected batch hashes enter
source construction. The archive supplies the candidate boxes to certify.
"""

from __future__ import annotations

import argparse
import gzip
import json
import os
from fractions import Fraction as F
from hashlib import sha256
from itertools import islice, product
from math import gcd, inf, lcm, nextafter
from pathlib import Path
from resource import RUSAGE_SELF, getrusage
from time import perf_counter_ns, process_time_ns

import flint

from .point_audit import (
    ROOT,
    TIP,
    TOTAL,
    P,
    R,
    beam,
    build,
    designs,
    digest,
    interpolate,
    locate,
    outward,
    require,
    solve,
)

AXIOMS = ["propext", "Classical.choice", "Quot.sound"]
HEAD = """import LocalEdit.Pointwise
import LocalEdit.ReadData
open LocalEdit.Witness LocalEdit.Replay LocalEdit.Pointwise
set_option maxRecDepth 65536
set_option maxHeartbeats 64000000
"""
MODEL = (
    "namespace Probe{i}\n"
    'noncomputable def values : Nat → Int := nodal% "{values}"\n'
    'noncomputable def model : Field := ⟨values,{us},{ks},{ss},equations% "{eq}",stresses% "{stress}",{tip},{mid}⟩\n'
    "noncomputable def sample : Output := {sample}\n"
    "theorem allTen : Result model sample :=\n"
    "  certified (by decide +kernel) (by decide +kernel) (by decide +kernel)\n"
    "#print axioms allTen\n"
    "end Probe{i}\n"
)


def packet(*values):
    return "⟨" + ",".join(map(str, values)) + "⟩"


def exact(p, q):
    z, r = divmod(p, q)
    require(not r, "non-integral expected coefficient")
    return z


def interval(low, high):
    a, b = outward(low, False), outward(high, True)
    require(a < b and nextafter(a, inf) == b, "not an adjacent float pair")
    width = F(b) - F(a)
    power = width.denominator.bit_length() - 1
    require(width == F(1, 2**power), "unexpected spacing")
    x = F(a) * (1 << power)
    require(x.denominator == 1, "gap starts off grid")
    box = packet(
        packet(low.numerator, low.denominator),
        packet(0, 1),
        packet(high.numerator, high.denominator),
    )
    return packet(box, packet(x.numerator, power))


def position(cells, hit, target, scale, addr):
    number, names, weights = hit
    vertices = []
    for v, weight, point in zip(names, weights, cells[number][1], strict=True):
        w = exact(weight.numerator * scale, weight.denominator)
        vertices.append(packet(addr[v], w, *point))
    return packet("[" + ",".join(vertices) + "]", 768, scale, *target)


def serialize(i, row, d, fixed):
    model, index, cells = build(fixed, d)
    p, r = locate(cells, P), locate(cells, R)
    values, us, work, moment, _ = solve(model)
    pv, p2 = interpolate(p, index, values, us)
    rv, r2 = interpolate(r, index, values, us)
    require(
        (work, *pv, *rv, p2, r2, moment) == tuple(map(F, row["truth"])),
        f"different physical solution at {i}",
    )

    # Move the independent component-major representation to the documented
    # node-major field addresses only for serialization.
    order = [
        *product(range(1, 4), range(3), range(3)),
        TIP,
        *(j for j, f in enumerate(d["fins"]) if f is not None),
    ]
    addr = {v: 3 * j for j, v in enumerate(order)}
    source = [index[v, j] for v in order for j in range(3)]
    target = {u: t for t, u in enumerate(source)}
    require(len(target) == len(model.K), "incomplete address map")
    state = " ".join(str(values[u]) for u in source)

    # Canonical common scales, obtained by cancelling content on the signed
    # integer assemblies. The clamped unit-element stress columns are integral.
    common = gcd(model.denominator, *model.f.values())
    for a in model.K:
        common = gcd(common, *a.values())
    ks = exact(model.denominator, common)
    equations = []
    for j, u in enumerate(source):
        coefficients = sorted(
            (target[v], exact(x, common)) for v, x in model.K[u].items() if x
        )
        rhs = exact(model.f.get(u, 0), common)
        equations.append(f"{j}|{rhs}|" + " ".join(f"{v},{x}" for v, x in coefficients))

    ss = 1
    for element in model.tets:
        z = gcd(element.sden, *(c for entries in element.maps for _, c in entries))
        ss = lcm(ss, abs(exact(element.sden, z)))
    stresses = []
    for idx, ((nodes, _), element) in enumerate(zip(cells, model.tets, strict=True)):
        if idx == 73:
            # The second cap element uses a cyclically rotated basis in the audit.
            nodes = nodes[2:3] + nodes[:2] + nodes[3:]
        local = {
            index[v, k]: (t, k)
            for t, v in enumerate(nodes)
            for k in range(3)
            if (v, k) in index
        }
        parts = []
        for entries in element.maps:
            columns = sorted(entries, key=lambda e: local[e[0]])
            parts.append(
                " ".join(
                    f"{target[u]},{exact(ss * c, element.sden)}"
                    for u, c in columns
                    if c
                )
            )
        stresses.append("|".join(parts))

    boxes = [interval(F(a), F(b)) for a, b in zip(row["lo"], row["hi"], strict=True)]
    p_in = position(cells, p, P, 4, addr)
    r_in = position(cells, r, R, 3 * d["height"], addr)
    report = packet(
        boxes[0],
        packet(p_in, *boxes[1:4], boxes[7]),
        packet(r_in, *boxes[4:7], boxes[8]),
        boxes[9],
    )
    raw = MODEL.format(
        i=i,
        values=state,
        us=us,
        ks=ks,
        ss=ss,
        eq=";".join(equations),
        stress=";".join(stresses),
        tip=addr[3, 0, 0] + 2,
        mid=addr[1, 2, 0] + 1,
        sample=report,
    ).encode()
    return raw, len(equations), len(stresses)


def generate(size, limit):
    archive = ROOT / "results/points.jsonl.gz"
    fixed = beam()
    group = sha256(HEAD.encode())
    count = equations = elements = 0
    start = 0
    with gzip.open(archive, "rt") as f:
        for i, ((kind, d), line) in enumerate(
            zip(islice(designs(), limit), islice(f, limit), strict=True)
        ):
            item = json.loads(line)
            require(
                (kind, d, i) == (item["kind"], item["design"], item["i"]),
                "archive shape mismatch",
            )
            source, n, m = serialize(i, item, d, fixed)
            group.update(source)
            count += 1
            equations += n
            elements += m
            if count == size or i + 1 == limit:
                yield {
                    "offset": start,
                    "count": count,
                    "sha256": group.hexdigest(),
                    "equations": equations,
                    "elements": elements,
                    "checks": count,
                }
                count = equations = elements = 0
                start = i + 1
                group = sha256(HEAD.encode())


def expected(batches):
    return {
        "dataset": "points",
        "mesh": {"nx": 3, "ny": 2, "nz": 2},
        "archive_sha256": digest(ROOT / "results/points.jsonl.gz"),
        "axioms": AXIOMS,
        "fields": sum(b["count"] for b in batches),
        "optimal_intervals": 10 * sum(b["count"] for b in batches),
        "batches": batches,
        **{k: sum(b[k] for b in batches) for k in ("equations", "elements", "checks")},
    }


def compare(report, computed):
    records = json.loads(report.read_text())
    for b in records["batches"]:
        seconds = b.pop("seconds")
        require(seconds >= 0, "negative duration")
    require(
        records == computed, "Lean report disagrees with independently rebuilt inputs"
    )
    print("Matched", report, "for", len(records["batches"]), "batches")


def check_sources(folder, computed, available_only=False):
    seen = logs = 0
    for b in computed["batches"]:
        start, n = b["offset"], b["count"]
        path = folder / f"points_{start}_{start + n - 1}.lean"
        if available_only and not path.exists():
            continue
        require(digest(path) == b["sha256"], f"different bytes at {path}")
        seen += 1
        log = path.with_suffix(".log")
        record = path.with_suffix(".json")
        if available_only and not record.exists():
            continue
        expected_lines = [
            f"'Probe{i}.allTen' depends on axioms: [{', '.join(AXIOMS)}]"
            for i in range(start, start + n)
        ]
        require(log.read_text().splitlines() == expected_lines, f"unexpected log {log}")
        meta = json.loads(record.read_text())
        require(
            all(meta[k] == b[k] for k in ("checks", "equations", "elements", "sha256")),
            f"unexpected result {record}",
        )
        logs += 1
    print("Matched", seen, "Lean files and", logs, "axiom logs")
    return seen, logs


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--size", type=int, default=16)
    cli.add_argument("--limit", type=int, default=TOTAL)
    cli.add_argument("--save", action="store_true", help="save expected batch hashes")
    cli.add_argument(
        "--quick", action="store_true", help="compare precomputed independent hashes"
    )
    cli.add_argument(
        "--sources", action="store_true", help="also compare local Lean bodies and logs"
    )
    cli.add_argument(
        "--pending", action="store_true", help="allow a partially built Lean campaign"
    )
    cli.add_argument("--report", type=Path, default=ROOT / "results/points-fields.json")
    args = cli.parse_args()
    flint.ctx.threads = 1
    require(0 < args.limit <= TOTAL and args.size > 0, "invalid batch shape")
    dest = Path(__file__).with_suffix(".json")
    sources = {
        p.name: digest(p)
        for p in (
            Path(__file__),
            Path(__file__).with_name("point_audit.py"),
            Path(__file__).with_name("oracle.py"),
        )
    }
    if args.quick:
        saved = json.loads(dest.read_text())
        require(saved["source_sha256"] == sources, "audit source drift")
        computed = saved["expected"]
        require(
            computed["archive_sha256"] == digest(ROOT / "results/points.jsonl.gz"),
            "archive changed",
        )
    else:
        cpu, wall = process_time_ns(), perf_counter_ns()
        batches = []
        for b in generate(args.size, args.limit):
            batches.append(b)
            j = b["offset"] + b["count"]
            if j % 128 == 0 or j == args.limit:
                print("Rebuilt", j, "fields", flush=True)
        computed = expected(batches)
        run = {
            "cpu_ns": process_time_ns() - cpu,
            "wall_ns": perf_counter_ns() - wall,
            "peak_rss_kib": getrusage(RUSAGE_SELF).ru_maxrss,
            "nice": os.nice(0),
            "affinity": sorted(os.sched_getaffinity(0)),
        }
        if args.save:
            require(args.limit == TOTAL, "save complete campaigns only")
            out = {"expected": computed, "source_sha256": sources, "run": run}
            with dest.open("x") as f:
                json.dump(out, f, indent=2, sort_keys=True)
                f.write("\n")
        if args.limit == TOTAL:
            require(
                computed == json.loads(dest.read_text())["expected"],
                "different reconstruction",
            )
    if args.sources:
        check_sources(ROOT / ".work/point-fields", computed, args.pending)
    if args.report.exists() or not args.pending:
        compare(args.report, computed)
    else:
        print("No completed Lean report yet. Expected batch hashes are independent.")


if __name__ == "__main__":
    main()
