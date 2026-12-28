module

public import LocalEdit.Energy
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.NormNum

/-! Assembled equilibrated element loads give a compliance certificate for bricks.
The witness q is allowed to differ from element residuals. Only its assembled
action on admissible displacement vectors matters. -/
@[expose] public section
noncomputable section

open Matrix
namespace LocalEdit.Brick

variable {I N D : Type*} [Fintype I] [Fintype N] [Fintype D]

theorem floor_quotient {K : Matrix N N ℝ} (hk : K.PosDef)
    {u f : N → ℝ} (hu : K *ᵥ u = f) (v : N → ℝ) (hv : 0 < a K v v) :
    (f ⬝ᵥ v)^2 / a K v v ≤ f ⬝ᵥ u := by
  have cs := energy_cs hk v u
  apply (div_le_iff₀ hv).mpr
  unfold a at *
  rw [hu, dotProduct_comm v f, dotProduct_comm u f, mul_comm] at cs
  exact cs

/-- A scalar energy inequality per element can be summed without assembling K inverse. -/
theorem assembled {K : Matrix N N ℝ} (hk : K.PosSemidef) {u f : N → ℝ}
    (hu : K *ᵥ u = f) (v : N → ℝ) (Ke : I → Matrix D D ℝ)
    (R : I → Matrix D N ℝ) (q : I → D → ℝ) (budget : I → ℝ)
    (energy : ∀ x, ∑ i, a (Ke i) (R i *ᵥ x) (R i *ᵥ x) = a K x x)
    (balance : ∀ x, ∑ i, q i ⬝ᵥ (R i *ᵥ x) = (f - K *ᵥ v) ⬝ᵥ x)
    (localIneq : ∀ i y, 2*(q i ⬝ᵥ y) - a (Ke i) y y ≤ budget i) :
    let lo := 2*(f ⬝ᵥ v) - a K v v
    lo ≤ f ⬝ᵥ u ∧ f ⬝ᵥ u ≤ lo + ∑ i, budget i := by
  have h := Finset.sum_le_sum (s := Finset.univ) fun i _ =>
    localIneq i (R i *ᵥ (u-v))
  rw [Finset.sum_sub_distrib, ← Finset.mul_sum, balance, energy, ← hu,
    ← mulVec_sub, dotProduct_comm] at h
  have hbound : a K (u-v) (u-v) ≤ ∑ i, budget i := by unfold a at *; linarith only [h]
  have hsym := a_symm hk u v
  have he := energy_nonneg hk (u-v)
  dsimp only
  unfold a at *
  rw [mulVec_sub, sub_dotProduct, dotProduct_sub, dotProduct_sub, hsym,
    hu, dotProduct_comm u f, dotProduct_comm v f] at he hbound
  constructor <;> linarith only [he,hbound]

/-- Let T be 16 times the projector orthogonal to rigid modes. We only need
the displayed coercivity inequality and the action of its transpose on q. -/
theorem element_inequality (K T : Matrix D D ℝ) (q y : D → ℝ)
    (balanced : Tᵀ *ᵥ q = (16:ℝ) • q)
    (coercive : (5:ℝ) * ((T *ᵥ y) ⬝ᵥ T *ᵥ y) ≤ 78*256 * a K y y) :
    2*(q ⬝ᵥ y) - a K y y ≤ (78:ℝ)/5 * (q ⬝ᵥ q) := by
  have hq : q ⬝ᵥ T *ᵥ y = 16 * (q ⬝ᵥ y) := by
    rw [← dotProduct_transpose_mulVec, balanced, dotProduct_smul, smul_eq_mul, dotProduct_comm]
  let z := (5:ℝ) • (T *ᵥ y) - (1248:ℝ) • q
  have h : 0 ≤ z ⬝ᵥ z := Finset.sum_nonneg fun _ _ => mul_self_nonneg _
  unfold z at h
  simp only [sub_dotProduct, smul_dotProduct, dotProduct_sub, dotProduct_smul, smul_eq_mul,
    dotProduct_comm (T *ᵥ y) q, hq] at h
  linarith only [h,coercive]

/-- Exact accounting when the residual is rescaled by 2d. -/
theorem residual_budget (d U V Q : ℝ) (hd : 0 < d)
    (h : (2*d)^2*Q ≤ 8*U + 4*V) :
    (78:ℝ)/5 * Q ≤ 78/(5*d^2)*(2*U + V) := by
  rw [div_mul_eq_mul_div, div_mul_eq_mul_div, le_div_iff₀ (by positivity)]
  linarith only [h]

/-- The combined lower/upper test for a known parent threshold. -/
theorem wins_or_loses {lo hi c limit : ℝ} (h : lo ≤ c ∧ c ≤ hi) :
    (hi < limit → c < limit) ∧ (limit ≤ lo → limit ≤ c) :=
  ⟨fun t => h.2.trans_lt t, fun t => t.trans h.1⟩

end LocalEdit.Brick

