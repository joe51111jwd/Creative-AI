"""Two online decision policies followed by an independent all-exact control."""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import os
from collections import Counter
from dataclasses import asdict
from pathlib import Path
from random import Random
from time import perf_counter_ns, process_time_ns

from threadpoolctl import threadpool_limits

from editbounds import Bounds
from editbounds.model import Mesh, Q
from editbounds.reference import ExactFull, exact_misses
from editbounds.stream import DEFAULT, Stream

MESH = Mesh(5, 3, 2)
SEED = 391704637
BUDGET = 8
CAP = Q(101, 100)
MODES = ("projected", "ledger")
BITS, BINS = 160, 4


def _starts():
    gen = Random(SEED)
    for _ in range(512):
        cells = gen.sample(range(MESH.nc), BUDGET)
        yield tuple(sorted(6 * c + gen.randrange(6) for c in cells))


class _Moves:
    """A random permutation of all admissible moves for each new incumbent."""

    def __init__(self):
        self.gen = Random(SEED + 1)
        self.parent = None

    def draw(self, parent):
        if parent != self.parent:
            existing = {h // 6 for h in parent}
            self.moves = [
                (a, b)
                for a in parent
                for b in range(MESH.nc * 6)
                if a != b and (a // 6 == b // 6 or b // 6 not in existing)
            ]
            self.gen.shuffle(self.moves)
            self.parent = parent
        if not self.moves:
            raise RuntimeError("all one-swap neighbors have been tried")
        return self.moves.pop()


def _clock():
    return process_time_ns(), perf_counter_ns()


def _elapsed(stamp):
    c, w = _clock()
    return {"cpu_ns": c - stamp[0], "wall_ns": w - stamp[1]}


def _text(a):
    return list(map(str, a))


def _policy(mode, count):
    start = _clock()
    chain = Stream(
        MESH, _starts(), CAP, projected=mode == "projected", bins=BINS, bits=BITS
    )
    moves = _Moves()
    setup = _elapsed(start)
    records = []
    stamp = _clock()
    for i in range(count):
        move = moves.draw(chain.holes)
        before = chain._head
        d = chain.step(*move)
        if d.action != "update" and chain._head is not before:
            raise ArithmeticError("rejected transaction replaced parent")
        records.append((move, d, chain.holes))
        if (i + 1) % 128 == 0:
            print(mode, i + 1, _elapsed(start), flush=True)
    timing = {"setup": setup, "steps": _elapsed(stamp), "total": _elapsed(start)}
    data = []
    for move, d, after in records:
        probes = []
        for p in d.probes:
            part = {"name": p.name, "cpu_ns": p.cpu_ns, "wall_ns": p.wall_ns}
            if p.box is not None:
                part.update(lo=_text(p.box.lo), hi=_text(p.box.hi))
            if p.truth is not None:
                part.update(truth=_text(p.truth))
            probes.append(part)
        data.append(
            {
                "move": move,
                "candidate": d.candidate,
                "after": after,
                "action": d.action,
                "reason": d.reason,
                "probes": probes,
            }
        )
    return chain.startup, data, timing


def _control(count):
    """Generate an exact-only trajectory without seeing either policy's records."""
    start = _clock()
    full = ExactFull(MESH)
    startup = []
    for holes in _starts():
        best = full.solve(holes=holes)
        startup.append((holes, best))
        if best[-1] <= CAP**4:
            break
    else:
        raise ArithmeticError("no feasible exact start")
    moves = _Moves()
    setup = _elapsed(start)
    stamp = _clock()
    records = []
    for i in range(count):
        a, b = moves.draw(holes)
        candidate = tuple(sorted((set(holes) - {a}) | {b}))
        y = full.solve(holes=candidate)
        if y[-1] <= CAP**4 and y[0] < best[0]:
            holes, best = candidate, y
        records.append((candidate, y))
        if (i + 1) % 128 == 0:
            print("full", i + 1, _elapsed(start), flush=True)
    timing = {"setup": setup, "steps": _elapsed(stamp), "total": _elapsed(start)}
    return startup, records, timing, full


def _point(y):
    return {"work": float(y[0]), "stress": float(y[-1]) ** 0.25}


def _score(rows, setup):
    """Regenerate legal moves. Check every actual probe against the full solves."""
    draws = iter(_starts())
    for i, (holes, truth) in enumerate(setup):
        if tuple(holes) != next(draws) or (Q(truth[-1]) <= CAP**4) != (
            i == len(setup) - 1
        ):
            raise ValueError("bad initialization")
    initial = tuple(holes)
    y0 = tuple(map(Q, truth))
    stats = {}
    errors = []
    for mode in (*MODES, "full"):
        moves = _Moves()
        head, best = initial, y0
        # Only the parent's work interval and feasibility enter Policy.action.
        incumbent = Bounds((*best[:3], Q(0)), (*best[:3], CAP))
        visited = set()
        accepted = []
        tally = Counter()
        stage_calls = Counter()
        decisions = Counter()
        cpu, wall = Counter(), Counter()
        for i, row in enumerate(rows):
            data = row.get(mode)
            a, b = moves.draw(head)
            candidate = tuple(sorted([b, *(h for h in head if h != a)]))
            visited.add(candidate)
            if row["i"] != i or len({h // 6 for h in candidate}) != BUDGET:
                raise ValueError("bad move or sequence")
            if candidate != tuple(row["candidate"]):
                errors.append([mode, i, "different from exact trajectory"])
            refs = [(row["candidate"], row["truth"]), *row.get("additional", [])]
            y = next(tuple(map(Q, vals)) for h, vals in refs if tuple(h) == candidate)
            feasible = y[-1] <= CAP**4
            better = y[0] < best[0]
            want = feasible and better
            tally["infeasible"] += not feasible
            tally["better_but_infeasible"] += better and not feasible
            tally["ties"] += y[0] == best[0]
            if mode == "full":
                action = "update" if want else "discard"
                stage_calls["exact"] += 1
            else:
                if (
                    tuple(data["move"]) != (a, b)
                    or tuple(data["candidate"]) != candidate
                ):
                    raise ValueError("wrong proposal")
                probes = data["probes"]
                sequence = [
                    "ledger",
                    *(["green"] if mode == "projected" else []),
                    "exact",
                    "parent",
                ]
                if [p["name"] for p in probes] != sequence[: len(probes)]:
                    errors.append([mode, i, "wrong escalation order"])
                for j, probe in enumerate(probes):
                    name = probe["name"]
                    cpu[name] += probe["cpu_ns"]
                    wall[name] += probe["wall_ns"]
                    stage_calls[name] += 1
                    if "lo" in probe:
                        box = Bounds(
                            tuple(map(Q, probe["lo"])), tuple(map(Q, probe["hi"]))
                        )
                        verdict = DEFAULT.action(
                            box, incumbent, stress_limit=CAP, require_verdict=True
                        )
                        expected = data["action"] if j == len(probes) - 1 else "resolve"
                        if verdict != expected:
                            errors.append(
                                [mode, i, name, "unjustified action", verdict, expected]
                            )
                        bad = exact_misses(box, y)
                        tally["box_checks"] += 1
                        if bad:
                            errors.append([mode, i, name, "miss", bad])
                    elif "truth" in probe:
                        if tuple(map(Q, probe["truth"])) != (
                            best if name == "parent" else y
                        ):
                            errors.append([mode, i, name, "different full solve"])
                    else:
                        tally["failed_probes"] += 1
                action = data["action"]
                reason = data["reason"]
                stage = data["probes"][-1]["name"]
                decisions[f"{stage}_{reason}"] += 1
                if action == "discard" and stage in ("green", "ledger"):
                    tally["local_discards"] += 1
                    if reason in ("stress", "worse"):
                        tally["strict_local_exclusions"] += 1
                    if (reason == "stress" and feasible) or (
                        reason == "worse" and y[0] <= best[0]
                    ):
                        errors.append([mode, i, "wrong strict exclusion"])
            if action == "update":
                if mode != "full":
                    if stage in ("ledger", "green"):
                        incumbent = box
                    else:
                        incumbent = Bounds((*y[:3], Q(0)), (*y[:3], CAP))
                accepted.append(i)
                head, best = candidate, y
            tally["false_prunes"] += want and action == "discard"
            tally["false_updates"] += not want and action == "update"
            tally["undecided"] += action == "undecided"
            tally["undecided_ties"] += action == "undecided" and y[0] == best[0]
            if (action == "update") != want or action not in ("update", "discard"):
                errors.append([mode, i, "wrong decision", action, want])
            if mode != "full" and tuple(data["after"]) != head:
                errors.append([mode, i, "wrong state"])
        stats[mode] = dict(
            tally,
            accepted=accepted,
            updates=len(accepted),
            distinct_candidates=len(visited),
            calls=dict(stage_calls),
            exact_calls_total=len(setup) + stage_calls["exact"] + stage_calls["parent"],
            stage_decisions=dict(decisions),
            stage_cpu_ns=dict(cpu),
            stage_wall_ns=dict(wall),
            final_holes=list(head),
            final=_point(best),
            improvement_pct=float((1 - best[0] / y0[0]) * 100),
        )
    return {
        "initial_holes": list(initial),
        "initial": _point(y0),
        "startup_calls": len(setup),
        "stats": stats,
        "errors": errors,
    }


def _hash(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _record(stem, count):
    raw, report = stem.with_suffix(".jsonl.gz"), stem.with_suffix(".json")
    if raw.exists() or report.exists() or count <= 0:
        raise ValueError("use a new stem and positive attempt count")
    start = _clock()
    policies, timings, starts = {}, {}, {}
    for mode in MODES:
        starts[mode], policies[mode], timings[mode] = _policy(mode, count)
    setup, references, timings["full"], full = _control(count)
    if any(v != setup for v in starts.values()):
        raise ArithmeticError("startup solutions differ")
    initial = [(h, _text(y)) for h, y in setup]
    rows = []
    extra = 0
    raw.parent.mkdir(exist_ok=True, parents=True)
    with (
        raw.open("xb") as dest,
        gzip.GzipFile(filename="", mode="wb", fileobj=dest, mtime=0) as out,
    ):
        out.write((json.dumps(initial) + "\n").encode())
        for i, (candidate, y) in enumerate(references):
            row = {"i": i, "candidate": candidate, "truth": _text(y)}
            extra_cases = set()
            for mode in MODES:
                row[mode] = policies[mode][i]
                extra_cases.add(row[mode]["candidate"])
            # Even divergent proposals receive a fresh rational audit.
            extra_cases.discard(candidate)
            if extra_cases:
                row["additional"] = [
                    (h, _text(full.solve(holes=h))) for h in sorted(extra_cases)
                ]
                extra += len(extra_cases)
            rows.append(row)
            out.write((json.dumps(row, separators=(",", ":")) + "\n").encode())
    result = _score(rows, initial)
    result.update(
        mesh=asdict(MESH),
        count=count,
        seed=SEED,
        budget=BUDGET,
        limit=str(CAP),
        absolute=_text(DEFAULT.absolute),
        bits=BITS,
        bins=BINS,
        extra_verification_calls=extra,
        timings=timings,
        archive_sha256=_hash(raw),
        runner_sha256=_hash(Path(__file__)),
        stream_sha256=_hash(
            Path(__file__).resolve().parents[1] / "editbounds" / "stream.py"
        ),
        nice=os.nice(0),
        cpu=sorted(os.sched_getaffinity(0)),
        combined=_elapsed(start),
    )
    report.write_text(
        json.dumps(result, indent=2, sort_keys=True, allow_nan=False) + "\n"
    )


def check(stem):
    raw = stem.with_suffix(".jsonl.gz")
    result = json.loads(stem.with_suffix(".json").read_text())
    if _hash(raw) != result["archive_sha256"]:
        raise ValueError("archive hash mismatch")
    with gzip.open(raw, "rt") as f:
        setup = json.loads(next(f))
        rows = [json.loads(line) for line in f]
    if len(rows) != result["count"]:
        raise ValueError("bad record count")
    for key, value in _score(rows, setup).items():
        if value != result[key]:
            raise ValueError(f"bad summary at {key}")
    for mode, s in result["stats"].items():
        print(
            mode,
            "updates",
            s["updates"],
            "exact calls",
            s["exact_calls_total"],
            s["stage_decisions"],
        )
    if result["errors"]:
        raise ArithmeticError("see archived stream errors")
    return result


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--stem", type=Path, default=Path("results/stream"))
    p.add_argument("--count", type=int, default=1024)
    p.add_argument("--check", action="store_true")
    p.add_argument("--cpu", type=int, default=None)
    args = p.parse_args()
    allowed = os.sched_getaffinity(0)
    cpu = min(allowed) if args.cpu is None else args.cpu
    if cpu not in allowed:
        raise ValueError("requested CPU unavailable")
    os.sched_setaffinity(0, {cpu})
    with threadpool_limits(limits=1):
        if not args.check:
            _record(args.stem, args.count)
        check(args.stem)


if __name__ == "__main__":
    main()
