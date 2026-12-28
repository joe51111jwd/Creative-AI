"""Strict improving feasibility in the one-observation completion model.

Test the projected formulas by optimizing over the two correction coordinates
directly, then build an actual supported completion for every positive answer.
The application is consulted only for the behavior of its sufficient screen.
"""
from __future__ import annotations

from collections import Counter
from fractions import Fraction as F
from itertools import product
import json

from flint import fmpq as Q, fmpq_mat as Matrix
from editbounds.envelope import envelope
from editbounds.joint import screen
from editbounds.joint_exact import prepare


def require(ok, why):
    if not ok:
        raise ArithmeticError(why)


def above(z, center, rad2):
    """z > center - sqrt(rad2), including a possible rational tangency."""
    return z > center or (center-z)**2 < rad2


def feasible(T, Z, kind, h, b, end):
    """Finite fixtures have a=1, unbounded fixtures use h=k."""
    if T <= 0:
        return False
    if kind == 'stationary':
        return Z >= 0
    if b is None:
        return True
    finite = kind == 'finite'
    D = b - h*h if finite else b
    if D == 0:
        if h >= 0:
            return Z > 0 or (Z == h == 0)
        if finite and T > 1:
            return Z > h or (Z == h and end)
        return Z > h*T
    if finite:
        w = 1-2*T
        if w*abs(w)*b <= h*abs(h):
            return above(Z, h/2, b/4)
        return above(Z, h*T, D*T*(1-T))
    if h > 0 and 4*h*h*T >= b:
        return Z > -b/(4*h)
    return above(Z, h*T, b*T)


def physical(T, Z, r, e, d, p, q, h, c):
    """Seek x=(t,y) with e*t^2+d*y^2 < t, t<T, h*t+c*y <= Z.

    At fixed t the least expensive y is zero or (Z-h*t)/c. On each
    side of h*t=Z the slack is a concave quadratic. Test its vertex and
    endpoints, moving into the open t interval by concavity if necessary.
    """
    if T <= 0:
        return None
    if not r:
        return (F(0), F(0)) if Z >= 0 else None
    upper = min(T, F(1)) if e else T
    cuts = [F(0), upper]
    if h and 0 < Z/h < upper:
        cuts.insert(1, Z/h)
    for lo, hi in zip(cuts[:-1], cuts[1:], strict=True):
        mid = (lo+hi)/2
        if h*mid <= Z:
            m, j = F(0), F(0)
        elif c:
            m, j = -h/c, Z/c
        else:
            continue

        def slack(t):
            return t-e*t*t-d*(m*t+j)**2

        A, B = e+d*m*m, 1-2*d*m*j
        t = min(hi, max(lo, B/(2*A))) if A else (hi if B >= 0 else lo)
        gap = slack(t)
        if gap > 0:
            fraction = gap/(2*(gap+abs(slack(mid))))
            s = t+fraction*(mid-t)
            return s, m*s+j
    # At equality Hx=r. Test positivity of B along x directly.
    if e and T > 1:
        for y in map(F, (0, 1, -1)):
            if not d*y and p+q*y*y > 0 and h+c*y <= Z:
                return F(1), y
    return None


def realize(x, T, Z, r, e, d, p, q, h, c):
    """A symmetric residual completion kills the old coordinate.

    Its remaining 2 by 2 block is tested for PSD and for support of
    each total. In the unused first coordinate both totals are one.
    """
    t, y = x
    gap = t*r-e*t*t-d*y*y
    if not r:
        A, B, C = F(1), F(0), F(1)
    else:
        A, B, C = y*y, -y*t, t*t
        if gap > 0:
            m, n = r-e*t, -d*y
            A += m*m/gap
            B += m*n/gap
            C += n*n/gap
    require(A >= 0 and C >= 0 and A*C >= B*B, 'non-PSD correction')
    for i, j in ((p, q), (e, d)):
        require(i+A > 0 and (i+A)*(j+C) > B*B, 'unsupported total')
    require((e+A)*t+B*y == r and B*t+(d+C)*y == 0, 'incorrect equilibrium')
    require(t*r < T and h*t+c*y <= Z, 'threshold violation')


def fixtures():
    # r, new diagonal e,d, old diagonal p,q, signed probe h,c
    yield 0, 1, 0, 1, 1, 1, 1
    for h, c in ((3, 4), (-3, 4), (0, 1), (1, 1), (-1, 1)):
        yield 1, 1, 1, 1, 1, h, c
    for h, p in product((-1, 0, 1), (0, 1)):
        yield 1, 1, 1, p, 1, h, 0
    for q in (0, 1):
        yield 1, 1, 0, 0, q, -1, 0
    yield 1, 1, 0, 1, 1, 0, 1
    for h, c in product((-1, 0, 1), (0, 2)):
        yield 1, 0, 1, 1, 1, h, c
    yield 1, 0, 0, 1, 1, 0, 1


def diagonal(*a):
    return Matrix([[int(u) if i == j else 0 for j in range(len(a))]
                   for i, u in enumerate(a)])


def mixed_rules(P, H, v, force, work, change, probes, *, sign):
    # Exercise simultaneous row reduction on singular outside-load patches.
    # Original coordinates equal A times the new coordinates. Both v and
    # the old force vanish locally. The target is a dependent probe.
    require(not any(v) and not any(force), 'nonzero old local restriction')
    A = Matrix([[2, 1], [1, 2]])
    k = Q(37, 17)

    def transform(values):
        terms = [Q(t.numerator, t.denominator) for t in values]
        return (A.transpose()*Matrix(2, 1, terms)).entries()

    rows = [transform(probes[0]), transform([1, 0]), transform([0, 1]), [0, 0]]
    args = (A.transpose()*P*A*k, A.transpose()*H*A*k, v, force, k*work,
            [k*x for x in transform(change)])
    first = prepare(*args, rows, outside=True)
    last = prepare(*args, rows[::-1], outside=True)
    require(first.points == last.points[::-1], 'probe order changed reduced rules')
    return first.signed(0, sign), last.signed(3, sign)


def main():
    cases, outcomes, pending, exact = Counter(), Counter(), Counter(), Counter()
    Ts = list(map(F, ('0', '1/10', '1/5', '1/2', '4/5', '1', '2')))
    Zs = list(map(F, ('-4', '-2', '-1', '-1/2', '-2/5', '-3/10', '-1/4',
                      '-1/10', '0', '1/10', '1/2', '1', '2')))
    for raw in fixtures():
        r, e, d, p, q, h, c = item = tuple(map(F, raw))
        kind = 'stationary' if not r else ('finite' if e else 'unbounded')
        b = None if c and not d else e*h*h + c*c
        end = bool(p or (not d and q))
        for mode, sign in product(('local', 'outside', 'zero'), (-1, 1)):
            if mode == 'outside':
                args = (diagonal(p, q), diagonal(e, d), [0, 0], [0, 0], 1,
                        [r, 0], [[sign*h, sign*c]])
                gamma, eta, trial, old = 1, 0, 1, 0
            else:
                a = int(mode == 'local')
                base = [a, 0, 0]
                args = (diagonal(1, p, q), diagonal(1, e, d), base, base, a,
                        [a, r, 0], [[3*a, sign*h, sign*c]])
                gamma, eta, trial, old = 4*a, 6*a*sign, 2*a, 3*a
            outside = mode == 'outside'
            pred = envelope(*args, outside=outside)
            mixed = mixed_rules(*args, sign=sign) if outside and r and not e*d else None
            cases[kind] += 1
            for T, Z in product(Ts, Zs):
                answer = feasible(T, Z, kind, h, b, end)
                x = physical(T, Z, *item)
                require(answer == (x is not None), f'projection mismatch {item}, {T}, {Z}')
                if answer:
                    realize(x, T, Z, *item)
                    outcomes['realized'] += 1
                else:
                    outcomes['impossible'] += 1
                if mixed:
                    a1, a2 = (rule.reason(F(37, 17)*(gamma+T), eta+Z) for rule in mixed)
                    require(a1 == a2 and (a1 == 'retain') == answer,
                            f'mixed decision mismatch {item}, {T}, {Z}')
                    exact[a1] += 1
                result = screen(pred, gamma+T, point=0, old_value=old, trial_work=trial,
                                limit=eta+Z, sign=sign)
                if result.discard:
                    require(not answer, 'false application discard')
                    outcomes['discard_'+result.reason] += 1
                elif not answer:
                    pending[kind] += 1
    print(json.dumps(dict(fixtures=len(list(fixtures())), signed_models=cases,
                          threshold_pairs_per_model=len(Ts)*len(Zs), outcomes=outcomes,
                          impossible_retained_by_screen=pending,
                          mixed_probe_pair_outcomes=exact), indent=2))


if __name__ == '__main__':
    main()
