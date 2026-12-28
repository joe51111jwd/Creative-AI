# What Lean verifies

For the main result start with [`LocalEdit.Port.guaranteed`](LocalEdit/VerifiedQuery.lean). For the obstruction start with [`LocalEdit.Solid.inspect_two_thirds`](LocalEdit/SolidProbe.lean). Both can be read without the benchmark files. The [derivations](report.md) give their engineering interpretation.

For a concrete theorem without matrix, support or output hypotheses, see [the structured-grid proof](grid.md) and [the decision from 1,024 edits](results/tiny.md). Its scope is the specified discrete model and candidate set. See [proof export instructions](PROOFS.md) for replay without rebuilding the source tree.

## The local theorem

The variables in [Port.lean](LocalEdit/Port.lean) are finite index types. `E` indexes the fixed interior, `T` its trace, `X` the new local unknowns, `O` signed readings, and `I` and `J` exterior and local stress samples. The base includes the interior stiffness, coupling, trace block and loads, observation rows and six-component stress maps. An edit contains a rectangular tie `r.R` and the current local operators. Stress uses the von Mises quadratic and a fourth root of the fourth moment with a regularizer.

In [VerifiedQuery.lean](LocalEdit/VerifiedQuery.lean) the separate argument `R` is a proposed inverse. Its hypotheses are

1. the unchanged interior matrix `a.A` is positive definite,
2. `Valid` holds for the reduced matrix, reduced load, numerical proposal and nonnegative radii. [Radius.lean](LocalEdit/Radius.lean) defines this entirely by entrywise inequalities on the small system. In the notation of the paper these are the row contraction and invariant box tests.

The conclusion asserts existence and uniqueness of the **full edited equilibrium**, then simultaneous lower and upper bounds on its load work, every signed reading and its rooted stress. Arbitrary finite sizes, local loads, empty index sets and transfer ranks are permitted when the hypotheses hold. A nonsingular numerical proposal is never an assumption. The cache is the exact mathematical `prepare a`. An implementation must produce this cache or rigorously account for its uncertainty. [The rational checker](editbounds/port.py) follows this theorem most closely. The Arb and integer interval routines have a different implementation path.

The proof composes four pieces.

| Claim | Source |
|---|---|
| The full equations and local equations agree. The local output formulas reproduce the full readings. | [`equilibrium_iff`, `read_eq`, `certified_query`](LocalEdit/Port.lean) |
| An accepted certificate proves invertibility and controls the solution error. | [`Valid`, `enclosure`](LocalEdit/Radius.lean) |
| Signed products, monomials, quadratic forms and stresses respect the stated radii. | [PropagationError](LocalEdit/PropagationError.lean), [packed stress](LocalEdit/Packed.lean), [stress](LocalEdit/Stress.lean) |
| The resulting intervals apply simultaneously. Merging signed coefficients gives the exact range over the coordinate box. Repeated residual correction contracts the box. | [`guaranteed`](LocalEdit/VerifiedQuery.lean), [`attained`, `no_wider`, `full_reading`](LocalEdit/Signed.lean), [`remains_valid`, `nested`, `geometric`](LocalEdit/Correction.lean) |

The actual equilibrium usually occupies only a small part of a coordinate box. Attainment here describes a linear image of the box. It is a different optimality claim from the smallest representable interval for an individual known solution.

## Singular equilibrium after removing material

[Alternative.lean](LocalEdit/Alternative.lean) closes the compatibility argument for any symmetric positive semidefinite block system. It allows both blocks to be singular. The coupling lift exists by `decoupled` and `lift_exists`, and `reduced_psd` proves positivity of the reduced energy. [Singular](LocalEdit/Singular.lean) then gives the equations. `modes` is a linear equivalence between the full kernel and the product of the exterior and reduced kernels. `nullity` proves the sum of dimensions. `solve_local` gives the necessary and sufficient compatibility condition in terms of the reduced load. `classify` proves that a signed reading is unique if both balance tests hold, and otherwise attains **every real value**. The model remains unsupported in that case. The uniqueness of the von Mises output for a compatible physical model uses `Singular.unique_vm`.

### A support proof for the actual element pattern

[`P1.support`](LocalEdit/P1.lean) proves the three-held-vertices propagation rule from isotropic energy. [`P1.perforated`](LocalEdit/Perforated.lean) proves positive definiteness and a unique solution for every load, for arbitrary rectangular beam sizes with the specified six-tetrahedron subdivision and at most one deleted tetrahedron per cube. It allows extra vertices obtained from the marking rule. Its premises include the affine shape-function interpolation conditions, positive active material and volume, the clamp, coverage and an injective free-coordinate representation. The locations and material values can vary subject to those premises. [The support checker](editbounds/support.py) also supports exact elimination on remaining unmarked coordinates.

## What one old equilibrium determines

[Envelope](LocalEdit/Envelope.lean) proves the rank-one minimum compatible exterior, decomposes the unknown positive semidefinite part and proves ranges for work and signed measurements. [Joint](LocalEdit/Joint.lean) handles the strict ellipse, attainability, endpoint support and the separating inequality. [Cut](LocalEdit/Cut.lean) proves tests for strict improvement with one signed constraint in that completion model. See `ellipse_decision`, `parabolic_decision`, `segment_decision`, `ray_decision`, `finite_free` and `unbounded_free`. The top of the finite line case has a separate nullspace criterion in `top_decision`. A completion need not be a physical mesh. [The paper](envelope.md) states the input model and the additional hypotheses on stress.

[OneSided](LocalEdit/OneSided.lean) checks only the claimed finite ends of optional intervals. It gives no proof that a missing end is intrinsically unbounded. Such a claim requires an analytical range result under the specified information model. [Pointwise](LocalEdit/Pointwise.lean) checks linear interpolation, component ranges and vector magnitudes. These proofs concern the submitted data. The physical search for the tetrahedron containing a probe and the conversion of coordinates to interpolation weights have a separate [independent audit](audit/POINTS.md).

## Other claims to inspect

| Question | Checked content and entry points |
|---|---|
| What is assumed of the elements? | [Elasticity](LocalEdit/Elasticity.lean) proves strain energy identities and positive semidefinite assembly. [Supported](LocalEdit/Supported.lean) proves support for the finite design family. |
| What happens at zero stiffness? | [Condensation](LocalEdit/Condensation.lean) and [Singular](LocalEdit/Singular.lean) cover null coupling, reduction, uniqueness of work, the unbounded linear alternative and stress invariance with the stated kernel hypotheses. No positive density floor enters these statements. |
| Can the edit matrix be singular? | [Charge](LocalEdit/Charge.lean) proves the small update equation, reconstruction and outputs assuming an invertible anchor. There is no inverse of the difference matrix. |
| How does a global stress use local data? | [Packed](LocalEdit/Packed.lean), [Stress](LocalEdit/Stress.lean) and [Quartic](LocalEdit/Quartic.lean) prove polynomial contraction, regrouping and shifts. [Projection](LocalEdit/Projection.lean) and [StressError](LocalEdit/StressError.lean) give the projection and energy estimates. |
| How does local balance control signed outputs? | [Energy](LocalEdit/Energy.lean), [Midpoint](LocalEdit/Midpoint.lean) and [Complementary](LocalEdit/Complementary.lean) establish work, signed and complementary bounds. [CubeOrder](LocalEdit/CubeOrder.lean) verifies the six unit-cube losses and equality directions. [MaterialLimit](LocalEdit/MaterialLimit.lean) exhibits dependence on the material law. |
| How are nonlinear stress estimates tightened? | [Taylor](LocalEdit/Taylor.lean) proves the stress-adjoint error control and the intact case. [Patch](examples/Patch.lean) supplies local patch inequalities. See [the derivation](taylor.md) and [patch analysis](expanding.md) for additional implementation conditions. |
| How is a unique choice certified? | [Selection](LocalEdit/Selection.lean) proves `Ranking.unique`. [SingleCut](examples/SingleCut.lean) and [LocalCuts](examples/LocalCuts.lean) check different 9,216-row integer tables with the same winner. [CutMargins](examples/CutMargins.lean) transfers residual certificates under its stated hypotheses. |
| How do chains and pruning work? | [Chains](LocalEdit/Chains.lean) proves the width sum for increment bounds and constrained pruning. [Family](LocalEdit/Family.lean) and [Interactions](LocalEdit/Interactions.lean) give whole-family and pairwise floors. |
| Which arithmetic has been checked? | [Interval](LocalEdit/Interval.lean) covers integer interval primitives and refinement. [Arithmetic](LocalEdit/Arithmetic.lean) covers explicit range inequalities. [Reference](LocalEdit/Reference.lean) includes a residual check under its matrix hypotheses. The absence of overflow in arbitrary compiled code is outside those theorems. |
| What is known for bricks? | [BrickFormula](LocalEdit/BrickFormula.lean), [BrickIdentity](LocalEdit/BrickIdentity.lean), [BrickCoercivity](LocalEdit/BrickCoercivity.lean) and [BrickBound](LocalEdit/BrickBound.lean) treat the specified fully integrated unit Q1 matrix and algebraic certificates. The compiled voxel solver has additional obligations. |

## Impossibility results

The strongest examples use a family with three unconstrained displacement components at every interior station. The final solid has six scalar restraints at one end. A deletion releases the opposite end. The pre-edit solution and stress do not depend on the remote group widths. Lean proves results for the explicit cell formulas and a specified data-access model.

* [VectorCell](LocalEdit/VectorCell.lean), [VectorLayer](LocalEdit/VectorLayer.lean) and [VectorSolid](LocalEdit/VectorSolid.lean) define the cell responses and prove support, uniqueness, the old solution and the new work/point relation. [VectorFlux](LocalEdit/VectorFlux.lean), [VectorFaces](LocalEdit/VectorFaces.lean), [Pressure](LocalEdit/Pressure.lean) and [VectorCuts](LocalEdit/VectorCuts.lean) turn the equilibrium tests and face compatibility into lower bounds on deviatoric stress.
* [Procedure](LocalEdit/Probes.lean) is an inductive adaptive decision tree. A node can request a whole group, receive its exact real width and select the next tree by an arbitrary function of that answer. The program may use invariant model data. It receives no width-dependent summary for free. Equality on the inspected path suffices for the same answer.
* [`finite_requires_all`](LocalEdit/RandomProbe.lean) proves that a finite upper bound even for a choice among the three positive outputs requires inspecting every group if widths may approach zero. [Period](LocalEdit/Period.lean), [EndCorrection](LocalEdit/EndCorrection.lean) and [Uniform](LocalEdit/Uniform.lean) bound the nominal response. [`inspect_two_thirds`](LocalEdit/SolidProbe.lean) proves the deterministic factor-two claim on the nominal input even when every width is either 1 or $1/256$.
* [`expected_probes`](LocalEdit/RandomProbe.lean) treats a finite distribution of deterministic trees and success probability at least $1-\delta$ on each admissible input. The nominal expected number of **distinct** groups is at least $m(1-2\delta)$. It uses alternatives with width $1/(256m)$. This theorem allows shrinking widths.
* [Counterexample](LocalEdit/Counterexample.lean) contains a smaller hidden-compliance example and a hidden load argument. [Buffered](LocalEdit/Buffered.lean) adds intervening cells. The interpretation in terms of smooth continuum bumps and the identifications between coordinates and a CAD solid in [Section 9](report.md#9-why-a-universally-edit-only-method-from-the-last-solution-is-impossible) are paper arguments.

The access restrictions matter. A prepared Schur complement, an inverse table, the original factorization or a global width summary can contain information about every group before the query starts. The decision-tree theorem cannot rule out those algorithms.

## Two finite engineering certificates

The 180-coordinate beam in [Beam](LocalEdit/Beam.lean) has one deleted tetrahedron in each of four specified cubes. A discrete choice selects one of six positions per cube. [Short](LocalEdit/Short.lean) checks two lower-bound trial fields and a complementary certificate, proving exactly two work minimizers among $6^4=1,296$ choices. [Optimum](LocalEdit/Optimum.lean) also checks the nearest competitor and a limitation of one trial field. [Tie](LocalEdit/Tie.lean) checks the equality of the supported models for the tied pair. [Rounded](LocalEdit/Rounded.lean) certifies all four outputs of the minimizing designs from rounded and balanced data. The exact integer input tables are in the Lean source distribution.

[SharpSquare](LocalEdit/SharpSquare.lean) proves a threshold theorem over a real square of load perturbations. The argument uses a rooted polynomial and inequalities on the entire parameter region. [LoadCover](LocalEdit/LoadCover.lean) and [LoadRegion](LocalEdit/LoadRegion.lean) explain the coverage. `radius_exact` isolates the threshold strictly between 0.008079315485070909 and 0.008079315485070910. `switch` proves safety at 0.008 and the different unique winner at the specified diagonal load of −0.0081 in each parameter. This is a finite design space with continuous load parameters.

## From source to evidence

There are three separate checks.

1. **The library.** `lake build LocalEdit` elaborates [the project](LocalEdit.lean) using the [pinned toolchain](lean-toolchain) and [mathlib revision](lake-manifest.json). [The inventory](scripts/Theorems.lean) rejects project axioms in the project namespaces and inspects the transitive axioms of noninternal theorem constants. Only `propext`, `Classical.choice` and `Quot.sound` are allowed. The inventory includes generated equation theorems. Its count does not measure the number of distinct mathematical results.
2. **Statement comparison and replay.** Nine goals are [stated separately](LocalEdit/Goals.lean) and [proved](LocalEdit/Main.lean). [The comparison script](scripts/compare.py) generates temporary challenge placeholders in an isolated file, outside the solution imports. [Comparator](results/comparator.json) compares the statements, checks the axioms and replays the **solution** exports. [The integrity script](scripts/integrity.py) exports a wider theorem inventory. We built the files locally and used `--from-export`. This checks the exports and dependencies. It is not an independent sandbox build of source from an untrusted party. On this host the [wrapper](scripts/bwrap-empty-run.py) supplies an empty `/run` inside the sandbox if `/run/user` is missing.
3. **Numerical witnesses.** [Witness](LocalEdit/Witness.lean), [Batch](LocalEdit/Batch.lean), [Observations](LocalEdit/Observations.lean), [RationalChecks](LocalEdit/RationalChecks.lean) and [Displayed](LocalEdit/Displayed.lean) give soundness theorems for executable checks. Python serializes the sparse system, a common-denominator displacement, stress maps, measurements and candidate boxes. Generated proofs use `by decide +kernel`, then the soundness theorems and axiom printing. These temporary batch proofs are separate from the permanent inventory. Their manifests record file hashes. Regenerate them from the compressed inputs with [these commands](REPRODUCE.md).

### Proof replay results

All six checkers in the pinned distribution accepted each export below. These are Lean default, Lean paranoid, Lean4Lean, Nanoda, con-ron and con-leche. They share the input export and built-in conventions. The reports specify version, names, file digests and the actual judgments. Each checker ran on a proof export. This differs from a source rebuild. A separate clean project build with cached mathlib dependencies reproduced the same core names and axiom sets. Comparing the [optional archive](PROOFS.md) with clean source builds also gave identical SHA-256 digests for the grid, walk, full tip-limit decision, inverse diagonal and continuous transfer exports.

| Scope | Public theorem constants exported | Evidence |
|---|---:|---|
| Core, 120 modules | 1,511 | [Library](results/kernel-all.json) |
| Four auxiliary examples | 261 | [Examples](results/kernel-examples.json) |
| Grid, geometry, walk logic and decision rules | 218 | [Grid](results/kernel-grid.json) |
| Lower bound, inverse diagonal and 55 preparation fields | 62 | [Weights](results/kernel-weights.json) |
| Continuous transfer under full balance | 9 | [Transfer](results/kernel-transfer.json) |

The separately stated nine goals also passed [statement comparison and all six replays](results/comparator.json). The concrete numerical theorem files generated from logs have their own checks below. The table counts theorem names in each export, including compiler-generated equations. Dependencies recur across exports.

**Source recovery.** During development I overwrote a ranking file that I had generated earlier in this project. A failed rebuild exposed the collision. I separated [the new selection proof](LocalEdit/Selection.lean), restored [the earlier ranking proof](LocalEdit/Ranking.lean) and reconstructed one corollary in [Minimal](LocalEdit/Minimal.lean). Comparator compared the prior proof export against the final one and [accepted all 1,495 earlier statements](results/statement-recovery.json). The 16 additional names belong to `LocalEdit.Ranking`. The optional [proof exports](PROOFS.md) include the historical input for direct comparison. The source bundles include the final source, its full check and the comparison record.

### From the physical grid to a decision

[Grid](grid.md) describes the P1 interpretation, support, stability and exact integer assembly. The proof of the $n^{3/2}$ stability exponent is accompanied by [a sharp norm statement](diagonal.md) and an example with cubic displacement growth under a unit load. [Prepared](geometry/Prepared.lean) checks 54 unit loads and the original equilibrium on the small grid. `every_mask` proves error bounds for every admissible deletion pattern there and every new load. Python's incremental updates are tested separately.

For the **small grid**, [the generated proofs](results/walk-replay.json) check 1,024 assembled equilibria, 55,296 equations, 42,560 retained tetrahedra, 16,384 containment checks and eight deliberately corrupted records. [Verdict](search/Verdict.lean) states `verified_minimum`, including the full walk, and `limit_change`, the two winner ranges accessible from the nine unresolved candidates. The [complete decision](search/Full.lean) uses additional measurements to cover the tighter limits and infeasibility. The latter proof uses the 359 qualifying candidates from this walk. It makes no assertion about unseen designs. [The first export](results/walk-choice.json) and [the extension](results/frontier.json) have distinct digests. Both [Nanoda](results/walk-nanoda_bin.json) and [Lean's paranoid checker](results/walk-leanchecker-paranoid.json) accepted the first, including every equilibrium in the walk. [Nanoda also accepted the extension](results/frontier-nanoda.json), including all three winners and all 1,024 states.

For the **6,048-coordinate grid**, [`BeamCert.Large.ranked`](certificates/CutResult.lean) applies the [generated patch comparison](results/patch-margins.json) to the explicit loads, probes and every single cut, using [the grid's stability theorem](certificates/Stability.lean). [The Lean log record](results/grid-ranked.json) identifies the checked statements. Five exact identities about a trial field remain hypotheses for each cut. [The independent arithmetic audit](audit/GRID_TRIALS.md) checked all 46,080 of them outside Lean. This is a genuine difference from the small-grid theorem.

### Numerical proofs for supplied sparse systems

The [grouped archive](audit/FIELDS.md) contains 13,312 fields in 1,303 generated Lean batches, with 2,165,616 free equations and 2,073,526 stress records. These yield 31,744 boxes of four outputs. A separate assembler regenerated every batch and matched the proof source bytes. A separate integer reader checked 50,929,900 nonzero stiffness entries and 56,297,113 stress entries. Every scaled stiffness had nonzero determinant modulo 134217689. The modular rank calculation is external. [The extra 4,096 corrected boxes](results/correction.json) reuse the original fields, for 35,840 tested boxes in all. Separate binary64 proofs cover 16,384 original endpoint pairs and 8,192 corrected pairs.

The [interior-point study](results/points.md) checks another 1,024 fields with 92,037 equations and 77,783 cells, including 10,240 tight representable intervals. The [optional-endpoint study](results/envelope.md) checks 1,152 fields, 93,312 equations and 78,336 cells. Its 3,456 boxes contain 18,488 claimed finite endpoints. Infinite or missing endpoints are not evidence of tightness.

### Larger numerical witnesses

There are two layers to the [matched-size checks](results/references.md). The mathematical arguments and constants are derived in [Numerical guarantees](validation.md).

* [ResidualBox](LocalEdit/ResidualBox.lean) defines `Receipt.accepted`. Positive denominators and integer inequalities show that each trial center with its residual radius lies within the reference intervals. They prove those intervals are inside every supplied candidate, both raw and rounded, and strictly between consecutive binary64 values. `Receipt.global_bound` applies this fact to full equilibrium given stability, load and residual norms, trial readings and a stress error inequality. The [batch generator](scripts/residual_receipts.py) uses the recorded summaries for all 8,192 cases at the two larger sizes. It does not input a complete displacement vector for those checks.
* [ResidualField](LocalEdit/ResidualField.lean) recomputes all four readings of an arbitrary rational displacement and both one-norms from the entire supplied system. Its `assembled` theorem proves the necessary stress error inequality for affine elements with $3\mu_e\le625 V_e$. It takes the conversion between sparse and matrix forms and the stability bound as hypotheses. [Blocks](LocalEdit/Blocks.lean) proves additivity over row and sample lists. This lets the [sparse replay](scripts/sparse_receipts.py) verify the large sums in memory-bounded chunks. The [independent data](audit/LARGE_EDGES.md) are different trial solutions from those in the first layer.

The [cross-check](results/verification.json) counts 20,480 four-output boxes on the 8,192 larger trials and 32,768 reference component brackets. The 16 separate sparse trials include 59,991 equations, 89,032 stress records and 40 boxes. Additional receipts check 6,144 stress-adjoint transitions, three boxes for each of 1,280 random cuts on another grid, and both 9,216-cut rankings. The latter reuse the same exhaustive controls. The expanding-patch table includes 779 further refinements. Several early attempts to check large generated data exhausted memory. Splitting large sums into proved blocks and deferring reduction of the full index table allowed the completed checks. The final reports count successful complete runs.

## Transferring bounds to a continuous body

[Transfer](continuum/Transfer.lean) allows a general real stress space with a positive definite symmetric pairing. It proves the work gaps, the Prager–Synge identity, the goal and smooth stress bounds, cancellation of opposite interface contributions and the `lift` rule for Galerkin intervals. All require the corresponding equilibrium identities on the **entire** test space. The [continuous model, hypotheses and example](continuum.md) describe how to use these results. The analytic solution, identification of function spaces, integration of 3D bricks and [archived numerical check](results/layers.json) are separate from those abstract algebraic proofs.

## What remains trusted

Lean checks functions of the exact data it receives. In particular an equilibrium witness proves facts about the supplied coefficients and field. It does not by itself rule out a second equilibrium or a shared mistake in geometry extraction. [The independent assembler](audit/FIELDS.md) uses signed faces to reconstruct the input and compare the generated proof source. It also tests exact rank by a nonzero determinant modulo a prime after scaling to integers. This is a separate computational test, outside the Lean batch proofs. The [binary64 proof](LocalEdit/Binary64.lean) reasons about finite numeric values. Encoding details such as NaN payloads and signed zeros are immaterial.

The C++ path, Python programs, solvers and libraries, the measured speed, and the relationship of a mesh to a manufactured part are outside the kernel's scope. A sample computation validates one field for the logged model. A universal theorem applies to every input satisfying its stated hypotheses. Checking each provides different evidence.
