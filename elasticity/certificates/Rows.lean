module

public import LocalEdit.ResidualField
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Positivity

/-! A scalar clamped row and its energy sum, for a structured beam. -/
@[expose] public section
noncomputable section

namespace BeamCert

variable {n : ℕ} {Y : Type*} [Fintype Y]

/-- Summing absolute increments along a row costs only the square root
of the row length when each increment is measured in local energy. -/
theorem sum_roots (E : Fin n × Y → ℝ) (he : ∀ i, 0 ≤ E i) (y : Y) :
    ∑ i : Fin n, Real.sqrt (E (i,y)) ≤ Real.sqrt n * Real.sqrt (∑ c, E c) := by
  have h := Real.sum_mul_le_sqrt_mul_sqrt Finset.univ
    (fun _ : Fin n => (1:ℝ)) (fun i => Real.sqrt (E (i, y)))
  simp only [one_mul, one_pow, Finset.sum_const, Finset.card_univ, Fintype.card_fin,
    nsmul_eq_mul, mul_one, Real.sq_sqrt (he _)] at h
  refine h.trans (mul_le_mul_of_nonneg_left (Real.sqrt_le_sqrt ?_) (Real.sqrt_nonneg _))
  rw [Fintype.sum_prod_type]
  exact Finset.sum_le_sum fun i _ =>
    Finset.single_le_sum (f := fun j => E (i,j)) (fun _ _ => he _) (Finset.mem_univ y)

/-- There is no measured or estimated quantity at the origin. The clamp
sets it to zero, and each step uses only its own cube in a fixed row. -/
theorem row_bound (E : Fin n × Y → ℝ) (he : ∀ i, 0 ≤ E i) (y : Y)
    (A B : ℝ) (hA : 0 ≤ A) (u : ℕ → ℝ) (clamp : u 0 = 0)
    (step : ∀ i : Fin n, |u (i.val+1) - u i.val| ≤ A * Real.sqrt (E (i,y)) + B)
    (x : ℕ) (hx : x ≤ n) :
    |u x| ≤ A * (Real.sqrt n * Real.sqrt (∑ c, E c)) + n * B := by
  have hu : |u x| ≤ ∑ i : Fin n, |u (i.val+1)-u i.val| := by
    rw [Fin.sum_univ_eq_sum_range (fun i => |u (i+1)-u i|)]
    have h := Finset.abs_sum_le_sum_abs (fun i => u (i+1)-u i) (Finset.range x)
    rw [Finset.sum_range_sub, clamp, sub_zero] at h
    exact h.trans (Finset.sum_le_sum_of_subset_of_nonneg
      (Finset.range_mono hx) fun _ _ _ => abs_nonneg _)
  refine hu.trans ((Finset.sum_le_sum (fun i _ => step i)).trans ?_)
  rw [Finset.sum_add_distrib, ← Finset.mul_sum, Finset.sum_const, Finset.card_univ,
    Fintype.card_fin, nsmul_eq_mul]
  exact add_le_add_left (mul_le_mul_of_nonneg_left (sum_roots E he y) hA) _

/-- A constant independent of the transverse grid dimensions. -/
def coefficient (n : ℕ) : ℝ := (9 + 12 * (n:ℝ)) * Real.sqrt n

theorem coefficient_nonneg (n : ℕ) : 0 ≤ coefficient n := by unfold coefficient; positivity

theorem coefficient_le (n : ℕ) : coefficient n ≤ 21 * (n:ℝ)^2 := by
  cases n with
  | zero => simp [coefficient]
  | succ k =>
    have hn : (1:ℝ) ≤ ((k+1 : ℕ):ℝ) := by simp
    have hs : Real.sqrt (↑(k+1 : ℕ) : ℝ) ≤ ((k+1 : ℕ):ℝ) := by
      rw [Real.sqrt_le_iff]
      exact ⟨by positivity, by nlinarith⟩
    unfold coefficient
    refine (mul_le_mul_of_nonneg_left hs (by positivity : 0 ≤ 9 + 12*(((k+1 : ℕ):ℝ)))).trans ?_
    nlinarith

end BeamCert
