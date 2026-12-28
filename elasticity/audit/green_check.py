"""Cross-check Green updates against a fresh exact active-domain assembly.

The first experiment traverses the entire two-cube subset lattice. The second
uses mixed geometric moves, changed Lamé constants, new and retired vertices.
"""
from __future__ import annotations

from argparse import ArgumentParser
from collections import Counter
from fractions import Fraction as F
from itertools import product
import json
import os

from editbounds import Green, Region, Tet, Uncertified
from .general_check import contains, cube, full, position, rejected
from .oracle import require

EPS = F(7, 3000)


def fixture(nx):
    points = {(x, y, z): position(x, y, z, 0)
              for x, y, z in product(range(nx+1), range(2), range(2))}
    fixed = set(product([p for p in points if p[0] == 0], range(3)))
    slots = {((0, 0, 1), 0): F(11, 7), ((1, 0, 0), 0): F(-13, 8),
             ((nx, 1, 1), 2): F(-3, 2), ((nx, 0, 1), 1): F(2, 9)}
    return Region(points, [cell for i in range(nx) for cell in cube(i)], fixed, slots)


def probes(nodes):
    every = [{key: 1} for key in product(sorted(nodes), range(3))]
    if nodes:
        every += [{(min(nodes), 1): F(-1, 7), (max(nodes), 2): F(5, 4)}]
    return every


def differences(base, target):
    return {d: target.get(d, 0)-base.get(d, 0) for d in base.keys() | target.keys()
            if target.get(d, 0) != base.get(d, 0)}


def assess(model, drop, patch, refine, rows, truth, stats, project):
    if truth is None:
        rejected(Uncertified, model.evaluate, drop, patch, refine=refine, extra=rows,
                 project=project)
        stats['rank_deficient_refusals'] += 1
        return
    result = model.evaluate(drop, patch, refine=refine, extra=rows, project=project)
    contains(result, truth)
    if project:
        basic = model.evaluate(drop, patch, refine=refine, extra=rows)
        require((basic.lo[:-1], basic.hi[:-1]) == (result.lo[:-1], result.hi[:-1]),
                'projection changed a linear output')
        previous = basic.hi[-1]-basic.lo[-1]
        current = result.hi[-1]-result.lo[-1]
        if current < previous:
            stats['narrower_stress'] += 1
        elif current > previous:
            stats['wider_stress'] += 1
        else:
            stats['equal_stress_width'] += 1
    stats['enclosed_boxes'] += 1
    stats['checked_outputs'] += len(truth)


def subsets(project):
    base = fixture(2)
    cache = Green.prepare(base, bins=3, eps=EPS)
    start = cache.evaluate()
    count = Counter()
    for mask in range(1 << len(base.cells)):
        keep = [i for i in range(len(base.cells)) if mask & (1 << i)]
        drop = [i for i in range(len(base.cells)) if not mask & (1 << i)]
        active = [base.cells[i] for i in keep]
        nodes = {v for t in active for v in t.nodes}
        fixed = {d for d in base.fixed if d[0] in nodes}
        forces = {d: f for d, f in base.loads.items() if d[0] in nodes}
        if mask % 7 == 0:
            forces = {}
        elif nodes and mask % 3:
            forces[max(nodes), mask % 3] = F(mask % 11 - 5, 13)
        edits = differences(base.loads, forces)
        patch = Region({}, (), loads=edits)
        rows = probes(nodes)
        truth = full((Region(base.coordinates, active, fixed, forces),), rows, EPS)
        count['masks'] += 1
        if truth is None:
            count['singular_with_force' if forces else 'singular_zero_force'] += 1
        else:
            count['invertible_or_empty'] += 1
        assess(cache, drop, patch, (), rows, truth, count, project)
        if truth is not None:
            # Evaluate every active displacement, including held coordinates,
            # under both partial and full direct stress refinement.
            assess(cache, drop, patch, keep[::3], rows, truth, count, project)
            assess(cache, drop, patch, keep, rows, truth, count, project)
        retired = set(base.coordinates)-nodes
        for was_fixed in (True, False):
            bad = next(((p, 0) for p in sorted(retired) if ((p, 0) in base.fixed) == was_fixed),
                       None)
            if bad:
                changes = {**edits, bad: edits.get(bad, 0)+1}
                rejected(ValueError, cache.evaluate, drop, Region({}, (), loads=changes),
                         project=project)
                count['retired_fixed_load' if was_fixed else 'retired_free_load'] += 1
                if truth is not None:
                    rejected(ValueError, cache.evaluate, drop, patch, extra=({bad: 1},),
                             project=project)
                    count['retired_observations'] += 1
    require(cache.evaluate() == start, 'subset traversal changed the anchor')
    return count


def changed_cube(mask, variation, fresh):
    old = cube(2, mask)
    table = {p: ((4, p[1], p[2]) if fresh and p[0] == 3 else p)
             for t in old for p in t.nodes}
    points = {new: position(*p, variation*(1+p[1]) if p[0] == 3 else 0)
              for p, new in table.items()}
    cells = [Tet(tuple(table[p] for p in t.nodes), t.mu*F(2, 3), t.lam*F(2, 3)) for t in old]
    return points, cells


def mixed(project):
    base = fixture(3)
    retained, drop = base.cells[:12], tuple(range(12, 18))
    observed = ({((1, 0, 0), 2): -1}, {((2, 1, 0), 1): F(1, 11)})
    full_cache = Green.prepare(base, observed, bins=1, eps=EPS)
    sites = list(product([p for p in base.coordinates if p[0] >= 2], range(3)))
    cache = Green.prepare(base, observed, sites=reversed(sites), bins=5, eps=EPS)
    stats = Counter()
    for mask, variation, fresh in product(range(64), (-1, 1), (False, True)):
        points, cells = changed_cube(mask, variation, fresh)
        coordinates = {k: p for k, p in base.coordinates.items() if k[0] < 3}
        coordinates.update(points)
        actual = {d: val for d, val in base.loads.items() if d[0] in coordinates}
        actual[(2, 0, 1), 2] = F(-5, 8)
        if points:
            actual[max(points), 0] = F(19, 17)
        patch = Region(points, cells, loads=differences(base.loads, actual))
        combined = Region(coordinates, [*retained, *cells], base.fixed, actual)
        rows = probes(coordinates)
        truth = full((combined,), [*observed, *rows], EPS)
        stats['distinct_input_cases'] += 1
        stats['singular_cases' if truth is None else 'supported_cases'] += 1
        for model, near in ((full_cache, ()), (cache, (3, 5, 11)), (cache, range(12))):
            assess(model, drop, patch, near, rows, truth, stats, project)
    rejected(Uncertified, cache.evaluate, patch=Region({}, (), loads={((1, 0, 1), 0): 1}),
             project=project)
    for direction in (1, -1):
        v = (1, 1, 1)
        ids = [j for j, t in enumerate(base.cells) if v in t.nodes]
        cells = [base.cells[j] for j in ids]
        nodes = {n for t in cells for n in t.nodes}
        changed = {**base.coordinates, v: position(*v, direction)}
        patch = Region(changed, cells, {d for d in base.fixed if d[0] in nodes})
        truth = full((Region(changed, base.cells, base.fixed, base.loads),),
                     [*observed, *probes(changed)], EPS)
        assess(full_cache, ids, patch, (), probes(changed), truth, stats, project)
        rejected(ValueError, full_cache.evaluate, ids[:-1], patch, project=project)
        stats['full_star_moves'] += 1
    # A detached new tetrahedron remains singular regardless of its load.
    xyz = {(10, i, 0): p for i, p in enumerate(((8, 0, 0), (9, 0, 0), (8, 1, 0), (8, 0, 1)))}
    for val in (0, 1):
        floating = Region(xyz, (Tet(tuple(xyz)),), loads={((10, 0, 0), 1): val})
        require(full((base, floating), (), EPS) is None, 'detached fixture unexpectedly invertible')
        rejected(Uncertified, full_cache.evaluate, patch=floating, project=project)
        stats['detached_refusals'] += 1
    return stats


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--project', action='store_true')
    project = parser.parse_args().project
    os.sched_setaffinity(0, {max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    print(json.dumps({'two_cubes': subsets(project), 'mixed_sites': mixed(project)},
                     indent=2, sort_keys=True))


if __name__ == '__main__':
    main()
