# Independent checks of the stress derivative and remainder

**All 3,555 four-output boxes enclosed the independent full solutions.** On a \(2\times2\times2\) beam we tested all 48 single holes, all 1,008 pairs in distinct cubes, 128 designs with every cube punctured and the restored intact design. Every design was checked at 16, 64 and 160 bits. The [results](taylor_edges.json) include 2,144 cell updates at each precision, including direct replacements. All twelve accumulated interval pairs returned exactly to zero after restoration.

The [independent program](taylor_edges.py) builds the stiffness and stress maps from [signed face normals](oracle.py). It solves the intact displacement and three adjoints by full rational elimination. The local gauge for a cube pins all components at 000, the last two at 100 and the last at 010. The [local matrices](reversals.py) use a different gauge from the implementation. Zero-energy rigid motions cannot affect stresses or balanced work.

## Recomputing the derivative

Use the notation in [the derivation](../taylor.md). On each cell let \(\sigma\) denote its stress. The checker computes the gradient of one quarter of the fourth moment as the pullback through the stress map of
\[
 q\,(3\sigma-\operatorname{tr}(\sigma) I)/2,
 \qquad q=(3\sigma:\sigma-(\operatorname{tr}\sigma)^2)/2 .
\]
Here the pullback counts both symmetric entries in each off-diagonal pair. Summing on a cube gives a force \(g\) satisfying \(m^\top g=\sum q^2\). We check this identity on the intact and edited cells. The assembled intact derivative is the load for the additional global adjoint \(y\).

For every possible deletion, the checker solves \(Pz=Dv\) and \(Pw=h=Dy+g-g^0\) with the pinned local coordinates and verifies the equations on all 24 coordinates. It forms \(J_i=w^\top Pw\) and the center contribution \(z^\top P y+z^\top(h-g)/2\). Each calculation uses restricted fields on that cube. Across three precisions there were 162 adjoint entries, 1,584 signed or energy term comparisons and 144 upper bounds on the maximum-stress increment. All passed. The last stored quantity is needed only as an upper bound. Its lower endpoint need not bound the true increment from below.

For the actual solution \(u\), put \(\delta_i=R_i u-m_i\), \(T=\sum_i g_i^\top\delta_i\) and \(M=\Phi(m)\). The exact checks require
\[
 4\sum_i\delta_i^\top P_i\delta_i=H,
 \quad 4(T-C_g)^2\le HJ,\quad
 \max(0,M+T)^4\le \Phi(u)M^3 .
\]
The last inequality checks the supporting tangent without root rounding. For \(V=18H/4\), \(Q=\max q(m)\) and \(R=\Phi(u)-M-4T\), the remainder test is
\[
 R\ge0,\qquad \max(0,R-6QV-V^2)^2\le16 Q V^3.
\]

The first variation \(T\) was positive in 864 designs, negative in 320 and zero on restoration. Both stress endpoints tightened strictly relative to the ordinary ledger on all 1,184 nonempty target designs at each precision. Compliance and the two signed intervals stayed identical. This finite test gives no universal tightening guarantee. The [gradient preparation check](GRADIENT.md) treats the numerical adjoint error separately.

## A refusal at 16 bits

For missing zero-based tetrahedra \(1,6,12,21,28,34,41,43\), the signed lower estimate of the fourth moment in the [earlier code](../results/snapshot/taylor-before-zero.py.txt) was an Arb ball with endpoints
\[
 -20393/134217728,\qquad 57301/67108864.
\]
Clipping at zero made its lower bound zero. Rounding after the first square root reintroduced a negative lower endpoint \(-4219/17179869184\). Taking the second square root gave a nonfinite value and the [earlier certificate](taylor_rounding_initial.json) safely refused the query. This was an avoidable refusal. The revised code uses the valid lower bound zero when it cannot prove the signed lower estimate positive. The other intersected certificates still apply. [The same case](taylor_rounding.json) now gives the stress interval \([11827/16384,3057/2048]\), which encloses the independent answer.

The [reproducer](taylor_rounding.py) can load the SHA-256-checked historical file in memory. The direct tests use the current source.

~~~bash
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
.venv/bin/python -m audit.taylor_rounding --snapshot
.venv/bin/python -m audit.taylor_rounding
.venv/bin/python -m audit.taylor_edges
~~~
