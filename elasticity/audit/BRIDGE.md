# A distant thin connection defeats any fixed inspection radius

**After one tetrahedron is removed, the point displacement, compliance and smooth stress can exceed any three proposed finite upper bounds.** Each model uses the same positive material, has a unique solution before and after the edit, and is connected across full triangular faces.

For any fixed inspection radius, these models can agree on the entire inspected mesh, the ordered connectivity of the whole mesh, its total material volume, all supports and their positions, all applied loads, and every old nodal displacement, element stress, element nodal force and support reaction. Only the height of one distant free vertex changes. A global response or stability certificate can carry the missing information.

[A second family](LAYERS.md) has arbitrarily many independent groups of thin elements. Inspecting every group except one can leave all three outputs unbounded.

## Mesh and data

Choose an integer \(m\ge1\) and \(0<h<1/2\). Use \(\lambda=\mu=6\) throughout. Prescribe zero on every displacement component except those in the table. Write \(O,A,T\) for index zero.

| Node | Position | Free displacement |
|:---|:---|:---|
| \(O_j\), \(0\le j\le m\) | \((0,0,-j)\) | none |
| \(A_j\) | \((1,0,-j)\) | \(u_y=a_j\) |
| \(T_j\) | \((0,-1,-j)\) | \(u_x=t_j\) |
| B | \((0,1,0)\) | \(u_x=-y\) |
| R | \((-1,0,0)\) | \(u_y=-r\) |
| K | \((-1,0,-1)\) | none |
| L | \((0,1,-m)\) | none |
| E | \((0,0,h)\) | all three, denoted \(e\) |
| G | \((-1,1,2)\) | all three, denoted \(g\) |

Let \(z=a_m\), \(x=a_0\). Apply \(+1\) at \(A_m\) in the \(y\) direction and \(-1\) at R in the \(y\) direction. The load work is \(z+r\). Use this cell order.

1. The removable tetrahedron is \((O_m,A_m,O_{m-1},L)\).
2. For \(j=1,\ldots,m\), fill the triangular prism with
   \((O_j,A_j,T_j,O_{j-1})\), \((A_j,T_j,O_{j-1},A_{j-1})\), \((T_j,O_{j-1},A_{j-1},T_{j-1})\).
3. Append OAET, OABE, OBER, OBRK and AETG.

The first three elements in step 3 have base triangles OAT, OAB and OBR at height zero, with disjoint interiors. They meet across OAE and OBE. The prism stack meets OAET on OAT. OBRK lies below OBR. It intersects the stack only at O because it has \(X\le0,Y\ge0\) and meets the vertical axis only at O. The removable element lies at \(Y\ge0\), sharing the first triangle of the bottom prism on \(Y=0\). It can meet OBRK only at O when \(m=1\). The remaining contacts are shared edges or vertices. Removing the first cell retires only the unloaded vertex L.

The plane \(X-Y+Z/h=1\) contains AET. G lies strictly above it and every other vertex except A,E,T lies strictly below. Hence AETG attaches on that one triangle. Its volume is \((2-3h)/6\), exactly compensating the three volumes \(h/6\). Total volume is \((3m+4)/6\) before deletion and \((3m+3)/6\) afterward.

## Condensation

The \(xy\) engineering shears on OAET, OABE, OBER are \(s=x-t_0,x-y,r-y\), respectively. At \(e=0\) these are pure shears. Since \(\nabla N_E=(0,0,1/h)\), the displacement \(e\) adds only \(xz,yz,zz\) strains. Each element contributes

\[
 h s^2+(e_x^2+e_y^2+3e_z^2)/h
\]

to \(u^TKu\). The nonnegative contribution of AETG depends only on \(x,t_0,e,g\). For fixed \(x,t_0\), combine it with the three transverse terms and \(h(x-t_0)^2\). Minimize over \(e,g\). This elimination is unique because the transverse terms control \(e\), and an affine rigid motion vanishing on AET vanishes also at G. For \(x=t_0\) the minimum is zero, attained by the rotation \(e=0,\ g=(-x,-x,0)\). Thus the minimum is \(w(h)(x-t_0)^2\) with \(w(h)\ge h\).

The three tetrahedra in prism \(j\) give, by affine interpolation,

\[
 (a_j-t_j)^2+4(a_{j-1}-a_j)^2+(a_{j-1}-t_j)^2+
 (a_{j-1}-t_{j-1})^2+(t_{j-1}-t_j)^2 .
\]

These squares and the connector \(w(h)(x-t_0)^2\) form a connected network of positive edge weights. Its kernel consists exactly of common constants. Eliminating all entries except \(z,x\) therefore gives \(c_m(h)(z-x)^2\) with \(0<c_m(h)<\infty\). On OBRK the affine field \((-yY,r(X-Z),0)\) gives work \((r-y)^2+r^2\). Writing \(c=c_m(h)\) and \(d=1\) before removal or 0 afterward gives the total

\[
 u^TKu=d z^2+c(z-x)^2+h(x-y)^2+(1+h)(y-r)^2+r^2 .
\]

The old solution has \(a_j=t_j=y=r=1\), \(e=0,\ g=(-1,-1,0)\). Only the removable tetrahedron and OBRK carry stress, with components \(+6\) and \(-6\) in the \(xy\) and \(yz\) planes respectively. Their geometry is fixed. Every old stress and nodal force, including every support reaction, is consequently independent of \(h\).

## After deletion

The remaining quadratic form is positive definite. Its equations give

\[
 c(z-x)=h(x-y)=(1+h)(y-r)=1,\qquad r=2.
\]

OABE has \(\sigma_{xy}=6/h\), regardless of the transverse components. Consequently

\[
 z=2+1/c+1/h+1/(1+h),\qquad C=z+2,\qquad
 \left(\epsilon^4+\sum_i\sigma_{\mathrm{VM},i}^4\right)^{1/4}
 \ge \sigma_{\mathrm{VM},\mathrm{OABE}}\ge6\sqrt{3}/h .
\]

The closest cell containing E is exactly \(m\) steps from the deletion even if sharing **one vertex** counts as adjacency. A path along the O nodes attains this. Every path must rise from at most \(1-m\) to zero using intervening cells of height at most one. Euclidean separation is at least \(m-1\). Choose \(m\) larger than the inspection radius plus one, then let \(h\) tend to zero. The limit concerns algorithms restricted to the listed observations. Uniform shape regularity or a known global response would add information beyond these observations.

[The Lean theorem](../LocalEdit/Buffered.lean) checks the condensed equations and the divergence for every positive effective coefficient. The geometry, interpolation, lower bound from the shear component and identification of the coefficient above are separate mathematical arguments.

[An exact regression](volume.py) checks all 22,095 cell pairs across 18 geometries, the predicted displacements and stress moments in 36 full rational solves, and 90 exterior or Green enclosures, including projected stress. [The cases](volume.json) cover lengths 1, 2, 4, 9, 16 and 32 with heights \(2^{-2},2^{-12},2^{-80}\). [Earlier variants](BRIDGE_APPENDIX.md) include a smaller three-tetrahedron example.

~~~bash
.venv/bin/python -m audit.volume
~~~
