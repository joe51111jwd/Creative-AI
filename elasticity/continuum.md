# What it takes to certify the continuous solid

The main [local algorithms](report.md) certify the edited **finite-element equations**. A small residual in those equations places no bound on the part of the load invisible to the finite-element tests. See the [indistinguishable continuous loads](report.md#why-discrete-inputs-do-not-certify-the-continuum) for a proof.

This extension specifies additional information that suffices. The [Lean source](continuum/Transfer.lean) proves nine algebraic results about arbitrary test and stress spaces. [Six checkers accepted the export](results/kernel-transfer.json). A separate [fully worked example](scripts/layers.py) illustrates the difference between the continuous and discrete answers using **1,024 fresh, rational, 3D brick solves**. The analysis identifying the spaces, integrals, loads, inequality constants and analytic solution is given below. Those identifications and the Python calculation are outside Lean.

## 1. Assumptions for each edited body

Use the actual domain, geometry, restraints, traction, boundary partition and body load of the edited solid. Assume well-posed linear elasticity, for example a bounded Lipschitz body, homogeneous essential data suppressing all rigid modes on every component with a Korn inequality, and bounded, measurable, uniformly positive definite, symmetric elasticity tensor $\mathbb C$. Work on the space $V$ of conforming $H^1$ displacements satisfying the restraints. Let $F,G\in V^*$ be the load and a desired scalar reading. Let $S$ be square-integrable symmetric stresses, identified almost everywhere. Define
$$
Tq=\mathbb C\varepsilon(q),\qquad
B(s,t)=\int_\Omega s:\mathbb C^{-1}t,\qquad
Q(s)=B(s,s).
$$

The exact weak solution $u$ satisfies $B(Tu,Tq)=F(q)$ for **every** $q\in V$. To use the following bounds, supply conforming trials $v,w$ and admissible stresses $y,z$ such that
$$
B(y,Tq)=F(q),\qquad B(z,Tq)=G(q)\quad(q\in V).
$$
Work and stress require only $v,y$. In practice these hypotheses demand a rigorous balance check including interior and boundary tractions, body forces and interface conditions. A nodal equilibrium certificate alone supplies no such check. Removed material is absent from the domain. A new free boundary has zero traction. A lost restraint can invalidate the support hypothesis.

The formulas apply to bounded point averages such as a tip face mean. A point evaluation in 3D generally has no finite energy norm. A value at one point requires additional regularity and an appropriate estimate, or separate structure as in Section 4.

## 2. Two ways to transfer the guarantee

Write $W=F(u)$, $L=2F(v)-Q(Tv)$, $d=Q(y-Tv)$ and $m=(Tv+y)/2$. Expansion and balance with $u,v$ give
$$
 W-L=Q(Tu-Tv),\qquad Q(y)-W=Q(y-Tu),\qquad
 Q(y)-L=d .
$$
In particular $L\le W\le Q(y)$. The exact error $Tu-Tv$ is orthogonal to $y-Tu$. Thus $Q(Tu-m)=d/4$, the Prager–Synge identity. Using equilibrium again,
$$
G(u)-F(w)-B(z-Tw,m)=B(z-Tw,Tu-m).
$$
Cauchy–Schwarz gives the **center and radius**
$$
 F(w)+B(z-Tw,m)\ \pm\ \tfrac12\sqrt{Q(z-Tw)\,d}.
$$
These formulas allow arbitrary admissible trials. No displacement accuracy target is required to make the inequalities valid.

For stress, choose a finite set of bounded linear maps $M_i$ into the six physical stress components. Assume that for every stress $s$
$$
 \sum_i \operatorname{VM}(M_i s)^2\le c Q(s),\qquad c\ge0.
$$
Use the same observation regions on both sides of a comparison. With $\eta=10^{-3}$ the smooth observable and radius are
$$
 S_\eta(s)=\left(\eta^4+\sum_i\operatorname{VM}(M_i s)^4\right)^{1/4},\qquad
 |S_\eta(Tu)-S_\eta(m)|\le \tfrac12\sqrt{c\,d}.
$$
Indeed, apply the reverse triangle inequality in $\ell^4$ to the list of von Mises norms with one constant entry $\eta$. Bound the individual differences by the von Mises seminorm of each stress difference and use $\|\cdot\|_4\le\|\cdot\|_2$. Clip the lower endpoint at zero. For disjoint averaging regions $D_i$ within isotropic pieces of shear modulus $\mu_i$, take $c=\max_i 3\mu_i/|D_i|$. Jensen's inequality on each average and the deviatoric part of the complementary energy give this constant since $\operatorname{VM}(s)^2=\tfrac32|\operatorname{dev}s|^2\le 3\mu_i\,s:\mathbb C^{-1}s$. This controls a smooth aggregate of finite observations. It does not control the essential supremum of stress.

**If only output intervals and energy budgets are available**, take $v$ to be the exact conforming Galerkin solution with the same force and integration, and $w$ any test in its Galerkin space. Suppose the discrete intervals are $[L_W,U_W],[L_G,U_G],[L_S,U_S]$ for $F(v),G(v),S_\eta(Tv)$ and the rigorous squared budgets satisfy $d\le E$ and $Q(z-Tw)\le D$. Then use
$$
 [L_W,U_W+E],\quad
 [L_G-\sqrt{ED},U_G+\sqrt{ED}],\quad
 [\max(0,L_S-\sqrt{cE}),U_S+\sqrt{cE}].
$$
Testing with $v$ gives $L=F(v)$. Testing with $w$ gives $G(u)-G(v)=B(z-Tw,Tu-Tv)$. The stress argument above applies directly to $Tu-Tv$. These are the hypotheses and conclusions of `ElasticTransfer.Form.lift`, up to optional clipping. All data and any numerical error in the budgets, root evaluations and interval endpoints must be enclosed.

## 3. Where locality is available

Suppose old exterior witnesses, extended by zero, have work $P(q)+H(q)$ against every $Tq$, with $H$ the interface traction term. Find new local witnesses giving $R(q)-H(q)$ for the new interior and extend them by zero. Their sum balances $P+R$ by linearity, as proved by `glue`. The displacement trials must also match traces. With a fixed interface, fixed exterior and fixed observation partition, previously integrated exterior quadratic costs, pairings and fourth moments of the center can then be reused. If a family of traces is allowed, the exterior data must represent all the required trace responses and contractions.

Finding such witnesses can fail locally. A cut can obstruct the transmission of forces or expose an old traction on a new free surface. A changed goal or support can require global work. In that case enlarge the region or recompute the witnesses and support check. A full *discrete* solve alone cannot close this gap. There is no unconditional edit-only continuum algorithm here.

## 4. A solid with a known continuum solution

Take $\Omega=(0,L)\times(0,1)^2$ with the face $x=0$ clamped, sides free, body force $e_x$, and traction $(2-L)e_x$ on the far end. There is one conforming trilinear brick per layer $[x_j,x_{j+1}]$ of width $h_j$. Use $\lambda=0,\ \mu_j=E_j/2>0$. The traction changes along with the tip. The total axial load remains two. This choice is part of the special example.

The exact stress has only an $xx$ component $t(x)=2-x$. The exact displacement has only an axial component
$$
 u_x(x)=\int_0^x\frac{2-s}{E(s)}\,ds .
$$
It vanishes at the clamp, is continuous, obeys the constitutive law and gives continuous normal traction across every material jump. The negative divergence and boundary tractions equal the loads, proving weak balance. Let $m_j=2-(x_j+x_{j+1})/2$. The trial with slope $m_j/E_j$ on each layer is the **full 3D Galerkin solution**. For any trilinear vector test, $\partial_x q_x$ is independent of $x$ within a layer and $t-m_j$ integrates to zero there. Thus the residual vanishes on every test. Also, the trial matches the exact displacement at every node.

Use $y_{xx}=t$ and zero other components. The discrete work, tip mean and squared gap are
$$
 W_h=\sum_j h_j m_j^2/E_j,\qquad
 P=\sum_j h_j m_j/E_j,\qquad
 d=\sum_j h_j^3/(12E_j).
$$
The work interval is $[W_h,W_h+d]$. The tip face mean has $z_{xx}=1$, realized exactly by the trial with slope $1/E_j$. Hence $[P,P]$ also gives any axial tip point here, by the axial solution.

For the volume mean of axial displacement use $z_{xx}=(L-x)/L$ by integration by parts. Take $w$ with the average of that stress divided by $E_j$ as slope. Then $z-Tw=(Tu-Tv)/L$ and $G_h=(W_h+(L-2)P)/L$. The center formula gives $[G_h,G_h+d/L]$. True work and true mean attain their upper endpoints.

For stress, use the average tensor on each **half-layer**. The trial gives $m_j$ twice. The actual axial averages are $m_j\pm h_j/4$ and the hypercircle center gives $m_j\pm h_j/8$. Here $c=\max_j 3 E_j/h_j$. The transfer bound deliberately uses the center and radius. For this solvable example a further exact fourth-moment sum would also give the true smooth output directly.

### Updates and tests

Push a prefix of the sums, maximum and length on adding a layer. Pop on removal. Replace only the top on a move. These edits cost a constant number of arithmetic operations, amortized for dynamic storage, with memory linear in the number of layers. Bit complexity can grow with input data. Undoing an edit restores the exact prefix. Trial and true fourth powers are rational. The two roots used by the bound are rounded outward on a $2^{-160}$ grid by integer comparisons, with a separate outward binary64 check.

The [archive](results/layers.jsonl.gz) and [summary](results/layers.json) cover 338 additions, 331 complete removals and 355 moves in a random walk of 5 to 16 layers. Seed 2026122923 draws widths in $[9,27]/256$, moves by one to three units of $1/256$, and moduli in $\{1/2,1,\ldots,4\}$. The walk visits 630 distinct stacks. Merging adjacent equal materials gives 628 distinct physical profiles. For example, zero-based steps (87, 624) and (337, 509) describe the same solids within each pair, with different observation partitions. Comparing the aggregate across such partitions measures the sampling change too.

For every edit, `global_q1` freshly assembled and solved all 60 to 192 free components with exact arithmetic. It reused element templates. Across 127,980 equations every residual vanished. All discrete outputs matched the incremental calculation. A [tensor Simpson test](tests/test_continuum.py) independently integrates all 152 allowed brick templates. `exact_continuum` separately integrates the piecewise quadratic displacement and the stress averages exactly. The last entry of each `truth` and `trial` record is the **fourth power**, while the interval is for its fourth root.

| Continuous output | Median relative width | 95th percentile | Maximum | Q1 differs from continuum |
|---|---:|---:|---:|---:|
| Work | 0.01488% | 0.02715% | 0.03158% | 1,024 |
| Tip mean | 0 | 0 | 0 | 0 |
| Volume mean | 0.07108% | 0.1053% | 0.2122% | 1,024 |
| Smooth stress | 5.450% | 10.05% | 11.37% | 1,024 |

Widths are raw full width over the absolute true value. The 95th percentile uses nearest rank. **No misses** occurred in 4,096 raw and 4,096 displayed intervals. In five alternating paired runs, median elapsed times per 1,024 updates were 22.99 ms incremental and 89.16 ms rebuilding the same formula. The median paired speedup was 3.77×. The separate single validation pass over the 1,024 global rational Q1 solves took 7.695 s. That pass had a different job and is excluded from the speed ratio.

Run `python -m scripts.layers` from the full project with python-flint 0.9.0 to recompute the complete evidence. These tests are separate from the tetrahedral benchmarks.
