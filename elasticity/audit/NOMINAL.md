# Two possible widths still require linearly many deterministic inspections

**Even when all cells have uniformly bounded aspect ratio, an unprepared deterministic rule can need information from more than two thirds of the groups to estimate just one output within a factor of two.** This statement applies to compliance, the edited-end point displacement and the regularized fourth norm of element von Mises stress. The construction has three free displacement components at every interior vertex. After the edit only six scalar constraints remain, all at the far end.

Use the [layered mesh](LAYERS.md) with \(n=4m\), \(m\ge1\), and take each parameter independently from \(\{1,1/256\}\). The widths in one group are \(1,h,h,3-2h,1\). Allowing \(h=1\) in the construction gives unit slabs. Use \((\lambda,\mu)=(0,3)\), fixed apices and the three additional transverse constraints at \(O_n,A_n\). The edit removes the left tether and its fixed apex. Old displacements, stresses, nodal forces, reactions, support coordinates, loads, total volume and ordered connectivity agree for every width choice. Each parameter can affect only its own ten cells. All the tetrahedra belong, up to translation, to a finite list of nondegenerate shapes independent of \(m\). The worst member can still be quite thin. No uniform bound on the chain length or global condition number is assumed.

## The inspection argument

In the nominal chain every width is 1. The trial and force certificate below prove

\[
 C_0\le7m,\qquad u_0(O_0)\cdot e_z=C_0-2\le7m,\qquad S_0\le15\,m^{1/4}.
\]

When \(k\) groups have width parameter \(1/256\), the independent step lower bound and the [adjacent slab stress estimate](LAYERS.md#stress-without-interior-supports) imply

\[
 C\ge4+\frac{256k}{3},\qquad
 u(O_0)\cdot e_z\ge2+\frac{256k}{3},\qquad
 S\ge \frac{255}{2}\, k^{1/4}.
\]

For \(k\ge m/3\), each of these quantities exceeds four times its nominal counterpart, since \(256/9>28\) and \((255/2)^4>3\cdot60^4\).

Suppose the only information beyond the invariant data comes from adaptively reading one whole group at a time. Reading a single cell of a group would supply at most that much information. Run the deterministic rule on the nominal input. If it inspects at most \(2m/3\) groups, then at least \(m/3\) groups can be changed to the narrow choice without altering any reply. The rule follows the same transcript and returns the same output. For any positive observable \(Y\), an estimate in \([Y/2,2Y]\) cannot be shared by two inputs with ratio greater than four. A certified interval of upper-to-lower ratio at most two is also impossible on both. This rules out such deterministic guarantees under the stated information restriction. A stored global response, a preprocessing scan, or other information distinguishing the two inputs lies outside that restriction.

## Randomized inspections when arbitrarily thin cells are allowed

Remove the fixed lower bound on \(h_i\) but retain the same old information, loads and six supports. For each index \(i\), choose an alternative in which only \(h_i\) differs from 1 and the target output exceeds four times its nominal value. The divergent [point, compliance and stress lower bounds](LAYERS.md) guarantee this with finitely many alternatives. The common choice \(1/(256m)\) works for all of them. The two work and point lower bounds use \(256m/3>28m\) and the stress lower bound uses \((256m-1)/2>60m^{1/4}\).

Suppose a randomized rule estimates a given output within a factor of two with probability at least \(1-\delta\) on **each input**, where \(0\le\delta<1/2\). Couple the nominal and \(i\)-th alternative executions by giving them the same random tape. On the event that the nominal run succeeds and leaves group \(i\) unread, both executions give the same estimate. It must fail on the alternative. The probability of this event is at most \(\delta\). Since nominal failure also has probability at most \(\delta\), the probability that group \(i\) goes unread is at most \(2\delta\). Summing over the disjoint groups gives

\[
 \mathbb{E}[\text{number of distinct groups inspected on the nominal input}]
 \ge m(1-2\delta).
\]

The tape coupling uses alternatives fixed independently of the sampled tape. Their narrow widths may decrease with \(m\). In the uniformly shape-regular two-width case the deterministic argument changed a large set of groups chosen from the particular transcript. That choice can depend on the random tape, so the two-width argument alone gives no such randomized lower bound.

## A length-independent certificate gap on the nominal chain

The main issue is a stress upper bound growing only as \(m^{1/4}\). A work gap growing like \(m\) would give only a square-root stress error by the method in [the sharp bound](SHARP.md). Instead, a repeated displacement and stress pair can confine the entire gap to the two ends.

### Compatible displacement

For each section order the points as \(O,A,T\). On a single unit slab use the following displacements, with every entry divided by 573.

| Section | \(O\) | \(A\) | \(T\) |
|:--|:--|:--|:--|
| Bottom | \((-90,-126,387)\) | \((-90,-132,123)\) | \((-86,-128,63)\) |
| Top | \((0,0,0)\) | \((0,0,0)\) | \((-2,-2,0)\) |

The difference between lower and upper traces at the same \((x,y)\) is the restriction of a rigid displacement,

\[
 t+\omega\times (x,y,0),\quad
 t=\frac{(-90,-126,387)}{573},\quad
 \omega=\frac{(-324,264,-6)}{573}.
\]

Thus consecutive copies can be joined by adding rigid displacements. Explicitly, let \(w\) denote the top row of the table after division by 573. At section \(j\), set the trial field to
\(w+r_j+\theta_j\times(x,y,0)\).
At \(j=n\) take \(r_n=2e_z,\theta_n=0\). Recursing towards the edited end use

\[
 r_j=r_{j+1}+t+\theta_{j+1}\times(0,0,-1),\qquad
 \theta_j=\theta_{j+1}+\omega .
\]

Set the displacement of \(R\) to zero. This trial \(v\) respects all six constraints. Each slab differs from the table by a rigid displacement over that slab. The vertical increment at \(O\) is \(387/573=129/191\), hence \(f^\top v=4+129n/191\).

### Stress and equilibrium

Use component order \(xx,yy,zz,xy,yz,zx\). The three successive trial stresses, from \(6\epsilon(v)\), are

\[
 (P_0,P_1,P_2)=\frac1{191}
 \begin{pmatrix}
 0&-4&-774&-2&-198&-174\\
 0& 8&-246&4&72&90\\
 0&-4&-126&-2&126&84
 \end{pmatrix}.
\]

The tether stress is \(-12Z+D\), where \(Z=e_ze_z^\top\) and \(D=(0,-4,0,-2,0,0)/191\). Every volume is \(1/6\), so the total complementary work of any stress list is the sum of its squared Frobenius norms divided by 36. Each copy of the displayed three stresses costs \(129/191\).

Multiplying each tensor by the gradients of its four basis functions and by \(1/6\) gives the bottom nodal forces of that slab in columns \(O,A,T\),

\[
 \frac1{573}
 \begin{pmatrix}
 88&-47&-41\\102&-41&-61\\573&0&0
 \end{pmatrix}.
\]

The top forces are their negatives. In particular every internal section is exactly balanced. To get a dual witness, add \(H=(94,122,0,82,0,0)/191\) to the very first tetrahedron and subtract \(H\) from the very last prism tetrahedron. On the lower face the first correction supplies \(H e_x/6\) at \(A\), \(H e_y/6\) at \(T\), and their negative sum at \(O\). These cancel every transverse term. The last correction acts with opposite sign at the upper face. Finally use \(-12Z\) on the tether. This supplies \(2e_z\) at \(O_n\) and its negative at \(R\), leaving exactly the two prescribed unit loads.

### Bounds

Write \(a=4+129n/191\). The variational lower bound is \(L=2f^\top v-v^\top K v=a-24/(36\cdot191^2)\). The upper bound is \(U=a+74336/(36\cdot191^2)\), since \(H:P_0=H:P_2\). Thus

\[
 L\le C_0\le U\le7m,\qquad
 G=U-L=\frac{74360}{36\cdot191^2}<0.057.
\]

For this compatible trial the squared energy error is \(C_0-L\le G\). Using the minimum volume \(1/6\) gives \(|S_0-S(v)|\le\sqrt{54G}<2\), by the same norm argument as in [the sharp bound](SHARP.md). The fourth moment contributed by each slab is \(664721143824/191^4<500\). The tether's squared von Mises stress is \(5244124/191^2<144\). For any \(0<\varepsilon\le1\), including the tested \(1/1000\), it follows that \(S(v)^4<1+500n+144^2\le 13^4m\), hence \(S_0\le15m^{1/4}\).

## Axial variant

With transverse restraints at every section and \(\lambda=\mu=2\), the same nominal estimate has a shorter proof. The all-step trial in [the sharp calculation](SHARP.md) has vertical stress row \(-2e_z\) in the prisms and \(-12e_z\) in the tether. On each section the three prism forces are equal shares of the unit axial resultant. Adding transverse entries \((-2,-2)\) to the row on the first prism tetrahedron and \((2,2)\) on the last moves those end resultants entirely to the \(O\) vertices. The complementary energy rises by exactly \(4/3\). Consequently

\[
 4+n/3\le C_0\le4+n/3+4/3,\qquad
 S_0\le (\varepsilon^4+8^4+3n(4/3)^4)^{1/4}+\sqrt{48}.
\]

In this variant only the support labels are invariant. A list of every support's coordinates would expose the widths. The six-constraint argument above retains identical support positions.

## Checks

[The direct audit](layers_nominal.py) verifies the displacement gradients, equilibrium of the corrected tensors, gap, stress estimates and two-width comparison on 42 full systems with 1, 2, 4 and 8 independent groups. It uses every subset for the first three sizes, and explicit subsets for eight groups. The [results](layers_nominal.json) cover 8,676 free equations and 180 periodic cells in the four unit controls. Every one of the 26 tested examples with at least a third of the groups narrow passed the strict factor-four test for all three outputs. The proofs here are mathematical arguments and the tests are exact finite checks.

~~~bash
.venv/bin/python -m audit.layers_nominal
~~~
