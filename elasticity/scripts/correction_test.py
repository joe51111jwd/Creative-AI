"""Audit the sharper signed intervals and one exact residual correction.

Uses the archived inverse and initial vector verbatim, with no proposal
search. The full solves are those archived in port.jsonl.gz. All endpoint
tests run again independently with fractions.Fraction.
"""

from __future__ import annotations

import argparse
import gzip
import json
import math
from hashlib import sha256
from pathlib import Path
from time import process_time_ns

from .diagnostics import Audit, binary, interval, records

ROOT = Path("results")
RAW = ROOT / "correction.jsonl.gz"
REPORT = ROOT / "correction.json"
PORT = ROOT / "port.jsonl.gz"


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def compare(archive, source):
    audit = Audit()
    audit.series("base", ((i, row, row["truth"]) for i, row in enumerate(source)))
    raw_change = {}
    bounds_change = {}
    wider = {}
    for mode in ["merge", "correct"]:
        audit.series(
            mode,
            ((i, row[mode], source[i]["truth"]) for i, row in enumerate(archive)),
        )
        raw_change[mode] = [0] * 4
        bounds_change[mode] = [0] * 4
        wider[mode] = []
        for i, row in enumerate(archive):
            old, new = interval(source[i]), interval(row[mode])
            if (row["group"], row["index"]) != (source[i]["group"], source[i]["index"]):
                raise ValueError("case order")
            for j, ((a, b), (c, d)) in enumerate(zip(old, new, strict=True)):
                if c < a or b < d:
                    wider[mode].append([i, j])
                raw_change[mode][j] += int(d - c < b - a)
            for j, ((a, b), (c, d)) in enumerate(zip(binary(old), binary(new), strict=True)):
                bounds_change[mode][j] += int(d - c < b - a)
    return dict(
        base_sha256=digest(PORT),
        archive_sha256=digest(RAW),
        stages=audit.studies,
        misses=audit.misses,
        raw_tighter=raw_change,
        displayed_tighter=bounds_change,
        not_subset=wider,
        elapsed_cpu_s={k: math.fsum(row[k]["ns"] for row in archive) / 1e9
                       for k in ("merge", "correct")},
    )


def run(source, n, seed):
    from editbounds.correction import correct
    from scripts.port_test import ROOT_BITS, _cases, _decode

    with gzip.open(RAW, "wt") as out:
        for i, (old, case) in enumerate(zip(source, _cases(n, seed, {}), strict=True)):
            if (old["group"], old["index"]) != (case.group, case.index):
                raise ValueError("different order from original trials")
            item = dict(group=case.group, index=case.index)
            trial = _decode(old)
            for steps, mode in enumerate(["merge", "correct"]):
                start = process_time_ns()
                c = correct(case.port, case.edit, trial, steps=steps, bits=ROOT_BITS)
                elapsed = process_time_ns() - start
                item[mode] = dict(ns=elapsed, lo=list(map(str, c.lo)), hi=list(map(str, c.hi)))
            out.write(json.dumps(item, separators=(",", ":")) + "\n")
            if i % 256 == 255:
                print("Checked", i + 1, flush=True)


def main(check):
    meta = json.loads((ROOT / "port.json").read_text())
    if digest(PORT) != meta["archive_sha256"]:
        raise ValueError("bad port input")
    n = meta["cases_per_family"]
    source = records(ROOT, "port", count=2*n)
    if not check:
        run(source, n, meta["seed"])
    archive = records(ROOT, "correction", count=2*n)
    report = compare(archive, source)
    if check:
        if report != json.loads(REPORT.read_text()):
            raise ValueError("correction report mismatch")
    else:
        REPORT.write_text(json.dumps(report, indent=2) + "\n")
    print("Misses", len(report["misses"]), "not nested",
          {k: len(v) for k, v in report["not_subset"].items()})
    for name, item in report["stages"].items():
        print(name, item["tightest_binary64"])
    if report["misses"]:
        raise ArithmeticError("misses")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--check", action="store_true")
    main(cli.parse_args().check)

