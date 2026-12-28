module

public import LocalEdit.Chains
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring

/-!
The optional exact completion of an equilibrated element lift. Extra forces
are represented by columns of D. The exact work identity below can certify
the refolded witness without any assumption about how those columns were found.
-/
@[expose] public section
noncomputable section
open Matrix

namespace LocalEdit.Completion
variable {N W P I : Type*} [Fintype N] [Fintype W] [Fintype P] [Fintype I]

theorem pythagoras {K : Matrix N N ℝ} (hk : K.PosSemidef)
    {x y : N → ℝ} (ho : a K x y = 0) :
    a K (x+y) (x+y) = a K x x + a K y y := by
  have hs := a_symm hk y x
  unfold a at *
  rw [mulVec_add, add_dotProduct, dotProduct_add, dotProduct_add, hs, ho]
  ring

theorem affine_min {K : Matrix N N ℝ} (hk : K.PosSemidef)
    (Y : Matrix N W ℝ) (z : N → ℝ) (h : W → ℝ)
    (orth : ∀ w, a K (z + Y *ᵥ h) (Y *ᵥ w) = 0) :
    let x := z + Y *ᵥ h
    (∀ k, a K (z + Y *ᵥ k) (z + Y *ᵥ k) =
            a K x x + a K (Y *ᵥ (k-h)) (Y *ᵥ (k-h))) ∧
      (∀ k, a K x x ≤ a K (z + Y *ᵥ k) (z + Y *ᵥ k)) ∧
      a K x x = a K z z - a K (Y *ᵥ h) (Y *ᵥ h) := by
  intro x
  have ident (k : W → ℝ) : a K (z + Y *ᵥ k) (z + Y *ᵥ k) =
      a K x x + a K (Y *ᵥ (k-h)) (Y *ᵥ (k-h)) := by
    have combine : z + Y *ᵥ h + Y *ᵥ (k-h) = z + Y *ᵥ k := by
      rw [mulVec_sub]
      abel
    exact combine ▸ pythagoras hk (orth (k-h))
  refine ⟨ident, fun k => ?_, ?_⟩
  · rw [ident k]
    exact le_add_of_nonneg_right (energy_nonneg hk _)
  · have h0 := ident 0
    simp only [mulVec_zero, add_zero, zero_sub, mulVec_neg, a, neg_dotProduct,
      dotProduct_neg, neg_neg] at h0
    unfold a
    linarith only [h0]

theorem orth_of_compatibility (K : Matrix N N ℝ) (Y D : Matrix N W ℝ)
    (x : N → ℝ) (response : K * Y = D) (compat : Dᵀ *ᵥ x = 0) (w : W → ℝ) :
    a K x (Y *ᵥ w) = 0 := by
  unfold a
  rw [mulVec_mulVec, response, ← dotProduct_transpose_mulVec,
    compat, dotProduct_zero]

/-- Sufficient witness for exact energy. Every prescribed scalar component is
encoded as a zero row of a restriction R. Element solutions can differ from
a single compatible displacement by arbitrary local null modes. -/
theorem refold (L : I → Matrix P P ℝ) (R : I → Matrix P N ℝ)
    (y : I → P → ℝ) (v f : N → ℝ)
    (hL : ∀ i, (L i).PosSemidef)
    (balanced : ∑ i, (R i)ᵀ *ᵥ L i *ᵥ y i = f)
    (rigid : ∀ i, L i *ᵥ (y i - R i *ᵥ v) = 0) :
    let K := ∑ i, (R i)ᵀ * L i * R i
    K *ᵥ v = f ∧ (∑ i, a (L i) (y i) (y i)) = f ⬝ᵥ v := by
  intro K
  have err (i : I) : L i *ᵥ y i = L i *ᵥ R i *ᵥ v := by
    exact sub_eq_zero.mp (by rw [← mulVec_sub, rigid])
  constructor
  · unfold K
    rw [sum_mulVec, ← balanced]
    exact Finset.sum_congr rfl fun i _ => by
      rw [← mulVec_mulVec, ← mulVec_mulVec, err]
  · rw [← balanced, sum_dotProduct]
    apply Finset.sum_congr rfl
    intro i _
    rw [dotProduct_comm ((R i)ᵀ *ᵥ _), dotProduct_transpose_mulVec, dotProduct_comm,
      show (R i *ᵥ v) ⬝ᵥ L i *ᵥ y i = a (L i) _ _ from rfl,
      a_symm (hL i) (R i *ᵥ v)]
    unfold a
    rw [err]

end LocalEdit.Completion

