# Which endpoints of the completion envelope can occur?

The [exact replay](envelope_check.py) found no missed bound in **373 distinct supported systems**. Of the 158 finite compliance intervals with positive width, the upper endpoint could occur in 99 and could only be approached in 59. A null mode of the minimum stiffness can make the difference. A signed displacement and compliance can each lie in their own sharp interval while the pair is impossible.

The [Python solver](../editbounds/envelope.py) returns closed marginal ranges. Its local index set must include the load change and each observation. It requires the old global work even when some old loads lie outside that set. Sharpness here allows every positive semidefinite exterior consistent with the old field and load, subject to positive definite old and new totals on the same free coordinates. A constructed completion can be dense. Realizability by another mesh is a separate question. The stress bounds are conservative. The Lean sources cover [PSD completions](../LocalEdit/Envelope.lean) and [joint feasibility](../LocalEdit/Joint.lean). The arguments below explain the additional endpoint tests in the audit.

## A direct construction

Pad the old and new local stiffnesses \(P,Q\) by zeros. Let \(v\) be the old displacement, \(f\) the old force, \(F\) the new force and \(g\) a signed observation row written as a column. Write

\[
 w=f-Pv,\quad d=v^\top w,\quad E_0=ww^\top/d,\quad B=P+E_0,\quad H=Q+E_0.
\]

An exterior \(E\succeq0\) with \(Ev=w\) has \(E\succeq E_0\) by Cauchy–Schwarz. For \(d=0\), positivity gives \(w=0\) and we set \(E_0=0\). Thus \(E=E_0+R\) with \(R\succeq0\), \(Rv=0\). Put

\[
 \beta=v^\top Hv,\quad s=v^\top F/\beta,\quad
 r=F-sHv,\quad q=g-(v^\top g/\beta)Hv.
\]

The quotients are zero if \(v=0\). Otherwise support gives \(\beta>0\). Write the new solution as \(sv+x\). Then \((H+R)x=r\) and \(v^\top Hx=0\). The work and signed reading are \(s v^\top F+t\) and \(s v^\top g+z\) with \(t=x^\top r,\ z=x^\top q\).

Every correction satisfies \(x^\top Hx\le t\). **Strict inequality and \(v^\top Hx=0\) suffice.** Put \(p=r-Hx\) and let \(\Pi\) be the orthogonal projector onto \(\operatorname{span}(v,x)^\perp\). Choose

\[
 R=\frac{pp^\top}{p^\top x}+\Pi.
\]

Indeed \(p^\top x>0\), \(p^\top v=0\), \(Rx=p\), and the kernel of \(R\) is precisely \(\operatorname{span}(v)\). The old and new minima control this remaining direction whenever \(v\ne0\). Both totals are therefore supported. At equality \(x^\top R x=0\) forces \(Rx=0\), so \(Hx=r\).

## A test for the upper endpoint

If \(Hu=r\), put \(a=u^\top r\). The inequality \(0\le (u-x)^\top H(u-x)\le a-t\) gives \(t\le a\). If \(a=0\), then \(r=0\) and \(x=0\). Otherwise \(t>0\) because the full new system is positive definite. Every \(0<t<a\) occurs by taking \(x=(t/a)u\).

For \(a>0\), reaching \(t=a\) requires \(Hx=r\). Both \(v\) and \(x\) must then lie in the kernel of \(R\). Hence \(B\) must be positive definite on their span. This condition suffices because \(H\) already controls that span by \(H\)-orthogonality, and \(R=\Pi\) controls its complement.

There is a simple finite test. Set \(B_0=B-ff^\top/(v^\top f)\), using \(B_0=B\) when \(v=0\). Minimizing \((x+\lambda v)^\top B(x+\lambda v)\) over \(\lambda\) gives \(x^\top B_0x\). All solutions of \(Hx=r\) are \(u+\ker H\). Therefore

\[
 \boxed{\ t=a\ \text{is attainable}\quad\Longleftrightarrow\quad
 B_0u\ne0\ \text{or}\ B_0(\ker H)\ne\{0\}.\ }
\]

For example, let \(f=v=e_1,\ F=e_1+e_2,\ Q=\operatorname{diag}(1,1,0)\). With \(P=\operatorname{diag}(1,0,0)\) the range of work is the open interval \((1,2)\). Taking \(E=\operatorname{diag}(0,\eta,1)\) gives \(1+1/(1+\eta)\) for \(\eta>0\). Changing \(P\) to \(\operatorname{diag}(1,0,1)\) leaves the closed work range unchanged. Now \(u=e_2\) fails the old support test but \(x=e_2+e_3\) passes. The exterior \((e_2-e_3)(e_2-e_3)^\top/2\) attains work 2.

## A work constraint changes the signed range

Suppose \(a>0\) is finite and \(Hj=q\). Define \(b=j^\top q,\ h=u^\top q,\ D=ab-h^2\). Remove the projections along \(u\) from \(x\) and \(j\) in the \(H\)-seminorm. Their remaining squared norms are at most \(t-t^2/a\) and exactly \(D/a\), respectively. Cauchy–Schwarz gives

\[
 \boxed{\ (az-ht)^2\le t(a-t)D.\ }
\]

For \(0<t<a\) and \(D>0\) the inequality is strict, since equality in \(x^\top Hx\le t\) would force \(Hx=r\) and \(t=a\). Every strict pair occurs. Choose

\[
 x=\frac{t}{a}u+\frac{az-ht}{D}\left(j-\frac{h}{a}u\right)
\]

and apply the construction above. When \(D=0\), the relation is the line \(az=ht\). At \(t=a\) the only candidate is \(z=h\), with feasibility given by the upper endpoint test.

For the signed marginal alone, \((2z-h)^2\le ab\) follows by testing \(2x-u\) against \(j\). Indeed \(\|2x-u\|_H^2=4x^\top Hx-4t+a\le a\). With \(a,b>0\), a marginal endpoint would force equality, hence \(Hx=r,\ t=a,\ z=h\) and \(D=0\). Thus neither endpoint occurs when \(D>0\). When \(D=0\) and \(b>0\), the endpoint \(z=h\) occurs precisely when the upper work endpoint does. If \(b=0\), then \(q=0\) and \(z=0\) for every work value.

### An incompatible observation can omit a single value

If \(q\notin\operatorname{range}H\), adding a null mode to \((t/a)u\) realizes any reading at \(0<t<a\). At an attainable \(t=a\), put \(N=\ker H\) and choose \(n\in N\) with \(q^\top n=1\). All candidates for a proposed reading \(z\) have the form

\[
 x=u+(z-q^\top u)n+m,\qquad m\in N\cap q^\perp.
\]

If \(B_0\) acts nontrivially on \(N\cap q^\perp\), a choice of \(m\) makes \(B_0x\ne0\) for every \(z\). Otherwise the sole obstruction is the vector equation \(B_0u+(z-q^\top u)B_0n=0\). It excludes at most one value because attainability of \(t=a\) rules out the identically zero case.

For the preceding \(P=\operatorname{diag}(1,0,1)\) example, use \(g=e_3\). At work 2 the candidate is \(x=e_2+z e_3\). Every nonzero \(z\) works and \(z=0\) fails. This illustrates why separate closed intervals cannot certify a proposed simultaneous pair as feasible.

### Infinite work envelope

If \(r\notin\operatorname{range}H\), every \(t>0\) occurs along a suitable null mode. When \(q-kr=Hj\), set \(b=j^\top Hj\). For \(b>0\),

\[
 (z-kt)^2<tb.
\]

The strict inequality holds because \(Rx=0\) would imply \(Hx=r\). Conversely take \((z-kt)j/b\) and add an \(H\)-null mode to restore work \(t\). This preserves the energy and the reading on \(q-kr\). The resulting correction is strictly feasible. For \(k\ne0\), eliminating \(t\) gives the open half-line \(4kz+b>0\). For \(k=0,\ b>0\), every signed value occurs by choosing \(t\) sufficiently large. If \(b=0\), the exact law is \(z=kt\). If no \(k\) works, two independent null readings realize every \(t>0,z\in\mathbb R\).

## Independent numerical checks

The [checker](envelope_check.py) imports only the public envelope routine from the solver. It solves the old and new full systems directly over rational numbers and verifies the residuals. A second computation constructs a symmetric generalized inverse \(W\) by exact \(H\)-orthogonalization in the original space, checking \(HWH=H,\ WHW=W\). The defect map \(I-HW\) detects incompatibility. For compatible loads the upper work is \(F^\top WF\). The signed center is \((s v^\top g+g^\top WF)/2\), with \(b=g^\top Wg-(v^\top g)^2/\beta\) for compatible \(g\). This checks the solver's reduced coordinates and separate rank tests. In particular, an old load with nonzero exterior part makes \(x\mapsto(x_I,w^\top x/d)\) surjective since \(w\) has the same nonzero exterior part. Multiplying the last scalar by \(d\) recovers the exterior action \(w^\top x\).

The [record](envelope_check.json) covers 288 randomized rational systems, 37 adversarial cases and 48 independent tetrahedral assemblies. There were 319 singular minimum matrices, 150 singular exteriors, 155 loads with a nonzero exterior component and 61 zero old loads. Both true totals were supported in every case. A further 14 malformed or inconsistent inputs were rejected.

| Exact check | Result |
|---|---:|
| Distinct systems, old and new full solves | 373 systems, 746 solves |
| Finite work, including zero-width ranges | 234, including 76 singletons |
| Unbounded work | 139 |
| Signed readings, counting repetitions | 2,560 |
| Distinct signed rows summed within systems | 2,140 |
| Signed singleton, bounded nonconstant, unrestricted | 928, 831, 267 |
| Signed lower-only, upper-only | 271, 263 |
| Strict joint inequalities, equalities | 445, 534 |
| Constructed endpoint, strict pair, extra maximum-work witnesses | 99, 116, 16 |
| Old and new solves for those witnesses | 462 |
| Incorrect enclosures | 0 |

The 16 extra witnesses test 13 incompatible probes at maximum work. Ten admitted every reading there. Three had a single excluded value and were tested on both sides. Extremal fixtures used exact powers up to \(2^{521}\). The checker compares rational centers, squared radii and one-sided endpoints. It verifies outward radical rounding at 0, 11 or 128 bits. It stops at the first disagreement.

### Stress and the exterior scale

Let \(y=sv+x\) be the true new displacement, \(m=sv+u/2\) the local midpoint and \(\alpha=s+w^\top u/(2d)\), using zero for the last quotient when \(d=0\). For finite work the audit verifies exactly that

\[
 (y-m)^\top Q(y-m)+(y-\alpha v)^\top E(y-\alpha v)=a/4 .
\]

For affine P1 tetrahedra, squared von Mises stress is bounded by \(3\mu_e/V_e\) times the element energy. Taking the fourth norm over elements gives a stress radius \(\sqrt{ca}/2\), where \(c\) bounds those constants. Only the **unregularized exterior moment** is multiplied by \(\alpha^4\). The new center adds the local moment at \(m\) and the regularizer \(\epsilon^4\) before taking the fourth root.

The physical cases add, remove or replace a tetrahedron against two retained ones. The checker assembles tensor strains independently and computes squared von Mises stress as \(3/2\) times the squared Frobenius norm of deviatoric stress. It tests the fourth power of the final bounds at three regularizers, using \(c=\max_e 3\mu_e/V_e\) over the new mesh. The 48 physical cases included 32 with finite stress enclosures and 16 returning only the regularizer floor. The remaining systems use synthetic energy seminorms to check the same triangle inequality. In total there were 469 stress checks. These checks establish no general attainability of stress endpoints.

## Replay

From the repository root with the pinned dependencies, the default command checks all counts and the digest of the regenerated rational data.

~~~sh
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 .venv/bin/python -m audit.envelope_check --check
~~~
