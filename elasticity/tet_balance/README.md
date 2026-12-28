# A force certificate on arbitrary P1 tetrahedra

A local edit can leave a **balanced residual** on the surviving cells. Send that residual through a tree of shared triangles. Each tetrahedron then has a self-equilibrated load with an explicit stress and energy. Summing those energies bounds the squared error, even on a patch with no clamps and six rigid motions. Two optional optimizations reduce the bound, up to the exact local Neumann energy.

The argument uses complementary energy and the Prager–Synge hypercircle identity. The compatibility solve is a dual Schur complement, related to finite element tearing and interconnecting (FETI).

The method addresses the discrete finite-element model. The result says nothing about continuum error, buckling or the quality of a particular mesh. Geometry, moduli and forces are rational. Floats represent their stored binary64 values.

## Using the code

Run from the repository root with the supplied environment.

```python
from tet_balance import Neumann, Region, Tet, Tree

points = {
    "A": (0, 0, 0),
    "B": (1, 0, 0),
    "C": (0, 1, 0),
    "D": (0, 0, 1),
    "E": (0, 0, -2),
}
cells = [Tet(("A", "B", "C", "D")), Tet(("A", "B", "C", "E"), 2, 1)]
row = {("D", 2): 1, ("E", 2): -1}
patch = Tree(Region(points, cells, loads=row))
raw = patch.lift()
best = patch.lift(minimize=True)
exact = Neumann(patch)
v = exact.solve()
assert best.energy <= raw.energy
assert exact.lift().verify(field=v)
```

The two loads in this example are equal, opposite and collinear. The patch can equilibrate them with no reactions. `Tree.lift(row)` accepts a new sparse map of `(node, axis)` to rational force. An omitted row selects `Region.loads`. A `Lift` exposes each tetrahedron's forces, stress, displacement and energy, and any supported reactions. `a.pair(b)` computes the bilinear energy of two lifts from the same tree. `a.verify(row)` independently assembles the standard element stiffness and stress operators. Supply the row explicitly if it differs from the region load. A successful `a.verify(row, field=v)` also proves that the cost is the exact local Neumann work.

- `minimize=False` uses the direct triangle transfer.
- `minimize=True` minimizes over the three free forces on each tree face by small exact Schur solves.
- `Neumann(tree, max_modes=d)` gives a reusable exact patch solver. The optional limit refuses a larger reduced system before constructing a dense matrix. `minimize="all"` selects this solver in `Tree.lift` and in the output routines below.

`Region` and `Tet` are the shared [model types](../editbounds/general.py). Coordinates can have either orientation and arbitrary hashable node IDs. Each nondegenerate tetrahedron has its own isotropic Lamé pair with \(\mu>0\), \(3\lambda+2\mu>0\). Fixed scalar DOFs carry homogeneous Dirichlet conditions. The graph of shared triangles must be connected. The code checks repeated elements, degenerate cells, nonmanifold triangular faces and the sides occupied by face neighbors. The caller supplies a conforming mesh and disjoint element partitions. General geometric intersection testing and mesh generation are outside this package.

## Face transfer

For face vertices \(x_i\), centroid \(p\) and offsets \(z_i=x_i-p\), define

\[
 J=\sum_i (\|z_i\|^2 I-z_i z_i^\top),\qquad
 J\omega=M,\qquad t_i=F/3+\omega\times z_i .
\]

Here \(F\) is total force and \(M\) is torque **about the centroid**. The identity
\(w^\top Jw=\sum_i\|w\times z_i\|^2\) proves positive definiteness because the offsets span a plane. The three forces sum to \(F\), and \(\sum_i z_i\times t_i=M\). Their squared norm sums to \(\|F\|^2/3+\omega\cdot M\). Every zero-resultant, zero-torque perturbation is orthogonal to this triple. Thus it minimizes the Euclidean cost on that triangle.

Assign each residual entry to one incident cell. Process the cells from leaves to root. On the face to its parent, a child computes \(F,M\) of its current nodal forces, subtracts \(t_i\), and adds those same forces to its parent. The child's net force and moment now vanish. Each transfer preserves the assembled force at every shared node. The root either balances itself or disposes its wrench through prescribed DOFs.

With the default `clamp=True`, fixed-row values can be absorbed by reactions. A fully held root triangle can absorb any wrench. If no such face is available, let \(C\) have the six-vector columns \((e_j,x_n\times e_j)\) for the fixed scalar DOFs \((n,j)\). Solve \(CC^\top a=-b\) for the total free wrench \(b\). The supported load \(C^\top a\) cancels it. An inconsistent system refuses the lift. `clamp=False` requires the specified load, including any virtual fixed-row entries, to be self-balanced.

The [Lean triangle identities](../LocalEdit/Triangle.lean) include the force, moment, cost, rotation and element identities. The tree construction, code, mesh checks and complexity analysis here are separate from that formalization.

## Exact cost inside one tetrahedron

Write \(x_i,q_i\) for the positions and balanced nodal loads on a cell of volume \(V\). Set \(B=\sum_i q_i x_i^\top\). The zero resultant makes this independent of the origin. The zero moment makes \(B\) symmetric. If \(N_i(x)=b_i+g_i^\top x\) are the barycentric functions, then

\[
 B g_i=\sum_j q_j(\delta_{ij}-b_i)=q_i.
\]

The integrated stress is \(B\). The local strain, displacement and energy are

\[
 E=\frac{B-\alpha\operatorname{tr}(B)I}{2\mu V},\quad
 \alpha=\frac{\lambda}{3\lambda+2\mu},\quad
 y_i=E(x_i-x_0),\quad
 h=\frac{\|B\|_F^2-\alpha\operatorname{tr}(B)^2}{2\mu V}.
\]

Indeed \(2\mu E+\lambda\operatorname{tr}(E)I=B/V\), so \(K_e y=q\) and \(q^\top y=h\). The fields on adjacent cells may disagree. Only equilibrium is needed for the bound. The shared [P1 element assembly](../editbounds/model.py) checks these equations independently in `Lift.verify`.

## Tree minimum and when it is exact

A three-vertex load of zero resultant and torque has dimension three. The wrench map has rank six by the explicit right inverse. A basis consists of the three edge pulls, each giving a vertex \(i\) the vector \(d=x_i-x_j\) and vertex \(j\) its negative. Independence follows from noncollinearity at each corner. A pull of weight \(a\) adds \(a d d^\top\) to the cell's integrated stress. Across an interior face the neighbor gets the opposite correction.

[The tree optimizer](optimize.py) assigns three coefficients to every transfer, including the optional root triangle. Each cell cost is a positive quadratic in the six entries of \(B\), which depend affinely on the incident coefficients. After receiving quadratic messages from its children, the cell eliminates their coefficients and sends its parent the minimized quadratic in the three remaining coefficients. At most four child triples are eliminated together. A second pass reconstructs the minimizing transfers. A change of coefficients producing zero cell loads must vanish at each leaf, then inductively everywhere. Hence the Hessian in these variables is positive definite. The computed cost is checked against the updated exact cell energies.

Let \(m\) be the number of tetrahedra and \(n\) the number of distinct vertices. For each vertex, its incident cells induce a forest in the tree. The sum of their component counts is

\[
 4m-3(m-1)=m+3 .
\]

Thus \(n=m+3\) exactly when every vertex's incident cells form a connected subtree. In this case each subtree interfaces with the rest only through its parent face. Two equilibrated assignments of the same full nodal load differ across each cut by a self-balanced triple. The edge pulls therefore span every difference. This gives the **exact local Neumann energy** on such a floating patch, or with exactly one prescribed triangle at its root. Additional redundant supports can introduce extra reaction choices.

A second verification uses displacements. The code aligns local fields by translations and rotations, using the same \(J\) on each shared face. If the resulting \(v\) is continuous, zero on prescribed DOFs and satisfies \(K_e v_e=q_e\) on every cell, then \(K v=f\) on free rows and

\[
 \sum_e q_e^\top y_e
 =\sum_e q_e^\top v_e=f^\top v .
\]

The [Lean refolding theorem](../LocalEdit/Completion.lean) formalizes this witness. The first equality uses \(K_e(y_e-v_e)=0\) and symmetry. This witness verifies exactness independently of the argument about the search space.

## Completing cycles and redundant reactions

[The exact solver](neumann.py) gives each connected component of each vertex star its own ID. The unfolded mesh has \(m+3\) vertices, hence \(c=m+3-n\) duplicates. The optimized tree solver is exact on this unfolded problem. For every duplicate, add three possible loads, one pair of opposite unit forces per axis between the copy and its representative. These modes have zero force and moment. In the dual displacement problem they enforce equality of the copies.

If the unfolded tree has a prescribed root triangle, retain those nine constraints and add one unit load mode per additional prescribed DOF. Otherwise first balance the nominal load by a supported reaction as above, and add a basis of \(\ker C\) as further modes. Orthogonality to those modes means the remaining prescribed displacements are restrictions of one rigid motion. Subtract that motion to impose zero values.

Write \(D\) for all these mode columns and \(\bar K\) for the unfolded stiffness. Solve on the tree for a base load and each mode,

\[
 \bar K z=g,\qquad \bar K Y=D .
\]

The columns of \(D\) are independent on the free rows and annihilate every remaining rigid motion. Thus \(D^\top Y\) is positive definite. Solve

\[
 (D^\top Y)h=-D^\top z .
\]

The [compatibility and minimum lemmas](../LocalEdit/Completion.lean) formalize the final orthogonality step. The new displacement \(z+Yh\) satisfies the compatibility equations and minimizes the lifted energy. The implementation recomputes the final tree solution for \(g+Dh\), folds the cell forces back and checks the displacement witness by ordinary element assembly. This avoids storing \(Y\).

The reduced dimension is \(d=3c+s\), with \(s=|I|-9\) for a held root triangle and \(s=|I|-\operatorname{rank} C\) otherwise, where \(I\) is the set of all prescribed scalar DOFs. Direct transfer and tree minimization each take \(O(m)\) exact arithmetic operations and storage under ordinary hash-table costs. Exact completion uses \(O((d+1)m+d^3)\) arithmetic operations and \(O(m+d^2)\) storage for setup. Each subsequent load takes \(O(m+d^2)\) operations. For bounded \(d\) this remains linear in cell count. For densely connected 3D meshes \(d\) can grow linearly with \(m\). Rational numerator and denominator growth also affects runtime. No uniform bit-complexity or wall-clock speedup follows.

## Four outputs for a local edit

`enclose(tree, observations, trials)` evaluates a full supported model. For a changing patch, prepare `Exterior.prepare(exterior_tree, exterior_trials, observations)` once, then call `cache.evaluate(patch_tree, local_observations, patch_trials)`. [The beam example](beam.py) shows the full calling sequence. The interfaces use the same sparse scalar DOF maps as the loads.

Every free exterior residual entry must occur on the new patch. The cache stores all nonzero exterior free residuals and rejects missing ones. Shared nodes must retain coordinates, supports and trial values. Matching labels join the two regions. Forces and observation rows add across them. Exterior stability is required. After holding the shared nodes in the new patch, its remaining supports must kill all six rigid motions. These checks imply positive definiteness of the assembled problem. A new load with an unbalanced wrench on an unsupported patch must be refused or included in a larger patch with sufficient support.

For primal and adjoint right-hand sides \(f_i\), take trial fields \(w_i\) and lift \(r_i=f_i-Kw_i\). Extend the local broken fields \(y_i\) by zero outside the patch. Write

\[
 L_j=f_0^\top w_j+f_j^\top w_0-w_0^\top K w_j,\qquad
 H_{ij}=\sum_e y_{i,e}^\top K_e y_{j,e}.
\]

With exact \(K u_i=f_i\) the errors \(u_i-w_i\) are energy projections of the lifts. Their energy Gram matrix \(G\) obeys \(0\preceq G\preceq H\), and \(f_j^\top u_0=L_j+G_{0j}\). In particular

\[
 L_0\le f_0^\top u_0\le L_0+H_{00},\qquad
 \left|f_j^\top u_0-L_j-H_{0j}/2\right|
 \le \sqrt{H_{00}H_{jj}}/2 .
\]

For stress use the regularized fourth norm of the von Mises values on all active elements, with regularizer \(\epsilon>0\) as one extra entry. At the midpoint take the primal trial stress plus half the local lifted stress. The midpoint squared energy error is \(H_{00}/4\). The [stress estimate](../LocalEdit/StressError.lean) gives radius

\[
 \tfrac12\sqrt{H_{00}\max_e(3\mu_e/V_e)}.
\]

[The midpoint identities](../LocalEdit/Midpoint.lean) justify both the signed and stress bounds. The exterior cache stores its quadratic terms, unshifted stress fourth moment and maximum material factor. An edit only reassembles the new patch. A very small cell can make the stress bound loose. Square and fourth roots receive outward dyadic endpoints by integer square roots. No floating-point comparison or tolerance is used in a certificate.

## Approximate anchors and changing loads

`RoutedExterior` also accepts exterior fields with an arbitrary exact residual away from the trace. For example, ordinary rounded fields can be used directly. The preparation checks the *actual* residual of those stored numbers by rational assembly. A fixed trace must contain three noncollinear shared nodes. The trace labels, coordinates and supports stay unchanged over the edit series. The exterior is supported and the new patch is face-connected. Any nonnegative energy bound from the lift can be used even when it gives a wide interval.

For each load \(i\), split the exterior free residual into an off-trace part \(a_i\) and a trace part \(b_i\). Let \(s_i\) be the new patch free residual plus \(b_i\). Compute its six wrench components \(\theta_i\) about the centroid of the selected trace triangle. Let \(\Psi\) consist of the six unit-wrench triangle transfers. The split

\[
  r_i^{P}=s_i-\Psi\theta_i,\qquad
  r_i^{E}=a_i+\Psi\theta_i
\]

has two useful properties. The patch load is self-balanced. The two loads sum to the exact global residual on free rows. Fixed-row differences are supported reactions. No physical load has to pass through those three vertices. This is a choice of certificate.

Prepare exterior lifts of each \(a_i\) and the six columns of \(\Psi\) only once. Store their bilinear energy matrix \(A\). With \(c_i=(e_i,\theta_i)\), add \(c_i^\top A c_j\) to the patch Gram entry \(H_{ij}^P\). The resulting total Gram is `box.gram`. The actual `box.lifts` cover the patch only.

The exterior primal midpoint stress on element \(e\) equals \(S_e(1,\theta_0)^\top\). For \(z=(1,\theta_0)\), pack the 28 products \(z_i z_j\) with \(i\le j\) into \(p(z)\). Given the von Mises matrix \(W\), pack the diagonal and twice the off-diagonal entries of \(S_e^\top W S_e\) into \(h_e\). Then

\[
 \sum_{e\in E}\mathrm{vm}(S_e z)^4
 = p(z)^\top\left(\sum_{e\in E} h_e h_e^\top\right)p(z).
\]

Only the \(28\times28\) matrix is needed online. This is the same [packed quadratic identity](../LocalEdit/Packed.lean) applied to six load responses and the constant stress. The cache retains the trace data and an exterior label set to check that the shared mesh has not changed. It need not retain exterior fields, element arrays or solved lifts. With a fixed number of observations the online arithmetic counts depend on the patch and trace sizes. Bit lengths of exact numbers can depend on the exterior. The six transfers can be inefficient on long load paths or poorly chosen trace triangles.


This small example reuses a trial field for each right-hand side after adding a loaded cap. Both displacement probes are in the unchanged exterior, so their local contributions are empty.

```python
from editbounds.examples import beam_probes, beam_region, cap_region
from editbounds.model import ANCHOR
from editbounds.reference import exact_misses
from tet_balance import RoutedExterior, Tree
from tet_balance.beam import Beam

old = Beam()   # solves the intact body for the load and two unit readings
mesh = old.mesh
cache = RoutedExterior.prepare(
    Tree(beam_region(mesh)), mesh.trace, old.fields, beam_probes(mesh), minimize=True
)
patch = Tree(cap_region(mesh, ANCHOR))
box = cache.evaluate(patch, [{}, {}], dirichlet=True, minimize=True)

# Separate full solve for this example's check only.
assert not exact_misses(box, old.reference.solve(ANCHOR))
```

In either exterior API, `dirichlet=True` solves only the patch's interior equations with shared trial values fixed. This optional dense rational solve costs \(O(k^3)\) arithmetic for \(k\) free interior scalar DOFs. It maximizes the primal lower functional on these variables. The default sets unsupplied interior trial values to zero. Supplying explicit patch trials and requesting the solve at the same time is rejected.

## Exact checks and limitations

Run from the repository root.

```bash
.venv/bin/python -m pytest -q tet_balance
.venv/bin/python -m tet_balance.study --check
```

The [exact archive](beam.csv.gz) contains 144 four-output enclosures and exact full-model references. [The study](study.py) removes each of the 48 tetrahedra in a \(2\times2\times2\) beam, one at a time. All 144 enclosures passed, including both signed observations and fourth-norm stress. The stress comparison raises the rational endpoints to the fourth power. The checker reruns the experiment and compares the entire decompressed CSV.

Here \(H=H_{00}\), \(C\) is exact compliance, and \(H_\text{free}\) is the error budget from the [floating Neumann template](../editbounds/patch.py), with the wall's constraints left out of that local solve. Each row covers 24 deletions.

| Location | Method | Median \(H/C\) | Maximum \(H/C\) | Median \(H/H_\text{free}\) |
|---|---|---:|---:|---:|
| At wall | Direct | 0.010738 | 0.110247 | 1.009859 |
| At wall | Tree | 0.007303 | 0.060853 | 0.821744 |
| At wall | Exact | 0.006549 | 0.041167 | 0.581753 |
| Away from wall | Direct | 0.017385 | 0.362829 | 1.186699 |
| Away from wall | Tree | 0.014332 | 0.292055 | 1 |
| Away from wall | Exact | 0.014332 | 0.292055 | 1 |

The constrained exact energy improved on the floating template in every wall case. Away from the wall the five surviving cells have eight vertices. Tree minimization alone reproduced all entries of the template's three-load Gram matrix. The checks also recover every column of the six 12-by-12 template matrices. The [separate audit](../audit/tree_check.py) checked [4,336 systems](../audit/tree.json), including every scalar support pattern on a sheared tetrahedron. The [routed audit](../audit/routed_check.py) adds [234 boxes on 39 changed models](../audit/routed.json).

[The routed test](test_routed.py) joins a single tetrahedral cap to a six-tetrahedron cube. It rounds the anchor fields to binary64, leaving nonzero residuals outside the trace. With perturbation \(\delta\), the apex shifts by \((\delta/9,\delta/11,0)\), its shear modulus increases by \(\delta/5\), its load gains \((0,\delta/4,-\delta/8)\), and the first observation gains a tip term of weight \(\delta/5\). A three-DOF Dirichlet solve supplies the interior trial. The table reports the compliance interval width divided by the independent exact compliance.

| \(\delta\) | Direct exterior | Tree exterior | Exact exterior |
|---:|---:|---:|---:|
| 0 | \(6.25\times10^{-34}\) | \(5.06\times10^{-34}\) | \(4.36\times10^{-34}\) |
| 0.01 | \(3.59\times10^{-5}\) | \(1.92\times10^{-5}\) | \(1.21\times10^{-5}\) |
| 1 | 0.3471 | 0.1833 | 0.1164 |
| 4 | 1.7330 | 0.8953 | 0.5946 |

The tests compare the compressed Gram and stress fourth moment with explicit exterior reassembly and check all four outputs against independent tensor solutions. These small examples show both accurate local updates and very wide intervals. Larger edits can require a new anchor or a global solve.


## Stopping before exact compatibility

[The optional iteration](prefix.py) applies conjugate gradients to the compatibility system without forming its matrix. For a coefficient update \(h\), the unfolded cell loads come from \(g+Dh\). Every column of \(D\) cancels on the original free DOFs. **Every iterate is an admissible force certificate**, regardless of its remaining displacement mismatch. Large cycle counts need not force an immediate dense solve.

At a current unfolded field \(u\), set \(r=-D^\top u\). A search direction \(p\) requires a single tree solve \(\bar K v=Dp\). The matrix-vector product is \(D^\top v\), independent of any rigid gauge. Standard exact CG has \(r^\top p=r^\top r\). With step \(\alpha=r^\top r/(p^\top D^\top v)\), the complementary energy decreases by \(\alpha r^\top r\). The implementation checks the decrease and reassembles the new certificate exactly. At zero residual it checks a conforming field as well. Each step uses linear arithmetic and storage in the unfolded cell count, excluding any yielded witnesses retained by the caller. Rational denominators can grow quickly with the step count.

Run `.venv/bin/python -m tet_balance.prefix`. The example uses the six unit-cube tetrahedra with \(\lambda=\mu=1\) and an axial pair at \((0,0,0)\) and \((1,0,0)\). The compatibility space has dimension three.

| Steps | Exact upper bound | Relative excess over exact work |
|---:|---:|---:|
| 0 | \(1277/1170\) | 2.86% |
| 1 | \(425741/400860\) | 0.0903% |
| 2 | \(191/180\) | 0 |

For an early stop, use `from tet_balance.prefix import prefixes` and keep the last entry from `prefixes(tree, row, steps=1)`. Its `lift` is a checked upper witness. Only a vanishing reduced residual marks the result as `exact`.

## Fixed patch with a growing exterior

[The scaling experiment](scaling.py) uses an \(n\times2\times2\) beam with fixed material and a five-cell local solve. At each length it removes each of the six tetrahedra in cube \((n/2-1,0,0)\) in turn. The eight cube vertices are all shared with the exterior. The two signed observation rows, load and stress definition are the same as in the main beam example. Each intact trial is computed in binary64 by a banded solve with three right-hand sides and then read back as an exact rational. At every length there are nonzero residual entries away from the trace.

The preparation time includes the numerical intact solve, geometry, exact residual assembly, direct exterior force lifts and both stored Gram matrices. The online time includes creating the changed patch and computing its certified four-output interval with tree minimization. The comparison column uses the [binary64 banded reference](../editbounds/reference.py) with a cached stiffness assembly, a hole downdate, full refactorization and element stress evaluation. It returns floating-point values and offers no proof.

Each timing is the median of three runs on one pinned logical processor. Per-edit times are means over six deletions in each run. The method order alternated, and the whole experiment ran at lower scheduling priority while other calculations were in progress. Reference checks and scoring were outside the timers. The measurements illustrate this machine and these inputs.

| Beam length | Exterior tetrahedra | Free DOFs | Preparation ms | Certified ms/edit | Banded ms/edit | Median relative width |
|---:|---:|---:|---:|---:|---:|---:|
| 4 | 90 | 108 | 155.57 | 9.96 | 0.41 | 1.697% |
| 8 | 186 | 216 | 306.04 | 10.06 | 0.51 | 1.343% |
| 16 | 378 | 432 | 599.03 | 8.85 | 0.54 | 0.569% |
| 32 | 762 | 864 | 1,250.63 | 10.62 | 0.92 | 0.234% |
| 64 | 1,530 | 1,728 | 2,337.79 | 9.29 | 1.51 | 0.103% |

All 30 exact full-model references were enclosed. The endpoints repeated identically on all three runs. Relative width means \((\mathrm{hi}-\mathrm{lo})/C\) for compliance. Increasing the exterior cell count by a factor of 17 left the certified time near 10 ms per edit, with a substantial preparation cost. The full binary64 solve was faster on every beam. The entire experiment including reference solves consumed 117.14 CPU seconds and reached 313,656 KiB peak resident memory.

The class retains an exterior label set for consistency checks. All five lengths stored 1,094 rational entries, counting the full symmetric matrices and the trial and trace data. The storage for those numbers increased from 95,139 to 102,596 bits summed over absolute numerators and denominators, excluding object overhead. The label set still scales with the exterior. These counts exclude temporary setup arrays.

Use `.venv/bin/python -m tet_balance.scaling --check` to verify the archived checksums, exact comparisons and summaries. Run `.venv/bin/python -m tet_balance.scaling --root tet_balance/repeat` with a fresh directory to rerun all timings and the full rational solves. The [summary](scale_data/summary.json) lists the per-length files with exact outputs, interval endpoints and raw times.

