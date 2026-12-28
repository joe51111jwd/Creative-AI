# With one old solution, how much can a patch tell us?

This supplement gives an exact answer in a specified information model. It explains both why some small edits admit useful bounds with no saved inverse and why a signed reading can still be completely undetermined. Its main practical use is as a screen. The [prepared exterior](report.md#2-an-edit-local-query-after-preparing-an-exterior) generally gives much tighter answers.

**Result.** For one old solution, known old and new loads, known old and new patch stiffnesses, and an otherwise unknown positive semidefinite exterior, the least closed intervals for compliance and any signed reading are computable locally. The exterior need only satisfy the one old equation and support both full systems. The least intervals can have infinite ends. I also give a simultaneous bound, an exact test of which **fields** can occur, and a conservative smooth stress interval with two additional scalar summaries.

Sharpness concerns **this class of matrix completions**. A particular mesh, locality pattern, upper bounds on material stiffness or more saved observations can rule out completions. The virtual completions need not be discretizations of solids. The [separate lower bound on actual conforming solids](report.md#9-why-a-universally-edit-only-method-from-the-last-solution-is-impossible) does not rely on this relaxation.

## Inputs

Work on a common finite set of free displacement coordinates with homogeneous data. Let $P,Q$ be the known old and new symmetric positive semidefinite patch stiffnesses padded by zeros. The exterior $E$ is unchanged and positive semidefinite. For this result assume both **actual** totals $P+E,Q+E$ are positive definite. This is a real input hypothesis. The sharp ranges alone cannot establish it. A possible support certificate for certain deletions is [the local range test](LocalEdit/Chains.lean). If a node appears or disappears, first condense private variables and carry all observation offsets, or use the [general trace algorithm](report.md#4-zero-stiffness-singular-systems-and-compatibility).

The exact old equilibrium is $(P+E)v=f$. The new force is $F=f+\Delta f$ and the target signed reading is $g^\top u_B$. The computation needs only $P,Q,v_I,f_I,\Delta f_I,g_I$, the old global work $C_A=f^\top v$ and a flag indicating whether $f$ is nonzero outside $I$. Here $I$ includes the patch, the force **change** and the probe support. The flag can be inferred by storing a count of nonzero load coordinates. If the old solution was supplied with no work scalar and the old load is dense, forming that scalar may itself require a global read. A rounded old solution cannot be treated as exact.

The [Python implementation](editbounds/envelope.py) takes rational matrices and these local data. No global inverse, adjoint or exterior submatrix is accessed. [Envelope.lean](LocalEdit/Envelope.lean) and [Joint.lean](LocalEdit/Joint.lean) contain the corresponding real linear algebra.

## 1. The minimum known stiffness

Define
$$
  w=f-Pv,\quad d=v^\top w=C_A-v_I^\top P_Iv_I,\quad
  E_0=ww^\top/d,\quad H=Q+E_0,\quad B=P+E_0 .
$$
If $d=0$, positivity implies $w=0$ and we use $E_0=0$. Otherwise Cauchy–Schwarz for $E$ gives
$(z^\top w)^2=(z^\top Ev)^2\le(z^\top Ez)d$ for every $z$. Hence $E_0\preceq E$, and $E_0v=w$. All the exterior information is equivalent to
$$
  E=E_0+R,\qquad R\succeq0,\qquad Rv=0,\qquad B+R\succ0,\qquad H+R\succ0.
$$
The old field supplies a lower rank-one operator. It does not impose an upper bound on the remaining stiffness. A completion exists whenever $v=0$ or the two minima are positive on the line spanned by $v$ (add the orthogonal projector onto its complement). See `least_part`, `completions`, `supported_iff`.

Let $\beta=v^\top Hv$, $s=v^\top F/\beta$ and $q=g-(v^\top g/\beta)Hv$. Use zero for both coefficients of $Hv$ when $v=0$. Otherwise support and $Rv=0$ imply $\beta>0$. Define
$$
 r=F-sHv,\qquad u_B=sv+x,\qquad
 \gamma=s v^\top F,\qquad \eta=s v^\top g .
$$
Now $(H+R)x=r$, $v^\top r=v^\top q=0$ and $v^\top Hx=0$. Consequently
$$
 C_B=\gamma+t,\qquad g^\top u_B=\eta+z,\qquad
 t=x^\top r,\quad z=x^\top q .
$$

## 2. Exact feasible corrections

Every correction satisfies $v^\top Hx=0$ and $x^\top Hx\le x^\top r$, since their difference is $x^\top R x\ge0$. Conversely, **every strict case** with that orthogonality is attainable. Let $p=r-Hx$, $\delta=p^\top x>0$. The choice
$$
 R=pp^\top/\delta+\Pi_{\operatorname{span}(v,x)^\perp}
$$
has $Rx=p$, $Rv=0$. Its kernel is precisely $\operatorname{span}(v)$, since $p^\top v=0$ and $p^\top x\ne0$. Both totals are supported. The Lean proof `interior` uses an equivalent support construction starting from any allowed $R_*$. It replaces the projector by $T^\top R_*T$ for $T=I-xp^\top/\delta$. If the sum with either minimum had a nonzero zero-energy vector $y$, then $p^\top y=0$, so $Ty=y$ and the original corresponding sum would be singular.

At equality $Rx=0$ follows from $x^\top Rx=0$. Then $Hx=r$ and **both** minima must be positive definite on $\operatorname{span}(v,x)$. This suffices by using its orthogonal complement projector alone. These alternatives are an exact description of all possible fields (`Joint.reachable`). In particular, imposing arbitrary additional linear constraints on $x$ does not invalidate the test. The [independent audit](audit/ENVELOPE.md) explains the boundary test, including an example where the possible signed readings at maximum work are a line missing exactly one value.

## 3. Finite work and the joint ellipse

If $Hu=r$ is solvable, choose any such $u$ and put $a=u^\top r$. The choice of null component never changes this scalar. Then
$$
 0\le t\le a,\qquad (2x-u)^\top H(2x-u)\le a .
$$
Indeed the second left side is $4x^\top Hx-4t+a$, and $0\le (x-u)^\top H(x-u)\le a-t$. Thus the least closed compliance interval is $[\gamma,\gamma+a]$. At $a=0$, $r=0$ and the answer is exactly $sv$. At $a>0$, $t>0$ and every $0<t<a$ is attained by $x=(t/a)u$. The right endpoint occurs exactly when some solution of $Hx=r$ passes the span test.

When $Hy=q$ has a solution, put $b=y^\top q$ and $h=u^\top q=y^\top r$. The least closed signed interval is
$$
 \boxed{\quad \eta+h/2\ \pm\ \sqrt{ab}/2 .\quad}
$$
Use Cauchy–Schwarz in $H$ on $2x-u$ and $y$. For any strict interior reading $z$, take $x=u/2+((z-h/2)/b)y$ to see sharpness. A vanishing radius means the same signed reading for every allowed completion. If $Hy=q$ has **no** solution and $a>0$, a null vector $l$ with $l^\top q\ne0$ exists. Then $x=u/2+c l$ gives every signed value. If $a=0$ the exact reading remains $\eta$, even for this probe.

There is more information in the pair. Put $D=ab-h^2\ge0$. Then
$$
  (az-ht)^2\le t(a-t)D .
$$
For $a>0$ use Cauchy–Schwarz on $x-(t/a)u$ and $y-(h/a)u$. The first has squared $H$-norm at most $t-t^2/a$ and the second $b-h^2/a$. If $D>0$ and $0<t<a$ the inequality is strict because equality $x^\top Hx=t$ would force $Hx=r$, hence $t=a$. Every strict pair is attained by
$$
 x=(t/a)u+\frac{az-ht}{aD}\,(ay-hu) .
$$
Direct evaluation gives $x^\top r=t$, $x^\top q=z$ and $x^\top Hx<t$. If $D=0$ the pair lies on the indicated line. These are `ellipse`, `strict_ellipse` and `ellipse_sharp`.

## 4. Unbounded work with finite one-sided readings

When $Hu=r$ is incompatible, choose $n\in\ker H$ with $n^\top r=1$ by the symmetric alternative. Taking $x=t n$ realizes **each** $t>0$. Full support still holds, and $\gamma$ is the infimum. Let $k=n^\top q$. Try to solve $Hy=q-k r$.

* If this fails, a mode in $\ker H$ has nonzero pairing with $q-k r$. Adding a multiple of it, and restoring the value $t$ along $n$, gives every $z$ at every $t>0$.
* Otherwise put $b=y^\top(q-k r)$. Then $(z-kt)^2\le bt$ by Cauchy–Schwarz. For $b=0$ the exact relation is $z=kt$. For $b>0$ the inequality is strict since $Hx=r$ is impossible. Every strict pair occurs. Take $x'=(z-kt)y/b$ and $x=x'+(t-x'^\top r)n$.

For $b>0$ the projection is the whole line when $k=0$, and the open half-line $4kz+b>0$ otherwise. To see necessity use
$(z+kt)^2=(z-kt)^2+4ktz$. For sufficiency take $t=(2kz+b)/(2k^2)$ for $k\ne0$, or $t=(z^2+1)/b$ for $k=0$. Each satisfies the strict inequality. A $k$ that works is uniquely determined on the kernel. Thus the test does not depend on which incompatible mode was chosen. The API includes limiting endpoints and uses `None` on a missing side. Lean proves these facts via `parabolic`, `parabolic_sharp`, `parabolic_free`, `side_sharp`, `side_linear` and `Joint.strict_side`.

For example take $v=0$, $H=\operatorname{diag}(0,1)$, $F=(1,0)^\top$ and $g=(1,1)^\top$. Compliance has no upper bound. The signed reading has infimum $-1/4$. The previous and new full matrices can both be supported throughout this construction.

## 5. All tests reduce to the patch

If $f$ has no nonzero entry outside $I$, then all the known matrices and right-hand sides vanish outside $I$. Restrict to $I$ and work with $H_I=Q_I+w_Iw_I^\top/d$ with the zero convention above.

Otherwise $w$ is nonzero outside $I$ and $d>0$. The map
$$
 Sx=(x_I,w^\top x/d)
$$
is onto since the last component can be adjusted at one outside coordinate. In this representation
$$
\begin{aligned}
 H&=S^\top\widetilde H S,\qquad \widetilde H=\operatorname{diag}(Q_I,d),\qquad Sv=(v_I,1),\\
 F&=S^\top(P_I v_I+\Delta f_I,d),\qquad g=S^\top(g_I,0).
\end{aligned}
$$
Here the vectors in parentheses are column vectors. These identities also transport $r,q$ and their combinations. Since $S^\top$ is injective, $Hx=S^\top p$ is equivalent to $\widetilde H (Sx)=p$. Every small solution lifts, and products with pulled-back forces are preserved. See `Envelope.reduce` and `pull`. This proves equivalence for the range tests and all scalar coefficients. The unknown exterior entries of $w$ are never read.

The local matrix therefore has at most $|I|+1$ rows. Dense rank and solve queries are cubic in that dimension in ordinary elimination arithmetic for a fixed number of loads. The exact reference code also tests semidefiniteness via the characteristic polynomial. For a real symmetric $L$, $\det(t I+L)$ has nonnegative coefficients iff $L\succeq0$. A negative eigenvalue would give a positive root. These checks and rational bit growth have extra cost. Global preparation of the one old field and its work is outside this query cost.

This reduction also explains the role of a buffer. For a force outside $I$, the finite-work test is exactly $P_Iv_I+\Delta f_I\in\operatorname{range} Q_I$. With unchanged load and $Q_I\succeq P_I$, the test passes by kernel inclusion. After full material removal it can fail for the edited tetrahedron alone but pass once surviving cells are counted. Moving unchanged elements from the unknown remainder to the known patch only restricts possible completions. Sharp signed and work ranges are therefore nested before outward rounding. Conservative stress approximations have a different property, as the experiment shows.

## 6. Global smooth stress from two more scalars

This estimate assumes physical affine tetrahedra with linear homogeneous stress maps, a fixed sampling convention and the energy normalization in [the model](report.md#1-model-observables-and-assumptions). Let $V_e$ and $\mu_e$ refer to active elements. In addition to the above data, save the sum of unregularized fourth powers at the old solution and a bound on $3\mu_e/V_e$ in the old mesh. Subtract the old patch sum to get the exterior contribution $M_E$. Increase the constant if necessary for the new patch, giving $c\ge\max_e 3\mu_e/V_e$. The cost of computing those two summaries from scratch is global.

For finite work choose any $Hu=r$ and $\theta=w^\top u/d$ (zero when $d=0$). The reduced solve gives $\theta$ as its last coordinate in the outside-load case. Form a piecewise comparison field
$$
 m_Q=sv+u/2\quad\text{on the new patch},\qquad
 m_E=(s+\theta/2)v\quad\text{on the exterior}.
$$
It may be discontinuous across the interface. Its stress aggregate $S_m$ needs only the local samples,
$$
 S_m^4=\epsilon^4+(s+\theta/2)^4 M_E+
        \sum_{e\text{ in new patch}}\operatorname{VM}_e(m_Q)^4 .
$$
The key identity is
$$
  (x-u/2)^\top Q(x-u/2)
  +(x-\theta v/2)^\top E(x-\theta v/2)=a/4 .
$$
To prove it, $E(\theta v)=E_0u$ and $(\theta v)^\top E(\theta v)=u^\top E_0u$. Expansion gives $x^\top(Q+E)x-x^\top Hu+u^\top Hu/4$ and the first two terms cancel. Lean checks `Envelope.broken` and `lift_cost`. The [element inequality and norm proof](report.md#general-residual-and-complementary-bound) now give
$$
 \boxed{\ \max(\epsilon,S_m-\sqrt{ca}/2)\le S_\epsilon(u_B)
 \le\min\{ S_m+\sqrt{ca}/2,\ [\epsilon^4+c^2(\gamma+a)^2]^{1/4}\}\ . }
$$
The second ceiling follows from $\sum\mathrm{VM}_e^4\le(\sum\mathrm{VM}_e^2)^2\le c^2 C_B^2$. This estimate is conservative. Without a finite compliance ceiling this routine returns $[\epsilon,+\infty)$ for stress. No assertion of sharpness is made for that answer.

## 7. A joint discard test

Suppose a feasible design has certified work at most $U$, and candidates must satisfy $g^\top u_B\le L$. Define $T=U-\gamma$ and $Z=L-\eta$. Any improving feasible candidate must have $t\le T$ and $z\le Z$. For every $\lambda\ge0$, apply the signed formula to $q+\lambda r$. This gives a discard if
$$
 m_\lambda=h+\lambda a-2(Z+\lambda T)>0,\qquad
 m_\lambda^2>a(b+2\lambda h+\lambda^2 a) .
$$
Indeed even the lower bound for $z+\lambda t$ exceeds $Z+\lambda T$. The decision is proved by `Joint.screen`. For $0<T<a$, the squared margin is a concave quadratic with vertex
$$
 \lambda_*=\frac{(h-2Z)(a-2T)-ah}{4T(a-T)} .
$$
Check $\lambda=0$ and a positive $\lambda_*$. The sign cannot change on an interval of positive squared margin because the right-hand side is nonnegative. Thus this pair of checks finds any strict witness of this form in the finite case. The [code](editbounds/joint.py) also rejects when the compliance floor alone rules out improvement. It leaves unresolved comparisons to the existing refinement and full-solve policy. Both $\eta$ and $\gamma$ are needed. For convenience the code reconstructs $\eta$ from $\gamma$, $F^\top v$ and the old point reading, using zero when $F^\top v=0$.

For a small example suppose $a=b=1$, $h=0$, $T=1/10$, $Z=-2/5$. The separate ranges $[0,1]$ and $[-1/2,1/2]$ both pass. The pair is impossible since $z^2\le t(1-t)\le 9/100$ whenever $0\le t\le 1/10$. The routine finds $\lambda_*=16/9$. See [the unit test](tests/test_envelope.py) for matrices, load and probe.

## 8. Exact screening, including tangencies

Here is a stronger alternative to strict separation. Assume the model admits at least one supported completion. For one signed constraint ask whether **any** allowed completion can have $t<T$ and $z\le Z$. A negative answer certifies a discard. A positive answer leaves the physical design unresolved. The full argument is in [Cut.lean](LocalEdit/Cut.lean), with the matrix notation $A=H$. The [Python routine](editbounds/joint_exact.py) uses an equivalent extremum calculation described in [the independent derivation](audit/JOINT.md).

First reject $T\le0$. For $r=0$, retain just when $Z\ge0$. For the remaining cases $t>0$.

**Nondegenerate ellipse.** Suppose $Hu=r$ and $Hy=q$ have solutions, $a>0$ and $D=ab-h^2>0$. Set $U=\min(T,a)$. For $0<t<U$ the strict ellipse gives a nonempty open interval in $z$. Some point satisfies $z\le Z$ precisely if
$$
  ht<aZ \quad\text{or}\quad (ht-aZ)^2<D t(a-t).
$$
The first test puts the center below the limit. When the limit lies at or below the center, test strict membership of the limit. The upper work endpoint $t=a$ adds nothing to this branch. It would require $T>a$ and $Z\ge h$. If $Z>h$, the first test holds near $a$. At equality the term $D t(a-t)$ dominates $h^2(a-t)^2$ just to the left of $a$.

**Nondegenerate parabola.** Suppose $Hu=r$ has no solution, but $Hy=q-kr$ does, and $b>0$ in Section 4. Here $U=T$ and the two tests become $kt<Z$ or $(kt-Z)^2<bt$.

**A common rational decision.** Both branches ask if $\ell t<d$ or $pt-qt^2-(\ell t-d)^2>0$ somewhere on $0<t<U$. In this paragraph only, $p,q,\ell,d$ are scalar coefficients. Use $(Da,D,h,aZ)$ for the ellipse and $(b,0,k,Z)$ for the parabola. Strict positivity of a continuous function somewhere on an open interval is equivalent to strict positivity somewhere on its closure when the interval has positive length. The affine test thus succeeds at one of the two endpoints or nowhere. Put $A_2=q+\ell^2$ and $A_1=p+2\ell d$. The quadratic is $-A_2t^2+A_1t-d^2$ with value at zero at most zero. Its maximum is at an endpoint or at an interior vertex. The complete test is
$$
 0<d\quad\lor\quad \ell U<d\quad\lor\quad
 pU-qU^2>(\ell U-d)^2\quad\lor\quad
 (0<A_1<2A_2U\ \land\ A_1^2>4A_2d^2).
$$
It covers $A_2=0$ without division. This is `Pass` in Lean. `ellipse_decision` and `parabolic_decision` prove both directions for the original completion model.

**Lines and unrestricted readings.** When the ellipse collapses to $D=0$, use $\ell=h,d=aZ,U=\min(T,a)$. When the parabola collapses to $b=0$, use $\ell=k,d=Z,U=T$. On the open interval the non-strict condition $\ell t\le d$ holds somewhere exactly when $0<d$, or $\ell U<d$, or $\ell=d=0$. The finite line has one further possibility, $a<T$ with $h\le Z$ and an attainable top. For that test form
$$
 B'=B-\frac{(Bv)(Bv)^\top}{v^\top Bv}
$$
using zero for the quotient at $v=0$. Check $B'u\ne0$ or $B'n\ne0$ for some basis vector of $\ker H$. Indeed the top fields are $u+n$, $Hn=0$. Their positive work and $v^\top r=0$ guarantee support of $H$ on the necessary span. Eliminating the $v$ component in $B$ gives the stated test for support there. Linearity reduces the nullspace test to a basis. These statements are formalized by `segment_decision`, `top_decision` and `ray_decision`.

If work is finite but $Hy=q$ has no solution, one can adjust the reading arbitrarily at interior work along a null vector. The analogous unbounded case is when no $k$ admits $Hy=q-kr$. Both admit strict improvement for every $T>0$ and finite $Z$ (`finite_free` and `unbounded_free`). These exact answers concern a single signed inequality. Intersecting several individually possible decisions need not establish simultaneous feasibility.

## 9. Example and scope of verification

```python
from flint import fmpq as Q, fmpq_mat as Matrix
from editbounds.envelope import envelope
from editbounds.joint import screen

I = Matrix([[1, 0, 0], [0, 1, 0], [0, 0, 1]])
b = envelope(I, I, v=[1, 0, 0], f=[1, 0, 0], work=1,
             delta=[0, 1, 0], probes=[[0, 0, 1]])
print(b.compliance.interval(), b.points[0].interval())
print(screen(b, Q(11, 10), point=0, old_value=0, trial_work=1,
             limit=Q(-2, 5)))
```

The input above is an algebraic three-coordinate example. For physical matrices and stress evaluation use [`predict`](scripts/envelope_test.py). The [three-patch results](results/envelope.md) report both finite answers and unavailable bounds. [The endpoint audit](audit/ENVELOPE.md) uses full-space orthogonalization and exact extremizing examples. The [field audit](audit/ENVELOPE_FIELDS.md) reconstructs the physical models separately. These tests complement the real-number proof. Input extraction, selection of subsets, geometry, and execution of Python and FLINT remain outside Lean.

The rank-one minimum follows from a positive semidefinite Schur complement. The ellipsoid, energy midpoint and separating line use classical quadratic-form and convexity arguments. The exact feasible-completion description under simultaneous old and new support, local implementation and joint tests were derived here. No priority claim is made.
