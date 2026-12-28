"""Regenerate and kernel-check the 9,216-candidate conditional selection proof.

This uses only the selective archive, never the exhaustive control. Each row
encodes a work upper bound, an absolute tip upper bound, and two stress ends.
The common scale is 10^12.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import time

from .one_hole import COUNT, ROOT, TIP_LIMIT, WORK_LIMIT, digest, require, selective

UNIT = 10**12
SOURCE = ROOT / "examples" / "SingleCut.lean"
REPORT = ROOT / "results" / "one-hole-lean.json"


def ceiling(x):
    return -int((-UNIT * x).floor())


def generate(folder):
    _, _, _, _, out = selective(folder)
    winner = out.unique
    threshold = ceiling(out.boxes[winner].hi[-1])
    size = 96
    source = [
        "import LocalEdit.Selection",
        "",
        "/-! Finite interval certificate for a prescribed 6,048-coordinate beam.",
        "Generated from the selective archive by scripts.cut_choice. Multiplying",
        "the real readings by 10^12 puts them in the units of the integer rows.",
        "The final theorem assumes enclosure of the physical readings by the rows. -/",
        "namespace SingleCut",
        "open LocalEdit.Ranking",
        "set_option maxRecDepth 65536",
        "set_option maxHeartbeats 32000000",
        "",
        f"def goal : Goal := ⟨{winner}, {ceiling(WORK_LIMIT)}, {ceiling(TIP_LIMIT)}, {threshold}, {UNIT}⟩",
        "",
    ]
    chunks = []
    for start in range(0, COUNT, size):
        name = f"batch{start}"
        end = min(start + size, COUNT)
        rows = []
        for i in range(start, end):
            b = out.boxes[i]
            v = [
                i,
                ceiling(b.hi[0]),
                ceiling(max(abs(b.lo[1]), abs(b.hi[1]))),
                int((UNIT * b.lo[3]).floor()),
                ceiling(b.hi[3]),
            ]
            require(min(v) >= 0, i)
            rows.append("  ⟨" + ", ".join(map(str, v)) + "⟩")
        source.extend(
            [
                f"def {name} : List Row := [",
                ",\n".join(rows) + "]",
                f"theorem pass{start} : checked goal {start} {end} {name} = true := by decide +kernel",
                "",
            ]
        )
        chunks.append((name, f"pass{start}"))
    # Keep the append tree balanced, so each block is reduced once.
    while len(chunks) > 1:
        level = []
        for j in range(0, len(chunks), 2):
            if j + 1 == len(chunks):
                level.append(chunks[j])
                continue
            a, p = chunks[j]
            b, q = chunks[j + 1]
            level.append((f"({a} ++ {b})", f"(stitch {p} {q})"))
        chunks = level
    data, proof = chunks[0]
    source.extend(
        [
            f"def candidates : List Row := {data}",
            "",
            f"theorem verified : checked goal 0 {COUNT} candidates = true :=",
            f"  {proof}",
            "",
            "/-- All designs are feasible, and the strict minimum is attained at only this ID. -/",
            "theorem optimal (C U S : ℕ → ℝ)",
            "    (boxes : ∀ r ∈ candidates, Encloses goal C U S r) :",
            f"    ∀ i < {COUNT}, C i ≤ (goal.workLimit:ℝ)/goal.scale ∧",
            "      |U i| ≤ (goal.motionLimit:ℝ)/goal.scale ∧",
            f"      (i ≠ {winner} → S {winner} < S i) :=",
            "  unique verified (by decide +kernel) (by decide +kernel) boxes",
            "",
            "#print axioms SingleCut.optimal",
            "",
            "end SingleCut",
        ]
    )
    return "\n".join(source) + "\n", winner, threshold


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument(
        "--verify",
        action="store_true",
        help="replay Lean after comparing to the archive",
    )
    p.add_argument(
        "--generate", action="store_true", help="write the source and fresh evidence"
    )
    args = p.parse_args()
    folder = ROOT / "results"
    source, winner, threshold = generate(folder)
    if args.generate:
        SOURCE.parent.mkdir(exist_ok=True, parents=True)
        SOURCE.write_text(source)
    require(SOURCE.read_text() == source, "table mismatch")
    facts = {
        "scale": UNIT,
        "rows": COUNT,
        "winner": winner,
        "cut": threshold,
        "sources": {
            str(f.relative_to(ROOT)): digest(f)
            for f in [
                SOURCE,
                ROOT / "LocalEdit/Selection.lean",
                folder / "one-hole-search.json",
                folder / "one-hole-search.jsonl.gz",
            ]
        },
    }
    if args.generate or args.verify:
        start = time.monotonic()
        result = subprocess.run(
            ["lake", "env", "lean", "-j1", "-DautoImplicit=false", str(SOURCE)],
            cwd=ROOT,
            capture_output=True,
            text=True,
        )
        if result.returncode:
            print((result.stdout + result.stderr)[:1800])
            raise SystemExit(result.returncode)
        log = result.stdout.strip()
        print(log)
        require(
            log
            == "'SingleCut.optimal' depends on axioms: [propext, Classical.choice, Quot.sound]",
            "axioms",
        )
        if args.generate:
            REPORT.write_text(
                json.dumps(
                    dict(facts, log=log, seconds=time.monotonic() - start), indent=2
                )
                + "\n"
            )
    report = json.loads(REPORT.read_text())
    require({k: report[k] for k in facts} == facts, "proof record mismatch")
    print("Checked certificate data", COUNT, winner, threshold)


if __name__ == "__main__":
    main()
