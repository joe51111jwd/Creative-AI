# Strict work improvement with one signed constraint

The [exact decision routine](../editbounds/joint_exact.py) asks whether **one supported exterior completion** can give both $F^\top u_B<U$ and $g^\top u_B\le L$. It uses the same local data as the [one-field envelope](../envelope.md). A positive answer concerns arbitrary positive semidefinite exterior matrices consistent with the old solution. A particular edited mesh can still fail either test. A negative answer excludes every supported completion in this model. If $U$ is an upper bound on a feasible incumbent, such an exclusion rules out strict improvement over that incumbent.

**The exact rule excluded 2,725,187 of 5,303,808 ordered comparisons and retained every actual improvement.** The separate quadratic test agreed on every pair. This corpus showed no additional rejections over the earlier sufficient screen. In the synthetic suite the exact rule rejected all 618 impossible cases the earlier screen retained.

## Use

```python
from flint import fmpq as Q, fmpq_mat as Matrix
from editbounds.joint_exact import prepare

I = Matrix([[1, 0], [0, 1]])
case = prepare(I, I, v=[0, 0], f=[0, 0], work=0, delta=[1, 0], probes=[[0, 1]])
rule = case.signed(point=0, sign=1)
assert rule.reason(Q(1, 10), Q(-3, 10)) == "tangent"
assert not rule.possible(Q(1, 10), Q(-3, 10))
assert rule.possible(Q(1, 10), Q(-3, 10) + Q(1, 2**192))
```

Here $t$ is the work and $z$ is the signed reading. At $0<t<1/10$ every attainable pair satisfies $z^2<t(1-t)<9/100$. Equality at $z=-3/10$ is therefore impossible. Strict separating margins alone can miss this case.

`prepare(P, Qnew, v, f, work, delta, probes, outside=...)` takes symmetric positive semidefinite FLINT rational matrices on a common set of free coordinates, the local old displacement and force, old **global** work, a force change and rows of linear observations. Include the entire support of the edit, force change and observations in the local coordinates. Set `outside=True` exactly when the old force is nonzero outside these coordinates. Both physical systems must be supported. The equality tests require exact input. A supplied finite binary64 value is interpreted as its stored dyadic rational.

Prepare once per candidate. For many incumbents, bind `rule = case.signed(point=j, sign=-1)` once and call `rule.possible(best, limit)` on each pair of finite thresholds. The constraint in this example is $-g_j^\top u_B\le\text{limit}$. The sign acts on the reading only. For a prepared model, `rule.endpoint` indicates that a finite maximum work is attained. This flag does not imply that a marginal reading endpoint occurs there. Each call imposes one signed cap. Two separate positive answers need not have a common completion.

| `rule.reason` | Meaning |
|---|---|
| `retain` | A supported completion meets both conditions. |
| `work` | The work floor is already at least the strict cutoff. |
| `point` | The signed limit lies strictly below the marginal infimum. |
| `joint` | The joint restrictions exclude the pair. |
| `tangent` | A strict boundary or missing endpoint blocks feasibility. |

## Information kept at preparation

Use the [completion notation](../audit/ENVELOPE.md). Let $B,H$ be the old and new minimum stiffnesses after extracting the rank-one part of the exterior. If the old force has a nonzero exterior part, both matrices use the same extra scalar coordinate. With old displacement $v$, initial and changed loads $f,F$, define

$$
 \beta=v^\top Hv,\quad
 s=\frac{F^\top v}{\beta},\quad
 \gamma=sF^\top v,\quad \eta=s g^\top v,\quad
 r=F-sHv,\quad q=g-\frac{g^\top v}{\beta}Hv .
$$

Use zero quotients at $v=0$. Write the work and signed reading as $\gamma+t$ and $\eta+z$. The threshold shifts are $T=U-\gamma$ and $Z=L-\eta$. Reject $T\le0$. If $r=0$ the only correction is zero, so require $Z\ge0$.

One row reduction of $[H\mid r\mid q_1\mid\cdots]$ supplies a basis for $\ker H$, solutions for compatible columns and a common obstruction test for all their linear combinations. Each scalar query after preparation uses a bounded number of rational operations. The bit cost depends on the coefficient sizes.

* If $Hu=r$ and $Hy=q$, set $a=r^\top u$, $b=q^\top y$, $h=q^\top u$, and $D=ab-h^2$. For $D>0$ find the infimum of the lower boundary $(ht-\sqrt{Dt(a-t)})/a$ up to the work cutoff. The unconstrained minimizer is $a(1-h/\sqrt{ab})/2$. The implementation compares radicals by signs and signed squares, retaining strictness. For $D=0$ use the line $z=ht/a$.
* For a descending finite line, at $T>a$ and $Z=h$ one must determine if the largest work is attained. With $B'=B-ff^\top/(v^\top f)$, or $B'=B$ at zero old work, test whether $B'u\ne0$ or $B'n\ne0$ for some $n\in\ker H$. This additional datum cannot in general be recovered from the closed marginal intervals.
* When $Hu=r$ is inconsistent, seek $k$ with $Hy=q-kr$ by testing proportionality of the obstruction columns. If possible, let $b=(q-kr)^\top y$. The lower boundary is $kt-\sqrt{bt}$ for $b>0$. For $b=0$ use the ray $z=kt$ directly.
* In the remaining cases the signed correction can vary freely at an interior work value. Every finite cap is then possible for $T>0$.

The [full criteria and boundary arguments](../audit/JOINT.md) specify all strict and non-strict signs. The separate quadratic test in the [comparison script](../scripts/joint_exact_test.py) follows [`LocalEdit.Cut.Pass`](../LocalEdit/Cut.lean). It checks the endpoints and vertex of a concave quadratic on the clipped interval. This compares two different scalar algorithms sharing the same prepared coefficients. The Python implementation, arithmetic library and assembly are outside the Lean kernel.

## Independent checks

The [unit tests](../tests/test_joint_exact.py) compare the decision with the [direct two-coordinate optimizer](../audit/joint_complete.py). That optimizer splits a work interval where an observation becomes active, optimizes the physical slack on each piece and constructs a supported matrix for each positive answer. All comparisons agreed.

| Family | Decisions | Supported witnesses | Impossible |
|---|---:|---:|---:|
| Original geometry and sign convention | 12,012 | 6,444 | 5,568 |
| Rescaled tests in coupled coordinates | 12,012 | 6,285 | 5,727 |

The second family changes coordinates by invertible nonorthogonal maps, scales the correction load by $7/3$ and scales the signed correction by $5/11$. It reverses the actual signed correction for the negative orientation. The original fixtures reversed the probe coefficients too, canceling the change of sign on the correction. The existing sufficient screen retained 618 impossible cases in the [original fixtures](../audit/joint_complete.json). The exact test rejects all 5,568 impossible cases there.

Additional tests compare both scalar algorithms on 1,350 threshold pairs at rational conic boundaries and nearby, including offsets of $2^{-192}$. In 192 further systems with dense positive definite exteriors, the full and reduced preparations agreed exactly. Both outside-load flag values occurred. All 1,152 signed decisions retained the actual solution when the cutoff exceeded its true work by $2^{-193}$ and the reading equaled the cap. All corresponding tests at the work floor rejected.

## All ordered pairs of archived edits

The [comparison](joint-exact.json) reuses the [envelope corpus](envelope.jsonl.gz) and conventions of the [earlier screen](joint-pairs.json). Each candidate uses its longitudinal strip and one of the two exact old anchors. Each other row supplies a hypothetical incumbent. Its work sets $U$ and its signed reading sets $L$. There are four problems, with the two signs of the tip $z$ and near $y$ readings. Different row indices can describe the same design. The exercise does not impose a stress cap or simulate an evolving incumbent.

| Signed cap | Work | Point | Joint | Tangent | Retained | Actual improvements |
|---|---:|---:|---:|---:|---:|---:|
| + tip $z$ | 614,069 | 260,762 | 62 | 0 | 451,059 | 75,796 |
| − tip $z$ | 614,069 | 206 | 91 | 0 | 711,586 | 587,178 |
| + near $y$ | 614,069 | 3,884 | 20 | 0 | 707,979 | 273,431 |
| − near $y$ | 614,069 | 3,847 | 39 | 0 | 707,997 | 389,543 |

All 4,608 prepared signed rules were nondegenerate ellipses. The four tallies matched the earlier screen. All 212 exclusions requiring the joint test also matched by candidate, incumbent and signed problem. No tangent equality occurred here, explaining why the synthetic boundary checks matter. The independent quadratic decision agreed on every pair. All 1,325,948 actual improvements at the stated signed caps were among the 2,578,621 retained cases. The 1,252,673 other retained comparisons illustrate the gap between possible matrix completions and the actual edited models.

### Cost

The run used one FLINT thread on CPU 4, Linux niceness 13, with Python 3.12 and python-flint 0.9.0.

| Measurement | CPU seconds |
|---|---:|
| Mesh and two old solves | 0.040 |
| 1,152 strip assemblies, preparations and signed rules | 26.012 |
| 5,303,808 exact decisions | 69.068 |
| 5,303,808 extra quadratic cross-checks | 292.420 |
| Whole comparison, including input checks and counting | 413.919 |

The decision loop averaged 13.022 microseconds of CPU time per pair after preparation. It includes iteration and storing the reason labels. The second check and counting against the archived reference values were separate. Whole comparison elapsed time was 518.893 seconds under concurrent load, with 76.0 MiB peak resident memory. Computing the archived finite-element truth was outside the timing. The [separate field audit](../audit/ENVELOPE_FIELDS.md) regenerated every reference value.

The initial timing used the same decision logic as the current source. A subsequent change corrected the public `endpoint` flag for stationary responses and finite-work cases with unbounded readings. Neither shape occurred in this strip comparison. A full replay on the updated code reproduced every saved decision and count, including the decision digest. The final replay used 71.472 CPU seconds for the decision loop and 432.364 CPU seconds overall.

## Reproduce

From the repository root, run

```bash
.venv/bin/python -m pytest -q tests/test_joint_exact.py
taskset -c 4 nice -n 13 .venv/bin/python -m scripts.joint_exact_test --check
```

Select an available CPU on another host. The original comparison created the report without `--check`. Existing reports are protected against accidental overwrite. For a small run without output files, pass `--pilot 48` alone. The full replay verifies the archived edit sequence and strip bounds, recomputes all decisions and compares every report field except run measurements. The decision digest uses one byte per result in candidate, signed problem and incumbent order, skipping equal indices. The JSON lists the code for each byte.
