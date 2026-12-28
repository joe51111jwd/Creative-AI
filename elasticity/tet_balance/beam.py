"""Small exact reference comparison for one tetrahedron removed from a beam."""

from __future__ import annotations

from itertools import product

from editbounds.model import QM, TETS, Mesh
from editbounds.reference import ExactFull, exact_misses

from . import Exterior, Region, Tet, Tree


class Beam:
    """One global exact anchor solution, then one 5-cell support per deletion."""

    def __init__(self, mesh=None):
        mesh = mesh or Mesh(2, 2, 2)
        self.mesh, self.reference = mesh, ExactFull(mesh)
        self.coords = {
            mesh.node(*p): p
            for p in product(range(mesh.nx + 1), range(mesh.ny + 1), range(mesh.nz + 1))
        }
        self.cells = [
            tuple(Tet(tuple(mesh.cell(j)[i] for i in t)) for t in TETS)
            for j in range(mesh.nc)
        ]
        dofs = [mesh.loads(), *({d: 1} for d in mesh.observations)]
        self.rows = [{divmod(d, 3): x for d, x in f.items()} for f in dofs]
        F = QM([[f.get(i, 0) for f in dofs] for i in range(mesh.n)])
        U = self.reference.K.solve(F, algorithm="dixon")
        if self.reference.K * U != F:
            raise ArithmeticError("anchor residual")
        self.fields = [
            {divmod(d, 3): U[d, j] for d in range(mesh.n)}
            for j in range(len(self.rows))
        ]

    def patch(self, j):
        outer = [t for k, cube in enumerate(self.cells) if k != j for t in cube]
        outside = {v for t in outer for v in t.nodes}
        inside = set(self.mesh.cell(j))

        def keep(values, nodes):
            return [{d: x for d, x in row.items() if d[0] in nodes} for row in values]

        def fixed(nodes):
            return {(v, a) for v in nodes if v < 0 for a in range(3)}

        f, *obs = keep(self.rows, outside)
        exterior = Tree(Region(self.coords, outer, fixed(outside), f))
        cache = Exterior.prepare(exterior, keep(self.fields, outside), obs)
        p, *local_obs = keep(self.rows, inside - outside)
        local_fields = keep(self.fields, inside)

        def evaluate(k, *, minimize):
            cells = [t for i, t in enumerate(self.cells[j]) if i != k]
            inner = Tree(Region(self.coords, cells, fixed(inside), p))
            return cache.evaluate(inner, local_obs, local_fields, minimize=minimize)

        return evaluate

    def compare(self, j):
        evaluate = self.patch(j)
        for k in range(6):
            truth = self.reference.solve(holes=[6 * j + k])
            raw = evaluate(k, minimize=False)
            best = evaluate(k, minimize=True)
            for result in (raw, best):
                if exact_misses(result, truth):
                    raise ArithmeticError("missed full exact solution")
            if any(
                a.energy < b.energy for a, b in zip(raw.lifts, best.lifts, strict=True)
            ):
                raise ArithmeticError("nonmonotone lift")
            yield k, truth, raw, best


if __name__ == "__main__":
    beam = Beam()
    for j in range(beam.mesh.nc):
        for k, truth, raw, best in beam.compare(j):
            print(j, k, float(raw.lifts[0].energy), float(best.lifts[0].energy))
