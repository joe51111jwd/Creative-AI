# Independent checks of the large residual references

**All 512 output intervals from 128 fresh full solves lay strictly inside their archived reference intervals.** This held even after tightening the archived radii with the independent stability estimate below. The [replay](large_edges.py) checks its geometric hypotheses on all 8,192 inputs. It found no unsupported configuration or inconsistent bound in the tested data.

The [earlier audit](residual_check.py) reconstructs the original refinement trials. This audit uses a different assembly, numbering, factorization, arithmetic for the residual and proof of stability. The original files contain trial summaries. The tests compare enclosures of the discrete solution and cannot recover every original trial field.

## Model and geometry

On a tetrahedron an edge \(d=p_j-p_i\) gives
\(d^\top(u_j-u_i)=d^\top\epsilon d\) for the symmetric displacement gradient \(\epsilon\). The three edges from one vertex form a basis. Their three pairwise differences determine the remaining strain entries by polarization. The assembler solves these six equations over the rationals, swapping two local vertices of every tetrahedron and using absolute volume. For \(\lambda=\mu\),

\[
 u^\top K_Tu=V\mu\{2\epsilon:\epsilon+(\operatorname{tr}\epsilon)^2\},\qquad
 \mathrm{VM}_T^2=6\mu^2\{\epsilon:\epsilon-(\operatorname{tr}\epsilon)^2/3\}.
\]

The cube paths are \(xyz,xzy,yxz,yzx,zxy,zyx\). Each omission is six times the lexicographic cube index plus the zero-based path number. At most one tetrahedron per cube is omitted. The beam solver uses \(x\) fastest inside component blocks \(z,y,x\). All three components on \(x=0\) are fixed. The corner force at \((n_x,n_y,n_z)\) is \((1/5,1/10,-1/4)\). A cap adds \((-1/2,1/10,-1)\) at its apex. The readings are \(u_z(n_x,0,0)\) and \(u_y(n_x/2,n_y,0)\).

The cap base follows the beam's end-face diagonal. The checker verifies that each fin tip lies strictly across its attachment plane from the other base corners. Fin projections lie in separate 90-degree sectors about the apex projection. Their interiors cannot overlap. Across all caps, the least added volume was \(1771/49152\), the largest added squared edge length was 2 and \(3/8\le\mu\le2\). The intact beam has volume \(1/6\) per tetrahedron and maximum squared edge length 3. These satisfy the strain and diameter assumptions of the [face-path argument](../LocalEdit/Reference.lean). The original hole treatment also needs the [intact comparison](ELEMENTS.md). The proof below avoids any face-path assumption on the punctured grid.

## A bound from one column of cubes

Let \(s^2\) be total energy. Choose a column of unit cubes with the target node on corner \(c\) of its transverse cross-section. On one cell let \(L,R\) denote the left and right faces. Define rows

\[
 D_c=u_x(R,c)-u_x(L,c),\qquad
 J_{c,d}=u_d(R,c)-u_d(L,c)+\sigma(u_x(L,c')-u_x(L,c)),
\]

where \(d=y,z\), \(c'=c+\sigma e_d\) is the neighboring corner and \(\sigma=\pm1\) points inward. These rows annihilate rigid motions. To obtain displacement at section \(m\), sum over cells \(j=1,\ldots,m\), with \(k=m-j\), the rows

\[
 p_{c,x,k}=D_c,\qquad p_{c,d,k}=J_{c,d}-\sigma k(D_{c'}-D_c).
\]

This telescopes because the clamp is zero and each axial increment enters exactly \(k\) later left-face terms.

For every \(k=0,\ldots,31\), corner, component and allowed cell matrix \(K_h\), the checker solves \(K_h b=p^\top\) with six rigid coordinates pinned. It checks all 24 equations including the six omitted from the local solve. Thus \(|pu|^2\le(pb)u^\top K_hu\). Cauchy–Schwarz across the cells, and extending the sum of nonnegative budgets to the full length, give \(|u_i|\le C_Bs\) with

\[
 C_B=\left\lceil\sqrt{\max_{c,d}\sum_{k=0}^{n_x-1}
       \max_h p_{c,d,k}K_h^\dagger p_{c,d,k}^\top}\right\rceil .
\]

The pattern maximum uses the intact cube for caps and all seven patterns for dispersed cases. For a new vertex \(p\) attached to three controlled vertices \(p_i\), let \(D\) have rows \(d_i^\top=(p-p_i)^\top\). Nonzero volume makes \(D\) invertible. If the known components at \(p_i\) are bounded by \(C_i s\), then

\[
 |d_i^\top u(p)|\le
 \{\|d_i\|_1 C_i+\|d_i\|_2^2/\sqrt{2\mu V}\}\,s .
\]

This uses the edge identity and the strain part of the energy. Apply the entrywise absolute inverse to these budgets and round upward, controlling the apex first and each fin next. The maximum \(C\) controls every coordinate. In particular zero energy forces zero displacement.

| Beam DOFs | Mesh | Intact \(C_B\) | With holes \(C_B\) | Largest \(C\) with cap |
|---:|---|---:|---:|---:|
| 1,440 | \(16\times5\times4\) | 60 | 125 | 435 |
| 6,048 | \(32\times8\times6\) | 166 | 348 | 1,179 |

## Sample and error bounds

The [sample log](large_edges.json) covers 32 distinct designs per stream. It excludes geometries and hole sets from the [previous sample](residual.json), including their repeated occurrences. Selection covers zero through four fins, one through sixteen deletions, extreme shapes, end locations and all six missing paths. Ties and remaining positions use SHA-256 order of filename and index.

Sparse SuperLU proposed corrections. At trial \(w=y/2^{384}\) the code recomputed \(\rho=\|f-Kw\|_1\) from the entire integer system with unbounded integer sums. For solution error \(e\), \(\|e\|_K^2\le\rho\|e\|_\infty\le C\rho\|e\|_K\). Thus the signed radius is \(C^2\rho\) and the work radius is \(\|f\|_1 C^2\rho\).

The stress is \((10^{-12}+\sum_T\mathrm{VM}_T^4)^{1/4}\). Since \(\mathrm{VM}_T^2\le(3\mu_T/V_T)u^\top K_Tu\), the reverse triangle inequality and the bound of the fourth norm by the second give radius \(GC\rho\), with \(G\ge\max_T\sqrt{3\mu_T/V_T}\). The largest rounded \(G\) was 12 with caps and 5 without. The code brackets the fresh fourth root on a \(2^{-448}\) grid and tests containment against the archived trial moment by fourth powers.

All 128 cases passed twice. Both trials used the new \(C,G\) first, then the [original constants](../editbounds/refine.py) \(90M^2\) and 25, with the first multiplied by 16 for nonempty hole sets. Here \(M\) counts the undeleted beam plus any cap elements. These constants dominate the new ones on every input. The table rounds maxima upward for the new trials.

| Stream | Scalar equations | Active elements | Residual one-norm | Largest linear radius | Stress radius |
|---|---:|---:|---:|---:|---:|
| Cap 1,440 | 46,362 | 61,566 | 4.89e−109 | 1.98e−103 | 2.13e−105 |
| Dispersed 1,440 | 46,080 | 61,108 | 3.69e−102 | 5.77e−98 | 2.31e−99 |
| Cap 6,048 | 193,833 | 295,043 | 2.76e−109 | 7.47e−103 | 2.95e−105 |
| Dispersed 6,048 | 193,536 | 294,586 | 7.65e−110 | 9.26e−105 | 1.34e−106 |

## Checks on all archived trials

The [arithmetic replay](large_edges_lattice.py) tests necessary conditions on the \(D=2^{288}\) grid. The two signed centers times \(D\) and the work times \(20D\) must be integers. Let \(A,S\) clear denominators in the stiffness and stress maps. For the beam use 6 and 1. For caps let \(m=256\mu\), \(\Delta\) be the absolute integer edge determinant on the 256 lattice and \(g\) the gcd of its two-by-two minors. Shape gradients are 256 times signed cofactors divided by \(\Delta\). Thus local stiffness and stress coefficients are multiples of \(mg^2/(6\cdot256^2\Delta)\) and \(mg/\Delta\), respectively. Use common multiples of the reduced denominators.

The unregularized fourth moment times \((SD)^4\) must be integral. For \(L=\operatorname{lcm}(A,20)\), \(LD\rho\) must be an integer congruent modulo \(L/A\) to some signed sum of the nonzero entries of \(LD f\). This follows because every coefficient of \(LK\) is divisible by \(L/A\). The dispersed files admit only residues \(2,4,6,8\) modulo 10. The corresponding sign condition adds no restriction for the sampled cap load moduli.

[All 8,192 records passed](large_edges_lattice.json). All 804 repeat occurrences reproduced the same trial summaries. Adding a positive semidefinite contribution can only reduce the maximum of \(2f^\top x-x^\top Kx\), including when the new vertex is unloaded. The narrow intervals strictly ordered all 6,856 successive additions and removals in the correct direction, 3,428 each way. The other 1,332 transitions changed the cap height. These checks cannot certify an unseen field by themselves.

## Replay

The [16 retained integer fields](large_edges_fields.jsonl.gz) cover 59,991 scalar equations and 89,032 stress samples. The first command checks all 128 recorded comparisons and reconstructs these 16 fields' outputs and residuals from both native and canonical rows. The other 112 records include field hashes and summaries. The third command regenerates all solves in a fresh directory. Floating proposals can differ across machines.

~~~sh
.venv/bin/python -m audit.large_edges --check
.venv/bin/python -m audit.large_edges_lattice --check
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 \
  .venv/bin/python -m audit.large_edges --generate --folder .work/large-edges-rerun
~~~

The iterator `audit.large_edges.witnesses()` yields `(rec, system, y)`. The vector uses canonical node-major \(xyz\) order. `system.canonical_system()` provides scaled integer stiffness rows, the scaled load dictionary and two observation indices. `system.canonical_stress()` gives integer rows \(xx,yy,zz,xy,yz,xz\). The respective scales are `rec["matrix_scale"]` and `rec["stress_scale"]`. The [Lean input translator](../scripts/sparse_receipts.py) consumes these rows.
