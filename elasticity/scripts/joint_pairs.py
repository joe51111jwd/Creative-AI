"""All ordered pairs of distinct query indices, four objectives with one signed cap.

A retrospective stress test of the separating-line rule, not an online search.
The RHS of each comparison is a hypothetical, exactly known feasible incumbent.
Its own signed reading sets the maximum. Distinct indices can describe the
same loading and geometry. No ordinary floats participate in comparisons.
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

from .envelope_test import (
    COUNT,
    NAMES,
    PROBES,
    ExactFull,
    M,
    Q,
    dipole,
    full,
    predict,
    stream,
)


def study(folder):
    path = folder / "envelope.jsonl.gz"
    digest = sha256(path.read_bytes()).hexdigest()
    info = json.loads((folder / "envelope.json").read_text())
    if digest != info["sha256"] or COUNT != info["cases"]:
        raise ValueError("archive changed")
    with gzip.open(path, "rt") as f:
        rows = list(map(json.loads, f))
    data = [list(map(Q, r["truth"][:3])) for r in rows]
    model = ExactFull(M)
    intact = full(model)
    gapped = full(model, gapped=True)
    cases = [(j, s, Counter(), set()) for j in range(2) for s in (1, -1)]
    false = []
    joint = []
    elapsed = process_time_ns()
    for i, (r, item) in enumerate(zip(rows, stream(COUNT), strict=True)):
        if r["i"] != i or r["edit"] != list(item):
            raise ValueError("different edit stream")
        anchor = gapped if item[0] == "add" else intact
        v, old, _ = anchor
        trial = old + sum(d * v[k] for k, d in dipole(item[1], item[3]).items())
        pred, box, _, _ = predict(anchor, item, "strip")
        if [[str(v) for v in pair] for pair in box] != r["patches"]["strip"]["bounds"]:
            raise ValueError("predictions disagree")
        for p, (j, sign, tally, extra) in enumerate(cases):
            old_probe = v[PROBES[j]]
            truth_work = data[i][0]
            truth_reading = data[i][1 + j] * sign
            for k, y in enumerate(data):
                if i == k:
                    continue
                best = y[0]
                limit = sign * y[1 + j]
                out = screen(
                    pred,
                    best,
                    point=j,
                    old_value=old_probe,
                    trial_work=trial,
                    sign=sign,
                    limit=limit,
                )
                tally[out.reason] += 1
                if out.discard and truth_work < best and truth_reading <= limit:
                    false.append([i, k, p])
                if out.reason == "joint":
                    extra.add(i)
                    joint.append(
                        dict(
                            candidate=i, incumbent=k, problem=p, weight=str(out.weight)
                        )
                    )
        if (i + 1) % 128 == 0:
            print(i + 1, "/", COUNT, flush=True)
    totals = sum((t for _, _, t, _ in cases), Counter())
    if sum(totals.values()) != 4 * COUNT * (COUNT - 1) or totals["joint"] != len(joint):
        raise ArithmeticError("inconsistent counts")
    return dict(
        archive_sha256=digest,
        query_count=COUNT,
        pairs_per_problem=COUNT * (COUNT - 1),
        problems=[
            dict(name=NAMES[j + 1], sign=s, tally=t, extra_query_ids=len(e))
            for j, s, t, e in cases
        ],
        totals=totals,
        discards=sum(totals.values()) - totals["retain"],
        false_discards=false,
        joint_cases=joint,
        cpu_ns=process_time_ns() - elapsed,
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--folder", type=Path, default=Path("results"))
    p.add_argument("--check", action="store_true")
    a = p.parse_args()
    result = study(a.folder)
    output = a.folder / "joint-pairs.json"
    if a.check:
        saved = json.loads(output.read_text())
        if any(saved[k] != v for k, v in result.items() if k != "cpu_ns"):
            raise ValueError("different pair decisions")
    else:
        output.write_text(json.dumps(result, indent=2) + "\n")
    print(
        result["totals"],
        result["cpu_ns"] / 10**9,
        "s",
        len(result["false_discards"]),
        "wrong",
    )
    if result["false_discards"]:
        raise ArithmeticError("unsafe discard")


if __name__ == "__main__":
    main()
