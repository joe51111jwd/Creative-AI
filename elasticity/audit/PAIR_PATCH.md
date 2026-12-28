# A primal and adjoint patch pair for one deletion

**The proposed first-variation bound holds with a discontinuous midpoint.** The Neumann fields can be free on the patch boundary. The two comparison fields must extend by zero to admissible global displacements. With approximate Neumann solves, evaluate the gradient again at the midpoint actually used and include both residual allowances below.

## Setup

Use the [Taylor notation](../taylor.md), now with one patch and an exterior. Let $R,R_E$ restrict global free displacements to their element coordinates, inserting any prescribed zeros. Write
$$
 K=R^\top P R+R_E^\top E R_E,\qquad K_0=K+R^\top D R ,
$$
where $P$ is the surviving patch stiffness and $D$ the deleted stiffness. All local matrices are symmetric positive semidefinite and both totals are supported. With unchanged load $f$, set $K_0v=f,\ Ku=f,\ e=u-v,\ b=DRv$. Thus $Ke=R^\top b$. Write $\|x\|_P^2=x^\top Px$, allowing a kernel.

Let $S$ consist of patch displacements $s$ with an admissible extension $\hat s$ satisfying $R\hat s=s,\ R_E\hat s=0$. In particular they must vanish on the interface to the exterior and respect essential restraints. Testing equilibrium gives
$$
 s^\top PRe=s^\top b\qquad(s\in S).
$$
Let $g^0,g_E^0$ be the patch and exterior gradients of one quarter of the intact fourth moment at $v$. Use the intact adjoint $K_0y=R^\top g^0+R_E^\top g_E^0$, and write $c=g^0-DRy$.

## The exact identity

Take any $d,w_D\in S$. Solve $Pn=b$, put $a=(d+n)/2$, and use midpoint $m=(Rv+a,R_Ev)$. Its error is the broken field $\delta=(Re-a,R_Ee)$. The current patch gradient $g_m$ uses only surviving samples at $Rv+a$. Set $h=g_m-c$ and solve $Pw_N=h$. Both equations require compatible right-hand sides. Below, the single-deletion geometry guarantees this even for a free patch.

The two tests $(Re)^\top Pn=\|e\|_K^2$ and $(Re)^\top Pd=b^\top d$ imply
$$
 \|\delta\|_{P\oplus E}^2=\|e\|_K^2-2(Re)^\top Pa+\|a\|_P^2
 =\|a\|_P^2-b^\top d=\tfrac14\|n-d\|_P^2 .
$$
For **any** shift $a$, including an approximate one, the quarter-moment variation satisfies
$$
\begin{aligned}
 T&=g_m^\top(Re-a)+(g_E^0)^\top R_Ee\\
  &=y^\top Ke-c^\top a+h^\top(Re-a)\\
  &=C_g+(w_N-w_D)^\top P(Re-a),\\
 C_g&=(Ry)^\top b-c^\top a+w_D^\top(b-Pa).
\end{aligned}
$$
Here $R^\top c+R_E^\top g_E^0=Ky$. The final step tests only $w_D$ by zero extension. It never treats the shifted patch as a global displacement. Consequently the exact midpoint gives
$$
 |T-C_g|\le\tfrac12\|n-d\|_P\ \|w_N-w_D\|_P .
$$
Choosing both comparison fields zero recovers the single-cube Taylor center.

For $C_A=f^\top v$ and $C_B=f^\top u$, the same patch gives a work bracket of width $\|n-d\|_P^2$. Indeed
$$
 2b^\top d-\|d\|_P^2\le
 C_B-C_A-(Rv)^\top b=\|e\|_K^2
 \le\|n\|_P^2 .
$$
The left inequality expands $\|e-\hat d\|_K^2\ge0$. The right follows by Cauchy from $\|e\|_K^2=n^\top PRe$.

## Approximate Neumann solves

Let $\tilde n$ be an available trial, $r=b-P\tilde n$ and $\|n-\tilde n\|_P\le\rho$. Use $\tilde a=(d+\tilde n)/2$ in the midpoint, the center and $h$. Define
$$
 H^+=\|\tilde n-d\|_P^2+2r^\top(\tilde n-d)+\rho^2,\qquad
 R_e=(\sqrt{H^+}+\rho)/2 .
$$
Expansion gives $\|n-d\|_P^2\le H^+$. Thus one can add $H^+$ to the work floor for a certified ceiling. The midpoint moved by at most $\rho/2$ in broken energy norm, so $\|\tilde\delta\|_{P\oplus E}\le R_e$. The extra $\rho/2$ is necessary in general. For example take the scalar problem with no exterior, $P=D=v=d=n=1,\ f=2,\ \tilde n=0,\ \rho=1$. Then $H^+=0$ but $\|\tilde\delta\|=1/2$.

For a trial $\tilde w$ of the Neumann problem with **this** $h$, put $s_g=h-P\tilde w$ and take $\|w_N-\tilde w\|_P\le\rho_g$. The same expansion gives
$$
 J^+=\|\tilde w-w_D\|_P^2+2s_g^\top(\tilde w-w_D)+\rho_g^2,\qquad
 |T-C_g|\le R_e\sqrt{J^+}.
$$
This requires no perturbation estimate of the derivative between two midpoint fields. For the [nonlinear remainder and supporting tangent](../taylor.md#certifying-the-nonlinear-term), use the actual midpoint moment and peak bound, $B_g=R_e\sqrt{J^+}$, and squared stress-error budget $V=c_*R_e^2$. Here $c_*=18$ for the unit beam. The intact fields still require exact values or certified enclosures.

## Optional tightening by interior directions

For any $s\in S$ with $q=s^\top Ps>0$, compute
$$
 A=s^\top(b-Pa),\qquad B=s^\top(h-Pw_D).
$$
These are the two energy inner products of $(s,0)$ with the broken error and with $(w_N-w_D,0)$. Remove their orthogonal projections before applying Cauchy. For exact or approximate shifts with the corresponding budgets this gives
$$
 \left|T-C_g-\frac{AB}{q}\right|
 \le\sqrt{\left(R_e^2-\frac{A^2}{q}\right)
           \left(J^+-\frac{B^2}{q}\right)} .
$$
The result lies in the previous interval by two-dimensional Cauchy. One can project onto all of $S$ via its Dirichlet matrix. For exact Neumann fields the Dirichlet choices $s^\top Pd=s^\top b$ and $s^\top Pw_D=s^\top h$ minimize their respective energy distances, for the given $h$, and make both projections zero. Changing $d$ changes the midpoint and thus $h$. Separate distance minimization need not minimize the final stress width.

## A free rectangular patch constant

Take a box of $n_1\times n_2\times n_3$ unit cubes with the standard six Kuhn tetrahedra, $\lambda=\mu=1$, and at most one deleted tetrahedron in the entire box. Let
$$
 D_{\rm box}^2=\sum_i n_i^2,\qquad
 L=4\left(1+\sum_i\lfloor n_i/2\rfloor\right)+1,\qquad
 C_{\rm patch}^2=24D_{\rm box}^2 L.
$$
The two Neumann allowances above can use $\rho=C_{\rm patch}\|r\|_1$ and $\rho_g=C_{\rm patch}\|s_g\|_1$. For a $3^3$ patch, $C_{\rm patch}^2=11016$, so 105 suffices.

**Geometry.** Adjacent swaps of the three directions give a six-cycle of face neighbors inside each cube. One deletion leaves a connected five-vertex path in this graph and all cube corners still belong to surviving cells. The two triangles on each common square agree across cubes. A single deleted cell can remove at most one of them. From a root tetrahedron in a central cube to a cell containing any chosen vertex, take a shortest grid route between cubes, crossing surviving triangles. Visit at most four tetrahedra in each intact cube and five in the punctured cube, with no repetitions. This gives at most $L$ tetrahedra. In particular zero strain forces a single rigid motion throughout. Both $b$ and $h$ annihilate these modes since each stiffness and stress derivative, including the removed terms, does so separately.

**Fixing the frame.** For an arbitrary nodal field $z$, denote its cell gradients by $G_j$ and their symmetric parts by $S_j$. Start on one triangle of the root cell at a vertex $x_0$. In an orthonormal frame with the first axis along an edge from $x_0$ and the second in the face, choose the skew matrix $\Omega$ whose strict lower triangle equals that of $G_0$. These entries use only the trace on that triangle. Subtract $\ell(x)=z(x_0)+\Omega(x-x_0)$. This fixes all three displacement components at the first vertex, the two transverse components at the second and the normal component at the third. The root gradient left over is upper triangular with diagonal $(S_0)_{ii}$ and upper entries $2(S_0)_{ij}$, so $\|G_0-\Omega\|_F\le\sqrt2\|S_0\|_F$.

**Propagation.** Each gradient jump across a face has rank at most one and hence $\|\Delta G_j\|_F\le\sqrt2\|S_j-S_{j-1}\|_F$. Evaluate successive affine extensions at the target vertex $x$. Their difference is $(G_j-G_{j-1})(x-x_j)$ for any point $x_j$ of their common face. Every distance is at most $D_{\rm box}$. Telescoping and then using Cauchy gives
$$
 |z(x)-\ell(x)|\le 2\sqrt2 D_{\rm box}\sum_{j\ {\rm on\ path}}\|S_j\|_F
 \le 2 D_{\rm box}\sqrt{6L}\,\|z\|_P ,
$$
because the patch energy is at least $\sum_j\|S_j\|_F^2/3$. For $Pz=r$, the work is $r^\top(z-\ell)$, at most $\|r\|_1 C_{\rm patch}\|z\|_P$. This proves the allowance, including the zero-energy case.

The free-patch proof uses complete local coordinates, including the clamped entries of the restrictions if the patch meets a support. A Neumann field may have nonzero values there. Alternatively, on a patch with one wholly clamped face use a surviving triangle of that face as the root. Then $\ell=0$, and replace $\lfloor n_i/2\rfloor$ by $n_i-1$ in the normal direction in $L$. For other partial restraints the free-patch argument should be used before deleting support coordinates. A numerical bound on a residual must enclose the exact compatible residual. Small residual size alone cannot establish compatibility.

This note gives mathematical estimates for a larger patch. It makes no timing or formal verification claim for a new implementation.

## Application to the expanding single-cut code

The [Python implementation](../editbounds/expanding.py) uses a root at the patch origin, so in this section take
$$
 L=4(1+3(s-1))+1,\qquad C_{\rm patch}^2=72s^2L
$$
for a side-$s$ cube. Larger constants are safe. If the patch starts at positive $x$, the local $x$ index of the cut cube is at least $\lfloor s/2\rfloor\ge1$ by the positioning rule. Thus the origin cube and its $000,001,011$ triangle survive. The coordinate order $z,y,x$ in the frame construction gives exactly the pinned components $xyz$ at $000$, $xy$ at $001$ and $x$ at $011$. If the patch meets the clamp, at least one triangle of the origin $x=0$ square survives. In both cases the exact and trial fields have a common gauge or clamp. Their difference has $\ell=0$ and zero entries in the constrained slots. The residual norm need only sum the remaining entries. On a free patch this conclusion uses the compatibility proof above. On a clamped patch the equations are imposed only on the unclamped slots.

With $B=2^{112}$ the proposed displacements and adjoints have denominator $B$. The stiffness integers represent $60P$ or $60D$. The primal residual has denominator $60B$ and the adjoint residual has denominator $60B^3$ because the gradient is cubic. Rounding both primal fields to **even** integer coefficients makes the midpoint exact at scale $B$. Each signed product in the sparse multiply uses a digit bounded by $2^{42}$ and a row absolute sum below $2^{17}$, so every partial sum has magnitude below $2^{59}$. Shifts and subsequent additions outside this sparse product use unbounded integers.

The code may use the simpler valid bounds $R_e=\|\tilde n-d\|_P/2+\rho$ and $\sqrt J\le\|\tilde w-w_D\|_P+\rho_g$. Both follow by the triangle inequality at the actual midpoint. The work ceiling uses
$$
 \|n\|_P^2=2b^\top\tilde n-\|\tilde n\|_P^2+\|n-\tilde n\|_P^2 .
$$
Any errors in evaluating $b$, $c$, the gradients and the moment at the nominal intact fields must still be added separately. In particular the dual residual bound uses gradient error budgets at **both** the old field and the new midpoint. The true shift is defined by the two chosen integer proposals. No accuracy assumption on the Dirichlet proposals is needed.

## Independent checks and a corrected state bug

[The replay](expanding_edges.py) uses [a separate assembler](oracle.py) based on signed face normals. The [results](expanding_edges.json) include the checked source hashes and exact rational work values. Run from the repository root.

~~~bash
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 .venv/bin/python -m audit.expanding_edges
~~~

Two direct calls to the public ledger exposed a stale-state bug in the original screen. For each row start from a fresh `obj = Expanding.prepare(Mesh(3,2,2))`. A pending cut from `set_cell` made the coarse box describe *two* cuts. Intersecting this box with a valid one-cut refinement returned a nonempty interval excluding the true one-cut work.

| Pending edit | Next call | True one-cut work | Historical returned work |
|---|---|---:|---:|
| `obj.screen.set_cell(7,0)` | `obj.bounds(40,2)` | 0.354382832032 | [0.354397268888, 0.354400297865] |
| `obj.screen.set_cell(5,1)` | `obj.bounds(29,2)` | 0.353807572218 | [0.353849597733, 0.353866779095] |

The table rounds to twelve decimals. The checks compare exact fractions. The [old expander](../results/snapshot/expanding-unguarded.py.txt) and [old search](../results/snapshot/patch-search-unguarded.py.txt) reproduce the failures, including silent removal of a pending edit in cube zero by the old full sweep. Current `coarse`, `bounds` and [`screen`](../editbounds/patch_search.py) refused nine dirty calls and preserved the pending edits. Restoration recovers the correct answers. All 72 clean sweep boxes matched. Keep the model, anchors and cached fields read-only. Give each call exclusive access to the screen.

Four beams of sizes 2×2×2, 4×3×2, 4×3×3 and 5×4×4 supplied 1,530 independently solved intact primal and adjoint entries. All were enclosed. Across 66 distinct one-cut designs the script tested 102 design and patch-size combinations. For 34 of these it repeated both the primal and adjoint trials with all zeros and then with random even integer proposals of magnitude up to $2^{221}$, keeping all prescribed zeros. Every one of the 170 raw work and stress intervals enclosed its rational reference, as did all four outputs of the 170 intersections. Smooth stress was checked by raising each nonnegative endpoint to the fourth power. Binary64 exports of the intersections were outward.

The integer tests independently applied both retained and deleted stiffnesses to signed fields on patches of sides 2, 3 and 5, including the $2^{42}$ digit boundary and magnitudes up to $2^{700}$. All 54 checks of the fourth moment, gradient, sample maximum and their perturbation allowances passed. These are finite regression checks. General validity still requires the geometric, algebraic and arithmetic hypotheses above.
