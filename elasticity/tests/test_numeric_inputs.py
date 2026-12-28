"""External scalars must never narrow model coefficients or screening values."""

import numpy as np
import pytest
from flint import fmpq as Q

from editbounds.binary import rational
from editbounds.decision import Policy
from editbounds.model import COORDS, TETS, p1
from editbounds.verified import Bounds
from scripts.numeric_inputs import measurements


def test_original_regressions():
    data = measurements()
    assert not data["warnings"]
    assert not any(t["mismatch"] for t in data["moduli"])
    assert data["width_200_policy"] == data["expected_policy"]
    assert not data["false_prune_of_2to53_vs_next_integer"]


@pytest.mark.parametrize(
    "dtype",
    [np.int8, np.int16, np.int32, np.int64, np.uint8, np.uint16, np.uint32, np.uint64],
)
def test_normalize_before_comparing_and_assembling(dtype):
    x = np.iinfo(dtype).max
    assert rational(dtype(x)) == Q(int(x))
    cell = [COORDS[i] for i in TETS[1]]
    assert p1(np.array(cell, dtype=dtype), dtype(x), dtype(0)) == p1(cell, int(x), 0)
    with pytest.raises(ValueError):
        p1(cell, 0, dtype(x))
    ends = np.array([1, 4], dtype=dtype)
    b = Bounds(ends, ends)
    ends[0] = 2
    assert b.lo == (Q(1), Q(4)) == b.hi
    assert Policy((0, 0)).action(b, Bounds(ends, ends)) == "update"


def test_read_only_bounds_and_large_exact_boundary():
    a, b = np.float64(2**53), np.uint64(2**53 + 1)
    incumbent = Bounds((b, 1), (b, 1))
    candidate = Bounds((a, 1), (a, 1))
    assert not candidate.discard(incumbent)
    assert incumbent.discard(candidate)
    assert Policy((0, 0)).action(candidate, incumbent) == "update"
    assert Policy((0, 0)).action(incumbent, candidate) == "discard"
    with pytest.raises(ValueError):
        Bounds([0, 0], [float("nan"), 1])
    with pytest.raises(ValueError):
        p1([[0, 1, 2]] * 3)


def test_stress_and_geometry_inputs():
    from types import SimpleNamespace

    from editbounds.model import Design, Mesh, vm2

    assert vm2(np.array([20, 0, 0, 0, 0, 0], dtype=np.int8)) == Q(400)
    assert vm2([2**53 + 1, 0, 0, 0, 0, 0]) == Q((2**53 + 1) ** 2)
    with pytest.raises(IndexError):
        Mesh(2, 2, 2).node(0, 3, 0)
    with pytest.raises(TypeError):
        Design(192, (SimpleNamespace(depth=0, offset=0, shear=0), None, None, None))


def test_fast_kernel_requires_a_design():
    from types import SimpleNamespace

    from editbounds.fast import parameters

    bad = SimpleNamespace(depth=0, offset=0, shear=0)
    with pytest.raises(TypeError):
        parameters(SimpleNamespace(height=192, fins=(bad, None, None, None)))


def test_reject_ambiguous_load_rows_and_nonfinite_constrained_entries():
    from editbounds import Region, Tet

    points = {0: (0, 0, 0), 1: (1, 0, 0), 2: (0, 1, 0), 3: (0, 0, 1)}
    cells = [Tet((0, 1, 2, 3))]
    fixed = {(v, k) for v in (0, 1, 2) for k in range(3)}
    with pytest.raises(TypeError, match="loads must be a mapping"):
        Region(points, cells, fixed, [((3, 2), 1), ((3, 2), -1)])
    with pytest.raises(ValueError, match="finite"):
        Region(points, cells, fixed, {(0, 1): float("nan")})
