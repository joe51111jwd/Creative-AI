module

public import LocalEdit.Face
public import LocalEdit.BrickFormula
import Mathlib.Tactic.FieldSimp
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.Ring

/-! Combine the brick algebra into a single real-arithmetic endpoint theorem.
The forest constructs q and its norm budget. Trial generation can be arbitrary.
The proof below even permits a negative scale exponent (very large loads). -/
@[expose] public section
noncomputable section
open Matrix
namespace LocalEdit.Brick

variable {I N : Type*} [Fintype I] [Fintype N]

theorem slot_bound (d B : ℝ) (q : I → vec) (t : I → Fin 24 → Fin 8 → ℝ)
    (charges : ∀ i j, 2*d*q i j = ∑ k, t i j k)
    (cost : 2*(∑ i, ∑ j, ∑ k, (t i j k)^2) ≤ B) :
    (2*d)^2*(∑ i, q i ⬝ᵥ q i) ≤ 4*B := by
  have h : (2*d)^2*(∑ i, q i ⬝ᵥ q i) ≤ 8*(∑ i, ∑ j, ∑ k, (t i j k)^2) := by
    rw [Finset.mul_sum, Finset.mul_sum]
    apply Finset.sum_le_sum
    intro i _
    rw [dotProduct, Finset.mul_sum, Finset.mul_sum]
    apply Finset.sum_le_sum
    intro j _
    rw [← pow_two, ← mul_pow, charges]
    exact combine_eight (t i j)
  linarith only [cost,h]

def minAbs (l h : ℝ) := max 0 (max l (-h))

theorem minAbs_bound {l f h : ℝ} (hl : l ≤ f) (hh : f ≤ h) :
    minAbs l h ^ 2 ≤ f ^ 2 := by
  have hm : minAbs l h ≤ |f| :=
    max_le (abs_nonneg _) (max_le (hl.trans (le_abs_self _))
      ((neg_le_neg hh).trans (neg_le_abs _)))
  exact (pow_le_pow_left₀ (le_max_left _ _) hm 2).trans_eq (sq_abs _)

def lb (c Q l h : ℝ) := if 0 < Q then c * (minAbs l h)^2 / Q else 0

theorem quotient_bound {K : Matrix N N ℝ} (hk : K.PosDef)
    {u f : N → ℝ} (hu : K *ᵥ u = f) (v : N → ℝ) (c Q L F H : ℝ) (hc : 0 < c)
    (norm : a K v v = c*Q) (load : f ⬝ᵥ v = c*F)
    (hl : L ≤ F) (hh : F ≤ H) : lb c Q L H ≤ f ⬝ᵥ u := by
  unfold lb
  split
  next h =>
    have hv : 0 < a K v v := norm ▸ mul_pos hc h
    have hq := floor_quotient hk hu v hv
    rw [norm, load] at hq
    refine le_trans ?_ hq
    rw [mul_pow, div_le_div_iff₀ h (mul_pos hc h)]
    have hs := mul_le_mul_of_nonneg_left (minAbs_bound hl hh)
      (show 0 ≤ c^2*Q by positivity)
    linarith only [hs]
  next =>
    rw [← hu, dotProduct_comm]
    exact energy_nonneg hk.posSemidef u

/-- The budget B is the upward-rounded integer sum, after restoring the
factor 2^(2k). The F interval is a bound on the unscaled integer work. -/
theorem endpoints {K : Matrix N N ℝ} (hk : K.PosDef)
    {u f : N → ℝ} (hu : K *ᵥ u = f) (v : N → ℝ)
    (restr : I → Matrix (Fin 24) N ℝ) (q : I → vec)
    (d B Q L F H : ℝ) (hd : 0 < d)
    (energy : ∀ x, ∑ i, a unitK (restr i *ᵥ x) (restr i *ᵥ x) = a K x x)
    (equil : ∀ x, ∑ i, q i ⬝ᵥ (restr i *ᵥ x) = (f - K *ᵥ v) ⬝ᵥ x)
    (rigid : ∀ i, (realM Data.R)ᵀ *ᵥ q i = 0)
    (norm : a K v v = 1872/(5*d^2)*Q) (load : f ⬝ᵥ v = 1872/(5*d^2)*F)
    (hl : L ≤ F) (hh : F ≤ H)
    (budget : (2*d)^2*(∑ i, q i ⬝ᵥ q i) ≤ 4*B) :
    lb (1872/(5*d^2)) Q L H ≤ f ⬝ᵥ u ∧
      f ⬝ᵥ u ≤ (1872*(2*H-Q) + 78*B)/(5*d^2) := by
  refine ⟨quotient_bound hk hu v _ Q L F H (by positivity) norm load hl hh, ?_⟩
  have hc := (assembled hk.posSemidef hu v (fun _ => unitK) restr q
    (fun i => 78/5 * (q i ⬝ᵥ q i)) energy equil (fun i => balanced_cost (q i) (rigid i))).2
  rw [← Finset.mul_sum, norm, load] at hc
  have hq := residual_budget d 0 B (∑ i, q i ⬝ᵥ q i) hd (by simpa using budget)
  have hmul := mul_le_mul_of_nonneg_left hh (show 0 ≤ 1872/(5*d^2) by positivity)
  rw [add_div, mul_div_right_comm, mul_div_right_comm]
  linarith only [hc,hq,hmul]

end LocalEdit.Brick

