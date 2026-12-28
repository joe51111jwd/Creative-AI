"""Exhaustive local subsets, signed observations and adversarial 3D geometries.

Run with .venv/bin/python -m audit.general_check. All containment tests
compare to independent full rational solves, without numerical tolerances.
"""
from __future__ import annotations

from fractions import Fraction as F
from itertools import product
from math import lcm
import json

from flint import fmpq_mat
from editbounds.general import Exterior, Region, Tet
from editbounds.verified import Uncertified
from .oracle import System, add_to, kuhn, require, tetrahedron


def fraction(x):
    if hasattr(x, 'p') and hasattr(x, 'q'):
        return F(int(x.p), int(x.q))
    return F(x)


def full(regions, rows, eps=F(1, 1000)):
    """Independently assemble an active mesh, omitting fixed coordinates."""
    coords = {}
    fixed = set()
    for region in regions:
        fixed.update(region.fixed)
        for cell in region.cells:
            for node in cell.nodes:
                position = tuple(map(fraction, region.coordinates[node]))
                require(coords.setdefault(node, position) == position, 'inconsistent fixture')
    indices = {d: i for i, d in enumerate(d for d in product(coords, range(3)) if d not in fixed)}
    elements, force = [], {}
    for region in regions:
        for cell in region.cells:
            points = [coords[v] for v in cell.nodes]
            scale = lcm(*(x.denominator for p in points for x in p))
            lattice = [tuple(int(x*scale) for x in p) for p in points]
            mu, lam = fraction(cell.mu), fraction(cell.lam)
            den = lcm(mu.denominator, lam.denominator)
            elements.append(tetrahedron(lattice, cell.nodes, scale, int(mu*den), den,
                                        int(lam*den), indices))
        for dof, val in region.loads.items():
            if dof not in fixed:
                j = indices[dof]
                force[j] = force.get(j, F(0))+fraction(val)
    common = lcm(*(e.kden for e in elements), *(v.denominator for v in force.values()))
    K = [{} for _ in indices]
    for e in elements:
        add_to(K, e, common//e.kden)
    f = {i: int(v*common) for i, v in force.items()}
    system = System(K, common, f, (), elements)
    if not indices:
        return (F(0), *(F(0) for _ in rows), eps**4)
    try:
        x, h = system.solve()
    except ZeroDivisionError:
        # Even an unloaded singular component must be refused.
        m = fmpq_mat([[r.get(i, 0) for i in range(len(K))] for r in K])
        require(m.rank() < len(K), 'solver rejected an invertible fixture')
        return None
    work, moment = system.outputs(x, h, eps=eps)
    linear = [sum((fraction(a)*F(x[indices[j]], h) for j, a in r.items()
                   if j not in fixed), F(0)) for r in rows]
    return work, *linear, moment


def contains(box, truth):
    lo, hi = tuple(map(fraction, box.lo)), tuple(map(fraction, box.hi))
    require(len(lo) == len(hi) == len(truth), 'missing or extra observation')
    for i, v in enumerate(truth[:-1]):
        require(lo[i] <= v <= hi[i], f'linear output {i} outside its interval')
    require(hi[-1] >= 0 and max(0, lo[-1])**4 <= truth[-1] <= hi[-1]**4,
            'smooth stress outside its interval')
    low, high = box.binary64()
    require(all(F(a) <= b <= c <= F(d) for a, b, c, d in zip(low, lo, hi, high, strict=True)),
            'binary64 export rounded inward')


def rejected(exception, func, *args, **kwargs):
    try:
        func(*args, **kwargs)
    except exception:
        return
    raise AssertionError(f'unexpected acceptance by {func}')


def position(x, y, z, variation):
    """Affine shear on the first two layers, local movement in layer three."""
    return ((9*x+y-2*z)/8, F(3*x+11*y+z, 8), F(x-y+13*z+variation, 8))


def cube(x, mask=63):
    cells = []
    for i, vertices in enumerate(kuhn()):
        if not mask & 1 << i:
            continue
        v = [(x+a, b, c) for a, b, c in vertices]
        mu = F(7+i, 8)
        lam = mu * (F(-3, 5) if i % 2 else F(9, 4))
        # Alternate orientation without changing the mesh.
        if (i+x) % 2:
            v.reverse()
        cells.append(Tet(iter(v), mu, lam))
    return cells


def all_subsets():
    coords = {(x, y, z): position(x, y, z, 0)
              for x, y, z in product(range(3), range(2), range(2))}
    trace = [p for p in coords if p[0] == 2]
    fixed = {d for d in product(coords, range(3)) if d[0][0] == 0}
    fixed.add(((2, 0, 1), 2))
    base = Region(coords, iter(cube(0)+cube(1)), iter(fixed),
                  {((1, 0, 1), 0): F(-2, 3), ((2, 1, 1), 1): '0.0625'})
    observations = ({((1, 1, 1), 0): 1}, {((1, 1, 1), 1): -2, ((2, 1, 1), 2): F(1, 3)},
                    {((2, 0, 1), 2): 1})
    eps = F(7, 3000)
    ext = Exterior.prepare(base, trace[::-1], observations, eps=eps)
    counts = {'checked': 0, 'invertible': 0, 'singular_refused': 0,
              'signed_positive': 0, 'signed_negative': 0, 'exact_zero': 0}
    original = ext.evaluate(Region({}, ()))
    for variation, mask in product((0, 1, -1), range(64)):
        cells = cube(2, mask)
        nodes = sorted({node for c in cells for node in c.nodes})
        locations = {p: position(*p, variation*(1+p[1])) if p[0] == 3 else coords[p] for p in nodes}
        loads = {((2, 1, 1), 1): F(-5, 8)}
        local = [{((2, 1, 1), 1): -1}]
        if nodes:
            loads[nodes[-1], 2] = -1
            local.append({(nodes[-1], 0): 0.5, (nodes[0], 1): '0.5'})
        patch = Region(locations, (c for c in cells), (d for d in fixed if d[0] in nodes), loads)
        truth = full((base, patch), [*observations, *local], eps)
        counts['checked'] += 1
        if truth is None:
            rejected(Uncertified, ext.evaluate, patch, local)
            counts['singular_refused'] += 1
        else:
            contains(ext.evaluate(patch, local), truth)
            counts['invertible'] += 1
            for t in truth[1:-1]:
                key = 'signed_positive' if t > 0 else 'signed_negative' if t < 0 else 'exact_zero'
                counts[key] += 1
        require(ext.evaluate(Region({}, ())) == original, 'reversing a local edit changed the cache')
    require(min(counts.values()) > 0, 'fixture failed to cover its intended cases')
    return counts


def malformed_and_empty():
    coords = {0: (0, 0, 0), 1: (1, 0, 0), 2: (0, 1, 0), 3: (0, 0, 1), 4: (0, -1, 0)}
    a = Tet((0, 1, 2, 3))
    b = Tet((0, 1, 4, 3))
    empty = Region({}, ())
    base = Region(coords, (a,), frozenset(product((0, 1, 2), range(3))), {(3, 0): 1})
    patch = Region(coords, iter((b,)), product((0, 1, 4), range(3)))
    one = Exterior.prepare(base, (0, 1, 3))
    require(full((base, patch), ())[0] == 3, 'incorrect two-cell fixture')
    contains(one.evaluate(patch), full((base, patch), ()))
    contains(one.evaluate(empty), full((base,), ()))
    env = Exterior.prepare(empty, (), ({},))
    contains(env.evaluate(empty), full((empty,), ({},)))
    allfixed = Region(coords, (a,), product(range(4), range(3)), {(3, 1): 20})
    contains(env.evaluate(allfixed), full((allfixed,), ({},)))
    for interface in ((), (3,), tuple(range(4))):
        for region in (allfixed, base):
            contains(Exterior.prepare(region, interface).evaluate(empty), full((region,), ()))
    floating = Region(coords, (a,))
    rejected(Uncertified, env.evaluate, floating)
    rejected(Uncertified, Exterior.prepare, floating, ())
    rejected(ValueError, env.evaluate, Region({}, (), loads={(8, 0): 1}))
    rejected(ValueError, env.evaluate, Region({}, ()), ({(8, 0): 1},))
    rejected(ValueError, Exterior.prepare, base, (9,))
    rejected(ValueError, Exterior.prepare, base, (0, 0))
    rejected(ValueError, Exterior.prepare, base, (), eps=0)
    rejected(ValueError, one.evaluate, Region(coords, (b,)))
    rejected(ValueError, one.evaluate, Region({**coords, 3: (0, 0, 2)}, (b,), patch.fixed))
    rejected(ValueError, one.evaluate, Region(coords, (a,), base.fixed))
    rejected(ValueError, Tet, (0, 1, 1, 3))
    for tet in (Tet(a.nodes, mu=0), Tet(a.nodes, lam=F(-2, 3)), Tet((0, 1, 2, 4))):
        rejected(ValueError, env.evaluate, Region(coords, [tet], base.fixed))
    return 'passed'


def aspect_ratios():
    # Six scalar supports remove rigid motions. The nearly coplanar last
    # vertex induces a strongly coupled, nearly singular reduced matrix.
    constraints = {(0, d) for d in range(3)} | {(1, 1), (1, 2), (2, 2)}
    rows = ({(1, 0): 1}, {(2, 1): 1}, {(3, 2): 1})
    envs = {bits: Exterior.prepare(Region({}, ()), (), bits=bits)
            for bits in (64, 160, 384, 768, 1280)}
    outcomes = []
    for exponent in (0, 8, 16, 32, 48, 64, 96, 128, 192, 240):
        dz = F(1, 2**exponent)
        coords = {0: (0, 0, 0), 1: (1, 0, 0), 2: (0, 1, 0), 3: (F(2, 3), F(3, 5), dz)}
        patch = Region(coords, (Tet(tuple(coords)),), constraints, {(3, 2): 1, (2, 1): F(-1, 5)})
        truth = full((patch,), rows)
        require(truth is not None, 'aspect-ratio fixture is singular')
        passed, refused = [], []
        for bits, env in envs.items():
            try:
                box = env.evaluate(patch, rows)
            except Uncertified:
                refused.append(bits)
                continue
            contains(box, truth)
            passed.append(bits)
        require(passed, f'no precision resolved the 2^-{exponent} case')
        outcomes.append({'height_exponent': -exponent, 'certified_bits': passed,
                         'refused_bits': refused})
    return outcomes


def main():
    print(json.dumps({'malformed_and_empty': malformed_and_empty(),
                      'subset_cases': all_subsets(), 'aspect_ratio_cases': aspect_ratios()}, indent=2))


if __name__ == '__main__':
    main()
