module

public import Mathlib.Algebra.Order.Star.Real
public import Mathlib.LinearAlgebra.Matrix.PosDef
public import Mathlib.LinearAlgebra.Matrix.SchurComplement
public import Mathlib.Analysis.SpecialFunctions.Pow.Real

/-!
Real finite-element systems after lifting supports and deleting absent coordinates.
E indexes the unchanged unknowns and T the active local unknowns (including the trace).
New private degrees of freedom correspond to zero columns of B. No inverse of an edit
matrix, and no lower bound on the stiffness of a deleted element, is needed.
-/
@[expose] public section
noncomputable section
open Matrix

namespace LocalEdit

variable {E T : Type*} [Fintype E] [Fintype T]
variable (A : Matrix E E ℝ) (B : Matrix E T ℝ) (D : Matrix T T ℝ)
variable (f : E → ℝ) (g : T → ℝ)

/-- The two block rows of the full equilibrium equation. -/
def Equilibrium (y : E → ℝ) (x : T → ℝ) : Prop :=
  A *ᵥ y + B *ᵥ x = f ∧ Bᵀ *ᵥ y + D *ᵥ x = g

variable [DecidableEq E]

def schur : Matrix T T ℝ := D - Bᵀ * A⁻¹ * B

def rhs : T → ℝ := g - Bᵀ *ᵥ (A⁻¹ *ᵥ f)

def liftExterior (x : T → ℝ) : E → ℝ := A⁻¹ *ᵥ f - (A⁻¹ * B) *ᵥ x

theorem solve_iff {I : Type*} [Fintype I] [DecidableEq I]
    {M : Matrix I I ℝ} (h : IsUnit M) (z w : I → ℝ) :
    M *ᵥ z = w ↔ z = M⁻¹ *ᵥ w := by
  have hd := (Matrix.isUnit_iff_isUnit_det M).mp h
  constructor
  · rintro rfl
    rw [mulVec_mulVec, nonsing_inv_mul M hd, one_mulVec]
  · rintro rfl
    rw [mulVec_mulVec, mul_nonsing_inv M hd, one_mulVec]

/-- Both directions, so local singularity or incompatibility is not silently ignored. -/
theorem condense_iff (hA : IsUnit A) (y : E → ℝ) (x : T → ℝ) :
    Equilibrium A B D f g y x ↔
      y = liftExterior A B f x ∧ schur A B D *ᵥ x = rhs A B f g := by
  have first : A *ᵥ y + B *ᵥ x = f ↔ y = liftExterior A B f x := by
    rw [← eq_sub_iff_add_eq, solve_iff hA, mulVec_sub, mulVec_mulVec x]
    rfl
  unfold Equilibrium
  rw [first]
  apply and_congr_right
  intro hy
  rw [hy]
  unfold liftExterior schur rhs
  rw [mulVec_sub, sub_mulVec, mulVec_mulVec x, ← Matrix.mul_assoc]
  rw [sub_add_eq_add_sub, add_comm, ← sub_add_eq_add_sub, eq_sub_iff_add_eq]

/-- Fixed exterior and local rows can describe a point component or an interpolant. -/
theorem linear_output (x : T → ℝ) (p : E → ℝ) (q : T → ℝ) :
    p ⬝ᵥ liftExterior A B f x + q ⬝ᵥ x =
      p ⬝ᵥ (A⁻¹ *ᵥ f) + (q - (A⁻¹ * B)ᵀ *ᵥ p) ⬝ᵥ x := by
  unfold liftExterior
  rw [dotProduct_sub, sub_dotProduct, dotProduct_comm ((A⁻¹ * B)ᵀ *ᵥ p),
    dotProduct_transpose_mulVec]
  abel

theorem compliance (hA : A.PosDef) (x : T → ℝ) :
    f ⬝ᵥ liftExterior A B f x + g ⬝ᵥ x =
      f ⬝ᵥ (A⁻¹ *ᵥ f) + rhs A B f g ⬝ᵥ x := by
  rw [linear_output, transpose_mul, hA.inv.isHermitian.isSymm.eq, ← mulVec_mulVec]
  rfl

variable [DecidableEq T]

theorem nonsingular_iff (hA : IsUnit A) :
    IsUnit (fromBlocks A B Bᵀ D) ↔ IsUnit (schur A B D) := by
  have hd := (Matrix.isUnit_iff_isUnit_det A).mp hA
  let := Matrix.invertibleOfIsUnitDet A hd
  rw [isUnit_iff_isUnit_det, isUnit_iff_isUnit_det, det_fromBlocks₁₁,
    invOf_eq_nonsing_inv, isUnit_iff_ne_zero, isUnit_iff_ne_zero, mul_ne_zero_iff]
  exact and_iff_right ((isUnit_iff_ne_zero.mp hd))

/-- With ordinary nonnegative element energies a verified nonsingular solve
certifies positive definiteness of the whole active model. -/
theorem supported_iff (hA : A.PosDef) (hK : (fromBlocks A B Bᵀ D).PosSemidef) :
    (fromBlocks A B Bᵀ D).PosDef ↔ IsUnit (schur A B D) := by
  rw [hK.posDef_iff_isUnit, nonsingular_iff A B D hA.isUnit]

theorem full_solution_iff (hA : IsUnit A) (hS : IsUnit (schur A B D))
    (y : E → ℝ) (x : T → ℝ) :
    Equilibrium A B D f g y x ↔
      y = liftExterior A B f x ∧ x = (schur A B D)⁻¹ *ᵥ rhs A B f g := by
  rw [condense_iff A B D f g hA, solve_iff hS]

theorem unique_equilibrium (hA : IsUnit A) (hS : IsUnit (schur A B D)) :
    ∃! u : (E → ℝ) × (T → ℝ), Equilibrium A B D f g u.1 u.2 := by
  let x := (schur A B D)⁻¹ *ᵥ rhs A B f g
  refine ⟨(liftExterior A B f x, x), (full_solution_iff A B D f g hA hS _ _).mpr
    ⟨rfl, rfl⟩, ?_⟩
  rintro ⟨y,z⟩ h
  obtain ⟨hy,hz⟩ := (full_solution_iff A B D f g hA hS y z).mp h
  exact Prod.ext (hy.trans (congrArg (liftExterior A B f) hz)) hz

end LocalEdit
