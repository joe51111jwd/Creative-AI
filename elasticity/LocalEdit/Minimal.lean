module

public import LocalEdit.Ranking
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.NormNum

/-! A pair of trial fields covers all nonfinalists, whereas even the
weaker target 0.676 cannot be attained by one common displacement. -/
@[expose] public section
namespace LocalEdit.Beam.Cert
open LocalEdit.Trial

theorem minimal :
    (∃ u v : State, ∀ d, rest d → threshold < trialValue d u ∨ threshold < trialValue d v) ∧
    ¬ (∃ u : State, ∀ d, rest d → 676/1000 ≤ trialValue d u) := by
  constructor
  · refine ⟨(FieldData.mk x0 denom).u,(FieldData.mk x1 denom).u,?_⟩
    intro d hd
    rcases cover_point all_covered hd with h|h
    · exact .inl (test_sound profile0 h)
    · exact .inr (test_sound profile1 h)
  · rintro ⟨u,h⟩
    have a := h left (by unfold rest; decide +kernel)
    have b := h right (by unfold rest; decide +kernel)
    have m := lower (valid_sound pair_ok) u
    rw [scale_action,energy,scale_action] at m
    have c := pair_ub
    unfold C at c
    unfold trialValue at a b
    norm_num at m
    linarith only [a,b,m,c]

end LocalEdit.Beam.Cert
