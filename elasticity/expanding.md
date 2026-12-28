# Local refinement by expanding the patch

The first stress screen can be too wide to decide between the best cuts. A larger neighborhood gives more ways to balance the removed forces. We can also let the displacement and adjoint respond inside that neighborhood. The difference between the responses with a free and a fixed interface measures the remaining uncertainty. On the [single-cut experiment](results/one-hole.md) this was enough to select a unique winner with **zero global solves on edited designs**. The intact fields still cost global solves.

## Scope and calling sequence

[Expanding](editbounds/expanding.py) uses an intact rectangular array of unit six-tetrahedron cubes with $\lambda=\mu=1$, the `Mesh` clamp, unchanged load and fixed two probes. Each proposal removes exactly one tetrahedron, leaving the vertices and all other material in place. Indices start at zero. The proof also applies to other systems meeting its balance, stability and error hypotheses. The supplied code specializes these hypotheses to that beam.

```python
from editbounds.expanding import Expanding
from editbounds.model import Mesh, Q
from editbounds.patch_search import minimize_stress
from editbounds.ranking import Limit

beam = Expanding.prepare(Mesh(32, 8, 6))
local_box = beam.bounds(8889, 4)
limits = [Limit(0, Q(256687, 100000)), Limit(1, Q(734288, 100000), absolute=True)]
answer = minimize_stress(beam, limits, sides=(2, 3, 4))
print(answer.unique, len(answer.visits), answer.boxes[8889].binary64())
```

The cubic patch must fit all three grid dimensions. On the 32 × 8 × 6 beam it can reach at most 6 × 6 × 6. If the result is undecided there, a separate full solve can resolve a close comparison. A side $s$ starts at $\min(\max(i-\lfloor s/2\rfloor,0),n-s)$ in each direction for grid size $n$ and edited cube index $i$. The patch shifts inward near an outer face. A shared coordinate on the boundary between patch and exterior is a trace coordinate. A point on the physical free surface need not be a trace coordinate. Run the object on one thread at a time, keep its prepared fields read-only and restore any separately made screen edits before a single-cut query.

`coarse(i)` returns the [stress-adjoint ledger](taylor.md) certificate. `refine(i,s)` computes new work and stress bounds. `bounds(i,s)` intersects them with the first box and inherits its signed displacement intervals. Previous refinements can be intersected as well. The final independent interval is not required to lie inside a previous one.

## 1. Two small solves for the displacement

Let $P$ be the retained patch stiffness, $D$ the removed stiffness, $A$ the exterior stiffness in its own coordinates, and $R,E$ the patch and exterior restrictions. They insert zeros at the clamp. Suppress restrictions in products with a local matrix when clear. Set
$$
 K=R^\top P R+E^\top A E,\qquad K_0=K+R^\top D R,\qquad
 K_0v=f,\qquad Ku=f .
$$
The new and old full matrices are positive definite on free coordinates. The [support proof](LocalEdit/Perforated.lean) applies to the six-tetrahedron pattern. Locally $P$ can be singular. Each rigid mode of the patch is annihilated by $D$ and the stress maps. The surviving tetrahedra are face-connected and cover the vertices. This proves the required compatibility on a free patch. Take the free coordinates if the patch meets the clamp.

Write $e=u-v$ and $b=DRv$. Then $Ke=R^\top b$. Solve the **Neumann** problem $Pn=b$ on the retained patch with a frame fixed to remove rigid motion. Pick any **Dirichlet** trial $d$ that extends by zero into the exterior, respecting the clamp. A solve against $b$ with the trace fixed to zero is a good choice. Then
$$
 \|e\|_K^2=(Re)^\top Pn,\qquad
 (Re)^\top Pd=b^\top d .
$$
Here $\|z\|_P^2=z^\top Pz$, which can be a seminorm. The second equality follows by testing the global change equation against the extension of $d$. At the shift $a=(n+d)/2$ the broken error $\delta=(Re-a,Ee)$ satisfies
$$
 \|\delta\|_{P\oplus A}^2
 =\|e\|_K^2-2(Re)^\top Pa+\|a\|_P^2
 =\|a\|_P^2-b^\top d=\tfrac14\|n-d\|_P^2.
$$
No continuity of the midpoint is required. For a computed $\tilde n$ with $\|n-\tilde n\|_P\le\eta$, take the actual shift $a=(\tilde n+d)/2$ throughout. Triangle inequalities, first for the change of midpoint and then for $\|n-d\|_P$, give
$$
 \|\delta\|_{P\oplus A}\le R_p=\tfrac12\|\tilde n-d\|_P+\eta .
$$

Also $C_B=C_A+(Rv)^\top b+\|e\|_K^2$, by equilibrium and symmetry. The variational principle applied to $d$ gives the left inequality below. Cauchy on $(Re)^\top Pn$ and $\|Re\|_P\le\|e\|_K$ gives the right one.
$$
 2b^\top d-\|d\|_P^2 \ \le\ \|e\|_K^2\ \le\
 \|n\|_P^2\ \le\ 2b^\top\tilde n-\|\tilde n\|_P^2+\eta^2 .
$$
The last step completes the square. All products involving the numerically enclosed anchor also need rounding and data allowances.

## 2. Two more small solves for stress

Let $g_0,g_E$ be the patch and exterior gradients of one quarter of the intact fourth moment. Store the intact adjoint $K_0y=R^\top g_0+E^\top g_E$. Define $g_m$ for just the retained patch at $Rv+a$ and
$$
 c=g_0-DRy,\qquad h=g_m-c,\qquad Pw=h .
$$
Compatibility holds because stresses and stiffnesses annihilate rigid motion. Choose a second zero-extension trial $p$, preferably the Dirichlet solution for $h$. The linear term of the true fourth moment is $4T$ with
$$
 \begin{aligned}
 T &= g_m^\top(Re-a)+g_E^\top Ee\\
   &= (Ry)^\top b-c^\top a+h^\top(Re-a)\\
   &= \underbrace{(Ry)^\top b-c^\top a+p^\top(b-Pa)}_{T_c}
      +(w-p)^\top P(Re-a).
 \end{aligned}
$$
The second line uses $R^\top c+E^\top g_E=Ky$. The last line uses $p^\top PRe=p^\top b$ by zero extension. Omitting the term $p^\top(b-Pa)$ is unsafe for general approximate fields. With $\|w-\tilde w\|_P\le\theta$ a sufficient radius is
$$
 |T-T_c|\le R_p R_d,\qquad R_d=\|\tilde w-p\|_P+\theta .
$$
Let $[\Phi_L,\Phi_U]$ enclose the regularized midpoint fourth moment. Obtain it by replacing the old patch contribution in the intact **global** moment. Bound each midpoint squared von Mises stress by $Q$ using the larger of the intact maximum and the patch maximum. Set $V=18R_p^2$ since $3\mu/V_e=18$. If $|\widehat T_c-T_c|\le d_c$, then with $B_g=R_pR_d+d_c$ the [quartic expansion](taylor.md#certifying-the-nonlinear-term) gives
$$
 \max(0,\Phi_L+4(\widehat T_c-B_g))\le S_\epsilon(u)^4
 \le \Phi_U+4(\widehat T_c+B_g)+(6Q+4\sqrt{QV}+V)V .
$$
Take outward fourth roots. The proof accounts for stress changes everywhere through the adjoint and error energy. No online summation over exterior samples is needed.

## 3. What certifies the numerical inputs

The implementation uses the [intact residual construction](validation.md) and the [gradient error calculation](audit/GRADIENT.md) to enclose $v,y$. Coordinates of their centers and of the four local trials are integers divided by $B=2^{112}$. Integer stiffnesses are scaled by 60. Rounding the primal trial integers to even values makes the actual midpoint shift exact on this grid. Local matrix products use signed integer digit sums. Digits have magnitude at most $2^{42}$ and absolute row sums are below $2^{17}$. Shifts and accumulation use Python integers. The numerical factors only propose fields.

**Stability.** On a patch of $s^3$ cubes, insert the missing tetrahedron temporarily and use $C_p=16\cdot90(6s^3)^2$ from the [face-path argument](validation.md#1-an-explicit-stability-bound). For a free patch pin all three components at $000$, $x,y$ at $001$ and $x$ at $011$ in the patch frame. On the intact $zyx$ tetrahedron the gradient entries $G_{xz},G_{yz},G_{xy}$ vanish. Thus $\|G\|_F\le\sqrt2\|\operatorname{sym}G\|_F$ there and the same propagation proof as on a clamped face applies. The factor 16 accounts for the cube inequality on reinsertion. A [shorter path bound](audit/PAIR_PATCH.md) is possible. Only the unpinned residual enters because the error field vanishes at the pins. Compatibility, proved separately, is needed to interpret the result on the whole free patch.

**Error budgets.** Use $C_p$ times the residual one-norm including the right-hand side allowance for each free solve. The primal residual denominator is $60B$ and the adjoint denominator is $60B^3$. No residual test is needed on either zero-extension trial. For a local stress matrix $H=T^\top WT$, let $W_1$ bound the sum of absolute entries and let $\alpha$ bound each component error of the nominal field $x$. For $q=x^\top Hx$ use
$$
 d_q=W_1\alpha(2\|x\|_\infty+\alpha),\quad
 d_g=W_1\{d_q\|x\|_\infty+(q+d_q)\alpha\},\quad
 d_\Phi=d_q(2q+d_q).
$$
Expansion and the triangle inequality bound the changes in $q$, in $q Hx$ in one-norm and in $q^2$ respectively. The code uses the largest $q$ and the count of local samples for the last two sums. Add the old and new gradient allowances and that of $DRy$ for the adjoint right-hand side.

Write hats for nominal quantities and $d_b,d_k,d_0$ for one-norm errors of $b,DRy,g_0$. If the error of $Ry$ is at most $\beta$ per component, then
$$
 d_c=(\|\widehat{Ry}\|_\infty+\beta)d_b+
       \beta\|\hat b\|_1+(d_k+d_0)\|a\|_\infty+d_b\|p\|_\infty
$$
suffices by direct expansion. The same product bound applies to $(Rv)^\top b$. The factors involving $b$ in the work bounds need $2d_b\|d\|_\infty$ and $2d_b\|\tilde n\|_\infty$ respectively. Integer square roots bound nonnegative radicals outward.

## 4. Budget and search

The [priority queue](editbounds/patch_search.py) uses the smallest lower stress among candidates eligible for more refinement. Retain the smallest upper stress among designs proved feasible. A strictly greater lower bound rules out even a tie. Each intersection preserves containment. An infeasible design is removed only on a strict constraint violation. Exhausting a patch budget leaves that candidate in the final overlap test. A unique ID is returned only if the final possible set consists of the certified feasible incumbent. Otherwise report all undecided IDs, enlarge the budget or verify those designs globally. Failed numerical verification raises an exception.

For fixed $s$ and fixed precision there are $O(s^3)$ local coordinates and $6s^3-1$ retained samples. The band width is $O(s^2)$, so factorization is $O(s^7)$, triangular solves $O(s^5)$ and factor storage $O(s^5)$ per cached pattern. The implementation caps the pattern cache at 64 entries. These per-query counts are independent of the beam length. Full preparation, memory for the anchor, enumerating $N$ proposals and decision bookkeeping are separate costs. The set search uses $O(N)$ initial boxes and at most $O(NL)$ patch calls with $L$ levels. A neighborhood comparable to the whole mesh removes the locality advantage. No fixed patch size guarantees strict separation on arbitrary inputs.

[The Lean proof](examples/Patch.lean) treats the energy and moment inequalities under its stated input hypotheses. [The numerical audit](audit/PAIR_PATCH.md) independently checks specific dyadic computations and documents a corrected state-handling bug. [The complete search](results/one-hole.md) distinguishes the local selection proof from a retrospective check using full controls.
