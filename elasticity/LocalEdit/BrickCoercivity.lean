module

public import LocalEdit.BrickIdentity
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.NormNum
import Mathlib.Tactic.Positivity

/-! Spectral lower bound for the specific fully integrated unit brick,
proved by a nonnegative rational Gram decomposition checked in the kernel. -/
@[expose] public section
noncomputable section
open Matrix
namespace LocalEdit.Brick
open Data

def realM {m n : ℕ} (M : Matrix (Fin m) (Fin n) ℤ) : Matrix (Fin m) (Fin n) ℝ :=
  M.map (Int.castRingHom ℝ)

theorem real_mul {m n k : ℕ} (M : Matrix (Fin m) (Fin n) ℤ) (N : Matrix (Fin n) (Fin k) ℤ) :
    realM (M * N) = realM M * realM N := Matrix.map_mul

theorem real_transpose {m n : ℕ} (M : Matrix (Fin m) (Fin n) ℤ) :
    realM Mᵀ = (realM M)ᵀ := Matrix.transpose_map

theorem real_smul {m n : ℕ} (b : ℤ) (M : Matrix (Fin m) (Fin n) ℤ) :
    realM (b • M) = (b:ℝ) • realM M := by
  ext i j
  simp [realM]

theorem real_sub {m n : ℕ} (M N : Matrix (Fin m) (Fin n) ℤ) :
    realM (M - N) = realM M - realM N := Matrix.map_sub _ (map_sub _) _ _

theorem real_one {n : ℕ} :
    realM (1 : Matrix (Fin n) (Fin n) ℤ) = 1 := Matrix.map_one _ (map_zero _) (map_one _)

theorem real_diagonal {n : ℕ} (v : Fin n → ℤ) :
    realM (diagonal v) = diagonal (fun i => (v i : ℝ)) :=
  Matrix.diagonal_map (f := Int.castRingHom ℝ) (map_zero _)

abbrev vec := Fin 24 → ℝ

def unitK : Matrix (Fin 24) (Fin 24) ℝ := (5/1872:ℝ) • realM A

theorem projector : realM T = (16:ℝ) • (1 : Matrix (Fin 24) (Fin 24) ℝ) -
    realM R * (realM U)ᵀ := by
  have h := congrArg realM projection
  rw [real_sub, real_smul, real_one, real_mul, real_transpose] at h
  norm_num at h
  exact h

theorem action (q : vec) (h : (realM R)ᵀ *ᵥ q = 0) :
    (realM T)ᵀ *ᵥ q = (16:ℝ) • q := by
  rw [projector, transpose_sub, transpose_smul, transpose_one, transpose_mul,
      transpose_transpose, sub_mulVec, smul_mulVec, one_mulVec, ← mulVec_mulVec, h,
      mulVec_zero, sub_zero]

theorem integerGram :
    (399:ℝ) • ((32:ℝ) • realM A - (3:ℝ) • ((realM T)ᵀ * realM T)) =
    (realM V)ᵀ * diagonal (fun i => (w i:ℝ)) * realM V := by
  have h := congrArg realM sos
  simp only [real_smul, real_sub, real_mul, real_transpose, real_diagonal] at h
  rw [Matrix.mul_assoc]
  norm_num at h
  exact h

theorem coercive (y : vec) :
    (5:ℝ) * ((realM T *ᵥ y) ⬝ᵥ realM T *ᵥ y) ≤ 78*256 * a unitK y y := by
  have hw : (diagonal (fun i => (w i:ℝ))).PosSemidef :=
    Matrix.posSemidef_diagonal_iff.mpr fun i => by exact_mod_cast w_nonnegative i
  have hm := hw.conjTranspose_mul_mul_same (realM V)
  rw [conjTranspose_eq_transpose_of_trivial, ← integerGram] at hm
  have h := energy_nonneg hm y
  simp only [unitK, a, smul_mulVec, dotProduct_smul, sub_mulVec, dotProduct_sub,
    smul_eq_mul, ← mulVec_mulVec, dotProduct_transpose_mulVec] at h ⊢
  linarith only [h]

theorem positive : unitK.PosSemidef := by
  apply posSemidef_iff_dotProduct_mulVec.mpr
  constructor
  · rw [isHermitian_iff_isSymm, Matrix.IsSymm, unitK, transpose_smul,
      ← real_transpose, symmetric]
  intro y
  have h := coercive y
  have h0 : 0 ≤ (realM T *ᵥ y) ⬝ᵥ realM T *ᵥ y :=
    Finset.sum_nonneg fun _ _ => mul_self_nonneg _
  simp only [star_trivial]
  unfold a at h
  linarith only [h, h0]

theorem kernel_iff (y : vec) :
    unitK *ᵥ y = 0 ↔ ∃ c : Fin 6 → ℝ, y = realM R *ᵥ c := by
  constructor
  · intro h
    have hy := coercive y
    rw [a, h, dotProduct_zero, mul_zero] at hy
    have h0 : 0 ≤ (realM T *ᵥ y) ⬝ᵥ realM T *ᵥ y :=
      Finset.sum_nonneg fun _ _ => mul_self_nonneg _
    have ht : realM T *ᵥ y = 0 := dotProduct_self_eq_zero.mp (by linarith only [hy,h0])
    rw [projector, sub_mulVec, smul_mulVec, one_mulVec, ← mulVec_mulVec, sub_eq_zero] at ht
    refine ⟨(1/16:ℝ) • ((realM U)ᵀ *ᵥ y), ?_⟩
    rw [mulVec_smul, ← ht, smul_smul]
    norm_num
  · rintro ⟨c,rfl⟩
    rw [unitK, smul_mulVec, mulVec_mulVec, ← real_mul, rigid]
    have hz : realM (0 : Matrix (Fin 24) (Fin 6) ℤ) = 0 := by ext; simp [realM]
    rw [hz, zero_mulVec, smul_zero]

theorem balanced_cost (q : vec) (hb : (realM R)ᵀ *ᵥ q = 0) (y : vec) :
    2*(q ⬝ᵥ y) - a unitK y y ≤ (78:ℝ)/5 * (q ⬝ᵥ q) :=
  element_inequality unitK (realM T) q y (action q hb) (coercive y)

end LocalEdit.Brick

