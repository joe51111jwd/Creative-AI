"""Checks separate from the 1,024-step continuum validation archive."""

from fractions import Fraction
from itertools import product

import pytest
from flint import fmpq as Q
from flint import fmpq_mat as Mat

from scripts import layers


def test_trilinear_bricks_by_tensor_simpson():
    """Directly sample six symmetric gradient components at 27 points.

    Each component is at most linear in each coordinate. Their products
    are at most quadratic there, so tensor Simpson gives exact stiffness.
    """
    for b in range(9, 28):
        h = Q(b, 256)
        stiffness = Mat(24, 24)
        for point in product(range(3), repeat=3):
            weight = h
            for i in point:
                weight *= Q(4 if i == 1 else 1, 6)
            sides = (h, Q(1), Q(1))
            strain = Mat(9, 24)
            for node, corner in enumerate(product(range(2), repeat=3)):
                for axis in range(3):
                    g = Q(2 * corner[axis] - 1) / sides[axis]
                    for j in range(3):
                        if j != axis:
                            s = Q(point[j], 2)
                            g *= s if corner[j] else 1 - s
                    for d in range(3):
                        strain[axis * 3 + d, node * 3 + d] += g / 2
                        strain[d * 3 + axis, node * 3 + d] += g / 2
            stiffness += weight * (strain.transpose() * strain)
        assert stiffness.rank() == 18
        for k in range(1, 9):
            assembled = Mat(24, 24)
            for row, col, value in layers.template((b, k)):
                assembled[row, col] += value
            assert assembled == Q(k, 2) * stiffness


@pytest.mark.parametrize("order", [2, 4])
def test_dyadic_rounding(order):
    for y in [Q(0), Q(1, 16), Q(3, 19), Q(1, 2**725), Q(51) ** 4]:
        lo, hi = layers.roots(y, order)
        assert 0 <= lo <= hi <= lo + Q(1, 2**160)
        assert lo**order <= y <= hi**order
        if y in (0, Q(1, 16)):
            assert lo == hi
        for sign, bound in ((-1, lo), (1, hi)):
            display = layers.outward(bound, sign)
            binary = Fraction(float(display))
            assert Q(binary.numerator, binary.denominator) == display
            assert (display - bound) * sign >= 0
    with pytest.raises(ArithmeticError):
        layers.roots(Q(-1), order)


def test_same_solid_split_into_more_observation_regions():
    # L=1, E=1 gives p=3/2, average displacement=5/6, W=7/3.
    seen = []
    for n in (1, 2, 4, 8):
        cells = ((256 // n, 2),) * n
        truth = layers.exact_continuum(cells)
        assert truth[:3] == (Q(7, 3), Q(3, 2), Q(5, 6))
        prefix = layers.LayerStack(cells).prefix[-1]
        assert prefix.gap == Q(1, 12 * n**2)
        assert layers.global_q1(cells) == prefix.discrete()
        for j, (box, y) in enumerate(zip(prefix.bounds(), truth, strict=True)):
            assert layers.contains(box, y, j)
        seen.append(truth[3])
    assert len(set(seen)) == len(seen)


def test_increment_and_undo_across_a_jump():
    cells = [(12, 1), (19, 8)]
    body = layers.LayerStack(cells)
    initial = body.prefix[-1].bounds()
    for kind, layer in [("add", (15, 6)), ("move", (17, 6)), ("remove", None)]:
        box = body.apply(kind, layer)
        assert box == layers.LayerStack(body.cells).prefix[-1].bounds()
        assert layers.global_q1(body.cells) == body.prefix[-1].discrete()
        for j, y in enumerate(layers.exact_continuum(body.cells)):
            assert layers.contains(box[j], y, j)
    assert body.cells == cells
    assert box == initial


def test_bad_layer_edit_does_not_change_state():
    with pytest.raises(ValueError):
        layers.LayerStack([])
    body = layers.LayerStack([(16, 3)])
    state = (body.cells.copy(), body.prefix.copy())
    for kind, payload in [
        ("remove", None),
        ("add", (True, 2)),
        ("move", (0, 3)),
        ("move", (16, 2)),
        ("add", (8, 0)),
        ("add", (1.5, 2)),
        ("other", (1, 2)),
    ]:
        with pytest.raises(ValueError):
            body.apply(kind, payload)
        assert state == (body.cells, body.prefix)
