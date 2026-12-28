# How much can an inverse diagonal certify?

A different preparation is possible when the points of interest are chosen **after** the old solve. It uses one displacement vector and one additional scalar per free coordinate. The [1,024-step test](results/diagonal.md) gives a warning about using so little information. Every tested component interval contained the truth. Every one also contained zero.

[Exact norm](geometry/Forces.lean) · [Bound](geometry/Diagonal.lean) · [Sharpness](geometry/Sharp.lean) · [Grid theorem](geometry/Repair.lean) · [Concrete weights](geometry/Prepared.lean) · [Implementation](scripts/diagonal.py)

## 1. The best constant for a fixed matrix

Suppose $K$ is a finite real symmetric positive definite stiffness on a nonempty set of free coordinates. Write $R_i=K^{-1}e_i$ and $D=\max_i (R_i)_i$. The same $D$ is the **least** constant in each of
$$
   \|v\|_\infty^2\le D\,v^\top K v,\qquad
   \|v\|_\infty\le D\,\|Kv\|_1 .
$$
Indeed $v_i=\langle R_i,v\rangle_K$ and $\|R_i\|_K^2=(R_i)_i$. Cauchy–Schwarz proves the first inequality. With $v^\top Kv\le\|v\|_\infty\|Kv\|_1$ it implies the second. Take $v=R_i$ at a maximizing index. Its $i$th reading is $D$, its energy is $D$ and its residual norm is one. Thus both bounds are attained. Lean formalizes both directions in `Response.exact_norm` and `Response.attained`.

On the [unit-cube grids](grid.md) of length $n$ the energy estimate gives $D\le n(9+12n)^2$, independent of either transverse dimension, even with one hole per cube. For the intact $n\times2\times2$ beam, a bent field with tip value $n^2/2$ and energy $7n$ proves $(R_i)_i\ge n^3/28$ **at that tip**. It follows that even a unit nodal force can give cubic displacement growth. [Lower](geometry/Lower.lean) computes the strain and energy using the grid stiffness, and `Response.actual_load` gives the load-response inequality. This is a sharp exponent, with a gap between the constants.

## 2. A bound for any later sparse measurement

Let $A$ be the prepared SPD stiffness, $K$ the current SPD stiffness on the same coordinates and $\gamma>0$ a certified number with $A\preceq\gamma K$. Store nonnegative $t_i$ with $t_i^2\ge (A^{-1})_{ii}$. Use
$$
   h(b)=\sum_i t_i |b_i|,\qquad r=f-Kw,\qquad \eta=h(r),\qquad L=f^\top w+w^\top r .
$$
Here $w$ can be any trial. Write $u=K^{-1}f$ and $e=u-w$. The coordinate inequality for $A$ gives $|b^\top v|\le h(b)\sqrt{v^\top Av}$. Apply it with $v=e$, $b=r$ to get
$$
 \|e\|_K^2=r^\top e\le\eta\sqrt{\gamma}\,\|e\|_K .
$$
Use $f^\top u=L+\|e\|_K^2$ and apply the same inequality with an arbitrary $b$. This proves all of
$$
 L\le f^\top u\le L+\gamma\eta^2,\qquad
 |e_i|\le\gamma t_i\eta,\qquad
 |b^\top u-b^\top w|\le\gamma h(b)\eta .
$$
For the grids of Section 1 with $A$ intact, $\gamma=11$ suffices. For the regularized fourth root $S$, the energy-to-stress factor is $\sqrt{18}$ on these cells. Thus
$$
  \max\{0,S(w)-15\eta\}\le S(u)\le S(w)+15\eta
$$
because $18\cdot11<15^2$. The theorem states the lower bound before clipping. The zero bound follows from nonnegativity of the rooted quantity. The Lean theorem `Grid.from_diagonal` applies to all masks, all loads, all trial vectors and all signed probes under its diagonal certificate.

If $Aw=f_0$, then $r=(f-f_0)+(A-K)w$ is supported only on the changes. On each edit, add the changes to $r_i$ **before** updating $t_i|r_i|$ for each affected coordinate. Maintain $L$ and the trial stress moment by adding or deleting the corresponding terms. Exact restoration cancels them. A new sparse row costs $O(|\operatorname{supp} b|)$ arithmetic. An edit costs the work to process its changed elements and the touched residual entries. The one-time diagonal computation may require many solves. The cost bound assumes indexed access and fixed arithmetic costs, as in [the main report](report.md#1-model-observables-and-assumptions).

**Concrete case.** For the $2\times2\times2$ example, [Weights](geometry/Weights.lean) and [Prepared](geometry/Prepared.lean) check 54 unit-load equilibrium columns and the original loaded equilibrium. They also check for each integer upper numerator $q_i$ that
$$
  ((q_i-1)/2^{160})^2 < (A^{-1})_{ii}\le(q_i/2^{160})^2,\qquad q_i>0 .
$$
`Walk.Prepared.every_mask` now proves the residual identity and the simultaneous enclosure for every allowed mask and any load increment, using those actual weights and field. There are $7^8=5{,}764{,}801$ mask codes, including pairs with identical action after clamping. This is a uniform theorem. Python was tested on 1,024 distinct states. [The generator](scripts/weight_data.py) separately compares the retained values to those in the numerical run.

## 3. Is the work ceiling improvable?

Consider the specific relaxation in which only $\gamma$, $r$ and the **exact** positive $t_i=\sqrt{(A^{-1})_{ii}}$ are fixed. Allow all SPD pairs $A,K$ with $A\preceq\gamma K$. Then
$$
  \sup r^\top K^{-1}r=\gamma h(r)^2 .
$$
The upper bound was proved in Section 2. Set $z_i=t_i$ when $r_i\ge0$ and $z_i=-t_i$ otherwise. For $0<\delta\le1$ choose
$$
   A^{-1}=\delta\,\operatorname{diag}(t_i^2)+(1-\delta)zz^\top,\qquad K=A/\gamma .
$$
This is admissible, preserves every diagonal entry and gives a correction at least $(1-\delta)\gamma h(r)^2$. Send $\delta$ to zero. [`Response.sharp`](geometry/Sharp.lean) proves the least-upper-bound statement without requiring a singular matrix as a candidate.

This relaxation forgets the mesh, element pattern, known old equilibrium, locality and any other accessible data. It says nothing about sharpness for the actual beam. The [force-balance and stress-adjoint methods](taylor.md) exploit much more information and achieved substantially smaller widths.
