# From the physical model to the archived sparse proof inputs

[The small-model diagnostics](../results/diagnostics.json) contain 17 labelled series. The [independent coverage check](full_coverage.py) counted **31,744 boxes of four intervals each**, spanning 13,312 grouped field rows and 8,768 distinct combinations of mesh, loads, ties and material choices. It verified every rational interval against its recorded exact output. [The detailed counts](full_coverage.json) distinguish repeated measurements and repeated inputs. The three clamp-face coincidences identified in [the primary streams](field_coverage.json) account for the reduction to 8,765 distinct exact output tuples. There were 28,604 distinct model and box pairs.

The 4,096 original single-box full-field witnesses are included in the grouped data. Counting their batch files again would inflate the apparent coverage. The green comparison labels also reuse projected boxes as two-anchor boxes on 1,536 rows. On that stream 512 rows removed the cap and used the second anchor, improving the stress interval in every such case. [The complete green comparison](green_witness.json) checks the 5% width criterion by exact fourth powers.

## Independent reconstruction

The [group checker](group_check.py) and [additional checker](additional_check.py) use the signed-face [element oracle](oracle.py) to assemble the entire active P1 problem. No matrix, load or stress operator from the solver or replay generator is used. The geometry and boundary convention must be common to both implementations. The check regenerates cap coordinates and patch ties from their original definitions. In the mapped family [a separate assembly](PORT.md) verifies the two signed sparse observation rows, including the changes of sign from the tie. Full-system solves are exact, using FLINT with denominator clearing. Every free residual is required to vanish.

The independent serializer writes the integer field, every load and stiffness row, six stress operators per cell, the two observation indices or signed maps, and the endpoints. For several boxes at one field it computes their componentwise intersection and includes the original boxes as separate rows. The next table links its complete source hashes and counts. A source hash includes the proof text as well as the numerical values.

| Reconstructed inputs | Fields | Boxes | Equations | Element records | Batches |
|:--|--:|--:|--:|--:|--:|
| [Green](green_batches.json) | 2,048 | 10,240 | 382,410 | 368,576 | 256 |
| [Original cap and Quick](quick_batches.json) | 2,048 | 4,096 | 387,390 | 376,938 | 256 |
| [Original dispersed and Ledger](ledger_batches.json) | 2,048 | 4,096 | 368,640 | 352,256 | 256 |
| [Mapped port](mapped_batches.json) | 1,024 | 1,024 | 17,652 | 10,228 | 43 |
| [Cap port](portcap_batches.json) | 1,024 | 1,024 | 64,998 | 53,410 | 64 |
| [Fast](fast_batches.json) | 2,048 | 2,048 | 387,390 | 376,938 | 171 |
| [Three interaction steps](interaction_batches.json) | 2,048 | 6,144 | 368,640 | 352,256 | 171 |
| [Three quartic constructions](quartic_batches.json) | 1,024 | 3,072 | 188,496 | 182,924 | 86 |
| **Total** | **13,312** | **31,744** | **2,165,616** | **2,073,526** | **1,303** |

## Comparison with the generated files

All **1,303** independently reconstructed batches matched the archived manifests and the actual generated source bytes by SHA-256. Each of the 13,312 printed theorem reports had exactly the expected axiom list. I also reran every stream separately in memory. The regenerated-source comparison, integer readback and modular result agreed exactly with the checks on the generated files. The eight comparisons are [Green](green_witness.json), [Quick](quick_witness.json), [Ledger](ledger_witness.json), [mapped](mapped_witness.json), [cap](portcap_witness.json), [Fast](fast_witness.json), [interaction](interaction_witness.json) and [quartic](quartic_witness.json).

[Integer readback](field_readback.json) checked 50,929,900 nonzero stiffness entries, 56,297,113 nonzero stress entries, 66,654 nonzero load entries and 10,343 nonzero signed-map coefficients. There were 15,180 negative readings among the two observations per field. The reader confirmed equilibrium and inclusion of the recomputed observables in all 31,744 four-output boxes.

Every one of the 13,312 scaled stiffness matrices had a [nonzero determinant modulo 134217689](field_rank.json). All 2,165,616 pivots were nonzero in that prime field. The digest in each rank record hashes one line per field, in source order. Each line holds the zero-based field ID, dimension, prime and determinant residue as space-separated decimal integers followed by a line feed.

## What the checks establish

The source comparison requires identical ordered case IDs, per-batch counts and SHA-256 digests against each available replay manifest. With the generated source directory present it also hashes each actual file and checks the literal axiom report for each generated theorem. The expected axiom list is propext, Classical.choice and Quot.sound.

[The integer reader](field_readback.py) separately parses the materialized Lean declarations using only the Python standard library. It requires complete row numbering, valid distinct sparse column indices, symmetric stiffness and positive diagonal. It tests equilibrium using integer dot products, computes compliance from the assembled load rows, checks both signed observations and accumulates the stress moment from \(3\sigma:\sigma-(\operatorname{tr}\sigma)^2\), twice the squared von Mises stress. The reader checks the fourth moment with regularizer \(1/1000\), all endpoint comparisons with exact fractions, and equality of the recorded inner box to the componentwise intersection.

[The modular checker](field_rank.py) tests uniqueness directly on the integer stiffnesses in the generated sources. A common positive scale does not affect nonsingularity. After checking symmetry it eliminates one row and column at a time over a prime field. At a nonzero diagonal pivot \(d\), subtracting the first column times \(d^{-1}\) times the first row from the trailing block produces its Schur complement. The product of the pivots is the determinant modulo the chosen prime. A nonzero residue proves that the integer determinant is nonzero and therefore also proves uniqueness over the reals. This implication is exact. A zero pivot could be inconclusive, in which case the checker retries with another prime or reports failure. It verifies primality by trial division.

These layers of evidence serve different purposes. The independent assembly tests the passage from geometry and boundary conditions to the supplied data. The integer reader recomputes the numerics encoded in the text. The Lean results apply to the elaborated expressions, conditional on what the declarations actually contain. Neither a source checksum nor an axiom log is itself a proof. The separate integer reader is not a Lean kernel.

## Reproduction

The [in-memory checker](field_memory.py) needs the project Python environment and the archived results. It does not require Lean or any generated work directory. For example, the mapped command independently solves 1,024 models, compares the regenerated batch bytes by SHA-256, checks all trial radii and signed maps, recomputes the outputs from the serialized integers and tests matrix rank. Replace `mapped` with `all` to run all eight streams. This mode does not run the Lean kernel or inspect its logs.

~~~bash
.venv/bin/python -m audit.field_memory mapped
~~~

The inventory alone needs only the standard library.

~~~bash
python -S -m audit.field_coverage
python -S -m audit.full_coverage
~~~

To recompute all physical models and compare to published batch manifests, use the project environment. The full checks can take several minutes. If the generated Lean files and logs are available, append the local directory option shown below to check them too.

~~~bash
export PYTHONDONTWRITEBYTECODE=1 OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
for group in green quick ledger
do
  .venv/bin/python -m audit.group_check "$group"
done
for group in mapped portcap fast interaction quartic
do
  .venv/bin/python -m audit.additional_check "$group"
done
~~~

A faster comparison uses the archived independently generated digests instead of re-solving systems. The following commands need the actual generated files and axiom logs in the ignored working directory. Omit the local option for a manifest-only comparison. The final two integer checks always require the generated sources.

~~~bash
for group in green quick ledger
do
  python -S -m audit.group_check "$group" --compare "audit/${group}_batches.json" --local .work/groups
done
for group in mapped portcap fast interaction quartic
do
  python -S -m audit.additional_check "$group" --compare "audit/${group}_batches.json" --local .work/groups
done
python -S -m audit.field_readback all
python -S -m audit.field_rank all
~~~
