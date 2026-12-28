"""Exact complementary lifts on connected, conforming P1 tetrahedral patches."""

from __future__ import annotations

from collections import deque
from collections.abc import Mapping
from dataclasses import dataclass
from types import MappingProxyType

from editbounds.binary import Uncertified, rational
from editbounds.general import Dof, Region, Row, Tet
from editbounds.model import QM, Q

from .support import fit, reactions, stable

Vec = tuple[Q, Q, Q]
ZERO = (Q(0),) * 3
PACK = ((0, 0), (1, 1), (2, 2), (0, 1), (1, 2), (2, 0))


def _vec(values):
    out = tuple(map(rational, values))
    if len(out) != 3:
        raise ValueError("expected a 3-vector")
    return out


def _add(u, v):
    return (u[0] + v[0], u[1] + v[1], u[2] + v[2])


def _sub(u, v):
    return (u[0] - v[0], u[1] - v[1], u[2] - v[2])


def _dot(u, v):
    return u[0] * v[0] + u[1] * v[1] + u[2] * v[2]


def _cross(u, v):
    return (
        u[1] * v[2] - u[2] * v[1],
        u[2] * v[0] - u[0] * v[2],
        u[0] * v[1] - u[1] * v[0],
    )


def _sum(vectors):
    result = ZERO
    for v in vectors:
        result = _add(result, v)
    return result


def _third(v):
    return tuple(x / 3 for x in v)


def _check_dof(dof, nodes):
    node, axis = dof
    if node not in nodes or axis not in (0, 1, 2):
        raise ValueError(f"absent degree of freedom {dof!r}")


def _signed_six_volume(points):
    p, *tail = points
    a, b, c = (_sub(x, p) for x in tail)
    return _dot(_cross(a, b), c)


@dataclass(frozen=True, slots=True)
class _Triangle:
    center: Vec
    offsets: tuple[Vec, ...]
    inverse: QM

    @classmethod
    def make(cls, points):
        points = tuple(points)
        if len(points) != 3:
            raise ValueError("a triangular face needs three points")
        center = _third(_sum(points))
        z = tuple(_sub(x, center) for x in points)
        D = QM(list(z))
        J = -(D.transpose() * D)
        s = sum(_dot(v, v) for v in z)
        for j in range(3):
            J[j, j] += s
        if J.det() <= 0:
            raise ValueError("degenerate triangle")
        return cls(center, z, J.inv())

    def spin(self, torque):
        return tuple((self.inverse * QM(3, 1, list(torque))).entries())

    def transfer(self, force, torque):
        """Torque is about the centroid."""
        mean = _third(force)
        omega = self.spin(torque)
        return tuple(_add(mean, _cross(omega, z)) for z in self.offsets)


def triangle_transfer(points, force, torque):
    """Minimum squared nodal norm on a triangle for force and centroid torque."""
    face = _Triangle.make(_vec(x) for x in points)
    return face.transfer(_vec(force), _vec(torque))


@dataclass(frozen=True, slots=True)
class Cell:
    tet: Tet
    points: tuple[Vec, ...]
    volume: Q

    @classmethod
    def make(cls, tet, coordinates):
        tet = Tet(tet.nodes, rational(tet.mu), rational(tet.lam))
        if tet.mu <= 0 or 3 * tet.lam + 2 * tet.mu <= 0:
            raise ValueError("positive shear and bulk moduli required")
        points = tuple(coordinates[n] for n in tet.nodes)
        volume = abs(_signed_six_volume(points)) / 6
        if not volume:
            raise ValueError("degenerate tetrahedron")
        return cls(tet, points, volume)

    @property
    def alpha(self):
        return self.tet.lam / (3 * self.tet.lam + 2 * self.tet.mu)

    def part(self, forces):
        """Exact local Neumann solution for balanced nodal forces."""
        if _sum(forces) != ZERO:
            raise Uncertified("unbalanced resultant")
        X = QM([_sub(x, self.points[0]) for x in self.points])
        B = QM(list(forces)).transpose() * X
        if B != B.transpose():
            raise Uncertified("unbalanced moment")
        stress = tuple(B[i, j] / self.volume for i, j in PACK)
        trace = sum(B[i, i] for i in range(3))
        scale = 2 * self.tet.mu * self.volume
        cost = (sum(x * x for x in B.entries()) - self.alpha * trace**2) / scale
        if cost < 0:
            raise Uncertified("negative energy")
        for i in range(3):
            B[i, i] -= self.alpha * trace
        strain = B / scale
        u = tuple(map(tuple, (X * strain).tolist()))
        return Part(tuple(forces), stress, u, cost)


@dataclass(frozen=True, slots=True)
class Part:
    """Cell-local load, stress (xx yy zz xy yz zx), displacement and energy."""

    forces: tuple[Vec, ...]
    stress: tuple[Q, ...]
    displacement: tuple[Vec, ...]
    energy: Q


@dataclass(frozen=True, slots=True)
class Lift:
    """Assembly equals the input row plus reactions on fixed DOFs only."""

    tree: Tree
    parts: tuple[Part, ...]
    reaction: Mapping[Dof, Q]
    energy: Q

    def pair(self, other: Lift):
        """Bilinear complementary energy for two loads on the same patch."""
        if self.tree is not other.tree:
            raise ValueError("need lifts on the same tree")
        return sum(
            _dot(q, u)
            for a, b in zip(self.parts, other.parts, strict=True)
            for q, u in zip(a.forces, b.displacement, strict=True)
        )

    def verify(self, row: Row | None = None, *, field: Row | None = None):
        """Check the witness, optionally with a conforming displacement field."""
        from editbounds.model import p1

        t = self.tree
        target = t.loads if row is None else row
        residual = {d: -rational(v) for d, v in target.items()}
        for d in residual:
            _check_dof(d, t.coordinates)
        if field is not None:
            field = {d: rational(v) for d, v in field.items()}
            for d in field:
                _check_dof(d, t.coordinates)
            if any(field.get(d, 0) for d in t.fixed):
                raise Uncertified("nonzero supported displacement")
        cost = Q(0)
        for cell, part in zip(t.cells, self.parts, strict=True):
            elem = p1(cell.points, cell.tet.mu, cell.tet.lam)
            u = QM(12, 1, [x for v in part.displacement for x in v])
            q = elem.K * u
            if field is not None:
                v = QM(
                    12,
                    1,
                    [field.get((n, j), 0) for n in cell.tet.nodes for j in range(3)],
                )
                if elem.K * v != q:
                    raise Uncertified("incompatible patch field")
            energy = (q.transpose() * u)[0, 0]
            if (
                q.entries() != [x for v in part.forces for x in v]
                or tuple((elem.stress * u).entries()) != part.stress
                or energy != part.energy
            ):
                raise Uncertified("invalid cell certificate")
            cost += energy
            for i, n in enumerate(cell.tet.nodes):
                for j in range(3):
                    residual[n, j] = residual.get((n, j), 0) + q[3 * i + j, 0]
        diff = {d: v for d, v in residual.items() if v}
        if cost != self.energy or diff != self.reaction or not diff.keys() <= t.fixed:
            raise Uncertified("invalid patch certificate")
        return True

    def conforming_field(self):
        """Recover a compatible patch solution if the local fields fit exactly.

        Returns None when this alignment fails. Failure does not affect the lift.
        """
        t = self.tree
        values = {}
        for e in t.order:
            u = self.parts[e].displacement
            cell, face = t.cells[e], t.faces[e]
            if face is not None:
                target = [ZERO if e == t.root else values[n] for n in face.nodes]
                d = [
                    _sub(v, u[j]) for v, j in zip(target, face.child_slots, strict=True)
                ]
                tri = face.triangle
                translation = _third(_sum(d))
                omega = tri.spin(
                    _sum(_cross(z, v) for z, v in zip(tri.offsets, d, strict=True))
                )
                u = tuple(
                    _add(_add(v, translation), _cross(omega, _sub(x, tri.center)))
                    for v, x in zip(u, cell.points, strict=True)
                )
            for n, v in zip(cell.tet.nodes, u, strict=True):
                if values.setdefault(n, v) != v:
                    return None
        field = {(n, j): v[j] for n, v in values.items() for j in range(3)}
        return fit(t.coordinates, t.fixed, field)


@dataclass(frozen=True, slots=True)
class _Channel:
    nodes: tuple
    triangle: _Triangle
    child_slots: tuple[int, ...]
    parent_slots: tuple[int, ...]


class Tree:
    """One load-independent plan. Fixed DOFs are homogeneous scalar supports.

    When clamp=True, balance a resultant and moment on a fully fixed triangle
    if one is available at the root, else by minimum-norm scalar reactions.
    With clamp=False, the supplied row including fixed DOFs must be balanced.
    """

    def __init__(self, region: Region, *, root=None, clamp=True):
        if not region.cells:
            raise ValueError("empty patch")
        nodes = dict.fromkeys(v for c in region.cells for v in c.nodes)
        xyz = {v: _vec(region.coordinates[v]) for v in nodes}
        self.coordinates = MappingProxyType(xyz)
        self.fixed = frozenset(region.fixed)
        self.loads = MappingProxyType({k: rational(x) for k, x in region.loads.items()})
        for key in (*self.fixed, *self.loads):
            _check_dof(key, xyz)
        self.cells = tuple(Cell.make(c, xyz) for c in region.cells)
        owners, incidence = {}, {}
        seen = set()
        for e, cell in enumerate(self.cells):
            tet = cell.tet
            key = frozenset(tet.nodes)
            if key in seen:
                raise ValueError("duplicate tetrahedron")
            seen.add(key)
            for j, n in enumerate(tet.nodes):
                owners.setdefault(n, (e, j))
                face = tuple(v for v in tet.nodes if v != n)
                ids = frozenset(face)
                incidence.setdefault(ids, []).append((e, face, n))
        self._owners = MappingProxyType(owners)
        adjacency = [[] for _ in self.cells]
        anchor = None
        for adjacent in incidence.values():
            if len(adjacent) > 2:
                raise ValueError("nonmanifold triangular face")
            e, face, a = adjacent[0]
            if len(adjacent) == 2:
                p, _, b = adjacent[1]
                xs = [xyz[n] for n in face]
                if (
                    _signed_six_volume((*xs, xyz[a]))
                    * _signed_six_volume((*xs, xyz[b]))
                    >= 0
                ):
                    raise ValueError("tetrahedra on the same side of their shared face")
                adjacency[p].append((e, face))
                adjacency[e].append((p, face))
            if (
                clamp
                and anchor is None
                and all((n, j) in self.fixed for n in face for j in range(3))
            ):
                if root is None:
                    root = e
                if any(p == root for p, *_ in adjacent):
                    anchor = face
        self.root = 0 if root is None else root
        if self.root not in range(len(self.cells)):
            raise ValueError("invalid root")
        self.clamp = anchor
        self._support = bool(clamp and self.fixed and anchor is None)
        self.stable = anchor is not None or stable(xyz, self.fixed)
        parents = {self.root: None}
        faces = {self.root: anchor}
        children = [[] for _ in self.cells]
        queue = deque([self.root])
        while queue:
            p = queue.popleft()
            for e, face in adjacency[p]:
                if e not in parents:
                    parents[e] = p
                    children[p].append(e)
                    faces[e] = face
                    queue.append(e)
        if len(parents) != len(self.cells):
            raise ValueError("patch must be connected by triangular faces")
        self.order = tuple(parents)
        self.children = tuple(map(tuple, children))
        self.parents = tuple(parents[e] for e in range(len(self.cells)))
        self.faces = tuple(self._channel(e, faces[e]) for e in range(len(self.cells)))

    def _channel(self, e, nodes):
        if nodes is None:
            return None
        p = self.parents[e]
        child = self.cells[e].tet.nodes
        triangle = _Triangle.make(self.coordinates[n] for n in nodes)
        return _Channel(
            nodes,
            triangle,
            tuple(child.index(n) for n in nodes),
            () if p is None else tuple(self.cells[p].tet.nodes.index(n) for n in nodes),
        )

    @property
    def running_intersection(self):
        """Each vertex's incident cells form a connected subtree."""
        return len(self.coordinates) == len(self.cells) + 3

    def _move(self, forces, e, transfer):
        p, face = self.parents[e], self.faces[e]
        for k, t in enumerate(transfer):
            j = face.child_slots[k]
            forces[e][j] = _sub(forces[e][j], t)
            if p is not None:
                j = face.parent_slots[k]
                forces[p][j] = _add(forces[p][j], t)

    def lift(self, row: Row | None = None, *, minimize=False):
        """Equilibrate one residual by direct, tree-minimum or exact transfer."""
        if minimize == "all":
            from .neumann import Neumann

            return Neumann(self).lift(row)
        if not isinstance(minimize, bool):
            raise TypeError("minimize must be False, True or 'all'")
        if row is None:
            row = self.loads
        row = {k: rational(v) for k, v in row.items()}
        forces = [[ZERO] * 4 for _ in self.cells]
        for key in row:
            _check_dof(key, self.coordinates)
        source = row.copy()
        if self._support or self.clamp is not None:
            source = {d: x for d, x in source.items() if d not in self.fixed}
        if self._support:
            for d, x in reactions(self.coordinates, self.fixed, source).items():
                source[d] = source.get(d, 0) + x
        for key, value in source.items():
            n, j = key
            e, slot = self._owners[n]
            v = list(forces[e][slot])
            v[j] = value
            forces[e][slot] = tuple(v)
        for e in reversed(self.order):
            face = self.faces[e]
            if face is None:
                continue
            tri = face.triangle
            torque = _sum(
                _cross(_sub(x, tri.center), f)
                for x, f in zip(self.cells[e].points, forces[e], strict=True)
            )
            self._move(forces, e, tri.transfer(_sum(forces[e]), torque))
        parts = tuple(cell.part(q) for cell, q in zip(self.cells, forces, strict=True))
        cost = sum(a.energy for a in parts)
        if minimize:
            from .optimize import minimize_tree

            minimum = minimize_tree(self, parts, forces)
            parts = tuple(
                cell.part(q) for cell, q in zip(self.cells, forces, strict=True)
            )
            if sum(a.energy for a in parts) != minimum or minimum > cost:
                raise Uncertified("inconsistent optimized energy")
        return self._collect(parts, row)

    def _collect(self, parts, row):
        reaction = {key: -value for key, value in row.items()}
        for cell, part in zip(self.cells, parts, strict=True):
            for n, v in zip(cell.tet.nodes, part.forces, strict=True):
                for j, x in enumerate(v):
                    reaction[n, j] = reaction.get((n, j), 0) + x
        reaction = {k: v for k, v in reaction.items() if v}
        if not reaction.keys() <= self.fixed:
            raise Uncertified("assembled force differs on a free degree of freedom")
        return Lift(
            self, parts, MappingProxyType(reaction), sum(a.energy for a in parts)
        )
