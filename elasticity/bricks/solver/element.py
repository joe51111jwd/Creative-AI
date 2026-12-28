"""Exact local Q1 stiffness for the unit cube, with E = 1 and nu = 3 / 10."""

from itertools import product
from math import prod

import numpy as np

CORNERS = tuple(product((0, 1), repeat=3))
DOFS = tuple(product(CORNERS, range(3)))


def _gradient(i, j, a, b):
    """72 times the integral of d_a N_i * d_b N_j."""
    scale = 2 if a == b else 3
    other = prod(2 if i[k] == j[k] else 1 for k in range(3) if k not in (a, b))
    return scale * other * (2 * i[a] - 1) * (2 * j[b] - 1)


def _entry(i, a, j, b):
    trace = sum(_gradient(i, j, k, k) for k in range(3))
    return 2 * (a == b) * trace + 3 * _gradient(i, j, a, b) + 2 * _gradient(i, j, b, a)


A = np.array([[_entry(i, a, j, b) for j, b in DOFS] for i, a in DOFS], dtype=np.int64)
KE = (5 * A) / 1872
