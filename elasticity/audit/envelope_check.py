"""Independent exact audit of the single-displacement completion envelope.

Run python -m audit.envelope_check from the repository root. --record creates
the initial summary. Both full systems are solved directly over the rationals.
The reference range uses full-dimensional congruence, with no API rank solver,
outside-coordinate reduction, centered right-hand side, or kernel witness.
"""

from __future__ import annotations

import argparse
import json
from collections import Counter
from hashlib import sha256
from pathlib import Path
from random import Random

from flint import fmpq as R
from flint import fmpq_mat as M

from editbounds.envelope import envelope

SEED = 202612281223
RECORD = Path(__file__).with_suffix(".json")


def require(ok, why):
    if not ok:
        raise AssertionError(why)


def col(values):
    v = list(values)
    return M(len(v), 1, v)


def dot(x, y):
    return (x.transpose() * y)[0, 0]


def energy(A, x):
    return dot(x, A * x)


def outer(x):
    return x * x.transpose()


def diagonal(*entries):
    a = M(len(entries), len(entries))
    for i, v in enumerate(entries):
        a[i, i] = v
    return a


def identity(n):
    return diagonal(*([1] * n))


def extend(x, n):
    ans = M(n, n)
    for i in range(x.nrows()):
        for j in range(x.ncols()):
            ans[i, j] = x[i, j]
    return ans


def pad(x, n):
    return col([*x.entries(), *([0] * (n - x.nrows()))])


def head(x, m):
    return col(x.entries()[:m])


def quotient(a, b):
    return a / b if b else R(0)


def generalized_inverse(H):
    """Exact H-orthogonalization of the coordinate directions."""
    n = H.nrows()
    W = M(n, n)
    I = identity(n)
    for i in range(n):
        e = M(n, 1)
        e[i, 0] = 1
        x = e - W * H * e
        d = energy(H, x)
        require(d >= 0, "indefinite minimum")
        if d:
            W += outer(x) * (1 / d)
    require(H * W * H == H and W * H * W == W, "generalized inverse")
    return W, I - H * W


def check_range(observed, expected, value, bits):
    """Test exact endpoints and outward rounding, including open limiting cases."""
    left, right, radius2 = expected
    require((observed.left, observed.right, observed.radius2) == expected, "wrong marginal")
    require(radius2 >= 0 and observed.contains(value), "exact range missed direct solve")
    low, high = observed.interval(bits)
    unit = R(1, 1 << bits)
    for endpoint, base, sign in [(low, left, -1), (high, right, 1)]:
        if base is None:
            require(endpoint is None, "incorrect finite endpoint")
            continue
        require(endpoint is not None and sign * (endpoint - value) >= 0, "rounded miss")
        gap = sign * (endpoint - base)
        require(gap >= 0 and gap**2 >= radius2, "inward rounding")
        require(gap < unit or (gap - unit) ** 2 < radius2, "excess radical rounding")
        require(observed.contains(base), "base missing")
        require(not observed.contains(endpoint + sign * unit), "outside point accepted")


def expected_point(v, H, F, g, W, J, beta, s, a, actual, t):
    """Compute the support function and check strictness or the parabolic law."""
    vg = dot(v, g)
    base = s * vg
    if a == 0 or g == H * v * quotient(vg, beta):
        return "fixed", (base, base, R(0))
    jg = J * g
    if a is not None:
        if any(jg.entries()):
            return "free_at_finite_work", (None, None, R(0))
        center = (base + dot(g, W * F)) / 2
        radius2 = a * (energy(W, g) - quotient(vg**2, beta)) / 4
        return "ellipsoid", (center, center, radius2)
    jf = J * F
    i = next(i for i, x in enumerate(jf.entries()) if x)
    k = jg[i, 0] / jf[i, 0]
    if jg != jf * k:
        return "independent_modes", (None, None, R(0))
    p = g - F * k
    b = energy(W, p) - quotient(dot(v, p) ** 2, beta)
    require(t > 0 and b >= 0, "parabolic parameters")
    diff = actual - base - k * t
    if b:
        require(diff**2 < t * b, "strict parabolic bound")
    else:
        require(diff == 0, "proportional reading")
    if not k:
        return "free_by_work", (None, None, R(0))
    boundary = base - b / (4 * k)
    require(k * (actual - boundary) > 0, "open one-sided endpoint")
    kind = ("parabolic" if b else "linear") + ("_lower" if k > 0 else "_upper")
    if k > 0:
        return kind, (boundary, None, R(0))
    return kind, (None, boundary, R(0))


def check_stress(box, local, exterior, v, result, eps, bits):
    """A sample contributes (xᵀ A x)² where A is a squared-stress form."""
    fixed, changed, constant = result
    old = sum((energy(A, v) ** 2 for A in fixed), R(0))
    loc = R(0)
    if box.local_midpoint is not None:
        loc = sum((energy(A, col(box.local_midpoint)) ** 2 for A in changed), R(0))
    low, high = box.stress(old, loc, constant, eps=eps, bits=bits)
    truth = (
        eps**4
        + sum((energy(A, exterior) ** 2 for A in fixed), R(0))
        + sum((energy(A, local) ** 2 for A in changed), R(0))
    )
    require(0 <= eps <= low and low**4 <= truth, "stress lower")
    if box.local_midpoint is None:
        require(low == eps and high is None, "unbounded stress fallback")
    else:
        require(high is not None and high >= low and truth <= high**4, "stress upper")
    return low, high, truth


def columns(A):
    for j in range(A.ncols()):
        yield col(A[i, j] for i in range(A.nrows()))


def completion(v, f, F, s, x, H, B, *, boundary):
    """Realize a prescribed correction and independently solve both completions."""
    n = H.nrows()
    I = identity(n)
    D = I - outer(v) * quotient(R(1), dot(v, v))
    z = D * x
    Rnew = D - outer(z) * (1 / dot(z, z))
    require(
        Rnew * Rnew == Rnew and Rnew * v == M(n, 1) and Rnew * x == M(n, 1), "support projector"
    )
    target = v * s + x
    p = F - H * target
    if boundary:
        require(not any(p.entries()), "wrong boundary correction")
    else:
        require(dot(x, p) > 0 and dot(v, p) == 0, "strict interior residual")
        Rnew += outer(p) * (1 / dot(x, p))
    old, new = B + Rnew, H + Rnew
    require(old.det() > 0 and new.det() > 0, "constructed loss of support")
    require(old.solve(f) == v and new.solve(F) == target, "constructed full-system answer")
    return target


def free_top(stats, v, f, F, g, Z, B0, u, a, s, H, B):
    """At attainable maximal work an incompatible probe can omit one value."""
    n = H.nrows()
    direction = next(z for z in columns(Z) if dot(z, g))
    direction *= 1 / dot(direction, g)
    free = (identity(n) - direction * g.transpose()) * Z
    varying = B0 * free
    U = B0 * u
    Y = B0 * direction
    forbidden = None
    if not any(varying.entries()) and any(Y.entries()):
        offset = -dot(U, Y) / dot(Y, Y)
        if not any((U + Y * offset).entries()):
            forbidden = dot(u, g) + offset
    if forbidden is None:
        stats["free_line_at_top"] += 1
        targets = (R(0),)
    else:
        stats["punctured_line_at_top"] += 1
        targets = (forbidden - 1, forbidden + 1)
    for target in targets:
        x = u + direction * (target - dot(u, g))
        if not any((B0 * x).entries()):
            x += next(z for z in columns(free) if any((B0 * z).entries()))
        sol = completion(v, f, F, s, x, H, B, boundary=True)
        require(
            dot(sol, F) == s * dot(v, F) + a and dot(sol, g) == s * dot(v, g) + target,
            "free top",
        )
        stats["constructed_free_top_pairs"] += 1


def finite_witnesses(stats, v, f, F, g_list, W, H, B, beta, s, a, t, y):
    """Attainment at the upper work endpoint and the joint work-reading law."""
    u = W * F - v * s
    low = s * dot(v, F)
    require(H * u == F - H * v * s and energy(H, u) == a, "incorrect full-space correction")
    # B_0 is the old minimum energy after minimizing over multiples of v.
    B0 = B - outer(f) * quotient(R(1), dot(v, f))
    Z = identity(H.nrows()) - W * H
    require(H * Z == M(H.nrows(), H.nrows()), "kernel projection")
    candidate = None
    if any((B0 * u).entries()):
        candidate = u
    else:
        for z in columns(Z):
            if any((B0 * z).entries()):
                candidate = u + z
                stats["upper_needs_null_shift"] += 1
                break
    if candidate is None:
        stats["upper_excluded"] += 1
        require(t < a, "unattainable upper endpoint")
    else:
        require(energy(B0, candidate) > 0, "old support test")
        last = completion(v, f, F, s, candidate, H, B, boundary=True)
        require(dot(last, F) == low + a, "upper endpoint witness")
        stats["upper_attained_by_construction"] += 1

    generated = False
    for g in g_list:
        # Incompatibility is checked separately in expected_point.
        if H * W * g != g:
            if candidate is not None:
                free_top(stats, v, f, F, g, Z, B0, u, a, s, H, B)
            continue
        w = W * g - v * quotient(dot(v, g), beta)
        h, b = dot(u, g), energy(H, w)
        det = a * b - h * h
        z = dot(y, g) - s * dot(v, g)
        left, right = (a * z - h * t) ** 2, t * (a - t) * det
        require(det >= 0 and left <= right, "joint closed ellipse")
        if det and t < a:
            require(left < right, "joint ellipse strictness")
            stats["strict_joint_readings"] += 1
        else:
            require(left == right, "degenerate ellipse or work endpoint")
            stats["joint_equalities"] += 1
        if b and (2 * z - h) ** 2 == a * b:
            require(t == a and not det, "unattainable signed endpoint")
            stats["signed_nontrivial_endpoint"] += 1

        if det and not generated:
            # A strict off-axis pair at work t*=a/3, using a rational step.
            # lambda² b ≤ a/16 < 2a/9 by the arithmetic-geometric mean.
            step = a / (a + 4 * b)
            x = u * R(1, 3) + (w - u * (h / a)) * step
            sol = completion(v, f, F, s, x, H, B, boundary=False)
            zstar = h / 3 + step * det / a
            require((a * zstar - h * a / 3) ** 2 < 2 * a * a * det / 9, "generated interior")
            require(
                dot(sol, F) == low + a / 3 and dot(sol, g) == s * dot(v, g) + zstar,
                "prescribed joint witness",
            )
            stats["constructed_strict_pairs"] += 1
            generated = True


def wire(values):
    """Stable, dimension-preserving encoding for the summary digests."""
    if isinstance(values, M):
        return [values.nrows(), values.ncols(), list(map(str, values.entries()))]
    if isinstance(values, R):
        return str(values)
    if isinstance(values, (tuple, list)):
        return [wire(v) for v in values]
    return values


class Audit:
    def __init__(self):
        self.count = Counter()
        self.points = Counter()
        self.groups = Counter()
        self.digest = sha256()
        self.seen = set()
        self.joint = Counter()

    def check(self, group, P, Q, E, f, delta, probes, *, stress=None):
        """E, f and both solutions are full. P, Q, delta and probes are local."""
        m, n = P.nrows(), E.nrows()
        before, after = extend(P, n) + E, extend(Q, n) + E
        # PSD follows from fixture construction. Positive determinant rules out a mechanism.
        require(before.det() > 0 and after.det() > 0, "unsupported oracle system")
        F = f + pad(delta, n)
        v, y = before.solve(f), after.solve(F)
        require(before * v == f and after * y == F, "direct solve residual")
        work, truth = dot(v, f), dot(y, F)
        outside = any(f.entries()[m:])
        box = envelope(
            P,
            Q,
            head(v, m).entries(),
            head(f, m).entries(),
            work,
            delta.entries() if any(delta.entries()) else None,
            [g.entries() for g in probes],
            outside=outside,
        )
        w = E * v
        d = dot(v, w)
        H = extend(Q, n) + (outer(w) * (1 / d) if d else M(n, n))
        beta = energy(H, v)
        W, J = generalized_inverse(H)
        s = quotient(dot(v, F), beta)
        low = quotient(dot(v, F) ** 2, beta)
        upper = None if any((J * F).entries()) else energy(W, F)
        a = None if upper is None else upper - low
        t = truth - low
        bits = (0, 11, 128)[self.count["systems"] % 3]
        check_range(box.compliance, (low, upper, R(0)), truth, bits)
        require(len(probes) == len(box.points), "missing readings")
        for g, reading in zip(probes, box.points, strict=True):
            g = pad(g, n)
            target = dot(y, g)
            kind, answer = expected_point(v, H, F, g, W, J, beta, s, a, target, t)
            check_range(reading, answer, target, bits)
            self.points[kind] += 1

        if a is None:
            require(
                t > 0 and box.local_midpoint is None and box.exterior_factor is None,
                "infinite compliance handling",
            )
            self.count["unbounded_work"] += 1
        else:
            require((a == 0 and t == 0) or (0 < t <= a), "work endpoint")
            local_error = head(y, m) - col(box.local_midpoint)
            fixed_error = y - v * box.exterior_factor
            require(energy(Q, local_error) + energy(E, fixed_error) == a / 4, "broken midpoint")
            midpoint = (v * s + W * F) * R(1, 2)
            require(energy(Q, head(midpoint, m) - col(box.local_midpoint)) == 0, "local stress")
            if d:
                require(dot(w, midpoint) / d == box.exterior_factor, "exterior scaling")
            if a:
                finite_witnesses(
                    self.joint,
                    v,
                    f,
                    F,
                    [pad(g, n) for g in probes],
                    W,
                    H,
                    H + extend(P - Q, n),
                    beta,
                    s,
                    a,
                    t,
                    y,
                )
            self.count["finite_work"] += 1
            self.count["zero_width_work"] += int(not a)
        tests = ((R(0), 0), (R(1, 1000), 128), (R(3, 7), 11))
        if stress is None:
            tests = [tests[self.count["systems"] % 3]]
        stress_data = stress if stress is not None else ([E], [Q], R(1))
        readings = [
            check_stress(box, head(y, m), y, v, stress_data, eps, k) for eps, k in tests
        ]
        self.count["stress_checks"] += len(readings)
        self.count["systems"] += 1
        self.count["outside"] += int(outside)
        self.count["old_zero"] += int(not work)
        self.count["zero_exterior_energy"] += int(not d)
        self.count["singular_exterior"] += int(not E.det())
        self.count["singular_minimum"] += int(not H.det())
        self.count["singular_new_local"] += int(not Q.det())
        self.count["signed_probes"] += len(probes)
        self.count["physical_stress"] += int(stress is not None)
        self.count["physical_finite_stress"] += int(
            stress is not None and readings[0][1] is not None
        )
        self.count["distinct_probes_within_systems"] += len(
            {tuple(g.entries()) for g in probes}
        )
        self.groups[group] += 1
        system = wire((P, Q, E, f, delta))
        self.seen.add(json.dumps(system))
        intervals = [(a.left, a.right, a.radius2) for a in (box.compliance, *box.points)]
        payload = wire(
            (
                group,
                system,
                probes,
                v,
                y,
                stress,
                work,
                truth,
                intervals,
                box.exterior_factor,
                box.local_midpoint,
                readings,
            )
        )
        self.digest.update((json.dumps(payload, separators=(",", ":")) + "\n").encode())
        return y, truth, box


def random_trials(audit):
    rng = Random(SEED)

    def rnd():
        return R(rng.randrange(-4, 5), rng.randrange(1, 6))

    def random_vector(n):
        return col(rnd() for _ in range(n))

    def gram(n, rows):
        X = M(rows, n, [rnd() for _ in range(rows * n)])
        return X.transpose() * X

    for j in range(288):
        m = 1 + rng.randrange(5)
        n = m + rng.randrange(4)
        mode = j % 8
        for _ in range(200):
            p, q = rng.randrange(m + 2), rng.randrange(m + 2)
            P, Q = gram(m, p), gram(m, q)
            e = n - rng.randrange(min(p, q, n - 1) + 1)
            if mode == 0:
                v = random_vector(n)
                if not any(v.entries()):
                    continue
                E = identity(n) - outer(v) * (1 / dot(v, v))
            else:
                E = gram(n, e)
            A = extend(P, n) + E
            if A.det() and (extend(Q, n) + E).det():
                break
        else:
            raise AssertionError("unable to generate support")
        if mode == 0:
            f = A * v
        elif mode == 1:
            f = M(n, 1)
        elif mode == 2:
            # Prescribe a zero trace and allow nonzero exterior forces.
            f = A * col([0] * m + random_vector(n - m).entries())
        elif mode == 3 or n == m:
            f = pad(random_vector(m), n)
        else:
            f = random_vector(n)
        u = head(A.solve(f), m)
        equal = (Q - P) * u
        if mode == 4:
            delta = equal
        elif mode == 5:
            delta = equal + Q * random_vector(m)
        elif mode == 6:
            delta = M(m, 1)
        elif mode == 7 and n == m:
            delta = -f
        else:
            delta = random_vector(m)
        # Difference from the equilibrium at u has only local support.
        r = delta - equal
        controlled = Q * random_vector(m)
        probes = [
            M(m, 1),
            random_vector(m),
            r,
            -r,
            controlled,
            r + controlled,
            controlled - r,
            head(f, m),
        ]
        audit.check("random_grams", P, Q, E, f, delta, probes)


def endpoint_trials(audit):
    e1, e2, e3 = col([1, 0, 0]), col([0, 1, 0]), col([0, 0, 1])
    P = diagonal(1, 0, 0)
    Q = diagonal(1, 1, 0)
    for bits in [2, 31, 107, 521]:
        huge = R(1 << bits)
        for e in [huge, 1 / huge]:
            # C = 1 + 1/(1+e). At e=0 the old system loses its support.
            y, C, _ = audit.check(
                "finite_open_upper", P, Q, diagonal(0, e, 1), e1, e2, [e1, e2, e3]
            )
            require(C == 1 + 1 / (1 + e) and 1 < C < 2, "finite endpoints")
            # Every t>0 can occur at the same data in the unbounded branch.
            y, C, _ = audit.check(
                "arbitrary_work", P, Q, diagonal(0, 1, 1 / e), e1, e3, [e1, e2, e3, -e3]
            )
            require(C == 1 + e and y[2, 0] == e, "prescribed work")
        for sign in [-1, 1]:
            h = sign * (1 - 1 / huge)
            # The 2x2 block has determinant 4. The signed lower or upper
            # endpoint is approached at fixed work increment t=1/4.
            a, b = (1 + h * h) / (1 - h * h), 4 * h / (1 - h * h)
            E = M([[0, 0, 0], [0, a, b], [0, b, 4 * a]])
            y, C, _ = audit.check("open_parabola", P, Q, E, e1, e3, [e2 + e3, e2 - e3, e2])
            require(C == R(5, 4) and y == col([1, -h / 2, R(1, 4)]), "parabola approach")

            # Both old and new are positive definite. The incompatible probe
            # e3 takes a large signed value at fixed work. e2 approaches ±1/2.
            x = col([R(1, 2), h / 2, sign * huge])
            z = e1 - Q * x
            E = outer(z) * (1 / dot(z, x)) + identity(3) - outer(x) * (1 / dot(x, x))
            y, C, _ = audit.check(
                "ellipsoid_and_free", M(3, 3), Q, E, M(3, 1), e1, [e2, e3, e1 + e2]
            )
            require(y == x and C == R(1, 2), "ellipsoid approach")

    # A correction e2 alone fails the old support test. e2+e3 works.
    P = diagonal(1, 0, 1)
    E = outer(e2 - e3) * R(1, 2)
    y, C, _ = audit.check("null_shift_unlocks_upper", P, Q, E, e1, e2, [e2, -e2, e3])
    require(y == e1 + e2 + e3 and C == 2, "boundary with a necessary null shift")

    # Full v has a nonzero third component even though that force is zero.
    # Since d=0, the entire exterior carries zero stress in the old field.
    E = identity(3) - outer(e1 + e3) * R(1, 2)
    audit.check("zero_action", diagonal(1, 0), identity(2), E, e1, col([0, 2]), [col([1, 1])])
    # Old local v=0 but the old work and the exterior energy are both 1.
    audit.check(
        "zero_observed_trace",
        M(1, 1),
        M(1, 1),
        M([[2, 1], [1, 1]]),
        col([1, 1]),
        col([1]),
        [col([1]), col([-1])],
    )
    for f in (e1, M(3, 1)):
        audit.check("empty_local", M(0, 0), M(0, 0), identity(3), f, M(0, 1), [M(0, 1)])


def tensor_element(points, slots, size, mu, lam):
    """Independent P1 assembly from tensor strains. None marks a clamped vertex."""
    T = M([[1, *x] for x in points])
    V = abs(T.det()) / 6
    grad = T.inv()
    strain = [M(3, 3) for _ in range(size)]
    for vertex, slot in enumerate(slots):
        if slot is None:
            continue
        for j in range(3):
            G = M(3, 3)
            for k in range(3):
                G[j, k] = grad[1 + k, vertex]
            strain[3 * slot + j] = (G + G.transpose()) * R(1, 2)

    def trace(A):
        return sum(A[i, i] for i in range(3))

    def flat(fields):
        return M([field.entries() for field in fields])

    stress = [s * (2 * mu) + identity(3) * (lam * trace(s)) for s in strain]
    dev = flat([s - identity(3) * (trace(s) / 3) for s in stress])
    K = flat(strain) * flat(stress).transpose() * V
    B = dev * dev.transpose() * R(3, 2)
    return K, B, 3 * mu / V


def tetrahedra(audit):
    rng = Random(SEED + 1)
    O, Y, Z, A, B = (0, 0, 0), (0, 1, 0), (0, 0, 1), (1, 0, 0), (1, -1, -1)

    def element(vertices, slots, size):
        mu = R(rng.randint(1, 20), rng.randint(1, 20))
        lam = rng.choice([mu, -mu / 2, 1000 * mu, -2 * mu / 3 + mu / (1 << 30)])
        return tensor_element(vertices, slots, size, mu, lam)

    def patch():
        C = (R(rng.randint(5, 19), 4), R(1, 3), R(1, 7))
        return element([A, Y, Z, C], [0, None, None, None], 3)

    for i in range(48):
        k1, b1, c1 = element([O, Y, Z, B], [None, None, None, 1], 6)
        k2, b2, c2 = element([A, Y, Z, B], [0, None, None, 1], 6)
        P = patch()[0] if i % 3 else M(3, 3)
        Q, b3, c3 = patch() if i % 3 != 1 else (M(3, 3), M(3, 3), R(0))
        f = col([rng.randint(-10, 10) for _ in range(3)] + ([3, -5, 1] if i % 2 else [0, 0, 0]))
        delta = col(rng.randint(-10, 10) for _ in range(3))
        probes = [col(v) for v in identity(3).tolist()]
        audit.check(
            ["tet_add", "tet_delete", "tet_replace"][i % 3],
            P,
            Q,
            k1 + k2,
            f,
            delta,
            probes,
            stress=([b1, b2], [b3], max(c1, c2, c3)),
        )


def rejection_checks():
    zero = M(2, 2)
    good = {"P": identity(2), "Qnew": identity(2), "v": [1, 0], "f": [1, 0], "work": 1}
    cases = [
        {"P": M([[1, 2], [2, 1]])},
        {"Qnew": M([[1, 0], [1, 1]])},
        {"Qnew": diagonal(-R(1, 1 << 333), 1)},
        {"P": M(1, 2)},
        {"delta": [0]},
        {"probes": [[0, 1, 2]]},
        {"outside": 1},
        {"outside": True},
        {"work": -1},
        {"work": 0},
        {"work": 2},
        {"f": [1, 1]},
        {"P": diagonal(2, 1)},
        {"Qnew": zero},
    ]
    for changes in cases:
        try:
            envelope(**(good | changes))
        except (ValueError, TypeError, ArithmeticError):
            continue
        raise AssertionError(f"invalid data accepted {changes}")
    return len(cases)


def run():
    audit = Audit()
    endpoint_trials(audit)
    random_trials(audit)
    tetrahedra(audit)
    require(len(audit.points) == 9, "missing signed branch")
    require(len(audit.seen) == audit.count["systems"], "duplicate full model")
    require(audit.joint["upper_needs_null_shift"] >= 1, "missing null shift")
    require(audit.joint["punctured_line_at_top"] >= 1, "missing punctured line")
    require(
        audit.joint["upper_excluded"] + audit.joint["upper_attained_by_construction"]
        == audit.count["finite_work"] - audit.count["zero_width_work"],
        "upper count",
    )
    return {
        "seed": SEED,
        "counts": dict(audit.count),
        "families": dict(audit.groups),
        "signed_branches": dict(audit.points),
        "finite_joint": dict(audit.joint),
        "distinct_systems": len(audit.seen),
        "original_full_solves": 2 * audit.count["systems"],
        "constructed_full_solves": 2
        * (
            audit.joint["upper_attained_by_construction"]
            + audit.joint["constructed_strict_pairs"]
            + audit.joint["constructed_free_top_pairs"]
        ),
        "rejected_inputs": rejection_checks(),
        "input_and_output_sha256": audit.digest.hexdigest(),
        "failures": [],
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    mode = p.add_mutually_exclusive_group()
    mode.add_argument("--record", action="store_true")
    mode.add_argument("--check", action="store_true", help="verify frozen summary (default)")
    args = p.parse_args()
    counts = run()
    text = json.dumps(counts, indent=2) + "\n"
    if args.record:
        with RECORD.open("x") as f:
            f.write(text)
    else:
        require(counts == json.loads(RECORD.read_text()), "audit summary changed")
    print(text, end="")


if __name__ == "__main__":
    main()
