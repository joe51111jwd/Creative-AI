"""Adversarial point-location and norm checks against rational constructions.

This does not assemble stiffnesses. Prescribed affine fields isolate sampling
errors from equilibrium errors. All expected values use fractions.Fraction.
"""
from __future__ import annotations

from collections import Counter
from fractions import Fraction as F
from hashlib import sha256
from itertools import combinations, permutations, product
from pathlib import Path
from random import Random
import json

from editbounds.general import Region, Tet
from editbounds.points import OutsideCell, barycentric, displacement_rows, norm_interval
from editbounds.verified import Bounds


def require(value, message):
    if not value:
        raise ArithmeticError(message)


def read(q):
    return F(int(q.p), int(q.q))


def rejected(exc, function, *args, **kwargs):
    try:
        function(*args, **kwargs)
    except exc:
        return
    raise ArithmeticError('missing refusal')


def field(x, y, z):
    return x + 2*y - 3*z + 1, z - 4*x, x + z - 2*y - F(3, 5)


def points():
    stats = Counter()
    names = (0, 'A', (2, 3), -1)
    one = ((0, 0, 0), (1, 0, 0), (0, 1, 0), (0, 0, 1))
    translated = ((-17, 23, 41), (-1, 14, 42), (3, -11, 5), (90, 17, -3))
    thin = (*one[:3], (200, -333, F(1, 2**2048)))
    large = tuple(tuple((1 << 1024) + F(q, 1 << 1024) for q in p) for p in one)
    valid = [tuple(F(int(j in support), len(support)) for j in range(4))
             for k in range(1, 5) for support in combinations(range(4), k)]
    valid.append(tuple(F(j, 15) for j in (1, 2, 4, 8)))
    invalid = []
    for j in range(4):
        for d in (F(1, 2**1074), F(1, 2**2048), F(1, 7)):
            w = [F(0)] * 4
            w[j], w[(j+1) % 4] = -d, 1+d
            invalid.append(tuple(w))
    for vertices in (one, translated, thin, large):
        xyz = dict(zip(names, vertices, strict=True))

        def construct(weights):
            return tuple(sum(c*w for c, w in zip(column, weights, strict=True))
                         for column in zip(*vertices, strict=True))

        nodal = {v: field(*xyz[v]) for v in names}
        for order in permutations(names):
            region = Region(xyz, [Tet(order)])
            for weights in valid:
                x = construct(weights)
                expected = dict(zip(names, weights, strict=True))
                actual = barycentric(region, 0, iter(x))
                require(tuple(v for v, _ in actual) == order, 'unexpected node order')
                require({v: read(w) for v, w in actual} == expected, 'wrong barycentric weight')
                obs = displacement_rows(region, 0, iter(x))
                for axis, (row, target) in enumerate(zip(obs, field(*x), strict=True)):
                    coeff = {(v, axis): w for v, w in expected.items() if w}
                    require({d: read(q) for d, q in row.items()} == coeff, 'wrong nonzero entries')
                    require(sum(read(q)*nodal[v][i] for (v, i), q in row.items()) == target,
                            'affine displacement not reproduced')
                    stats['affine_component_values'] += 1
                stats['inside_or_boundary'] += 1
            for weights in invalid:
                rejected(OutsideCell, barycentric, region, 0, construct(weights))
                stats['outside_refusals'] += 1
            stats['ordered_cells'] += 1
    pair = Region({**dict(enumerate(one)), 4: (0, 0, -1)},
                  [Tet((0, 1, 2, 3)), Tet((2, 1, 0, 4))])
    for a, b in product(range(17), repeat=2):
        if a+b > 16:
            continue
        x = F(a, 16), F(b, 16), 0
        require(displacement_rows(pair, 0, x) == displacement_rows(pair, 1, x),
                'common-face interpolation disagrees')
        stats['common_face_points'] += 1
    tiny = float.fromhex('0x0.0000000000001p-1022')
    for i, z in enumerate((tiny, -tiny)):
        weights = barycentric(pair, i, (0, 0, z))
        require(read(dict(weights)[3+i]) == F(1, 1 << 1074), 'subnormal point lost')
        rejected(OutsideCell, barycentric, pair, 1-i, (0, 0, z))
        stats['subnormal_face_sides'] += 1
    flat = Region({**dict(enumerate(one)), 3: (1, 1, 0)}, [Tet((0, 1, 2, 3))])
    rejected(ValueError, barycentric, flat, 0, (0, 0, 0))
    rejected(IndexError, barycentric, pair, -1, (0, 0, 0))
    rejected(IndexError, barycentric, pair, 2, (0, 0, 0))
    rejected(ValueError, barycentric, pair, 0, (0, 0))
    stats['invalid_geometry_or_hint'] = 4
    return stats


def norms():
    stats = Counter()
    source = Random(202612281203)
    examples = [
        ((0, 0),) * 3,
        ((3, 3), (-4, -4), (0, 0)),
        ((-3, 4), (-1, 0), (-3, 0)),
        ((-1, F(-1, 2**2048)),) * 3,
        ((1 << 1024, (1 << 1024)+1),) * 3,
    ]
    for _ in range(1024):
        coords = []
        for _ in range(3):
            x = [F(source.randrange(-128, 129), source.randrange(1, 257)) for _ in range(2)]
            coords.append(tuple(sorted(x)))
        examples.append(coords)
    for i, coords in enumerate(examples):
        start = 1+i % 4
        lo, hi = zip(*coords, strict=True)
        box = Bounds([0]*start + [*lo, 1], [1]*start + [*hi, 2])
        choices = [set((a, b, min(max(a, 0), b))) for a, b in coords]
        values = [sum(t*t for t in v) for v in product(*choices)]
        wanted_lo, wanted_hi = min(values), max(values)
        stats['cartesian_candidates'] += len(values)
        for bits in (0, 1, 3, 16, 53, 160, 1074):
            l, h = map(read, norm_interval(box, start, bits=bits))
            grid = F(1, 1 << bits)
            require(l >= 0 and h >= l and l % grid == h % grid == 0, 'bad norm grid')
            require(l*l <= wanted_lo < (l+grid)**2, 'lower norm is inward or loose')
            require(wanted_hi <= h*h and (h == 0 or (h-grid)**2 < wanted_hi),
                    'upper norm is inward or loose')
            stats['sharp_grid_bounds'] += 1
        stats['boxes'] += 1
    rejected(IndexError, norm_interval, box, 0)
    rejected(IndexError, norm_interval, box, start+1)
    rejected(ValueError, norm_interval, box, start, bits=-1)
    stats['invalid_start_or_precision'] = 3
    return stats


def main():
    digest = sha256(Path('editbounds/points.py').read_bytes()).hexdigest()
    print(json.dumps(dict(points_sha256=digest, geometry=points(), norms=norms()), indent=2))


if __name__ == '__main__':
    main()
