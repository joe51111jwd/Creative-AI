# Independent reconstruction of the mapped port examples

Two archived sets of 1,024 examples use adjustable trace conditions and a stored inverse, trial displacement and componentwise error radius. [The checker](mapped_check.py) reconstructs the full physical system separately from the solver and replay generators. It then tests the recorded numerical proposals against that system in rational arithmetic.

## Geometry, transfers and signed probes

The first set has a unit cube fixed on \(x=0\). The eight corners are in lexicographic order, starting at 0. Six tetrahedra follow the six axis permutations from 000 to 111. In that order, their moduli are \(\mu=(5+i)/8,\lambda=3/7\) for \(i=0,\ldots,5\). The exterior has one private active node 5. Trace nodes are \(4,6,7\). A tetrahedron with that boundary triangle and a new vertex 8 on the \(x>1\) side is optionally subdivided at one or two successive barycenters. The checker regenerates these coordinates, the choice of subdivisions, moduli and loads using the archived seed 202612281047. The new cells are nondegenerate by the positive height and strict interior barycenters. The checker sums their volumes and checks the combined matrix is symmetric with positive determinant.

Write \(y\) for the free patch values, including free trace coordinates. At each trace vertex \(p\) and axis \(j\), the exterior value is one of four choices, with 256 cases of each kind.

| Group | Exterior trace value |
|:--|:--|
| Matching | \(y_{p,j}\) |
| Constrained | Zero at vertex 4, matching elsewhere |
| Interpolated | \((1-a)y_{p,j}+a y_{p',j}\), where \(p'\) cycles through \(4,6,7\) |
| Signed | \((1-a)y_{p,j}+a y_{8,j}+b(y_{p,j+1}-y_{8,j+1})\), with axes read modulo 3 |

Here \(a\) is an integer from 1 through 5 divided by 16, and \(b\) is an integer from 1 through 4 divided by 32. Each coefficient is encoded as a signed integer in units of \(1/32\). The script verifies every row on constant translations, including the zero row at the constrained vertex. Interpolation and signed mixing are algebraic ties and need not represent continuity of an ordinary conforming mesh across the interface.

[The face-normal assembler](oracle.py) constructs each unrestricted P1 element stiffness \(K_e\) and stress map \(G_e\). If the element draws its nodal displacements from a sparse transfer \(W_e\), the checker accumulates \(W_e^\top K_e W_e\) and \(G_eW_e\) using integer products. Forces and the two signed observation rows use the same transfer. It solves the full rational system and verifies the free residual is exactly zero. The signed probes are checked against the exact archive, including negative mixed coefficients. The stress comparison uses the fourth power of the regularized stress. There are no root-rounding tolerances.

[The mapped record](mapped_witness.json) covers all 9,216 trace rows, including 2,304 negative tie coefficients, 10,343 nonzero probe coefficients, including 6,079 negative entries, and 1,057 cells with negative \(\lambda\) and positive bulk modulus. All 17,652 free equations, 10,228 element stress maps, both probe rows, and each displacement and endpoint list were included in the independent source reconstruction. Its 43 SHA-256 digests matched the full generated Lean sources, their manifests, and the exact expected axiom logs for all 1,024 proofs. The archived solver source is checked against [the saved version](../results/snapshot/input-v1/port.py.txt).

The second set uses a \(2\times2\times2\) beam and an editable end cap, with a direct tie. [The regenerated data](portcap_batches.json) cover 1,024 distinct inputs with zero through four optional fins. The script reconstructs the cap from seed 202612281048 and solves the full beam equations. The [cap comparison](portcap_witness.json) matched all 64 generated source batches to the manifest and checked each axiom log. It covers 64,998 equilibrium equations and 53,410 element records. The counts for zero through four fins were 153, 214, 200, 232 and 225.

## Checking the recorded proposals

For each case, split the independently assembled system into private exterior coordinates \(J\) and retained coordinates \(U\). Compute

\[
 B=K_{JJ}^{-1} K_{JU},\quad b=K_{JJ}^{-1}f_J,\quad
 A=K_{UU}-K_{UJ} B,\quad g=f_U-K_{UJ} b.
\]

The exact full-system displacement must satisfy \(u_J=b-Bu_U\), \(Au_U=g\). The proposal archive stores the binary64 bytes for the approximate inverse \(P\) and displacement \(v\). Each is decoded as its exact dyadic value. Every proposed radius \(\rho_i\) is an integer in units of \(2^{-160}\). Setting \(E=|I-PA|\), with absolute values entry by entry, the checker requires

\[
 \rho\ge0,\qquad \|E\|_\infty<1,\qquad
 |P(g-Av)|+E\rho\le\rho,\qquad |u_U-v|\le\rho .
\]

The first three conditions already imply the fourth by contraction. The fourth provides a separate direct comparison. These tests passed on 2,048 stored inverses, with 14,580 mapped and 21,990 beam coordinates. This test directly verifies the numerical trials. The Lean field checks prove inclusion from the full equilibrium data independently of these trials.

## A smaller observation radius

For a signed row \(\ell=(\ell_J,\ell_U)\), the exact value is \(\ell_J b+(\ell_U-\ell_J B)u_U\). Combining its coefficients before taking absolute values gives

\[
 \text{center}=\ell_J b+(\ell_U-\ell_J B)v,\qquad
 \text{radius}=|\ell_U-\ell_J B|\,\rho .
\]

The corresponding compliance center is \(f_J^\top b+g^\top v\) with radius \(|g|^\top\rho\). The checker reproduced all 6,144 archived affine centers. For compliance and the beam readings every radius agreed exactly. For the mapped observations the combined coefficients can cancel before the final absolute value. The [complete counts](mapped_witness.json) show the resulting changes.

| Mapped observation | Strictly tighter rational interval | Smaller outward binary64 interval |
|:--|--:|--:|
| First, matching | 256 | 92 |
| First, interpolated | 256 | 122 |
| First, constrained | 256 | 66 |
| First, signed | 256 | 157 |
| Second, signed | 36 | 27 |
| Second, all other cases | 0 | 0 |
| **Total** | **1,060** | **464** |

In 456 different models at least one outward binary64 interval improved. There were 363 increased lower endpoints and 368 decreased upper endpoints, with both sides changing on 267 intervals. One additional interval reached the narrowest possible binary64 bracket around the exact output. For each converted endpoint the checker also tests its immediately adjacent inward value against the exact rational endpoint.

These tighter intervals describe a separate coefficient calculation using the stored proposals. They leave the original solver archive, its timings and the boxes in the proof inputs unchanged. No timing claim is made for this rearrangement. See [the field replay instructions](FIELDS.md) to regenerate the checks.
