module

public import LocalEdit.RoundedData
public import LocalEdit.Strain

/-!
One direct integer calculation of the regularized fourth moment on
the midpoint field, with integer witnesses for both square roots.
-/
@[expose] public section
namespace LocalEdit.Beam.Broken.Witnesses

set_option maxRecDepth 65536
set_option maxHeartbeats 64000000

theorem m4_eq : (2*D)^4 + 1000^4 * board.intMoment (fieldSum w0) = 1000^4 * M := by
  decide +kernel

theorem roots : 0 ≤ ml ∧ 0 ≤ mh ∧ 0 ≤ M ∧ ml^4 ≤ M ∧ M ≤ mh^4 := by decide +kernel

theorem ms_ok : 0 ≤ ms ∧ 3*(U00-L00) ≤ 10*ms^2 := by decide +kernel

end LocalEdit.Beam.Broken.Witnesses
