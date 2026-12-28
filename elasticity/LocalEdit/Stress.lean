module

public import LocalEdit.Condensation
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Linarith

/-!
Squared von Mises stress is quadratic in the lifted displacement. Its square sums
to a Gram contraction that needs no exterior traversal once the matrix is stored.
-/
@[expose] public section
noncomputable section
open Matrix

namespace LocalEdit

variable {E T J I : Type*} [Fintype E] [Fintype T] [Fintype J] [Fintype I]

def augment (x : T → ℝ) : Option T → ℝ
  | none => 1
  | some i => x i

def affineRow (c : ℝ) (p : T → ℝ) : Option T → ℝ
  | none => c
  | some i => p i

theorem affine_evaluation (c : ℝ) (p x : T → ℝ) :
    affineRow c p ⬝ᵥ augment x = c + p ⬝ᵥ x := by
  simp [dotProduct, Fintype.sum_option, augment, affineRow]

/-- Cache one row for any linear output, including one component of stress. -/
def rowCache [DecidableEq E] (A : Matrix E E ℝ) (B : Matrix E T ℝ) (f p : E → ℝ)
    (q : T → ℝ) : Option T → ℝ :=
  affineRow (p ⬝ᵥ (A⁻¹ *ᵥ f)) (q - (A⁻¹ * B)ᵀ *ᵥ p)

theorem row_cache_correct [DecidableEq E] (A : Matrix E E ℝ) (B : Matrix E T ℝ)
    (f p : E → ℝ) (q x : T → ℝ) :
    rowCache A B f p q ⬝ᵥ augment x = p ⬝ᵥ liftExterior A B f x + q ⬝ᵥ x := by
  rw [rowCache, affine_evaluation, linear_output]

/-- Components xx, yy, zz, xy, yz, xz. Shears are physical stresses. -/
def vm2 (v : Fin 6 → ℝ) : ℝ :=
  ((v 0 - v 1)^2 + (v 1 - v 2)^2 + (v 2 - v 0)^2) / 2 +
    3 * (v 3^2 + v 4^2 + v 5^2)

def pairs (v : J → ℝ) (k : J × J) : ℝ := v k.1 * v k.2

theorem pairs_dot (a z : J → ℝ) : pairs a ⬝ᵥ pairs z = (a ⬝ᵥ z)^2 := by
  unfold dotProduct
  rw [Fintype.sum_prod_type, pow_two, Finset.sum_mul]
  apply Finset.sum_congr rfl
  intro i _
  rw [Finset.mul_sum]
  apply Finset.sum_congr rfl
  intro j _
  simp only [pairs]
  ring

def stressRow (M : Matrix (Fin 6) J ℝ) : J × J → ℝ :=
  (1/2 : ℝ) • (pairs (M 0 - M 1) + pairs (M 1 - M 2) + pairs (M 2 - M 0)) +
    (3 : ℝ) • (pairs (M 3) + pairs (M 4) + pairs (M 5))

theorem stress_row_correct (M : Matrix (Fin 6) J ℝ) (z : J → ℝ) :
    stressRow M ⬝ᵥ pairs z = vm2 (M *ᵥ z) := by
  simp only [stressRow, add_dotProduct, smul_dotProduct, pairs_dot, sub_dotProduct,
    smul_eq_mul, vm2, mulVec]
  ring

/-- Works also for packed monomials when Q is the corresponding coefficient matrix. -/
theorem gram_evaluation (Q : Matrix I J ℝ) (z : J → ℝ) :
    z ⬝ᵥ (Qᵀ * Q) *ᵥ z = ∑ i, (Q i ⬝ᵥ z)^2 := by
  rw [← mulVec_mulVec, dotProduct_transpose_mulVec]
  simp only [dotProduct, mulVec, pow_two]

def stressRows (M : I → Matrix (Fin 6) J ℝ) : Matrix I (J × J) ℝ :=
  Matrix.of (fun i => stressRow (M i))

def stressGram (M : I → Matrix (Fin 6) J ℝ) : Matrix (J × J) (J × J) ℝ :=
  (stressRows M)ᵀ * stressRows M

/-- The exact fourth moment of all fixed exterior elements. -/
theorem exterior_stress (M : I → Matrix (Fin 6) J ℝ) (z : J → ℝ) :
    pairs z ⬝ᵥ stressGram M *ᵥ pairs z = ∑ i, vm2 (M i *ᵥ z)^2 := by
  rw [stressGram, gram_evaluation]
  apply Finset.sum_congr rfl
  intro i _
  exact congrArg (fun x : ℝ => x^2) (stress_row_correct (M i) z)

/-- The offset is epsilon to the fourth plus the current patch moment. -/
def peak (moment : ℝ) : ℝ := Real.sqrt (Real.sqrt moment)

theorem peak_mono : Monotone peak :=
  fun _ _ h => Real.sqrt_le_sqrt (Real.sqrt_le_sqrt h)

theorem peak_enclosure (M : I → Matrix (Fin 6) J ℝ) (z : J → ℝ)
    (offset lo hi : ℝ)
    (bounds : lo ≤ offset + pairs z ⬝ᵥ stressGram M *ᵥ pairs z ∧
      offset + pairs z ⬝ᵥ stressGram M *ᵥ pairs z ≤ hi) :
    peak lo ≤ peak (offset + ∑ i, vm2 (M i *ᵥ z)^2) ∧
      peak (offset + ∑ i, vm2 (M i *ᵥ z)^2) ≤ peak hi := by
  rw [exterior_stress] at bounds
  exact ⟨peak_mono bounds.1, peak_mono bounds.2⟩

/-- An end-to-end algebraic identity. The stress rows need only be assembled once. -/
theorem stress_from_full [DecidableEq E] (A : Matrix E E ℝ) (B : Matrix E T ℝ)
    (D : Matrix T T ℝ) (f : E → ℝ) (g : T → ℝ)
    (p : I → Fin 6 → E → ℝ) (q : I → Fin 6 → T → ℝ)
    (y : E → ℝ) (x : T → ℝ) (hA : IsUnit A) (h : Equilibrium A B D f g y x) :
    let M := fun i => Matrix.of (fun j => rowCache A B f (p i j) (q i j))
    pairs (augment x) ⬝ᵥ stressGram M *ᵥ pairs (augment x) =
      ∑ i, vm2 (fun j => p i j ⬝ᵥ y + q i j ⬝ᵥ x)^2 := by
  dsimp only
  rw [exterior_stress, ((condense_iff A B D f g hA y x).mp h).1]
  apply Finset.sum_congr rfl
  intro i _
  apply congrArg (fun v : Fin 6 → ℝ => vm2 v ^ 2)
  exact funext fun j => row_cache_correct A B f (p i j) (q i j) x

end LocalEdit
