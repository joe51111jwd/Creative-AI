"""Screen the same edits for four single-constraint design problems.

The incumbent is the intact beam for each problem. Its true work and its
corresponding signed reading set the threshold. There is no threshold fitting.
Reproduce all four strip bounds from the old field before testing rejections.
"""

from __future__ import annotations

import argparse
import gzip
import json
from collections import Counter
from hashlib import sha256
from pathlib import Path
from time import process_time_ns

from editbounds.joint import screen
from editbounds.model import Q
from editbounds.reference import ExactFull

from .envelope_test import COUNT, NAMES, PROBES, M, dipole, full, predict, stream


def trial(folder):
    path = folder / "envelope.jsonl.gz"
    source = json.loads((folder / "envelope.json").read_text())
    if (
        sha256(path.read_bytes()).hexdigest() != source["sha256"]
        or source["cases"] != COUNT
    ):
        raise ValueError("unexpected input")
    model = ExactFull(M)
    intact = full(model)
    gapped = full(model, gapped=True)
    baseline = source["op_counts"]
    best = intact[1]
    cases = []
    for j in range(2):
        for sign in [1, -1]:
            limit = sign * intact[0][PROBES[j]]
            cases.append((j, sign, limit, Counter()))
    misses = []
    witnesses = []
    cpu = 0
    with gzip.open(path, "rt") as f:
        for i, (line, item) in enumerate(zip(f, stream(COUNT), strict=True)):
            row = json.loads(line)
            if row["i"] != i or row["edit"] != list(item):
                raise ValueError("edit discrepancy")
            anchor = gapped if item[0] == "add" else intact
            pred, box, _, _ = predict(anchor, item, "strip")
            if [[str(v) for v in pair] for pair in box] != row["patches"]["strip"][
                "bounds"
            ]:
                raise ValueError("strip bounds changed")
            v, C, _ = anchor
            work = C + sum(d * v[k] for k, d in dipole(item[1], item[3]).items())
            truth = list(map(Q, row["truth"]))
            for k, (j, sgn, limit, tally) in enumerate(cases):
                t0 = process_time_ns()
                out = screen(
                    pred,
                    best,
                    point=j,
                    old_value=v[PROBES[j]],
                    trial_work=work,
                    limit=limit,
                    sign=sgn,
                )
                cpu += process_time_ns() - t0
                tally[out.reason] += 1
                better = truth[0] < best and sgn * truth[j + 1] <= limit
                tally["would_improve"] += int(better)
                if out.discard and better:
                    misses.append([i, k])
                if out.reason == "joint":
                    witnesses.append(dict(i=i, problem=k, weight=str(out.weight)))
            if (i + 1) % 256 == 0:
                print(i + 1, "/", COUNT, flush=True)
    return dict(
        archive_sha256=source["sha256"],
        cases=COUNT,
        edits=baseline,
        best=str(best),
        problems=[
            dict(key=NAMES[j + 1], sign=sign, limit=str(limit), tally=tally)
            for j, sign, limit, tally in cases
        ],
        witnesses=witnesses,
        false_discards=misses,
        decision_cpu_ns=cpu,
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--folder", type=Path, default=Path("results"))
    p.add_argument("--check", action="store_true")
    a = p.parse_args()
    result = trial(a.folder)
    for problem in result["problems"]:
        print(problem["key"], problem["sign"], problem["tally"])
    print(
        "false discards",
        result["false_discards"],
        "new exclusions",
        len(result["witnesses"]),
    )
    path = a.folder / "joint.json"
    if a.check:
        saved = json.loads(path.read_text())
        if any(result[k] != saved[k] for k in result if k != "decision_cpu_ns"):
            raise ValueError("stored decisions changed")
    else:
        path.write_text(json.dumps(result, indent=2) + "\n")
    if result["false_discards"]:
        raise ArithmeticError("unsafe discard")


if __name__ == "__main__":
    main()
