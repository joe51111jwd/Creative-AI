"""Independently check selected regenerated full-field residuals.

Each reference solution is treated as a proposal. We capture its integer
field, form exact residuals and stress integrals using the separate oracle,
and check inclusion without calling CertifiedReference.failures. BLAS uses
one thread to reproduce the original configuration.
"""
from __future__ import annotations

from fractions import Fraction as F
from itertools import product
import json

from threadpoolctl import threadpool_limits
from editbounds.model import Mesh
from editbounds.refine import Refiner, read_design
from .oracle import Oracle, add_to, kuhn, require, tetrahedron
from .streams import box, load, raw


def rational(v):
    return F(int(v.p), int(v.q))


def psd(a):
    """Exact symmetric square completion with explicit zero-pivot tests."""
    m = [list(map(F, row)) for row in a]
    require(m == list(map(list, zip(*m))), 'nonsymmetric matrix')
    for i, row in enumerate(m):
        if row[i] < 0:
            return False
        if row[i] == 0:
            if any(row[i+1:]):
                return False
            continue
        for j in range(i+1, len(m)):
            coeff = m[j][i]/row[i]
            if coeff:
                for k in range(i+1, len(m)):
                    m[j][k] -= coeff*row[k]
    return True


def local_constants():
    """Find the least integer intact-to-punctured comparison factor per pattern."""
    ids = {p: i for i, p in enumerate(product(range(2), repeat=3))}
    tets = [tetrahedron(t, [ids[p] for p in t]) for t in kuhn()]
    require(all(t.kden == 6 for t in tets), 'non-unit cube')

    def ok(removed, factor):
        a = [{} for _ in range(24)]
        for i, t in enumerate(tets):
            add_to(a, t, -1 if i == removed else factor-1)
        return psd([[row.get(j, 0) for j in range(24)] for row in a])

    result = []
    for k in range(6):
        low, high = 0, 256
        require(ok(k, high), '256 fails the punctured comparison')
        while high-low > 1:
            mid = (low+high)//2
            if ok(k, mid):
                high = mid
            else:
                low = mid
        result.append(high)
    return result


class Capture(Refiner):
    def exact_moment(self, v, scale, omitted, physical, cap):
        require(all(type(x) is int for x in v), 'field is not arbitrary-precision')
        self.snapshot = list(v), scale
        return super().exact_moment(v, scale, omitted, physical, cap)


def compare_base(model, reference):
    csr = reference.K
    require(csr.shape == (model.n, model.n), 'different model dimensions')
    for i, row in enumerate(model.base):
        start, end = csr.indptr[i:i+2]
        stored = dict(zip(csr.indices[start:end], csr.data[start:end], strict=True))
        expected = {j: 10*a for j, a in row.items() if a}
        require(stored == expected, 'assembled unit beam matrix mismatch')
    require(reference.loads == {model.loaded: 12, model.loaded+1: 6, model.loaded+2: -15},
            'different beam loading')


def selection(cases, archive):
    """Include extremes in residual, geometry, observables and number of holes."""
    ids = {0, 15, 31, 607, len(cases)-1}
    criteria = [lambda j: F(archive[j]['residual']), lambda j: len(cases[j]['holes']),
                lambda j: F(cases[j]['lo'][0]), lambda j: F(cases[j]['hi'][3])]
    if cases[0]['design']:
        criteria.extend([lambda j: cases[j]['design']['height'],
                         lambda j: sum(v is not None for v in cases[j]['design']['fins'])])
    for criterion in criteria:
        ids.add(min(range(len(cases)), key=criterion))
        ids.add(max(range(len(cases)), key=criterion))
    return sorted(ids)


def compare(model, reference, item, stamp):
    proof = reference.solve(read_design(item['design']), item['holes'], bits=stamp['bits'])
    x, h = reference.snapshot
    require(h == 1 << stamp['bits'], 'wrong field scale')
    system = model.build(item['design'], item['holes'])
    rho = system.residual_l1(x, h)
    require(rho == rational(proof.residual), 'independent residual mismatch')
    # The actual residual may change across BLAS versions and processors.
    identical = rho == F(stamp['residual'])
    work, p, q, moment = system.outputs(x, h, check=False)
    require((work, p, q) == tuple(map(rational, proof.center)), 'wrong linear output')
    require(moment == rational(proof.moment), 'wrong stress moment')
    intact_tets = len(system.tets)+len(item['holes'])
    C = 90*intact_tets**2*(16 if item['holes'] else 1)
    delta = C*C*rho
    err = F(sum(map(abs, system.f.values())), system.denominator)*delta
    require((err, delta, delta) == tuple(map(rational, proof.err)), 'error radius mismatch')
    s = 25*C*rho
    require(s == rational(proof.stress_err), 'stress radius mismatch')
    lo, hi = box(item)
    for j, (center, radius) in enumerate(zip((work, p, q), (err, delta, delta), strict=True)):
        require(lo[j] <= center-radius and center+radius <= hi[j], 'linear containment failed')
    require(hi[-1] >= s and max(0, lo[-1]+s)**4 <= moment <= (hi[-1]-s)**4,
            'stress containment failed')
    return identical


def main():
    summary = {'least_integer_comparison': local_constants(), 'sample': []}
    with threadpool_limits(limits=1):
        prior = None
        for info in load('speed'):
            if prior != info['mesh']:
                model = Oracle(**info['mesh'])
                ref = Capture(Mesh(**info['mesh']))
                compare_base(model, ref)
                prior = info['mesh']
            cases = list(raw(info['path']))
            archive = list(raw('audit-'+info['path']))
            ids = selection(cases, archive)
            matching = sum(compare(model, ref, cases[i], archive[i]) for i in ids)
            summary['sample'].append({'file': info['path'], 'ids': ids,
                                      'successful_comparisons': len(ids),
                                      'identical_archived_residuals': matching})
    print(json.dumps(summary, indent=2))


if __name__ == '__main__':
    main()
