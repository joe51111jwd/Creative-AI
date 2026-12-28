"""Joint completion tests, including independent supported constructions."""

from fractions import Fraction as F
from itertools import product

import pytest

from audit.joint_complete import diagonal, fixtures, physical, realize
from editbounds.binary import Uncertified
from editbounds.joint_exact import prepare
from editbounds.model import QM, Q


def test_ellipse_tangencies():
    I = diagonal(1, 1)
    p = prepare(I, I, [0, 0], [0, 0], 0, [1, 0], [[0, 1], [1, 0]])
    r = p.signed(0)
    tiny = F(1, 1 << 180)
    assert r.reason(F(1, 10), F(-3, 10)) == "tangent"
    assert r.reason(F(1, 10), F(-3, 10) - tiny) == "joint"
    assert r.possible(F(1, 10), F(-3, 10) + tiny)
    assert not r.possible(1, F(-1, 2))
    assert r.possible(1, F(-1, 2) + tiny)
    assert not p.possible(0, limit=100)
    assert not p.possible(1, point=1, limit=0)
    assert p.possible(1, point=1, limit=0, sign=-1)


def test_parabola_and_ray():
    p = prepare(
        diagonal(1, 1),
        diagonal(0, 1),
        [0, 0],
        [0, 0],
        0,
        [1, 0],
        [[1, 1], [0, 1], [1, 0], [0, 0]],
    )
    assert p.signed().shape == "parabola"
    assert not p.signed().endpoint
    assert p.signed().reason(2, F(-1, 4)) == "tangent"
    assert p.signed().possible(2, F(-1, 5))
    assert not p.signed(1).possible(4, -2)
    assert p.signed(1).possible(5, -2)
    assert not p.signed(2, -1).possible(4, -4)
    assert p.signed(2, -1).possible(5, -4)
    assert p.signed(3).possible(1, 0)
    assert not p.signed(3).possible(1, -1)


def test_ker_and_endpoint():
    for a, b in product(range(2), repeat=2):
        P = diagonal(1, a, b)
        p = prepare(
            P,
            diagonal(1, 1, 0),
            [1, 0, 0],
            [1, 0, 0],
            1,
            [0, 1, 0],
            [[0, -1, 0], [0, 0, 1]],
        )
        r = p.signed()
        assert r.endpoint == bool(a or b)
        assert p.signed(1).endpoint == r.endpoint
        assert not r.possible(2, -1)
        assert r.possible(3, -1) == bool(a or b)
        assert p.signed(1).possible(F(11, 10), -(10**6))
    # Here u = (1,1) and B u is nonzero even when only V is supported.
    # Removing the V direction from B is essential.
    coupled = QM([[1, -1], [-1, 2]])
    for supported in (0, 1):
        m = prepare(
            diagonal(1, supported), coupled, [1, 0], [1, 0], 1, [0, 0], [[0, -1]]
        )
        assert m.signed().endpoint == bool(supported)
        assert m.signed().possible(3, -1) == bool(supported)


def test_outside_reduction():
    P, Qnew = diagonal(1, 0), diagonal(1, 1)
    gs = [[1, 3], [0, -2], [1, 0]]
    local = prepare(P, Qnew, [2, 1], [3, 1], 8, [2, -3], gs, outside=True)
    full = prepare(
        diagonal(1, 0, 0),
        diagonal(1, 1, 0),
        [2, 1, 1],
        [3, 1, 1],
        8,
        [2, -3, 0],
        [g + [0] for g in gs],
    )
    assert full == local


@pytest.mark.parametrize("scale", [False, True])
def test_independent_supported_witnesses(scale):
    # Exact piecewise optimization in (t,y) and an actual 2x2 completion for
    # each positive case. Rescaling and congruence give non-unit, coupled data.
    rho, sigma = (F(7, 3), F(5, 11)) if scale else (F(1), F(1))
    Ts = tuple(map(F, ("0", "1/10", "1/5", "1/2", "4/5", "1", "2")))
    Zs = tuple(
        map(
            F,
            (
                "-4",
                "-2",
                "-1",
                "-1/2",
                "-2/5",
                "-3/10",
                "-1/4",
                "-1/10",
                "0",
                "1/10",
                "1/2",
                "1",
                "2",
            ),
        )
    )
    checks = yes = 0
    for raw in fixtures():
        r, e, d, p, q, h, c = raw
        for mode in ("local", "outside", "zero"):
            outside = mode == "outside"
            if outside:
                P, H = diagonal(p, q), diagonal(e, d)
                v = f = [0, 0]
                delta = [rho * r, 0]
                g = [sigma * h, sigma * c]
                old, gamma, base = 1, 1, 0
            else:
                a = int(mode == "local")
                P, H = diagonal(1, p, q), diagonal(1, e, d)
                v = f = [a, 0, 0]
                delta = [a, rho * r, 0]
                g = [3 * a, sigma * h, sigma * c]
                old, gamma, base = a, 4 * a, 6 * a
            if scale:
                R = (
                    QM([[1, 2], [3, 5]])
                    if outside
                    else QM([[1, -1, 0], [2, 1, 1], [3, 0, 2]])
                )
                Rt = R.transpose()
                P, H = Rt * P * R, Rt * H * R

                def change(M, z):
                    return (
                        M * QM(len(z), 1, [Q(t.numerator, t.denominator) for t in z])
                    ).entries()

                v, f, delta, g = (
                    change(R.inv(), v),
                    change(Rt, f),
                    change(Rt, delta),
                    change(Rt, g),
                )
            # Match the audit's cancellation of the probe sign in the original
            # suite. In the rescaled suite reverse the actual correction too.
            rows = [g] if scale else [g, [*g[:-2], -g[-2], -g[-1]]]
            prepared = prepare(P, H, v, f, old, delta, rows, outside=outside)
            for sign in (-1, 1):
                orientation = sign if scale else 1
                item = tuple(map(F, (r, e, d, p, q, orientation * h, orientation * c)))
                rule = prepared.signed(int(not scale and sign < 0), sign)
                for T, Z in product(Ts, Zs):
                    x = physical(T, Z, *item)
                    answer = rule.possible(
                        gamma + rho * rho * T, sign * base + rho * sigma * Z
                    )
                    assert answer == (x is not None), (mode, sign, raw, T, Z, rule)
                    if answer:
                        realize(x, T, Z, *item)
                        yes += 1
                    checks += 1
    assert (checks, yes) == (12012, 6285 if scale else 6444)


def test_guarded_inputs_and_stationary():
    I = diagonal(1)
    r = prepare(I, I, [1], [1], 1, [-1], [[1]])
    assert r.possible(1, limit=0)
    assert r.signed().endpoint
    assert not r.possible(1, limit=F(-1, 1 << 120))
    assert not r.possible(0, limit=0)
    for no in (-1, 1):
        with pytest.raises(IndexError):
            r.signed(no)
    with pytest.raises(ValueError):
        r.signed(0, 0)
    with pytest.raises(ValueError):
        r.possible(float("inf"), limit=0)
    with pytest.raises(ValueError):
        prepare(I, I, [1], [1], 0)
    with pytest.raises(ValueError):
        prepare(I, I, [1], [1], 1, outside=True)
    with pytest.raises(ValueError):
        prepare(diagonal(-1), I, [1], [1], 1)
    with pytest.raises(Uncertified):
        prepare(I, diagonal(0), [1], [1], 1)
    empty = prepare(QM(0, 0), QM(0, 0), [], [], 0, probes=[[]])
    assert empty.possible(1, limit=0)


def test_radical_agrees_with_quadratic_cut():
    """Rational boundary points on the two conics and small perturbations."""
    from scripts.joint_exact_test import quadratic_cut

    tiny = F(1, 1 << 192)
    I = diagonal(1, 1)
    for rho in (F(1), F(3, 5), F(17, 2)):
        m = rho * rho
        c = 4 / rho
        H = QM([[Q(m.denominator, m.numerator), 0], [0, 1]])
        for h in map(F, (-3, 0, 3)):
            rule = prepare(I, H, [0, 0], [0, 0], 0, [1, 0], [[h / m, c]]).signed()
            test = quadratic_cut(rule)
            assert rule.shape == "ellipse" and rule.a == Q(m.numerator, m.denominator)
            s0 = m * (1 - h / 5) / 2
            for slope in map(F, ("1/8", "1/3", "1/2", "1", "2", "3", "8")):
                # Parametrize the lower boundary by t/(m-t)=slope^2.
                t = m * slope**2 / (1 + slope**2)
                z = (h * slope**2 - 4 * slope) / (1 + slope**2)
                for T, Z in product(
                    (t - tiny, t, t + tiny, m, m + tiny), (z - tiny, z, z + tiny)
                ):
                    assert rule.possible(T, Z) == test(
                        Q(T.numerator, T.denominator), Q(Z.numerator, Z.denominator)
                    )
            if h:
                # Pythagorean case with sqrt(a*b) exactly 5.
                z0 = (h - 5) / 2
                for T in (s0, m, m + 1):
                    assert not rule.possible(T, z0)
                    assert rule.possible(T, z0 + tiny)
            rule = prepare(
                I, diagonal(0, 1), [0, 0], [0, 0], 0, [1, 0], [[h, c]]
            ).signed()
            test = quadratic_cut(rule)
            assert rule.shape == "parabola"
            for s in map(F, ("1/7", "1/2", "1", "2", "7")):
                t = s * s
                z = h * t - c * s
                for T, Z in product((t - tiny, t, t + tiny), (z - tiny, z, z + tiny)):
                    assert rule.possible(T, Z) == test(
                        Q(T.numerator, T.denominator), Q(Z.numerator, Z.denominator)
                    )
            if h > 0:
                t0, z0 = c * c / (4 * h * h), -c * c / (4 * h)
                for T in (t0, t0 + 1):
                    assert not rule.possible(T, z0)
                    assert rule.possible(T, z0 + tiny)


def test_bounded_rank_drop_with_multiple_rhs():
    # The same joint reduction must handle multiple independent null actions.
    old = diagonal(1, 1, 0, 1)
    new = diagonal(1, 1, 0, 0)
    gs = [[0, 1, 0, 0], [0, 1, 1, 0], [0, 1, 0, 1], [1, 0, 0, 0]]
    finite = prepare(old, new, [1, 0, 0, 0], [1, 0, 0, 0], 1, [0, 2, 0, 0], gs)
    assert [g.shape for g in finite.points] == ["line", "free", "free", "constant"]
    sides = prepare(old, new, [1, 0, 0, 0], [1, 0, 0, 0], 1, [0, 2, 1, 0], gs)
    assert [g.shape for g in sides.points] == [
        "parabola",
        "parabola",
        "free",
        "constant",
    ]
    assert sides.signed(0).h == 0 and sides.signed(1).h == 1
    assert sides.signed(2).possible(F(1001, 1000), -(10**16))


def test_manual_coefficients_and_signed_byte():
    import numpy as np

    from editbounds.joint_exact import SignedRule

    r = SignedRule(
        "line", np.uint8(250), np.uint8(20), np.uint8(15), np.int8(-15), np.uint8(15)
    )
    assert not r.possible(266, 5)
    assert r.possible(266, 6)
    with pytest.raises(ValueError):
        SignedRule("ellipse", 0, 0, 1, 1, 0, 1)
    with pytest.raises(ValueError):
        SignedRule("line", 0, 0, 1, 0, 0)
    with pytest.raises(ValueError):
        SignedRule("constant", 0, float("nan"), None)


def test_random_supported_full_vs_restricted_models():
    """Dense PSD exteriors with known actual solutions and omitted coordinates."""
    from random import Random

    rng = Random(2026130105)
    tiny = Q(1, 1 << 193)
    shapes = set()
    flags = set()
    for case in range(192):
        n = 2 + case % 4
        size = n + 2

        def gram(rows, n=n):
            entries = [rng.randrange(-3, 4) for _ in range(n * rows)]
            M = QM(rows, n, entries)
            return M.transpose() * M

        def pad(M, n=n, size=size):
            out = QM(size, size)
            for i, j in product(range(n), repeat=2):
                out[i, j] = M[i, j]
            return out

        P, Qnew = gram((case // 4) % (n + 1)), gram((case // 7) % (n + 1))
        G = QM(size, size, [rng.randrange(-2, 3) for _ in range(size * size)])
        E = G.transpose() * G + diagonal(*([1] * size))
        f0 = [
            0 if case % 13 == 0 or (case % 2 == 0 and j >= n) else rng.randrange(-2, 3)
            for j in range(size)
        ]
        delta = [rng.randrange(-3, 4) for _ in range(n)] + [0, 0]
        gs = [[rng.randrange(-2, 3) for _ in range(n)] + [0, 0] for _ in range(3)]
        f = QM(size, 1, f0)
        Fnew = f + QM(size, 1, delta)
        V = (pad(P) + E).solve(f)
        Z = (pad(Qnew) + E).solve(Fnew)
        work = (f.transpose() * V)[0, 0]
        target = (Fnew.transpose() * Z)[0, 0]
        outside = any(f0[n:])
        flags.add(outside)
        reduced = prepare(
            P,
            Qnew,
            V.entries()[:n],
            f0[:n],
            work,
            delta[:n],
            [g[:n] for g in gs],
            outside=outside,
        )
        full = prepare(pad(P), pad(Qnew), V.entries(), f0, work, delta, gs)
        assert full == reduced
        for j, g in enumerate(gs):
            exact = (QM(1, size, g) * Z)[0, 0]
            shapes.add(reduced.points[j].shape)
            for sign in (-1, 1):
                rule = reduced.signed(j, sign)
                assert rule.possible(target + tiny, sign * exact)
                assert not rule.possible(rule.gamma, sign * exact)
    assert flags == {True, False}
    assert {"ellipse", "line", "parabola", "free"} <= shapes
