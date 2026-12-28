module

public import LocalEdit.Chains
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring

/-! Hypercircle midpoint for disjoint sets of elements. The displacement
corrections z need not fit together to form a global displacement. -/
@[expose] public section
noncomputable section
open Matrix

namespace LocalEdit

variable {N P I : Type*} [Fintype N] [Fintype P] [Fintype I]

theorem psd_cs {K : Matrix P P ℝ} (hK : K.PosSemidef) (x y : P → ℝ) :
    a K x y ^ 2 ≤ a K x x * a K y y := by
  rcases (energy_nonneg hK y).eq_or_lt with h0|hpos
  · have hy : K *ᵥ y = 0 := hK.dotProduct_mulVec_zero_iff.mp (by simpa [a] using h0.symm)
    simp [a, hy]
  have h := energy_nonneg hK ((a K y y) • x - (a K x y) • y)
  have hsym := a_symm hK y x
  unfold a at *
  simp only [mulVec_sub, mulVec_smul, sub_dotProduct, smul_dotProduct,
    dotProduct_sub, dotProduct_smul, smul_eq_mul, hsym] at h
  apply (mul_le_mul_iff_right₀ hpos).mp
  linarith only [h]

variable (L : I → Matrix P P ℝ) (R : I → Matrix P N ℝ)

def work (x y : I → P → ℝ) : ℝ := ∑ i, a (L i) (x i) (y i)

def shifted (e : N → ℝ) (z : I → P → ℝ) (i : I) : P → ℝ :=
  R i *ᵥ e - (1/2 : ℝ) • z i

theorem work_nn (hL : ∀ i, (L i).PosSemidef) (x : I → P → ℝ) :
    0 ≤ work L x x := Finset.sum_nonneg (fun i _ => energy_nonneg (hL i) _)

theorem work_cs (hL : ∀ i, (L i).PosSemidef) (x y : I → P → ℝ) :
    |work L x y| ≤ Real.sqrt (work L x x * work L y y) := by
  rw [Real.sqrt_mul (work_nn L hL x)]
  unfold work
  have sx (i : I) := energy_nonneg (hL i) (x i)
  have sy (i : I) := energy_nonneg (hL i) (y i)
  have cs := Real.sum_mul_le_sqrt_mul_sqrt Finset.univ
    (fun i => Real.sqrt (a (L i) (x i) (x i))) (fun i => Real.sqrt (a (L i) (y i) (y i)))
  simp only [Real.sq_sqrt (sx _), Real.sq_sqrt (sy _)] at cs
  apply (Finset.abs_sum_le_sum_abs _ _).trans
  apply le_trans _ cs
  apply Finset.sum_le_sum
  intro i _
  rw [← Real.sqrt_mul (sx i)]
  apply Real.le_sqrt_of_sq_le
  rw [sq_abs]
  exact psd_cs (hL i) _ _

theorem half_identity (K : Matrix N N ℝ) (e : N → ℝ) (z : I → P → ℝ)
    (hL : ∀ i, (L i).PosSemidef)
    (bal : K *ᵥ e = ∑ i, (R i)ᵀ *ᵥ L i *ᵥ z i) :
    a K e e - (∑ i, a (L i) (R i *ᵥ e) (R i *ᵥ e)) +
      work L (shifted R e z) (shifted R e z) = work L z z / 4 := by
  unfold work a
  rw [bal, dotProduct_sum, ← Finset.sum_sub_distrib, ← Finset.sum_add_distrib,
    div_eq_mul_inv, Finset.sum_mul]
  apply Finset.sum_congr rfl
  intro i _
  have sym := a_symm (hL i) (z i) (R i *ᵥ e)
  unfold a at sym
  simp only [shifted, mulVec_sub, mulVec_smul, sub_dotProduct, dotProduct_sub,
    smul_dotProduct, dotProduct_smul, smul_eq_mul, dotProduct_transpose_mulVec,
    dotProduct_comm (L i *ᵥ z i) (R i *ᵥ e), sym]
  ring

/-- With a dual load also balanced on these patches, the midpoint correction
both shifts the center and halves the usual goal-error radius. -/
theorem sharp_cross {K : Matrix N N ℝ} (e d : N → ℝ) (z b : I → P → ℝ)
    (hL : ∀ i, (L i).PosSemidef)
    (dom : ∀ v, ∑ i, a (L i) (R i *ᵥ v) (R i *ᵥ v) ≤ a K v v)
    (primal : K *ᵥ e = ∑ i, (R i)ᵀ *ᵥ L i *ᵥ z i)
    (dual : K *ᵥ d = ∑ i, (R i)ᵀ *ᵥ L i *ᵥ b i) :
    |a K e d - work L z b / 2| ≤ Real.sqrt (work L z z * work L b b) / 2 := by
  have mid : work L (shifted R e z) (shifted R e z) ≤ work L z z / 4 := by
    linarith only [half_identity L R K e z hL primal, dom e]
  have id : a K e d - work L z b / 2 = work L (shifted R e z) b := by
    unfold a work
    rw [dual, dotProduct_sum, div_eq_mul_inv, Finset.sum_mul, ← Finset.sum_sub_distrib]
    apply Finset.sum_congr rfl
    intro i _
    rw [dotProduct_transpose_mulVec, dotProduct_comm, shifted, a, a,
      sub_dotProduct, smul_dotProduct, smul_eq_mul]
    ring
  rw [id]
  apply (work_cs L hL _ _).trans
  apply Real.sqrt_le_iff.mpr
  refine ⟨by positivity, ?_⟩
  rw [div_pow, Real.sq_sqrt (mul_nonneg (work_nn L hL z) (work_nn L hL b))]
  linarith only [mul_le_mul_of_nonneg_right mid (work_nn L hL b)]

end LocalEdit

