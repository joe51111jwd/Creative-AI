# What the old solution alone can certify

**In 384 actual removals, keeping only the edited tetrahedron gave no finite upper bound on compliance. Including its surrounding cube gave a finite upper bound every time.** The small patch still failed to bound the vertical displacement at the far end. Including a strip of cells reaching the clamp gave finite bounds on all four outputs.

This is a test of the [one-field theorem](../envelope.md). Its information model keeps one exact old solution, the old load and work, the old and new patch operators and the load change. It allows any positive semidefinite exterior consistent with those data and support of both full systems. A finite stress estimate also uses the old fourth moment and a global upper bound on $3\mu/V$. The experiments check that the *physical* solution is enclosed. They cannot demonstrate that every algebraic completion is a realizable solid.

## Three patches on the same 1,152 edits

A clamped $3\times2\times2$ beam has 81 free coordinates. Seed 2026123101 gave 1,150 distinct edit records. The 384 material changes and 384 removals start with the intact beam. The 384 additions restore a cell of positive material in a different anchor, initially missing tetrahedron $6j+(j\bmod6)$ in each cube $j$. We allow the added material to have a new modulus. The old force at $(3,2,2)$ is $(1/5,1/10,-1/4)$. An axial pair of opposite forces can change the load along the last edge of the edited tetrahedron, even on deletion. The two probes are $u_z(3,1,1)$ and $u_y(1,1,1)$. The last output is the regularized fourth norm of von Mises stresses over every active cell.

Each edit received a fresh full rational solve. Each patch query includes both probe coordinates and at most one extra variable for a force outside the patch. A strip contains all three cubes along the beam at the same transverse position. Inactive cells make zero contribution.

| Known patch | Local dimension | Work | End z | Near y | Stress |
|---|---:|---:|---:|---:|---:|
| Edited tetrahedron | 5–15 | 768 | 0 | 18 | 768 |
| Its cube | 14–26 | 1,152 | 0 | 394 | 1,152 |
| Strip to the clamp | 36–37 | 1,152 | 1,152 | 1,152 | 1,152 |

Entries count **two finite endpoints**. Among 13,824 requested intervals, 8,860 had two finite ends, 768 had only a lower end, and 4,196 had neither. All 18,488 finite endpoints passed. Missing ends describe unavailable guarantees under the information model. All 1,152 physical systems were supported, and every physical value was finite.

## Width versus cost

Each pair below is the median and 95th percentile of full relative width, restricted to finite intervals. The subset changes by column and patch size. A value of 1 means a gap of 100% of the absolute reference value.

| Patch | Work | End z | Near y | Stress |
|---|---:|---:|---:|---:|
| Tetrahedron | 0.0149 / 0.0968 | — | 3.66 / 21.4 | 0.370 / 0.913 |
| Cube | 0.00914 / 0.0732 | — | 2.39 / 8.39 | 0.275 / 0.742 |
| Strip | 0.00643 / 0.0463 | 0.262 / 0.639 | 1.84 / 5.13 | 0.229 / 0.614 |

Work and signed ranges nested as the patch grew. Two stress upper ends **increased** from cube to strip, at zero-based cases [544 and 941](../audit/ENVELOPE_FIELDS.md). The stress estimate uses a moving center and a shrinking radius. Always intersect valid estimates for the identical design to keep their strongest endpoints.

| Queries only, exact arithmetic | CPU s | Elapsed s | Elapsed full / query |
|---|---:|---:|---:|
| Tetrahedron | 4.652 | 9.496 | 3.19× |
| Cube | 18.56 | 41.27 | 0.733× |
| Strip | 33.48 | 72.74 | 0.416× |
| Full rational reference | 13.93 | 30.25 | 1× |

These are single runs on a shared host, excluding the old solves, setup and logs. The single-tetrahedron method was fastest and regularly inconclusive. A larger patch gave useful work bounds but cost more than full solution here. The [prepared trace experiments](timing.md) use different assumptions and a different comparison solver.

## Joint screening

We minimize work and constrain one signed reading to be at most a threshold. In [four tests](joint.json), work and the signed threshold came from the intact beam. The work floor alone eliminated 894 of 1,152 candidates in each test. There was no additional elimination by the joint test.

For a wider range of thresholds, each reference became the incumbent for every other record. Its exact work fixed the cutoff, and its signed displacement fixed the constraint. This is a retrospective test of logically valid decisions. The 5,303,808 comparisons reuse the same 1,152 solves. They are highly dependent.

| Signed limit | Work alone | Then point alone | Then joint test | Retained |
|---|---:|---:|---:|---:|
| $u_z$ | 614,069 | 260,762 | 62 | 451,059 |
| $-u_z$ | 614,069 | 206 | 91 | 711,586 |
| $u_y$ | 614,069 | 3,884 | 20 | 707,979 |
| $-u_y$ | 614,069 | 3,847 | 39 | 707,997 |

The [separating-line screen](../editbounds/joint.py) made 2,725,187 discards, including **212 extra** from the joint condition, and zero false discards. The run cost 178.84 CPU seconds including recomputing the strip estimates. The [log](joint-pairs.json) gives candidate, incumbent, sign problem and rational separating weight for each extra discard. A strict separation is sufficient. It can miss an impossible combination at a tangency. The [independent exact feasibility test](../audit/JOINT.md) found 618 missed opportunities and zero false rejections in a separate 12,012-case study.

A [complete feasibility calculation](joint-exact.md) agreed with this outcome on all 5,303,808 comparisons. The 4,608 signed rules here all had nondegenerate ellipses and no tangent thresholds. The exact and sufficient approaches therefore happened to give identical decisions here. Of the 2,578,621 comparisons retained, 1,325,948 were actual feasible improvements. A compatible algebraic completion need not describe the true exterior. The [quadratic rule](../LocalEdit/Cut.lean) gives an independently checked way to handle exact boundary cases, including the separate line and endpoint tests.

## Evidence

* [Patch code](../scripts/envelope_test.py), [experiment summary](envelope.json), [all inputs, endpoints, times and exact outputs](envelope.jsonl.gz), [screening code](../scripts/joint_pairs.py)
* [Independent field and midpoint reconstruction](../audit/ENVELOPE_FIELDS.md), [373 abstract systems and endpoint attainability](../audit/ENVELOPE.md)
* [Mathematical derivation](../envelope.md), [completion proofs](../LocalEdit/Envelope.lean), [joint proofs](../LocalEdit/Joint.lean), [one-sided checks](../LocalEdit/OneSided.lean)
