module

public import LocalEdit.Energy
import Mathlib.Tactic.Ring

/-! Arbitrary-site updates with a stored Green operator.
Only columns in the range of P are needed, and neither P nor D needs full rank.
The old and new matrices may contain decoupled identity blocks on absent DOFs. -/
@[expose] public section
noncomputable section
open Matrix
namespace LocalEdit.Charge

variable {N S : Type*} [Fintype N] [Fintype S] [DecidableEq N] [DecidableEq S]
variable (A : Matrix N N ℝ) (P : Matrix N S ℝ) (D : Matrix S S ℝ)

def newK := A + P * D * Pᵀ
def response := A⁻¹ * P
def selected := Pᵀ * response A P
def small := 1 + D * selected A P

theorem nonsingular (hA : IsUnit A) :
    IsUnit (newK A P D) ↔ IsUnit (small A P D) := by
  have hd := (isUnit_iff_isUnit_det A).mp hA
  have h : newK A P D = A * (1 + response A P * (D * Pᵀ)) := by
    rw [Matrix.mul_add, Matrix.mul_one, ← Matrix.mul_assoc A, response,
        ← Matrix.mul_assoc A, mul_nonsing_inv A hd, Matrix.one_mul, ← Matrix.mul_assoc]
    rfl
  rw [h, isUnit_iff_isUnit_det, isUnit_iff_isUnit_det, det_mul, det_one_add_mul_comm,
      Matrix.mul_assoc D, isUnit_iff_ne_zero, mul_ne_zero_iff, isUnit_iff_ne_zero]
  exact and_iff_right (isUnit_iff_ne_zero.mp hd)

theorem supported (hA : A.PosDef) (hK : (newK A P D).PosSemidef) :
    (newK A P D).PosDef ↔ IsUnit (small A P D) :=
  hK.posDef_iff_isUnit.trans (nonsingular A P D hA.isUnit)

omit [Fintype S] [DecidableEq S] in
theorem response_eq (hA : IsUnit A) : A * response A P = P := by
  rw [response, ← Matrix.mul_assoc, mul_nonsing_inv A ((isUnit_iff_isUnit_det A).mp hA),
      Matrix.one_mul]

variable {A P D} {u f : N → ℝ} {d w : S → ℝ}

theorem reconstruction (hA : IsUnit A) (hu : A *ᵥ u = f)
    (hw : small A P D *ᵥ w = d - D *ᵥ (Pᵀ *ᵥ u)) :
    newK A P D *ᵥ (u + response A P *ᵥ w) = f + P *ᵥ d := by
  rw [small, add_mulVec, one_mulVec, selected, ← mulVec_mulVec, ← mulVec_mulVec,
      eq_sub_iff_add_eq] at hw
  rw [newK, add_mulVec, mulVec_add, hu, mulVec_mulVec w, response_eq A P hA,
      ← mulVec_mulVec, ← mulVec_mulVec, mulVec_add, mulVec_add, ← hw]
  simp only [mulVec_add]
  abel

theorem solution_iff (hA : IsUnit A) (hu : A *ᵥ u = f)
    (hs : IsUnit (small A P D)) (hw : small A P D *ᵥ w = d - D *ᵥ (Pᵀ *ᵥ u))
    (x : N → ℝ) :
    newK A P D *ᵥ x = f + P *ᵥ d ↔ x = u + response A P *ᵥ w := by
  rw [← reconstruction hA hu hw]
  exact (mulVec_injective_of_isUnit ((nonsingular A P D hA).mpr hs)).eq_iff

omit [DecidableEq N] [DecidableEq S] in
theorem linear (g : N → ℝ) (u : N → ℝ) (w : S → ℝ) (L : Matrix N S ℝ) :
    g ⬝ᵥ (u + L *ᵥ w) = g ⬝ᵥ u + (Lᵀ *ᵥ g) ⬝ᵥ w := by
  rw [dotProduct_add, dotProduct_comm (Lᵀ *ᵥ g), dotProduct_transpose_mulVec]

omit [DecidableEq S] in
theorem compliance (hA : A.PosDef) (hu : A *ᵥ u = f) (w d : S → ℝ) (P : Matrix N S ℝ) :
    (f + P *ᵥ d) ⬝ᵥ (u + response A P *ᵥ w) =
      f ⬝ᵥ u + (Pᵀ *ᵥ u) ⬝ᵥ w + d ⬝ᵥ (Pᵀ *ᵥ u + selected A P *ᵥ w) := by
  have h : (response A P)ᵀ *ᵥ f = Pᵀ *ᵥ u := by
    rw [response, transpose_mul, hA.inv.isHermitian.isSymm.eq, ← mulVec_mulVec,
        ← (solve_iff hA.isUnit u f).mp hu]
  rw [add_dotProduct, linear, h, dotProduct_comm (P *ᵥ d), ← dotProduct_transpose_mulVec,
      mulVec_add, mulVec_mulVec w, selected]

end LocalEdit.Charge

