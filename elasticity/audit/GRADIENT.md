# Preparing a certified stress adjoint

[The preparation routine](../editbounds/gradient.py) accepts a certified intact
[PatchAnchor](../editbounds/patch.py) on the standard clamped beam.
`y, info = prepare(anchor)` returns Arb enclosures in `anchor.U` order,
including the zero clamp. `info["vm2_max_upper"]` bounds the largest intact
**squared** von Mises stress. The routine recomputes the primal at higher
precision and leaves the anchor unchanged.

## Quantity and error

Set \(H_e=T_e^\top W T_e\), where the normal block of \(W\) has diagonal 1
and off-diagonal \(-1/2\), and the shear block is \(3I\). For unit tetrahedra
the six templates \(H_e\) are integral, checked over the rationals. With
\(q_e(v)=v_e^\top H_e v_e\), the global free load \(g(v)\) assembles
\(q_e(v)H_e v_e\), the derivative of \(\sum_e q_e^2/4\). The stress
regularizer is constant and has zero derivative. We seek \(Ky=g(v)\),
where \(Kv=f\).

For \(M\) intact beam tetrahedra take \(C=90M^2\). The
[clamped path bound](../LocalEdit/Reference.lean) gives
\(\|u\|_\infty\le C\|u\|_K\), so \(\|K^{-1}r\|_\infty\le C^2\|r\|_1\)
by testing with \(K^{-1}r\).
Let \(A=60K\), \(D=2^{256}\), and let \(x,z\) be integer trial vectors
for \(Dv,Dy\). Calculate

\[
 r_p=\|60Df-Ax\|_1,\qquad E=\lceil C^2 r_p/60\rceil .
\]

Then \(\|Dv-x\|_\infty\le E\). On each element use integer quantities
\(w=H_ex_e,\ q=x_e^\top w,\ L=\|w\|_1\). For any local perturbation
\(\delta\) with \(\|\delta\|_\infty\le E\),

\[
 \|\Delta w\|_1\le h=E\sum_{i,j}|(H_e)_{ij}|,\qquad
 |\Delta q|=|2w^\top\delta+\delta^\top H_e\delta|
 \le d=E(2L+h).
\]

Thus \(q_e(v)\le(q+d)/D^2\). Expanding the product \(qw\) gives
\(\|D^3g(v)-g(x)\|_1\le B=\sum_e[dL+(q+d)h]\).
Assembling shared coordinates and dropping reactions preserve this upper
bound by the triangle inequality. The second exact residual gives

\[
 r_a=\|60g(x)-D^2Az\|_1,\qquad
 \|y-z/D\|_\infty\le
 \frac{C^2(r_a+60B)}{60D^3}.
\]

The reported `max_radius` includes Arb's outward rounding. All diagnostic
upper bounds use [directed binary64 conversion](../editbounds/binary.py).

## Computation and checks

One banded Cholesky factor proposes both trial vectors. Integer updates use
chunks bounded by \(2^{42}\). The checked absolute row sums of \(A\) are
below \(2^{17}\), so each sparse product fits signed 64 bits. Shifts,
residuals, moments and error budgets use unbounded integers. With \(n\)
free coordinates and bandwidth \(b\), storage is \(O(nb+M)\). The band
factor costs \(O(nb^2)\), each correction \(O(nb+M)\), and the gradient
pass \(O(M)\) at fixed precision.

The table gives additional preparation time with an existing quick anchor.
It uses five process-CPU measurements per size on shared CPU 4, one BLAS
thread, after a tiny warm-up. Each trial assembles and factors the intact
system anew. The two solves each used seven corrections. Peak process RSS
was below 131 MiB. The last two columns round upward.

| Free DOFs | Median ms | Range ms | Largest returned radius | Upper bound on \(\max_e q_e(v)\) |
|---:|---:|---:|---:|---:|
| 180 | 10.82 | 9.16–11.54 | 5.541e−46 | 0.32262954 |
| 1,440 | 80.81 | 74.40–98.61 | 2.647e−36 | 0.22429479 |
| 6,048 | 366.96 | 332.85–723.96 | 5.477e−30 | 0.21362491 |

[The tests](../tests/test_gradient.py) independently differentiate the
deviatoric stress tensor and solve both systems over the rationals at 54
and 108 DOFs. They reconstruct both integer residuals, check nonlinear
perturbations and exercise failed proposals. At 6,048 DOFs they check
overlap of \(f^\top y\) with the anchor's unregularized moment, since
\(f^\top y=v^\top g(v)=\sum_e q_e(v)^2\). This last check tests a scalar
identity. The componentwise guarantee comes from the residual bound.

~~~sh
.venv/bin/python -m pytest -q tests/test_gradient.py
~~~
