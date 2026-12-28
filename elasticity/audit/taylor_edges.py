"""Independent rational checks of the stress derivative, remainder and tangent."""
from __future__ import annotations

from collections import Counter
from itertools import combinations, product
from hashlib import sha256
from pathlib import Path
from random import Random
import json

from flint import ctx, fmpq as Q, fmpq_mat as M

from editbounds.model import Mesh
from editbounds.patch import Ledger
from editbounds.taylor import TaylorLedger
from .general_check import contains, fraction
from .oracle import Oracle, require
from .reversals import templates, exact_term, fields


def dot(x, y):
    return (x.transpose()*y)[0, 0]


def gather(u, ids):
    return M(24, 1, [u[i, 0] if i >= 0 else 0 for i in ids])


def gradient(cells, u, missing=None):
    """Compute q times half its derivative from the stress tensor directly."""
    g = M(24, 1)
    moment = peak = Q(0)
    for k, e in enumerate(cells):
        if k == missing:
            continue
        stress = [sum((w*u[j, 0] for j, w in row), Q(0))/e.sden for row in e.maps]
        trace = sum(stress[:3])
        derivative = [(3*d-trace)/2 for d in stress[:3]] + [3*d for d in stress[3:]]
        q = sum(s*t for s, t in zip(stress, derivative, strict=True))
        require(q >= 0, 'negative squared stress')
        moment += q*q
        peak = max(q, peak)
        for s, row in zip(derivative, e.maps, strict=True):
            for j, w in row:
                g[j, 0] += w*s*q/e.sden
    require(dot(g, u) == moment, 'Euler identity for moment')
    return g, moment, peak


def build(oracle, ledgers, stats):
    system = oracle.build()
    U = fields(system)
    data = list(templates())
    cells = data[0][0]
    intact = data[0][2]+data[0][3]
    corners = list(product(range(2), repeat=3))
    addrs = []
    G = M(oracle.n, 1)
    K = M([[Q(row.get(j, 0), system.denominator) for j in range(oracle.n)]
           for row in system.K])
    table = {}
    peak = Q(0)
    for j, (x, y, z) in enumerate(corners):
        nodes = [oracle.node[x+a, y+b, z+c] for a, b, c in corners]
        ids = [3*m+i for m in nodes for i in range(3)]
        addrs.append(ids)
        X = M([U[i] if i >= 0 else [0, 0, 0] for i in ids])
        v = M(24, 1, [X[i, 0] for i in range(24)])
        g0, m0, q0 = gradient(cells, v)
        for a, i in enumerate(ids):
            if i >= 0:
                G[i, 0] += g0[a, 0]
        table[j, None] = (v, g0, m0, q0, intact, Q(0), Q(0), Q(0))
        peak = max(peak, q0)
    adjoint = K.solve(G)
    require(K*adjoint == G, 'nonzero exact adjoint residual')
    # A gauge independent of the solver's RREF pivots.
    free = [i for i in range(24) if i not in (0, 1, 2, 13, 14, 8)]
    R = M([[int(i == j) for j in range(24)] for i in free])
    with ctx.workprec(320):
        for led in ledgers:
            require(led.anchor.q0 >= peak, 'underestimated intact stress maximum')
            for i, x in enumerate(adjoint.entries()):
                ball = led.anchor.y[led.anchor.mesh.block+i]
                require(ball.lower().fmpq() <= x <= ball.upper().fmpq(), 'adjoint miss')
                stats['adjoint_entries'] += 1
    for j, ids in enumerate(addrs):
        v, g0 = table[j, None][:2]
        y = gather(adjoint, ids)
        X = M([U[i] if i >= 0 else [0, 0, 0] for i in ids])
        for _, k, D, P, Z in data:
            z = Z*v
            mid = v+z/2
            g, moment, q = gradient(cells, mid, k)
            h = D*y + g - g0
            b = R.transpose() * (R*P*R.transpose()).solve(R*h)
            require(P*b == h, 'incompatible gradient correction')
            J = dot(b, P*b)
            H = dot(z, P*z)
            center = dot(z, P*y)+(dot(z, h)-dot(z, g))/2
            table[j, k] = (mid, g, moment, q, P, H, J, center)
            exact = exact_term(data[k], X) + (fraction(center), fraction(J))
            for led in ledgers:
                with ctx.workprec(led.anchor.bits):
                    values = led.anchor.term(j, k)
                require(len(values) == 12, 'wrong local scalar count')
                for (lo, hi), x in zip(values[:11], exact, strict=True):
                    require(fraction(lo) <= x <= fraction(hi), 'local term miss')
                    stats['enclosed_local_scalars'] += 1
                require(led.anchor.q0 + values[11][1] >= max(q, led.anchor.q0),
                        'insufficient maximum-stress increment')
                stats['maximum_increments'] += 1
    return addrs, table


def designs():
    for j, k in product(range(8), range(6)):
        yield {j: k}
    for a, b in combinations(range(8), 2):
        for i, j in product(range(6), repeat=2):
            yield {a: i, b: j}
    rng = Random(202612281340)
    for _ in range(128):
        yield {j: rng.randrange(6) for j in range(8)}
    yield {}


def check(oracle, addrs, table, design, stats):
    system = oracle.build(holes=[6*j+k for j, k in design.items()])
    u, denom = system.solve()
    truth = system.outputs(u, denom)
    field = M(oracle.n, 1, [Q(x, denom) for x in u])
    H = J = L = center = error = qmax = Q(0)
    moment = Q(1, 1000**4)
    for j, ids in enumerate(addrs):
        mid, g, m, q, P, h, e, s = table[j, design.get(j)]
        dx = gather(field, ids)-mid
        error += dot(dx, P*dx)
        L += dot(g, dx)
        H, J, center = H+h, J+e, center+s
        moment += m
        qmax = max(qmax, q)
    require(4*error == H and H >= 0 and J >= 0, 'hypercircle failure')
    require(4*(L-center)**2 <= H*J, 'first variation miss')
    actual = Q(truth[3].numerator, truth[3].denominator)
    rest = actual - moment - 4*L
    r2 = 18*error
    left = rest - r2*(6*qmax+r2)
    require(rest >= 0 and (left <= 0 or left**2 <= 16*qmax*r2**3),
            'quartic remainder miss')
    require(max(0, moment+L)**4 <= actual*moment**3, 'rooted tangent miss')
    stats['variation_' + ('positive' if L > 0 else 'negative' if L < 0 else 'zero')] += 1
    stats['exact_designs'] += 1
    return truth


def main():
    oracle = Oracle(2, 2, 2)
    mesh = Mesh(2, 2, 2)
    bits = (16, 64, 160)
    ledgers = [TaylorLedger.prepare(mesh, bits=b) for b in bits]
    base = [Ledger(led.anchor.original) for led in ledgers]
    initial = [led.bounds() for led in ledgers]
    stats = Counter()
    detail = {b: Counter() for b in bits}
    ids, table = build(oracle, ledgers, stats)
    old = {}
    seen = set()
    for design in designs():
        key = tuple(sorted(design.items()))
        require(key not in seen, 'repeated target design')
        seen.add(key)
        truth = check(oracle, ids, table, design, stats)
        edits = [(j, design.get(j)) for j in reversed(range(8))
                 if old.get(j) != design.get(j)]
        for b, led, basic in zip(bits, ledgers, base, strict=True):
            for j, k in edits:
                led.set_cell(j, k)
                basic.set_cell(j, k)
            box = led.bounds()
            comparison = basic.bounds()
            require(led.holes() == tuple(sorted(6*j+k for j, k in design.items())),
                    'different edit set')
            contains(box, truth)
            require(box.lo[:3] == comparison.lo[:3] and box.hi[:3] == comparison.hi[:3],
                    'linear reading changed')
            require(comparison.lo[3] <= box.lo[3] <= box.hi[3] <= comparison.hi[3],
                    'stress wider')
            detail[b]['checked_boxes'] += 1
            detail[b]['improved_lower'] += int(box.lo[3] > comparison.lo[3])
            detail[b]['improved_upper'] += int(box.hi[3] < comparison.hi[3])
            detail[b]['improved_box'] += int(box != comparison)
            detail[b]['updates'] += len(edits)
        old = design
    for x, led in zip(initial, ledgers, strict=True):
        require(led.bounds() == x and led.total == ((Q(0), Q(0)),)*12, 'failed restoration')
    digests = {f: sha256(Path('editbounds', f).read_bytes()).hexdigest()
               for f in ('taylor.py', 'gradient.py', 'patch.py', 'verified.py')}
    print(json.dumps(dict(tests=stats, by_bits=detail, versions_sha256=digests), indent=2))


if __name__ == '__main__':
    main()
