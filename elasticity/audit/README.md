# Independent FEM checks

These tests compare the reported discrete models against alternative assemblies, direct rational solves and explicit counterexamples. They exercise the connection between mathematical assumptions and runtime data. They provide finite-case evidence. Formal claims are limited to their actual Lean statements.

| Question | Record |
|:--|:--|
| What if a double-precision re-solve is compared with the raw bounds? | [All 122,880 comparisons](raw_vs_display.json), [87 additional cases](raw_vs_display.csv), [replay](raw_vs_display.py) |
| Which single removal minimizes the smooth stress on the largest beam? | [All 9,216 designs, dense updates and selective verification](CUT_SEARCH.md) |
| Do the five measured trial identities in the large-grid Lean proof hold for all cuts? | [All 46,080 equalities, recomputed independently](GRID_TRIALS.md) |
| Can larger patches finish that search with zero global solves on edited designs? | [Paired patch proof and state guards](PAIR_PATCH.md), [independent rational algebra check](patch_algebra.py) and [measured complete search](../results/one-hole.md) |
| Can a bounded neighborhood and every old stress and displacement suffice? | [A constant-material counterexample](BRIDGE.md) and [two supporting constructions](BRIDGE_APPENDIX.md) |
| Can a single unchecked part hide an arbitrarily large response? | [Many independent geometric parameters with fixed total volume](LAYERS.md) |
| How quickly does a shrinking layer amplify each observable? | [Sharp constants from an explicit equilibrated stress](SHARP.md) |
| Can a fixed lower bound on cell quality restore a sublinear deterministic inspection guarantee? | [Two widths and only six scalar restraints](NOMINAL.md) |
| Which tetrahedral fields, interval endpoints and pruning decisions were rechecked? | [Tetrahedral audit](P1.md) |
| Are the residual references reliable on larger meshes? | [Independent stability estimates and full solves](LARGE_EDGES.md) |
| How many distinct inputs do the proof files cover? | [All grouped source reconstructions](FIELDS.md) |
| What if the measurement is inside an element or on its face? | [Physical point tests](POINTS.md) and [boundary cases](P1.md#point-interpolation-on-edges-and-faces) |
| Which bounds from one old solution are attained? | [Exact endpoint tests](ENVELOPE.md) and [the reconstructed physical examples](ENVELOPE_FIELDS.md) |
| Can a strict improvement meet a signed constraint? | [Complete test for the matrix completion model](JOINT.md) |
| What happens when signed trace coefficients cancel? | [Independent port reconstruction and binary64 radius improvements](PORT.md) |
| Which material constants do the two element-level comparisons require? | [Local matrix checks and counterexamples](ELEMENTS.md) |
| Can two common trial fields certify an optimum over 1,296 choices? | [Search and independent ranking audit](INTERACTIONS.md) |
| Can a floating approximation give a small, integer-checkable certificate? | [Rounded witnesses and a standalone verifier](ROUNDED.md) |
| How much can two point loads change before the winning designs change? | [Exact load threshold and a counterexample just outside](LOADS.md) |
| What goes wrong with a narrow NumPy index? | [Original failure, affected cases and correction](INDICES.md) |
| Do the fixed-point accelerators cover the same exact solutions? | [Integer arithmetic, residuals and quartic coefficients](QUICK.md) |
| Can a stress adjoint tighten the reversible bounds? | [Adjoint preparation](GRADIENT.md) and [exact derivative, remainder and rounding checks](TAYLOR_EDGES.md) |
| Do the face-tree and routed residual bounds work on irregular patches? | [Force transfer and cyclic compatibility](TREE.md) |
| What does the unit-brick certificate require, especially at underflow? | [Unit-brick audit](BRICKS.md) |
| Can the brick solver certify a better design without a supplied numerical target? | [Exact score comparisons and a reference-free replay](BRICK_SCORES.md) |

The reproduction commands in each note assume the repository root, its Python environment and the published result files. The tests use one computational thread per process. Some Linux-specific probes use CPU affinity. The floating-mode probes exercise x86 SSE controls. Native arithmetic comparisons require a C++20 compiler with undefined-behavior sanitizer support. Files under the ignored work directory are necessary only for optional checks against the actual materialized Lean inputs and logs.
