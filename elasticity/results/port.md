# Checking an approximate local solve

**Every interval contained its exact reference value.** The study covered 1,024 mapped tetrahedral edits and 1,024 beam cap edits, with four outputs per case. No case was refused. The largest absolute width was 1.92e-10 for stress. The full checked procedure averaged 14.902 ms per edit on these small systems, compared with 8.633 ms for the direct exact reference.

[The exact checker](../editbounds/port.py) implements the hypotheses and output formulas of [`LocalEdit.Port.guaranteed`](../LocalEdit/VerifiedQuery.lean). It uses only the prepared trace data, current edit and a proposed local certificate. The proposal may come from ordinary floating-point linear algebra. All acceptance inequalities and output radii are evaluated with FLINT rationals.

## Example

Run at the repository root. This example adds a cap to a prepared beam. The exterior supplies two signed point observations. The local contributions to those particular observations are zero.

```python
from itertools import product

from flint import fmpq_mat as QM

from editbounds.examples import beam_probes, beam_region, cap_region
from editbounds.model import ANCHOR, Mesh
from editbounds.port import Edit, Port
from editbounds.singular import RationalExterior

beam = Mesh(2, 2, 2)
data = RationalExterior.prepare(beam_region(beam), beam.trace, beam_probes(beam))
port = Port(data)

cap = cap_region(beam, ANCHOR)
dofs = tuple(product(cap.coordinates, range(3)))
R = QM([[int(d == t) for d in dofs] for t in port.trace_dofs])
edit = Edit.from_region(cap, dofs, R, observations=({}, {}))
trial = port.propose(edit)
answer = port.check(edit, trial)
print(answer.box().binary64())
```

The two printed tuples give lower and upper endpoints in the same order. In this example the work is about 4.770556, the two signed readings are about −0.925707 and 0.025945, and the regularized fourth norm of von Mises stresses is about 5.341251. The exact rational endpoints are available as `answer.lo` and `answer.hi`.

`port.evaluate(edit)` combines proposal and verification. To check external numerical results, import `Trial` from `editbounds.port` and call `port.check(edit, Trial(P, v, rho))`. The matrix and two vectors may be FLINT rational matrices, ordinary numeric lists or NumPy arrays. `port.propose(edit, P=P, v=v)` constructs suitable radii when the supplied inverse approximation contracts. An unsuccessful inequality test raises `editbounds.Uncertified`. Malformed inputs also raise exceptions. A refusal gives no verdict about the design. For example, when a positive scalar stiffness of $2^{-1100}$ rounds to binary64 zero, the numerical solve fails. Supplying the exact inverse $2^{1100}$ still allows a certificate.

The direct constructor `Edit(R, D, g, q, stress)` takes exact `fmpq_mat` data. For $t$ free trace coordinates, $n$ local unknowns and $k$ readings, these shapes are $t\times n,n\times n,n\times1,k\times n$, followed by a sequence of $6\times n$ stress maps. Each reading is the sum of an exterior row and its local row. The material stress order is $xx,yy,zz,xy,yz,zx$. A zero column of $R$ makes a coordinate private. Rectangular and rank-deficient transfers are allowed.

The caller supplies the intended kinematic ties. When using `Edit.from_region`, list each free physical coordinate exactly once in the local order. Extra coordinates can enter solely through the transfer. For an ordinary conforming join, use matching physical nodes and the same supports on both sides. To remove the whole patch while leaving the exterior trace free, use an empty local region with all trace coordinates as variables and $R=I$. Taking no local coordinates sets every trace displacement to zero.

## What is checked

Let the fixed exterior have interior block $A$, coupling $B$, trace block $D_0$, and loads $f,g_0$. [Exact preparation](../editbounds/singular.py) gives

$$
 S=D_0-B^\top A^{-1}B,\qquad b=g_0-B^\top A^{-1}f,\qquad c=f^\top A^{-1} f.
$$

A reading with interior row $p$ and trace row $q_0$ becomes the affine row $(p A^{-1} f,\quad q_0-p A^{-1}B)$. Stack those rows as $L$. Apply the same transformation to each of the six stress rows in each exterior tetrahedron to get its response $U_i$. Pack the quadratic $U_i^\top W U_i$ as one row, adding the two off-diagonal coefficients for each unordered pair. The Gram matrix $H$ is the sum of outer products of these packed rows. Here $W$ is the von Mises quadratic form defined below.

The constructor requires zero nullity of the eliminated block. For a correctly assembled P1 region with positive shear and bulk moduli, the stiffness is positive semidefinite, so that nonsingular principal block is positive definite. A prepared cache with a singular eliminated block is refused even when some outputs would still be unique.

For the new edit, form $K=R^\top S R+D$ and $F=R^\top b+g$. Here $R$ always denotes the transfer and $P$ the proposed approximate inverse. Given a trial $v$ and nonnegative component radii $\rho$, compute

$$
 M=|I-PK|,\quad s_i=\sum_j M_{ij},\quad d=|P(F-Kv)|.
$$

Absolute values are entrywise. [The two row tests](../LocalEdit/Radius.lean) are

$$
 \boxed{s_i<1,\qquad (M\rho)_i+d_i\le\rho_i\quad\text{for every }i.}
$$

The first inequality is strict even at zero residual. It implies invertibility of $K$, since $Ku=0$ would give $u=(I-PK)u$ and force $u=0$ by contraction. For the exact local solution $x$, the error satisfies $x-v=(I-PK)(x-v)+P(F-Kv)$. If the largest component excess $|x_i-v_i|-\rho_i$ were a positive number $a$, the row attaining it would give $a\le s_i a<a$. Thus $|x-v|\le\rho$. With a positive definite eliminated block, [condensation](../LocalEdit/Port.lean) gives a unique full solution.

The default proposal solves the binary64 system with right-hand sides $[F,I]$. Its entries are read as [exact stored bits](../editbounds/binary.py). Write $\lceil\cdot\rceil_h$ for rounding up to a multiple of $h=2^{-160}$. The proposed radii use

$$
 u=\left\lceil\max_i\frac{d_i}{1-s_i}\right\rceil_h,
 \qquad \rho_i=\lceil d_i+s_i u\rceil_h.
$$

An empty maximum is zero. Since $u$ is on the same grid, $0\le\rho_i\le u$ and $d_i+(M\rho)_i\le d_i+s_i u\le\rho_i$. The checker independently recomputes both inequalities. The empty local system is valid.

## From radii to output intervals

For any matrix $U$, write $\mathcal R(U,r)=|U|r$. Let $z=(1,Rv)$ and $r_z=(0,\mathcal R(R,\rho))$. The work center is $c+F^\top v$ with radius $|F|^\top\rho$. Reading centers are $Lz+qv$ with radii $\mathcal R(L,r_z)+\mathcal R(q,\rho)$.

For the [propagated error](../LocalEdit/PropagationError.lean) define

$$
 p(x,r,y,s)=|x|s+r(|y|+s),\quad
 U_2(G,a,r)=\sum_i p(a_i,r_i,(Ga)_i,(|G|r)_i).
$$

Use the [packed monomials](../LocalEdit/Packed.lean) $w_{ij}=z_i z_j$ for $i\le j$, with $r_{w,ij}=p(z_i,r_{z,i},z_j,r_{z,j})$. The six-by-six von Mises matrix $W$ has a normal block with diagonal $1$ and off-diagonals $-1/2$, a shear block $3I$, and zero normal-shear couplings. For each local sample $J$, put $a_J=Jv$, $q_J=a_J^\top W a_J$ and $u_J=U_2(W,a_J,|J|\rho)$. The exact fourth-moment center and radius are

$$
 m=\epsilon^4+w^\top H w+\sum_J q_J^2,\quad
 e=U_2(H,w,r_w)+\sum_J p(q_J,u_J,q_J,u_J).
$$

The stress endpoints enclose $\max(0,m-e)^{1/4}$ from below and $(m+e)^{1/4}$ from above. Two integer square roots give outward grid endpoints with spacing $2^{-128}$. The non-stress endpoints remain exact rationals. The examples use $\epsilon=10^{-3}$.

The online arithmetic count for $j$ local stress maps is $O(n^3+t^2 n+tn^2+(t+1)^4+j(n+1)+k(n+t+1))$. Here $k$ counts readings. The packed Gram matrix alone uses $O((t+1)^4)$ entries. Online data exclude the eliminated coordinates and the exterior elements. Rational bit lengths still matter.

The Lean theorem proves the algebraic implication. The Python checker, FLINT arithmetic, physical model and construction of each cache remain separate assumptions. The checker trusts a genuine unchanged `RationalExterior.prepare` result, takes its own copies of the numerical data, and assumes inputs are stable during calls. For an arbitrary algebraic edit the result guarantees a unique solution. Positive definiteness of the full stiffness also needs the usual positive-semidefinite assembly assumption.

## Independent full solves

The [runner](../scripts/port_test.py) uses seed `202612281047` for the mapped cases and the next integer for the caps. Each candidate gets a fresh uncondensed rational solution after prediction. The checker never uses the reference to choose a trial, radius or stopping rule. The exact comparison covers all three linear quantities directly and tests the nonnegative stress endpoints by their fourth powers. There is no floating tolerance.

- **Mapped tetrahedra.** A six-tetrahedron cube is fixed on its $x=0$ face. Three vertices on the opposite face give nine trace coordinates. The remaining free vertex supplies three eliminated coordinates. Start from one adjacent tetrahedron and perform zero, one or two vertex insertions at cell centroids, giving one, four or seven cells. Change the Lamé coefficients, loads and local signed observation rows. Some apex heights are $1/16$. For each case the reference assembles the full tensor stiffness using the ties directly, then recovers stress from the element gradients.
- **Beam caps.** The fixed $2\times2\times2$ beam receives distinct caps with changing heights and zero to four fins. The full system has 57 to 69 free unknowns. [`ExactFull`](../editbounds/reference.py) reuses the exterior stiffness assembly and solves each complete edited matrix over the rationals.

For the mapped cases, let $u_i$ be the local rim displacement, $u_*$ the tip displacement, and $\Pi$ the cyclic coordinate permutation. There are four transfer families.

| Family | Trace action |
|---|---|
| Matching | $u_i$ |
| Interpolated | $(1-a)u_i+a u_{i+1}$, cyclic around the rim |
| Constrained | A fixed first vertex gives three zero trace rows and a rank-six transfer |
| Signed | $(1-a)u_i+a u_*+b\Pi(u_i-u_*)$ |

The two weights are chosen from $a\in\{1,\dots,5\}/16$ and $b\in\{1,\dots,4\}/32$. These are exact linear ties. The signed and interpolated cases exercise general algebraic constraints.

## Recorded checks

[Saved summary](port.json) and [witness archive](port.jsonl.gz) contain the results for the two case families. Each record stores binary64 $P$ then $v$ in row-major little-endian order as a single base64 field, the radius numerators in units of $2^{-160}$, rational endpoint strings and four exact truth values. The last truth value is the fourth power of stress. Stored decimal widths and diagnostics are descriptive. All decisions use rational data.

Both failure lists are empty. The largest row sum $s_i$ was 4.3627e-12. The maxima of the preconditioned residual $d_i$ and component radius $\rho_i$ both round to 3.7349e-12. A second pass using Python's standard-library `Fraction` verified all 8,192 interval inclusions and confirmed the archive, runner and checker hashes.

The `checker_sha256` in `port.json` identifies the [checker used for the original timing](snapshot/input-v1/port.py.txt), with SHA-256 `c50d100ec114aecc054cabec5e3bd22f9859a29dd4269a47e8626f0a5da2709f`. The [current checker](../editbounds/port.py) also copies the edit matrices at entry to `Port.check` so the residual and output calculation see the same data. The timings below refer to the saved version.

A second full replay used the updated checker with SHA-256 `0742a20318a3f5e70c6f017a82954a4d2acf8ec220429930dbc46025345b8a1c`. It regenerated all 2,048 models, checked the archived proposals and recomputed the full reference solves. Every endpoint, diagnostic and exact reference agreed with the original record. No proposal was refused and all 8,192 output intervals still enclosed the answers. The replay loop took 54.57 CPU seconds on CPU 1 at niceness 16. The original summary and archive were unchanged.

### Absolute widths

Each cell shows the median and maximum, in that order, of the exact endpoint differences rounded for display.

| Family | Work | Reading 1 | Reading 2 | Stress |
|---|---:|---:|---:|---:|
| Matching | 2.42e-14 / 2.04e-12 | 2.08e-14 / 2.93e-12 | 1.13e-14 / 4.89e-13 | 1.07e-12 / 9.81e-11 |
| Interpolated | 3.43e-14 / 6.39e-12 | 3.06e-14 / 6.01e-12 | 1.58e-14 / 1.30e-12 | 1.19e-12 / 1.92e-10 |
| Constrained | 1.03e-14 / 1.87e-12 | 9.49e-15 / 2.77e-12 | 2.89e-15 / 1.47e-13 | 4.25e-13 / 1.35e-10 |
| Signed | 2.09e-14 / 1.99e-12 | 2.43e-14 / 2.26e-12 | 1.67e-14 / 8.44e-13 | 1.00e-12 / 9.80e-11 |
| Beam caps | 3.88e-15 / 5.85e-14 | 1.74e-15 / 1.19e-14 | 9.50e-16 / 5.19e-15 | 1.88e-13 / 1.48e-12 |
| All | 6.79e-15 / 6.39e-12 | 3.54e-15 / 6.01e-12 | 1.86e-15 / 1.30e-12 | 2.53e-13 / 1.92e-10 |

Interpolated transfer 705 had the widest work, first reading and stress intervals. Its stress was approximately 25.7849. Transfer 525 had the widest second reading interval. Both had seven local tetrahedra and eighteen local scalar unknowns. The numbers 705 and 525 are the zero-based `index` values in the archive.

### Mean CPU milliseconds per edit

| Family | Cases | Local DOFs | Assemble | Propose | Check | Total | Full reference |
|---|---:|---:|---:|---:|---:|---:|---:|
| Matching | 256 | 12–18 | 0.868 | 1.559 | 3.092 | 5.519 | 5.111 |
| Interpolated | 256 | 12–18 | 0.940 | 1.544 | 3.349 | 5.834 | 5.590 |
| Constrained | 256 | 9–15 | 0.775 | 1.192 | 2.696 | 4.663 | 4.657 |
| Signed | 256 | 12–18 | 0.927 | 1.624 | 3.199 | 5.750 | 5.183 |
| Beam caps | 1,024 | 15–27 | 0.935 | 4.473 | 18.955 | 24.363 | 12.130 |
| All | 2,048 | 9–27 | 0.906 | 2.976 | 11.019 | 14.902 | 8.633 |

These are single-pass process CPU times with one BLAS thread on CPU 1 of an AMD EPYC 9V74 system at niceness 14, shared with other jobs. The exact checks dominate the mean port time. On these small systems the complete port procedure was slower than the full reference.

- Assembly starts after generating the local model and transfer, at `Edit.from_region`.
- Proposal includes condensed assembly, the binary64 solve and exact radius construction.
- Check includes repeated condensed assembly, independent rational checks and the output bounds. Total adds assembly, proposal and check.
- For the mapped tetrahedra the full reference includes assembling both parts and solving. For the beam it reuses the fixed stiffness and assembles the cap before the full solve.

One-time cache preparation cost 4.173 ms for the mapped cases and 106.049 ms for the beam. The beam reference setup cost 13.625 ms. The timed run including preparation, case generation, calls, references, archive writing, scoring and archive hashing used 52.900 CPU seconds and reached 94.5 MiB peak resident memory. Replay is separate.

## Reproduction

The run used Python 3.12.14, python-flint 0.9.0, NumPy 2.3.5, SciPy 1.17.0 and threadpoolctl 3.6.0. Run at the repository root with the project environment. On Linux use any available CPU in place of 1.

```bash
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
taskset -c 1 nice -n 14 .venv/bin/python -m pytest -q -p no:cacheprovider tests/test_port.py
taskset -c 1 nice -n 14 .venv/bin/python -m scripts.port_test --cpu 1 --check
taskset -c 1 nice -n 14 .venv/bin/python -m scripts.port_test --cpu 1 --replay
```

- [The unit tests](../tests/test_port.py) include patch removal, empty systems, a singular exterior trace stabilized by the local edit, a singular eliminated block that must be refused, a zero residual with a noncontracting inverse, cancellation at a row threshold, and a decrease of $2^{-2000}$ that changes the decision. They also test left versus right inverse defects and an exact trial when binary64 underflows.
- `--check` verifies the archive checksum, complete case coverage, exact enclosure tests and reported summary statistics.
- `--replay` additionally regenerates every rational model, checks the stored proposals and radii, recomputes the full solves and verifies exact agreement of all endpoints and reference values. This step needs no new floating-point solve.
- To produce fresh measurements, use `--stem results/port_other` in place of `--check` or `--replay`. The runner refuses to overwrite an existing archive. Different BLAS versions can yield different proposals. Use `--seed` to change the case stream and `--per-family` to set the number of cases for each of the two models, in multiples of four.

### Check saved intervals without FLINT

This optional check needs only Python's standard library. It validates the three digests recorded by the run and compares the saved endpoints to the saved exact answers. Use `--replay` above to recompute those answers.

```python
import gzip
import json
from fractions import Fraction
from hashlib import sha256
from pathlib import Path

meta = json.loads(Path("results/port.json").read_text())
archive = "results/port.jsonl.gz"
for tag, path in (
    ("checker", "results/snapshot/input-v1/port.py.txt"),
    ("runner", "scripts/port_test.py"),
    ("archive", archive),
):
    if sha256(Path(path).read_bytes()).hexdigest() != meta[tag + "_sha256"]:
        raise ValueError(path)

seen = set()
with gzip.open(archive, "rt") as rows:
    for line in rows:
        case = json.loads(line)
        key = case["group"], case["index"]
        if key in seen or "refusal" in case:
            raise ValueError(key)
        seen.add(key)
        lo, hi, truth = (list(map(Fraction, case[k])) for k in ("lo", "hi", "truth"))
        if len(truth) != 4 or lo[-1] < 0 or hi[-1] < 0:
            raise ValueError(key)
        lo[-1], hi[-1] = lo[-1] ** 4, hi[-1] ** 4
        if not all(a <= x <= b for a, x, b in zip(lo, truth, hi, strict=True)):
            raise ArithmeticError(key)
if len(seen) != 2 * meta["cases_per_family"]:
    raise ValueError("incomplete archive")
print(4 * len(seen), "intervals enclosed the saved reference values")
```

