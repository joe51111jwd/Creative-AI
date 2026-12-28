# A chain with many independent hidden widths

For each \(m\ge1\), there is a family of constant-material conforming P1 meshes with \(m\) independent parameters. All members have the same old displacement, stress, load and reaction arrays, total volume, ordered connectivity and one-tetrahedron deletion. **Changing any single parameter can force all three new quantities above arbitrary finite bounds.** The quantities are compliance, axial displacement at the edited end, and the regularized fourth norm of element von Mises stresses.

The first construction has only axial unknowns. A second uses the same mesh and frees every moving vertex in all three directions, so even a list of support positions is identical across the family. In the third construction **every interior displacement component is free**. A fourth, with a different uniform material, leaves **only six scalar constraints after the edit**, all at the far end.

[The sharp estimate](SHARP.md) gives the exact leading constants as one width tends to zero. [The two-width example](NOMINAL.md) proves a deterministic linear inspection lower bound even on uniformly shape-regular meshes. It allows all support locations to be known.

## Coordinates and cell order

Let \(0<h_i<1\) for \(0\le i<m\), and set \(n=4m\). At each integer height \(j=0,\ldots,n\) put

\[
 O_j=(0,0,j),\qquad A_j=(1,0,j),\qquad T_j=(0,w_j,j).
\]

The five successive widths for group \(i\), beginning at height \(4i\), are \(1,h_i,h_i,3-2h_i,1\). Adjacent groups share their unit-width end. Add two apex vertices \(L=(0,0,-1)\) and \(R=(0,0,n+1)\).

Use \(\lambda=\mu=2\) everywhere. Prescribe every component at the apices and both transverse components on each horizontal section. Apply unit positive axial forces at \(O_0\) and \(O_n\). The first tetrahedron, to be removed, is \((O_0,T_0,A_0,L)\). For each \(j=0,\ldots,n-1\), writing a prime for the next section, append

\[
 (O,A,T,O'),\qquad (A,T,O',A'),\qquad (T,O',A',T').
\]

Finish with \((O_n,A_n,T_n,R)\). The edit retires only the unloaded apex \(L\).

The triangular layers fit even where a side is nonplanar. Take the unit reference prism \(x,y\ge0,\ x+y\le1,\ 0\le s\le1\). Its three simplices have \(x+y+s\le1\), then \(x+y+s\ge1\) with \(y+s\le1\), then \(y+s\ge1\). On the displayed ordering the nodal map preserves \(X=x\) and \(Z=j+s\), with

\[
 Y=\begin{cases}
 w_j y,&y+s\le1,\\
 w_j(1-s)+w_{j+1}(y+s-1),&y+s\ge1.
 \end{cases}
\]

This map is continuous and strictly increasing in \(y\) at fixed \(x,s\). It is injective and affine on each tetrahedron. Consecutive tetrahedra share full triangles. The signed six-volumes are \(w_j,w_j,w_{j+1}\). Each group has volume 2, and each tether has volume \(1/6\). Thus the total volumes before and after are \(2m+1/3\) and \(2m+1/6\). Each parameter changes just three vertex coordinates, and only ten tetrahedra contain one of those vertices. These ten-cell sets are pairwise disjoint.

## Identical old data and a well-defined new problem

Write \(u\) for axial displacement. With only axial unknowns the quadratic work density is \(2u_X^2+2u_Y^2+6u_Z^2\). The energy of either end tetrahedron is

\[
 u(O)^2+\tfrac13(u(A)-u(O))^2+\tfrac13(u(T)-u(O))^2.
\]

Constant axial displacement 1 on every section, with both apices fixed, balances the two loads. The interior has zero strain, stress and nodal force. The two end stresses are \(\operatorname{diag}(2,2,6)\) and its negative. All old data listed above are independent of the widths. The two tether geometries are fixed. Both before and after removal zero energy would give a single rigid motion by agreement on successive faces. The fixed apex and the transverse supports on the \(O,A\) columns force this motion to vanish.

For the second construction, keep the transverse constraints on \(O,A\) and on \(T_{4i}\) only. The moving \(T\) vertices are fully free. All support coordinates now stay fixed. The same old rigid translation still balances the loads, and the uniqueness argument is unchanged. In the axial-only model the support **labels** are invariant, but a list of transverse support locations at all \(T\) vertices would reveal the parameters.

## Compliance and point displacement

Let \(K\) be the post-deletion stiffness and let \(b\) be unit axial translation on all sections, zero at R. The remaining tether gives \(b^T K u=u(O_n)\). Testing equilibrium against \(b\) yields \(u(O_n)=2\) and \(C=u(O_0)+2\).

Let \(s_i\) be axial translation 1 at heights through \(4i+1\), then zero from \(4i+2\) onward. Its strain is supported on the single constant-width slab of volume \(h_i/2\). Hence \(s_i^T K s_i=3h_i\). The fields \(b,s_0,\ldots,s_{m-1}\) are mutually energy-orthogonal. Inserting \(v=2b+\sum_i s_i/(3h_i)\) in \(2 f^T v-v^T K v\le C\) gives

\[
 4+\sum_i \frac{1}{3h_i}\le C,\qquad
 2+\sum_i \frac{1}{3h_i}\le u(O_0).
\]

For comparison, the vertical edge in the first tetrahedron of slab \(j\) controls \(u(O_j)-u(O_{j+1})\). Its energy is at least \(\alpha w_j\) times the square of that difference, with \(\alpha=1\) in the axial case and \(\alpha=2/3\) in the second case by keeping the \(4\epsilon_{zz}^2\) term. Telescoping along the column and completing the squares in the same variational formula gives \(C\le4+\sum_{j<n}1/(\alpha w_j)\).

## Stress

Testing equilibrium with \(s_i\) gives \(-\int_{\text{slab }i}\sigma_{zz}\,dV=1\). At least one of the three tetrahedra there has \(|\sigma_{zz}|\ge2/h_i\). Axial fields have \(\sigma_{zz}=6u_Z\), \(\sigma_{\rm VM}\ge4|u_Z|\). Thus the regularized fourth norm is at least \(4/(3h_i)\).

The free-vertex construction also forces stress divergence. Each tetrahedron contains a horizontal \(O\)–\(A\) edge, hence \(\epsilon_{xx}=0\). Put \(a=\epsilon_{zz}\), \(b=\epsilon_{yy}\). Then \(\sigma_{zz}=6a+2b\) and

\[
 13\sigma_{\rm VM}^2-3\sigma_{zz}^2
 \ge 13\cdot16(a^2-ab+b^2)-3(6a+2b)^2
 =4(5a-7b)^2\ge0.
\]

In this case the fourth norm is at least \(\sqrt{12/13}/h_i\). All these estimates hold simultaneously for every group.

## Removing all interior supports

Keep only the two fixed apices and the transverse constraints at heights 0 and \(n\). These fixed positions, the old solution and all old stresses and forces are unchanged. The face-connected mesh and the remaining right supports still rule out every nonzero rigid motion. The same trial fields and the first-edge estimate with \(\alpha=2/3\) prove the compliance and point bounds unchanged.

## Only six scalar constraints after deletion

For this variant take \(\lambda=0,\ \mu=3\) throughout. These moduli have strictly positive shear and bulk stiffness. In the old model fix the two apices, \(x,y\) at \(O_n\), and \(y\) at \(A_n\). After deletion the \(L\) constraints disappear with that vertex. Every component near the edit is now free. The six remaining scalar constraints suffice. A rigid motion vanishing at \(R\) is a rotation about \(R\). Since \(O_n-R=-e_z\), the two constraints there force both transverse rotation components to vanish. The constraint at \(A_n\) kills the final rotation. Fewer than six independent scalar constraints on a three-dimensional body cannot kill all rigid motions.

The old displacement remains the unit axial translation on the chain. Tether stresses are \(\pm\operatorname{diag}(0,0,6)\). They exert only axial forces of magnitude 1 at each tether's apex and \(O\) vertex, with no additional forces on \(A,T\). Thus the loads are unchanged. For the same reason, testing with \(b\) still gives \(u(O_n)=2\). The unit axial steps still have energy \(3h_i\), and the post-deletion upper estimate holds with \(\alpha=1\), using \(6\epsilon_{zz}^2\) in the first tetrahedron of each layer and the final tether.

## Stress without interior supports

With unconstrained transverse strains, a large normal stress alone would be insufficient to prove a large von Mises stress. Compare each narrow slab with the very next slab. The next widths are \(h_i,3-2h_i\), so its volume is exactly \(1/2\). Testing with an axial step across either slab gives axial stress integral \(-1\). Their volume-weighted mean axial stresses are therefore \(-2/h_i\) and \(-2\).

Write \(h=h_i\) and \(\sigma=pI+D\) with \(p=\operatorname{tr}(\sigma)/3\), \(\operatorname{tr}D=0\). Let \(M\) be the maximum von Mises stress in these six cells. For any unit direction \(t\),

\[
 |t^T D t|=|D:(tt^T-I/3)|
 \le \lVert D\rVert_F\sqrt{2/3}
 \le 2M/3 .
\]

On a shared triangle the displacement trace is a single affine function. Its tangential derivatives coincide on the adjoining tetrahedra. Hence the tangential trace of the strain, for either unit normal \(\nu\), agrees on those cells. Inverting the isotropic constitutive law gives the trace as

\[
 \operatorname{tr}\epsilon-\nu^T\epsilon\nu
   = \frac{2p}{3\lambda+2\mu}-\frac{\nu^TD\nu}{2\mu}.
\]

Thus adjoining pressures differ by at most \(aM\), where \(a=(3\lambda+2\mu)/(3\mu)\). This estimate has no dependence on a triangle's aspect ratio.

Number the six consecutive cells 0 through 5. The weights for the two slab means are \((1,1,1)/3\) on the first three cells and \((h,h,3-2h)/3\) on the final three. Their mean indices are 1 and \(5-h\). For any first-cell index \(j\) and second-cell index \(k\), \(|p_j-p_k|\le (k-j)aM\). Averaging with the product weights bounds the pressure difference by \((4-h)aM\). Allowing \(2M/3\) for each mean axial deviator gives

\[
 2/h-2\le \big((4-h)a+4/3\big)M.
\]

For \((\lambda,\mu)=(2,2)\) this implies \(M\ge (1-h)/(4h)\). For the six-constraint case \((0,3)\) it implies \(M\ge (1-h)/(2h)\). Each bound is independent of the total chain length and all other widths. The six-cell sets for different \(i\) are disjoint, so their individual fourth-power lower bounds can be added.

## What a local inspection can miss

Suppose the observations consist of the invariant data above plus values returned from adaptively inspecting individual tetrahedra. A transcript touching fewer than \(m\) of the ten-cell sets leaves some \(h_i\) completely undetermined. Keeping the other parameters fixed and taking that \(h_i\) arbitrarily small preserves every earlier response. Any deterministic inspection rule retains its transcript and its proposed bound. The post-deletion lower bounds disprove any finite upper bound based on those observations alone. A complete geometry table, a stored global response or a known lower width bound conveys additional information. These thin cells have no uniform shape regularity.

## Exact tests

[The checker](layers.py) uses a whole-system rational solve for each geometry, before and after removal, for the first two support choices. The [record](layers.json) covers 53 geometries with 1, 2, 4 or 8 independent groups, nominal or jointly varied widths, and one-at-a-time perturbations to \(2^{-4},2^{-16},2^{-80}\). All 143,783 cell pairs were checked for conformity by height separation or enumeration of the vertices of the intersection. The 212 solves reproduced the old forces and stresses, the endpoint relation and both compliance bounds. Integrated axial force and the von Mises inequalities were checked in every slab. An additional 160 exterior and Green intervals on the smaller examples contained the exact work, point value and stress norm. The displayed scaled values in the JSON are approximate. All tests of inequalities use rational arithmetic.

~~~bash
PYTHONDONTWRITEBYTECODE=1 OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 .venv/bin/python -m audit.layers
~~~

[The second checker](layers_free.py) treats [all-free interiors](layers_free.json) and [six remaining constraints](layers_minimal.json) on the same 53 geometries. For each variant, 106 full solves and 80 interval comparisons passed. The checker verified strain continuity on 3,420 shared triangles and in all 10,260 common edge directions. It tested the integrated force in each slab, the exact pressure and deviator bounds and the weighted stress comparison on 285 successive narrow/wide slab pairs. For eight groups with \(h_7=2^{-80}\) and other widths \(1/2\), the six-constraint case had 294 free scalar coordinates, \(h_7 C\approx0.3333333\) and \(h_7\,\text{stress}\approx2.6321480\).

~~~bash
.venv/bin/python -m audit.layers_free
.venv/bin/python -m audit.layers_free --minimal
~~~

The finite tests cover four support patterns. The use of sparse scalar supports and changing widths is explicit in these examples. The independent tests and extensions here are separate from the Lean statements.
