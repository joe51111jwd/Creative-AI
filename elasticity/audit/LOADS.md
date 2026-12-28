# Exactly when the minimizing beam changes

Keep the [same 1,296 choices and supports](ROUNDED.md). Apply the original corner force \(f=(1/5,1/10,-1/4)\) at \((5,3,2)\) and add two independent signed forces. Let \(t\) act in the \(z\) direction at \((5,0,0)\), and \(m\) in the \(y\) direction at \((2,3,0)\). The free scalar indices of these additions are 146 and 64. Write \(C_p(t,m)\) for the compliance of choice \(p\) under the **whole changed load**.

The unperturbed minimizing pair \(A=(3,0,4,2)\), \(B=(5,0,4,2)\) stays tied for every load. Their stiffness matrices are identical after clamping. In the entire square \(|t|,|m|\le 1/40\), only \(N=(4,0,4,2)\) can challenge this pair. The sharp radius for square perturbations satisfies

\[
 \boxed{0.008079315485070909 < \rho < 0.008079315485070910.}
\]

* Throughout \(\max(|t|,|m|)<\rho\) the minimizers are precisely \(A,B\).
* In the closed square of radius \(\rho\) they are still minimizers. The corner \((-\rho,-\rho)\) alone gives the triple tie \(A,B,N\).
* Every larger square contains a point where \(N\) strictly wins. For example \(t=m=-81/10000\) gives \(C_N-C_A\approx-1.87939307\cdot10^{-7}\). At \(t=m=-1/125\) the gap is still positive, about \(7.20783408\cdot10^{-7}\).

The conclusion concerns global compliance minimization over these designs and this two-parameter perturbation. The radius uses the maximum norm, with loads in physical units. The strict conclusion holds for all smaller closed squares and fails at the indicated boundary. Multiplying the entire load by any nonzero scalar preserves its minimizing set. Zero total load makes all 1,296 designs tie.

## Eliminate 1,293 alternatives with the existing fields

Let \(F=(f,g,h)\) collect the original load and the two unit test loads, \(z=(1,t,m)^\top\), and \(P_c\) be the retained stiffness on cube \(c\) of \(A\). The three [archived broken fields](rounded_three.json) are exactly balanced for these loads. Their column combination \(W_c z\) therefore balances \(Fz\). Its complementary energy bounds the incumbent above. Take each [shared trial](rounded_witness.json) \(x_i\), \(i=0,1\), and append the two stored conforming adjoint trials \(v_g,v_h\) to make \(X_i=(x_i,v_g,v_h)\). With \(K_p\) the stiffness of competitor \(p\), define

\[
 U=\sum_c W_c^\top P_c W_c,\qquad
 Q_{pi}=F^\top X_i+X_i^\top F-X_i^\top K_p X_i-U .
\]

Each column is in physical displacement units. The [energy inequalities](ROUNDED.md) give

\[
 C_p(t,m)-C_A(t,m)\ \ge\ z^\top Q_{pi}z
 =c+2a t+2b_1 m+d t^2+2e tm+h_1 m^2,
\]

where the scalar coefficients are the upper triangular entries in order. A uniform lower bound on the square of radius \(1/40\), multiplied by 1,600, is

\[
 1600c-80|a|-80|b_1|+\min(0,d)-2|e|+\min(0,h_1).
\]

These six coefficients are additive across the four removed tetrahedra. Their numerators use the common unit \(1/(60D^2)\) of the three-load record. Taking the larger of the two trial bounds separately for each choice proves a uniform separation of at least

\[
 \frac{33877230415618712146517011}{159023888698852029838928117760000}
 > 2.13\cdot 10^{-7}
\]

for all 1,293 excluded choices. The first trial gives the selected estimate for 429 of them, the second for 864 under the checker's deterministic tie rule. This step uses no edited solve.

## The one remaining comparison

[The sharp test](load_switch.py) forms the three-load response matrices for only \(A\) and \(N\) by exact integer elimination, checking all 1,080 scalar equilibrium equations. Set \(J=F^\top(K_N^{-1}-K_A^{-1})F\). Its six [exact coefficients](load_switch.json) define

\[
 \Delta(t,m)=C_N-C_A=c+2a t+2b_1 m+d t^2+2e tm+h_1 m^2.
\]

At radius \(R=1/40\), the checker verifies \(a>R(|d|+|e|)\) and \(b_1>R(|e|+|h_1|)\). Both partial derivatives are strictly positive throughout the square. Thus on every concentric square of radius \(r\le R\) the unique minimum of \(\Delta\) is at \((-r,-r)\). The strictly decreasing polynomial

\[
 \Delta(-r,-r)=c-2(a+b_1)r+(d+2e+h_1)r^2
\]

changes sign between 0 and \(R\). Its unique root there is \(\rho\). Substitution of the displayed rational bracket endpoints proves the strict inequalities. Within the larger square the sign of \(\Delta\) determines the complete answer, including every tie.

## A smaller certificate with no new solves

[The field-only check](load_region.py) also excludes \(N\) on smaller rectangles. An extra trial \(2x_0-v_f\) uses only stored integers, with \(v_f\) the archived incumbent trial. For the last row below, minimize the two univariate quadratics separately on their intervals and use \(-2|e|TM\) for the cross term over \(|t|\le T, |m|\le M\). Each univariate minimum is at an endpoint or a stationary point. The first row instead uses four corner evaluations of a concave quadratic, with the same trial held fixed throughout each rectangle.

| Shared trials | \(T\) | \(M\) | Certified separation, approximately |
|:--|--:|--:|--:|
| Two fixed | 0.0015 | 0.003 | 2.7254 × 10⁻⁶ |
| Two with adjoint shift | 0.0035 | 0.0035 | 3.9143 × 10⁻⁶ |
| Three with adjoint shift | 0.0075 | 0.0075 | 2.2257 × 10⁻⁶ |
| Three with shift and separate one-variable minima | 0.00798 | 0.00798 | 7.6253 × 10⁻⁹ |

The [recorded bounds](load_region.json) all use exact integer comparisons. They are sufficient conditions. The sharp threshold above additionally uses two whole-system solves with three loads each.

## Comparison with the Lean data

The [Lean proof](../LocalEdit/SharpSquare.lean) uses the exact incumbent compliance polynomial for the exclusion step. The argument above uses a balanced upper polynomial so its entire exclusion step can run without a whole-system solve. [Reading the Lean source data separately](load_lean_check.py) checked 1,080 force equations, 225 energy-table entries and all six coefficients of the change polynomial. With the exact incumbent, the [2,586 exclusion checks](load_lean_check.json) give a smallest certified separation of approximately \(5.4865\cdot10^{-7}\) at the same limiting design \((4,2,4,2)\). This comparison concerns the emitted integer data. Lean kernel checking is separate.

## Replay

All three commands use only the Python standard library. The first two take the two frozen rounded records as inputs. The optional --export argument to the second writes a fresh file with both sets of exact integer vectors. The third reads the Lean data and the stored polynomial.

~~~bash
python -S -m audit.load_region
python -S -m audit.load_switch
python -S -m audit.load_lean_check
~~~

As a separate audit, [direct signed-normal assembly](load_cross.py) and exact FLINT solves for all 1,296 choices verified 699,840 free equations, 38,820 polynomial coefficients and 45,304 positive-semidefinite principal minors. The script also minimized each excluded choice's exact compliance difference over the full square by checking stationary points, edges and corners. The [closest excluded design](load_cross.json) was \((4,2,4,2)\) at \((-1/40,-1/40)\), with \(C_p-C_A\approx0.00014818159727\). These additional solves validate the result independently of the two-system argument.

~~~bash
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 .venv/bin/python -m audit.load_cross
~~~
