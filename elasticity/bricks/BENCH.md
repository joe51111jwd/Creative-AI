# Re-solving connected brick designs

This benchmark tests decisions about **discrete linear-elastic compliance**. It uses fresh 3D designs generated here from the second example in the supplied notes. The notes do not fix every sampling choice. The choices below describe this reconstruction. All performance comparisons use the same arrays on the same machine.

## Fixed-suite results

**Both methods passed every call.** The candidate took 4.55 ms per small child and 32.54 ms per large child with initial setup charged. All 2,304 rows (384 designs × two methods × three repetitions) were re-scored from disk. Every reference value lay inside its reported interval even at zero additional tolerance. These are repeated observations of 384 designs.

| Set | PyAMG ms | Candidate ms | Speedup | Candidate ms excluding seed | Candidate ms across runs |
|---|---:|---:|---:|---:|---:|
| Small | 216.63 | 4.55 | 47.56× | 4.28 | 4.08–5.08 |
| Large | 1,953.39 | 32.54 | 60.02× | 28.03 | 31.62–36.73 |
| Nasty | 63.76 | 2.08 | 30.72× | 1.69 | 2.01–2.13 |

The 24 initial requests without a finite limit had a candidate median hi/lo of **1.02267** and maximum 1.04726. Finite-limit calls ask only for a decision. In particular, the median upper-to-lower ratio for rejected large children was about 64,188. Those intervals suffice to reject a child but can be poor estimates of its compliance.

Before setting up the two-grid solver the candidate rejected 84 of 137 small losses, 19 of 42 large losses and 27 of 68 adverse losses. All 113 winning children required the two-grid stage. These counts use one pass through the distinct designs.

This Linux x86-64 run used CPU 2 of an AMD EPYC 9V74 with single-thread OpenBLAS. The speedups are relative to the **measured PyAMG 5.4.1 baseline here**. Its setup alone took approximately 136 ms per small child and 980 ms per large child with the seed charged. It also averaged 7.13 and 11.18 CG steps on those children. The large child-only baseline of 1.738 s exceeds three times the illustrative 0.46 s in the notes. That earlier Apple run used 15 large children, about 44,000 unknowns on average and an oracle stopping test. Our 60 large children averaged about 52,766 unknowns. Cross-machine ratios would confound those differences. The reported advantage includes the effect of different implementations and preconditioners.

[Raw calls](data/timings.csv) · [Timing components and repeat means](data/timings-summary.csv) · [Environment and source digests](data/timings.json)

## End-to-end check on a second seed

A single invocation of [the exam script](bench/final_exam.sh) with seed **20261230** took **41 minutes 37 seconds** of wall time on the same pinned CPU. This included generating new geometry, the independent reference solves, freezing and replaying the data, three passes per method and an archive check. It used 2,011 CPU seconds and peaked at 2.08 GiB resident memory. This is one measured runtime. Other seeds and machines may take longer.

| Set | PyAMG ms | Candidate ms | Speedup | Candidate ms excluding seed |
|---|---:|---:|---:|---:|
| Small | 203.73 | 3.72 | 54.70× | 3.49 |
| Large | 2,344.73 | 38.27 | 61.27× | 32.59 |
| Nasty | 61.72 | 1.95 | 31.63× | 1.64 |

Both methods again passed all 2,304 calls together, including interval containment with zero extra tolerance. The largest edit changed 11,929 cells. The large set averaged 54,296 free degrees of freedom.

[Raw calls](data/fresh.ANq5WoT6/both.csv) · [Summary](data/fresh.ANq5WoT6/both-summary.csv) · [Workload](data/fresh.ANq5WoT6/streams.csv) · [End-to-end timing](data/fresh.ANq5WoT6/runtime.json) · [Checksums](data/fresh.ANq5WoT6/FROZEN.txt)

## Fresh validation on 10,000 independent wishes

**No misses in 60,000 calls** on the H12 set. Each of three passes started 10,000 unrelated wishes from scratch and made one decision per wish. Every interval enclosed its numerical reference without extra tolerance. The median of the three mean costs on CPU 3 was **1.590 ms per pair** (0.965 ms for the initial design and 0.625 ms for the child). The no-limit intervals had a median ratio of 1.01754 and maximum 1.04899. This is a validation set for the candidate. The two-method speed comparisons use the larger suites.

Of 13,407 child proposals, 10,000 were retained and 18 near ties were excluded. There were 4,302 wins, 2,117 children within 2% of the limit and 218 one-cell edits. The median edit changed 22 cells. The two full solves per accepted design agreed to within 4.21 × 10⁻¹² relative and all recomputed relative residuals were below 10⁻¹². Generating the two sets of reference answers took 2,473 CPU seconds. Numerical agreement on these examples does not by itself establish a bound for arbitrary inputs.

[Compressed calls and seeds](data/h12/judge.csv.gz) · [Reference pairs](data/h12/truth/) · [Geometry](data/h12/inputs/) · [Outcome summary](data/h12/judge-summary.csv) · [Stream statistics](data/h12/streams.csv) · [Generation cost](data/h12/build-runtime.json)

## How much changed

The fixed suite contains 360 children and 24 initial designs. Only **one child** changed a single cell. A primitive edit usually changes many voxels. Single-cell guarantees and timings need a separate interpretation. Of the 360 changes, 119 only add cells, 116 only remove cells and 125 do both.

| Set | Children | Wins | Within 2% of limit | Mean free DOFs | Median cells changed | Range |
|---|---:|---:|---:|---:|---:|---:|
| Small | 200 | 63 | 71 | 9,496 | 171.5 | 1–811 |
| Large | 60 | 18 | 20 | 52,766 | 1,477 | 34–5,831 |
| Nasty | 100 | 32 | 10 | 2,812 | 76 | 4–928 |

Every reference pair passed on the accepted designs. The largest relative residual was 3.85 × 10⁻¹³, and the largest relative compliance difference was 3.94 × 10⁻¹⁴ or less. The closest retained score was 0.0164% from its limit. Replaying all 434 child proposals recovered the 360 accepted masks and the one excluded close tie. See the [stream statistics](data/streams.csv), [checksums](data/FROZEN.txt) and [individual references](data/truth/).

## What a call means

A solid voxel contributes one eight-node trilinear displacement element. Empty voxels contribute nothing. Nodes incident to no solid element are removed. Voxel corners follow `itertools.product((0, 1), repeat=3)`, with x, y, z displacement components adjacent. A held node has all three components fixed to zero. With external nodal load f, the free system is Ku = f and compliance is C = fᵀu. A lower C means a stiffer part for this load.

The score is C times the number V of solid cells. Each series starts with a solved design at index 0. The next child gets the numerical limit L = best previous score / child V. It wins exactly when C < L. A win changes the incumbent, a loss leaves it in place. We discard candidates with |C/L − 1| < 0.0001, disconnected candidates and repeated voxel masks within a wish. Each accepted candidate receives a complete pair of reference solves. Generation also solves the near ties before discarding them.

The public input iterator yields independent copies. Its arrays cannot reveal future designs through a shared NumPy base. The first limit is infinity and requests a positive interval with 20 hi ≤ 21 lo. For a finite limit the caller must return either hi < L and `wins`, or lo ≥ L and `loses`. No tolerance is allowed on this decision. An interval must also enclose the reference compliance up to the specified relative tolerance of 10⁻⁷. The raw results retain any endpoint violation even below that tolerance.

```python
from bricks.bench import DATA, iter_cases, truth, verify

verify(DATA)
for series, index, cubes, held, force, limit in iter_cases(root=DATA):
    # Reset solver memory on index 0.
    pass

# Consult only after making the predictions.
reference_rows = truth(DATA)
first_child = reference_rows["small-00", 1]
```

`cubes` and `held` are Boolean arrays on cells and nodes respectively. The shape of the binary64 force is `held.shape + (3,)`. The optional first argument of `iter_cases` selects a set. Passing `include_parent=False` skips initial calls for descriptive analysis. The exam always includes them.

## Geometry and sampling

The fixed suite uses base seed **20261228**. Each wish initializes NumPy's default random generator with the sequence [base seed, height H, zero-based wish number]. A wish occupies 2H × H × H unit cells. Two feet and one pad are patches of side s = H/6, one cell deep. The entire first foot lies in the bottom third in y and the second lies in the upper half. All legal integer origins within these ranges, both z origins and the pad position are sampled uniformly. All (s+1)² nodes of each foot at x = 0 are fixed. The opposite face receives a uniform traction in a normalized Gaussian direction with component standard deviations (0.4, 1, 1). Integrating the four bilinear face shapes assigns one quarter of each face load to each of its corner nodes. The vector sum has magnitude 1.

- **Small** uses eight wishes at H = 24 and 25 children each.
- **Large** uses six wishes at H = 48 and ten children each.
- **Nasty** uses ten wishes alternating H = 12 and H = 18, with ten children each. A single 1 × 1 strut connects wider regions. Families cycle between a central bridge, a long thin arm and a thin neck just before the loaded end. Mutations move the strut, shift or resize the shoulders, or change the length of the neck. Every design has a slice containing a single solid cell.
- **Fresh H12** uses a different seed, **20261229**. Each of 10,000 independent wishes gets its own initial parent and one accepted child. This checks both initial solves and decisions without giving the solver a long history.

Ordinary designs start with three radius-0.09H capsules from the patch centers to one common point. The point is uniform in the central half of the x range and central 80% of y and z. A fourth radius-0.07H member joins the first foot to the pad, equally likely to be a bar or a plate. A cell belongs if its center is at most unit distance from the segment after dividing coordinates by the reach along each axis. For a bar all reaches are r. For a plate they are (r, 2.2r, 0.5r). The mandatory patches are always added.

We choose uniformly among valid edit types given the count of 2 to 14 members. Moving one endpoint of one member uses independent Gaussian offsets with standard deviation 0.08H, clipped to the box. Changing a radius multiplies it by exp(0.25 Z) for a standard Gaussian Z, then clips it to [0.04H, 0.2H]. A new member joins two distinct existing endpoints and has a uniform radius in [0.04H, 0.1H], with equal bar and plate probabilities. Removal deletes one uniformly chosen member. A six-neighbor flood test checks face connectivity after voxelization.

## Reference calculations and checks

The two solvers start from zero for every design. Neither reuses a previous solution.

1. Tensor-product integration of the shape derivatives gives an exact integer stiffness after multiplying by 1872. With E = 1 and ν = 0.3 the Lamé coefficients are λ = 15/26 and μ = 10/26. The derivative products have denominator dividing 72. Scalar integer COO entries are summed before conversion to binary64 for a sparse SuperLU solve with symmetric ordering.
2. Independent 2 × 2 × 2 Gauss integration gives a binary64 element matrix. A separate assembler builds sorted 3 × 3 sparse blocks. Conjugate gradients use a fresh PyAMG smoothed-aggregation V-cycle supplied with all six restricted rigid motions.

Both solves use defect correction against the integer matrix. The accumulated displacement and explicitly recomputed residual use NumPy long double, with 63 fraction bits here. Machines where long double equals binary64 may fail the residual check on slender designs. We require ‖f − Ku‖₂ / ‖f‖₂ ≤ 10⁻¹⁰ for each solver and |C₂/C₁ − 1| ≤ 10⁻⁸. These are numerical checks. The interval proof is separate. The reference uses the first compliance rounded to binary64, and every comparison concerns the actual binary64 limit supplied.

The tests check six element null modes, exact affine tension, a small random solid against a dense solve, mesh refinement in bending, repeatability, file separation and corruption, membership and connectivity, individual decisions, initial setup accounting and the restricted displacement extension. A clamped 48 × 4 × 4 bar under unit axial load gave 2.98996 versus the elementary value 3. Under a transverse end load it gave 1666.25 versus Euler–Bernoulli 1728. At fixed aspect ratio the respective bending errors with one, two and four cells through the section were 35.25%, 12.42% and 3.57%. The 3D clamp and coarse cells affect the answer. This test makes no claim about continuum accuracy, strength or buckling.

## Timing and integrity

The baseline assembles the block matrix anew for every call, builds PyAMG smoothed aggregation with six rigid motions and runs preconditioned conjugate gradients. It checks both endpoints after every step. It shares the solver's certificate and uses no reference value to stop. The candidate receives only the current arrays, limit and a dictionary that starts empty for each wish.

Measurements use one pinned logical CPU under Linux, with native numerical thread pools restricted to one thread. Each method warms up on a separate 2 × 2 × 2 solid. We time each call with `time.process_time_ns()`, including matrix and certificate construction, hierarchy setup, iteration, certification and final release of the stream dictionary. File reads, data generation, compilation, warmup and reference scoring are outside the timer. The order of the two methods reverses on alternate repetitions.

The main cost is the median over three repetitions of total CPU time divided by the number of **children** in a set. This charges initial setup to the stream. We also report mean child cost alone, seed cost, mean per call including seeds, and per-child latency quantiles. A speedup divides the baseline's charged cost by the candidate's charged cost. Any wrong answer, unproved verdict, interval miss or unresolved call fails the run.

Inputs are compressed NumPy archives in `data/inputs/`. Only geometry, constraints, forces and limits appear there. Separate `data/truth/` files record both reference estimates, residuals and selection history. The optional H12 directory groups 100 independent pairs per archive, with gzip CSV for its references and raw predictions. Every pair carries the complete random seed tuple. The audit replays the proposal sequence and checks connectivity, node counts, supports, load integration, changes, exclusions, scores, limits and verdicts. It re-solves the discarded near ties. Accepted designs use the stored numerical checks.

`FROZEN.txt` contains SHA-256 hashes of the benchmark's Python and shell files, certificate dependencies, settings, inputs and reference tables. A changed file prevents an exam. The runner records the solver's separate source hashes, checks for changes during timing, and records the raw and summary checksums. The archived results checker re-scores every endpoint and recomputes the summary. These checks detect accidental changes. The solver and runner are in the same Python process.

## Reproduction

Run at the repository root. The supplied environment has NumPy, SciPy, PyAMG, Numba, threadpoolctl, pytest and a C++ compiler. Choose an available CPU with `--cpu` or omit the option to use the first allowed one. Each run needs a fresh output stem.

```bash
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1 NUMBA_NUM_THREADS=1
py=.venv/bin/python
"$py" -m pytest -q -p no:cacheprovider bricks/bench
"$py" -m bricks.bench verify --root bricks/data/smoke
"$py" -m bricks.bench verify
"$py" -m bricks.bench stats
"$py" -m bricks.bench check --results bricks/data/timings.csv
"$py" -m bricks.bench check --root bricks/data/fresh.ANq5WoT6 --results bricks/data/fresh.ANq5WoT6/both.csv
"$py" -m bricks.bench check --root bricks/data/h12 --results bricks/data/h12/judge.csv.gz
"$py" -m bricks.bench compare --output bricks/data/repeat.csv
"$py" -m bricks.bench check --results bricks/data/repeat.csv
"$py" -m bricks.bench screen --output bricks/data/repeat-screen.csv
```

For the one-number entry point, run `bricks/bench/final_exam.sh 312`. It creates a unique directory under `bricks/data/` and checks the archived scores after timing. Completion time depends on CPU availability. For control of the location, replace the example seed and choose a new root below. Generation can resume from completed series or H12 batches with `--resume` and the original settings.

```bash
"$py" -m bricks.bench fresh --seed 312 --root bricks/data/new-312
"$py" -m bricks.bench h12 --seed 313 --root bricks/data/new-313 --wishes 10000
"$py" -m bricks.bench freeze --root bricks/data/new-313
"$py" -m bricks.bench judge --root bricks/data/new-313
"$py" -m bricks.bench check --root bricks/data/new-313 --results bricks/data/new-313/judge.csv.gz
```

## What the parent field can reject

This is an offline diagnostic. It uses the known sequence of incumbents and one refined direct solve for each distinct parent used. We record that preparation separately. Each child receives two lower checks. The first copies the old nodal displacements and sets newly active nodes to zero. The second keeps all shared values and minimizes energy over the newly active free nodes J. No new node is loaded. Their equations use only added elements because an old element would make the node old.

For fixed values on shared nodes I, the extension satisfies Kⱼⱼ vⱼ = −Kⱼᵢ vᵢ. The work fᵀv is independent of vⱼ. Minimizing the denominator therefore maximizes (fᵀv)² / (vᵀKv) among these extensions in exact arithmetic. Each computed field goes through the same certified lower checker. A bound at or above L rules out that child. A failed rejection provides no verdict. The reported standalone times include common certificate setup and packing, then either the zero check or the local solve and second check. The second check can benefit from cached data.

| Set | Losses | Zero extension rejects | Best extension rejects | Zero test ms | Local solve and test ms |
|---|---:|---:|---:|---:|---:|
| Small | 137 | 34 | 45 | 0.910 | 3.071 |
| Large | 42 | 10 | 16 | 7.578 | 62.721 |
| Nasty | 68 | 0 | 14 | 0.290 | 2.522 |

The zero extension rejected 44 losses. Of those, 41 were pure deletions. The optimized extension retained all 44 and rejected 31 more, including 23 pure additions and eight mixed edits. All optimized lower endpoints were at or below the stored compliance across 1,080 checks without the extra rounding allowance. Optimizing new nodes alone cost more than a complete candidate decision on average in the large and adverse sets. The 133 distinct incumbent solves took 202.096 CPU seconds in total, separate from the per-child figures above.

[Raw screen checks](data/screen.csv) · [Component timings](data/screen-summary.csv) · [Incumbent solves](data/screen-sources.csv)
