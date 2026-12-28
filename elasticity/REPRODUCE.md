# Reproducing the calculations and proofs

Run commands at the project root. If using the ZIP distribution, verify it first with `sha256sum -c SHA256SUMS` in the extracted directory. The recorded platform is Linux x86-64 with an AMD EPYC 9V74, Python 3.12.14, FLINT 3.6.0, GCC 14.2 and Lean 4.37.1. The machine was shared. Timings are observations for this configuration. Different BLAS, solver, compiler and operating-system versions can change proposals, timing and floating discrepancies.

The [optional proof-term bundle](PROOFS.md) lets you inspect the target declarations or replay an existing export without building mathlib. To reproduce from source, use the steps below. **Keep the distributed archive intact.** New runs change timing reports and therefore their file digests. Use a second copy for regeneration.

## First run

For a fast check of both primary archives with the Python standard library, run `python3 -m scripts.verify_walks`. It independently checks the single-edit transitions, all raw scalar intervals against the archived exact references, cap screening and intact return visits. It does not solve equilibrium. The recorded replays used Python 3.12.

For the general P1 demo only, install `python-flint==0.9.0` and run `python -m scripts.demo`. The following environment covers the Python tests and experiments. The compiled accelerators use a C++20 compiler with `__int128`. The brick and affinity code targets Linux. Native arithmetic tests assume gradual underflow.

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1 NUMBA_NUM_THREADS=1
export PYTEST_DISABLE_PLUGIN_AUTOLOAD=1
py=.venv/bin/python
"$py" -m scripts.demo
"$py" -m pytest -q tests tet_balance bricks/bench bricks/solver
```

The clean-copy suite passed 231 tests. To repeat the search using fresh intact solves, with no saved control answers, run the first command below. The next two are optional tests of unresolved overlap and infeasibility.

```sh
"$py" -m scripts.showcase
"$py" -m scripts.showcase --max-side 1 --ids
"$py" -m scripts.showcase --work 0
```

The default run should give unique ID 8889. The initial screen alone left 3,020 possible IDs at the recorded precision. With a zero work cap the result is infeasible. The solver checks the bounds with exact rational endpoints. JSON numbers in `outward_binary64` are round-trip binary64 displays. Use `rational_endpoints` for exact comparisons.

The demo checks a growing and shrinking patch, a moving boundary, a remote cut, exact cancellation on restoration, a floating tetrahedron and an incompatible load. It performs full comparisons for validation. The certified local call itself does not use the comparison solution.

### Short route to the complete 1,024-edit Lean example

Run the following on an unmodified copy of the full archive. The first call recomputes **every** full rational solve, local bound and stress-adjoint bound in that walk, comparing every input and answer to the saved records. The second repeats the 359-candidate decision and its control. The next two check the optional diagonal method and regenerate its 55 preparation witnesses in memory. The last command reconstructs all 66 generated Lean source files in memory and compares their digests. It uses only Python's standard library.

```sh
"$py" -m scripts.tiny
"$py" -m scripts.tiny_choice
"$py" -m scripts.diagonal --check
"$py" -m scripts.weight_data
"$py" -m scripts.walk_proofs --check-source
```

To create a new timing archive use a fresh folder, e.g. `"$py" -m scripts.tiny --folder .work/my-tiny --run` followed by `"$py" -m scripts.diagonal --folder .work/my-tiny --run`. The command `"$py" -m scripts.tiny_choice --save` replaces the default timing file. The recorded diagonal audit refers to the exact distributed `tiny.json`, including its timings. Leave that file unchanged for checking the original data.

### Continuous transfer on a layered solid

Use the full archive. This test needs only python-flint 0.9.0. It runs all 1,024 full Q1 solves and separately integrates the exact solution. Use `--record --folder .work/new-layers` to write a fresh five-pair timing comparison. The [model and data definitions](continuum.md) explain how the observation partition changes.

```sh
"$py" -m scripts.layers
```

### Other independent tests

To independently solve more than 1,000 random edits with all three components and magnitudes at two fixed interior points, this is a short path. It writes a new folder. Each full reference reassembles the changed cells and solves the full rational system.

```sh
"$py" -m scripts.point_test --folder .work/my-points
"$py" -m scripts.point_test --folder .work/my-points --check
```

For the old solution with no stored inverse, this test makes 1,152 edits and three choices of known patch per edit. It checks finite endpoints, exact radicals and the explicit flags for missing bounds. The two pair tests are optional. Each makes over five million retrospective screening decisions. Use a fresh folder because the second writes a new evidence file.

```sh
"$py" -m scripts.envelope_test --folder .work/my-envelopes
"$py" -m scripts.envelope_test --folder .work/my-envelopes --check
"$py" -m scripts.joint_test --folder .work/my-envelopes
"$py" -m scripts.joint_pairs --folder .work/my-envelopes
"$py" -m scripts.joint_exact_test --folder .work/my-envelopes
"$py" -m audit.envelope_check --check
```

To rerun the main walks independently, each with 2,048 full re-solves, use

```sh
"$py" -m editbounds.experiments exact --folder .work/my-walks
"$py" -m editbounds.experiments dispersed --folder .work/my-walks
"$py" -m scripts.verify_walks --against .work/my-walks
```

The last step compares every row with the distributed records, excluding only the two timing fields. A changed input, reference, decision or endpoint appears under `different_rows`. Use a fresh folder. The commands fail on interval misses. The [clean-copy comparison](results/clean-walks.json) reproduced all 4,096 records. The fixed cap uses seed 20261228, the dispersed walk the next seed and the interior points 2026123007. Examine `misses` and `binary64_misses` in the output JSON and use the corresponding `.jsonl.gz` records for exact endpoints, inputs and references. IDs are zero-based unless specified. For example, the following check needs only Python's standard library.

```python
import gzip
import json
from fractions import Fraction as Q

with gzip.open("results/exact.jsonl.gz", "rt") as rows:
    for i, text in enumerate(rows):
        case = json.loads(text)
        for j, (a, y, b) in enumerate(zip(*(map(Q, case[k]) for k in ("lo", "truth", "hi")), strict=True)):
            assert a <= b
            if j == 3:
                assert 0 <= a and a**4 <= y <= b**4, (i, j)
            else:
                assert a <= y <= b, (i, j)
assert i + 1 == 2048
```

## Check the distribution without solving every problem again

Use a disposable copy to regenerate evidence. Some scripts replace summaries, tables and logs. This affects file hashes. The following checks use the supplied data. `scripts.check_evidence` checks consistency of records and source hashes. It never substitutes for kernel replay.

```sh
"$py" -m scripts.check_evidence
"$py" -m audit.raw_vs_display --check
"$py" audit/grid_trials.py --check
"$py" -m scripts.timing_check
"$py" -m scripts.reference_check
"$py" -m scripts.support_check --check
"$py" -m scripts.envelope_test --check
"$py" -m scripts.point_test --check
"$py" -m scripts.port_test --check
"$py" -m scripts.correction_test --check
"$py" -m scripts.stream_test --check
"$py" -m scripts.quartic_test --check
"$py" -m scripts.dynamic_ranks --check
"$py" -m scripts.float_trace --check
"$py" -m scripts.taylor_test --check
"$py" -m scripts.one_hole check
"$py" -m scripts.cut_choice
"$py" -m scripts.patch_check --only-local
"$py" -m scripts.patch_check
"$py" -m scripts.patch_choice
"$py" -m scripts.patch_float
"$py" -m scripts.patch_random
"$py" -m scripts.cut_margins --check-source
"$py" -m scripts.patch_margins --check-source
```

These recalculate the exact containment statistics and all ordinary double precision differences. They also check the larger-system verification records. The gzip file of discrepancies is regenerated. To retain the archived container digest used by the extra raw display audit, save and restore the file as shown. The uncompressed CSV must agree exactly.

```sh
mkdir -p .work
cp results/double-outside.csv.gz .work/archived.csv.gz
"$py" -m scripts.diagnostics
gzip -dc .work/archived.csv.gz > .work/archived.csv
gzip -dc results/double-outside.csv.gz | cmp .work/archived.csv -
cp .work/archived.csv.gz results/double-outside.csv.gz
"$py" -m scripts.width_tables
```

For independent reconstruction see [the audit index](audit/README.md). The unified field check below reconstructs the grouped inputs in memory without using the missing temporary Lean source batches. It can take substantial time. The [interior points](audit/POINTS.md) have a separate assembly.

```sh
"$py" -m audit.field_memory all
"$py" -m audit.point_audit
"$py" -m audit.point_edges
"$py" -m audit.large_edges --check
"$py" -m audit.large_edges_lattice --check
"$py" -m audit.taylor_edges
"$py" -m audit.taylor_rounding
"$py" -m audit.expanding_edges
"$py" -m audit.patch_algebra
```

[Independent full search](audit/CUT_SEARCH.md#replay) gives the reconstruction, timing and rank-six update commands. [The algebra check](audit/patch_algebra.py) exercises both clamped and free local patches with 24 exact problems.

## Build the formal library

Install [elan](https://github.com/leanprover/elan) if needed. The first Lake command in this directory uses [the pinned release](lean-toolchain). Dependency revisions are in [lake-manifest.json](lake-manifest.json). Use a clean copy without generated `.olean` files for a from-source check.

```sh
lake exe cache get
lake build LocalEdit
lake env lean scripts/Theorems.lean > inventory.tsv
```

Inspect a few central statements by adding the following to a scratch file at the project root and running `lake env lean Check.lean`.

```lean
import LocalEdit

#check LocalEdit.Port.guaranteed
#check LocalEdit.Alternative.lift_exists
#check LocalEdit.Alternative.solve_local
#check LocalEdit.Alternative.classify
#check LocalEdit.Alternative.nullity
#check LocalEdit.Solid.finite_requires_all
#check LocalEdit.Solid.inspect_two_thirds
#check LocalEdit.Solid.expected_probes
#check LocalEdit.Pointwise.interpolate
#check LocalEdit.Pointwise.certified
#check LocalEdit.P1.perforated
#check LocalEdit.ResidualBox.Receipt.global_bound
#check LocalEdit.ResidualField.assembled
#check LocalEdit.Blocks.checked
#check LocalEdit.Taylor.guaranteed
#check LocalEdit.Taylor.intact
#check LocalEdit.Cut.ellipse_decision
#check LocalEdit.Cut.parabolic_decision
#check LocalEdit.Cut.top_decision
#print axioms LocalEdit.Port.guaranteed
#print axioms LocalEdit.Beam.short_optimal
#print axioms LocalEdit.Robust.radius_exact
```

### Additional kernel and statement checks

The independent replay uses the toolchain's Comparator tools and a working Linux Bubblewrap installation. `scripts/bwrap-empty-run.py` handles a missing host `/run/user` as described in [LEAN.md](LEAN.md). If a ZIP extractor has dropped executable permissions, restore that script's owner-execute bit. Running independent checkers is heavier than building the library. Plan for hours, several gigabytes of scratch disk and more than 16 GiB of RAM if possible for the largest replays. Run sequentially on memory-constrained machines.

```sh
chmod u+x scripts/bwrap-empty-run.py
"$py" -m scripts.compare
"$py" -m scripts.integrity --scope all
"$py" -m scripts.supplement
```

The first command after `chmod` compares nine named statements. The next exports the entire permanent public theorem inventory at once. The final command builds the four example modules, checks their axioms and exports the auxiliary inventory. Both exports include their transitive dependencies. `scripts.supplement --build-only` builds and exports without replay, and `scripts.supplement --reuse` checks an existing export. The ordinary full runs include both actions. `scripts.check_evidence` expects all six replay judgements per export. Use a separate copy if experimenting with partial runs.

### Transfer under continuous balance

After `lake build LocalEdit`, run the following to check the nine continuous transfer results and replay the export on all six checkers. For the build and export alone add `--build-only`. The arithmetic example above has its own checks. See [PROOFS.md](PROOFS.md) to use the optional proof archive.

```sh
"$py" -m scripts.transfer_proofs
```

### Build the grid and check the walk

Run after `lake build LocalEdit`. Python 3.12's standard library suffices for the following commands. If only the walk is of interest use `--walk-only` on `grid_proofs`. To build and export the entire grid without external replay use `--build-only`. For all six library replays use the default for both the grid and diagonal builds. The full grid also includes the numerical selection theorem schema for the large beam. Its instantiation needs `patch_margins` as described below.

```sh
"$py" -m scripts.grid_proofs
"$py" -m scripts.walk_proofs --jobs 2
"$py" -m scripts.walk_choice
"$py" -m scripts.frontier_proofs
"$py" -m scripts.geometry_proofs
```

For a small initial test insert `"$py" -m scripts.walk_proofs --pilot 1` after building the grid. It writes a separate pilot directory. Use `--jobs 1` if memory is limited. The complete walk creates one proof batch for each group of 16 cases, a negative test file and an aggregation proof. `walk_choice` uses all of them. `frontier_proofs` uses the checked verdict and additional observations in the same equilibrium certificates. The geometry module checks the precomputed weights in `geometry/Prepared.lean` directly.

For external replay of the concrete walk exports, invoke these commands sequentially. The first two each took about 19 minutes on the original host. They verify proof terms and never call a numerical solver.

```sh
"$py" -m scripts.walk_choice --checker nanoda_bin
"$py" -m scripts.walk_choice --checker leanchecker-paranoid
"$py" -m scripts.frontier_proofs --nanoda
```

### Recheck individual numerical witnesses

There are three distinct costs. Rechecking scalar bounds against a supplied rational solution is cheap. Loading every element and testing every equilibrium and stress row is more expensive. Rebuilding all the formal exports is separate from both. To see a few complete field checks after the library build, use

```sh
"$py" -m scripts.fields --case exact --ids 0 607
"$py" -m scripts.point_fields --limit 2
"$py" -m scripts.envelope_fields --limit 2
"$py" -m scripts.additional_fields mapped --limit 2
```

To recheck the full archived numerical sets, use the batch sizes shown to match the distributed digests. These commands regenerate the large temporary Lean sources under `.work`. A proof is checked by the kernel and the declared axioms are printed for every requested theorem. Start clean after changing a checker or the Lean environment. The `--resume` flags can avoid repeating identical successful batches on an unchanged installation.

```sh
"$py" -m scripts.replay_lean
"$py" -m scripts.fields --all --batch 8 --resume
for dataset in green quick ledger
do
    "$py" -m scripts.group_fields "$dataset" --batch 8 --resume || exit 1
done
"$py" -m scripts.additional_fields mapped --batch 24 --resume
"$py" -m scripts.additional_fields portcap --batch 16 --resume
for dataset in fast interaction quartic
do
    "$py" -m scripts.additional_fields "$dataset" --batch 12 --resume || exit 1
done
"$py" -m scripts.display_fields archive --resume
"$py" -m scripts.display_fields mapped --resume
"$py" -m scripts.display_fields portcap --resume
"$py" -m scripts.point_fields --batch 16 --resume
"$py" -m scripts.envelope_fields --batch 16 --resume
"$py" -m scripts.residual_receipts --batch 128 --resume
"$py" -m scripts.sparse_receipts --resume
"$py" -m scripts.taylor_receipts --resume
"$py" -m scripts.random_receipts --resume
"$py" -m scripts.cut_choice --verify > .work/single-cut.log
"$py" -m scripts.patch_choice --verify
"$py" -m scripts.cut_margins --resume
cp results/patch-margins.json .work/patch-margins.original.json
"$py" -m scripts.patch_margins --resume
cp results/patch-margins.json .work/patch-margins.rebuilt.json
cp .work/patch-margins.original.json results/patch-margins.json
"$py" -m scripts.patch_margins --check-source
"$py" -m scripts.grid_proofs --ranked
"$py" audit/grid_trials.py --check --receipts .work/patch-replay
"$py" -m scripts.check_evidence --scratch
```

The original grid audit identifies the original patch manifest by bytes, including the build times. Both versions are retained in the commands above. The source check compares regenerated statements to the original digests. The last command is an **exact artifact comparison** requiring all the preceding proof exports, logs and generated objects on a matching build, including the recovery comparison's core export digest. Different compilation environments can give valid new proofs without reproducing every byte. For independent reproduction use the actual Lean checks, inspect the statements and compare each new report to the original. The optional `--save` on `scripts.check_evidence --scratch` writes the final combined `verification.json` only after all comparisons pass. It compares the actual source bytes with the archived hashes, the batch logs with the expected theorem names and axioms, and the independent grouped reconstruction with the proof generators.

There are two types of large-system checks. `residual_receipts` verifies margin and rounding inequalities for 8,192 large global trial summaries. `sparse_receipts` uses the 16 stored displacement fields from a separate reconstruction and verifies the underlying integer equations and stresses used for residual certification. Large fields are split into blocks. The proof of additivity combines them. Keep at least several GB of memory available and run one large batch at a time.

`taylor_receipts` and `random_receipts` verify additional summaries on 6,144 transitions and 1,280 random cuts. The choice scripts first check the two ranking tables against their respective searches. Use `--generate` in place of `--verify` to regenerate the table sources and timing records. Both `*_margins` scripts then combine the full controls with each selection table. They check all 9,216 rows in blocks of 128, followed by an aggregate theorem. Regeneration can consume several GB under `.work`. `--check-source` reconstructs the generated sources and checks their hashes against the stored results without requiring Lean.

The [separate arithmetic check of the five remaining identities per cut](audit/GRID_TRIALS.md) needs `g++` and development libraries for GMP and GMPXX. With these installed, run `"$py" audit/grid_trials.py --run`, optionally adding `--cpus 0,1` with two valid logical CPU numbers. This reruns all 9,216 proposals and independent exact measurements and compares against the frozen field and receipt digests. The recorded logs can be checked in seconds with just `--check`.

## Regenerate large reference solves

The first command writes fresh dyadic trial and residual summaries for all 8,192 large cases. The second reconstructs the exact reference intervals and compares all candidate methods, also using the two small rational archives. These calls do not require recompiling the online accelerators.

```sh
"$py" -m scripts.large_truth --out .work/my-references
"$py" -m scripts.reference_check --truths .work/my-references --save .work/my-check
```

The checker expects the same residual data as the original platform. Different floating proposals on other libraries can change the exact refined field and residual. For a fresh platform keep the `editbounds.refine` logs and `scripts.fast_audit` runs from the same environment as the new reference files. Mismatched runs are refused to avoid silently joining results from different inputs.

## Time the alternative solvers

Choose an available logical CPU. The primary run used CPU 4. Both timing scripts require the archived inputs and compare the recomputed certificate values with those inputs. The second script compares the cap calculation with two ordinary floating-point condensation paths. For a quick test append `--mesh 180 --count 32 --repeats 1` to the benchmark and `--partial` to the timing checker.

```sh
cpu=$("$py" -c 'import os; print(min(os.sched_getaffinity(0)))')
"$py" -m scripts.bench_cpu --cpu "$cpu" --out .work/my-timing
"$py" -m scripts.timing_check --folder .work/my-timing --write
"$py" -m scripts.float_trace --cpu "$cpu" --out .work/my-traces
"$py" -m scripts.float_trace --out .work/my-traces --check
```

`timing.json` holds the per-repeat totals, medians and break-even counts. `timing-*.jsonl.gz` holds individual timings and discrepancy flags. A break-even estimate extrapolates the observed mean per-query saving against additional setup. Compiler time is shown separately. Times include computing the requested response values and, in the main repeat, producing outward binary64 endpoints. Design generation, scoring the answers and writing logs are outside the timers.

## Repeat the stress and single-removal benchmarks

Use the `cpu` selection above and fresh directories. To run the stress adjoint timings, copy the existing inputs listed in `scripts.taylor_test.source`. The script authenticates their decompressed content and refuses to overwrite existing timing data.

```sh
mkdir -p .work/my-taylor
cp results/reference-check.json results/dispersed.jsonl.gz \
    results/dispersed-*.jsonl.gz results/ledger-*.jsonl.gz \
    results/reference-dispersed-*.jsonl.gz results/audit-dispersed-*.jsonl.gz \
    .work/my-taylor/
taskset -c "$cpu" "$py" -m scripts.taylor_test --folder .work/my-taylor
"$py" -m scripts.taylor_test --folder .work/my-taylor --check
```

The next commands make the fully verified control sweep and the search with selective global verification. An exhaustive sweep of this size took about 17 minutes on the recorded host. Skip the first three commands when only a fresh local search is needed.

```sh
taskset -c "$cpu" "$py" -m scripts.one_hole control --folder .work/my-cuts
taskset -c "$cpu" "$py" -m scripts.one_hole search --folder .work/my-cuts
"$py" -m scripts.one_hole check --folder .work/my-cuts --save
"$py" -m scripts.patch_trials --cpu "$cpu" --folder .work/my-local
"$py" -m scripts.patch_check --folder .work/my-local --only-local
"$py" -m scripts.patch_check --folder .work/my-local --save
taskset -c "$cpu" "$py" -m scripts.patch_random --folder .work/my-random --run
"$py" -m scripts.patch_float --folder .work/my-float --run --cpu "$cpu"
```

`patch_check --only-local` replays the decisions from the local transcript without a reference. Its full validation mode uses the archived exhaustive controls under `results`. `patch_random` computes fresh full controls on a different grid. `patch_float` compares three paired full and local sweeps with the archived transcript. The strict checks on matching source and transcript bytes can fail with different builds or numerical libraries. Preserve fresh records and diagnose differences before comparing speeds.

## Rebuild all numerical series

Work in a fresh copy if regenerating the main archive. The following sequence intentionally writes the default paths. The original transfer study also records the hashes of the versions used for timing. Current code adds input guards. Use `scripts.port_test --replay` and `scripts.point_test --fresh` to recompute both sides of existing comparisons without replacing their timing logs.

```sh
"$py" -m editbounds.experiments all
"$py" -m editbounds.refine
"$py" -m scripts.fast_audit
"$py" -m scripts.large_truth
"$py" -m scripts.reference_check --save results
"$py" -m scripts.green_test
"$py" -m scripts.port_test
"$py" -m scripts.correction_test
"$py" -m scripts.quartic_test
"$py" -m scripts.family_test
"$py" -m scripts.pair_test
"$py" -m scripts.diagnostics
"$py" -m scripts.width_tables
```

The mixed-site, quartic and dispersed interaction studies can each take several minutes. The [fixed-volume study](results/stream.md) gives the separate run commands for the two decision-dependent searches. The [tetrahedron balance implementation](tet_balance/README.md) and [brick solver](bricks/SOLVER.md#reproduction-and-checks) have additional tests. For the latter use [the benchmark commands](bricks/BENCH.md#reproduction) with the full archive. The independent reference-free decision checks are in [BRICK_SCORES.md](audit/BRICK_SCORES.md).

### Regenerating special-case mathematical data

The generated integer witness tables are already Lean source files. Rebuilding the proofs uses them directly. The following optional commands regenerate the tables in a disposable copy. They are proposal generators, and the Lean proofs verify their outputs. Some read independently produced input data from `audit/`.

```sh
"$py" -m scripts.cube_data
"$py" -m scripts.brick_data
"$py" -m scripts.beam_rank
"$py" -m scripts.beam_short
"$py" -m scripts.rounded_lean
"$py" -m scripts.robust
lake build LocalEdit
```

For a clean test of reproducibility, compare the regenerated numerical statements or digests of generated Lean files. Timings, temporary paths, gzip container timestamps and randomized solver choices can differ.

## Rebuild the report and distributions

To regenerate the illustrated brief, install the DejaVu Sans and Noto Sans, Serif and Serif Display fonts under `/usr/share/fonts/truetype`, or supply a matching `FONT_ROOT`. The following steps run without repeating any solves. For the two source bundles the packer uses Git's file list or the original full distribution's `SHA256SUMS`. The full archive includes run logs but omits build trees, generated scratch data and environments.

```sh
"$py" -m pip install reportlab==4.4.9 pypdf==6.21.4
"$py" -m scripts.report_pdf
"$py" -m scripts.package
```

The [optional proof archive](PROOFS.md) was produced with `"$py" -m scripts.proof_exports` after all relevant builds. It needs the actual NDJSON exports, including one earlier snapshot. To use a snapshot from the proof archive pass `--prior /path/to/elasticity-proofs/prior.ndjson`. Rebuilding the current solution from its sources does not require that snapshot. The packers write to `.work/packages` by default. Run `scripts.package` last to include an existing proof archive in the checksum list.
