module

public import Diagonal
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.FieldSimp
import Mathlib.Tactic.Positivity

/-!
An information limit. Here only the exact inverse diagonal, comparison
factor and residual are fixed. No sparsity, old force pair or physical mesh
is imposed on the competing positive definite matrices.
-/
@[expose] public section
noncomputable section
namespace BeamCert.Response
open Matrix LocalEdit

variable {N : Type*} [Fintype N] [DecidableEq N]

def Possible (t : N → ℝ) (γ : ℝ) (r : N → ℝ) (y : ℝ) : Prop :=
  ∃ (A K : Matrix N N ℝ) (R : N → N → ℝ) (e : N → ℝ),
    A.PosDef ∧ K.PosDef ∧ Columns A R ∧ (∀ i, R i i = t i ^ 2) ∧
    (∀ v, a A v v ≤ γ * a K v v) ∧ K *ᵥ e = r ∧ r ⬝ᵥ e = y

variable (t r : N → ℝ)

private def orient (i : N) := if 0 ≤ r i then t i else -t i

private def H (δ : ℝ) : Matrix N N ℝ :=
  δ • diagonal (fun i => t i ^ 2) + (1-δ) • vecMulVec (orient t r) (orient t r)

omit [Fintype N] in
private theorem H_pos (ht : ∀ i, 0 < t i) {δ : ℝ} (hd : 0 < δ) (hu : δ ≤ 1) :
    (H t r δ).PosDef := by
  have D : (diagonal (fun i => t i ^ 2)).PosDef :=
    PosDef.diagonal (fun i => sq_pos_of_pos (ht i))
  have V : (vecMulVec (orient t r) (orient t r)).PosSemidef := by
    simpa only [star_trivial] using posSemidef_vecMulVec_self_star (orient t r)
  exact (D.smul hd).add_posSemidef (V.smul (sub_nonneg.mpr hu))

omit [Fintype N] in
private theorem H_diag (δ : ℝ) (i : N) : H t r δ i i = t i ^ 2 := by
  simp only [H, Matrix.add_apply,Matrix.smul_apply,smul_eq_mul,diagonal_apply_eq,
    vecMulVec_apply,orient]
  split <;> ring

omit [DecidableEq N] in
private theorem H_dot : r ⬝ᵥ orient t r = weighted t r := by
  unfold dotProduct weighted
  apply Finset.sum_congr rfl
  intro i _
  unfold orient
  split
  · rw [abs_of_nonneg (by assumption),mul_comm]
  · rw [abs_of_neg (lt_of_not_ge (by assumption))]
    ring

omit [DecidableEq N] in
private theorem outer (v : N → ℝ) :
    a (vecMulVec v v) r r = (r ⬝ᵥ v)^2 := by
  have eq : vecMulVec v v *ᵥ r = (v ⬝ᵥ r) • v := by
    funext i
    simp only [mulVec,vecMulVec_apply,dotProduct,Pi.smul_apply,smul_eq_mul,Finset.sum_mul]
    apply Finset.sum_congr rfl
    intro j _
    ring
  rw [a,eq,dotProduct_smul,dotProduct_comm v r,smul_eq_mul,sq]

private theorem estimate (δ : ℝ) (hd : 0 ≤ δ) :
    (1-δ) * weighted t r ^ 2 ≤ a (H t r δ) r r := by
  have D : (diagonal (fun i => t i^2)).PosSemidef :=
    PosSemidef.diagonal (fun i => sq_nonneg _)
  have hn := mul_nonneg hd (energy_nonneg D r)
  have eq := outer r (orient t r)
  rw [H_dot] at eq
  unfold a at *
  rw [H,add_mulVec,smul_mulVec,smul_mulVec,dotProduct_add,
    dotProduct_smul,dotProduct_smul,smul_eq_mul,smul_eq_mul,eq]
  exact le_add_of_nonneg_left hn

variable {γ : ℝ}

private theorem realize (ht : ∀ i, 0 < t i) (hg : 0 < γ) {δ : ℝ} (hd : 0 < δ) (hu : δ ≤ 1) :
    Possible t γ r (γ * a (H t r δ) r r) := by
  let B := H t r δ
  have p : B.PosDef := H_pos t r ht hd hu
  have id (b : N → ℝ) : B⁻¹ *ᵥ (B *ᵥ b) = b := by
    rw [mulVec_mulVec, nonsing_inv_mul B ((isUnit_iff_isUnit_det B).mp p.isUnit),one_mulVec]
  refine ⟨B⁻¹,γ⁻¹ • B⁻¹,fun i => B *ᵥ Pi.single i 1,γ • (B *ᵥ r),
    p.inv,p.inv.smul (inv_pos.mpr hg),fun _ => id _,?_,?_,?_,?_⟩
  · intro i
    change (B *ᵥ Pi.single i 1) i = _
    rw [mulVec_single_one]
    exact H_diag t r δ i
  · intro v
    unfold a
    rw [smul_mulVec,dotProduct_smul,smul_eq_mul,mul_inv_cancel_left₀ hg.ne']
  · rw [smul_mulVec,mulVec_smul,id,inv_smul_smul₀ hg.ne']
  · rw [dotProduct_smul,smul_eq_mul]
    rfl

/-- The upper bound is the supremum in this relaxation. It can be
approached by strictly positive definite matrices with the given diagonal. -/
theorem sharp (ht : ∀ i, 0 < t i) (hg : 0 < γ) :
    IsLUB {y | Possible t γ r y} (γ * weighted t r ^ 2) := by
  constructor
  · intro y h
    obtain ⟨A,K,R,e,p,q,col,d,c,eq,rfl⟩ := h
    have diag := of_columns p col (fun i => (ht i).le)
      (fun i => (d i).le)
    rw [dotProduct_comm, ← eq]
    have b := error diag q.posSemidef hg.le c eq
    rw [← eq] at b
    exact b
  · intro y bound
    by_contra! bad
    let B := γ * weighted t r ^ 2
    have pos : 0 ≤ B := mul_nonneg hg.le (sq_nonneg _)
    let δ := min 1 ((B-y)/(2*(B+1)))
    have gap : 0 < B-y := sub_pos.mpr bad
    have hd : 0 < δ := lt_min (by norm_num) (by positivity)
    have hu : δ ≤ 1 := min_le_left _ _
    have small : δ*(2*(B+1)) ≤ B-y :=
      (le_div_iff₀ (by positivity)).mp (min_le_right _ _)
    have upper := bound (realize t r ht hg hd hu)
    have lower := mul_le_mul_of_nonneg_left (estimate t r δ hd.le) hg.le
    have both : (1-δ)*B ≤ y := le_trans (le_of_eq (by unfold B; ring)) (lower.trans upper)
    linarith only [both,hd,small,gap]

end BeamCert.Response
