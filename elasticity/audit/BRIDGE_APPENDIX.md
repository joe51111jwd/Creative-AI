# A local deletion can expose an arbitrarily weak hidden connection

These two supported, conforming P1 examples give an information limit. The deleted element, support pattern, load, and **entire old nodal displacement and element stress arrays** are identical across every member of each family. Yet after deleting that element, the point displacement and compliance have no finite uniform upper bound. In the second family the regularized fourth norm of von Mises stress has no finite upper bound either.

The examples vary hidden material parameters, and the second also varies one hidden interior coordinate. An algorithm with the complete assembly, an exterior response operator or equivalent stability information can distinguish the members.

## Three tetrahedra

Use the six nodes below.

| Node | Coordinates | Free displacement |
|:--|:--|:--|
| O | (0, 0, 0) | none |
| D | (0, 0, 1) | none |
| A | (1, 0, 0) | \(u_y=x\) |
| B | (0, 1, 0) | \(u_x=-y\) |
| L | (0, −1, 0) | none |
| R | (−1, 0, 0) | none |

Prescribe zero on every other component. Apply unit force in \(+y\) at A and unit force in \(-x\) at B. The load work is \(x+y\). The tetrahedra OADL, OABD, OBDR have \(\lambda=\mu\) equal to \(6,6k,6\), respectively, with \(k>0\). Each has volume \(1/6\). They meet on full triangular faces. Their only nonzero engineering strains are the \(xy\) shears \(x,x-y,-y\). The quadratic work \(u^TKu\) is

\[
x^2+k(x-y)^2+y^2.
\]

The old solution is \(x=y=1\) for every \(k>0\), with the hidden tetrahedron in rigid rotation. Its stress is zero. The two outer shear stresses are \(+6\) and \(-6\).

Remove OADL and retire the unloaded vertex L. The remaining quadratic work \(k(x-y)^2+y^2\) is positive definite for every \(k>0\). The equations and solution are

\[
 k(x-y)=1,\qquad y-k(x-y)=1,\qquad
 y=2,\qquad x=2+1/k,\qquad C=4+1/k .
\]

This realizes the algebraic bridge in [Limits.lean](../LocalEdit/Limits.lean) with actual three-dimensional elements. In this first family the new shear stress on the hidden element is 6, independent of \(k\).

## A hidden thin tetrahedron makes stress diverge

Keep both outer elements. Subdivide OABD into four tetrahedra by joining an interior vertex \(E=(1/4,1/4,h)\) to each boundary face, with \(0<h<1/2\). All three components at E are free. Take \(\lambda=\mu=6\) on OABE and \(6h\) on each other inner tetrahedron.

For any \(x,y\) use the affine field \(u(X,Y,Z)=(-yY,xX,0)\) on the original OABD. Its \(xy\) engineering shear is \(x-y\), and all other strains vanish. This displacement is stationary in the three free components at E. Indeed, on OABE the shape gradient of E is \((0,0,1/h)\), so its stress annihilates that gradient. The volume-weighted sum of the four shape gradients is zero, because the shape function vanishes on the outer boundary. The other three elements have equal stresses, hence their forces at E sum to zero as well. The E-only subproblem is positive definite since an affine rigid motion vanishing on a face is zero.

The thin element has volume \(h/6\) and the other three together have volume \((1-h)/6\). Consequently eliminating E gives the same hidden work \(k(x-y)^2\) with

\[
 k=h+h(1-h)=2h-h^2.
\]

At the old solution the added displacement is \(u(E)=(-1/4,1/4,0)\) for every \(h\). Every inner stress remains zero. After deletion of OADL the same solution formula gives \(x-y=1/k\). On OABE the physical shear is \(6/k\). Therefore the smooth stress used in these tests satisfies

\[
 \left(\epsilon^4+\sum_t \sigma_{\mathrm{VM},t}^4\right)^{1/4}
 \ \ge\ \frac{6\sqrt{3}}{2h-h^2}
 \ \ge\ \frac{3\sqrt{3}}{h}.
\]

Every positive \(h\) in the family is a nonsingular post-edit model. This is a loss of uniform control even with a well-defined unique solution at each fixed parameter.

## Reproduction

[The independent check](bridge.py) assembles both basis motions, checks every stress component and free equilibrium row, and compares 28 complete rational solves with the formulas. It also tests exterior condensation and Green updates with three stress evaluation choices at both 160 bits and higher precision. At 160 bits 12 of 56 method and parameter combinations refused certification. All 56 higher-precision combinations resolved. Every returned box contained the exact outputs. The two parameter sequences go from \(2^{-2}\) to \(2^{-240}\). See [the recorded cases](bridge.json).

~~~bash
.venv/bin/python -m audit.bridge
~~~

## Hiding the connection beyond any fixed neighborhood

The immediate constructions place the hidden element next to the removed one. The following modification puts it arbitrarily far away, even in the graph that declares two tetrahedra adjacent whenever they share a single vertex.

Keep O, D, A, B, R, the four inner tetrahedra around E, and the right tether OBDR of the second family. Let \(m\ge1\) be an integer. Introduce

\[
 O_j=(0,0,-j),\qquad A_j=(1,0,-j),\qquad T_j=(0,-1,-j),
 \qquad 0\le j\le m,
\]

identifying \(O_0=O, A_0=A\). Fix O nodes completely. At every A node release only the \(y\) component \(a_j\), at every T node only the \(x\) component \(t_j\). Use the connector OADT₀. For each \(j=1,\ldots,m\), triangulate the prism between sections \(j\) and \(j-1\) with the following three tetrahedra.

\[
 (O_j,A_j,T_j,O_{j-1}),\qquad
 (A_j,T_j,O_{j-1},A_{j-1}),\qquad
 (T_j,O_{j-1},A_{j-1},T_{j-1}).
\]

These prisms fill the region between the two end triangles without overlap. Their top face meets OADT₀ on OAT₀, and OADT₀ meets the hidden region on OAD. Use the new left tether \((O_m,A_m,O_{m-1},L)\) with fixed \(L=(0,1,-m)\). It shares a boundary face with the bottom prism. All of these new elements have \(\lambda=\mu=6\). Apply the positive load at \(A_m\) instead of A. Keep the negative load at B.

Write \(z=a_m\), \(x=a_0\), and as before let \(-y\) be the released displacement at B. On the connector the quadratic work is \((a_0-t_0)^2\). The three tetrahedra of prism \(j\) contribute

\[
 (a_j-t_j)^2,\qquad
 4(a_{j-1}-a_j)^2+(a_{j-1}-t_j)^2,\qquad
 (a_{j-1}-t_{j-1})^2+(t_{j-1}-t_j)^2 .
\]

For example, on the middle tetrahedron the engineering strains are \(\gamma_{xy}=a_{j-1}-t_j\), \(\gamma_{yz}=a_{j-1}-a_j\), \(\epsilon_{yy}=-\gamma_{yz}\), with everything else zero. These formulas follow directly by interpolating the three components affinely.

The sum is a connected network of positive weighted squares of differences. Its kernel consists precisely of the common rotation with all \(a_j=t_j\) equal. Minimizing over the internal scalars therefore gives \(c_m(z-x)^2\) for some finite \(c_m>0\), independent of \(h\). The original reduced work and load work are

\[
 z^2+c_m(z-x)^2+k(x-y)^2+y^2,\qquad z+y.
\]

The original solution is \(z=x=y=1\), with the same rigid rotation everywhere inside the network. This fixes the full old displacement and stress arrays independently of \(h\), including the three components at E. Delete the new left tether. The equations give

\[
 c_m(z-x)=1,\quad k(x-y)=1,\quad y=2,
 \quad z=2+1/k+1/c_m,\quad C=4+1/k+1/c_m.
\]

The lower bound \(3\sqrt{3}/h\) for smooth stress is unchanged. The nearest parameter-dependent tetrahedron is exactly \(m\) graph edges away from the deletion. A path using the O nodes attains this distance. Any path from the deletion must rise from height at most \(1-m\) to 0 via elements spanning at most one unit. The Euclidean separation is at least \(m-1\) as well.

For any fixed inspection radius, choose \(m\) larger than that radius plus one. The inspected mesh and all old displacements and stresses, even outside the inspection region, then agree across the family. No finite common upper bound follows from those data alone. A precomputed response encoding the hidden region can still distinguish the models.

[The ladder and full P1 check](buffer.py) verified all scalar displacements, compliance and regularized fourth moments in 36 exact solves, with \(m=1,2,4,9,16,32\) and \(h=2^{-2},2^{-12},2^{-80}\). It checked graph distances directly and all 90 exterior, Green and projected Green output boxes. [Recorded results](buffer.json) include exact buffer compliances \(1/c_m\).

~~~bash
.venv/bin/python -m audit.buffer
~~~

## Three further constant-material checks

The [main example](BRIDGE.md) changes one free apex height. For independent checks, [uniform.py](uniform.py) evaluates three variants. In all three, omit AETG and G. Use the same notation, prism stack, cell order and left load, with \(\lambda=\mu=6\) on every element.

- In the free-apex variant, make no other change. Then \(w(h)=h\), the transverse terms force \(e=0\), and \(\sigma_{\mathrm{VM},\mathrm{OABE}}=6\sqrt3/h\) after deletion. The total volume depends on \(h\).
- In the other two variants, add fixed \(D=(0,0,1)\), restrain all three components of E, and replace OAET by EADT and OAET in that order. The original full tetrahedron OADT is split along OD. Both elements have the same engineering shear, and their volumes are \((1-h)/6\) and \(h/6\). Their combined contribution to \(u^TKu\) is exactly \((x-t_0)^2\). Thus the effective buffer coefficient \(c_m\) is independent of \(h\).
- The single-coordinate variant otherwise keeps the main construction. All old reactions are unchanged, although the support at E now has a varying position.
- For the two-coordinate variant fix R completely, replace OBRK with EBJR using fixed \(J=(-1/2,0,1-h/2)\), and apply the negative unit load to \(B_x\). The elements OBER and EBJR have six times volume \(h,1-h\) and the same \(xy\) engineering shear \(-y\). Their sum gives work \(y^2\), with \(C=4+1/h+1/c_m\) after deletion. In this variant the old support reactions may reveal the geometry. Only applied loads, stresses and displacements agree globally across the family.

For each pair of cells the test discards disjoint coordinate ranges or intersects the eight supporting half-spaces with integer arithmetic. It enumerates triples of independent boundary planes and checks that the resulting feasible vertices are exactly the common labeled vertices. Any nonempty bounded intersection of polyhedra has vertices and is their convex hull. It also tests face connectivity before and after deletion. For all three variants the code keeps node labels, support masks, load DOFs and cell order unchanged as the parameter varies.

[Results](uniform.json) cover 65,619 cell pairs, 108 full rational solves and 270 enclosures across the three variants.

~~~bash
.venv/bin/python -m audit.uniform
~~~
