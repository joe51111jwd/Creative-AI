module

public import LocalEdit.Energy
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.FieldSimp
import Mathlib.Tactic.Positivity

/-! Why the known solution alone cannot imply finite upper bounds. -/
@[expose] public section
noncomputable section
open Matrix

namespace LocalEdit

variable {N : Type*} [Fintype N]

/-- A free mode doing work against the load prevents equilibrium altogether. -/
theorem incompatible {K : Matrix N N ℝ} (hK : K.PosSemidef) {f r : N → ℝ}
    (hn : K *ᵥ r = 0) (hf : r ⬝ᵥ f ≠ 0) : ¬ ∃ u, K *ᵥ u = f := by
  rintro ⟨u, rfl⟩
  apply hf
  change a K r u = 0
  rw [a_symm hK, a, hn, dotProduct_zero]

/-- With a solution, a measurement seeing a free mode has no finite upper bound.
A nonzero negative pairing can be made positive by reversing the free mode. -/
theorem free_measurement {K : Matrix N N ℝ} {u f r g : N → ℝ}
    (hu : K *ᵥ u = f) (hn : K *ᵥ r = 0) (hg : 0 < g ⬝ᵥ r) (M : ℝ) :
    ∃ v, K *ᵥ v = f ∧ M < g ⬝ᵥ v := by
  refine ⟨u + ((M - g ⬝ᵥ u + 1) / (g ⬝ᵥ r)) • r, ?_, ?_⟩
  · rw [mulVec_add, mulVec_smul, hu, hn, smul_zero, add_zero]
  · rw [dotProduct_add, dotProduct_smul, smul_eq_mul, div_mul_cancel₀ _ hg.ne']
    linarith

namespace Bridge

/-- Two visible unit ground springs joined by a hidden spring k. Loads (1,1). -/
def before (k x y : ℝ) : Prop :=
  x + k * (x - y) = 1 ∧ y - k * (x - y) = 1

/-- The left ground spring is removed exactly. -/
def after (k x y : ℝ) : Prop :=
  k * (x - y) = 1 ∧ y - k * (x - y) = 1

theorem fixed_old (k : ℝ) : before k 1 1 := by simp [before]

theorem old_unique {k x y : ℝ} (hk : 0 < k) (h : before k x y) :
    x = 1 ∧ y = 1 := by
  have hz : (1 + 2*k) * (x-y) = 0 := by
    obtain ⟨h1,h2⟩ := h
    linarith
  have hxy := sub_eq_zero.mp ((mul_eq_zero.mp hz).resolve_left
    (by positivity : 1 + 2*k ≠ 0))
  obtain ⟨h1,h2⟩ := h
  rw [hxy, sub_self, mul_zero, add_zero] at h1
  exact ⟨hxy.trans h1, h1⟩

theorem new_unique {k x y : ℝ} (hk : 0 < k) (h : after k x y) :
    x = 2 + 1/k ∧ y = 2 := by
  obtain ⟨h1,h2⟩ := h
  have hy : y = 2 := by linarith
  have hx : x-y = 1/k := (eq_div_iff hk.ne').mpr (by rw [mul_comm, h1])
  exact ⟨by linarith, hy⟩

theorem stable_after {k : ℝ} (hk : 0 < k) (x y : ℝ) (hv : x ≠ 0 ∨ y ≠ 0) :
    0 < y^2 + k*(x-y)^2 := by
  by_cases hy : y = 0
  · have hx := hv.resolve_right (not_not.mpr hy)
    rw [hy, sub_zero]
    positivity
  · exact add_pos_of_pos_of_nonneg (sq_pos_of_ne_zero hy) (by positivity)

/-- Arbitrary functions of the entire old two-coordinate solution still fail.
All data except the hidden stiffness and the resulting new solution are fixed. -/
theorem no_finite_upper (pointUpper complianceUpper : ℝ → ℝ → ℝ) :
    ∃ k x y : ℝ, 0 < k ∧ before k 1 1 ∧ after k x y ∧
      pointUpper 1 1 < x ∧ complianceUpper 1 1 < x+y := by
  let r := |pointUpper 1 1| + |complianceUpper 1 1| + 1
  have hr : 0 < r := by unfold r; positivity
  refine ⟨1/r, 2+r, 2, by positivity, fixed_old _, ?_, ?_, ?_⟩
  · have h : 1/r * (2+r-2) = 1 := by
      rw [add_sub_cancel_left, div_mul_cancel₀ _ hr.ne']
    exact ⟨h, by rw [h]; norm_num⟩
  · unfold r
    linarith [le_abs_self (pointUpper 1 1), abs_nonneg (complianceUpper 1 1)]
  · unfold r
    linarith [le_abs_self (complianceUpper 1 1), abs_nonneg (pointUpper 1 1)]

theorem severed (x y : ℝ) : ¬ after 0 x y := by simp [after]

end Bridge
end LocalEdit

