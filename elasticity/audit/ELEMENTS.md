# Local stiffness constants and their material dependence

The sharp equal-modulus ratio for a cube with one Kuhn tetrahedron removed is **\(6+3\sqrt 2\)**. It depends on the material. At Poisson ratio \(0.3\), even the rounded-up factor 11 can fail for this P1 model.

[The check](element_check.py) reads the emitted numerical tables in [CubeData](../LocalEdit/CubeData.lean), [CubeOrder](../LocalEdit/CubeOrder.lean) and [BrickData](../LocalEdit/BrickData.lean). It independently constructs the element matrices and recomputes the identities and spectra by rational arithmetic. This tests the interpretation of 1,230 P1 and 1,840 Q1 integer entries. The script does not execute the Lean kernel.

## Six tetrahedra in one cube

Use the eight corners of the unit cube in lexicographic \((x,y,z)\) order, with the displacement component varying fastest. For each tetrahedron in [the oracle](oracle.py), signed face normals give the gradient. The assembled integer stiffness is six times the physical stiffness. For a missing tetrahedron \(k\), write \(P_k\) for the remaining stiffness and \(B\) for the intact one. Both have rank 18 and the rigid motions as kernel. Setting all components to zero at 000, the \(y,z\) components at 100 and the \(z\) component at 010 fixes those six modes.

For \(\lambda=\mu=1\), exact factorization of the characteristic polynomial of \(P_k^{-1}B\) on those 18 coordinates gives the following generalized eigenvalues for every \(k\).

\[
 1\ \text{(multiplicity 12)},\qquad
 2,\quad 30/19,\quad 6/5,\quad 30/11,\quad 6-3\sqrt 2,\quad 6+3\sqrt 2 .
\]

The top eigenvalue is the sharp **single-cube** comparison factor. On a beam, summing this inequality over cubes gives a valid upper bound whenever at most one tetrahedron per cube has been removed. The maximum achievable ratio can be smaller with shared vertices and prescribed coordinates.

## Varying the Lamé pair

[The results](elements.json) contain rational enclosures of width at most \(2^{-100}\) for 13 choices of \(\lambda,\mu\) and exact equality of the six characteristic polynomials for each pair. The negative-\(\lambda\) cases satisfy \(3\lambda+2\mu>0\). Selected values are shown below.

| \(\lambda/\mu\) | Largest ratio, approximately |
|:--|--:|
| \(-2/3+1/(3\cdot 2^{80})\) | 6.659339 |
| \(-3/5\) | 6.796686 |
| \(-1/2\) | 7.004803 |
| \(-1/3\) | 7.355956 |
| 0 | 8.068754 |
| 1 | 10.242641 |
| \(3/2\) | 11.336654 |
| 10 | 29.943738 |
| 128 | 287.456202 |

For \(\lambda=3,\ \mu=2\), remove the path \(000,100,110,111\). In the specified vertex order, take the eight displacements

\[
(-3,1,1),\ (0,0,0),\ (2,0,-2),\ (0,2,0),\
(-5,9,-6),\ (2,1,-4),\ (4,-8,2),\ (-1,0,0).
\]

The intact and remaining quadratic works multiplied by six are 4,275 and 386. Their ratio exceeds 11.

No finite material-independent factor works for all positive Lamé pairs. On the same deletion, set only \(u_y(100)=1\). Its only two incident tetrahedra have \(\nabla N_{100}=(1,-1,0)\) on the removed path and \((1,0,-1)\) on \(000,100,101,111\). The respective works are \((\lambda+3\mu)/6\) and \(2\mu/6\). The ratio \((\lambda+5\mu)/(2\mu)\) diverges as \(\lambda/\mu\) increases. The equal-modulus beam experiments have no such material variation.

## One trilinear brick

[Independent exact quadrature](brick_oracle.py) and the two source tables agree on the matrix \(A\) where \(K_e=(5/1872)A\) for the fully integrated Q1 unit brick with \(E=1,\nu=0.3\). The eigenvalues of \(A\), with multiplicities in parentheses, are

\[
 0\ (6),\quad 24\ (2),\quad 44\ (3),\quad 72\ (3),\quad
 96\ (1),\quad 144\ (8),\quad 468\ (1).
\]

The first positive physical eigenvalue is \(5/78\). This is the local coercivity factor on the complement of the rigid motions used in [the unit-brick audit](BRICKS.md).

~~~bash
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 .venv/bin/python -m audit.element_check
~~~
