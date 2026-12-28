"""Compose 9,216 full residual certificates with the cut ranking in Lean.

The library must already be built. Generated modules are kept in
.work/cut-replay. Each proof batch hides its data definition from downstream
unfolding, so the last module needs no repeated arithmetic. Run without
--resume for a clean recheck. A prefix is only a pilot, with no optimum claim.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import time
from fractions import Fraction as Q
from pathlib import Path

from .cut_choice import UNIT, ceiling
from .diagnostics import interval
from .display_fields import AXIOMS
from .one_hole import (
    COUNT,
    ROOT,
    TIP_LIMIT,
    WORK_LIMIT,
    digest,
    read_summary,
    reference_box,
    require,
    selective,
)
from .replay_lean import bracket
from .residual_receipts import entry

WORK = ROOT / ".work/cut-replay"
RESULTS = ROOT / "results"
BRIDGE = ROOT / "examples/CutMargins.lean"
TINY = 8
BASE = "CutMargins"
PREAMBLE = [
    "public section",
    "noncomputable section",
    "open CutMargins",
    "namespace FullCuts",
    "set_option maxRecDepth 65536",
    "set_option maxHeartbeats 64000000",
]


def parse_inputs():
    _, search, _, _, out = selective(RESULTS)
    _, trials = read_summary(RESULTS, "full")
    winner = out.unique
    target = (
        winner,
        ceiling(WORK_LIMIT),
        ceiling(TIP_LIMIT),
        ceiling(out.boxes[winner].hi[-1]),
        UNIT,
    )
    return search, trials, out.boxes, target


def encode(i, r, proposal, box):
    picked = [
        i,
        ceiling(box.hi[0]),
        ceiling(max(abs(box.lo[1]), abs(box.hi[1]))),
        int((UNIT * box.lo[3]).floor()),
        ceiling(box.hi[3]),
    ]
    require(min(picked) >= 0 and r["i"] == proposal["i"] == i, ("ids", i))
    full = reference_box(r)
    raw = tuple((Q(str(a)), Q(str(b))) for a, b in zip(full.lo, full.hi, strict=True))
    evidence = entry(90 * 16 * COUNT**2, Q(11, 20), r, raw, [interval(proposal)])
    return bracket((bracket(map(str, picked)), evidence)), picked


def assemble(chunks):
    while len(chunks) > 1:
        pairs = []
        for i in range(0, len(chunks), 2):
            if i + 1 == len(chunks):
                pairs.append(chunks[i])
                continue
            a, ha = chunks[i]
            b, hb = chunks[i + 1]
            pairs.append((f"({a} ++ {b})", f"(CutMargins.join {ha} {hb})"))
        chunks = pairs
    return chunks[0]


def header(modules):
    return ["module", *(f"public import {name}" for name in modules), "", *PREAMBLE, ""]


def as_goal(t):
    return "def goal : LocalEdit.Ranking.Goal := " + bracket(map(str, t))


def manifest(t):
    # An exposed definition is needed for deciding each batch.
    return header([BASE]) + ["@[expose] " + as_goal(t), "end FullCuts"]


def segment(first, rows):
    end = first + len(rows)
    lines = header(["CutGoal"])
    chunks = []
    for j in range(0, len(rows), TINY):
        start = first + j
        part = rows[j : j + TINY]
        name = f"records{start}"
        lines.extend(
            [
                f"def {name} : List Sample := [",
                ",\n".join(part),
                "]",
                f"theorem checked{start} : Valid goal {start} {start + len(part)} {name} :=",
                "  ⟨by decide +kernel, by decide +kernel⟩",
                "",
            ]
        )
        chunks.append((name, f"checked{start}"))
    link, term = assemble(chunks)
    th = f"accepted{first}"
    lines.extend(
        [
            f"def group{first} : List Sample := {link}",
            f"theorem {th} : Valid goal {first} {end} group{first} :=",
            "  " + term,
            f"#print axioms {th}",
            "end FullCuts",
        ]
    )
    return lines, th


def conclusion(groups, goal):
    chunks = [(f"group{i}", f"accepted{i}") for i, _ in groups]
    data, proof = assemble(chunks)
    winner, work, motion, _, scale = goal
    return header([m for _, m in groups]) + [
        "def allCuts : List Sample := " + data,
        f"theorem checkedAll : Valid goal 0 {COUNT} allCuts :=",
        "  " + proof,
        "",
        "theorem fullOptimal {D : ℕ → Instance}",
        "    (data : ∀ s ∈ allCuts, (D s.selection.id).Matches s.control) :",
        "    (∀ s ∈ allCuts, (D s.selection.id).Outputs s.control) ∧",
        f"    ∀ i < {COUNT}, (D i).work ≤ ({work}:ℝ)/{scale} ∧",
        f"      |(D i).motion| ≤ ({motion}:ℝ)/{scale} ∧",
        f"      (i ≠ {winner} → (D {winner}).objective < (D i).objective) :=",
        "  conclude checkedAll (by decide +kernel) (by decide +kernel) data",
        "",
        "#print axioms fullOptimal",
        "end FullCuts",
    ]


def build(lean, env, name, lines, lemma, resume):
    text = ("\n".join(lines) + "\n") if name != BASE else BRIDGE.read_text()
    src = WORK / f"{name}.lean"
    dst = src.with_suffix(".olean")
    log = src.with_suffix(".log")
    meta = src.with_suffix(".json")
    used = AXIOMS if lemma == "fullOptimal" else ["propext", "Quot.sound"]
    expected = (
        f"'FullCuts.{lemma}' depends on axioms: [{', '.join(used)}]\n" if lemma else ""
    )
    if resume and meta.exists() and log.exists() and src.exists() and dst.exists():
        old = json.loads(meta.read_text())
        if (
            src.read_text() == text
            and old["sha256"] == digest(src)
            and log.read_text() == expected
            and old["olean"] == digest(dst)
        ):
            return old
    src.write_text(text)
    start = time.monotonic()
    with log.open("w") as output:
        code = subprocess.run(
            [
                lean,
                "-s65536",
                "-j1",
                "-DautoImplicit=false",
                f"--root={WORK}",
                "-o",
                str(dst),
                str(src),
            ],
            env=env,
            stdout=output,
            stderr=subprocess.STDOUT,
        ).returncode
    seconds = time.monotonic() - start
    require(code == 0 and log.read_text() == expected, "inspect " + str(log))
    rec = dict(
        module=name, sha256=digest(src), olean=digest(dst), seconds=seconds, lemma=lemma
    )
    meta.write_text(json.dumps(rec, indent=2) + "\n")
    return rec


def run():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--batch", type=int, default=128)
    p.add_argument("--resume", action="store_true")
    p.add_argument("--limit", type=int)
    p.add_argument(
        "--check-source",
        action="store_true",
        help="compare generated sources with the archive only",
    )
    args = p.parse_args()
    if args.batch < 1 or (args.limit is not None and not 0 < args.limit <= COUNT):
        p.error("positive batch and valid limit required")
    if args.check_source and args.limit:
        p.error("--check-source uses complete coverage")
    search, trials, boxes, target = parse_inputs()
    digests = {
        str(f.relative_to(ROOT)): digest(f)
        for f in (
            BRIDGE,
            Path(__file__),
            ROOT / "LocalEdit/Selection.lean",
            ROOT / "LocalEdit/ResidualBox.lean",
            ROOT / "examples/SingleCut.lean",
            RESULTS / "one-hole-full.jsonl.gz",
            RESULTS / "one-hole-search.jsonl.gz",
        )
    }
    out = RESULTS / "one-hole-margins.json"
    report = dict(
        axioms=AXIOMS,
        group_axioms=["propext", "Quot.sound"],
        goal=target,
        sources=digests,
        batches=[],
        rows=args.limit or COUNT,
    )
    if args.check_source:
        archived = json.loads(out.read_text())
        require(
            archived["sources"] == digests and tuple(archived["goal"]) == target,
            "digest",
        )
        wanted = {
            v["module"]: v
            for v in [
                archived["bridge"],
                archived["setting"],
                *archived["batches"],
                archived["conclusion"],
            ]
        }

        def process(name, lines, lemma):
            import hashlib

            raw = (
                ("\n".join(lines) + "\n").encode()
                if name != BASE
                else BRIDGE.read_bytes()
            )
            got = wanted.pop(name)
            require(
                got["sha256"] == hashlib.sha256(raw).hexdigest()
                and got["lemma"] == lemma,
                name,
            )
            return got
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
            return build(lean, env, name, lines, lemma, args.resume)

    report["bridge"] = process(BASE, [], None)
    report["setting"] = process("CutGoal", manifest(target), None)
    groups = []
    # Compare both integer tables byte for byte, ignoring whitespace.
    old = [
        line.strip().replace(" ", "").removesuffix(",").removesuffix("]")
        for line in (ROOT / "examples/SingleCut.lean").read_text().splitlines()
        if line.lstrip().startswith("⟨")
    ]
    require(len(old) == COUNT, "selective rows")
    for i in range(0, report["rows"], args.batch):
        stop = min(i + args.batch, report["rows"])
        name = f"CutPart{i}"
        groups.append((i, name))
        rows = []
        for j in range(i, stop):
            encoded, display = encode(j, trials[j], search[j], boxes[j])
            require(old[j] == bracket(map(str, display)), ("different active table", j))
            rows.append(encoded)
        lines, lemma = segment(i, rows)
        block = process(name, lines, lemma)
        # Archived records already contain the two offsets. Recompute them
        # so that the whole-report comparison checks both offsets as well.
        report["batches"].append(dict(block, first=i, past=stop))
        if not args.check_source:
            print(
                name, stop, "/", report["rows"], f"{block['seconds']:.2f}s", flush=True
            )
    if args.limit and args.limit < COUNT:
        print("Pilot only")
        return
    report["conclusion"] = process(
        "CutConclusion", conclusion(groups, target), "fullOptimal"
    )
    if args.check_source:
        require(
            not wanted and archived == json.loads(json.dumps(report)),
            "full archive mismatch",
        )
        print("Reproduced all generated proof sources from the two archives.")
    else:
        out.write_text(json.dumps(report, indent=2) + "\n")
        print("Verified FullCuts.fullOptimal", target)


if __name__ == "__main__":
    run()
