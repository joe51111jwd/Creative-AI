"""Choose a single tetrahedron to remove by minimizing smooth stress.

The default reproduces the 9,216-design search using only the intact beam
and local calculations. No saved solutions or result files are read.
Use --max-side 1 for the initial screen alone. A non-unique answer is
reported as unresolved, with all surviving IDs available using --ids.
"""

from __future__ import annotations

import argparse
import json
from collections import Counter
from time import perf_counter

from threadpoolctl import threadpool_limits

from editbounds.binary import Uncertified, directed
from editbounds.expanding import Expanding
from editbounds.model import Mesh
from editbounds.patch_search import minimize_stress
from editbounds.ranking import Limit, feasibility

OUTPUTS = ("compliance", "tip_z", "mid_y", "stress")


def summarize(outcome, mesh, limits, ids):
    counts = Counter(feasibility(b, limits) for b in outcome.boxes.values())
    info = {
        "candidates": len(outcome.boxes),
        "feasibility": dict(counts),
        "visits_by_cube_side": dict(
            sorted(Counter(v.side for v in outcome.visits).items())
        ),
        "distinct_cuts_refined": len({v.cut for v in outcome.visits}),
        "full_edited_solves": 0,
        "remaining": len(outcome.possible),
        "incumbent": outcome.incumbent,
    }
    if ids:
        info["remaining_ids"] = outcome.possible
    winner = outcome.unique
    if winner is None:
        info["status"] = "unresolved" if outcome.possible else "infeasible"
        return info
    chosen = outcome.boxes[winner]
    if feasibility(chosen, limits) != "feasible":
        raise Uncertified("no feasible winner")
    gaps = (
        (b.lo[3] - chosen.hi[3], i)
        for i, b in outcome.boxes.items()
        if i != winner and feasibility(b, limits) != "infeasible"
    )
    closest = min(gaps, default=None)
    if closest is not None:
        gap, other = closest
        if gap <= 0:
            raise Uncertified("overlapping objective")
        info["gap_lower_bound"] = directed(gap, False)
        info["closest_id_by_bound"] = other
    cell, within = divmod(winner, 6)
    x, yz = divmod(cell, mesh.ny * mesh.nz)
    y, z = divmod(yz, mesh.nz)
    info.update(
        status="unique",
        winning_id=winner,
        cube_xyz=[x, y, z],
        tetrahedron_in_cube=within,
        outward_binary64=dict(
            zip(OUTPUTS, zip(*chosen.binary64(), strict=True), strict=True)
        ),
        rational_endpoints={
            k: (str(a), str(b))
            for k, a, b in zip(OUTPUTS, chosen.lo, chosen.hi, strict=True)
        },
    )
    return info


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--max-side", type=int, choices=range(1, 5), default=4)
    p.add_argument(
        "--work", default="2.56687", help="maximum compliance, exact decimal"
    )
    p.add_argument(
        "--tip", default="7.34288", help="maximum absolute tip motion, exact decimal"
    )
    p.add_argument(
        "--ids", action="store_true", help="show all remaining candidate IDs"
    )
    args = p.parse_args()
    mesh = Mesh(32, 8, 6)
    limits = (Limit(0, args.work), Limit(1, args.tip, absolute=True))
    with threadpool_limits(limits=1):
        start = perf_counter()
        problem = Expanding.prepare(mesh)
        ready = perf_counter()
        selection = minimize_stress(problem, limits, sides=range(2, args.max_side + 1))
        finish = perf_counter()
    info = summarize(selection, mesh, limits, args.ids)
    info.update(
        grid_xyz=[mesh.nx, mesh.ny, mesh.nz],
        index_origin=0,
        caps={"compliance": str(limits[0].cap), "abs_tip_z": str(limits[1].cap)},
        setup_seconds=ready - start,
        total_seconds_including_setup=finish - start,
    )
    print(json.dumps(info, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
