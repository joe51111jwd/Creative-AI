# Small integer indices changed which field entries were read

A public ledger call using a narrow NumPy scalar produced an inward interval before the index correction. Python integer calls in the archived experiments were unaffected. With NumPy 2.3.5 the original reproducer was

~~~python
a = PatchAnchor.prepare(Mesh(5, 3, 2))
b = Ledger(a).set_cell(np.int8(29), np.int8(0))
~~~

The compliance lower endpoint was about 0.76763 and the true value about 0.67566. The true tip displacement was about −1.14684, above the reported upper endpoint of about −1.33921. The original run emitted 36 integer-overflow warnings but still returned a result. [The original record](int8_before.json) preserves all eight exact endpoints and both affected source digests. [The regression data](index.json) give exact linear references and corrected endpoints.

## Failure mechanism

A field lookup on this mesh should read row \(36+3v+a\) for a free node numbered \(v\) and component \(a\). Index arithmetic beginning with a NumPy byte could wrap at 128. Python interprets a negative subscript relative to the end of the 216-row field, so these accesses remained in range. For example, row 165 became row \(-91\), which is row 125. A different bug affected the list of active holes, since a flattened index \(6j+k\) can reach 179 on this mesh.

[The correction](../editbounds/model.py) converts cell, node and degree-of-freedom indices to Python integers before arithmetic. [The ledger](../editbounds/patch.py) normalizes its arguments before insertion, lookup and arithmetic. Unrepresentable values already wrapped by a caller cannot be inferred from the resulting bytes.

## Coverage

For each of the 180 possible single holes I independently assembled the complete system, solved it exactly, and checked its residual and four outputs. For each of the 2,048 archived states I used the rational references independently reproduced in the [full-field check](witness.json). Passing the archived edits through the old signed-byte interface gives the counterfactual results below. The original experiment passed Python integers.

| Input set under the old signed-byte arithmetic | Cases | Boxes missing at least one output | Wrong hole list | Compliance below lower | Tip above upper | Midpoint below lower | Midpoint above upper | Smooth stress below lower |
|:---|---:|---:|---:|---:|---:|---:|---:|---:|
| All single holes | 180 | 96 | 52 | 96 | 74 | 32 | 12 | 16 |
| Archived sequence with byte indices | 2,048 | 1,860 | 1,677 | 1,860 | 1,390 | 205 | 27 | 72 |

Counts overlap because a single box can miss several outputs. All single holes numbered 84 through 179 missed compliance. Unsigned-byte arithmetic happened to give the correct endpoints on this grid. [The case list](index.json) groups every offending ID by the exact set of missed components and directions. Single-hole IDs equal six times the zero-based cell number plus the omitted tetrahedron number. Sequence IDs are zero-based row numbers.

[The portable check](index_check.py) reproduces the old subscript arithmetic by applying modulo 256 to the final field address. All intervening arithmetic after splitting the small cell ID was linear. A further [historical replay](index_replay.py) loaded both exact old sources in memory after checking their SHA-256 digests. Every one of the 2,228 signed and 2,228 unsigned endpoint sets and corresponding index lists matched the portable reconstruction. [The replay digests](index_original.json) record that comparison.

All fixed signed and unsigned 8, 16, 32 and 64 bit inputs agreed on every individual hole. All 1,440 of those boxes, 180 signed-byte singles with quick setup, and two further 2,048-row signed-byte chains with the two setup methods contained their rational references. Every ordinary-setup endpoint was identical to the original Python-integer run. These were all checked without a tolerance.

~~~bash
.venv/bin/python -m audit.index_check
~~~

The optional historical replay needs the recorded NumPy version. It reconstructs the original narrow-index versions of the model and ledger from the [saved model](../results/snapshot/input-v1/model.py.txt) and [saved patch](../results/snapshot/input-v1/patch.py.txt) by removing only their index normalization in memory. Both the input-v1 snapshot digests and the reconstructed historical digests must match before execution. This isolates the index defect from later changes to numeric input handling.

~~~bash
.venv/bin/python -m audit.index_replay
~~~

## Exhaustive constitutive and decision checks after normalization

[The byte audit](scalar_check.py) additionally checks scalar values once they reach material arithmetic, stress evaluation and pruning. It uses every pair of values of the NumPy types int8 and uint8, independently selecting each argument's type. Every typed pair is passed as \((\mu,\lambda)\) on the coordinate tetrahedron \(0,e_x,e_y,e_z\).

The independent element formula uses constant test gradients \(g_i\) and trial gradients \(g_j\). For scalar components \(r,s\) the stiffness entry is

\[
  K_{ir,js}=\tfrac16[\mu\delta_{rs}(g_i\cdot g_j)+
           \mu(g_i)_s(g_j)_r+\lambda(g_i)_r(g_j)_s].
\]

The stress operator follows by applying the isotropic law to each basis gradient. The checker builds independent coefficient matrices for the two moduli and compares every stiffness and stress entry exactly. It also checks the squared von Mises formula on the alternating six-vector of the two typed values. The screening test places the two endpoints in ascending order for a signed observation and compares its exact width with 173. A separate zero-width test checks objective ordering including ties. Signed negative test values here exercise scalar comparisons only.

[The results](scalar_check.json) cover 262,144 typed pairs. All 172,310 physically admissible pairs gave the expected element matrices and all 89,834 inadmissible pairs were refused. The stress arithmetic and comparison tests passed for every pair. There were 57,922 observation widths above 173 and 131,456 discard outcomes in the independent ordering test. The test treats arithmetic warnings as failures.

~~~bash
.venv/bin/python -m audit.scalar_check
~~~
