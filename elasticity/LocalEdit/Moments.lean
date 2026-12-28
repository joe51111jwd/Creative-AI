module

public import LocalEdit.StressError
public import LocalEdit.Charge
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Positivity

/-! Enclose the fourth moment using only response data of degree at most two.
The cubic and quartic terms are bounded together as a norm. Apply separately
to disjoint buckets or after excluding selected samples evaluated exactly. -/
@[expose] public section
noncomputable section
open Matrix
namespace LocalEdit.Moments

variable {I J N : Type*} [Fintype I] [Fintype J] [Fintype N]

def constantTerm (a b d : I → ℝ) : ℝ := ∑ i, ((a i)^2 + 2 * a i * (b i + d i))
def total (a b d : I → ℝ) : ℝ := ∑ i, (a i + b i + d i)^2

theorem split (a b d : I → ℝ) : total a b d = constantTerm a b d + two (b+d)^2 := by
  rw [total, constantTerm, two_sq, ← Finset.sum_add_distrib]
  apply Finset.sum_congr rfl
  intro i _
  rw [Pi.add_apply]
  ring

/-- D is an upper bound on the 2-norm of the quadratic terms d. The cheapest
valid choice is their sum, since each one is nonnegative. -/
theorem sandwich (a b d : I → ℝ) (D : ℝ) (hD : two d ≤ D) :
    constantTerm a b d + (max 0 (two b-D))^2 ≤ total a b d ∧
    total a b d ≤ constantTerm a b d + (two b+D)^2 := by
  have h1 : two (b+d) ≤ two b + D := (two_add b d).trans (add_le_add_right hD _)
  have h2 := two_add (b+d) (-d)
  rw [add_neg_cancel_right, two_neg] at h2
  have h3 : max 0 (two b-D) ≤ two (b+d) := max_le (two_nn _) (by linarith)
  rw [split]
  exact ⟨add_le_add_right (pow_le_pow_left₀ (le_max_left _ _) h3 2) _,
    add_le_add_right (pow_le_pow_left₀ (two_nn _) h1 2) _⟩

theorem estimate (a b d : I → ℝ) (hd : ∀ i, 0 ≤ d i) :
    constantTerm a b d + (max 0 (two b-∑ i, d i))^2 ≤ total a b d ∧
    total a b d ≤ constantTerm a b d + (two b+∑ i, d i)^2 := by
  apply sandwich
  apply Real.sqrt_le_iff.mpr
  exact ⟨Finset.sum_nonneg (fun i _ => hd i),
    Finset.sum_sq_le_sq_sum_of_nonneg (fun i _ => hd i)⟩

theorem mean_floor (values : I → ℝ) :
    (∑ i, values i)^2 ≤ (Fintype.card I : ℝ) * ∑ i, values i ^ 2 := by
  simpa using Finset.sum_mul_sq_le_sq_mul_sq Finset.univ (fun _ : I => (1:ℝ)) values

theorem width (a b d : I → ℝ) (hd : ∀ i, 0 ≤ d i) :
    (constantTerm a b d + (two b + ∑ i, d i)^2) -
      (constantTerm a b d + (max 0 (two b - ∑ i, d i))^2) ≤
        4 * two b * (∑ i, d i) + (∑ i, d i)^2 := by
  have t := two_nn b
  have hp : 0 ≤ ∑ i, d i := Finset.sum_nonneg (fun i _ => hd i)
  rcases le_total (two b) (∑ i, d i) with h | h
  · rw [max_eq_left (sub_nonpos.mpr h)]
    nlinarith only [mul_le_mul_of_nonneg_left h t, mul_nonneg t hp]
  · rw [max_eq_right (sub_nonneg.mpr h)]
    nlinarith only [sq_nonneg (∑ i, d i)]

/-- A symmetric quadratic form H (the element stress Gram matrix) splits
into a reference value, a linear perturbation and a nonnegative remainder. -/
theorem quadratic (H : Matrix N N ℝ) (h : H.PosSemidef) (u z : N → ℝ) :
    a H (u+z) (u+z) = a H u u + 2 * a H u z + a H z z ∧ 0 ≤ a H z z := by
  refine ⟨?_,energy_nonneg h _⟩
  have hs := a_symm h z u
  unfold a at *
  rw [mulVec_add, add_dotProduct, dotProduct_add, dotProduct_add, hs]
  ring

theorem compress (H : I → Matrix N N ℝ) (w : I → ℝ) (L : Matrix N J ℝ) (z : J → ℝ) :
    a (Lᵀ * (∑ i, w i • H i) * L) z z =
      ∑ i, w i * a (H i) (L *ᵥ z) (L *ᵥ z) := by
  unfold a
  rw [Matrix.mul_assoc, ← mulVec_mulVec, dotProduct_transpose_mulVec, ← mulVec_mulVec,
      sum_mulVec, sum_dotProduct]
  apply Finset.sum_congr rfl
  intro i _
  rw [smul_mulVec, smul_dotProduct, smul_eq_mul, dotProduct_comm]

theorem linear_terms (B : Matrix I N ℝ) (w : I → ℝ) (L : Matrix N J ℝ) (z : J → ℝ) :
    ((B*L)ᵀ *ᵥ w) ⬝ᵥ z = ∑ i, w i * (B i ⬝ᵥ L *ᵥ z) := by
  rw [dotProduct_comm, dotProduct_transpose_mulVec, ← mulVec_mulVec]
  rfl

theorem linear_squares (B : Matrix I N ℝ) (L : Matrix N J ℝ) (z : J → ℝ) :
    a ((B*L)ᵀ * (B*L)) z z = ∑ i, (B i ⬝ᵥ L *ᵥ z)^2 := by
  rw [a, ← mulVec_mulVec, dotProduct_transpose_mulVec, ← mulVec_mulVec z]
  simp [dotProduct, mulVec, pow_two]

end LocalEdit.Moments

