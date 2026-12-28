"""Offline diagnostic for lower bounds from an accurate incumbent field.

The reference sequence selects the incumbent. No child compliance is passed
to screen. These timings are costs of rejection tests, not complete judges.
"""

from itertools import groupby
from pathlib import Path
from statistics import median
from time import process_time_ns
from typing import NamedTuple

import numpy as np
from scipy.sparse import bsr_array
from scipy.sparse.linalg import splu

from .exam import _source_hashes, single_cpu
from .fem import BLOCKS, KE, OFFSETS, SLOT, _assemble_blocks, assemble_integer
from .io import DATA, GROUPS, iter_cases, save_csv, truth, verify
from .reference import _direct


class Parent(NamedTuple):
    cubes: np.ndarray
    active: np.ndarray
    field: np.ndarray


def solve_parent(case):
    """Compute an independent, refined parent solution as an offline input."""
    Ki, f, nodes = assemble_integer(case.cubes, case.held, case.force)
    C, residual, u = _direct(Ki, f, field=True)
    active = case.held.ravel().copy()
    active[nodes] = True
    field = np.zeros((len(active), 3))
    field[nodes] = u.reshape(-1, 3)
    return Parent(case.cubes, active, field), C, residual


def extend(parent, case, nodes, field):
    """Minimize child energy over newly active nodes, fixing the old ones.

    A newly active free node cannot belong to an old element. Consequently
    the restricted equations use added elements only. No new node carries
    a load in these fixed-wish streams.
    """
    pos = np.flatnonzero(~parent.active[nodes])
    if not len(pos):
        return 0
    new_nodes = nodes[pos]
    if np.any(case.force.reshape(-1, 3)[new_nodes]):
        raise ValueError("a new node is loaded")
    lookup = np.full(len(parent.active), -1, dtype=np.int32)
    lookup[new_nodes] = np.arange(len(pos), dtype=np.int32)
    _, ny, nz = case.held.shape
    strides = np.array([ny * nz, nz, 1], dtype=np.int32)
    added = np.argwhere(case.cubes & ~parent.cubes).astype(np.int32)
    ids = (added @ strides)[:, None] + OFFSETS @ strides
    elems = lookup[ids]
    touched = (elems >= 0).any(axis=1)
    ids, elems = ids[touched], elems[touched]
    # The parent field initially vanishes at every new node.
    residual = -(parent.field[ids].reshape(-1, 24) @ KE.T).reshape(-1, 3)
    rhs = np.zeros((len(pos) + 1, 3))
    # -1 collects entries on prescribed nodes in a discarded last row.
    np.add.at(rhs, elems.ravel(), residual)
    A = bsr_array(_assemble_blocks(elems, len(pos), BLOCKS, SLOT), shape=(3 * len(pos),) * 2)
    lu = splu(
        A.tocsc(),
        permc_spec="MMD_AT_PLUS_A",
        diag_pivot_thresh=0,
        options={"SymmetricMode": True},
    )
    field[pos] = lu.solve(rhs[:-1].ravel()).reshape(-1, 3)
    return len(pos)


def screen(parent, case):
    """Run two certified lower checks on identical child geometry."""
    from bricks.solver import Certificate

    t0 = process_time_ns()
    cert = Certificate(case.cubes, case.held, case.force)
    trial = parent.field[cert.free]
    t1 = process_time_ns()
    zero, _ = cert.bounds(trial, upper=False)
    t2 = process_time_ns()
    count = extend(parent, case, cert.free, trial)
    t3 = process_time_ns()
    optimal, _ = cert.bounds(trial, upper=False)
    t4 = process_time_ns()
    return {
        "new_nodes": count,
        "zero": zero,
        "optimal": optimal,
        "zero_reject": zero >= case.limit,
        "optimal_reject": optimal >= case.limit,
        "setup_ns": t1 - t0,
        "zero_check_ns": t2 - t1,
        "extension_ns": t3 - t2,
        "optimal_check_ns": t4 - t3,
        "zero_ns": t2 - t0,
        "optimal_ns": t1 - t0 + t4 - t2,
    }


def _summarize(rows, repeats):
    out = []
    for group in GROUPS:
        kids = [r for r in rows if r["series"].startswith(group + "-")]
        if not kids:
            continue
        once = [r for r in kids if r["repeat"] == 1]
        losses = [r for r in once if not r["wins"]]
        row = {
            "group": group,
            "children": len(once),
            "losses": len(losses),
            "zero_rejects": sum(r["zero_reject"] for r in losses),
            "optimal_rejects": sum(r["optimal_reject"] for r in losses),
            "failures": sum(not r["passed"] for r in kids),
            "repeats": repeats,
        }
        for key in (
            "setup_ns",
            "zero_check_ns",
            "extension_ns",
            "optimal_check_ns",
            "zero_ns",
            "optimal_ns",
        ):
            row[key.replace("_ns", "_ms")] = median(
                sum(r[key] for r in kids if r["repeat"] == rep) / (1e6 * len(once))
                for rep in range(1, repeats + 1)
            )
        out.append(row)
    return out


def diagnostic(root=DATA, repeats=3, output=None, *, group=None, cpu=None):
    verify(root)
    if repeats < 1:
        raise ValueError("expected at least one repeat")
    output = Path(output) if output is not None else Path(root) / "screen.csv"
    summary_path = output.with_name(output.stem + "-summary.csv")
    sources_path = output.with_name(output.stem + "-sources.csv")
    if any(p.exists() for p in (output, summary_path, sources_path)):
        raise FileExistsError("select a fresh output path")
    hashes = _source_hashes()
    refs = truth(root, group)
    rows, sources = [], []
    with single_cpu(cpu) as pinned:
        for name, iterator in groupby(iter_cases(group, root), key=lambda c: c.series):
            cases = list(iterator)
            parents = {}
            for index in sorted({refs[name, c.index]["parent"] for c in cases[1:]}):
                start = process_time_ns()
                parent, C, rel = solve_parent(cases[index])
                elapsed = process_time_ns() - start
                if abs(C / refs[name, index]["C"] - 1) > 1e-8:
                    raise ArithmeticError("incumbent re-solve disagrees")
                parents[index] = parent
                sources.append(
                    {
                        "series": name,
                        "index": index,
                        "cpu": pinned,
                        "source_ns": elapsed,
                        "C": C,
                        "relres": rel,
                    }
                )
            if not rows:
                # Load native code and compile the optional added-node assembler.
                screen(parents[0], cases[1])
                _assemble_blocks(np.zeros((0, 8), dtype=np.int32), 0, BLOCKS, SLOT)
            for rep in range(1, repeats + 1):
                for c in cases[1:]:
                    idx = refs[name, c.index]["parent"]
                    result = screen(parents[idx], c)
                    ref = refs[name, c.index]
                    valid = (
                        0 <= result["zero"] <= ref["C"] * (1 + 1e-7)
                        and 0 <= result["optimal"] <= ref["C"] * (1 + 1e-7)
                        and result["optimal"] >= result["zero"] * (1 - 1e-7)
                        and not (
                            ref["wins"] and (result["zero_reject"] or result["optimal_reject"])
                        )
                    )
                    rows.append(
                        {
                            "series": name,
                            "index": c.index,
                            "parent": idx,
                            "repeat": rep,
                            "cpu": pinned,
                            "C": ref["C"],
                            "limit": c.limit,
                            "wins": ref["wins"],
                            "added": ref["added"],
                            "removed": ref["removed"],
                            **result,
                            "passed": valid,
                        }
                    )
            print(f"Screened {name}", flush=True)
    verify(root)
    if hashes != _source_hashes():
        raise RuntimeError("solver changed during the screen measurements")
    stats = _summarize(rows, repeats)
    save_csv(output, rows)
    save_csv(sources_path, sources)
    save_csv(summary_path, stats)
    return stats
