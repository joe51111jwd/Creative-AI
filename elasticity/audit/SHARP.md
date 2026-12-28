# Sharp response of a narrowing chain

On the [triangular layers](LAYERS.md), a particularly simple complementary stress gives **an additive work gap of at most one per slab**, regardless of both endpoint widths. The same calculation gives the exact leading behavior of stress when one width tends to zero. It works with only six scalar constraints at the far end.

Retain the coordinates and forces in [the chain construction](LAYERS.md) after the left tetrahedron is removed. Write \(z=e_z\), \(Z=zz^\top\), \(n=4m\), and consider the positive widths \(p=w_j,\ q=w_{j+1}\) of slab \(j\). Its three volumes are \(p/6,p/6,q/6\). Set \(t_j=2p+q\). There are two choices of model here.

| Model | \((\lambda,\mu)\) | Constraints after deletion |
|:--|:--|:--|
| Six scalar constraints | \((0,3)\) | \(R\) fixed, \(x,y\) fixed at \(O_n\), \(y\) fixed at \(A_n\) |
| Axial only | \((2,2)\) | \(R\) fixed, both transverse components fixed at every section |

The variational convention is \(C=f^\top K^{-1}f\) with no factor \(1/2\). A compatible trial \(v\) gives a lower bound \(2f^\top v-v^\top K v\). Any piecewise constant symmetric stress that reproduces \(f\) by virtual work on every free coordinate gives an upper bound by complementary energy. In the full vector model the energy density is \(\|\sigma\|_F^2/6\), since \(\sigma=6\epsilon\). In the axial model the relevant stress entries are \(\tau=(\sigma_{zx},\sigma_{zy},\sigma_{zz})\), and the dual energy density is \(\tau_x^2/2+\tau_y^2/2+\tau_z^2/6\). In either case the upper bound follows by completing squares separately in each cell and summing.

## A lower bound from all axial steps

Let \(b\) be unit axial translation of every section and \(s_j\) the same translation through section \(j\) only. All vanish on the fixed apex. Their strains have disjoint supports. The energy of \(b\) is 1, and the energy of \(s_j\) is \(t_j\). Their works are 2 and 1 respectively. Thus

\[
 v=2b+\sum_{j=0}^{n-1}\frac{s_j}{t_j},\qquad
 L=f^\top v=v^\top K v=4+\sum_{j=0}^{n-1}\frac1{t_j}.
\]

The identity \(C-L=(u-v)^\top K(u-v)\) holds for the actual solution \(u\).

## Sharing a nearly vertical edge

Every tetrahedron in the slab contains the edge \(d=O'-T=z-p e_y\). For the fully three-dimensional model define

\[
 \beta=(1+p^2)^2,\quad B=dd^\top/\beta,\quad D=Z-B .
\]

Then \(B:D=0,\ \|B\|_F^2=1/\beta,\ \|D\|_F^2=1-1/\beta\). Use the constant stresses

\[
 \widehat\sigma_0=-6D/p-6B/t_j,\qquad
 \widehat\sigma_1=\widehat\sigma_2=-6B/t_j .
\]

Multiplication by the three cell volumes gives \((-Z,0,0)\) plus \((p+q,-p,-q)B/t_j\). The first part does work \(z\cdot(v(O)-v(O'))\) on any test field \(v\), since \(O'O\) is a vertical edge in cell 0. Each term proportional to \(B\) acts through the same difference \(d\cdot(v(O')-v(T))/\beta\) because all three cells share that edge. The coefficients sum to zero. Thus the slab transmits exactly one axial force along the \(O\) column. The final tether stress \(-12Z\) supplies \(+2z\) at \(O_n\). On assembling, the only free loads are \(+z\) at \(O_0,O_n\).

Orthogonality gives the complementary energy of a slab directly,

\[
 U_j=\frac{1-1/\beta}{p}+\frac{1}{\beta t_j}
 \le \frac1{t_j}+1.
\]

Indeed \((1-1/\beta)/p=(2p+p^3)/(1+p^2)^2\le1\), since the denominator minus the numerator is \((1-p)^2+p^2(1-p+p^2)\).

For axial unknowns use the same construction on three-vectors, replacing \(Z\) by \(z\), and taking \(B=d/\beta,\ D=z-B,\ \beta=1+3p^2\). The inner product now has matrix \(\operatorname{diag}(3,3,1)\). The orthogonality and norm formulas are unchanged. The edge argument uses the scalar difference \(v_z(O')-v_z(T)\). Here \((1-1/\beta)/p=3p/(1+3p^2)\le1\). In both models the final tether costs 4. Therefore

\[
 \boxed{\quad L\le C\le 4+\sum_j U_j\le L+4m.\quad}
\]

## Exact leading constants for compliance, point response and stress

Use \(S(a)=(\varepsilon^4+\sum_e \operatorname{VM}(\sigma_e(a))^4)^{1/4}\). In the full vector model the trial stress on slab \(j\) is \(-6Z/t_j\) and on the tether it is \(-12Z\). In the axial model the trial's transverse normal components are one third of the axial component, yielding the two formulas below.

| Model | \(S(v)^4\) | Bound on \(|S(u)-S(v)|\) |
|:--|:--|:--|
| Six constraints | \(\varepsilon^4+12^4+3\sum_j(6/t_j)^4\) | \(\sqrt{216m/h_{\min}}\) |
| Axial only | \(\varepsilon^4+8^4+3\sum_j(4/t_j)^4\) | \(12\sqrt{m/h_{\min}}\) |

Here \(h_{\min}=\min_i h_i\) for the compensated groups \(1,h_i,h_i,3-2h_i,1\) with \(0<h_i\le1\). To see the error estimate, use the reverse triangle inequality for the fourth norm, the von Mises seminorm triangle inequality, and the domination of the fourth norm by the Euclidean norm. In the full vector model, squared von Mises stress is at most \(3/2\) times the squared stress norm, or 9 times the energy density. For a scalar axial displacement \(a\), its squared value is \(16 a_Z^2+12(a_X^2+a_Y^2)\), at most 6 times the energy density. Each volume is at least \(h_{\min}/6\). The squared stress error is thus at most \(54(C-L)/h_{\min}\) or \(36(C-L)/h_{\min}\), respectively.

Hold the number of groups and all other widths fixed, and let a single \(h=h_i\) tend to zero. Exactly one \(t_j\) then equals \(3h\), while all others stay bounded below. Since \(u_z(O_0)=C-2\), it follows that

\[
 hC\longrightarrow \tfrac13,\qquad h\,u_z(O_0)\longrightarrow \tfrac13,
 \qquad h\,S(u)\longrightarrow
 \begin{cases}
 48^{1/4},&\text{six constraints},\\
 4/3^{3/4},&\text{axial only}.
 \end{cases}
\]

These limits use a fixed number of groups. [The two-width argument](NOMINAL.md) gives separate comparisons uniform in the chain length.

## Independent checks

[The exact replay](layers_sharp.py) integrated every proposed stress against the actual element shape gradients. It also evaluated the primal trial gradients directly and solved the entire rational system. [The results](layers_sharp.json) cover 122 systems, 7,682 cell stresses, 15,669 free force rows and 244 work-gap identities. The 61 geometries for each model include single widths down to \(2^{-80}\), all-unit controls and mixtures of two fixed widths. The unit axial controls use the tighter endpoint construction described in [the two-width note](NOMINAL.md). The code checks rational inequalities and uses integer square roots for the displayed norm comparison. Floating conversions are for reporting only.

~~~bash
.venv/bin/python -m audit.layers_sharp
~~~
