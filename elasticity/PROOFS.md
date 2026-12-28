# Checking the proof exports without rebuilding mathlib

The optional **elasticity-proofs.tar.xz** contains the actual Lean proof terms for the four libraries, the continuous transfer lemmas, the 1,024-edit walk and the two statement comparisons. The Python solver, numerical logs and full mathematical exposition are in **elasticity-bounds.zip**. A smaller source edition is **elasticity-lean.zip**.

## Fast inspection

Extract in a fresh directory. Allow about 1.4 GB of disk for the extracted files. In the extracted `elasticity-proofs` directory run the following.

```sh
sha256sum -c SHA256SUMS
python3 inspect_exports.py
```

The Python command checks the hashes, finds the named theorem declarations and checks the axiom names. It needs only Python 3.12. It does **not** verify proof terms. The output is a quick way to see which declarations each export contains. `exports.json` gives the target names and the SHA-256 for each export. Compare with the records in the source package. `reports` stores the corresponding reports when the exports were built.

## Kernel replay

With elan installed the `lean-toolchain` file selects Lean 4.37.1. The initial toolchain installation can need a network connection. No local project build or mathlib download is needed for replay of these exports. The tests here used Linux. Use one command at a time. Allow minutes to tens of minutes for a single export and several GB of RAM. The first command checks the full 1,024-state walk and all three ranges of the winner. The second checks the version ending with the original screen and first change of winner.

```sh
python3 inspect_exports.py frontier --kernel nanoda_bin
python3 inspect_exports.py walk --kernel leanchecker-paranoid
python3 inspect_exports.py core --kernel nanoda_bin
```

For example, the second kernel invocation can also be run directly.

```sh
"$(lean --print-prefix)/bin/leanchecker-paranoid" --from-export "$PWD/walk.ndjson"
```

| Export | Scope |
|---|---|
| `core` | 1,511 public theorem constants, including the prepared-interface theorem, mechanisms and inspection lower bounds |
| `examples` | 261 auxiliary constants, including the two 9,216-row selection tables |
| `grid` | 218 constants for the grid and decision logic, including the conditional large-grid theorem schema |
| `weights` | 62 constants for the inverse diagonal and stability lower bound, including a uniform guarantee with 55 checked preparation fields |
| `transfer` | Nine conditional work, goal and stress transfer lemmas for arbitrary stress and displacement spaces |
| `walk` | 1,024 assembled solutions, the chosen design and the first switch |
| `frontier` | Same walk plus the complete solution for all tip limits in that candidate set |
| `solution` | Nine implementations of separately stated goals |
| `challenge` | Nine **statement placeholders** for comparison only. This is the only file with `sorryAx`. It is never a solution. |
| `prior` | Historical proof export for the 1,495 earlier statements, before separating the two ranking modules |

This archive contains the named exports and their dependencies. It omits the separate large temporary numerical batches, including `CutResult.lean`'s instantiated residual data. The complete source edition describes how to regenerate those.

## Compare statements

Lean Comparator and a working Bubblewrap setup on Linux are needed for these two commands. The wrapper handles hosts lacking `/run/user`. It preserves the sandbox settings and supplies an empty `/run`. The commands compare the solution with the nine separate goal statements, then the final core with the earlier 1,495 theorem statements. The first comparison used all six available checkers in the original run. These commands request the default checker.

```sh
chmod u+x bwrap-empty-run.py
python3 inspect_exports.py --compare goals
python3 inspect_exports.py --compare prior
```

A replay validates the exported mathematics. Inspect the actual theorem statements in the Lean source to check that they express the question you care about. To check the link to source, regenerate the exports and compare the digests. To check the link to the physical model, inspect the grid, units, restraints, loads, geometry and stress definition.

## Attribution

Lean's exporter produced these files in NDJSON format. Each contains this project's declarations and transitive library dependencies, including declarations from Lean and mathlib. Exporting changes the representation. Source versions and dependency URLs appear in `lean-toolchain` and `dependencies.json`. `licenses` contains license information from those dependencies. The bundle includes no toolchain binaries.
