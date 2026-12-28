"""Check minimal binary64 brackets with Lean, including full corrected fields.

Integer cross-products prove strict inclusion in open gaps. The verifier
also proves that both endpoints are representable and no finite binary64
belongs to that gap. The comparison never relies on float equality alone.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import subprocess
import time
from fractions import Fraction
from hashlib import sha256
from pathlib import Path

from .additional_fields import load, mapped_source
from .diagnostics import binary, interval, records
from .fields import code
from .replay_lean import bracket, row

BASE = Path("results")
HEADERS = [
    "import LocalEdit.Displayed",
    "open LocalEdit.Witness LocalEdit.Replay LocalEdit.Observed LocalEdit.Binary64",
    "set_option maxRecDepth 65536",
    "set_option maxHeartbeats 64000000",
]
AXIOMS = ["propext", "Classical.choice", "Quot.sound"]


def gap(lo, hi):
    if not math.isfinite(lo) or math.nextafter(lo, math.inf) != hi:
        raise ValueError("display does not consist of consecutive finite endpoints")
    x, y = Fraction(lo), Fraction(hi)
    d = y - x
    p = d.denominator.bit_length() - 1
    a = x / d
    if d.numerator != 1 or a.denominator != 1:
        raise ValueError("unexpected step")
    return bracket((str(a.numerator), str(p)))


def screen(item):
    return bracket(gap(a, b) for a, b in binary(interval(item)))


def original():
    for r in records(BASE, "exact"):
        yield r
    for key in ("grouped", "gram"):
        for r in records(BASE, "quartic", count=1024):
            yield {**r[key], "truth": r["truth"]}


def evidence(rows, offset, block=8):
    lines, names = list(HEADERS), []
    for i in range(0, len(rows), block):
        m = offset + i
        entries = [bracket((screen(r), row(r))) for r in rows[i:i + block]]
        name = f"best{m}"
        lines.extend([
            f"def items{m} : List Evidence := [",
            ",\n".join(entries),
            "]",
            f"theorem {name} : ∀ e ∈ items{m}, e.proves := evidence (by decide +kernel)",
            f"#print axioms {name}",
        ])
        names.append(name)
    return lines, names, 0, 0


def solution(items, mesh):
    data, names = list(HEADERS), []
    equations = elements = 0
    for item in items:
        namespace = f"Transfer{item['i']}" if mesh is None else f"Cap{item['i']}"
        r = {**item, **item["correct"]}
        if mesh is None:
            lines, n, count = mapped_source(r)
            lines = lines[:-2]
        else:
            text, n, count = code(mesh, r)
            lines = [s for s in text.splitlines() if s.startswith("noncomputable def ")]
            lines += [
                "noncomputable def probes : Rows := ⟨[(model.tip,1)],[(model.mid,1)],1⟩",
                "noncomputable def box : Row := bounds",
            ]
        equations += n
        elements += count
        wider = row({**item["merge"], "truth": ["0"] * 4})
        data.extend([
            f"namespace {namespace}",
            *lines,
            "noncomputable def merged : Row := " + wider,
            "def shown : Screen := " + screen(r),
            "theorem narrowest : Optimal model probes box merged shown :=",
            "  optimal (by decide +kernel) (by decide +kernel) (by decide +kernel)",
            "#print axioms narrowest",
            f"end {namespace}",
        ])
        names.append(f"{namespace}.narrowest")
    return data, names, equations, elements


def dataset(name):
    if name == "archive":
        return None, list(original())
    mesh, _, items = load(BASE, name)
    rows = records(BASE, "correction")
    for item, r in zip(items, rows[:1024] if mesh is None else rows[1024:], strict=True):
        if (r["group"], r["index"]) != (item["group"], item["i"]):
            raise ValueError("different model order")
        item.update(r)
    return mesh, items


def replay(path, generated, env, lean, resume):
    lines, names, n, elems = generated
    raw = ("\n".join(lines) + "\n").encode()
    digest = sha256(raw).hexdigest()
    expect = [f"'{nm}' depends on axioms: [{', '.join(AXIOMS)}]" for nm in names]
    meta = path.with_suffix(".json")
    log = path.with_suffix(".log")
    if resume and meta.exists() and log.exists() and path.exists():
        prev = json.loads(meta.read_text())
        if (raw == path.read_bytes() and prev["sha256"] == digest
                and log.read_text().splitlines() == expect):
            return prev
    path.write_bytes(raw)
    start = time.monotonic()
    with log.open("w") as out:
        proc = subprocess.run([lean, "-s65536", "-j1", str(path)], env=env, stdout=out,
                              stderr=subprocess.STDOUT)
    if proc.returncode or log.read_text().splitlines() != expect:
        raise RuntimeError(f"kernel replay failed, inspect {log}")
    result = dict(sha256=digest, seconds=time.monotonic() - start, equations=n, elements=elems,
                  checks=len(names))
    meta.write_text(json.dumps(result) + "\n")
    return result


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("name", choices=["archive", "mapped", "portcap"])
    cli.add_argument("--batch", type=int)
    cli.add_argument("--limit", type=int)
    cli.add_argument("--resume", action="store_true")
    args = cli.parse_args()
    work = Path(".work/display")
    work.mkdir(exist_ok=True, parents=True)
    k = args.batch or {"archive": 192, "mapped": 24, "portcap": 16}[args.name]
    if k < 1 or (args.limit is not None and args.limit < 1):
        cli.error("positive batch and limit required")
    env = os.environ.copy()
    env["LEAN_PATH"] = subprocess.check_output(
        ["lake", "env", "printenv", "LEAN_PATH"], text=True
    ).strip()
    lean = subprocess.check_output(["lake", "env", "which", "lean"], text=True).strip()
    mesh, rows = dataset(args.name)
    rows = rows[:args.limit]
    batches = []
    for i in range(0, len(rows), k):
        part = rows[i:i+k]
        source = evidence(part, i) if args.name == "archive" else solution(part, mesh)
        path = work / f"{args.name}_{i}_{i + len(part)-1}.lean"
        run = replay(path, source, env, lean, args.resume)
        batches.append(dict(offset=i, count=len(part), **run))
        print(args.name, i + len(part), "/", len(rows), f"{run['seconds']:.1f}s", flush=True)
    report = dict(dataset=args.name, rows=len(rows), optimal_intervals=4*len(rows),
                  axioms=AXIOMS, batches=batches)
    for key in ("equations", "elements", "checks"):
        report[key] = sum(b[key] for b in batches)
    dst = work if args.limit else BASE
    (dst / f"display-{args.name}.json").write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    main()

