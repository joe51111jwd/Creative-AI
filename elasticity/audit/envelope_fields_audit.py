"""Signed-face audit of envelope fields, physical outputs and OneSided inputs.

Rerun as python -m audit.envelope_fields_audit from the repository root.
Production code and generated Lean sources are never imported. The original
archive supplies its optional endpoints. Its edit IDs and truth values are
used only for comparison with independently generated and solved models.
"""

from __future__ import annotations

import argparse
import gzip
import json
import os
from collections import Counter
from fractions import Fraction as F
from hashlib import sha256
from itertools import pairwise, product
from math import gcd, lcm
from pathlib import Path
from random import Random
from resource import RUSAGE_SELF, getrusage
from statistics import median
from time import perf_counter_ns, process_time_ns

import flint

from .oracle import Oracle, System, add_to, kuhn, require, support_check, tetrahedron
from .point_audit import ROOT, digest, solve

SEED, COUNT, BATCH = 2026123101, 1152, 16
DATA = ROOT / "results/envelope.jsonl.gz"
SUMMARY = ROOT / "results/envelope.json"
REPORT = ROOT / "results/envelope-fields.json"
DIR = ROOT / ".work/envelope-fields"
MANIFEST = Path(__file__).with_suffix(".json")
PATCHES = ("tet", "cube", "strip")
KEYS = ("compliance", "tip_z", "near_y", "stress")
GAPS = tuple(6 * i + i % 6 for i in range(12))
SCALE = lcm(6 * 256, 4096, 20)
AXIOMS = ["propext", "Classical.choice", "Quot.sound"]
HEAD = b"""import LocalEdit.OneSided
open LocalEdit.Witness LocalEdit.Replay LocalEdit.OneSided
set_option maxRecDepth 65536
set_option maxHeartbeats 64000000
"""
BLOCK = """namespace Partial{i}
noncomputable def fieldValues : Nat → Int := nodal% "{field}"
noncomputable def model : Field := ⟨fieldValues,{d},{kd},{sd},equations% "{eqs}",stresses% "{stresses}",{tip},{near}⟩
noncomputable def inner : Row := {inner}
noncomputable def cases : List Box := {cases}
theorem innerValid : Certified model inner :=
  verify_sound (by decide +kernel)
theorem allThree : ∀ b ∈ cases, valid model b :=
  checked innerValid (by decide +kernel)
#print axioms allThree
end Partial{i}
"""


def edits():
    rng = Random(SEED)
    for _ in range(COUNT // 3):
        for op in ("remove", "add", "resize"):
            cell = GAPS[rng.randrange(12)] if op == "add" else rng.randrange(72)
            num = 0
            if op != "remove":
                # Arrange the 448 integers in [64,512] other than 256 by rank.
                num = 64 + rng.randrange(448)
                num += int(num >= 256)
            yield (op, cell, num, rng.randrange(513) - 256)


class Beam:
    def __init__(self):
        support_check()
        self.base = Oracle(3, 2, 2)
        self.xyz = [
            tuple((x + u, y + v, z + w) for u, v, w in path)
            for x, y, z in product(range(3), range(2), range(2))
            for path in kuhn()
        ]
        self.probes = self.address((3, 1, 1), 2), self.address((1, 1, 1), 1)
        self.load = {
            self.address((3, 2, 2), j): SCALE * w // 20
            for j, w in enumerate((4, 2, -5))
        }
        require(
            self.probes == (68, 13) and tuple(self.load) == (78, 79, 80),
            "address mismatch",
        )

    def address(self, p, j):
        return 3 * self.base.node[p] + j

    def patches(self, e):
        # Infer the containing cube and longitudinal strip by their lower corners.
        p = self.xyz[e][0]
        for skip in (None, 0, 1):
            active = (
                (e,)
                if skip is None
                else tuple(i for i, t in enumerate(self.xyz) if t[0][skip:] == p[skip:])
            )
            free = {
                self.address(q, j)
                for t in active
                for q in self.xyz[t]
                if q[0]
                for j in range(3)
            }.union(self.probes)
            outside = not self.load.keys() <= free
            yield outside, len(free) + int(outside)

    def build(self, op, e=-1, num=0, force=0, counts=None):
        """Reassemble from active elements, with both material constants equal."""
        holes = set(GAPS) if op == "add" else set()
        if e >= 0:
            if num == 0:
                holes.add(e)
            elif op == "add":
                holes.remove(e)
        require(len({j // 6 for j in holes}) == len(holes), "multiple holes per cube")
        k = [{} for _ in range(self.base.n)]
        cells = []
        for j, el in enumerate(self.base.beam):
            if j in holes:
                continue
            if j == e:
                t = self.xyz[e]
                el = tetrahedron(
                    t, [self.base.node[v] for v in t], shear=num, divisor=256
                )
            require(SCALE % el.kden == 0, "bad assembly scale")
            add_to(k, el, SCALE // el.kden)
            cells.append(el)
        f = self.load.copy()
        if e >= 0:
            a, b = self.xyz[e][-2:]
            direction = tuple(y - x for x, y in zip(a, b, strict=True))
            require(sum(v * v for v in direction) == 1, "non-unit last edge")
            r = direction.index(1)
            if counts is not None:
                counts["xyz"[r]] += 1
                counts["zero"] += force == 0
                counts["clamped_nonzero"] += bool(force and not a[0])
                counts["coincident_nonzero"] += bool(force and b == (3, 2, 2))
            for q, sign in ((a, -1), (b, 1)):
                if q[0]:
                    i = self.address(q, r)
                    f[i] = f.get(i, 0) + sign * force * (SCALE // 4096)
        return System(k, SCALE, f, (), cells)


def solution(model, probes):
    # The audit solver verifies symmetry, modular determinant and every original
    # integer equation. The fourth moment uses the tensor trace identity.
    x, d, work, moment, residue = solve(model)
    require(residue, "zero determinant modulo 1000000007")
    return x, d, (work, *(F(x[j], d) for j in probes), moment), residue


def pair(*items):
    return "⟨" + ",".join(map(str, items)) + "⟩"


def quotient(v):
    return pair(v.numerator, v.denominator)


def optional(v):
    return "none" if v is None else "some " + quotient(v)


def encode(i, model, x, d, probes, boxes):
    # Cancel integer content of the assembled equations. Every retained
    # tetrahedron contains the free upper corner, including boundary cells.
    common = gcd(model.denominator, *model.f.values())
    for row in model.K:
        common = gcd(common, *row.values())
    kd = model.denominator // common
    sd = lcm(
        *(
            abs(t.sden) // gcd(t.sden, *(z for r in t.maps for _, z in r))
            for t in model.tets
        )
    )
    inside = []
    for triplet in zip(*boxes, strict=True):
        lo = max(a for a, _ in triplet if a is not None)
        hi = min(b for _, b in triplet if b is not None)
        require(lo <= hi, "empty joint interval")
        inside.append(pair(quotient(lo), pair(0, 1), quotient(hi)))
    cases = [pair(*(pair(optional(a), optional(b)) for a, b in box)) for box in boxes]
    return BLOCK.format(
        i=i,
        field=" ".join(map(str, x)),
        d=d,
        kd=kd,
        sd=sd,
        eqs=model.equation_string(kd),
        stresses=model.stress_string(sd),
        tip=probes[0],
        near=probes[1],
        inner=pair(*inside),
        cases="[" + ",\n".join(cases) + "]",
    ).encode()


def distribution(values):
    if not values:
        return {}
    values.sort()
    n = len(values)
    return {
        "n": n,
        "median": median(values),
        "max": values[-1],
        "p95": values[(19 * n + 19) // 20 - 1],
    }


def relation(outer, inner):
    a, b = outer
    c, d = inner
    if outer == inner:
        return "equal"
    if (a is None or (c is not None and a <= c)) and (
        b is None or (d is not None and d <= b)
    ):
        return "proper_subset"
    return "escapes"


class Checks:
    """Compare every optional endpoint directly and rebuild published summaries."""

    def __init__(self):
        self.timings = {k: [0, 0] for k in (*PATCHES, "full")}
        self.sizes = {k: set() for k in PATCHES}
        self.outside = Counter()
        self.intervals = {k: {j: Counter() for j in KEYS} for k in PATCHES}
        self.nesting = {
            a + "→" + b: {j: Counter() for j in KEYS} for a, b in pairwise(PATCHES)
        }
        self.escapes = []
        self.stats = {}

    def timing(self, k, values):
        require(
            len(values) == 2 and all(type(v) is int and v >= 0 for v in values),
            "invalid times",
        )
        for i, v in enumerate(values):
            self.timings[k][i] += v

    def verify(self, beam, row, edit, truth):
        op, t, _, _ = edit
        i = row["i"]
        require(set(row["patches"]) == set(PATCHES), f"patches {i}")
        require(truth == tuple(map(F, row["truth"])), f"wrong archived truth {i}")
        self.timing("full", row["ref_ns"])
        boxes = []
        for k, (outside, n) in zip(PATCHES, beam.patches(t), strict=True):
            patch = row["patches"][k]
            require(
                outside is patch["outside"] and n == patch["size"],
                f"wrong patch {i} {k}",
            )
            self.sizes[k].add(n)
            self.outside[k] += outside
            self.timing(k, patch["ns"])
            box = []
            for name, v, (a, b) in zip(KEYS, truth, patch["bounds"], strict=True):
                lo, hi = (None if z is None else F(z) for z in (a, b))
                box.append((lo, hi))
                power = 4 if name == "stress" else 1
                if lo is not None:
                    require(
                        (power == 1 or lo >= 0) and lo**power <= v,
                        f"bad lower {i} {k} {name}",
                    )
                if hi is not None:
                    require(
                        (power == 1 or hi >= 0) and hi**power >= v,
                        f"bad upper {i} {k} {name}",
                    )
                status = ("absent", "lower", "upper", "both")[
                    (lo is not None) + 2 * (hi is not None)
                ]
                self.intervals[k][name][status] += 1
                for kind in ("all", op):
                    d = (
                        self.stats.setdefault(kind, {})
                        .setdefault(k, {})
                        .setdefault(
                            name,
                            {
                                "absolute": [],
                                "relative": [],
                                "minus_inf": 0,
                                "plus_inf": 0,
                            },
                        )
                    )
                    d["minus_inf"] += lo is None
                    d["plus_inf"] += hi is None
                    if status == "both":
                        width = float(hi - lo)
                        d["absolute"].append(width)
                        if v:
                            d["relative"].append(width / abs(float(v)) ** (1 / power))
            if boxes:
                label = PATCHES[len(boxes) - 1] + "→" + k
                for name, outer, inner in zip(KEYS, boxes[-1], box, strict=True):
                    kind = relation(outer, inner)
                    self.nesting[label][name][kind] += 1
                    if kind == "escapes":
                        finite = None not in (*inner, *outer)
                        self.escapes.append(
                            {
                                "i": i,
                                "edit": list(edit),
                                "from_to": label,
                                "output": name,
                                "lower_delta": str(inner[0] - outer[0])
                                if finite
                                else None,
                                "upper_delta": str(inner[1] - outer[1])
                                if finite
                                else None,
                                "width_delta": str(
                                    (inner[1] - inner[0]) - (outer[1] - outer[0])
                                )
                                if finite
                                else None,
                            }
                        )
            boxes.append(box)
        return boxes

    def finish(self, archive, entries):
        summary = json.loads(SUMMARY.read_text())
        for by_patch in self.stats.values():
            for by_name in by_patch.values():
                for record in by_name.values():
                    for kind in ("absolute", "relative"):
                        record[kind] = distribution(record[kind])
        computed = {
            "cases": COUNT,
            "distinct": len(set(entries)),
            "seed": SEED,
            "sha256": archive,
            "misses": [],
            "op_counts": dict(Counter(r[0] for r in entries)),
            "dimensions": {k: sorted(v) for k, v in self.sizes.items()},
            "outside_true": dict(self.outside),
            "query_ns": self.timings,
            "stats": self.stats,
        }
        for name, value in computed.items():
            require(summary[name] == value, f"summary mismatch {name}")
        counts = sum(
            (
                counter
                for group in self.intervals.values()
                for counter in group.values()
            ),
            Counter(),
        )
        return {
            "distinct": computed["distinct"],
            "op_counts": computed["op_counts"],
            "dimensions": computed["dimensions"],
            "outside_true": computed["outside_true"],
            "intervals": self.intervals,
            "totals": counts,
            "nesting": self.nesting,
            "escapes": self.escapes,
            "summary_keys_checked": sorted(computed),
            "finite_endpoints": 2 * counts["both"] + counts["upper"] + counts["lower"],
        }


def audit():
    archive = digest(DATA)
    beam = Beam()
    initial = {}
    for tag, op in (("intact", "remove"), ("gapped", "add")):
        system = beam.build(op)
        _, _, truth, residue = solution(system, beam.probes)
        initial[tag] = {
            "elements": len(system.tets),
            "det_mod": residue,
            "outputs": list(map(str, truth)),
        }
    checks = Checks()
    actions = list(edits())
    residue_list = []
    batches = []
    direction = Counter()
    with gzip.open(DATA, "rt") as f:
        for i, (edit, line) in enumerate(zip(actions, f, strict=True)):
            if i % BATCH == 0:
                h = sha256(HEAD)
                elements = 0
            row = json.loads(line)
            require(row["i"] == i and tuple(row["edit"]) == edit, f"wrong edit {i}")
            system = beam.build(*edit, counts=direction)
            x, d, truth, residue = solution(system, beam.probes)
            residue_list.append(residue)
            boxes = checks.verify(beam, row, edit, truth)
            h.update(encode(i, system, x, d, beam.probes, boxes))
            elements += len(system.tets)
            if (i + 1) % BATCH == 0:
                batches.append(
                    {
                        "offset": i + 1 - BATCH,
                        "count": BATCH,
                        "sha256": h.hexdigest(),
                        "equations": beam.base.n * BATCH,
                        "elements": elements,
                        "checks": BATCH,
                    }
                )
            if (i + 1) % 128 == 0:
                print("Rebuilt", i + 1, "fields", flush=True)
    expected = dict(
        dataset="envelope",
        mesh={"nx": 3, "ny": 2, "nz": 2},
        fields=COUNT,
        archive_sha256=archive,
        boxes=COUNT * 3,
        axioms=AXIOMS,
        batches=batches,
        **{k: sum(b[k] for b in batches) for k in ("equations", "elements", "checks")},
    )
    return dict(
        anchors=initial,
        dipoles=direction,
        determinants={"scale": SCALE, "modulus": 1000000007, "edited": residue_list},
        truth_checks=4 * COUNT,
        **checks.finish(archive, actions),
        expected=expected,
    )


def compare(expected, sources, pending):
    if sources:
        bodies = logs = 0
        for b in expected["batches"]:
            i, n = b["offset"], b["count"]
            path = DIR / f"envelope_{i}_{i + n - 1}.lean"
            if pending and not path.exists():
                continue
            require(digest(path) == b["sha256"], f"source drift {path}")
            bodies += 1
            meta = path.with_suffix(".json")
            if pending and not meta.exists():
                continue
            actual = json.loads(meta.read_text())
            require(
                all(
                    actual[k] == b[k]
                    for k in ("sha256", "checks", "elements", "equations")
                ),
                f"batch metadata {meta}",
            )
            lines = [
                f"'Partial{j}.allThree' depends on axioms: [{', '.join(AXIOMS)}]"
                for j in range(i, i + n)
            ]
            require(
                path.with_suffix(".log").read_text().splitlines() == lines,
                f"unexpected axiom log {path}",
            )
            logs += 1
        print(f"Matched {bodies} source files and {logs} logs")
    if pending and not REPORT.exists():
        print("No completed Lean report yet. All source hashes are predictions.")
        return
    record = json.loads(REPORT.read_text())
    for b in record["batches"]:
        require(b.pop("seconds") >= 0, "negative Lean duration")
    require(
        record == expected, "Lean report does not match independently generated inputs"
    )
    print("Matched", REPORT, "with", len(record["batches"]), "batches")


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument(
        "--sources", action="store_true", help="check local Lean bodies and logs"
    )
    cli.add_argument(
        "--pending", action="store_true", help="allow unfinished Lean campaign"
    )
    group = cli.add_mutually_exclusive_group()
    group.add_argument("--save", action="store_true", help="create the audit manifest")
    group.add_argument(
        "--quick", action="store_true", help="reuse the saved reconstruction"
    )
    args = cli.parse_args()
    flint.ctx.threads = 1
    sources = {
        str(p.relative_to(ROOT)): digest(p)
        for p in (
            Path(__file__).resolve(),
            Path(__file__).resolve().with_name("point_audit.py"),
            Path(__file__).resolve().with_name("oracle.py"),
            SUMMARY,
            DATA,
        )
    }
    if not args.quick:
        cpu, wall = process_time_ns(), perf_counter_ns()
        computed = audit()
        run = {
            "cpu_ns": process_time_ns() - cpu,
            "wall_ns": perf_counter_ns() - wall,
            "peak_rss_kib": getrusage(RUSAGE_SELF).ru_maxrss,
            "affinity": sorted(os.sched_getaffinity(0)),
            "nice": os.nice(0),
        }
        if args.save:
            with MANIFEST.open("x") as f:
                json.dump(
                    {"audit": computed, "source_sha256": sources, "run": run},
                    f,
                    sort_keys=True,
                    indent=2,
                    ensure_ascii=False,
                )
                f.write("\n")
    saved = json.loads(MANIFEST.read_text())
    require(saved["source_sha256"] == sources, "source or input changed")
    if not args.quick:
        require(saved["audit"] == computed, "different independent audit results")
    data = saved["audit"]
    print(
        "Truth checks",
        data["truth_checks"],
        "finite endpoints",
        data["finite_endpoints"],
        "non-nested transitions",
        len(data["escapes"]),
    )
    compare(data["expected"], args.sources, args.pending)


if __name__ == "__main__":
    main()
