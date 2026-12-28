# When can a strictly better feasible design exist?

Use the [one-field completion model](../envelope.md). Let \(T=U-\gamma\) and \(Z=L-\eta\) be finite. We seek **one** supported completion with strictly better work \(t<T\) and signed correction \(z\le Z\). This test is exact in the relaxed matrix model. A feasible completion need not come from a mesh. If \(U\) only bounds the incumbent from above, beating \(U\) need not beat the incumbent.

There is no solution for \(T\le0\). Henceforth \(T>0\). If \(r=0\), the only pair is \((0,0)\), so require \(Z\ge0\).

## Finite work

Suppose \(Hu=r\), so \(a=u^\top r>0\). If \(Hy=q\) is inconsistent, every signed value occurs at \(t=a/2\) and at any other \(0<t<a\), so the answer is yes. Otherwise use \(b=y^\top q\), \(h=u^\top q\), \(D=ab-h^2\).

* **\(D>0\).** Put \(s=\min\{T,\ a(1-h/\sqrt{ab})/2\}\). Require
\[
 Z>\frac{hs-\sqrt{Ds(a-s)}}{a}.
\]
For \(0<t<a\), the [strict ellipse](../envelope.md#3-finite-work-and-the-joint-ellipse) gives an open vertical interval whose lower boundary is the displayed expression with \(t\) replacing \(s\). This strictly convex function is minimized at the second argument of the minimum, by differentiation. The infimum is never attained, even if \(t=a\) is allowed, since the reading there would be \(h\), strictly higher. For rational tests the unconstrained minimum is \((h-\sqrt{ab})/2\). Choose the \(T\) branch when \((a-2T)\sqrt{ab}>ah\). Comparing \(x|x|\) preserves order and removes the radical.
* **\(D=0\).** Then \(z=ht/a\). If \(h=0\), require \(Z\ge0\). If \(h>0\), require \(Z>0\). If \(h<0\) and \(T\le a\), require \(Z>hT/a\). For \(h<0,\ T>a\), require \(Z>h\), or \(Z=h\) with the maximum work attainable.

For that last tie use [the endpoint test](ENVELOPE.md#a-test-for-the-upper-endpoint). Write \(B'=B-ff^\top/(v^\top f)\), taking \(B'=B\) when \(v=0\). The endpoint occurs iff \(u^\top B'u>0\) or \(n^\top B'n>0\) for some \(n\in\ker H\). Indeed the possible endpoint fields have correction \(u+n\). The new minimum is positive on the required span. The old minimum is positive there iff \((u+n)^\top B'(u+n)>0\), by eliminating the \(v\) direction. Positivity of \(B'\) in the semidefinite sense gives the test.

## Unbounded work

If \(Hu=r\) is inconsistent, use [the parabolic description](../envelope.md#4-unbounded-work-with-finite-one-sided-readings). Without a \(k\) for which \(Hy=q-kr\) is solvable, every \(t>0,z\in\mathbb R\) occurs. Otherwise let \(b=y^\top(q-kr)\). For \(b>0\) require \(Z>ks-\sqrt{bs}\), where \(s=T\) for \(k\le0\) and \(s=\min(T,b/(4k^2))\) for \(k>0\). This minimizes the open lower boundary \(kt-\sqrt{bt}\) by differentiation. For \(b=0\) use \(z=kt\) directly. Require \(Z>kT\) for \(k<0\), \(Z\ge0\) for \(k=0\), and \(Z>0\) otherwise.

## The two screens

[The sufficient screen](../editbounds/joint.py) tests the work floor, a strict marginal violation and a sufficient strict separation of the finite ellipse. It can retain a provably impossible case. For \(a=b=1,h=0,T=1/10,Z=-3/10\), the lower boundary at \(T\) equals \(Z\). Every \(0<t<T\) requires \(z>Z\). The strict separation test retains this tangent case.

[The independent check](joint_complete.py) also optimizes directly over two correction coordinates. It maximizes a piecewise quadratic slack by testing its vertex and endpoints, and constructs supported completions for positive answers. The nonconstant finite examples use \(a=1\). On 22 examples with both signs, three old-load configurations and 91 threshold pairs, [the two tests agreed](joint_complete.json) in all 12,012 cases. Of 5,568 impossible cases this screen discarded 4,950 and retained 618. It retained all 6,444 explicitly realized cases. These fixtures flip both the requested sign and the correction coefficients, preserving the normalized correction. [Further tests](../results/joint-exact.md) also reverse the effective correction.

[The exact decision rule](../editbounds/joint_exact.py) also passed a mixed-probe check on 1,820 of those threshold instances. For singular patches with an outside load, we transformed the two coordinates by \(\left(\begin{smallmatrix}2&1\\1&2\end{smallmatrix}\right)\), scaled all work data by \(37/17\), and reduced a dependent target, a full basis and a zero row together. Reversing the four probes gave identical rules after restoring the order. Both orders retained all 1,112 feasible cases and excluded the 708 impossible cases, including 48 classified as tangent. These are finite checks separate from the Lean proofs.

~~~bash
.venv/bin/python -m audit.joint_complete
~~~
