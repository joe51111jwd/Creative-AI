"""Regression tests for the signed-row rule and local correction lemma."""

from dataclasses import replace
from itertools import product

import pytest

from editbounds import Region, Tet, Uncertified
from editbounds.correction import correct
from editbounds.model import COORDS, QM, TETS, Q
from editbounds.port import Edit, Port, Trial
from editbounds.singular import RationalExterior


def test_affine_cancellation_and_zero_error_after_one_correction():
    fixed = set(product(range(4), range(3)))
    region = Region(dict(enumerate(COORDS)), [Tet(t) for t in TETS], fixed)
    obs = [{(7, 1): Q(1, 3)}]
    port = Port(RationalExterior.prepare(region, [7], obs))
    r = QM([[1], [Q(-3, 2)], [0]])
    e = Edit(r, QM([[1]]), QM([[2]]), QM([[Q(1, 2)]]))
    A, f = port.system(e)
    x = A.inv() * f
    t = Trial(A.inv(), [[0]], x)
    original = port.check(e, t)
    assert original.lo[1] < 0 < original.hi[1]
    merged = correct(port, e, t, steps=0)
    assert merged.lo[1] == merged.hi[1] == 0
    assert merged.lo[0] == original.lo[0]
    sharp = correct(port, e, t)
    assert sharp.lo[0] == sharp.hi[0] == 2*x[0, 0]
    assert sharp.lo[1] == sharp.hi[1] == 0
    assert sharp.trial.rho[0, 0] == 0
    assert sharp.moment_radius == 0


def test_geometric_contraction_stays_in_original_box():
    port = Port(RationalExterior.prepare(Region({}, []), [], [{}]))
    e = Edit(QM(0, 1), QM([[2]]), QM([[-3]]), QM([[-1]]))
    t = Trial([[Q(1, 4)]], [[0]], [[Q(3, 2)]])
    for k in range(12):
        c = correct(port, e, t, steps=k)
        assert c.lo[1] == Q(3, 2) - Q(3, 1 << k)
        assert c.hi[1] == Q(3, 2)
        assert c.trial.rho[0, 0] == Q(3, 2 << k)
        assert c.lo[0] <= Q(9, 2) == c.hi[0]
    with pytest.raises(Uncertified):
        correct(port, e, replace(t, rho=[[1]]))
    with pytest.raises(Uncertified):
        correct(port, e, replace(t, P=[[0]]))
    with pytest.raises(ValueError):
        correct(port, e, t, steps=-1)


def test_vacuous_port():
    port = Port(RationalExterior.prepare(Region({}, []), [], []))
    e = Edit(QM(0, 0), QM(0, 0), QM(0, 1), QM(0, 0))
    r = correct(port, e, port.propose(e))
    assert r.lo[0] == r.hi[0] == 0
    assert r.lo[-1] <= Q(1, 1000) <= r.hi[-1]

