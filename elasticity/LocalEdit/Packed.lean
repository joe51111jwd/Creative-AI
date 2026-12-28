module

public import LocalEdit.StressError
public import LocalEdit.Energy
public import Mathlib.LinearAlgebra.Matrix.Notation
import Mathlib.Tactic.Ring
import Mathlib.Tactic.FinCases
import Mathlib.Tactic.NormNum

/-! Match the actual packed numerical stress Gram formula, without assuming
symmetry for the matrix whose two off-diagonal coefficients are added. -/
@[expose] public section
noncomputable section
open Matrix
namespace LocalEdit.Packed

def W : Matrix (Fin 6) (Fin 6) ℝ :=
  (1/2 : ℝ) • !![2,-1,-1,0,0,0; -1,2,-1,0,0,0; -1,-1,2,0,0,0;
                 0,0,0,6,0,0; 0,0,0,0,6,0; 0,0,0,0,0,6]

theorem W_eq (s : Fin 6 → ℝ) : a W s s = vm2 s := by
  simp [W, a, dotProduct, mulVec, Fin.sum_univ_succ, vm2]
  ring

theorem W_psd : W.PosSemidef := by
  apply posSemidef_iff_dotProduct_mulVec.mpr
  constructor
  · rw [isHermitian_iff_isSymm, Matrix.IsSymm]
    ext i j
    fin_cases i <;> fin_cases j <;> simp [W]
  intro x
  simp only [star_trivial]
  change 0 ≤ a W x x
  rw [W_eq, ← vm_rep]
  exact Finset.sum_nonneg (fun _ _ => sq_nonneg _)

variable {J E : Type*} [Fintype J] [Fintype E]

def form (M : Matrix (Fin 6) J ℝ) : Matrix J J ℝ := Mᵀ * W * M

omit [Fintype J] in
theorem form_psd (M : Matrix (Fin 6) J ℝ) : (form M).PosSemidef := by
  simpa [form] using W_psd.conjTranspose_mul_mul_same M

theorem form_eq (M : Matrix (Fin 6) J ℝ) (z : J → ℝ) :
    a (form M) z z = vm2 (M *ᵥ z) := by
  rw [← W_eq, a, a, form, Matrix.mul_assoc, ← mulVec_mulVec,
      dotProduct_transpose_mulVec, ← mulVec_mulVec, dotProduct_comm]

variable [LinearOrder J]

abbrev Upper (J : Type*) [LinearOrder J] := {p : J × J // p.1 ≤ p.2}

theorem upper_sum (f : J × J → ℝ) :
    (∑ p : Upper J, (f p.val + if p.val.1 = p.val.2 then 0 else f p.val.swap)) =
    ∑ p, f p := by
  let x := fun p : J × J => if p.1 ≤ p.2 then f p else 0
  let y := fun p : J × J => if p.1 < p.2 then f p.swap else 0
  have h : (∑ p, (x p + y p)) = ∑ p, f p := by
    rw [Finset.sum_add_distrib, ← Equiv.sum_comp (Equiv.prodComm J J) y,
      ← Finset.sum_add_distrib]
    apply Finset.sum_congr rfl
    rintro ⟨i,j⟩ _
    by_cases hi : i ≤ j
    · simp [x,y,hi,not_lt.mpr hi]
    · simp [x,y,hi,lt_of_not_ge hi]
  have hr : (∑ p : {p : J × J // ¬ p.1 ≤ p.2}, (x p.val + y p.val)) = 0 := by
    apply Finset.sum_eq_zero
    intro p _
    simp [x,y,p.property,not_lt.mpr (lt_of_not_ge p.property).le]
  have hu := Fintype.sum_subtype_add_sum_subtype (fun p : J × J => p.1 ≤ p.2)
    (fun p => x p + y p)
  rw [hr, add_zero, h] at hu
  rw [← hu]
  apply Finset.sum_congr rfl
  intro p _
  rcases p.property.eq_or_lt with he|hl
  · simp [x,y,he]
  · simp [x,y,p.property,hl,hl.ne]

def coeff (H : Matrix J J ℝ) (p : Upper J) : ℝ :=
  H p.val.1 p.val.2 + if p.val.1 = p.val.2 then 0 else H p.val.2 p.val.1

def mono (z : J → ℝ) (p : Upper J) : ℝ := z p.val.1 * z p.val.2

theorem coeff_eval (H : Matrix J J ℝ) (z : J → ℝ) :
    coeff H ⬝ᵥ mono z = a H z z := by
  let f := fun p : J × J => z p.1 * (H p.1 p.2 * z p.2)
  have h : ∑ p, f p = a H z z := by
    rw [Fintype.sum_prod_type]
    simp [a, f, dotProduct, mulVec, Finset.mul_sum]
  rw [← h, ← upper_sum]
  apply Finset.sum_congr rfl
  intro p _
  dsimp only [coeff,mono,f,Prod.swap]
  split <;> ring

def table (M : E → Matrix (Fin 6) J ℝ) : Matrix E (Upper J) ℝ :=
  Matrix.of fun i => coeff (form (M i))

theorem packed_gram (M : E → Matrix (Fin 6) J ℝ) (z : J → ℝ) :
    mono z ⬝ᵥ ((table M)ᵀ * table M) *ᵥ mono z =
      ∑ i, vm2 (M i *ᵥ z)^2 := by
  rw [gram_evaluation]
  apply Finset.sum_congr rfl
  intro i _
  exact congrArg (fun t : ℝ => t^2) ((coeff_eval (form (M i)) z).trans (form_eq (M i) z))

end LocalEdit.Packed

