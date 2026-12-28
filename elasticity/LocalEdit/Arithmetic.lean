module

public import LocalEdit.Interval
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring
import Mathlib.Tactic.NormNum
import Mathlib.Tactic.Positivity

/-!
Integer residual digit refinement and range estimates. These model the arithmetic
of quick.py, independent of the quality of the floating correction proposal.
-/
@[expose] public section
open Matrix
namespace LocalEdit.Arithmetic
variable {N : Type*} [Fintype N]

theorem step (A : Matrix N N ℤ) (F X R δ : N → ℤ) (s t : ℤ)
    (h : R = t • F - A *ᵥ X) :
    s • R - A *ᵥ δ = (s*t) • F - A *ᵥ (s • X + δ) := by
  rw [h, smul_sub, smul_smul, mulVec_add, mulVec_smul]
  abel

omit [Fintype N] in
theorem partial_row {a d : N → ℤ} (s : Finset N)
    (ha : ∑ i ∈ s, |a i| ≤ (2:ℤ)^17) (hd : ∀ i, |d i| ≤ 2^44) :
    |∑ i ∈ s, a i*d i| ≤ 2^61 := by
  calc
    _ ≤ ∑ i ∈ s, |a i*d i| := Finset.abs_sum_le_sum_abs _ _
    _ ≤ ∑ i ∈ s, |a i| * (2:ℤ)^44 := Finset.sum_le_sum fun i _ => by
      rw [abs_mul]
      exact mul_le_mul_of_nonneg_left (hd i) (abs_nonneg _)
    _ ≤ _ := by
      rw [← Finset.sum_mul]
      refine (mul_le_mul_of_nonneg_right ha (by norm_num : (0:ℤ) ≤ 2^44)).trans ?_
      norm_num

theorem residual_range {a d : N → ℤ} {r : ℤ}
    (ha : ∑ i, |a i| ≤ (2:ℤ)^17) (hd : ∀ i, |d i| ≤ 2^44)
    (hr : |r| ≤ 2^62) : |r - a ⬝ᵥ d| < 2^63 := by
  have h : |a ⬝ᵥ d| ≤ (2:ℤ)^61 := partial_row _ ha hd
  exact (abs_sub _ _).trans_lt ((add_le_add hr h).trans_lt (by norm_num))

/-- This range leaves room for negation, including when a or b equals −2^63. -/
theorem product_range {a b : ℤ} (ha : |a| ≤ 2^63) (hb : |b| ≤ 2^63) :
    |a*b| < 2^127 := by
  rw [abs_mul]
  exact (mul_le_mul ha hb (abs_nonneg b) (by norm_num)).trans_lt (by norm_num)

/-- Three-dimensional cofactor and scalar-product envelopes. -/
theorem cross_range {a b c d : ℤ} (ha : |a| ≤ 512) (hb : |b| ≤ 512)
    (hc : |c| ≤ 512) (hd : |d| ≤ 512) : |a*b-c*d| ≤ 2*512^2 := by
  apply (abs_sub _ _).trans
  rw [abs_mul,abs_mul]
  exact (add_le_add (mul_le_mul ha hb (abs_nonneg _) (by norm_num))
    (mul_le_mul hc hd (abs_nonneg _) (by norm_num))).trans (by norm_num)

theorem triple_range {a b : Fin 3 → ℤ} (p q : ℤ)
    (ha : ∀ i, |a i| ≤ p) (hb : ∀ i, |b i| ≤ q) : |a ⬝ᵥ b| ≤ 3*p*q := by
  have hp : 0 ≤ p := (abs_nonneg _).trans (ha 0)
  calc
    _ ≤ ∑ i, |a i*b i| := Finset.abs_sum_le_sum_abs _ _
    _ ≤ ∑ _i : Fin 3, p*q := Finset.sum_le_sum fun i _ => by
      rw [abs_mul]
      exact mul_le_mul (ha i) (hb i) (abs_nonneg _) hp
    _ = _ := by simp [mul_assoc]

/-- μ and the coordinates are integer multiples of 1/256. Here m is the
encoded numerator. The last product t can be zero. -/
theorem element_range {m a b c d t det : ℤ}
    (hm : |m| ≤ 1024) (ha : |a| ≤ 6*512^2) (hb : |b| ≤ 6*512^2)
    (hc : |c| ≤ 6*512^2) (hd : |d| ≤ 6*512^2)
    (ht : |t| ≤ 3*(6*512^2)^2) (hv : |det| ≤ 3*512*(6*512^2)) :
    |m*(a*b+c*d+t)| < 2^63 ∧ |6*256*256*det| < 2^63 := by
  constructor
  · rw [abs_mul]
    have h := (abs_add_le (a*b+c*d) t).trans (add_le_add (abs_add_le _ _) ht)
    rw [abs_mul, abs_mul] at h
    have h' := h.trans (add_le_add_left
      (add_le_add (mul_le_mul ha hb (abs_nonneg _) (by norm_num))
        (mul_le_mul hc hd (abs_nonneg _) (by norm_num))) _)
    exact (mul_le_mul hm h' (abs_nonneg _) (by norm_num)).trans_lt (by norm_num)
  · rw [abs_mul]
    exact (mul_le_mul_of_nonneg_left hv (abs_nonneg _)).trans_lt (by norm_num)

end LocalEdit.Arithmetic

