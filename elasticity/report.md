# Certified output bounds after a local edit in 3D elasticity

**The sharp distinction is what information survives the previous solve.** With exact data, a supported problem and a fixed prepared interface, a local solve permits arbitrarily tight bounds on all the requested *discrete* outputs. The old displacement by itself gives no finite universal upper bound, even if the entire old element stress and support reaction arrays are available. A family of conforming solids below makes every uninspected group of elements potentially decisive.

**Practical choice.** Use a fixed trace when successive designs change the same region. Use selected inverse columns when the edit can move. For dispersed deletions that pass a local force balance test, cheap additive bounds work with storage linear in the number of nodes. These three choices have very different setup costs, stress widths and behavior along long chains.

**If all you kept is one exact field**, the [one-field theorem](envelope.md) characterizes the strongest work and signed-reading ranges under a specified relaxation of the unknown exterior. It also gives an estimate of global smooth stress if two old summaries are available. The [three-patch comparison](results/envelope.md) quantifies what extra knowledge of the neighborhood buys.

The [measured results](results/README.md), [Lean proof guide](LEAN.md), [reproduction commands](REPRODUCE.md) and [independent audits](audit/README.md) accompany the arguments here. [A small example](scripts/demo.py) runs with Python and python-flint alone.

For the example with the fewest external assumptions, see [the grid derivation](grid.md). It proves stability on the entire perforated grid family with sharp length dependence, then checks 1,024 full solutions and a [decision for every value of one constraint](results/tiny.md#exactly-where-the-winner-changes). [The inverse diagonal](diagonal.md) offers a further alternative for sparse probes chosen after preparation.

For genuinely continuous work and bounded measurements, [the transfer argument](continuum.md) states the additional assumptions and gives a separate test of 1,024 layered solids.

## 1. Model, observables and assumptions

We use small-strain, static elasticity, homogeneous essential conditions eliminated exactly and a symmetric assembled stiffness. With prescribed nonzero displacements, first apply a known lifting and carry its affine contributions to forces, reactions and observables. All baseline examples use homogeneous data. We assume the input mesh and ties describe the intended model. The code checks many algebraic conditions but does not certify a CAD repair, lack of self-intersections, mesh quality, or the physical validity of a changed load.

The main Python models are conforming, affine four-node tetrahedra with positive volume, scalar displacement restraints, isotropic element moduli $\mu>0,\ 3\lambda+2\mu>0$ and exact integration. Vertex numbering can have either orientation. With engineering shear strains $e$, elastic work is
$$
 u^\top K u=\sum_e V_e [\lambda_e(\mathrm{tr}\,\varepsilon_e)^2+
                         2\mu_e\,\varepsilon_e:\varepsilon_e].
$$
There is no factor of $1/2$ in work. For a supported design, $K$ is positive definite on the active free variables. Section 4 gives the extension to mechanisms. A removed element contributes **zero**, and its stress sample vanishes. We delete orphan coordinates. Any disappearing load or measurement requires an explicit physical decision.

For the changed design B use its actual load $F$, including the edit's load change. The observables are $C=F^\top u$, signed linear measurements $\ell_j^\top u$, and
$$
 S_\epsilon(u)=\left(\epsilon^4+\sum_{i=1}^s q_i(u)^2\right)^{1/4},
 \quad q_i(u)=\mathrm{VM}(\sigma_i(u))^2,\quad \epsilon=10^{-3}.
$$
For stress components $a,b,c,d,e,f$ in the order $xx,yy,zz,xy,yz,xz$,
$$
 q=\tfrac12[(a-b)^2+(b-c)^2+(c-a)^2]+3(d^2+e^2+f^2).
$$
Each P1 element has a single constant stress sample. We set the maximum over no stress samples to zero. The choice is smooth even at zero stress. It satisfies $\max_i\mathrm{VM}_i\le S_\epsilon\le(\epsilon^4+s\max_i\mathrm{VM}_i^4)^{1/4}$. Thus a stress upper limit on $S_\epsilon$ controls the sample maximum, and a failed smooth-stress constraint alone need not imply a failed maximum constraint. The aggregate is unweighted and changes with sample count. Fixed nonnegative weights can multiply the quartic terms if the error constants are changed consistently. A comparison across unrelated meshes needs an explicit sampling or weighting convention.

A point component in a known tetrahedron is a sparse row of barycentric interpolation weights. Signed combinations and multiple points work directly. The [point helper](editbounds/points.py) checks containment and computes the weights in a supplied active cell. When its containing element changes, compute the row again. A [test of two fixed non-nodal probes](results/points.md) also covers displacement magnitudes. Values at removed nodes and a continuum maximum at an unspecified surface are different requests.

All arithmetic counts below count scalar operations with fixed accuracy, direct access to stored blocks and a bounded number of requested outputs. They exclude identifying changed cells from two full files. Hash lookups are expected constant time. Reading a full design, setting up a global response, increasing precision on nearly singular inputs, and growing integer bit lengths can all introduce dependence on model size. No claim of uniformly bounded bit complexity or uniformly fast certification is made.

## 2. An edit-local query after preparing an exterior

Let $y$ denote unchanged interior variables, $t$ the old interface trace, and $x$ all unknowns in the new local system. Let $t=R x$ express the kinematic tie. Usually $R$ is a selector and $x$ contains trace and private coordinates. Rectangular interpolation, reduced constraints and extra zero columns for new nodes also work. The fixed exterior has matrix and load
$$
 K_E=\begin{pmatrix}A&B\\B^\top&D_0\end{pmatrix},\qquad \binom{f}{g_0}.
$$
The candidate contributes local matrix $D$, load $g$, any extra observation rows and the new stress operators. Split the element set disjointly between the two regions. Put all cells that can change in the local region, including the full star of every moved node. Count each force once. The fixed part has to retain the same trace geometry, constraints and coefficients. In this section $A$ is positive definite.

### Preparation

Use one factorization with $1+\dim t$ right-hand sides to obtain $c=A^{-1}f$, $L=-A^{-1}B$. Store
$$
 S_0=D_0+B^\top L,\qquad b=g_0-B^\top c,\qquad c_0=f^\top c.
$$
For each exterior measurement $p^\top y+q^\top t$ store the affine row $(p^\top c,\ p^\top L+q^\top)$. Apply the same operation to every exterior stress component, temporarily producing matrices $U_i$ such that stress is $U_i z$ for $z=(1,t)$.

Let $W$ be the symmetric matrix of the displayed von Mises quadratic and let $a(z)$ list the products $z_jz_k$ for $j\le k$. Pack $U_i^\top WU_i$ into $d_i$ by adding both off-diagonal entries. Store only
$$
 H=\sum_{i\in E}d_i d_i^\top .
$$
Indeed $q_i=d_i^\top a(z)$, so $\sum_{i\in E}q_i^2=a(z)^\top H a(z)$. This is why a global stress output requires no exterior stress traversal per query. Sorting all four indices of the monomials further reduces the number of coefficients. Centering the polynomial at a convenient dyadic trace changes neither its degree nor this identity.

### Query and proof

Build and solve the small system
$$
 Mx=J,\qquad M=D+R^\top S_0 R,\qquad J=g+R^\top b .
$$
Substitution of $y=c+LRx$ solves the first block equation $Ay+BRx=f$ identically. The second equation is then exactly $Mx=J$. The correspondence works in both directions. Under positive semidefinite element assembly and $A>0$, nonsingularity of $M$ proves support of the whole system. Local displacement reconstruction is sufficient for all requested outputs,
$$
 \begin{aligned}
 C&=c_0+J^\top x,\\
 u_j^{\rm obs}&=(p_j^\top c,\ p_j^\top L+q_j^\top)z+\ell_{j,\mathrm{loc}}^\top x,\\
 S_\epsilon^4&=\epsilon^4+a(z)^\top H a(z)+\sum_{i\in\mathrm{loc}} q_i(x)^2,
 \qquad z=(1,Rx).
 \end{aligned}
$$
The first formula follows by inserting $y$ in the total load work and using $f^\top L=-c^\top B$. The exterior formula also handles empty local element lists when support remains.

With $t_0=\dim t$, $k=\dim x$, $m$ local elements, and sparse element maps, classical arithmetic for a dense tie is $O(k^3+t_0^2 k+t_0 k^2+(1+t_0)^4+m)$, plus observation evaluation. Local dense stress maps instead cost $O(mk)$. For a selector and fixed small port this has no online factor of the global variable count $N$. The Gram has $p^2$ entries with $p=(t_0+1)(t_0+2)/2$, or $\binom{t_0+4}{4}$ grouped coefficients. Classical preparation can cost $O(s_E p^2)$ in addition to the global factorization and solves. An oversized trace can defeat the method. In the 12-coordinate cap example, $p=91$ and the grouped polynomial has 1,820 coefficients.

There is no assumption that an edit is a small perturbation in operator norm. Edits may add or remove whole tetrahedra with private nodes. An interface moved outside the prepared patch invalidates this setup. Enlarge the patch or use Section 5.

## 3. How to certify a numerical query

Three general implementations share the exact identities. For the specialized beam accelerators, the integer rounding and residual checks are derived in [Numerical guarantees](validation.md). Their timed queries use a compiled interval solve at fixed precision or a reversible sum of local balance bounds. The [matched-size reference study](results/references.md) gives a separate residual certificate for full reanalysis. A numerical comparison against a double-precision solve alone can be misleading.

* [Exterior](editbounds/general.py) assembles exact element matrices and uses rigorous Arb balls for preparation and online operations. Successful preconditioned solves with nonempty right-hand sides enclose the solution and certify nonsingularity. A failed solve, nonfinite result or failed radius test cannot decide a screen. Increase precision, use exact rank-aware elimination or run a verified full solve.
* [RationalExterior](editbounds/singular.py) uses exact elimination and integer fourth-root bracketing. An empty exterior yields a full exact re-solve suitable for small inputs.
* [Port](editbounds/port.py) uses an exact prepared rational cache. It checks a numerical proposal with exact rational inequalities, then propagates explicit error radii. Its formulas follow the statement of [`LocalEdit.Port.guaranteed`](LocalEdit/VerifiedQuery.lean). The [port study](results/port.md) includes rectangular transfers and three types of physical or algebraic constraints.

For the third route, choose any approximate solution $v$, approximate inverse $P$, and component radii $\rho\ge0$. Set $T=|I-PM|$, $d=|P(J-Mv)|$ entrywise. Require
$$
 \max_i\sum_j T_{ij}<1,\qquad T\rho+d\le\rho.
$$
A vector in $\ker M$ would satisfy $|x|\le T|x|$, which forces $x=0$ by the strict row bound. For the unique solution, $|x-v|\le T|x-v|+d$. If any component exceeds its radius, take the largest excess $\delta>0$. Its attaining row gives $\delta\le(\sum_j T_{ij})\delta<\delta$. Thus all components are enclosed. The zero-dimensional system is immediate. No accuracy or invertibility of the proposed $P$ is assumed before these tests.

For a linear map $B$ the image radius is $|B|\rho$. For product centers $a,b$ and radii $r,s$, the product radius is $|a|s+r(|b|+s)$ by expansion and the triangle inequality. Applying those two rules to the displayed work, rows, packed monomials and local stresses proves the final endpoints. For the fourth root intersect its moment with $[0,\infty)$, then use monotonicity.

### Convergent local refinement and exact signed ranges

With exact cache and local data set $H=I-PM$, $b=P(J-Mv)$ and use
$$
 v'=v+b,\qquad \rho'=|H|\rho.
$$
The next preconditioned residual is $H b$. Hence $|H|\rho'+|Hb|\le |H|(|H|\rho+|b|)\le\rho'$. The new box is contained in the old one because $|v'-v|+\rho'\le \rho$. The maximum radius after $t$ steps is at most $\|\,|H|\,\|_\infty^t\|\rho\|_\infty$. This is a precision improvement at one fixed design. It is separate from propagation through design edits. With rounded updates, repeat the certificate test on the actual values.

For an exterior reading $a_0+a^\top R x$ plus a local row $q^\top x$, use
$$
 \delta=|R^\top a+q|^\top\rho .
$$
This bound is attained on both sides by adding and subtracting the radius vector with the signs of the combined coefficients. Those corners belong to the coordinate box. They need not solve equilibrium. The radius cannot exceed $|a|^\top |R|\rho + |q|^\top \rho$, and cancellation can make it zero. [Lean verifies attainment and dominance](LocalEdit/Signed.lean), [the refinement](LocalEdit/Correction.lean), and [the Python checker](editbounds/correction.py) implements both. The checked trial itself remains visible to the caller.

For a supported rational finite problem, exact local elimination is also possible. Its linear outputs are rational, and bisection or integer fourth-root bracketing makes the stress radius arbitrarily small. Conditioning may make this expensive. For a persistent interval uncertainty in physical data or a cache at fixed precision, arbitrarily small widths need not be attainable.

All claims are about the exact represented data. Python floats mean their stored binary values. Use exact rationals or decimal strings for decimal specifications. An outward binary64 export is available for display. A rounded decimal copied from a report is unsuitable as a proof endpoint unless rounded in the correct direction. The mathematical theorems do not verify the Python interpreter, C++ compiler, data extraction, arithmetic libraries or floating environment. See [the audit record](results/README.md) for the actual defects found and the limits of the checks.

## 4. Zero stiffness, singular systems and compatibility

Omit absent elements entirely. Restrict the model to incident nodes. A prescribed load on a removed node is an invalid model unless explicitly removed or transferred. Adding a tiny positive modulus would change the question.

For a finite symmetric positive semidefinite stiffness, equilibrium exists exactly if $F$ is orthogonal to $\ker K$. Necessity follows by multiplying by a null vector. Sufficiency follows from $\mathrm{range}(K)=(\ker K)^\perp$. If $u$ is a solution, all solutions are $u+z$ with $z\in\ker K$. Hence

* compliance is unique since $F^\top z=0$,
* a linear measurement is unique exactly when $\ell^\top z=0$ for every such $z$. Otherwise its range is all of $\mathbb R$ by scaling a witnessing mode,
* each active element strain of $z$ is zero, since a sum of nonnegative elastic energies is zero and each element material is strictly positive on strains. Stress and $S_\epsilon$ are unique.

If the exterior interior block $A$ is singular, every null vector $z$ of $A$ has $B^\top z=0$. In fact, $(z,0)$ has zero work in the positive semidefinite exterior and hence is a null vector of that matrix. Check $z^\top f=0$ before preparing the exterior. Then choose any solutions of $Ac=f$ and $AL=-B$. Their ambiguity affects neither the condensed equations nor work and stresses. If a full equilibrium exists, a reading that sees an interior null mode is unbounded over the equilibria. Test remaining readings against the nullspace of the condensed operator. The full nullity equals $\dim\ker A+\dim\ker M$ by the lift of a condensed homogeneous solution plus free interior modes.

One local test handles both equilibrium and a signed measurement. For a pair of rows $(p,q)$ require that $p$ annihilate $\ker A$ and $q+L^\top p$ annihilate $\ker M$, with any needed trace maps already incorporated in the blocks. A null mode has the form $(r+Lw,w)$ with $Ar=0$ and $Mw=0$. Its pairing with these data is $r^\top p+w^\top(q+L^\top p)$, proving necessity and sufficiency by independent choice of the modes. For the load this becomes exactly the two compatibility tests. [Lean proves existence of the lift, the kernel decomposition and both tests](LocalEdit/Alternative.lean).

[The rank-aware code](editbounds/singular.py) finds independent pivot rows by exact reduction, solves the corresponding principal block and verifies all equations and null vectors. The pivot principal block of a positive semidefinite matrix is nonsingular because an independent set of columns selects an independent set of Gram vectors. Incompatibility raises `NoEquilibrium` with a nonzero-work mode. An unbounded reading is `None`, and a finite box can be requested for just the unique outputs. This is stronger than always rejecting singular designs. A solver's numerical failure alone proves none of these diagnoses.

### A sufficient support test for P1 elements

Mark a vertex when every homogeneous zero-energy displacement vanishes there. Start with vertices fixed in all three components. If three vertices of an active nondegenerate tetrahedron have been marked, mark the fourth. To prove the step, write $d$ for the fourth displacement and $g$ for its shape-function gradient. The gradient of the interpolated displacement is $d g^\top$. Its energy per unit volume is
$$
  \mu\|d\|^2\|g\|^2+(\lambda+\mu)(d^\top g)^2.
$$
The interpolation identities imply $g\ne0$, and the material assumptions give $\lambda+\mu>0$. Zero energy forces $d=0$. A complete marking proves support if the map from free coordinates to nodal displacements is injective. This works even for a tetrahedron with only one known face. A point or an edge contact alone can leave rotations free.

For the beam subdivision in [model.py](editbounds/model.py), number cube vertices by $4x+2y+z$ using local binary coordinates. The six tetrahedra follow all permutations of the three axial increments from vertex 0 to 7. If the four vertices of the left face are marked, closure under the three-vertex rule marks all four on the right for every one of the six possible single deletions, as well as no deletion. [Lean verifies the finite table and induction over arbitrary grid sizes](LocalEdit/Perforated.lean). Three known parents also suffice for the apex and each added fin tip. The argument proves support for arbitrary positive active materials satisfying the assumptions. The *local balance templates* in Section 6 specialize further to unit material.

[The support helper](editbounds/support.py) uses an incidence queue. Each active cell and vertex is visited a bounded number of times per incidence. A fixed supported exterior can be marked once, then attachment queries require only patch data and matching shared vertices. If marking stalls, some systems are still supported. An exact fallback computes the nullity of the principal matrix on the remaining unmarked free components. Every full null vector vanishes on the marked components. Conversely, a null vector of the remaining principal block extended by zeros has zero full energy, hence is a full null vector by positive semidefiniteness. This proves the equality of nullities. The [support replay](results/support.json) covers 10,368 archived model occurrences, with 1,490,223 active cells and 30,738 holes. A separate [rank audit](audit/P1.md) includes partially restrained mechanisms.

## 5. Edits at arbitrary prepared sites

### Selected inverse columns

Let $K_0>0$ be the anchor, $u_0=K_0^{-1}F_0$, and $U$ inject the $k$ touched scalar coordinates. Include changes to the load in this set. Write
$$
 K=K_0+U D U^\top,\qquad F=F_0+Ud,\quad G=K_0^{-1}U,\quad G_s=U^\top G.
$$
Prepare columns for a set of $s$ eligible anchor coordinates. A query selects only its $k$ columns and their $k$ affected rows. Solve
$$
 (I+D G_s)w=d-D U^\top u_0,\qquad u=u_0+G w .
$$
Indeed $w=d-DU^\top u$ follows from the small system, and substitution gives $Ku=F$. Conversely, this definition of $w$ from any full solution gives the small equation. A nonzero homogeneous $w$ gives a nonzero $G w$ because $U$ is injective. A nonzero full homogeneous solution similarly gives a nonzero $w$. Thus invertibility is equivalent, even for singular or indefinite $D$. No inverse of the edit is needed.

Use only the selected rows and the cached measurement products,
$$
 C=C_0+(U^\top u_0)^\top w+d^\top(U^\top u_0+G_s w),\qquad
 \ell^\top u=\ell^\top u_0+(\ell^\top G)w .
$$
A newly requested sparse point row just reads its own rows of $G$. For a new coordinate extend the anchor by an independent unit diagonal with zero load and cancel that diagonal in $D$. For an orphaned old coordinate cancel its load, remove its incident cells and give the now disconnected slot an independent unit diagonal. Its solution is zero. No physical stiffness is introduced on the surviving mesh. A retained mechanism still fails the nonsingularity test. [Green](editbounds/green.py) also checks support consistency and that every incident element of a moved old vertex is replaced. Its patch loads are signed **increments**.

If $s$ is moderate, [the optional exact quartic contraction](editbounds/quartic.py) stores the polynomial of Section 2 in the update weights for all $s$ columns. Untouched weights vanish. Each bucket needs only $\binom{k+4}{4}$ coefficients at query time after grouping. Evaluate removed original samples in the *updated* displacement and subtract them, then add new samples directly. This provides arbitrary-site local queries on a prepared universe, with $O(Ns+s^4)$ retained scalars for a fixed number of buckets, plus element metadata. Taking $s=N$ is mathematically possible, often impractical. Exact arithmetic cost is $O(k^3+k^4)$ plus edited cells and sparse observations, up to constants for fixed element degree. For fixed touched and observed sizes, this construction rules out any universal lower bound forcing the online scalar operation count to grow with $N$ under unrestricted preprocessing.

### A cheaper stress enclosure

To save memory keep **quadratic** response summaries. On each group of original samples, let $s_i$ be anchor stress and $t_i$ its increment linear in $w$. Write
$$
 a_i=s_i^\top Ws_i,\qquad b_i=2s_i^\top Wt_i,\qquad
 d_i=t_i^\top Wt_i\ge0,\qquad q_i=a_i+b_i+d_i.
$$
The seven scalars $\mathbf1^\top a,\|a\|^2,\mathbf1^\top b,a^\top b,\|b\|^2,\mathbf1^\top d,a^\top d$ are constant, linear or quadratic in $w$. Store their coefficient arrays. Restrict to the active columns, then subtract the seven contributions of removed or individually refined samples. A refined retained sample is added back directly to the moment. In the remaining group of size $l>0$, put $c=\|a\|^2+2a^\top(b+d)$, $B=\|b\|$, $D_1=\sum d_i$. Since $\|d\|\le D_1$ and $\sum q_i^2=c+\|b+d\|^2$, the reverse and forward triangle inequalities and Cauchy give
$$
 \max\left\{(\mathbf1^\top q)^2/l,\ c+(B-D_1)_+^2\right\}
 \le \sum q_i^2\le c+(B+D_1)^2 .
$$
An empty group contributes zero. For a fixed perturbation direction at amplitude $\tau$, $B=O(|\tau|)$ and $D_1=O(\tau^2)$. The gap before roundoff is at most $4BD_1+D_1^2=O(|\tau|^3)$, by considering $B\ge D_1$ and $B<D_1$. The positive regularizer bounds the derivative of the final root. Large edits may give a very loose upper bound.

For extra tightening project onto $\mathrm{span}\{\mathbf1,a\}$ with orthogonal projector $P$ and write $Q=I-P$. The available sums determine $\|Pq\|$, $\|Qb\|$ and $\|Pz\|$ for
$$
 z=d+(1-\alpha)b+(1-\alpha)^2 a\ge0 .
$$
In fact $z_i$ is the squared von Mises seminorm of $t_i+(1-\alpha)s_i$. For any $\alpha$, $Qq=\alpha Qb+Qz$. Put
$$
 L=|\alpha|\|Qb\|,\qquad r=\sqrt{(\sum z_i)^2-\|Pz\|^2}.
$$
Then $\|Qz\|\le r$ and
$$
 \|Pq\|^2+(L-r)_+^2\le\sum q_i^2\le\|Pq\|^2+(L+r)^2 .
$$
For a vector $v$, compute $\|Pv\|^2$ as $(\sum v)^2/l+(a^\top v-\sum a\sum v/l)^2/(\|a\|^2-(\sum a)^2/l)$ when the denominator is certified positive. Otherwise projecting onto $a$ alone suffices if $a\ne0$ is certified. Use the original bounds when the projection is unavailable. The code intersects the valid boxes for $\alpha=0,1$ and a dyadic near $1+\sum b/(2\sum a)$. Selection of $\alpha$ and the near samples can be heuristic. All candidate intervals are independently valid. The [mixed study](results/green.json) demonstrates the loss when removing the whole loaded cap and how a second prepared anchor helps.

With a constant number $b_0$ of groups the dense implementation stores $O(Ns+b_0s^2)$ scalars plus per-element maps. The query uses $O(k^3+b_0 k^2)$ operations plus the cost of looking up removed elements, local elements and the rows of measurements or individually refined cells. A refined node outside the active set costs $O(k)$ to recover. Preparing a dense full inverse for all possible sites can be more expensive than solving the entire intended stream. Those storage bounds describe the retained data. In the Python demonstrator assembly and stress grouping also allocate dense $N$ by $N$ temporary arrays during preparation, even for a short column list.

## 6. Local balance without a dense response cache

The [one-field bounds](envelope.md) need no adjoints and can return infinite ends. Here is an alternative for many dispersed edits. The analysis also explains the very different widths of work, point readings and stress.

### General residual and complementary bound

Write $K=\sum_e R_e^\top K_eR_e$ with positive semidefinite cell matrices. Let $V$ collect conforming trial columns for loads $F=[f,\ell_1,\ldots]$ and let $X$ solve $KX=F$. Write $E=X-V$. Construct local, possibly discontinuous, correction columns $Z_e$ satisfying
$$
 F-KV=\sum_e R_e^\top K_e Z_e,\quad
 H=\sum_e Z_e^\top K_e Z_e,\qquad
 L=F^\top V+V^\top F-V^\top K V .
$$
For $G=E^\top K E$ expansion gives $F^\top X=L+G$. Moreover
$$
 H-G=\sum_e(Z_e-R_eE)^\top K_e(Z_e-R_eE)\succeq0 .
$$
This follows by substituting the balance equation in the two cross terms. Thus $0\preceq G\preceq H$. For compliance and a signed reading, respectively,
$$
 L_{00}\le C\le L_{00}+H_{00},\qquad
 \left| \ell_j^\top X_0 - L_{0j} - H_{0j}/2\right|
 \le \tfrac12\sqrt{H_{00}H_{jj}} .
$$
To see the cross bound apply Cauchy to the entries of both $G$ and $H-G$ and use the triangle inequality. The sum $\sqrt{G_{00}G_{jj}}+\sqrt{(H-G)_{00}(H-G)_{jj}}$ is at most $\sqrt{H_{00}H_{jj}}$ by Cauchy in two dimensions. This midpoint is sharper than discarding the cross information.

For stress form the **broken midpoint** $m_e=R_e V_0+Z_{e,0}/2$. The squared energy of the difference to the true element displacement is exactly
$$
 \sum_e (R_eX_0-m_e)^\top K_e(R_eX_0-m_e)=H_{00}/4 .
$$
This is obtained by expanding the square. The mixed term equals $G_{00}$ by balance. For a P1 tetrahedron
$$
 \mathrm{VM}(\sigma_e(v))^2=6\mu_e^2\|\mathrm{dev}\,\varepsilon_e(v)\|_F^2
 \le (3\mu_e/V_e)\,v^\top K_e v .
$$
The missing term in the energy is the nonnegative volumetric part. The von Mises seminorm is Euclidean after projecting off the spherical part and rescaling. Apply its reverse triangle inequality at each sample, followed by the reverse triangle inequality for the fourth norm with unchanged regularizer, then $\|\cdot\|_4\le\|\cdot\|_2$. For $c_*=\max_e 3\mu_e/V_e$,
$$
 |S_\epsilon(X_0)-S_\epsilon(m)|\le\frac12\sqrt{c_*H_{00}} .
$$
A tiny or very stiff element can make this estimate poor. A smaller certified set-wise constant or the exact moment cache can help. A global estimate is necessary when an error can reach remote stresses.

An arbitrary trial always provides the compliance floor $2 f^\top v-v^\top Kv$. Maximizing over $\alpha v$ gives $(f^\top v)^2/(v^\top Kv)$ for positive denominator. For one supported point probe an independently balanced field for the unit probe also supplies a norm bound without an exact adjoint. If a required balance cannot be proved, only the trial floor remains usable. The local residual norm alone supplies no universal ceiling.

### A constant-size update for dispersed removals

Use an intact anchor $K_0$ with primal and adjoints $V=K_0^{-1}F$ and unchanged loads. The beam is divided into unit cubes of six Kuhn tetrahedra with $\lambda=\mu=1$. Each active edit deletes at most one tetrahedron per cube. Denote the deleted stiffness by $D_i$ in cube coordinates, the remaining by $P_i$, and the restriction by $R_i$. Precompute by exact elimination
$$
 P_i Z_i=D_i .
$$
The surviving cube has six rigid modes, and the deleted stiffness does no work against them. The code verifies this range equation and rank 18 for all six choices. The range identity alone proves preservation of support. If $x^\top Kx=0$, every retained local energy is zero, so $P_i R_i x=0$. Since $D_i=Z_i^\top P_i$, all deleted forces also vanish on $x$. Thus $K_0x=0$, hence $x=0$. Sharing vertices between cubes is harmless. Sharing terms in the sum of retained energies requires separate proof of domination.

The new residual is $\sum_i R_i^\top D_i R_i V$. Take the correction $Z_iR_i V$ on each edited cube and zero elsewhere. This is exactly balanced. The output formulas above now use
$$
 L=F^\top V+\sum_i (R_iV)^\top D_i(R_iV),\qquad
 H=\sum_i (R_iV)^\top Z_i^\top P_i Z_i(R_iV).
$$
Only the edited cubes' terms in the anchor midpoint moment need replacement. Here $c_*=18$. [Ledger](editbounds/patch.py) stores nine directed scalar contributions per outstanding cube. Changing one cell erases its previous contribution and adds the new one. Per-cell work and the final readout are independent of the number of global variables and of previous steps at fixed precision. Storage for the anchor fields is linear in the model, plus the active map.

The same proof works for any element grouping for which the stated force and energy inequalities are checked. For an addition or a more general load change, rederive the residual and find an admissible correction on the *new* patch, or use the trace algorithm. For compliance and stress, the old displacement suffices as the anchor field in exact arithmetic when the residual is supported and balanced on the new patches. Computing its work, stress moment and a bound on $c_*$ still requires a global scan or cached values. A merely approximate global displacement introduces an extra residual off the patch. This must be included and bounded. [Force and moment transfer on a face tree](tet_balance/README.md) implements one way to handle irregular patches and nonzero exterior residuals.

### A sharper stress bound with one more intact field

The [stress-adjoint ledger](taylor.md) keeps three additional endpoint pairs per outstanding hole. It uses an adjoint on the intact design, then balances changes in the gradient of the global fourth moment inside each cube. For the midpoint and error above, write the true squared stress of a retained sample as $q+2b+d$ where $q$ is the midpoint squared stress, $d$ the squared stress of the error and $b^2\le qd$. The local adjoint calculation bounds $T=\sum qb$. If $Q$ bounds the largest $q$ and $V=c_*H_{00}/4$ bounds $\sum d$, then
$$
 0\le S_\epsilon(X_0)^4-S_\epsilon(m)^4-4T
 \le (6Q+4\sqrt{QV}+V)V .
$$
This follows by expanding each square as in the [full proof](taylor.md#certifying-the-nonlinear-term). Intersect the result with the original enclosure and the supporting tangent. [Lean checks the combined bound](LocalEdit/Taylor.lean). On the 6,048-coordinate beam, the [median relative stress width](results/taylor.md) fell from 30.6% to 1.36% with this change. Adjoint information by itself would leave the nonlinear term unresolved.

### Larger patches for a single deletion

[The expanding-patch method](expanding.md) uses the intact primal and stress-adjoint fields. For a patch containing the cut, solve the lost forces with a free interface to get $n$. Let $d$ be a trial correction with zero interface motion. The energy norm of the error at the broken midpoint $v+(n+d)/2$ inside the patch and $v$ outside is exactly $\|n-d\|_P/2$. For approximate $\tilde n$ with energy error bounded by $\eta$, use $\|\tilde n-d\|_P/2+\eta$. A second pair of local problems controls the first variation at the actual midpoint. The [derivation](expanding.md), [Lean proof](examples/Patch.lean) and [arithmetic audit](audit/PAIR_PATCH.md) give the hypotheses and nonlinear remainder. Enlarging patches is optional. It increases cost, and the intersection with earlier bounds ensures that each accepted refinement can only narrow the interval.

### Refining cheaply screened cases

When columns of the anchor inverse are available, use any local trial displacements $a_i$ at the deleted cells. Put
$$
 V=U_0+K_0^{-1}\sum_i R_i^\top D_i a_i,\qquad U_0=K_0^{-1}F .
$$
Then $F-KV=\sum_iR_i^\top D_i(R_iV-a_i)$. Replace each local correction by $Z_i(R_iV-a_i)$. Only local rows of the response, local correction costs, and the cached stress summaries are needed. To evaluate $L$, substitute $K_0V=F+\sum_iR_i^\top D_i a_i$ and use symmetry. In particular,
$$
 L=F^\top U_0 +\sum_i \left[(R_iU_0)^\top D_i a_i+
                     (R_iV)^\top D_i(R_iV-a_i)\right].
$$
[Atlas](editbounds/interactions.py) starts from single-hole solves, then uses block Jacobi proposals. Every iterate earns a separate bound. Intersecting them can only improve it. Convergence is irrelevant to validity. The online cost depends on all active holes, and these refinements were slow on the small beam.

## 7. Long chains and safe candidate decisions

**Anchored trace.** Reevaluate every B from the unchanged exterior and its current patch. For the same input and arithmetic this has the same interval even after a million intervening edits. The cost is set by the prepared interface and current replacement patch, which may be larger than the last operation.

**Green queries.** Keep the net difference from the last globally solved anchor. Cancel changes exactly on restoration. Query cost grows with the support of the net edit, which can grow along a chain of disjoint changes. If at most $k_{\max}$ coordinates are allowed, reprepare before exceeding that budget or editing an unprepared coordinate. A set of alternative anchors can reduce the net change. Combine their results only if they describe the identical physical design and load.

**Ledger.** With a fixed anchor and exact arithmetic, the compliance width is at most $H_{00}$, the signed width at most $\sqrt{H_{00}H_{jj}}$, and stress width at most $\sqrt{c_*H_{00}}$. The energy entries are sums over active cells. With uniformly bounded per-cell diagonal contributions to $H$ and fixed $c_*$ the first two widths are at most linear in the active count, and the last at most proportional to its square root. Rounding adds the widths of stored data and arithmetic. Each contribution is a pair of exact dyadic endpoints. Erase the old **lower endpoint from the lower sum and upper endpoint from the upper sum**, since the identity of that contribution is known. Ordinary interval subtraction would fail to cancel its uncertainty. The 64 complete excursions of the removal walk returned to the very same box. Reanchoring a punctured beam needs new balance templates or another solver.

**Increment-only chains.** If the only available certificates are $l_i\le Y_{i+1}-Y_i\le h_i$, addition gives $[L_0+\sum_i l_i,U_0+\sum_i h_i]$. Its width is $U_0-L_0+\sum_i(h_i-l_i)$. A repeated local estimate computed from the last midpoint with no propagated error has no such guarantee.

### Rule for a full solve

For candidate interval $[l_j,h_j]$, choose physically meaningful absolute tolerances $\tau_j\ge0$ and relative tolerance $r\ge0$. Require
$$
 h_j-l_j\le\tau_j+r\min_{y\in[l_j,h_j]}|y| .
$$
The minimum is zero across a sign change. This enforces the intended tolerance for every possible true output. There is no universal safe number of edits. [Policy](editbounds/decision.py) tests the actual intervals.

1. Check the edit is represented correctly and test support or rank as needed. Missing data require a model decision. A failed certificate earns no pruning rights.
2. Try the inexpensive valid screen first. Stop if it proves the requested verdict, even when a separate demand for accurate outputs would require refinement.
3. Otherwise refine the local approximation or precision, intersect valid boxes, and check widths and feasibility again. Switch to a verified full solve when local certification fails, the patch or cumulative change is outside the prepared domain, the precision or operation budget is exhausted, a requested output is still too wide, or the required decision still overlaps. Use the result to rebuild the anchor when the new region will be reused.
4. If the full problem is singular use Section 4. At exact ties permit ties or compare rational work and the fourth powers of nonnegative stress bounds. Arbitrary refinement cannot prove a strict inequality at equality.

### Screening, including whole subtrees

For one signed limit, [a joint work and displacement test](envelope.md#7-a-joint-discard-test) can rule out a proposal even when each separate interval passes. It uses a nonnegative linear combination of the two outputs. The [pairwise experiment](results/envelope.md#joint-screening) measures its additional value.

For minimization keep a feasible incumbent with $C_*\in[L_*,U_*]$. If the candidate has $L_C\ge U_*$, then $C\ge C_*$ and it cannot improve strictly. Use $>$ if every tied optimum is needed. For a constraint $S\le s_*$ a strict $L_S>s_*$ proves infeasibility. An upper endpoint $U_S\le s_*$ proves feasibility. When $U_C<L_*$ the candidate has a strictly lower objective. Certify all its constraints before accepting it as a feasible improvement. Signed point constraints work by the same order argument. For a positive known volume multiply each work endpoint by its own design volume before comparing scores. Keeping a smaller feasible upper bound is safe for future pruning even if it does not establish the order of the two true incumbents.

For stress minimization under upper limits on work and the absolute value of one motion component, apply the same argument to the stress interval. For a signed interval $[l,h]$, the absolute range is $[\max(0,l,-h),\max(|l|,|h|)]$. [The finite selection routine](editbounds/ranking.py) starts with every certified feasible incumbent, orders proposals by their objective floor and can refine any candidate still in contention, including the incumbent. A strict cut preserves true ties. The [9,216-cut experiment](results/one-hole.md) compares this policy with verified exhaustive full solves, dense and rank-six updates, and an [adaptive queue](editbounds/patch_search.py) that uses only local solves after preparing the intact model. That last method proved the same unique winner with maximum patch side four. Its budget can leave other models undecided.

A single trial can bound a whole family. If $v^\top K_d v\le E_{\max}$ and $f^\top v=a$ is fixed across candidates, then $2a-E_{\max}$ and, for positive $E_{\max}$, $a^2/E_{\max}$ are simultaneous lower bounds. For one deletion per cell, start with intact energy and subtract the least removable energy allowed by each choice. For optional nonnegative material fractions $x_j\le1$, costs $c_j$, $\sum c_j x_j\le B$, energy contributions $e_j$, any $\theta\ge0$ gives
$$
 \sum e_jx_j\le \theta B+\sum (e_j-\theta c_j)_+ .
$$
This follows by splitting the price term and bounding each remaining summand. The [family code](editbounds/family.py) implements both rules.

For positive semidefinite deletions there is a stronger pairwise floor. Use scalar load, write $D$ for the block diagonal of all deleted stiffnesses, $R$ for the stacked restrictions, $a$ any local proposal, $w=Da$, and $v=u_0+K_0^{-1}R^\top w$. Substitute in $2f^\top v-v^\top K v$ and complete the square in $Rv-a$. The result is
$$
 C\ \ge\ C_0+2(Ru_0)^\top w-a^\top D a+
           w^\top R K_0^{-1}R^\top w+
           (Rv-a)^\top D(Rv-a).
$$
Drop the nonnegative last term. With a fixed proposal per choice the remainder is a sum of unary and pair contributions. For each current option independently minimize its interactions with earlier allowable options, then minimize that subtotal over the current options. This can only decrease the floor even if the minimizing choices are mutually inconsistent. [The recorded search](results/pair.json) used 34 cuts to skip 1,294 of 1,296 candidates. Exhaustive rational re-solves verified the ranking.

For an example with a binding displacement limit, [the equal-volume walk](results/tiny.md) used a feasible incumbent's upper work bound to eliminate 350 of 359 designs. [The switch proof](search/Switch.lean) shows where a cheaper design first becomes feasible as the limit varies.

## 8. A finite design optimum and its load sensitivity

This example separates **finding** a certificate from **trusting** one. A $5\times3\times2$ beam has unit Kuhn cells, six tetrahedra per cell, $\lambda=\mu=1$, a clamped $x=0$ face and force $(1/5,1/10,-1/4)$ at $(5,3,2)$. Free scalar dimension is 180. Remove one of six tetrahedra from each of cubes 0, 5, 12 and 29. Cube order is $x$ then $y$ then $z$, with $z$ fastest. The six tetrahedra follow the lexicographic permutations of the three coordinate directions on the 000 to 111 diagonal.

* [The short proof](LocalEdit/Short.lean) proves the two minimizers are exactly $(3,0,4,2)$ and $(5,0,4,2)$. The supported stiffnesses coincide. Two dyadic trial fields suffice to exclude every other choice. The best upper bound comes from a common field plus four local equilibrations. The proof gives $0.67670899<C_*<0.67670936$ and gap $>0.00003621$. [Discovery](scripts/beam_short.py) uses the intact solution, 72 response columns and 24 single-hole solves. It never needs a full four-hole solve.
* [The sharper ranking](LocalEdit/Optimum.lean) separately checks exact solutions for the winners and nearest competitor. Their compliances are approximately $0.676709040779506$ and $0.676783469665114$. The nearest competitor is $(4,0,4,2)$ and the gap exceeds $0.00007$.
* Two shared trial **directions** are necessary for this particular strategy. For the two losing choices $(3,0,4,1)$ and $(3,1,4,2)$, the average stiffness has compliance about $0.675675311894351<C_*$. For any direction $v$ choose the one with larger $v^\top K_dv$. Its trial floor for every scale $\alpha v$ is at most the average system's optimum. Thus a single direction cannot exclude all losers even with separate scalar optimization. This does not restrict other types of certificates.
* [A third proof](LocalEdit/Rounded.lean) certifies work, both signed observations and whole-beam stress on the minimizing pair from rounded displacement fields and exactly balanced broken fields. The endpoints are given in the [rounded-witness audit](audit/ROUNDED.md). A [standalone verifier](audit/rounded_outputs.py) uses only integer arithmetic and the Python standard library.

For a sensitivity test add force $t$ in $z$ at $(5,0,0)$ and force $m$ in $y$ at $(2,3,0)$. The incumbent pair remains optimal on the entire square $|t|,|m|\le r$ exactly up to a radius satisfying
$$
 0.008079315485070909<r<0.008079315485070910 .
$$
At $(-r,-r)$ there is a triple tie. Everywhere else in that square the same pair alone wins. At $(-0.0081,-0.0081)$ the former runner-up alone wins.

The reason is that compliance is quadratic in the applied loads. For each of 1,293 other choices an affine trial displacement gives a quadratic compliance floor that exceeds the incumbent on the whole square of radius $1/40$. For the two remaining stiffnesses the exact quadratic difference has both partial derivatives positive throughout that square. The worst point on any concentric square is its lower left corner, where the difference decreases through zero. Rational endpoint signs and continuity isolate the root. [Lean verifies the threshold](LocalEdit/SharpSquare.lean), including the continuous range of real load coefficients. [An independent audit](audit/LOADS.md) used exact re-solves of the full family. This claim concerns the stated parameter family.

## 9. Why a universally edit-only method from the last solution is impossible

There are two independent obstructions. A deletion can disconnect a loaded body. Then a null vector with nonzero load work rules out even existence. More strongly, the following well-supported family defeats finite upper bounds from limited information.

### An adaptive lower bound in an explicit access model

Let $m\ge1$. The known input consists of the size, connectivity, old solution, stress, reaction and load arrays, total volume, material, index-based supports, the edit and the family below. The unknown geometric data are $m$ independent parameters $h_i\in(0,1)$. In one probe an algorithm may read **one whole group's** data, including its parameter. It can choose each probe from all previous answers and do arbitrary real computation. There is no precomputed width-dependent response, global stability constant or guaranteed lower bound on $h_i$. Even the location of the potential bottlenecks is public. Directly accessing the width-dependent data of a group counts as a probe. This is a lower bound on access to raw inputs. It is not a lower bound against algorithms given a global summary.

Take $n=4m$ and sections $O_j=(0,0,j), A_j=(1,0,j), T_j=(0,w_j,j)$. Four slabs in each group have successive widths $1,h_i,h_i,3-2h_i,1$ with common unit ends. From one section to the next, indicated by primes, use the three tetrahedra $OATO', ATO'A', TO'A'T'$. The map from the unit reference prism preserves $x,z$ and has strictly increasing piecewise affine $y$ coordinate with slopes $w_j,w_{j+1}>0$. Thus the cells conform. Six times their volumes are $w_j,w_j,w_{j+1}$, giving fixed volume two per group. Attach one end tetrahedron at each end to a fixed apex one unit beyond $O$. All elements have $\lambda=\mu=2$. Leave only the vertical component free at the section nodes. Apply unit positive axial forces at $O_0,O_n$. Delete the left end tetrahedron.

The vertical elastic energy density is $2u_x^2+2u_y^2+6u_z^2$, with subscripts denoting derivatives of vertical displacement. Each end contributes $u(O)^2+[(u(A)-u(O))^2+(u(T)-u(O))^2]/3$. Before the deletion all section displacements are one. This gives zero stress in every slab. The left and right end stresses are $\pm\mathrm{diag}(2,2,6)$ and the support reactions are fixed. Reversing the end gradient sign has no effect on the end bilinear work. The original displacements and all the listed data are independent of the $h_i$. Before and after deletion the quadratic work is positive definite. Zero gradients force a constant field, which must vanish by the retained tether.

In the edited column, test with unit translation $b$ on every section. The remaining tether gives $u(O_n)=2$, so $C=u(O_0)+2$. For $i=0,\ldots,m-1$ let $s_i$ equal one through section $4i+1$ and zero from $4i+2$ onward. Its strain lies on only the constant-width $h_i$ slab, and its energy is $3h_i$. These fields and $b$ are mutually energy-orthogonal. Using $v=2b+\sum_i s_i/(3h_i)$ in the trial floor gives
$$
 C\ge4+\sum_i\frac1{3h_i},\qquad u(O_0)\ge2+\sum_i\frac1{3h_i}.
$$
The same virtual work for $s_i$ implies average axial stress $-2/h_i$ across that slab of volume $h_i/2$. At least one element has $|\sigma_{zz}|\ge2/h_i$. There $\mathrm{VM}\ge(2/3)|\sigma_{zz}|$, hence $S_\epsilon\ge4/(3h_i)$.

**Adversary.** Run the procedure on any admissible input. If it omits one group, decrease that group's $h_i$ sufficiently far. All its probes and answers, including adaptively selected ones, remain identical. The same finite answer can be exceeded simultaneously by all three outputs. Hence a sound algorithm that always supplies even one finite upper bound requires at least $m$ probes for a single deletion on every member. There are $12m+2$ old elements. [Lean checks the adaptive argument](LocalEdit/Probes.lean), the axial column's [P1 work and stress formulas](LocalEdit/Prism.lean), [uniqueness](LocalEdit/Column.lean) and [explicit estimates](LocalEdit/Necks.lean). The mesh embedding and identification with these input slots are geometric arguments.

The order is sharp here. The first element in each slab controls $w_j[u(O_j)-u(O_{j+1})]^2$. Telescoping differences and $2d\le1/w+w d^2$ give $C\le U=4+\sum_{j<n}1/w_j$. If $D\ge1$ bounds all $1/w_j$, then $S_\epsilon^4\le\epsilon^4+(36 D U)^2$ by the same stress-energy comparison as Section 6. These [upper bounds](LocalEdit/ColumnUpper.lean) require a single scan. A known prior $D$ also gives $U\le4+nD$ with no probes. This illustrates exactly what extra information changes the conclusion.

The example uses thin elements as $h_i\to0$. It makes no assertion that the same divergence is possible with a prescribed shape-regularity or uniform stability bound. The [geometric audit](audit/LAYERS.md) includes versions with free moving vertices and all interior displacement components free. The [separated ligament example](audit/BRIDGE.md) puts the hidden region beyond any fixed neighborhood. No claim follows about the complexity of globally preprocessed exact solvers, or about an algorithm allowed to refuse the query or return $+\infty$. Every finite upper bound, however loose, is covered by the unrestricted-width obstruction.

### A finite set of shapes still forces a linear number of probes

The preceding impossibility concerns *any finite upper bound* and allows arbitrarily thin elements. A second conclusion concerns *usefully tight upper bounds*. The same mesh formulas extend to unit widths. Choose $h_i\in\{1,1/64\}$ and $0<\epsilon\le1$. Up to translation only finitely many nondegenerate tetrahedra occur. Their worst aspect ratio is fixed as $m$ grows. The solid gets longer. This is not a fixed domain with a mesh-independent coercivity constant.

Fix any one of the three positive outputs $Y$. Suppose an algorithm always returns a valid upper endpoint and, on the all-unit input, satisfies $U\le 2Y$. It must probe **strictly more than half the groups** on that input. In particular, this holds for any positive interval required to satisfy $U\le 2L$ on all inputs. [Lean formalizes this result](LocalEdit/Half.lean).

Here is the nominal estimate that makes the claim quantitative. Let $x_j=(O_j,A_j,T_j)$ now stand for the three displacements on section $j$, $r(x)=(A-O)+(T-O)$ and $e(x)=((A-O)^2+(T-O)^2)/3$. All widths are one. Cut balance gives a unit drop in the sum $O+A+T$ on each slab. Its energy $E_j$ is at least $1/3+e(x_j)$, by the sum of three squared axial derivatives and the first element's shear energy. The final tetrahedron stores $4+e(x_n)$. Consequently
$$
 \Delta=C-4-n/3=[r(x_n)-r(x_0)]/3,\qquad
 e(x_0)+e(x_n)\le\Delta .
$$
The four scalar inequalities $2d\le 1+d^2$ for the signed endpoint differences give $2\Delta\le4/3+e(x_0)+e(x_n)$. Thus $\Delta\le4/3$, each slab stores at most $5/3$ and the end tetrahedron at most $16/3$. With $3\mu/V=36$, the fourth moment of each slab is at most $(36\cdot5/3)^2$. The final sample contributes at most $(36\cdot16/3)^2$. Therefore
$$
 C\le4+n/3+4/3,\qquad S_\epsilon^4\le36865+3600n.
$$

If at least $m/2$ groups went unseen, give all of them width $1/64$. For $k$ such groups add their independent contributions. The new compliance is at least $4+64k/3$, the point value is again $C-2$, and $S_\epsilon^4\ge k(256/3)^4$. For $n=4m$, $m\ge1$ and $2k\ge m$ these give more than twice each nominal value, including after taking the fourth root. The transcript is unchanged, which contradicts soundness. This also covers arbitrary arithmetic between probes. The full-vector variant below also permits a randomized analysis with a specified error probability when the lower width restriction is dropped.

### Three free components and six scalar restraints

The stronger obstruction uses [the same mesh](audit/LAYERS.md) with $\lambda=0,\ \mu=3$ and after deletion only six scalar restraints, all at the far end. Fix all three components at the right apex, $x,y$ at $O_n$ and $y$ at $A_n$. In A also fix the left apex, which is removed with its only incident tetrahedron. All support coordinates stay the same across the family. The original axial translation produces stresses $\pm\mathrm{diag}(0,0,6)$ on the end cells and zero elsewhere. The applied forces remain unit axial loads at $O_0,O_n$. Only fixed nodes carry the corresponding opposite reactions.

The right supports eliminate all rigid motions. [Lean's proof](LocalEdit/VectorSolid.lean) checks this directly. Zero work gives zero stress in every cell. From the right end tetrahedron one obtains zero displacement on its section. Going backwards along a slab, zero stress on its third, second and first cell successively kills the three displacement components at $T,A,O$ on the previous section. This proves uniqueness and finite-dimensional solvability. Testing by translations still gives $u_z(O_n)=2$.

For successive widths $p,q$, put $t=2p+q$. A step test gives $p\sigma_{zz,0}+p\sigma_{zz,1}+q\sigma_{zz,2}=-6$. The complementary work there equals $\sum_e V_e\|\sigma_e\|_F^2/6$ since $\sigma=6\varepsilon$. Weighted Cauchy gives work at least $1/t$. Summing including the right end yields
$$
 L=4+\sum_{\text{slabs}}1/t\ \le C,\qquad u_z(O_0)=C-2 .
$$
In particular $C\ge4+\sum_i 1/(3h_i)$.

A large axial stress alone does not imply large von Mises stress for a general displacement. Compare a narrow slab with the following one, whose volume is $1/2$. Their mean axial stresses are $-2/h$ and $-2$. If $M$ bounds von Mises stress in the six consecutive cells, the deviator $D=\sigma-p_{\rm hyd} I$ satisfies $|\nu^\top D\nu|\le 2M/3$ for any unit vector $\nu$. This follows by Cauchy with $\nu\nu^\top-I/3$, whose Frobenius norm is $\sqrt{2/3}$. A common affine trace on a shared face implies a gradient jump of the form $b\nu^\top$, of rank at most one. Substitution in Hooke's law gives
$$
 4\mu\,\Delta p_{\rm hyd}=(3\lambda+2\mu)\,\Delta(\nu^\top D\nu).
$$
Thus each pressure jump is bounded by $a M$, $a=(3\lambda+2\mu)/(3\mu)$. In three times the difference of the two weighted axial means, pressure jumps have weights $1,2,3,3-h,3-2h$. It follows that $6/h-6\le[(12-3h)a+4]M$. The six-cell sets are disjoint, hence
$$
 S_\epsilon^4\ge\sum_i\left(\frac{1-h_i}{2h_i}\right)^4.
$$
[Lean checks the tensor identity](LocalEdit/Pressure.lean), [the actual face jumps](LocalEdit/VectorFaces.lean), [the two force tests](LocalEdit/VectorFlux.lean) and [summation of disjoint samples](LocalEdit/VectorCuts.lean). It follows that a finite upper for any one output on this family requires [every group](LocalEdit/RandomProbe.lean). The geometric interpretation still relies on the stated coordinates, cell ordering, P1 interpolation and the access model.

[An explicit balanced stress](audit/SHARP.md) gives $C\le L+4m$. The work excess above $L$ is the squared energy error of the trial which drops by $1/t$ in each slab and starts with displacement 2 at the right end. The trial stress moment is $\epsilon^4+12^4+3\sum_{\rm slabs}(6/t)^4$. Its stress norm differs from the actual one by at most $\sqrt{216m/h_{\min}}$. For fixed $m$ with only one $h$ tending to zero, $h C$ and $h\,u_z(O_0)$ therefore tend to $1/3$ and $hS_\epsilon$ tends to $48^{1/4}$. The explicit complementary field and these limits are paper results with [122 exact numerical checks](audit/layers_sharp.json).

**A fixed set of shapes.** Choose $h_i\in\{1,1/256\}$ and $0<\epsilon\le1$. In the uniform input use the [repeating bending field](LocalEdit/Period.lean) and its [end corrections](LocalEdit/EndCorrection.lean). The transverse facet forces cancel on every interior section. Correct one prism cell at each end and the remaining end tetrahedron. The squared energy norm of the error is bounded by $74360/(36\cdot191^2)<0.057$, independent of length. This bounds $C$ between
$$
 4+\frac{129n}{191}-\frac{24}{36\cdot191^2}
 \quad\text{and}\quad
 4+\frac{129n}{191}+\frac{74336}{36\cdot191^2}.
$$
Per-cell comparison to the trial gives $C\le7m$ and $S_\epsilon^4\le19^4m$ [in Lean](LocalEdit/Uniform.lean). The [explicit calculation](audit/NOMINAL.md) tightens 19 to 15.

If $k\ge m/3$ groups go unread, set those widths to $1/256$. Then $C\ge4+256k/3$, the point measurement is $C-2$, and $S_\epsilon^4\ge k(255/2)^4$. Every output is more than four times its nominal value. The same transcript cannot yield even a two-sided approximation $Y/2\le y\le2Y$ for both inputs. Thus a rule for **any one** of these observables must inspect **strictly more than two thirds** of the groups on the uniform input. [The Lean theorem](LocalEdit/SolidProbe.lean) permits arbitrary deterministic adaptive computation between probes. A positive certified interval with $U/L\le2$ would in particular give an estimate in that range.

**Randomized procedures.** Drop the fixed shape restriction. On alternative $i$ change only $h_i$ to $1/(256m)$. This again gives a factor greater than four, by the same inequalities. Use the same random seed on the nominal input and on alternative $i$. If the nominal execution succeeds and does not read $i$, the two answers coincide, so the alternative must fail. With failure probability at most $\delta$ on *each* input, group $i$ is therefore read with probability at least $1-2\delta$ on the nominal input. Summing gives at least $m(1-2\delta)$ distinct probes in expectation. [Lean proves the bound](LocalEdit/RandomProbe.lean) for any finite seed distribution. The coupling works as written for measurable random tapes. The alternatives here are chosen independently of the tape. The fixed-shape deterministic argument changes a set selected from the actual path, so the same randomized conclusion does not follow for the two fixed shapes.


### Why discrete inputs do not certify the continuum

Let $a$ be a symmetric, continuous, coercive bilinear form on an infinite-dimensional energy space $V$, with load $F\in V^*$. Let $V_h\subset V$ be a finite-dimensional conforming space and assume no prior bound on unresolved loads. Choose a nonzero $w$ in its energy-orthogonal complement. Replacing the continuous force by $F_t(v)=F(v)+t\,a(w,v)$ leaves **every** discrete force entry unchanged. The exact solution changes from $u$ to $u+t w$ and its compliance grows quadratically. Thus the matrices and discrete forces alone cannot give a finite upper bound on the continuous compliance. [Lean checks the unresolved-direction argument](LocalEdit/Counterexample.lean).

Take a smooth bump displacement $w$ supported inside one unchanged constant-material P1 tetrahedron common to A and B. Its extra body force is $-t\,\mathrm{div}(\mathbb C\varepsilon(w))$. The gradient of the bump integrates to zero, so the extra force does zero work against every discrete virtual displacement in both designs. Even the two sets of discrete equations and the old discrete solution are identical across this family of load choices. A bump can give arbitrary scaling of an interior displacement and deviatoric stress. Point evaluation also fails to be a bounded functional on the energy space $H^1$ in three dimensions. Smooth unit-height bumps of radius $r$ have squared gradient norm of order $r$.

The invisible-load argument can also cover a prescribed interior vertex. Choose a common constant-material neighborhood of $x_*$ and let $L$ collect all old and new discrete force entries generated by smooth displacements supported there. Fix a linear right inverse $B$ on its finite-dimensional image by choosing smooth preimages of a basis. Take $\psi_r(x)=\chi((x-x_*)/r)(e+H(x-x_*))$, where $\chi$ is smooth, compactly supported and one near zero, $e\ne0$ and $H$ is symmetric and trace free with $H\ne0$. The $H^1$ norm of $\psi_r$ is $O(\sqrt r)$, hence $BL\psi_r$ has $C^1$ norm $O(\sqrt r)$ by the finite-dimensional construction. The displacement $w_r=\psi_r-BL\psi_r$ has exactly zero discrete load entries. Its value and deviatoric strain at $x_*$ tend to $e$ and $H$, respectively. Multiplication by $r^{-1/2}$ keeps the associated loads bounded in the dual energy norm while both point values diverge. This statement uses a positive shear modulus and a free interior point.

Additional regularity, resolved load and geometry information and a separate discretization certificate are essential. For a fixed conforming model with the *same* continuous force, the Galerkin compliance floor can transfer. A continuum upper bound would need a genuinely statically admissible continuous stress or other reliable continuum estimate. The main tetrahedral experiments use nodal equilibrium. The [continuous extension](continuum.md) gives sufficient hypotheses, proves the error transfer and tests a layered solid for which both the continuous solution and the exact three-dimensional discretization can be checked. The [transfer theorems](continuum/Transfer.lean) require balance for every continuum test.

## 10. Relationship to existing work

| Method | Shared mathematics | What must still be supplied here |
|---|---|---|
| Static condensation and substructuring | Eliminate private variables and keep a Schur complement. See [MFEM's implementation notes](https://github.com/mfem/mfem/blob/master/fem/staticcond.hpp) and Guyan, [Reduction of stiffness and mass matrices](https://doi.org/10.2514/3.2874). | Retain the unchanged exterior across edits, validate the local system and compress **all** exterior stress samples. |
| Sherman-Morrison-Woodbury and structural reanalysis | Section 5 is a low-rank update, in a form avoiding $D^{-1}$. [WoodburyMatrices](https://github.com/JuliaLinearAlgebra/WoodburyMatrices.jl) illustrates the decomposition. Kirsch's combined approximations similarly reuse an old factorization and correction spaces. | A factorization alone may still need global solves per request. The selected columns and cached work and moment contractions account for the locality. |
| Reduced bases and port reduction | Offline/online separation, lifts, primal and adjoint trial spaces and residual bounds are standard. See [pyMOR's coercive error estimator](https://github.com/pymor/pymor/blob/main/src/pymor/reductors/coercive.py). | The full trace construction is exact on the stated interface. Truncating modes would need an additional certified error. An old lower bound on coercivity need not survive deletion. |
| Dual-weighted residuals | Signed output errors are tied to adjoint errors and residuals. See [deal.II step-14](https://github.com/dealii/dealii/blob/master/examples/step-14/doc/intro.dox) and [Becker and Rannacher's 2001 treatment](https://doi.org/10.1017/S0962492901000010). | A computed dual correction alone can err in either direction. The positive semidefinite Gram sandwich or explicit radii control the remainder. |
| Complementary energy and the Prager-Synge hypercircle | Statically admissible fields give ceilings. The midpoint identity and variational floors are classical. See [Prager and Synge, 1947](https://doi.org/10.1090/qam/23113). | Construct or verify balance at the new active DOFs. These discrete witnesses have no implicit continuum guarantee. |
| Verified linear algebra | Approximate inverse contraction, interval solves, directed rounding and iterative refinement are established. See [FLINT Arb matrix solves](https://github.com/flintlib/flint/blob/v3.6.0/doc/source/arb_mat.rst) and [the python-flint binding](https://github.com/flintlib/python-flint/blob/0.9.0/src/flint/types/arb_mat.pyx). | Certify the actual matrix and loads, include the uncertainty in the stored response, and propagate it through the physical output maps. |

**Closest work on component reduction.** The combination of a reusable exterior, a port and error control has substantial prior art. [Huynh, Knezevic and Patera (2013)](https://doi.org/10.1051/m2an/2012022) treat static condensation with reduced basis elements. [Eftang and Patera (2014)](https://doi.org/10.1186/2213-7467-1-3) address port reduction for large structures assembled from components, and [Smetana (2015)](https://doi.org/10.1016/j.cma.2014.09.020) develops certification for that setting. In the basic algorithm here every trace coordinate and every changed cell is retained. The compression is of a particular polynomial observation. Error control comes from a certificate on the actual post-edit matrix, or from balance on its active cells. A reduced port basis could save further work but would need its own truncation error estimate.

For the surrounding numerical context see [Huynh, Rozza, Sen and Patera (2007)](https://doi.org/10.1016/j.crma.2007.09.019) on parametric stability constants and [Buhr and colleagues (2014)](https://arxiv.org/abs/1407.8005) on numerical stability of residual estimators. The references were cross-checked against the [libMesh](https://github.com/libMesh/libmesh/tree/devel/doc/citations), [pyMOR](https://github.com/pymor/pymor/blob/main/docs/source/bibliography.bib) and [deal.II](https://github.com/dealii/dealii/blob/master/doc/doxygen/references.bib) bibliographies. This is a focused comparison with the methods in the question.

**Contribution and priority.** I derived the projected seven-sum stress enclosure, the explicit adaptive column obstruction, the reversible nine-scalar implementation, its twelve-scalar stress extension, the paired free and fixed patch refinement, and the concrete two-trial and load-switch certificates for this project. The combination of these with executable Lean checks and archived counterexamples is the deliverable. I make no claim of priority for those constructions. An exhaustive novelty search is outside this comparison.

**Verification strategy.** I used the separation between problem statements and proofs described in the [Riemann formalization repository](https://github.com/leanprover-community/riemann-hypothesis/blob/main/README.md), the challenge workflow described in the [Navier-Stokes and Euler formalization repository](https://github.com/openai/NavierStokesAndEuler/blob/main/ComparatorChallenges/README.md), and [Lean Comparator](https://github.com/leanprover/comparator/blob/master/README.md). They motivated independent statement checks, witness generation outside the logic, and checks of exported proof dependencies. Parallel work on field recovery, benchmarking and adversarial review helped expose actual defects. None of the mathematical claims here depend on the status or authorship of those other projects.
