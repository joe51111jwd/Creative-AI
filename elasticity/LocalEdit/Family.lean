module

public import LocalEdit.Chains
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Positivity

/-! A compliance floor for an entire set of candidates at once. Fields are
arbitrary, shared between designs, and may come from any number of load cases.
The positive-part bound permits weighted volume and mandatory material. -/
@[expose] public section
noncomputable section
open Matrix
namespace LocalEdit.Family

variable {N L J : Type*} [Fintype N] [Fintype L] [Fintype J]

/-- The coefficients may be binary or fractional. τ can be the cutoff of a
sorted energy-per-volume list. It need not be an optimal cutoff. -/
theorem optional (x e cost : J → ℝ) (budget τ : ℝ) (hτ : 0 ≤ τ)
    (hx : ∀ j, 0 ≤ x j ∧ x j ≤ 1) (hc : ∑ j, x j * cost j ≤ budget) :
    ∑ j, x j * e j ≤ τ*budget + ∑ j, max 0 (e j - τ*cost j) := by
  have h : ∑ j, x j * e j ≤ τ*(∑ j, x j*cost j) + ∑ j, max 0 (e j - τ*cost j) := by
    rw [Finset.mul_sum, ← Finset.sum_add_distrib]
    apply Finset.sum_le_sum
    intro j _
    have hi : x j * (e j - τ*cost j) ≤ 1 * max 0 (e j - τ*cost j) := by
      calc
        _ ≤ x j * max 0 (e j - τ*cost j) :=
          mul_le_mul_of_nonneg_left (le_max_right _ _) (hx j).1
        _ ≤ _ := mul_le_mul_of_nonneg_right (hx j).2 (le_max_left _ _)
    linarith only [hi]
  exact h.trans (add_le_add_left (mul_le_mul_of_nonneg_left hc hτ) _)

theorem trial (K : Matrix N N ℝ) (hk : K.PosSemidef)
    (u f v : N → ℝ) (hu : K *ᵥ u = f) (t : ℝ) :
    2*t*(f ⬝ᵥ v) - t^2*a K v v ≤ f ⬝ᵥ u := by
  have h := energy_nonneg hk (u - t • v)
  have sym := a_symm hk u v
  unfold a at *
  simp only [mulVec_sub, mulVec_smul, sub_dotProduct, dotProduct_sub,
    smul_dotProduct, dotProduct_smul, smul_eq_mul, sym, hu,
    dotProduct_comm v f, dotProduct_comm u f] at h
  linarith only [h]

theorem multiple {K : Matrix N N ℝ} (hk : K.PosSemidef)
    (u f v : L → N → ℝ) (hu : ∀ i, K *ᵥ u i = f i)
    (S : ℝ) (hS : 0 < S) (he : ∑ i, a K (v i) (v i) ≤ S) :
    (∑ i, f i ⬝ᵥ v i)^2/S ≤ ∑ i, f i ⬝ᵥ u i := by
  let F := ∑ i, f i ⬝ᵥ v i
  let t := F / S
  have h := Finset.sum_le_sum (s := Finset.univ) fun i _ =>
    trial K hk (u i) (f i) (v i) (hu i) t
  rw [Finset.sum_sub_distrib, ← Finset.mul_sum, ← Finset.mul_sum] at h
  refine le_trans ?_ h
  have id : F^2 / S = 2*t*F - t^2 * S := by
    unfold t
    field_simp
    ring
  rw [id]
  exact sub_le_sub_left (mul_le_mul_of_nonneg_left he (sq_nonneg t)) _

theorem prune_family {K : Matrix N N ℝ} (hk : K.PosSemidef)
    (u f v : L → N → ℝ) (hu : ∀ i, K *ᵥ u i = f i)
    (x e cost : J → ℝ) (budget τ fixed incumbent upper : ℝ) (hτ : 0 ≤ τ)
    (hx : ∀ j, 0 ≤ x j ∧ x j ≤ 1) (hc : ∑ j, x j * cost j ≤ budget)
    (energy : ∑ i, a K (v i) (v i) = fixed + ∑ j, x j * e j)
    (positive : 0 < fixed + (τ*budget + ∑ j, max 0 (e j - τ*cost j)))
    (best : incumbent ≤ upper)
    (screen : upper ≤ (∑ i, f i ⬝ᵥ v i)^2 /
      (fixed + (τ*budget + ∑ j, max 0 (e j - τ*cost j)))) :
    ¬ (∑ i, f i ⬝ᵥ u i) < incumbent := by
  apply prune _ best screen
  apply multiple hk u f v hu _ positive
  rw [energy]
  exact add_le_add_right (optional x e cost budget τ hτ hx hc) _

end LocalEdit.Family

