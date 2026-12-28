# Numerical guarantees on the three beam sizes

The model uses exact rational geometry and moduli. The statements concern the mathematical finite-element system for these data. [The main derivation](report.md) gives the local identities. This note gives the numerical steps in the two fastest implementations and explains how a full solve serves as an independent reference even when the ordinary floating answer lies outside the proposed bounds.

**A sharper constant is now available for the uncapped grids.** [The grid proof](grid.md#what-this-changes-in-a-residual-certificate) gives $(9+12n)\sqrt n$ for length $n$ with any transverse sizes and at most one hole per cube. [The inverse diagonal](diagonal.md) characterizes the best such constant on a fixed matrix. The measured reference studies used the conservative constants below.

## 1. An explicit stability bound

Write $\|v\|_K=\sqrt{v^\top K v}$. We need
$$
 \|v\|_\infty\le C\|v\|_K .
$$
Consider first a full rectangular array of unit six-tetrahedron cubes clamped at $x=0$. A cap, if present, has two permanent tetrahedra and zero to four fins. Let $M$ be the number of tetrahedra including this cap. All elements have equal Lamé parameters $\lambda_e=\mu_e$, $1/4\le\mu_e\le2$, volume $V_e\ge 1/100$, and diameter at most 2. These are assumptions of this reference checker. The primary geometric tests satisfy them. They are separate from the broader hypotheses for exact condensation.

Let $s=\|v\|_K$. In every tetrahedron the affine gradient $G$ obeys
$$
 \|\mathrm{sym}\,G\|_F\le s/\sqrt{2\mu_e V_e}\le 15s .
$$
Two affine fields agreeing on a common triangle have equal tangential derivatives in two independent directions. Their gradient difference thus has the form $a b^\top$ with $b$ normal to the face. Include the zero gradient across a clamped face. Since
$$
 2\|\mathrm{sym}(a b^\top)\|_F^2=\|a b^\top\|_F^2+(a^\top b)^2 ,
$$
a gradient jump has norm at most $2\sqrt2\cdot 15s\le45s$.

The six orderings in a cube form a connected graph under adjacent swaps, each crossing one triangle. Neighboring cubes have matching diagonals and share triangles. Both cap base tetrahedra meet beam triangles and each fin shares a triangle with the cap. Thus a simple path of at most $M$ tetrahedra leads from a clamped triangle to any desired vertex. Each visited gradient has norm at most $45 M s$. Walk from a vertex of the first face to one vertex on each next face, ending at the requested vertex. Each of the at most $M$ displacements along this walk uses a segment of length at most 2 inside a tetrahedron. This proves the estimate with $C=90 M^2$. The same bound holds for a principal block, by zero extension on additional prescribed coordinates.

If some body tetrahedra are absent, the reference checker admits at most one loss per cube and no cap. Reinsert each deleted tetrahedron at the same vertex displacements. No vertices are lost in these examples. For all six choices the element matrices of a unit cube satisfy
$$
  K_{\rm intact}\preceq256K_{\rm punctured}.
$$
[Exact elimination](editbounds/refine.py) checks positivity of the difference. At a positive pivot, completing the square reduces positivity to the Schur complement. At a zero pivot the entire remaining column must vanish, as otherwise one can make the form negative by varying the pivot coordinate. A negative pivot fails. This is a finite proof using the six explicitly assembled rational matrices. [CubeOrder](LocalEdit/CubeOrder.lean) gives a stronger estimate for the specified material. Add the inequalities over cubes and take square roots. Use $M$ **before** deletions and multiply $C$ by 16 when any hole is present. The constants are intentionally coarse.

## 2. Full-system reference independent of condensation

For any approximate field $w$, form the **actual** residual $r=F-Kw$ and $\rho=\|r\|_1$. With $e=u-w$,
$$
 \|e\|_K^2=e^\top r\le C\|e\|_K\rho,\qquad
 \|e\|_K\le C\rho,\qquad \|e\|_\infty\le C^2\rho.
$$
The middle inequality follows by division if the norm is positive and holds trivially at zero. A linear output $g^\top u$ has center $g^\top w$ and radius $\|g\|_1 C^2\rho$. The two probes have unit norm. The load one-norm is $11/20$ for the body alone and $43/20$ with the added cap force.

For an active element, with $q_e$ the squared von Mises stress,
$$
 \big|\sqrt{q_e(u)}-\sqrt{q_e(w)}\big|^2
 \le q_e(e)\le (3\mu_e/V_e)\,e_e^\top K_e e_e.
$$
The first inequality is the reverse triangle inequality for the norm of the deviatoric stress. The second follows by decomposing strain into volumetric and deviatoric parts. The sampled vector includes the same regularizer in both fields. Use the reverse triangle inequality for its fourth norm, then the second norm, and the sum of element energies. Since $3\mu_e/V_e\le600<25^2$, the stress radius is $25 C\rho$ about the rooted trial moment. This estimate covers the entire physical mesh.

[Refiner](editbounds/refine.py) copies or assembles the full active matrix, factors a banded Cholesky system and uses the factors for trial corrections. Each final field is an integer vector divided by $2^{288}$. The body has integral $60K,60F$. After refinement the code recomputes the full residual from scratch by reading 42-bit digits of the trial field. The checked absolute row bound for $60K$ is below $2^{17}$. Each signed 64-bit sparse product and partial row sum fits. Python integers accumulate the shifted contributions. The generally rational cap term is included exactly. The audit also compares the independently accumulated residual to the maintained one. The trial stress moment uses exact gradient differences in the body and rational gradients in the cap.

No estimate for the accuracy of Cholesky enters the proof. A failed refinement or an interval too wide to prove nesting is inconclusive. A reference interval disjoint from a candidate proves a failure. A mere overlap cannot certify containment.

## 3. Two paths to fast queries

**Cap.** Prepare 13 response columns for the unchanged interior, one for the load and 12 for the trace. The [fast preparation](editbounds/quick.py) uses a proposal and an exact residual separately for each column. With $A=60 K_{ii}$ and $F$ the correspondingly scaled column loads, it maintains $R=2^p F-A X$. For a proposed integer correction $D$ and shift $h$ update
$$
 X'=2^h X+D,\qquad R'=2^h R-A D,\qquad p'=p+h.
$$
Expansion proves the invariant. For $n$ interior variables the error of every column entry is at most $C^2 n\max |R|/(60\cdot2^p)$. The code requires this to be at most $2^{-56}$ and checks the signed integer ranges before narrowing. It propagates those entry enclosures through the condensed matrix, load and readings with Arb. The [integer polynomial contraction](editbounds/fast_setup.cpp) uses the same response bounds. It shifts the trace by a common dyadic point to reduce cancellation. Sorting the degree-four indices gives $\binom{16}{4}=1820$ coefficients for the 13 augmented trace variables.

The stored online array has 4,030 signed 64-bit words (32,240 bytes) plus wrapper state. [The compiled query](editbounds/fast.cpp) uses outward intervals with 48 fractional bits and wider intermediates. At each elimination step a strictly positive pivot interval justifies division and positive definiteness for the actual reduced problem. Elementary inclusion follows by rounding the extreme endpoint combinations outward. A second solve with the residual of an exactly represented trial point gives a new enclosure. Intersect it with the first. Evaluate the cached quartic and current local stresses, intersect the unregularized moment with $[0,\infty)$, add $\epsilon^4$, and take the fourth root outward using Arb. An empty intersection, unsupported parameters, failed pivot or range check cannot support a decision. The related [alternative implementation](editbounds/fast.py) prepares the trace with Arb and can fall back to the Arb query.

**Dispersed deletions.** Prepare the three anchor columns (load and two adjoints) by the same residual argument. The [ledger](editbounds/patch.py) then uses the verified local force balances and additive midpoint contributions of [Section 6](report.md#6-local-balance-without-a-dense-response-cache). No query calls the full reference routine. Anchor fields and per-cell metadata do require storage. The [arithmetic audit](audit/QUICK.md) gives more detail on ranges, compilation and exact comparisons.

## 4. What can be replayed

The [matched-size results](results/references.md) include an independent reference for each transition and an ordinary double-precision answer for comparison. For 180 body coordinates, exact sparse-field evidence checks the equations and outputs directly. For larger sizes, the [reference generator](scripts/large_truth.py) saves trial values, fourth moments and residuals. The [standard-library reader](scripts/reference_check.py) reconstructs each reference interval from those data, using integer square roots twice for the fourth root on a $2^{-384}$ grid.

[Reference](LocalEdit/Reference.lean) checks the gradient estimate under the path hypotheses and the residual argument. [ResidualBox](LocalEdit/ResidualBox.lean) connects a full system and its trial values to executable error-margin checks on unrounded and displayed intervals. The inputs include $C$, the load norm, the residual and trial values. [ResidualField](LocalEdit/ResidualField.lean) gives a stronger check when an actual trial displacement, sparse equations and stress maps are supplied. It recomputes the load norm, residual, work, point readings and stress. The theorem `assembled` connects these facts to isotropic elasticity given the explicit conversion from sparse rows to the matrix and the stability estimate.

A check of reported scalar values cannot establish that an external program used the right matrix. These two levels of evidence are kept separate. Even a full field check has a boundary at the submitted equations and the assumptions linking them to physical geometry, support and units.
