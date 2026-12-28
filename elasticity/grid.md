# From a tetrahedron to a checked design decision

The most self-contained example is [the walk of 1,024 single edits](results/tiny.md). For this example Lean starts with the unit cube, deletion codes, the force, proposed displacement vectors and candidate output intervals. **No matrix, stability constant, reference answer or solver accuracy is trusted as a hypothesis of the final theorem.** The check includes support, equilibrium, stress, distinctness, the type of edit, constrained selection and a change of winner as a displacement limit varies.

The larger [9,216-cut application](results/one-hole.md) uses the same grid proof. Its theorem still has a data hypothesis. A separate [integer audit](audit/GRID_TRIALS.md) checks that hypothesis numerically.

## What the grid means

Take $n\times p\times q$ unit cubes, with $n,p,q>0$. Clamp all three coordinates on $x=0$. Use Lamé parameters $\lambda=\mu=1$, no initial strain and conforming first-order displacement fields. Start at the low corner of a cube, then step in each coordinate direction once. The six permutations xyz, xzy, yxz, yzx, zxy, zyx give the four vertices of each of six tetrahedra. Per cube, retain all of them or omit any **one**.

[Affine](certificates/Affine.lean) proves the following for these six paths. The edge matrices have determinant $+1$ or $-1$ and volume $1/6$. Given any four nodal vectors, there is a unique interpolating affine field. Its gradient in each coordinate direction equals the displacement difference on the corresponding step. The matrix of the three normal and three engineering shear strains equals the [stored table](LocalEdit/CubeData.lean). Consequently the table has a geometric interpretation independent of the solver. The proof uses scalar triple products for volume. Interpreting the cube partition as a physical model and assigning boundary conditions remain modeling choices.

[BeamGrid](certificates/BeamGrid.lean) numbers the free coordinates $(x,y,z,a)$ by
$$
 3\big((x-1)(p+1)(q+1)+y(q+1)+z\big)+a,\qquad a=0,1,2 .
$$
The clamp reads as zero. A deleted path has a zero strain map and contributes zero to work and stress. With $B_e$ the resulting strain matrices and $H$ the engineering elasticity matrix, the grid definitions imply
$$
 K=\sum_e B_e^\top H B_e/6,\qquad
 E(v)=v^\top Kv,\qquad
 S(v)=\left(10^{-12}+\sum_e\operatorname{VM}(H B_ev)^4\right)^{1/4}.
$$
We use the sum of the **unweighted** fourth powers over the entire active body. Mesh density, deleted samples and units therefore matter. This smooth quantity is an upper surrogate for the largest sample. It is not a continuum stress bound.

## A stability bound with sharp length dependence

For **every** supported grid in this family the following holds, with no dependence on $p,q$.
$$
 \boxed{\ \max_j |v_j|\ \le\ (9+12n)\sqrt{n}\,\sqrt{E(v)}\ } .
$$
In fact the inequality also proves support. A field in the kernel has zero energy and hence every component vanishes. Positive semidefiniteness then gives positive definiteness and a unique equilibrium for every load. No eigenvalue estimate from a numerical solver is needed.

1. For one cube with retained energy $E_c$, the [element comparison](LocalEdit/CubeOrder.lean) bounds its intact energy at the same nodal values by $(6+3\sqrt2)E_c\le 11 E_c$. Thus any intact path has density at most $66E_c$, including a path through a missing tetrahedron.
2. Every axial edge lies on a path. Its normal difference $\Delta_x v_x$ contributes at least $2(\Delta_x v_x)^2$ to that path's density. For $a=y,z$ the engineering shear contributes $(\Delta_x v_a+\Delta_a v_x)^2$, using the two steps of that path. [CubeNorm](certificates/CubeNorm.lean) checks the selected rows and proves $|\Delta_x v_x|\le 6\sqrt{E_c}$ and $|\Delta_x v_a+\Delta_a v_x|\le9\sqrt{E_c}$.
3. Sum from the clamp to a node along a row of cubes. Even on a corner there is such a row. Cauchy-Schwarz gives $\sum_{\rm row}\sqrt{E_c}\le\sqrt{nE(v)}$, so every axial nodal value has magnitude at most $L=6\sqrt{n E(v)}$. The cross difference uses two nodal values, hence $|\Delta_x v_a|\le9\sqrt{E_c}+2L$. Summing once more gives $9\sqrt{n E(v)}+2nL$ for a transverse component. [Rows](certificates/Rows.lean) and [Stability](certificates/Stability.lean) prove this reasoning for arbitrary masks, including holes in every cube.

To see the limitation, take the intact $n\times1\times1$ beam. Set the nodal displacement to $((1/2-y)x,x^2/2,0)$ and use its P1 interpolant. The normal strain on a path is $\pm1/2$ in the axial direction. The engineering shear in the xy plane is $\pm1/2$, and the remaining strains vanish. The density is 1, so the energy is exactly $n$. A transverse tip value is $n^2/2$. Thus any constant covering these fields must be at least $n\sqrt n/2$. [Bending](certificates/Bending.lean) checks the concrete fields, inter-cube traces, energy and the lower bound for every $n>0$. It proves that even an eventual bound $C n^\alpha$ with fixed $C$ requires $\alpha\ge3/2$. The prefactor of our upper bound can still improve.

The same phenomenon persists for larger cross sections. Use $((p/2-y)x,x^2/2,0)$. Within a cube starting at $y=j$, the axial strain is $p/2-j$ on three paths and $p/2-j-1$ on three paths. The xy engineering shear still has magnitude $1/2$, with the other shears zero. The mean density over the cross section is therefore
$$
 \frac{3}{2p}\sum_{j=0}^{p-1}\left[(p/2-j)^2+(p/2-j-1)^2\right]+\frac14
   =\frac{p^2+3}{4}.
$$
In particular the energy is $7n$ for a $2\times2$ cross section, the smallest allowed by the example Python mesh. [Lower](geometry/Lower.lean) proves this last value directly for the assembled stiffness. A unit force at the transverse tip consequently produces displacement at least $n^3/28$. For the best residual-to-point constant and a way to choose new probes after preparation, see [the inverse diagonal](diagonal.md). This argument concerns fixed unit cubes on increasingly long beams.

### What this changes in a residual certificate

For any trial $w$ let $\rho=\|f-Kw\|_1$. With $C$ a valid constant and $e=u-w$,
$$
 E(e)=e^\top(f-Kw)\le C\sqrt{E(e)}\,\rho.
$$
Therefore $\|e\|_\infty\le C^2\rho$, $|f^\top e|\le\|f\|_1 C^2\rho$ and $|S(u)-S(w)|\le 25 C\rho$ by the [stress estimate](validation.md#2-full-system-reference-independent-of-condensation). This proves a simultaneous error bound without a hypothesis about how the trial was calculated.

For $n=32$ we can use $393\sqrt{32}<2224$ on this grid. The original [reference runs](results/references.md) used $122{,}305{,}904{,}640$ for the perforated $32\times8\times6$ beam. At the same residual, substituting 2224 reduces the certified linear radii by over $3\times10^{15}$ and the stress radius by over $5\times10^7$. **The original timings and widths use the original constants.** This sharper calculation concerns residual certification. It does not remove the uncertainty of using local equilibrium repair or automatically apply to arbitrary caps.

## The small walk has no remaining trial hypothesis

The grid is $2\times2\times2$ with 54 free components. Number the eight cubes in lexicographic xyz order. A code 0 through 5 omits one path. Code 6 retains all six. The force is $(4,2,-5)/20$ at $(2,2,2)$. The readings are z at $(2,0,0)$ and y at $(1,2,0)$.

* [LocalInt](certificates/LocalInt.lean), [GridIndex](certificates/GridIndex.lean) and [GridAssembly](certificates/GridAssembly.lean) prove that integer force and moment calculations give exactly the action of $K$ and the stated stress aggregate. For integer $x$ and $d>0$, assemble $P=6Kx$ and $M=\sum(2\operatorname{VM}^2(HB_ex))^2$. Then $K(x/d)=P/(6d)$ and $S(x/d)^4=10^{-12}+M/(4d^4)$.
* [GridEvidence](certificates/GridEvidence.lean) accepts a proposed field only when every free component satisfies $20P_i=6d\,b_i$ for $b=20f$. Support identifies the field with the **unique** equilibrium. Rational cross-products and fourth powers check all recorded centers and endpoints. Each record has four rows, for two methods and their outward binary64 displays expressed as rationals. Lean checks those numeric endpoints. The choice of how Python encodes them as bits is separate.
* [Walk](certificates/Walk.lean) checks each transition starting from the intact body. Exactly one cube changes and one of its two codes must be 6. A proposed decoder applied to the 1,025 successive keys has to produce $0,1,\ldots,1024$. Equal masks would give equal decoded positions. This proves distinctness without trusting a hash. It proves no claim about the quality of the random generator.
* [The generator](scripts/walk_proofs.py) produces proof sources from [the data](results/tiny.jsonl.gz). The proofs use `decide +kernel`. The final `BeamCert.Walk.Run.walk1024` covers all 1,024 records. A separate negative test proves rejection of eight mutations of the first record. These include changing a displacement coordinate, a deletion code, a denominator, a stress center and one bound in each of the four rows.
* [Rule](search/Rule.lean) and [Switch](search/Switch.lean) formalize the two decision rules. [Verdict](search/Verdict.lean) instantiates them. `verified_minimum` proves the complete walk and strict minimization over its qualifying states. `limit_change` proves two ranges of the displacement limit, including equality at the switch. With additional full measurements, [Frontier](search/Frontier.lean) and [Full](search/Full.lean) extend the result to **all** real limits, finding the third winner and the infeasibility threshold. See the [decision and timings](results/tiny.md#choosing-a-design).

Lean verifies the *returned values* of the Python procedures on this walk. The step-by-step execution of Python and the timing measurements remain outside the theorem. Kernel verification intentionally does much more work than online screening.

## The large beam still has a trial hypothesis

[LargeBeam](certificates/LargeBeam.lean) specifies the $32\times8\times6$ body, its force and probes, all 9,216 single cuts and the winning location. [BeamRecords](certificates/BeamRecords.lean) and [CutResult](certificates/CutResult.lean) combine the stability theorem and the integer selection checks with the original conservative residual radii. `BeamCert.Large.ranked` concludes that all cuts satisfy both limits and that 8889 uniquely minimizes smooth stress, **given five trial identities per cut**. For a trial $w$ they are $\|f-Kw\|_1$, $f^\top w$, the two signed readings and the regularized stress moment, with the moment equality stated after rooting. The theorem does not assume the exact solutions, their measured values or an ordering of them.

The [audit](audit/GRID_TRIALS.md) regenerated every trial with the original proposal solver. A separate C++/GMP implementation used the path gradients and exact nodal force balance to recompute the five quantities. All **46,080** exact comparisons agreed with the records used by Lean. The audit is computational evidence for the remaining premise. Only the smaller walk includes every displacement and equilibrium check inside the kernel.

[Reproduce the checks](REPRODUCE.md) · [General proof guide](LEAN.md) · [Report](report.md)
