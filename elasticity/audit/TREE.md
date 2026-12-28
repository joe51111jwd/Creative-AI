# Independent checks of face transfers and cyclic compatibility

[The model](tree_check.py) reconstructs the full rational P1 stiffness and stress maps from signed face normals using [the separate element oracle](oracle.py). It compares exact rank on the free rows with the support test in [tet_balance](../tet_balance/README.md). For a singular matrix a nonpivot column gives a null relation with coefficient one on that column. A unit force there does nonzero work on the null motion. Both the direct tree lift and the completed solver must refuse it.

For compatible loads the check chooses a rational field \(u\) respecting every scalar constraint, forms \(f=Ku\) and perturbs the prescribed rows. This gives a known solution even on a floating assembly where displacements are nonunique. The ligament case uses a full solve for the actual loading in [the free-apex example](BRIDGE_APPENDIX.md). All work comparisons are rational.

| Family | Systems | Stable | Singular | Independent exact work comparisons |
|:--|--:|--:|--:|--:|
| Every scalar-support mask on a sheared tetrahedron | 4,096 | 2,343 | 1,753 | 4,230 |
| 31 face-connected subsets of one six-tetrahedron cube, six support patterns | 186 | 93 | 93 | 372 |
| Four tetrahedra around an interior vertex with height down to \(2^{-120}\) | 48 | 24 | 24 | 96 |
| Before and after deleting a distant support, three lengths and heights | 6 | 6 | 0 | 12 |
| **Total** | **4,336** | **2,466** | **1,870** | **4,710** |

The split family has \(3\lambda+2\mu=3\cdot 2^{-2e}\) for \(e=2,48,120\), with power-of-two modulus contrasts within each mesh. The 32 disconnected cube masks were refused separately. Both solvers refused all 1,870 incompatible test loads, giving 3,740 refusals. A global output box was also refused on each singular assembly. On compatible rows the completed cost equaled the known work in every case.

[Detailed counts](tree.json) include 2,244 independent checks of the local forces, stresses, energies and support reactions. The completed field must satisfy every free equation and reproduce the cell stresses. In 374 pairs of loads, both successive \(2\times2\) Gram differences were positive semidefinite by diagonal entries and determinant. All 549 returned boxes from the stable cases selected for output tests contained compliance, the signed observation and the regularized stress norm. The exact completion upper endpoint for work equaled the reference. These counts include nested tests of the same systems.

## Reusing a routed exterior

[The second test](routed_check.py) changes a sheared two-cube mesh over the 13 face-connected subsets on the right retaining the full four-node trace. It uses three exterior support patterns, changes local coordinates, loads and observation weights, and compares explicit trial fields with a Dirichlet extension. Every exterior trial has a nonzero residual away from the shared nodes. The primal trials contain exact copies of rounded binary64 numbers.

The reference solves all three load cases on the combined mesh. It computes each required wrench \(\theta\) about the transfer triangle centroid by moments of the independently assembled forces. For the \(6\times9\) force-to-wrench matrix \(W\), it reconstructs the minimum Euclidean norm transfer \(W^\top(WW^\top)^{-1}\theta\). The patch residual after transfer must have zero force and torque. The test assembles the cost Gram and fourth moment from the actual per-element fields and checks them against the packed online result. For direct and tree-optimized exterior lifts it calls the public single-load solver again, so this part checks superposition and packing. For exact exterior lifts it directly solves the exterior stiffness system.

[Results](routed.json) cover 39 global models including 26 whose patch alone was singular. All 234 enclosures contained the three linear outputs and the regularized stress. The run checked 702 wrenches, all 2,106 entries of the reported cost matrices, 3,276 principal minors across the actual error Grams and their gaps to the lifted Grams, and 117 independent Dirichlet extensions. The stress comparisons use fourth powers of nonnegative rational endpoints. No floating tolerance enters these comparisons.

## Reproduction

~~~bash
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 .venv/bin/python -m audit.tree_check
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 .venv/bin/python -m audit.routed_check
~~~

Both scripts offer a smaller pilot with the --pilot flag. The finite tests do not verify all meshes, the implementations or complexity bounds formally.

## Stopping a cycle iteration early

[The prefix audit](prefix_check.py) compared partial force corrections with exact full-system displacements on 495 unit-tetrahedron support patterns, 16 cube cases and 18 cases with an interior subdivision. The support patterns cover all choices of eight prescribed scalar coordinates. Selected thin cells reach height \(2^{-80}\) and use Lamé constants near the positive-bulk limit.

[The results](prefix_check.json) include 1,058 load sequences. Of these 1,034 reached the exact solution and 24 used the requested two-step limit. Every one of the 3,420 lifts passed an independent force, stress, cost and reaction check. All 2,362 scalar updates strictly decreased the cost. The check compared 4,526 pairs of iterations for the exact energy orthogonality of a correction to the later witness. For two loads and any tested choice of stopping times, the lifted Gram matrix minus the true compliance Gram matrix was positive semidefinite in all 6,184 comparisons.

There is a distinction when reusing the two witnesses for future load combinations. **Separate scalar cost improvements need not improve every combined bound.** In 70 of the 1,131 simultaneous updates the change in the two-load Gram matrix was indefinite.

For an exact example use the tetrahedron \(0,e_1,e_2,e_3\), \(\lambda=\mu=1\). Leave four scalar coordinates free, with node 0 the origin and nodes \(1,2,3\) the corresponding unit vectors. The free coordinates are \((0,z),(2,x),(2,y),(3,x)\). Apply loads \(a\) at \((3,x)\) and \(b\) at \((0,z)\). The three columns of \(Z\) are the resultant nodal forces at nodes 1 through 3, including supported reactions. The origin carries minus the column sum. Torque balance makes \(Z\) symmetric, so

\[
 Z=\begin{pmatrix}x&0&a\\0&0&-t\\a&-t&t-a-b\end{pmatrix}.
\]

Stress equals \(6Z\). The complementary energy is \(3Z:Z-\tfrac35(\operatorname{tr}Z)^2\). Minimizing the squared norm of supported reactions gives \(x=-a/2,\ t=(a+b)/4\). A first conjugate-gradient correction in these two mode coordinates minimizes energy along the negative gradient. Exact minimization over the plane gives \(x=-2(a+b)/11,\ t=3(a+b)/11\).

Let \(H_i\) be the Gram of the witnesses after \(i\) steps, each computed separately for the two unit loads. [Direct rational computation](prefix_tie.py) gives

\[
 H_0-H_1=
 \begin{pmatrix}15/64&-33/256\\-33/256&39/640\end{pmatrix},
 \qquad \det(H_0-H_1)=-153/65536.
\]

For \((a,b)=(1,2)\), the combined cost increases from \(831/40\) to \(333/16\), a rise of \(3/80\). Running a dedicated first step on the combined load lowers its cost to \(78273/3776\). All costs still dominate the true work \(228/11\). [The exact numbers](prefix_tie.json) can be checked using only Python's standard library. The broader prefix audit also recovers the analytic forces and costs at each of these nine stages from the implementation.

~~~bash
python -S -m audit.prefix_tie
.venv/bin/python -m audit.prefix_check
~~~
