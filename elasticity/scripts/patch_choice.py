"""Small, standalone Lean proof for the search using only local refinements.

The input of this generator is the local transcript. It cannot read any
exhaustive output. For a separate implication from residual summaries, run
scripts.patch_margins as well.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import time
from pathlib import Path

from .cut_choice import UNIT, ceiling
from .patch_check import local
from .patch_trials import ARCHIVE, COUNT, LIMITS, RECORD, ROOT, require, sha

PATH = ROOT / "examples/LocalCuts.lean"
SAVE = ROOT / "results/patch-lean.json"
LOG = ROOT / ".work/local-cuts.log"


def selection(i, b):
    r = [
        i,
        ceiling(b.hi[0]),
        ceiling(max(abs(b.lo[1]), abs(b.hi[1]))),
        int((UNIT * b.lo[3]).floor()),
        ceiling(b.hi[3]),
    ]
    require(min(r) >= 0, "nonnegative integer fields required")
    return r


def goal(out):
    w = out.unique
    return (
        w,
        ceiling(LIMITS[0].cap),
        ceiling(LIMITS[1].cap),
        ceiling(out.boxes[w].hi[3]),
        UNIT,
    )


def row(r):
    return "⟨" + ", ".join(map(str, r)) + "⟩"


def generate(out):
    lines = [
        "import LocalEdit.Selection",
        "",
        "/-! All-local selection table. The fourth coordinate is a lower bound",
        "on smooth stress. All output integers use the scale stored in goal.",
        "No equilibrium or load data enter this conditional result. -/",
        "namespace LocalCuts",
        "open LocalEdit.Ranking",
        "set_option maxRecDepth 65536",
        "set_option maxHeartbeats 32000000",
        "",
        "def goal : Goal := " + row(goal(out)),
        "",
    ]
    blocks = []
    for i in range(0, COUNT, 96):
        j = min(i + 96, COUNT)
        vals = [row(selection(k, out.boxes[k])) for k in range(i, j)]
        lines.extend(
            [
                f"def cuts{i} : List Row := [",
                "  " + ",\n  ".join(vals) + "]",
                f"theorem ok{i} : checked goal {i} {j} cuts{i} = true := by decide +kernel",
                "",
            ]
        )
        blocks.append((f"cuts{i}", f"ok{i}"))
    while len(blocks) > 1:
        level = []
        for i in range(0, len(blocks), 2):
            if i + 1 == len(blocks):
                level.append(blocks[i])
            else:
                (x, hx), (y, hy) = blocks[i : i + 2]
                level.append((f"({x} ++ {y})", f"(stitch {hx} {hy})"))
        blocks = level
    data, proof = blocks[0]
    w, c, u, _, scale = goal(out)
    lines.extend(
        [
            "def candidates : List Row := " + data,
            f"theorem verified : checked goal 0 {COUNT} candidates = true :=",
            "  " + proof,
            "",
            "theorem optimal {C U S : ℕ → ℝ} (data : ∀ r ∈ candidates, Encloses goal C U S r) :",
            f"    ∀ i < {COUNT}, C i ≤ ({c}:ℝ)/{scale} ∧ |U i| ≤ ({u}:ℝ)/{scale} ∧",
            f"      (i ≠ {w} → S {w} < S i) :=",
            "  unique verified (by decide +kernel) (by decide +kernel) data",
            "",
            "#print axioms LocalCuts.optimal",
            "end LocalCuts",
        ]
    )
    return "\n".join(lines) + "\n"


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--generate", action="store_true")
    p.add_argument("--verify", action="store_true")
    args = p.parse_args()
    _, out, _ = local()
    source = generate(out)
    if args.generate:
        PATH.write_text(source)
    require(PATH.read_text() == source, "selection table")
    log = (
        "'LocalCuts.optimal' depends on axioms: [propext, Classical.choice, Quot.sound]"
    )
    record = dict(
        rows=COUNT,
        goal=list(goal(out)),
        log=log,
        sources={
            str(f.relative_to(ROOT)): sha(f)
            for f in [
                PATH,
                Path(__file__),
                ROOT / "LocalEdit/Selection.lean",
                ROOT / "results" / ARCHIVE,
                ROOT / "results" / RECORD,
            ]
        },
    )
    if args.generate or args.verify:
        start = time.monotonic()
        check = subprocess.run(
            ["lake", "env", "lean", "-j1", "-DautoImplicit=false", str(PATH)],
            cwd=ROOT,
            capture_output=True,
            text=True,
        )
        LOG.parent.mkdir(exist_ok=True)
        LOG.write_text(check.stdout + check.stderr)
        print(LOG.read_text()[:800])
        require(
            check.returncode == 0 and LOG.read_text().strip() == log,
            "look in " + str(LOG),
        )
        if args.generate:
            SAVE.write_text(
                json.dumps(dict(record, seconds=time.monotonic() - start), indent=2)
                + "\n"
            )
    old = json.loads(SAVE.read_text())
    require(all(old[k] == v for k, v in record.items()), "Lean record")
    print("Local selection table matched", record["rows"], record["goal"])


if __name__ == "__main__":
    main()
