"""Reproduce rational enclosures and compare with a floating Neumann template."""

from __future__ import annotations

import argparse
import csv
import gzip
import io
from itertools import combinations
from pathlib import Path
from statistics import median

from editbounds.model import QM, select
from editbounds.patch import template
from editbounds.reference import exact_misses

from .beam import Beam

ARCHIVE = Path(__file__).with_name("beam.csv.gz")
MODES = {"direct": False, "tree": True, "exact": "all"}


def _free_template(beam, j, k):
    tet = beam.cells[j][k]
    H, _, _ = template(k)
    X = QM(
        [[u.get((v, a), 0) for u in beam.fields] for v in tet.nodes for a in range(3)]
    )
    return X.transpose() * H * X


def _check_psd(A):
    if A != A.transpose():
        raise ArithmeticError("asymmetric Gram matrix")
    for size in range(1, 4):
        for ix in combinations(range(3), size):
            if select(A, ix, ix).det() < 0:
                raise ArithmeticError("energy increased")


def study():
    beam = Beam()
    for j in range(beam.mesh.nc):
        run = beam.patch(j)
        held = min(beam.mesh.cell(j)) < 0
        for k in range(6):
            ref = beam.reference.solve(holes=[6 * j + k])
            free = _free_template(beam, j, k)
            previous = None
            for mode, option in MODES.items():
                box = run(k, minimize=option)
                if exact_misses(box, ref):
                    raise ArithmeticError("missed full reference")
                H = QM([[a.pair(b) for b in box.lifts] for a in box.lifts])
                if previous is not None:
                    _check_psd(previous - H)
                if mode == "exact":
                    _check_psd(free - H)
                    if not held and free != H:
                        raise ArithmeticError("inconsistent floating patch energies")
                previous = H
                yield dict(
                    cell=j,
                    tet=k,
                    wall=held,
                    mode=mode,
                    C=ref[0],
                    tip_z=ref[1],
                    mid_y=ref[2],
                    stress4_power4=ref[3],
                    free_template_energy=free[0, 0],
                    **{f"H{i}{a}": H[i, a] for i in range(3) for a in range(i, 3)},
                    **{f"L{i}": v for i, v in enumerate(box.linear)},
                    midpoint4=box.midpoint4,
                    factor=box.factor,
                    **{f"lo{i}": v for i, v in enumerate(box.lo)},
                    **{f"hi{i}": v for i, v in enumerate(box.hi)},
                )


def display(rows):
    print("Patch  Method    median H/C   max H/C    median H/H_free   H < H_free")
    for wall in (True, False):
        for mode in MODES:
            subset = [r for r in rows if r["wall"] == wall and r["mode"] == mode]
            lifts = [r["H00"] / r["C"] for r in subset]
            ratios = [r["H00"] / r["free_template_energy"] for r in subset]
            print(
                f"{'Wall' if wall else 'Free':6} {mode:7}    {float(median(lifts)):.6f}    "
                f"{float(max(lifts)):.6f}       {float(median(ratios)):.6f}          "
                f"{sum(q < 1 for q in ratios)}/{len(ratios)}"
            )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--archive", type=Path, default=ARCHIVE)
    p.add_argument("--check", action="store_true")
    ns = p.parse_args()
    rows = list(study())
    stream = io.StringIO(newline="")
    writer = csv.DictWriter(stream, rows[0].keys(), lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    data = stream.getvalue().encode()
    if ns.check:
        if gzip.decompress(ns.archive.read_bytes()) != data:
            raise ValueError("archived exact values do not reproduce")
    else:
        with ns.archive.open("xb") as out:
            out.write(gzip.compress(data, mtime=0))
    display(rows)


if __name__ == "__main__":
    main()
