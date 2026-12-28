"""Regenerate Lean's fully assembled 2x2x2 walk from compressed witnesses.

Use only the standard library for data preparation. First run
    python -m scripts.grid_proofs --walk-only
Lean independently checks
the equilibrium, all observations and the complete sequence of mask changes.
For example, after building the grid library run
    python -m scripts.walk_proofs --pilot 1
"""

from __future__ import annotations

import argparse
import gzip
import json
import math
import os
import subprocess as sp
import time
from concurrent.futures import ThreadPoolExecutor
from fractions import Fraction as F
from hashlib import sha256
from pathlib import Path

from .compare import ROOT, fingerprint
from .replay_lean import bracket, frac

WORK = ROOT / ".work/walk-replay"
GRID = ROOT / ".work/check-grid"
INP = ROOT / "results/tiny.jsonl.gz"
DEST = ROOT / "results/walk-replay.json"
AXIOMS = "[propext, Classical.choice, Quot.sound]"
COUNT = 1024
BATCH = 16


def require(ok, why):
    if not ok:
        raise ValueError(why)


def binary(r, up):
    value = F(r)
    f = float(value)
    if F(f) < value and up or F(f) > value and not up:
        f = math.nextafter(f, math.inf if up else -math.inf)
    require(math.isfinite(f) and (F(f) >= value if up else F(f) <= value), "overflow")
    return F(f)


def entry(case):
    mask, field, d = case["mask"], case["x"], case["d"]
    require(
        len(mask) == 8 and all(type(i) is int and 0 <= i <= 6 for i in mask), "mask"
    )
    require(len(field) == 54 and all(type(i) is int for i in field), "field")
    require(type(d) is int and d > 0, "denominator")

    def row(name, shown):
        t = case[name]

        def tests():
            for a, y, b in zip(t["lo"], case["truth"], t["hi"], strict=True):
                if shown:
                    a, b = binary(a, False), binary(b, True)
                yield bracket(map(frac, (a, y, b)))

        return bracket(tests())

    return bracket(
        (
            "![" + ",".join(map(str, mask)) + "]",
            'fun j => (nodal% "' + " ".join(map(str, field)) + '") j.val',
            str(d),
            row("ledger", False),
            row("taylor", False),
            row("ledger", True),
            row("taylor", True),
        )
    )


def batch_source(start, cases):
    lines = [
        "module",
        "public import Walk",
        "import LocalEdit.ReadData",
        "",
        "public section",
        "noncomputable section",
        "namespace BeamCert.Walk.Run",
        "set_option maxRecDepth 65536",
        "set_option maxHeartbeats 64000000",
    ]
    checked = []
    for i, case in enumerate(cases, start):
        require(case["i"] == i, "out of order")
        lines += [
            f"def sample{i} : Input := {entry(case)}",
            f"theorem accepted{i} : sample{i}.good = true := by decide +kernel",
        ]
        checked.append(f"accepted{i}")
    names = ", ".join(f"sample{i}" for i in range(start, start + len(cases)))
    lines += [
        f"def batch{start} := [{names}]",
        f"theorem checked{start} : batch{start}.all Input.good = true := by",
        f"  simp only [batch{start}, List.all_cons, List.all_nil, {', '.join(checked)}, Bool.and_self]",
        f"#print axioms checked{start}",
        "end BeamCert.Walk.Run",
    ]
    return "\n".join(lines) + "\n"


def decoder(cases):
    # A binary search tree proposed by Python is just data. The kernel must
    # check its value at every mask, including the initial intact mask.
    states = [[6] * 8] + [r["mask"] for r in cases]
    keys = sorted(
        (sum(z * 7**i for i, z in enumerate(state)), j)
        for j, state in enumerate(states)
    )

    def tree(pairs):
        if len(pairs) == 1:
            return str(pairs[0][1])
        cut = len(pairs) // 2
        return f"(bif i.ble {pairs[cut - 1][0]} then {tree(pairs[:cut])} else {tree(pairs[cut:])})"

    return "def rank (i : ℕ) : ℕ := " + tree(keys)


def aggregate(cases):
    starts = list(range(0, COUNT, BATCH))
    lines = [
        "module",
        "public import Walk",
        *[f"public import WalkBatch{i}" for i in starts],
        *[f"import all WalkBatch{i}" for i in starts],
        "",
        "public section",
        "noncomputable section",
        "namespace BeamCert.Walk.Run",
        "set_option maxRecDepth 65536",
        "set_option maxHeartbeats 64000000",
        decoder(cases),
        "",
    ]

    def join(keys):
        if len(keys) == 1:
            return f"batch{keys[0]}"
        h = len(keys) // 2
        return f"({join(keys[:h])} ++ {join(keys[h:])})"

    lines += [
        "def samples := " + join(starts),
        "theorem accepted : samples.all Input.good = true := by",
        "  simp only [samples, List.all_append, "
        + ", ".join(f"checked{i}" for i in starts)
        + ", Bool.and_self]",
        "theorem transitions : history rank samples = true := by decide +kernel",
        "theorem walk1024 : Complete samples := complete accepted transitions",
        "",
        "#print axioms walk1024",
        "end BeamCert.Walk.Run",
    ]
    return "\n".join(lines) + "\n"


def negative_source():
    # Prove rejection of separately altered versions of the first valid data.
    return """module
public import WalkBatch0
import all WalkBatch0

public section
noncomputable section
namespace BeamCert.Walk.Run
set_option maxRecDepth 65536
set_option maxHeartbeats 64000000

def original := sample0
def perturbed (i : g.Dof) : ℤ := if i.val = 0 then original.x i + 1 else original.x i

def malformed : List Input :=
  [ {original with x := perturbed},
    {original with d := 0},
    {original with design := initial},
    {original with ledger.compliance.hi := ⟨0,1⟩},
    {original with adjoint.tip.lo := ⟨1000,1⟩},
    {original with ledger64.mid.hi := ⟨-1000,1⟩},
    {original with adjoint64.moment.hi := ⟨0,1⟩},
    {original with ledger.moment.y := ⟨0,1⟩} ]

theorem rejects : malformed.length = 8 ∧
    malformed.all (fun c => !c.good) = true := by decide +kernel

#print axioms rejects
end BeamCert.Walk.Run
"""


def make_sources(rows, pilot):
    count = pilot if pilot else COUNT
    stride = min(count, BATCH)
    return {
        f"WalkBatch{i}": batch_source(i, rows[i : min(count, i + stride)])
        for i in range(0, count, stride)
    }


def verify_sources(rows):
    expected = json.loads(DEST.read_text())
    require(expected["input_sha256"] == fingerprint(INP), "archive")
    require(expected["generator"] == fingerprint(Path(__file__)), "generator")
    sources = make_sources(rows, None)
    sources["WalkRun"] = aggregate(rows)
    sources["WalkReject"] = negative_source()
    require({m["module"] for m in expected["files"]} == sources.keys(), "inventory")
    for record in expected["files"]:
        value = sources[record["module"]]
        require(
            record["sha256"] == sha256(value.encode()).hexdigest(), record["module"]
        )
    print(f"Recreated {len(sources)} Lean files including {COUNT} solved systems.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--jobs", type=int, default=1)
    parser.add_argument("--resume", action="store_true")
    parser.add_argument("--pilot", type=int)
    parser.add_argument("--check-source", action="store_true")
    args = parser.parse_args()
    require(
        args.jobs > 0 and (args.pilot is None or 0 < args.pilot <= BATCH),
        "positive jobs and valid pilot",
    )
    rows = [json.loads(line) for line in gzip.open(INP)]
    require(len(rows) == COUNT, "archive length")
    if args.check_source:
        verify_sources(rows)
        return
    work = WORK if args.pilot is None else ROOT / ".work/walk-pilot"
    work.mkdir(exist_ok=True, parents=True)
    env = os.environ.copy()
    lean = sp.check_output(["lake", "env", "which", "lean"], text=True).strip()
    env["LEAN_PATH"] = os.pathsep.join(
        [
            str(work),
            str(GRID),
            sp.check_output(
                ["lake", "env", "printenv", "LEAN_PATH"], text=True
            ).strip(),
        ]
    )
    info = json.loads((GRID / "walk-libs.json").read_text())
    for f, h in info["files"].items():
        require(fingerprint(ROOT / f) == h, f)
    key = sha256(
        json.dumps([info["files"], info["lean"]], sort_keys=True).encode()
    ).hexdigest()

    def build(name, source, expected, deps=""):
        src = work / (name + ".lean")
        obj = work / (name + ".olean")
        meta = work / (name + ".json")
        log = work / (name + ".log")
        digest = sha256(source.encode()).hexdigest()
        proof = {
            "module": name,
            "sha256": digest,
            "imports": key + deps,
            "expected": expected,
        }
        if args.resume and all(f.is_file() for f in (meta, src, obj, log)):
            saved = json.loads(meta.read_text())
            if (
                all(saved[k] == v for k, v in proof.items())
                and fingerprint(src) == digest
                and fingerprint(obj) == saved["olean"]
                and log.read_text().strip() == expected
            ):
                return saved
        src.write_text(source)
        t = time.monotonic()
        with log.open("w") as output:
            rc = sp.run(
                [
                    lean,
                    "-j1",
                    "-s65536",
                    "-DautoImplicit=false",
                    "-DwarningAsError=true",
                    f"--root={work}",
                    "-o",
                    str(obj),
                    str(src),
                ],
                cwd=ROOT,
                env=env,
                stdout=output,
                stderr=sp.STDOUT,
            ).returncode
        elapsed = time.monotonic() - t
        require(rc == 0 and log.read_text().strip() == expected, "inspect " + str(log))
        proof.update(seconds=elapsed, olean=fingerprint(obj))
        meta.write_text(json.dumps(proof, indent=2) + "\n")
        print("Passed", name, f"{elapsed:.2f}s", flush=True)
        return proof

    def batch(pair):
        name, source = pair
        start = int(name.removeprefix("WalkBatch"))
        return build(
            name,
            source,
            f"'BeamCert.Walk.Run.checked{start}' depends on axioms: {AXIOMS}",
        )

    sources = make_sources(rows, args.pilot)
    with ThreadPoolExecutor(args.jobs) as pool:
        files = list(pool.map(batch, sources.items()))
    if args.pilot is not None:
        print("Pilot rows", args.pilot)
        return
    deps = sha256("".join(f["sha256"] for f in files).encode()).hexdigest()
    files.append(
        build(
            "WalkReject",
            negative_source(),
            f"'BeamCert.Walk.Run.rejects' depends on axioms: {AXIOMS}",
            deps,
        )
    )
    files.append(
        build(
            "WalkRun",
            aggregate(rows),
            f"'BeamCert.Walk.Run.walk1024' depends on axioms: {AXIOMS}",
            deps,
        )
    )
    report = dict(
        input_sha256=fingerprint(INP),
        generator=fingerprint(Path(__file__)),
        files=files,
        rows=COUNT,
        batch=BATCH,
        equations=COUNT * 54,
        slots=COUNT * 48,
        retained=sum(48 - sum(k < 6 for k in r["mask"]) for r in rows),
        variants=4,
        checks=COUNT * 4 * 4,
        mutation_tests=8,
        lean=info["lean"],
        sources=info["files"],
    )
    DEST.write_text(json.dumps(report, indent=2) + "\n")
    verify_sources(rows)


if __name__ == "__main__":
    main()
