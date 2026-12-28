"""Local residual iteration and a pairwise lower bound for deletion families.

This optional method uses selected columns of the anchor Green matrix. It
needs one factorization of each allowed single-site response of order 12.
An arbitrary finite iterate, even the zero iterate, has guaranteed bounds.
An iterate need not be converged. A prefix of a family search need not select
all the edited cells. See LocalEdit/Interactions.lean for the energy proof.
"""

from __future__ import annotations

from dataclasses import dataclass
from operator import index

from flint import arb as Ball
from flint import arb_mat as Mat

from .binary import rational
from .examples import beam_probes, beam_region
from .family import OneOfSix
from .green import Green
from .model import TETS, UNIT, Mesh, Q, dofs, select, vm2
from .patch import template
from .precision import workprec
from .verified import Bounds, Uncertified, fourth_root, solve


def _identity(n):
    x = Mat(n, n)
    for i in range(n):
        x[i, i] = 1
    return x


def _mid(A):
    if not all(v.is_finite() for v in A.entries()):
        raise Uncertified("nonfinite local iterate")
    return Mat(A.nrows(), A.ncols(), [v.mid() for v in A.entries()])


def _combine(a, b):
    return Bounds(
        tuple(max(i, j) for i, j in zip(a.lo, b.lo, strict=True)),
        tuple(min(i, j) for i, j in zip(a.hi, b.hi, strict=True)),
    )


@dataclass(slots=True)
class _Option:
    number: int
    cube: tuple
    tet: tuple
    cols: tuple
    U: Mat
    D: Mat
    G: Mat
    response: Mat
    trial: Mat
    charge: Mat


@dataclass(slots=True)
class Atlas:
    """Three simultaneous loads for one missing tetrahedron per selected cube."""

    mesh: Mesh
    green: Green
    options: dict
    H: list
    Z: list
    stress: list

    @classmethod
    def prepare(cls, mesh, cells=None, *, bits=160, bins=4):
        cells = tuple(range(mesh.nc)) if cells is None else tuple(map(index, cells))
        if len(set(cells)) != len(cells) or not cells:
            raise ValueError("choose nonempty distinct cells")
        region = beam_region(mesh)
        sites = sorted(
            {
                (v, j)
                for c in cells
                for v in mesh.cell(c)
                for j in range(3)
                if (v, j) not in region.fixed
            }
        )
        g = Green.prepare(region, beam_probes(mesh), sites=sites, bits=bits, bins=bins)
        out = {}
        mapping = {g.index[d]: j for d, j in g.columns.items()}
        mapping[None] = None
        with workprec(bits):
            H = [Mat(template(k)[0]) for k in range(6)]
            Z = [Mat(template(k)[1]) for k in range(6)]
            for c in cells:
                cube = tuple(g.index.get(divmod(i, 3)) for i in dofs(mesh.cell(c)))
                for j in range(6 * c, 6 * c + 6):
                    sample = g.samples[j]
                    tet = sample.ids
                    cols = tuple(mapping[i] for i in tet)
                    U = Mat(
                        [
                            [0] * 3
                            if i is None
                            else [g.u[i], g.rows[0, k], g.rows[1, k]]
                            for i, k in zip(tet, cols, strict=True)
                        ]
                    )
                    G = Mat(
                        [
                            [0 if i is None or k is None else g.G[i, k] for k in cols]
                            for i in tet
                        ]
                    )
                    D = Mat(sample.stiffness)
                    S = solve(_identity(12) - G * D, _identity(12))
                    trial = _mid(S * U)
                    out[j] = _Option(j, cube, tet, cols, U, D, G, S, trial, D * trial)
            return cls(mesh, g, out, H, Z, [Mat(e.stress) for e in UNIT])

    def _prepare_active(self, holes):
        ids = tuple(map(index, holes))
        if len(set(i // 6 for i in ids)) != len(ids):
            raise ValueError("at most one removal per cube")
        if any(not 0 <= i < 6 * self.mesh.nc for i in ids):
            raise ValueError("bad element index")
        if any(i not in self.options for i in ids):
            raise Uncertified("unprepared site")
        return [self.options[i] for i in sorted(ids)]

    def _update(self, active, trials, charges, columns, rows, Gsub):
        """Arbitrary local trials a_i give forces w_i=D_i a_i. At each cube,
        add the exact residual lift for D_i(v-a_i), where v=u+G sum w_i.
        """
        g = self.green
        table = {k: i for i, k in enumerate(columns)}
        W = Mat(len(columns), 3)
        for opt, w in zip(active, charges, strict=True):
            for i, k in enumerate(opt.cols):
                if k is not None:
                    for j in range(3):
                        W[table[k], j] += w[i, j]
        change = dict(zip(rows, (Gsub * W).tolist(), strict=True))
        change[None] = [Ball(0)] * 3
        primal = select(W, range(len(columns)), [0])
        stats = [bucket.restrict(columns, primal) for bucket in g.buckets]
        # Galerkin work plus the symmetric residual-lift Gram.
        lower = Mat(3, 3)
        gram = Mat(3, 3)
        exact = Ball(g.eps**4)
        errors = []
        for opt, a, w in zip(active, trials, charges, strict=True):
            k = opt.number % 6
            v = opt.U + Mat([change[i] for i in opt.tet])
            e = v - a
            errors.append(e)
            lower += opt.U.transpose() * w + v.transpose() * (opt.D * e)
            gram += e.transpose() * (self.H[k] * e)
            correct = (self.Z[k] * select(e, range(12), [0])).entries()
            mid = [
                (0 if i is None else g.u[i] + change[i][0]) + c / 2
                for i, c in zip(opt.cube, correct, strict=True)
            ]
            for local in range(6):
                s = g.samples[opt.number - k + local]
                delta = Mat(12, 1, [change[i][0] for i in s.ids])
                stats[s.bucket].exclude(s, delta)
                if k != local:
                    fields = Mat(12, 1, [mid[i] for i in dofs(TETS[local])])
                    exact += vm2((self.stress[local] * fields).entries()) ** 2

        center = [a + lower[0, j] for j, a in enumerate([g.compliance, *g.output0])]
        if any(gram[i, i] < 0 for i in range(3)):
            raise Uncertified("negative energy upper endpoint")
        h = [gram[i, i].upper().nonnegative_part() for i in range(3)]
        low, high = [center[0]], [center[0] + h[0]]
        for i in (1, 2):
            middle = center[i] + gram[0, i] / 2
            radius = (h[0] * h[i]).sqrt() / 2
            low.append(middle - radius)
            high.append(middle + radius)
        low_moment = high_moment = exact
        for bucket in stats:
            lbound, ubound = bucket.enclose(project=True)
            low_moment += lbound
            high_moment += ubound
        radius = (18 * h[0]).sqrt() / 2
        low.append((fourth_root(low_moment) - radius).nonnegative_part())
        high.append(fourth_root(high_moment) + radius)
        return Bounds.from_limits(low, high), errors

    def iterate(self, holes, steps=1, *, omega=1):
        """Return the cumulative intersections of all valid iterates.

        Block Jacobi starts from separate single-hole responses. Damping is
        optional. Validity does not depend on convergence. All shifts are
        rounded to exact dyadic trial fields before forming their forces.
        """
        steps = index(steps)
        if steps < 1:
            raise ValueError("positive number of steps required")
        active = self._prepare_active(holes)
        if not active:
            return [self.green.evaluate()] * steps
        with workprec(self.green.bits):
            relaxation = Ball(rational(omega))
            columns = sorted({c for a in active for c in a.cols if c is not None})
            rows = sorted({i for a in active for i in a.cube if i is not None})
            sub = select(self.green.G, rows, columns)
            trials = [a.trial for a in active]
            charges = [a.charge for a in active]
            result = []
            for t in range(steps):
                box, errors = self._update(active, trials, charges, columns, rows, sub)
                result.append(_combine(box, result[-1]) if result else box)
                if t + 1 == steps:
                    break
                trials = [
                    _mid(x + (a.response * e) * relaxation)
                    for a, x, e in zip(active, trials, errors, strict=True)
                ]
                charges = [a.D * x for a, x in zip(active, trials, strict=True)]
            return result

    def evaluate(self, holes, steps=1, *, omega=1):
        return self.iterate(holes, steps, omega=omega)[-1]


@dataclass
class InteractingFamily(OneOfSix):
    """A compliance floor for all completions of an edit prefix.

    For each allowed deletion use a fixed trial a and force w=D a. The
    single and pair costs are signed lower endpoints, evaluated once.
    """

    pair: dict

    @classmethod
    def prepare(cls, atlas, cells):
        cells = tuple(map(index, cells))
        if len(set(cells)) != len(cells):
            raise ValueError("distinct cubes required")
        g = atlas.green
        options = atlas.options
        if any(not 0 <= c < atlas.mesh.nc for c in cells):
            raise ValueError("bad cell index")
        if any(6 * c not in options for c in cells):
            raise Uncertified("unprepared site")
        unary = []
        pair = {}
        with workprec(g.bits):
            for i, c in enumerate(cells):
                energies = []
                for h in range(6):
                    z = options[6 * c + h]
                    u, a, w = [
                        select(M, range(12), [0]) for M in (z.U, z.trial, z.charge)
                    ]
                    one = w.transpose() * (u + u - a + z.G * w)
                    energies.append(one[0, 0].lower().fmpq())
                    for j in range(i):
                        for k in range(6):
                            v = options[6 * cells[j] + k]
                            b = select(v.charge, range(12), [0])
                            gij = Mat(
                                [
                                    [
                                        0 if r is None or s is None else g.G[r, s]
                                        for s in v.cols
                                    ]
                                    for r in z.tet
                                ]
                            )
                            cross = 2 * (w.transpose() * (gij * b))[0, 0]
                            pair[i, h, j, k] = cross.lower().fmpq()
                unary.append(tuple(energies))
            return cls(
                cells,
                tuple(unary),
                g.compliance.lower().fmpq(),
                g.compliance.upper().fmpq(),
                pair,
            )

    def floor(self, prefix):
        prefix = tuple(map(index, prefix))
        if len(prefix) > len(self.cells) or any(not 0 <= k < 6 for k in prefix):
            raise ValueError("bad prefix")
        choices = [(h,) for h in prefix] + [range(6)] * (len(self.cells) - len(prefix))
        floor = self.low
        for i, possible in enumerate(choices):
            floor += min(
                self.losses[i][h]
                + sum(
                    (min(self.pair[i, h, j, k] for k in choices[j]) for j in range(i)),
                    Q(0),
                )
                for h in possible
            )
        return floor
