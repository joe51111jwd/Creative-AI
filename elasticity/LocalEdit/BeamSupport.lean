module

public import LocalEdit.Beam
public import LocalEdit.Propagation

/-!
All 1,296 four-void beams have no rigid modes. In the 26 common cubes
two passes suffice to fix every coordinate except the last three. Each
of the six possible choices in cube 29 fixes those too. We do not
postulate connectivity or positive definiteness.
-/
@[expose] public section
namespace LocalEdit.Beam
open LocalEdit.Trial

set_option maxRecDepth 65536
set_option maxHeartbeats 64000000

theorem common_bits : sweep common (sweep common 0) = 2^177-1 := by decide +kernel
theorem final_bits : ∀ k : Fin 6, sweep (cube 29 k.val) (2^177-1) = 2^180-1 := by
  decide +kernel

theorem common_scope : inBounds 180 common = true := by decide +kernel
theorem variable_scope : ∀ k : Fin 6, inBounds 180 (cube 0 k.val) ∧
    inBounds 180 (cube 5 k.val) ∧ inBounds 180 (cube 12 k.val) ∧
    inBounds 180 (cube 29 k.val) := by decide +kernel

theorem full_scope (d : Choice) : inBounds 180 (model d) = true := by
  rw [model,inBounds,inBounds,inBounds,inBounds,common_scope,
    (variable_scope d.1).1, (variable_scope d.2.1).2.1,
    (variable_scope d.2.2.1).2.2.1, (variable_scope d.2.2.2).2.2.2]
  rfl

theorem rigid (d : Choice) (x : State) (h : energy x (model d) = 0) :
    ∀ i, i < 180 → x i = 0 := by
  rw [model] at h
  obtain ⟨hu,hv⟩ := split_zero h
  have hw := (split_zero (split_zero hv).2).2
  have hk := sweep_sound (sweep_sound (known_zero x) hu) hu
  rw [common_bits] at hk
  have hf := sweep_sound hk hw
  rw [final_bits] at hf
  intro i hi
  exact hf i (by rw [Nat.testBit_two_pow_sub_one]; exact decide_eq_true hi)

end LocalEdit.Beam
