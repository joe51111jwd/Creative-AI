"""Finite-element checks and end-to-end benchmark integrity tests."""

from tempfile import TemporaryDirectory

import numpy as np
import pytest
from threadpoolctl import threadpool_limits

from .audit import audit, freeze
from .build import SEED, _design_seed, build
from .fem import KE, KE_INT, OFFSETS, SCALE, assemble, assemble_integer, rigid_modes
from .geometry import connected
from .io import DATA, iter_cases, truth, verify
from .reference import _direct, solve_reference


@pytest.fixture(autouse=True, scope="module")
def one_thread():
    with threadpool_limits(limits=1):
        yield


def test_element_quadrature_and_affine_tension():
    np.testing.assert_allclose(KE, KE_INT / SCALE, rtol=0, atol=2e-16)
    modes = rigid_modes(np.arange(8), (2, 2, 2))
    assert np.linalg.matrix_rank(modes) == 6
    assert not (KE_INT @ modes).any()
    ev = np.linalg.eigvalsh(KE)
    assert np.max(np.abs(ev[:6])) < 5e-16 and ev[6] > 0.06
    # Exact uniaxial stress with unrestricted lateral contraction.
    u = OFFSETS * (1.0, -0.3, -0.3)
    f = np.zeros_like(u)
    f[:, 0] = (2 * OFFSETS[:, 0] - 1) / 4
    np.testing.assert_allclose(KE @ u.ravel(), f.ravel(), rtol=0, atol=2e-16)


def _beam(h, axis):
    length = 12 * h
    cells = np.ones((length, h, h), dtype=bool)
    held = np.zeros((length + 1, h + 1, h + 1), dtype=bool)
    held[0] = True
    f = np.zeros(held.shape + (3,))
    w = np.ones(h + 1) / h
    w[[0, -1]] /= 2
    f[-1, :, :, axis] = np.outer(w, w)
    A, b, _ = assemble_integer(cells, held, f)
    C, r = _direct(A, b)
    assert r <= 1e-10
    return C


def test_clamped_tension_and_bending():
    # F=E=1. Both models neglect the elastic end correction. A 3D Q1
    # cantilever with very few cells through the section is overly stiff.
    h = 4
    assert abs(_beam(h, 0) / (12 * h / h**2) - 1) < 0.005
    errors = []
    for h in (1, 2, 4):
        L, I = 12 * h, h**4 / 12
        errors.append(abs(_beam(h, 1) / (L**3 / (3 * I)) - 1))
    assert errors[0] > errors[1] > errors[2] and errors[2] < 0.04


def test_random_tiny_against_dense():
    rng = np.random.default_rng(171)
    c = rng.random((4, 3, 2)) > 0.4
    c[:, :, 0] = True
    held = np.zeros((5, 4, 3), dtype=bool)
    held[0, :, :2] = True
    force = np.zeros((*held.shape, 3))
    force[-1, :, :2] = rng.standard_normal((4, 2, 3))
    K, f, free = assemble(c, held, force)
    A, b, ordered = assemble_integer(c, held, force)
    np.testing.assert_array_equal(free, ordered)
    np.testing.assert_array_equal(b, f)
    np.testing.assert_allclose(K.toarray(), A.toarray() / SCALE, rtol=0, atol=5e-16)
    exact = f @ np.linalg.solve(K.toarray(), f)
    ref = solve_reference(c, held, force)
    for key in ("C", "C_pcg"):
        assert abs(ref[key] / exact - 1) < 1e-11


def test_geometry():
    for group, serial, h in (
        ("small", 0, 24),
        ("large", 0, 48),
        ("nasty", 0, 12),
        ("nasty", 1, 18),
        ("nasty", 2, 12),
    ):
        rng, w, state, draw, change = _design_seed(SEED, group, serial)
        c = draw(w, state)
        assert c.shape == (2 * h, h, h) and connected(c)
        assert c[w.fixed_cubes].all()
        assert abs(np.linalg.norm(w.force.sum(axis=(0, 1, 2))) - 1) < 1e-14
        assert np.count_nonzero(w.held) == 2 * (1 + h // 6) ** 2
        if group == "nasty":
            for _ in range(20):
                _, state = change(rng, w, state)
                c = draw(w, state)
                assert connected(c) and np.min(c.sum(axis=(1, 2))) == 1
    assert not connected(np.eye(3, dtype=bool)[None, :, :])


@pytest.mark.parametrize("assembly", [assemble, assemble_integer])
def test_reject_malformed_inputs(assembly):
    c = np.zeros((2, 2, 2), dtype=bool)
    c[0] = True
    held = np.zeros((3, 3, 3), dtype=bool)
    held[0] = True
    force = np.zeros((3, 3, 3, 3))
    for i in (0, 2):
        force.fill(0)
        force[i, 0, 0, 0] = 1.0
        with pytest.raises(ValueError):
            assembly(c, held, force)
    force.fill(np.nan)
    with pytest.raises(ValueError):
        assembly(c, held, force)
    with pytest.raises(ValueError):
        assembly(c, held[:-1], np.ones_like(force))


def test_replay_truth_separation_and_freeze():
    DATA.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=DATA) as a, TemporaryDirectory(dir=DATA) as b:
        for root in (a, b):
            build(root, counts={"nasty": (1, 1)})
            assert audit(root) == 2
        assert truth(a) == truth(b)
        assert freeze(a) == 2
        assert verify(a)
        with pytest.raises(FileExistsError):
            build(a)
        from pathlib import Path

        ref = Path(a) / "truth/nasty-00.csv"
        ref.write_text("intentionally corrupted\n")
        children = list(iter_cases(root=a, include_parent=False))
        assert len(children) == 1 and np.isfinite(children[0].limit)
        assert children[0].cubes.base is None
        with pytest.raises(ValueError):
            verify(a)


def test_h12_pairs_are_independent_and_repeatable():
    from .io import file_name, series_name

    assert file_name(series_name("h12", 9999)) == "h12-99"
    DATA.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=DATA) as root:
        build(root, seed=12345, counts={"h12": (2, 1)})
        build(root, seed=12345, counts={"h12": (2, 1)}, resume=True)
        assert audit(root) == 4
        refs = truth(root)
        for (name, _), row in refs.items():
            assert (row["seed"], row["height"], row["serial"]) == (
                12345,
                12,
                int(name.split("-")[1]),
            )
        cases = list(iter_cases("h12", root))
        assert [c.series for c in cases] == ["h12-00000"] * 2 + ["h12-00001"] * 2
        assert [c.index for c in cases] == [0, 1, 0, 1]
        assert all(c.cubes.shape == (24, 12, 12) for c in cases)
        assert np.array_equal(cases[0].force, cases[1].force)
        assert not np.array_equal(cases[0].force, cases[2].force)


def test_extension_uses_added_elements_only():
    from .io import Case
    from .screen import extend, screen, solve_parent

    # A narrow parent with a new transverse wing on the child.
    c = np.zeros((4, 3, 2), dtype=bool)
    c[:, 0, :] = True
    held = np.zeros((5, 4, 3), dtype=bool)
    held[0, :2, :] = True
    force = np.zeros((*held.shape, 3))
    force[-1, 0, 0, 1] = 1
    original = Case("tiny", 0, c, held, force, np.inf)
    added = c.copy()
    added[2:, :, :] = True
    child = Case("tiny", 1, added, held, force, 1.0)
    parent, _, _ = solve_parent(original)
    K, b, nodes = assemble(added, held, force)
    trial = parent.field[nodes]
    new = ~parent.active[nodes]
    assert new.sum() == extend(parent, child, nodes, trial)
    residual = (b - K @ trial.ravel()).reshape(-1, 3)
    assert np.max(np.abs(residual[new])) < 1e-11
    trial = screen(parent, child)
    assert 0 < trial["zero"] < trial["optimal"]
    assert trial["optimal"] <= b @ np.linalg.solve(K.toarray(), b) * (1 + 1e-10)
