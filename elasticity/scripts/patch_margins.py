"""Retrospective proof. Link the all-local ranking to every global trial summary.

The inputs are the exact selective transcript, the standalone integer table
and the separate exhaustive controls. Prove containment for every original,
intermediate and final query, including the exported binary64 values.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
import time
from collections import defaultdict
from fractions import Fraction
from pathlib import Path

from . import cut_margins as bridge
from .display_fields import AXIOMS
from .one_hole import read_summary, reference_box
from .patch_check import local
from .patch_choice import PATH, generate, goal, selection
from .patch_trials import ARCHIVE, COUNT, RECORD, ROOT, require, sha
from .replay_lean import bracket
from .residual_receipts import entry

WORK = ROOT / ".work/patch-replay"
BASE = ROOT / "results"
DEST = BASE / "patch-margins.json"


def box(b):
    return tuple(
        (Fraction(str(a)), Fraction(str(c))) for a, c in zip(b.lo, b.hi, strict=True)
    )


def sample(i, trials, initial, out, steps):
    trial = trials[i]
    require(i == trial["i"], "order")
    raw = box(reference_box(trial))
    variants = [box(initial[i])]
    current = initial[i]
    for v in steps[i]:
        current = v.intersect(current)
        variants.append(box(current))
    require(current == out.boxes[i], ("refinement mismatch", i))
    display = selection(i, current)
    record = entry(90 * 16 * COUNT**2, Fraction(11, 20), trial, raw, variants)
    return bracket((bracket(map(str, display)), record))


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--resume", action="store_true")
    p.add_argument("--check-source", action="store_true")
    args = p.parse_args()
    initial, out, _ = local()
    require(generate(out) == PATH.read_text(), "standalone local table")
    g = goal(out)
    steps = defaultdict(list)
    for v in out.visits:
        steps[v.cut].append(v)
    _, trials = read_summary(BASE, "full")
    sources = [
        Path(__file__),
        Path(bridge.__file__),
        PATH,
        bridge.BRIDGE,
        BASE / RECORD,
        BASE / ARCHIVE,
        BASE / "one-hole-full.jsonl.gz",
        ROOT / "LocalEdit/Selection.lean",
        ROOT / "LocalEdit/ResidualBox.lean",
        ROOT / "scripts/patch_check.py",
        ROOT / "scripts/patch_choice.py",
    ]
    report = dict(
        axioms=AXIOMS,
        group_axioms=["propext", "Quot.sound"],
        goal=list(g),
        rows=COUNT,
        boxes=COUNT + len(out.visits),
        sources={str(f.relative_to(ROOT)): sha(f) for f in sources},
        batches=[],
    )
    if args.check_source:
        expected = json.loads(DEST.read_text())
        want = {
            m["module"]: m
            for m in [
                expected["bridge"],
                expected["setting"],
                *expected["batches"],
                expected["conclusion"],
            ]
        }
    else:
        WORK.mkdir(parents=True, exist_ok=True)
        lean = subprocess.check_output(
            ["lake", "env", "which", "lean"], text=True
        ).strip()
        env = os.environ.copy()
        env["LEAN_PATH"] = (
            str(WORK)
            + os.pathsep
            + subprocess.check_output(
                ["lake", "env", "printenv", "LEAN_PATH"], text=True
            ).strip()
        )

    def process(name, lines, lemma):
        # Use a distinct Lean namespace for the new certificate.
        raw = (
            bridge.BRIDGE.read_bytes()
            if name == bridge.BASE
            else ("\n".join(lines) + "\n").replace("FullCuts", "PatchResults").encode()
        )
        h = hashlib.sha256(raw).hexdigest()
        if args.check_source:
            r = want.pop(name)
            require(h == r["sha256"] and r["lemma"] == lemma, name)
            return r
        src = WORK / (name + ".lean")
        log = src.with_suffix(".log")
        meta = src.with_suffix(".json")
        obj = src.with_suffix(".olean")
        used = report["axioms"] if lemma == "fullOptimal" else report["group_axioms"]
        line = (
            f"'PatchResults.{lemma}' depends on axioms: [{', '.join(used)}]\n"
            if lemma
            else ""
        )
        if args.resume and all(f.is_file() for f in (src, log, meta, obj)):
            prev = json.loads(meta.read_text())
            if (
                h == prev["sha256"] == sha(src)
                and prev["olean"] == sha(obj)
                and log.read_text() == line
            ):
                return prev
        src.write_bytes(raw)
        t = time.monotonic()
        with log.open("w") as stream:
            status = subprocess.run(
                [
                    lean,
                    "-j1",
                    "-s65536",
                    "-DautoImplicit=false",
                    f"--root={WORK}",
                    "-o",
                    str(obj),
                    str(src),
                ],
                env=env,
                stdout=stream,
                stderr=subprocess.STDOUT,
            )
        seconds = time.monotonic() - t
        require(
            status.returncode == 0 and log.read_text() == line, "inspect " + str(log)
        )
        r = dict(module=name, sha256=h, olean=sha(obj), seconds=seconds, lemma=lemma)
        meta.write_text(json.dumps(r, indent=2) + "\n")
        return r

    report["bridge"] = process(bridge.BASE, [], None)
    report["setting"] = process("CutGoal", bridge.manifest(g), None)
    groups = []
    for i in range(0, COUNT, 128):
        end = min(i + 128, COUNT)
        name = f"PatchData{i}"
        rows = [sample(j, trials, initial, out, steps) for j in range(i, end)]
        lines, lemma = bridge.segment(i, rows)
        rec = process(name, lines, lemma)
        groups.append((i, name))
        # Recompute the offsets even when rec came from the archive.
        report["batches"].append(dict(rec, first=i, past=end))
        if not args.check_source:
            print(name, end, "/", COUNT, f"{rec['seconds']:.2f}s", flush=True)
    report["conclusion"] = process(
        "PatchConclusion", bridge.conclusion(groups, g), "fullOptimal"
    )
    if args.check_source:
        require(report == expected and not want, "archive mismatch")
        print("Reproduced all global-to-local proof inputs", report["boxes"])
    else:
        DEST.write_text(json.dumps(report, indent=2) + "\n")
        print("Verified PatchResults.fullOptimal", g, report["boxes"])


if __name__ == "__main__":
    main()
