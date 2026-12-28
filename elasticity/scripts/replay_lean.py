#!/usr/bin/env python3
"""Materialize and prove the rational comparisons with 'decide +kernel'.

Run from the project root after lake build. To avoid committing 20 MB of
generated source the Lean inputs are recreated from the archived rationals.
This command intentionally never uses native_decide.
"""
from __future__ import annotations

import argparse
from fractions import Fraction
import gzip
from hashlib import sha256
import json
import os
from pathlib import Path
import subprocess
import time


def bracket(values):
    return "⟨" + ",".join(values) + "⟩"


def frac(value):
    x = Fraction(value)
    return bracket((str(x.numerator), str(x.denominator)))


def row(item):
    if any(len(item[k]) != 4 for k in ["lo", "truth", "hi"]):
        raise ValueError("expected four outputs")
    return bracket(bracket(frac(item[k][i]) for k in ["lo", "truth", "hi"])
                   for i in range(4))


def generate(items, block):
    text = ["import LocalEdit.RationalChecks", "open LocalEdit.Replay",
            "set_option maxRecDepth 16384", "set_option maxHeartbeats 16000000",
            "set_option linter.unusedVariables false"]
    for i in range(0, len(items), block):
        bid = items[i]["i"]
        text.extend([f"def rows{bid} : List Row := [",
                     ",\n".join(row(t) for t in items[i:i+block]), "]",
                     f"theorem checked{bid} : ∀ r ∈ rows{bid}, Valid r :=",
                     "  batch_sound (by decide +kernel)",
                     f"#print axioms checked{bid}"])
    return "\n".join(text)+"\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--folder", type=Path, default=Path("results"))
    parser.add_argument("--output", type=Path, default=Path(".work/replay"))
    parser.add_argument("--batch", type=int, default=256)
    parser.add_argument("--block", type=int, default=16)
    parser.add_argument("--limit", type=int)
    parser.add_argument("--only", choices=["exact", "dispersed"])
    args = parser.parse_args()
    if min(args.batch, args.block, args.limit or 1) <= 0:
        parser.error("positive batch sizes required")
    args.output.mkdir(exist_ok=True, parents=True)
    env = os.environ.copy()
    env["LEAN_PATH"] = subprocess.check_output(["lake", "env", "printenv", "LEAN_PATH"],
                                               text=True).strip()
    lean = subprocess.check_output(["lake", "env", "which", "lean"], text=True).strip()
    logs = []
    for name in ([args.only] if args.only else ["exact", "dispersed"]):
        source = args.folder/(name+".jsonl.gz")
        with gzip.open(source, "rt") as stream:
            items = [json.loads(line) for line in stream]
        if len(items) != json.loads((args.folder/(name+".json")).read_text())["count"]:
            raise RuntimeError("truncated input")
        items = items[:args.limit]
        if not items or [r["i"] for r in items] != list(range(len(items))):
            raise RuntimeError("invalid case numbering")
        for start in range(0, len(items), args.batch):
            part = items[start:start+args.batch]
            file = args.output/f"{name}_{start}.lean"
            file.write_text(generate(part, args.block))
            t = time.perf_counter()
            proc = subprocess.run([lean, "-j1", str(file)], env=env,
                                  stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
            file.with_suffix(".log").write_text(proc.stdout)
            proved = proc.stdout.count("depends on axioms:") + proc.stdout.count("does not depend on any axioms")
            if (proc.returncode != 0 or "sorryAx" in proc.stdout or "ofReduceBool" in proc.stdout or
                    proved != (len(part) + args.block-1)//args.block):
                raise RuntimeError(f"failed batch, see {file.with_suffix('.log')}")
            logs.append(dict(dataset=name, start=start, rows=len(part), theorems=proved,
                             seconds=time.perf_counter()-t,
                             sha256=sha256(file.read_bytes()).hexdigest(),
                             axioms=sorted(set(s.split("axioms:")[-1].strip()
                                 for s in proc.stdout.splitlines() if "depends on axioms:" in s))))
            print(f"{name} {start}–{start+len(part)-1}: {proved} theorems, {logs[-1]['seconds']:.2f}s",
                  flush=True)
    dest = args.output if args.only or args.limit else args.folder
    (dest/"lean-replay.json").write_text(json.dumps(logs, indent=2)+"\n")


if __name__ == "__main__":
    main()

