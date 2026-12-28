"""Tree minimization of balanced transfers by constant-size exact Schur solves."""

from __future__ import annotations

from editbounds.binary import Uncertified
from editbounds.model import QM, select

from .core import PACK, ZERO, _add, _sub

EDGES = ((0, 1), (1, 2), (2, 0))


def _metric(cell):
    """Bilinear energy in packed coordinates for the integrated stress B."""
    H = QM(6, 6)
    for i in range(6):
        H[i, i] = 1 if i < 3 else 2
    for i in range(3):
        for j in range(3):
            H[i, j] -= cell.alpha
    return H / (2 * cell.tet.mu * cell.volume)


def _columns(face):
    z = face.triangle.offsets
    cols = []
    for i, j in EDGES:
        v = _sub(z[i], z[j])
        cols.append(tuple(v[a] * v[b] for a, b in PACK))
    return cols


def _pulls(face, coefficients):
    z = face.triangle.offsets
    t = [ZERO] * 3
    for (i, j), weight in zip(EDGES, coefficients, strict=True):
        v = tuple(weight * x for x in _sub(z[i], z[j]))
        t[i] = _add(t[i], v)
        t[j] = _sub(t[j], v)
    return t


def _condense(H, left):
    """Minimize over trailing variables. Return cost and back-substitution map."""
    p, k = range(left), range(left, H.nrows())
    if not k:
        return H, None
    D = select(H, k, k)
    E = select(H, k, p)
    W = D.solve(-E)
    if D * W != -E:
        raise Uncertified("invalid transfer solve")
    return select(H, p, p) + E.transpose() * W, W


def minimize_tree(tree, parts, forces):
    """Modify the supplied forces in place and return the predicted cost.

    One edge-pull triple per tree face, plus one for a supporting face.
    The constant homogeneous coordinate is always first.
    """
    modes = [None if face is None else _columns(face) for face in tree.faces]
    messages, back = {}, {}
    for e in reversed(tree.order):
        cell = tree.cells[e]
        cols = [tuple(s * cell.volume for s in parts[e].stress)]
        if modes[e] is not None:
            cols.extend(tuple(-x for x in col) for col in modes[e])
        left = len(cols)
        for c in tree.children[e]:
            cols.extend(modes[c])
        R = QM(cols)
        H = R * _metric(cell) * R.transpose()
        for k, c in enumerate(tree.children[e]):
            start = left + 3 * k
            ix = [0, start, start + 1, start + 2]
            M = messages.pop(c)
            for i, a in enumerate(ix):
                for j, b in enumerate(ix):
                    H[a, b] += M[i, j]
        messages[e], back[e] = _condense(H, left)
    cost, solution = _condense(messages[tree.root], 1)
    scale = {tree.root: [] if solution is None else solution.entries()}
    for e in tree.order:
        x = scale.pop(e)
        if x:
            tree._move(forces, e, _pulls(tree.faces[e], x))
        if back[e] is not None:
            y = (back[e] * QM(len(x) + 1, 1, [1, *x])).entries()
            for k, c in enumerate(tree.children[e]):
                scale[c] = y[3 * k : 3 * k + 3]
    return cost[0, 0]
