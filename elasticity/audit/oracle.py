"""Separate exact model of the tested beam and cap families.

Coordinates, numbering, supports, loads, gradients and tensors are constructed
here. No FEM routines or geometry constants from editbounds are imported.
All coefficients and fields use scaled integers. FLINT is needed only if a
witness is absent and we choose to solve the entire assembled system anew.
"""
from __future__ import annotations

from dataclasses import dataclass
from fractions import Fraction
from itertools import permutations, product
from math import lcm


def require(test, message):
    if not test:
        raise AssertionError(message)


def cross(a, b):
    return tuple(a[j]*b[k] - a[k]*b[j] for j, k in ((1, 2), (2, 0), (0, 1)))


def subtract(a, b):
    return tuple(x-y for x, y in zip(a, b, strict=True))


def kuhn():
    """Paths on a cube with a fixed diagonal."""
    for path in permutations((0, 1, 2)):
        v = [0, 0, 0]
        t = [tuple(v)]
        for axis in path:
            v[axis] = 1
            t.append(tuple(v))
        yield tuple(t)


def support_check():
    """Every allowed cube remains rigid and carries all its old vertices.

    A nondegenerate P1 tetrahedron with zero energy is rigid. Two rigid
    motions agreeing on a triangle are equal. Any two adjacent cubes here
    share four vertices, even if the surviving tetrahedra do not share an
    entire triangular face across their common square.
    """
    cells = list(map(set, kuhn()))
    for excluded in range(-1, 6):
        active = [c for i, c in enumerate(cells) if i != excluded]
        nodes = active.pop().copy()
        while active:
            t = next((c for c in active if len(c & nodes) >= 3), None)
            require(t is not None, 'a cube does not propagate rigidity')
            active.remove(t)
            nodes |= t
        require(nodes == set(product(range(2), repeat=3)), 'orphaned node')


COMPONENTS = ((0, 0), (1, 1), (2, 2), (0, 1), (1, 2), (0, 2))


@dataclass(frozen=True)
class Element:
    stiffness: tuple
    kden: int
    maps: tuple
    sden: int


def tetrahedron(points, node_ids, lattice=1, shear=1, divisor=1, lam=None, indices=None):
    """Use signed face normals and the traction on each opposite face.

    Coordinates are p/lattice and the Lame constants share the denominator
    divisor. By default lambda equals mu, as in the archived experiments.
    The gradient of N_i is lattice times c_i/determinant. A unit nodal
    motion in direction r has stress proportional to
    lam c_i[r] I + shear (e_r c_i^T + c_i e_r^T). The nodal force is volume times
    this stress applied to the test shape gradient.
    """
    e1, e2, e3 = [subtract(p, points[0]) for p in points[1:]]
    c1, c2, c3 = cross(e2, e3), cross(e3, e1), cross(e1, e2)
    det = sum(x*y for x, y in zip(e1, c1, strict=True))
    lam = shear if lam is None else lam
    require(det and shear > 0 and 3*lam + 2*shear > 0, 'degenerate element or invalid material')
    c0 = tuple(-a-b-c for a, b, c in zip(c1, c2, c3, strict=True))
    if indices is None:
        indices = {(n, r): 3*n+r for n in node_ids if n >= 0 for r in range(3)}
    free = [(indices[n, r], c, r) for n, c in zip(node_ids, (c0, c1, c2, c3), strict=True)
            for r in range(3) if (n, r) in indices]
    stiff = []
    maps = [[] for _ in COMPONENTS]
    for j, c, r in free:
        A = [[lam*int(a == b)*c[r] + shear*(int(a == r)*c[b] + int(b == r)*c[a])
              for b in range(3)] for a in range(3)]
        for row, (a, b) in zip(maps, COMPONENTS, strict=True):
            if A[a][b]:
                row.append((j, lattice*A[a][b]))
        for i, d, s in free:
            w = A[s][0]*d[0]+A[s][1]*d[1]+A[s][2]*d[2]
            if w:
                stiff.append((i, j, w))
    return Element(tuple(stiff), 6*divisor*lattice*abs(det),
                   tuple(map(tuple, maps)), divisor*det)


def add_to(matrix, tet, weight):
    for i, j, value in tet.stiffness:
        row = matrix[i]
        row[j] = row.get(j, 0) + value*weight


def exact_integer(a, b):
    q, r = divmod(a, b)
    require(not r, 'coefficient not representable at the supplied scale')
    return q


@dataclass
class System:
    K: list
    denominator: int
    f: dict
    observations: tuple
    tets: list

    def solve(self):
        """Re-solve without using any condensed or cached solution information."""
        from flint import fmpq_mat
        size = len(self.K)
        mat = fmpq_mat(size, size)
        for i, row in enumerate(self.K):
            for j, value in row.items():
                mat[i, j] = value
        b = fmpq_mat(size, 1, [self.f.get(i, 0) for i in range(size)])
        u = mat.solve(b, algorithm='dixon').entries()
        h = lcm(*(int(v.q) for v in u))
        return [int(v.p)*(h//int(v.q)) for v in u], h

    def residual_l1(self, x, h):
        require(h > 0 and len(x) == len(self.K), 'wrong solution dimension or scale')
        return Fraction(sum(abs(sum(a*x[j] for j, a in row.items()) - self.f.get(i, 0)*h)
                            for i, row in enumerate(self.K)), self.denominator*h)

    def outputs(self, x, h, check=True, eps=Fraction(1, 1000)):
        """Recompute all archived outputs as exact fractions, including the moment."""
        require(h > 0 and len(x) == len(self.K), 'wrong solution dimension or scale')
        if check:
            require(self.residual_l1(x, h) == 0, 'nonzero independent residual')
        work = sum(x[i]*v for i, v in self.f.items())
        # Group by scale. The squared von Mises value equals 3/2 times
        # sigma:sigma minus half the square of the trace.
        moments = {}
        for t in self.tets:
            a, b, c, d, e, f = [sum(x[j]*w for j, w in row) for row in t.maps]
            sym2 = a*a+b*b+c*c+2*(d*d+e*e+f*f)
            vm_twice = 3*sym2-(a+b+c)**2
            m = abs(t.sden)
            moments[m] = moments.get(m, 0) + vm_twice*vm_twice
        value = eps**4
        for m, acc in moments.items():
            value += Fraction(acc, 4*(m*h)**4)
        return (Fraction(work, h*self.denominator),
                *(Fraction(x[j], h) for j in self.observations), value)

    def equation_string(self, scale):
        require(scale > 0, 'nonpositive stiffness scale')
        rows = []
        for i, row in enumerate(self.K):
            values = ' '.join(f'{k},{exact_integer(v*scale, self.denominator)}'
                              for k, v in sorted(row.items()) if v)
            rows.append(f'{i}|{exact_integer(self.f.get(i, 0)*scale, self.denominator)}|{values}')
        return ';'.join(rows)

    def stress_string(self, scale):
        require(scale > 0, 'nonpositive stress scale')
        return ';'.join('|'.join(' '.join(f'{j},{exact_integer(v*scale, t.sden)}'
                                          for j, v in row)
                                 for row in t.maps) for t in self.tets)


class Oracle:
    def __init__(self, nx, ny, nz):
        require(min(nx, ny, nz) >= 2, 'unsupported mesh')
        self.shape = nx, ny, nz
        self.node = {(0, j, k): -1 for j in range(ny+1) for k in range(nz+1)}
        self.node.update({p: i for i, p in enumerate(product(range(1, nx+1),
                                                            range(ny+1), range(nz+1)))})
        self.n = 3*nx*(ny+1)*(nz+1)
        self.beam = []
        self.base = [{} for _ in range(self.n)]
        for x, y, z in product(range(nx), range(ny), range(nz)):
            for local in kuhn():
                points = [(x+a, y+b, z+c) for a, b, c in local]
                element = tetrahedron(points, [self.node[p] for p in points])
                require(element.kden == 6, 'invalid unit tetrahedron')
                self.beam.append(element)
                add_to(self.base, element, 1)
        self.obs = 3*self.node[nx, 0, 0]+2, 3*self.node[nx//2, ny, 0]+1
        self.trace = [self.node[nx, ny//2+y, nz//2+z] for y, z in
                      ((0, 0), (1, 0), (1, 1), (0, 1))]
        self.loaded = 3*self.node[nx, ny, nz]

    def cap(self, design):
        xy = [(0, 0, 0), (0, 256, 0), (0, 256, 256), (0, 0, 256),
              (design['height'], 128, 128)]
        ids = [*self.trace, self.n//3]
        shape = [((0, 1, 2, 4), 256), ((0, 2, 3, 4), 256)]
        for i, fin in enumerate(design['fins']):
            if fin is None:
                continue
            a, b = xy[i], xy[(i+1) % 4]
            # Rotate the tangential direction by -90 degrees for the outward normal.
            q = fin['offset']
            xx = (a[1]+b[1])//2 + (b[2]-a[2])*q//256
            yy = (a[2]+b[2])//2 - (b[1]-a[1])*q//256
            shape.append(((i, (i+1) % 4, 4, len(ids)), fin['shear']))
            ids.append(ids[-1]+1)
            xy.append((fin['depth'], xx, yy))
        require(len(design['fins']) == 4, 'wrong number of sectors')
        # The first tetrahedron joins three noncollinear beam nodes and the apex.
        # Each extra fin shares an entire face with the permanent cap.
        return [tetrahedron([xy[i] for i in t], [ids[i] for i in t], 256, m, 256)
                for t, m in shape], 3*(ids[-1]+1)

    def build(self, design=None, holes=()):
        omitted = set(holes)
        require(len({i//6 for i in omitted}) == len(holes) and
                all(0 <= i < len(self.beam) for i in holes), 'invalid holes')
        extra, n = self.cap(design) if design else ([], self.n)
        k = lcm(60, *(e.kden for e in extra))
        K = [{j: a*(k//6) for j, a in row.items()} for row in self.base]
        K.extend({} for _ in range(n-self.n))
        for j in omitted:
            add_to(K, self.beam[j], -k//6)
        for e in extra:
            add_to(K, e, k//e.kden)
        f = {self.loaded: k//5, self.loaded+1: k//10, self.loaded+2: -k//4}
        if design:
            f.update({self.n: -k//2, self.n+1: k//10, self.n+2: -k})
        tets = [e for j, e in enumerate(self.beam) if j not in omitted]
        return System(K, k, f, self.obs, tets+extra)
