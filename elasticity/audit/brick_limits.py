"""Boundary probes for the public unit-brick API.

Default uses small analogues. Add --limits for the actual native size limits.
For the large models no dense reference solve is needed.
"""
from __future__ import annotations

from .brick_search import F, check, check_freeze
from .brick_oracle import Grid, MAX

from argparse import ArgumentParser
import json
import math
import os
import resource

import numpy as np
from bricks.solver import Certificate

ACTIVE, GRID = 1 << 20, 1 << 24


def check_box(cert, trial, truth):
    lo, hi = cert.bounds(trial)
    check(0 <= lo and F(lo) <= truth, 'lower endpoint above reference')
    check(hi == math.inf or F(hi) >= truth, 'upper endpoint below reference')
    return {'lo_hex': lo.hex(), 'hi_hex': hi.hex()}


def form(cubes):
    return tuple(n+1 for n in cubes.shape)


def corner_case(shape, fill):
    """Only the far corner is free. It is incident to one brick."""
    c = np.full(shape, fill, dtype=bool)
    c[-1, -1, -1] = True
    h = np.ones(form(c), bool)
    h[-1, -1, -1] = False
    f = np.zeros((*h.shape, 3))
    b = np.array([1., -2., 1./7.])
    f[-1, -1, -1] = b
    cert = Certificate(c, h, f)
    check(cert.free.tolist() == [h.size-1], 'wrong surviving corner')
    one = Grid(np.ones((1, 1, 1), bool), h[-2:, -2:, -2:])
    problem = one.exact(b)
    return {'shape': shape, 'grid_nodes': h.size, 'active_cubes': int(c.sum()),
            'corner_truth': str(problem.truth),
            'near_solution': check_box(cert, problem.trial, problem.truth),
            'adverse_trial': check_box(cert, np.array([MAX, -MAX, MAX]), problem.truth)}


def weights(n):
    v = np.full(n+1, 2.)
    v[0] = v[-1] = 1.
    return v


def axial(shape):
    """Exact affine extension. x=0 is fixed. Displacement is (1872*x, 0, 0).

    Stress is diag(2520,1080,1080). A constant square-face traction gives
    one fourth of its value to each of the four corners.
    """
    nx, ny, nz = shape
    c = np.ones(shape, dtype=bool)
    h = np.zeros(form(c), bool)
    h[0] = True
    f = np.zeros((*h.shape, 3))
    wx, wy, wz = (weights(n) for n in shape)
    f[-1, :, :, 0] = 630*np.outer(wy, wz)
    for j, sign in ((0, -1), (-1, 1)):
        f[:, j, :, 1] = sign*270*np.outer(wx, wz)
        f[:, :, j, 2] = sign*270*np.outer(wx, wy)
    f[0] = 0.
    u = np.zeros((nx, ny+1, nz+1, 3))
    u[..., 0] = 1872*np.arange(1, nx+1)[:, None, None]
    u = u.reshape(-1, 3)
    truth = F(1872*2520*nx*ny*nz)
    cert = Certificate(c, h, f)
    check(len(cert.free) == nx*(ny+1)*(nz+1), 'wrong free-node count')
    result = check_box(cert, u, truth)
    check(result['lo_hex'] == result['hi_hex'], 'exact affine case lost precision')
    # Make a huge alternating proposal to stress signed products and summation.
    u.flat[::2] = MAX
    u.flat[1::2] = -MAX
    q, l, top, t, s, k = cert._sums(u)
    severe = check_box(cert, u, truth)
    return {'shape': shape, 'grid_nodes': h.size, 'free_nodes': len(cert.free),
            'active_cubes': int(c.sum()), 'exact_compliance': str(truth),
            'affine_trial': result, 'adverse_trial': severe, 'adverse_Q_bits': q.bit_length(),
            'adverse_T_bits': t.bit_length(), 'adverse_s': s, 'adverse_k': k,
            'adverse_max_F_bits': max(l.bit_length(), top.bit_length())}


def refuse(shape, condition):
    c = np.ones(shape, bool)
    h = np.ones(form(c), bool)
    if condition == 'free':
        h[1:] = False
        h[0, 0, 0] = False
        check(np.sum(~h) == ACTIVE+1, 'bad free-node limit fixture')
    f = np.zeros((*h.shape, 3))
    try:
        Certificate(c, h, f)
    except ValueError as exc:
        return str(exc)
    raise AssertionError('unsupported dimension accepted')


def main():
    p = ArgumentParser(description=__doc__)
    p.add_argument('--limits', action='store_true')
    args = p.parse_args()
    os.sched_setaffinity(0, {max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    check_freeze()
    if args.limits:
        shape = 1024, 31, 31
        results = {'maximum_free_nodes': axial(shape),
                   'maximum_cells': corner_case((1024, 32, 32), True),
                   'maximum_dimension': corner_case((ACTIVE, 1, 1), False),
                   'maximum_grid': corner_case(((1 << 18)-1, 7, 7), False),
                   'excess_free': refuse(shape, 'free'),
                   'excess_cells': refuse((1025, 32, 32), 'cells'),
                   'excess_dimension': refuse((ACTIVE+1, 1, 1), 'dimension'),
                   'excess_grid': refuse((1 << 18, 7, 7), 'grid')}
        check(results['maximum_free_nodes']['free_nodes'] == ACTIVE, 'free boundary not tested')
        check(results['maximum_cells']['active_cubes'] == ACTIVE, 'cell boundary not tested')
        check(results['maximum_grid']['grid_nodes'] == GRID, 'grid boundary not tested')
    else:
        results = {'axial': axial((8, 3, 3)), 'corner': corner_case((4, 3, 3), True),
                   'offset': corner_case((100, 2, 2), False)}
    results['max_rss_kib'] = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    print(json.dumps(results, indent=2))


if __name__ == '__main__':
    main()
