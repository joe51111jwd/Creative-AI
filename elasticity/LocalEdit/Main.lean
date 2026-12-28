module

public import LocalEdit.Goals
public import LocalEdit.Limits
public import LocalEdit.Midpoint
public import LocalEdit.Packed
public import LocalEdit.Moments
public import LocalEdit.BrickBound
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring

/-! Adapters to the separately stated mathematical goals.
No theorem from this module is imported into the challenge statements. -/
@[expose] public section
noncomputable section
open Matrix LocalEdit
namespace VerifiedEdit

theorem condensation : EditGoals.Condensation := by
  intro E T _ _ _ _ A B D f g hA hK
  refine ⟨supported_iff A B D hA hK, condense_iff A B D f g hA.isUnit, ?_⟩
  intro y x h1 h2
  have hy := ((condense_iff A B D f g hA.isUnit y x).mp ⟨h1,h2⟩).1
  rw [hy]
  exact ⟨compliance A B f g hA x, linear_output A B f x⟩

theorem update : EditGoals.Update := by
  intro N S _ _ _ _ A P D u f d
  dsimp only
  intro hA hK hu
  refine ⟨Charge.supported A P D hA hK, ?_⟩
  intro w x hs hw
  exact ⟨Charge.solution_iff (A := A) (P := P) (D := D) hA.isUnit hu hs hw x,
    Charge.compliance hA hu w d P⟩

theorem patch : EditGoals.Patch := by
  intro N P I _ _ _ K L R u v f w t g z b hk hu hw ps dom hb hd
  have primal : K *ᵥ (u-v) = ∑ i, (R i)ᵀ *ᵥ L i *ᵥ z i := by rw [mulVec_sub, hu, hb]
  have dual : K *ᵥ (w-t) = ∑ i, (R i)ᵀ *ᵥ L i *ᵥ b i := by rw [mulVec_sub, hw, hd]
  dsimp only
  constructor
  · have id := corrected_identity hk.posSemidef hu hu v v
    have ub := sum_patch_bound K L R z (u-v) ps dom primal
    have nn := energy_nonneg hk.posSemidef (u-v)
    rw [dotProduct_sub, dotProduct_comm v f] at id
    unfold EditGoals.quadratic
    unfold a at id ub nn
    constructor <;> linarith only [id, ub, nn]
  · have h := sharp_cross L R (u-v) (w-t) z b ps dom primal dual
    rw [← corrected_identity hk.posSemidef hu hw, sub_sub] at h
    exact h

theorem packed : EditGoals.Packed := by
  intro E J _ _ _ M z
  exact Packed.packed_gram M z

theorem stressTail : EditGoals.StressTail := by
  intro E _ s t
  let a := fun i => vm2 (s i)
  let d := fun i => vm2 (t i)
  let b := fun i => vm2 (s i + t i) - a i - d i
  have hd : ∀ i, 0 ≤ d i := by
    intro i
    unfold d
    rw [← vm_rep]
    exact Finset.sum_nonneg (fun _ _ => sq_nonneg _)
  have h := Moments.estimate a b d hd
  have eq : Moments.total a b d = ∑ i, vm2 (s i+t i)^2 := by
    apply Finset.sum_congr rfl
    intro i _
    dsimp [b]
    ring
  rw [eq] at h
  exact h

theorem stressEnergy : EditGoals.StressEnergy := by
  intro E _ s t energy c eta hc h he
  have est := stress_error s t energy c eta hc h he
  have id (x : E → Fin 6 → ℝ) :
      four (fun i => Real.sqrt (vm2 (x i))) = Real.sqrt (Real.sqrt (∑ i, vm2 (x i)^2)) := by
    have nn (i : E) : 0 ≤ vm2 (x i) := by
      rw [← vm_rep]
      exact Finset.sum_nonneg (fun _ _ => sq_nonneg _)
    simp only [four, two, Real.sq_sqrt (nn _)]
  dsimp only at est
  rw [id, id] at est
  exact est

theorem screening : EditGoals.Screening := by
  intro candidate incumbent lower upper stress sLow limit bestStress sHigh
  exact constrained_prune

theorem impossibility : EditGoals.Impossibility := Bridge.no_finite_upper

theorem brick : EditGoals.Brick := by
  have hk : EditGoals.cube = Brick.unitK := by
    rw [Brick.unitK, ← Brick.Data.formula_correct]
    rfl
  have hr : EditGoals.motions = Brick.realM Brick.Data.R := by
    rw [← Brick.Data.modes_correct]
    rfl
  unfold EditGoals.Brick
  rw [hk, hr]
  exact ⟨Brick.positive, Brick.kernel_iff, Brick.balanced_cost⟩

end VerifiedEdit

