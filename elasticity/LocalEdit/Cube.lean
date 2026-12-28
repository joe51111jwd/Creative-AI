module

public import LocalEdit.CubeIdentity
public import LocalEdit.Elasticity
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.NormNum
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.Ring

/-!
Sharp comparison for deleting one unit Kuhn tetrahedron. Use the axis order
of the missing path for positions and displacement components. All stiffness
matrices in this file are scaled by six. The common factor cancels in the ratio.
-/
@[expose] public section
noncomputable section
open Matrix
namespace LocalEdit.Cube
open LocalEdit.Brick (realM real_mul real_smul real_one real_transpose)
open Data

abbrev U := Fin 24 → ℝ
abbrev V := Fin 6 → ℝ
def lift := (1/1045:ℝ) • realM X
def changeBasis := (1/36:ℝ) • realM F
def Jreal := (1/1045:ℝ) • realM J
def gamma := 5 + 3 * Real.sqrt 2
def lost := (realM B)ᵀ * realM C * realM B

theorem real_add {m n : ℕ} (M N : Matrix (Fin m) (Fin n) ℤ) :
    realM (M + N) = realM M + realM N := Matrix.map_add _ (map_add _) _ _

theorem C_eq : realM C = Elasticity.material 1 1 := by
  ext i j
  fin_cases i <;> fin_cases j <;> norm_num [realM,C,Elasticity.material]

theorem pieces (i : Fin 6) : realM (piece i) =
    Elasticity.element 1 1 1 (realM (grad i)) := by
  rw [piece, real_mul, real_mul, real_transpose, C_eq, Elasticity.element, one_smul]

theorem piece_psd (i : Fin 6) : (realM (piece i)).PosSemidef := by
  rw [pieces]
  exact Elasticity.element_psd (by norm_num) (by norm_num) (by norm_num) _

theorem retained_psd : (realM P).PosSemidef := by
  rw [retained, real_add, real_add, real_add, real_add]
  exact ((((piece_psd 1).add (piece_psd 2)).add
    (piece_psd 3)).add (piece_psd 4)).add (piece_psd 5)

theorem lost_zero : lost = realM (piece 0) := by
  rw [lost, missing, piece, real_mul, real_mul, real_transpose]

theorem left_inverse : realM W * changeBasis = 1 := by
  have h := congrArg realM Data.inverse
  rw [real_mul, real_smul, real_one] at h
  rw [changeBasis, Matrix.mul_smul, h, smul_smul]
  norm_num

theorem forces : realM P * lift = (realM B)ᵀ * realM C * realM W := by
  have h := congrArg realM response
  simp only [real_mul, real_smul, real_transpose] at h
  rw [lift, Matrix.mul_smul, h, smul_smul]
  norm_num

theorem strain : realM B * lift = realM W * Jreal := by
  have h := congrArg realM action
  rw [real_mul, real_mul] at h
  rw [lift, Matrix.mul_smul, h, Jreal, Matrix.mul_smul]

theorem metric_eq : (realM W)ᵀ * realM C * realM W = realM G := by
  have h := congrArg realM metric
  rwa [real_mul, real_mul, real_transpose] at h

theorem metric_work (z w : V) :
    a (realM C) (realM W *ᵥ z) (realM W *ᵥ w) = a (realM G) z w := by
  rw [← metric_eq, a, a, ← mulVec_mulVec, ← mulVec_mulVec, dotProduct_transpose_mulVec,
      dotProduct_comm (realM W *ᵥ z)]

theorem mixed (y : U) (z : V) :
    a (realM P) y (lift *ᵥ z) = a (realM C) (realM B *ᵥ y) (realM W *ᵥ z) := by
  rw [a,a,mulVec_mulVec,forces,← mulVec_mulVec,← mulVec_mulVec,
    dotProduct_transpose_mulVec, dotProduct_comm]

theorem loss_work (y : U) :
    a lost y y = a (realM C) (realM B *ᵥ y) (realM B *ᵥ y) := by
  rw [lost,a,a,← mulVec_mulVec,← mulVec_mulVec,dotProduct_transpose_mulVec,dotProduct_comm]

theorem cost (z : V) : a (realM P) (lift *ᵥ z) (lift *ᵥ z) =
    a (realM G) (Jreal *ᵥ z) z := by
  rw [mixed, mulVec_mulVec, strain, ← mulVec_mulVec, metric_work]

theorem gpos : 0 < gamma := by unfold gamma; positivity

set_option maxHeartbeats 1000000

theorem gram_formula (z : V) :
    a (realM G) z z = 90*z 0^2 + 6*z 1^2 + 12*z 2^2 + 18*z 3^2 +
      36*z 4^2 + 72*z 5^2 := by
  norm_num [a, dotProduct, mulVec, Fin.sum_univ_succ, realM, G]
  ring

theorem action_formula (z : V) : Jreal *ᵥ z =
    ![z 0/5, 11*z 1/19, z 2, 19*z 3/11, 5*z 4+6*z 5, 3*z 4+5*z 5] := by
  ext i
  fin_cases i <;> norm_num [Jreal, realM, J, mulVec, dotProduct, Fin.sum_univ_succ] <;> ring

theorem majorant (z : V) : a (realM G) (Jreal *ᵥ z) z ≤ gamma*a (realM G) z z := by
  have s := Real.sqrt_nonneg 2
  have sq := Real.sq_sqrt (by norm_num : (0:ℝ) ≤ 2)
  have h : gamma*a (realM G) z z - a (realM G) (Jreal *ᵥ z) z =
      (gamma-1/5)*90*z 0^2 + (gamma-11/19)*6*z 1^2 + (gamma-1)*12*z 2^2 +
      (gamma-19/11)*18*z 3^2 + 108*Real.sqrt 2*(z 4-Real.sqrt 2*z 5)^2 := by
    rw [gram_formula, action_formula]
    norm_num [gamma,a,dotProduct,mulVec,Fin.sum_univ_succ,realM,G]
    have cub : Real.sqrt 2 ^ 3 = 2*Real.sqrt 2 := by rw [pow_succ, sq]
    ring_nf
    rw [cub,sq]
    ring
  apply sub_nonneg.mp
  rw [h]
  have hg : 5 ≤ gamma := by unfold gamma; linarith
  have h0 : 0 ≤ gamma-1/5 := by linarith
  have h1 : 0 ≤ gamma-11/19 := by linarith
  have h2 : 0 ≤ gamma-1 := by linarith
  have h3 : 0 ≤ gamma-19/11 := by linarith
  positivity

/-- A lifting matrix exists even though the retained stiffness has rigid
modes. This equation supplies the local residual identity for every input. -/
theorem balance : realM P * (lift * changeBasis * realM B) = lost := by
  rw [← Matrix.mul_assoc, ← Matrix.mul_assoc, forces, lost,
    Matrix.mul_assoc _ (realM W), left_inverse, Matrix.mul_one]

theorem loss_bound (y : U) : a lost y y ≤ gamma * a (realM P) y y := by
  let z := changeBasis *ᵥ (realM B *ᵥ y)
  have hz : realM B *ᵥ y = realM W *ᵥ z := by
    simp only [z, mulVec_mulVec, ← Matrix.mul_assoc, left_inverse, Matrix.one_mul]
  have hl : a lost y y = a (realM G) z z := by rw [loss_work,hz,metric_work]
  have hm : a (realM P) y (lift *ᵥ z) = a lost y y := by rw [mixed,hz,metric_work,hl]
  have hi : a (realM P) (lift *ᵥ z) (lift *ᵥ z) ≤ gamma * a lost y y := by
    rw [cost, hl]
    exact majorant z
  have hn := energy_nonneg retained_psd (gamma • y - lift *ᵥ z)
  have hs := a_symm retained_psd (lift *ᵥ z) y
  apply (mul_le_mul_iff_right₀ gpos).mp
  unfold a at *
  simp only [sub_dotProduct, dotProduct_sub, smul_dotProduct, dotProduct_smul,
    mulVec_sub, mulVec_smul, smul_eq_mul] at hn
  rw [hs,hm] at hn
  linarith only [hi,hn]

theorem comparison (y : U) : a (realM P + lost) y y ≤
    (6+3*Real.sqrt 2) * a (realM P) y y := by
  have h := loss_bound y
  unfold a gamma at *
  rw [add_mulVec,dotProduct_add]
  linarith only [h]

/-- The factor cannot be reduced, even if one only asks for an inequality
on this isolated cube. No global sharpness on a clamped beam is implied. -/
theorem attained : ∃ y : U, 0 < a (realM P) y y ∧
    a (realM P+lost) y y = (6+3*Real.sqrt 2) * a (realM P) y y := by
  let z : V := ![0,0,0,0,Real.sqrt 2,1]
  have sq := Real.sq_sqrt (by norm_num : (0:ℝ) ≤ 2)
  have action_z : Jreal *ᵥ z = gamma • z := by
    rw [action_formula]
    ext i
    fin_cases i <;> simp [z,gamma] <;> nlinarith only [sq]
  have norm_z : a (realM G) z z = 144 := by rw [gram_formula]; norm_num [z,sq]
  let y := lift *ᵥ z
  have en : a (realM P) y y = gamma * 144 := by
    unfold y
    rw [cost,action_z, ← norm_z, a, smul_dotProduct, smul_eq_mul]
    rfl
  have eq : a lost y y = gamma * a (realM P) y y := by
    have he : realM B *ᵥ y = gamma • (realM W *ᵥ z) := by
      unfold y
      rw [mulVec_mulVec,strain,← mulVec_mulVec,action_z,mulVec_smul]
    rw [loss_work,he]
    unfold y
    rw [mixed]
    change _ = gamma * a _ (realM B *ᵥ y) _
    rw [he, a, a, mulVec_smul, dotProduct_smul, smul_eq_mul]
  refine ⟨y,en.symm ▸ mul_pos gpos (by norm_num : (0:ℝ) < 144), ?_⟩
  unfold a gamma at *
  rw [add_mulVec,dotProduct_add]
  linarith only [eq]

end LocalEdit.Cube

