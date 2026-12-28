# A sharper stress bound from one additional adjoint

The [dispersed deletion ledger](report.md#6-local-balance-without-a-dense-response-cache) is cheap, but a norm bound alone can be very wide. Near a stress limit, it helps to know the direction of the change. This version stores one extra field on the intact design. For every subsequent edit it certifies the linear term in the **global** fourth moment and a rigorous remainder. It never traverses the unchanged cells during a query.

The [implementation](editbounds/taylor.py) uses exactly the supported beam and unchanged load assumptions of the original ledger. The [benchmark](results/taylor.md) compares the two on the same edits. [Taylor.lean](LocalEdit/Taylor.lean) proves the real inequalities. As elsewhere, the field preparation, finite-precision execution and link from mesh records to the matrices require independent checks.

## Reading the code

```python
from editbounds.model import Mesh
from editbounds.taylor import TaylorLedger

state = TaylorLedger.prepare(Mesh(5, 3, 2))
initial = state.bounds()
first = state.set_cell(7, 2)       # remove tetrahedron 2 of cube 7
second = state.set_cell(18, 0)     # keep the first hole too
print(second.binary64())          # outward bounds for all four readings
assert state.set_cell(18, None) == first
assert state.set_cell(7, None) == initial
```

Use zero-based indices. `set_cell` changes only the specified cube. To undo a replacement, record the old state of that cube and pass it back. The operations `set_cell` and `bounds` use a bounded amount of arithmetic at fixed precision. `holes` sorts every active ID for logging and has a different cost.

## Fields and midpoint

In region $i$ let $P_i$ be the retained stiffness and $D_i$ the removed stiffness. Write $R_i$ for restriction with zeros at the clamp. Let
$$
 K=\sum_i R_i^\top P_i R_i,\qquad
 K_0=K+\sum_i R_i^\top D_i R_i .
$$
The intact displacement is $v=K_0^{-1}f$, the new one $u=K^{-1}f$, the change $e=u-v$. Use local corrections satisfying $P_i z_i=D_i R_i v$, zero when nothing is missing. The broken midpoint $m_i=R_i v+z_i/2$ has an exact squared energy error. Indeed, putting $\delta_i=R_i u-m_i$,
$$
 Ke=\sum_i R_i^\top P_i z_i,\qquad
 H=\sum_i z_i^\top P_i z_i,\qquad
 \sum_i\delta_i^\top P_i\delta_i=H/4.
$$
The equality follows by expanding the square and using the first identity for the mixed term. It does not require disjoint nodes. Each retained cell occurs in exactly one cube.

Let $A_{ij}=T_{ij}^\top W T_{ij}$ map a displacement to a squared von Mises stress by $q_{ij}(x)=x^\top A_{ij}x$. Use the six-component stress map $T$ and von Mises quadratic $W$ from [the model](report.md#1-model-observables-and-assumptions). A removed cell uses the zero matrix. At the current midpoint put
$$
 \Phi(m)=\epsilon^4+\sum_{i,j}q_{ij}(m_i)^2,\quad
 S_m=\Phi(m)^{1/4},\qquad
 g_i=\sum_j q_{ij}(m_i) A_{ij}m_i.
$$
Thus $4g_i$ is the gradient of the fourth moment in the independent coordinates of this region. Denote the intact version at $R_i v$ by $g_i^0$. Its assembled adjoint
$$
 K_0y=\sum_i R_i^\top g_i^0
$$
is the only additional response field. In the timed implementation we also refine the intact displacement to higher accuracy. This supplies a small certified error on the cubic gradient. [The preparation audit](audit/GRADIENT.md) derives its residual budget.

## Certifying the first variation locally

Balance the gradient change and the missing adjoint forces in the surviving cube,
$$
 h_i=D_i R_i y + g_i-g_i^0,\qquad P_i w_i=h_i,\qquad
 J=\sum_i w_i^\top P_i w_i .
$$
The correction needs no work on intact regions. For each of the six possible losses the code chooses an inverse $B_i$ on a nonsingular principal block of $P_i$, padded by zeros. It verifies exactly that $B_i^\top=B_i$, $B_i P_i B_i=B_i$, $P_i B_i D_i=D_i$ and $P_i B_i A=A$ for all six intact stress quadratics. By linearity these tests imply $w_i=B_i h_i$ solves the equation, and the energy is $h_i^\top B_i h_i$. They avoid having to infer exact solvability from intervals centered near zero.

Write $T=\sum_i g_i^\top\delta_i$. Substituting for $g_i$ gives
$$
 T=C_g+\sum_i \delta_i^\top P_i w_i,\qquad
 C_g=\tfrac12\sum_i z_i^\top\big[(2P_i+D_i)R_i y-g_i^0\big].
$$
For the center identity, combine all terms $(g_i^0-D_i R_i y)^\top R_i e$ into $e^\top K y$. By symmetry and primal balance this equals $\sum_i z_i^\top P_i R_i y$. The remaining half-corrections give the stated center. Cauchy-Schwarz in the positive semidefinite sum of patch energies yields
$$
 \boxed{\quad |T-C_g|\le B_g=\tfrac12\sqrt{H J}.\quad}
$$
Thus the adjoint of the **old** moment suffices to control a derivative at a new, discontinuous field. The local right-hand side includes the change in that derivative.

## Certifying the nonlinear term

For a single sample write $q=m_i^\top A m_i$, $b=\delta_i^\top A m_i$ and $d=\delta_i^\top A\delta_i$. Its true squared stress is $q+2b+d$. By positivity, $b^2\le qd$. If $Q$ bounds every midpoint $q$ and $V$ bounds the sum of the $d$'s, then each sample obeys
$$
 0\le(q+2b+d)^2-q^2-4qb=(2b+d)^2+2qd
 \le(6Q+4\sqrt{QV}+V)d.
$$
Indeed $4b^2\le4qd$, $4bd\le4\sqrt{QV}d$ and $d^2\le Vd$. Summing uses the **single** budget $V=c_*H/4$ with $c_*=\max_e 3\mu_e/V_e$ from the isotropic energy bound. Here $c_*=18$. For $Y=S_\epsilon(u)$ the result is
$$
 \Phi(m)+4(C_g-B_g)\le Y^4\le
 \Phi(m)+4(C_g+B_g)+(6Q+4\sqrt{QV}+V)V .
$$
Intersect the fourth-power interval with the nonnegative reals before taking fourth roots. The norm also has the supporting tangent
$$
 Y\ge S_m+(C_g-B_g)/S_m^3 .
$$
For a direct proof put $r=Y/S_m>0$. For each sample
$$
 4r^3(q^2+qb)\le 3r^4q^2+(q+2b+d)^2.
$$
Subtracting the left from the right yields the sum of $(q+2b+d-r^2q)^2$ and $2r^2q[d-2(r-1)b+(r-1)^2q]$. The bracket is a squared seminorm. Include the regularizer as one unchanged sample, sum and use $Y^4=r^4 S_m^4$. Cancelling the positive factor gives $Y\ge S_m+T/S_m^3$, proving the claim. The implementation intersects all these bounds with the [original ledger](editbounds/patch.py).

## Storage, costs and proof coverage

Compute an upper bound $Q_0$ on the largest intact squared stress once. For each changed cube store a nonnegative upper bound on $(\max_j q_{ij}(m_i)-Q_0)_+$. Take $Q=Q_0$ plus the sum of these excesses. Three additional pairs of dyadic endpoints per active cube suffice for $C_g$, $J$ and the excess. The update exactly erases the previous contribution and adds the new one. At fixed precision the number of operations depends on the changed cells. Retained storage is linear in model size for the four global fields and proportional to the active count for the reversible records. Preparation temporarily needs $O(Nb)$ additional storage for the banded Cholesky factor at bandwidth $b$.

The linearization alone does not bound the stress from above. All remainder terms matter. The new estimate can tie the old one. A tiny surviving cell can inflate $c_*$, and a large transfer of force can make both estimates inconclusive.

* [`Taylor.guaranteed`](LocalEdit/Taylor.lean) combines the variation enclosure, moment remainder and supporting tangent. It assumes the symmetric positive semidefinite matrices, balance equations, local energy comparison, peak bound and positive roots. `intact`, `recover`, `correction`, `correction_energy`, `center_eq` and `peak_sum` justify the supporting algebra. `update` proves the endpoint sum rule.
* [`isotropic_energy`](LocalEdit/StressError.lean) proves the element stress inequality. [`P1.perforated`](LocalEdit/Perforated.lean) proves support under the geometric assumptions. The numerical assignment of matrices, inverse templates, and rounded values to the theorem's inputs is external.
* The [Python tests](tests/test_taylor.py) cover clamp cells, multiple simultaneous holes, byte indices, replacements, rejected operations and exact restoration. An [independent calculation](audit/TAYLOR_EDGES.md) checks the local terms and nonlinear bounds on a different assembly.

