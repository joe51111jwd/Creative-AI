"""Fresh exact full-model references for the universal reduced-system checker."""

from __future__ import annotations

import argparse
import base64
import gzip
import hashlib
import json
import os
import platform
import struct
from dataclasses import dataclass
from itertools import product
from pathlib import Path
from random import Random
from resource import RUSAGE_SELF, getrusage
from statistics import mean, median
from time import process_time_ns as now

from threadpoolctl import threadpool_limits

from editbounds import Bounds, Region, Tet, Uncertified
from editbounds.binary import rational
from editbounds.examples import beam_probes, beam_region, cap_region
from editbounds.model import COORDS, EPS, QM, TETS, Design, Fin, Mesh, Q
from editbounds.port import Edit, Port, Trial
from editbounds.reference import ExactFull, exact_misses, tensor_element, tensor_moment
from editbounds.singular import RationalExterior

SEED = 202612281047
TRACE = (4, 6, 7)
TDOFS = tuple(product(TRACE, range(3)))
KINDS = ("matching", "interpolated", "constrained", "signed")
ROOT = Path("results/port")
RADIUS_BITS = 160
ROOT_BITS = 128


def _base():
    xyz = dict(enumerate(COORDS))
    fixed = frozenset(product(range(4), range(3)))
    loads = {(5, 0): Q(2, 9), (5, 2): Q(-1, 7), (4, 1): Q(1, 6)}
    obs = ({(5, 1): Q(3, 7), (6, 2): -1}, {(4, 0): 1, (7, 2): Q(-2, 3)})
    cells = [Tet(t, Q(5 + i, 8), Q(3, 7)) for i, t in enumerate(TETS)]
    return Region(xyz, cells, fixed, loads), obs


def _patch(rng, i):
    kind = KINDS[i % 4]
    xyz = {n: COORDS[n] for n in TRACE}
    height = Q(1, 16) if (i // 4) % 23 == 0 else Q(rng.randrange(12, 100), 32)
    xyz[8] = (1 + height, Q(rng.randrange(8, 32), 32), Q(rng.randrange(1, 25), 32))
    tets = [(*TRACE, 8)]
    # Vary the number of new interior vertices, including a two-level refinement.
    for v in range(9, 9 + (i // 4) % 3):
        t = tets.pop(rng.randrange(len(tets)))
        xyz[v] = tuple(sum(Q(xyz[n][j]) for n in t) / 4 for j in range(3))
        tets.extend((*t[:k], *t[k + 1 :], v) for k in range(4))
    cells = []
    for t in tets:
        mu = Q(rng.randrange(3, 25), 8)
        lam = rng.choice((-mu / 3, Q(0), mu, 2 * mu))
        cells.append(Tet(t, mu, lam))
    fixed = frozenset(product([4], range(3))) if kind == "constrained" else frozenset()
    g = {
        (8, 0): -1 - Q(i + 1, 4096),
        (8, 2): Q(rng.randrange(-8, 9), 9),
        (max(xyz), 1): Q(rng.randrange(-12, 13), 11),
        (6, 0): Q(1, 12),
    }
    obs = (
        {(8, 2): Q(-4, 5), (7, 0): Q(1, 3)},
        {(max(xyz), 0): Q(rng.randrange(-5, 6), 4), (6, 1): Q(-2, 7)},
    )
    part = Region(xyz, cells, fixed, g)
    dofs = tuple(d for d in product(xyz, range(3)) if d not in fixed)
    ids = {d: k for k, d in enumerate(dofs)}
    R = QM(9, len(dofs))
    a = Q(rng.randrange(1, 6), 16)
    b = Q(rng.randrange(1, 5), 32)
    for k, (n, j) in enumerate(TDOFS):
        if (n, j) in fixed:
            continue
        R[k, ids[n, j]] = 1
        if kind == "interpolated":
            other = TRACE[(k // 3 + 1) % 3]
            R[k, ids[n, j]] = 1 - a
            R[k, ids[other, j]] = a
        elif kind == "signed":
            R[k, ids[n, j]] = 1 - a
            R[k, ids[8, j]] = a
            R[k, ids[n, (j + 1) % 3]] = b
            R[k, ids[8, (j + 1) % 3]] = -b
    return kind, part, obs, dofs, R


def _full(base, part, observations, dofs, R):
    """Independent uncondensed tensor assembly including the trace ties.

    Physical displacement of an exterior trace node comes from R. Every
    interior or free patch DOF has an identity row in the full coordinates.
    """
    exterior, probes = base
    size = 3 + len(dofs)  # Three retained scalar coordinates at exterior node 5.
    K = QM(size, size)
    columns = QM(size, 3)
    stresses = []
    for region, obs in ((exterior, probes), (part, observations)):
        W = {}
        for d in product(region.coordinates, range(3)):
            n, j = d
            v = [0] * size
            if d not in region.fixed:
                if region is part:
                    v[3 + dofs.index(d)] = 1
                elif n == 5:
                    v[j] = 1
                else:
                    ix = TDOFS.index(d)
                    v[3:] = [R[ix, k] for k in range(len(dofs))]
            W[d] = v
        for j, f in enumerate((region.loads, *obs)):
            for d, x in f.items():
                for i, t in enumerate(W[d]):
                    if t:
                        columns[i, j] += t * x
        for cell in region.cells:
            xyz = [region.coordinates[v] for v in cell.nodes]
            mu, lam = Q(cell.mu), Q(cell.lam)
            block, G = tensor_element(xyz, mu)
            # tensor_element uses lambda = mu. Add the difference to the
            # rank-one volumetric term. Deviatoric stress is unchanged.
            vol = abs(QM([[1, *x] for x in xyz]).det()) / 6
            grad = QM(12, 1, G.entries())
            block += (grad * grad.transpose()) * (vol * (lam - mu))
            Wk = QM([W[d] for d in product(cell.nodes, range(3))])
            K += Wk.transpose() * block * Wk
            stresses.append((G, mu, Wk))
    f = QM(size, 1, [columns[i, 0] for i in range(size)])
    u = K.solve(f, algorithm="dixon")
    if K * u != f:
        raise ArithmeticError("bad full-model residual")
    moment = EPS**4 + sum(
        tensor_moment(G, mu, (W * u).entries()) for G, mu, W in stresses
    )
    return (*(columns.transpose() * u).entries(), moment)


def _designs(seed, n):
    rng = Random(seed)
    seen = set()
    while len(seen) < n:
        active = set(rng.sample(range(4), rng.randrange(5)))
        fins = tuple(
            Fin(rng.randrange(38, 175), rng.randrange(24, 109), rng.randrange(50, 425))
            if j in active
            else None
            for j in range(4)
        )
        design = Design(rng.randrange(84, 411), fins)
        if design not in seen:
            seen.add(design)
            yield design


@dataclass(frozen=True)
class _Case:
    group: str
    index: int
    port: Port
    edit: Edit
    assembly_ns: int
    reference: object


def _cases(n, seed, setup):
    start = now()
    base = _base()
    port = Port(RationalExterior.prepare(base[0], TRACE, base[1]))
    if port.trace_dofs != TDOFS:
        raise ValueError("unexpected trace order")
    setup["mapped_cache_ns"] = now() - start
    rng = Random(seed)
    for i in range(n):
        kind, part, obs, dofs, R = _patch(rng, i)
        t = now()
        e = Edit.from_region(part, dofs, R, obs)
        yield _Case(
            kind,
            i,
            port,
            e,
            now() - t,
            lambda args=(base, part, obs, dofs, R): _full(*args),
        )
    mesh = Mesh(2, 2, 2)
    start = now()
    port = Port(
        RationalExterior.prepare(beam_region(mesh), mesh.trace, beam_probes(mesh))
    )
    setup["beam_cache_ns"] = now() - start
    start = now()
    full = ExactFull(mesh)
    setup["beam_reference_setup_ns"] = now() - start
    for i, design in enumerate(_designs(seed + 1, n)):
        part = cap_region(mesh, design)
        dofs = tuple(product(part.coordinates, range(3)))
        R = QM([[int(a == d) for d in dofs] for a in port.trace_dofs])
        t = now()
        e = Edit.from_region(part, dofs, R, ({}, {}))
        yield _Case("cap", i, port, e, now() - t, lambda d=design: full.solve(d))


def _encode(t):
    """Lossless binary64 P and v plus rational grid points for the radii."""
    raw = t.P.entries() + t.v.entries()
    values = [float(x) for x in raw]
    if any(rational(x) != q for x, q in zip(values, raw, strict=True)):
        raise ArithmeticError("inverse or trial changed during archiving")
    encoded = base64.b64encode(struct.pack(f"<{len(values)}d", *values)).decode("ascii")
    radii = [x * (1 << RADIUS_BITS) for x in t.rho.entries()]
    if any(x.q != 1 for x in radii):
        raise ArithmeticError("unrepresentable radius")
    return encoded, [int(x) for x in radii]


def _decode(row):
    n = row["local"]
    raw = base64.b64decode(row["Pv"], validate=True)
    vals = [rational(x) for x in struct.unpack(f"<{n * n + n}d", raw)]
    return Trial(
        QM(n, n, vals[: n * n]),
        QM(n, 1, vals[n * n :]),
        QM(n, 1, [Q(k, 1 << RADIUS_BITS) for k in row["rho"]]),
    )


def _timed(case):
    row = {
        "group": case.group,
        "index": case.index,
        "local": case.edit.D.nrows(),
        "trace": case.edit.R.nrows(),
        "cells": len(case.edit.stress),
        "assembly_ns": case.assembly_ns,
    }
    t = now()
    try:
        trial = case.port.propose(case.edit, radius_bits=RADIUS_BITS)
        row["proposal_ns"] = now() - t
        t = now()
        c = case.port.check(case.edit, trial, bits=ROOT_BITS)
        row["check_ns"] = now() - t
    except Uncertified as err:
        row["refusal"] = str(err)
    else:
        row["Pv"], row["rho"] = _encode(c.trial)
        row.update(
            lo=list(map(str, c.lo)),
            hi=list(map(str, c.hi)),
            width=[float(b - a) for a, b in zip(c.lo, c.hi, strict=True)],
            defect=float(max(c.row_sums)),
            residual=float(max(c.residual)),
            max_radius=float(max(c.trial.rho.entries())),
        )
    t = now()
    truth = case.reference()
    row["reference_ns"] = now() - t
    row["truth"] = list(map(str, truth))
    return row


def _summary(rows, n):
    groups = {**{k: [] for k in KINDS}, "cap": [], "all": []}
    missing = {(KINDS[i % 4], i) for i in range(n)} | {("cap", i) for i in range(n)}
    misses = []
    refused = []
    for row in rows:
        key = row["group"], row["index"]
        if key not in missing:
            raise ValueError("unexpected or duplicate trial")
        missing.remove(key)
        if "refusal" in row:
            refused.append([*key, row["refusal"]])
            continue
        box = Bounds(tuple(map(Q, row["lo"])), tuple(map(Q, row["hi"])))
        truth = tuple(map(Q, row["truth"]))
        bad = exact_misses(box, truth)
        if bad:
            misses.append([*key, bad])
        widths = [float(b - a) for a, b in zip(box.lo, box.hi, strict=True)]
        if widths != row["width"] or len(widths) != 4:
            raise ArithmeticError("width archive disagrees with endpoints")
        groups[row["group"]].append(row)
        groups["all"].append(row)
    if missing:
        raise ValueError("incomplete case list")
    scores = {}
    for group, accepted in groups.items():
        if not accepted:
            continue
        widths = list(zip(*(r["width"] for r in accepted), strict=True))
        times = ("assembly_ns", "proposal_ns", "check_ns", "reference_ns")
        means = [mean(r[k] for r in accepted) / 1e6 for k in times]
        scores[group] = {
            "count": len(accepted),
            "local_range": [
                min(r["local"] for r in accepted),
                max(r["local"] for r in accepted),
            ],
            "max_defect": max(r["defect"] for r in accepted),
            "max_residual": max(r["residual"] for r in accepted),
            "max_radius": max(r["max_radius"] for r in accepted),
            "median_width": list(map(median, widths)),
            "max_width": list(map(max, widths)),
            "mean_assembly_ms": means[0],
            "mean_proposal_ms": means[1],
            "mean_check_ms": means[2],
            "mean_total_ms": sum(means[:3]),
            "mean_reference_ms": means[3],
        }
    return {"stats": scores, "misses": misses, "refusals": refused}


def _sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _archive(stem):
    return stem.with_suffix(".jsonl.gz"), stem.with_suffix(".json")


def _run(stem, n, seed, cpu):
    raw, report = _archive(stem)
    if n < 4 or n % 4 or raw.exists() or report.exists():
        raise ValueError(
            "use a new output stem and a positive multiple of four cases per family"
        )
    setup = {}
    start = now()
    rows = []
    raw.parent.mkdir(parents=True, exist_ok=True)
    with (
        raw.open("xb") as stream,
        gzip.GzipFile(
            filename="", mode="wb", fileobj=stream, mtime=0, compresslevel=5
        ) as f,
    ):
        for case in _cases(n, seed, setup):
            row = _timed(case)
            f.write(
                (
                    json.dumps(row, separators=(",", ":"), allow_nan=False) + "\n"
                ).encode()
            )
            rows.append(row)
            if len(rows) % 128 == 0:
                print(
                    "Checked",
                    len(rows),
                    "cases",
                    round((now() - start) / 1e9, 2),
                    "CPU seconds",
                    flush=True,
                )
    summary = _summary(rows, n)
    summary.update(
        archive_sha256=_sha(raw),
        seed=seed,
        cases_per_family=n,
        cpu=cpu,
        nice=os.nice(0),
        machine=platform.machine(),
        radius_bits=RADIUS_BITS,
        root_bits=ROOT_BITS,
        setup=setup,
        total_cpu_ns=now() - start,
        peak_rss_kib=getrusage(RUSAGE_SELF).ru_maxrss,
        checker_sha256=_sha(
            Path(__file__).resolve().parents[1] / "editbounds" / "port.py"
        ),
        runner_sha256=_sha(Path(__file__)),
    )
    report.write_text(
        json.dumps(summary, indent=2, sort_keys=True, allow_nan=False) + "\n"
    )


def _replay(rows, n, seed):
    """Reconstruct all exact inputs and verify archived witnesses and full solves."""
    start = now()
    for i, (row, case) in enumerate(zip(rows, _cases(n, seed, {}), strict=True), 1):
        if (row["group"], row["index"]) != (case.group, case.index):
            raise ValueError("trial stream differs")
        if "refusal" not in row:
            c = case.port.check(case.edit, _decode(row), bits=ROOT_BITS)
            if list(map(str, c.lo)) != row["lo"] or list(map(str, c.hi)) != row["hi"]:
                raise ArithmeticError("archived witness gives different endpoints")
            if (
                float(max(c.row_sums)) != row["defect"]
                or float(max(c.residual)) != row["residual"]
                or float(max(c.trial.rho.entries())) != row["max_radius"]
            ):
                raise ArithmeticError("archived certificate diagnostics differ")
        if list(map(str, case.reference())) != row["truth"]:
            raise ArithmeticError("full exact replay differs")
        if i % 256 == 0:
            print(
                "Replayed",
                i,
                "cases",
                round((now() - start) / 1e9, 2),
                "CPU seconds",
                flush=True,
            )


def check(stem, *, replay=False):
    raw, report = _archive(stem)
    meta = json.loads(report.read_text())
    if _sha(raw) != meta["archive_sha256"]:
        raise ValueError("archive checksum mismatch")
    if (meta["radius_bits"], meta["root_bits"]) != (RADIUS_BITS, ROOT_BITS):
        raise ValueError("precision settings differ")
    with gzip.open(raw, "rt") as stream:
        rows = [json.loads(line) for line in stream]
    n = meta["cases_per_family"]
    for k, v in _summary(rows, n).items():
        if v != meta[k]:
            raise ValueError(f"archive summary differs at {k}")
    if replay:
        _replay(rows, n, meta["seed"])
    print(
        "Cases",
        len(rows),
        "misses",
        len(meta["misses"]),
        "uncertified",
        len(meta["refusals"]),
    )
    print(meta["stats"].get("all"))
    if meta["misses"] or meta["refusals"]:
        raise ArithmeticError("at least one failure was recorded")
    return meta


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--stem", type=Path, default=ROOT)
    parser.add_argument("--per-family", type=int, default=1024)
    parser.add_argument("--seed", type=int, default=SEED)
    parser.add_argument("--cpu", type=int)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--replay", action="store_true")
    args = parser.parse_args()
    cpu = args.cpu
    if hasattr(os, "sched_getaffinity"):
        available = os.sched_getaffinity(0)
        cpu = min(available) if cpu is None else cpu
        if cpu not in available:
            raise ValueError("requested CPU unavailable")
        os.sched_setaffinity(0, {cpu})
    with threadpool_limits(limits=1):
        if not (args.check or args.replay):
            _run(args.stem, args.per_family, args.seed, cpu)
        check(args.stem, replay=args.replay)


if __name__ == "__main__":
    main()
