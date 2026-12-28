module

public import LocalEdit.Face
import Mathlib.Tactic.Ring
import Mathlib.Tactic.FieldSimp
import Mathlib.Tactic.NormNum
import Mathlib.Tactic.Linarith

/-! Equilibrated lifts on arbitrary nondegenerate P1 tetrahedra.
The barycentric identities and the symmetries are explicit hypotheses.
The exact-arithmetic code checks the face solve and local equilibrium. -/
@[expose] public section
noncomputable section
open Matrix LocalEdit.Brick

namespace LocalEdit.Triangle

def smul3 (t : ℝ) (a : V3) : V3 := ⟨t*a.x,t*a.y,t*a.z⟩
def inner3 (a b : V3) : ℝ := a.x*b.x+a.y*b.y+a.z*b.z
def last (a b : V3) := smul3 (-1) (plus a b)
def inertia (z w : V3) := plus (smul3 (magnitude2 z) w) (smul3 (-inner3 z w) z)
def J (a b w : V3) := plus (plus (inertia a w) (inertia b w)) (inertia (last a b) w)
def split (F w z : V3) := plus (smul3 (1/3) F) (cross w z)

theorem force (F w a b : V3) :
    plus (plus (split F w a) (split F w b)) (split F w (last a b)) = F := by
  cases F
  dsimp [split,smul3,plus,cross,last]
  congr 1 <;> ring

theorem moment (F w a b M : V3) (hw : J a b w = M) :
    plus (plus (cross a (split F w a)) (cross b (split F w b)))
      (cross (last a b) (split F w (last a b))) = M := by
  rw [← hw]
  dsimp [split, J, inertia, magnitude2, inner3, smul3, plus, cross, last]
  congr 1 <;> ring

theorem expense (F w a b M : V3) (hw : J a b w = M) :
    magnitude2 (split F w a) + magnitude2 (split F w b) +
      magnitude2 (split F w (last a b)) = magnitude2 F/3 + inner3 w M := by
  rw [← hw]
  dsimp [split, J, inertia, magnitude2, inner3, smul3, plus, cross, last]
  ring

theorem rotational_energy (a b w : V3) :
    inner3 w (J a b w) = magnitude2 (cross w a) + magnitude2 (cross w b) +
      magnitude2 (cross w (last a b)) := by
  dsimp [J, inertia, magnitude2, inner3, smul3, plus, cross, last]
  ring

abbrev Tensor := Matrix (Fin 3) (Fin 3) ℝ
abbrev Values := Matrix (Fin 3) (Fin 4) ℝ

/-- X are node positions, G are shape function gradients, Q are nodal forces.
The identity N_j(x_i) = δij implies XᵀG = I-1 bᵀ with b_j=N_j(0). -/
theorem lift (Q X G : Values) (b : Fin 4 → ℝ)
    (forceFree : Q *ᵥ (fun _ => 1) = 0)
    (barycentric : Xᵀ * G = 1 - vecMulVec (fun _ => 1) b) :
    (Q * Xᵀ) * G = Q := by
  rw [Matrix.mul_assoc, barycentric, Matrix.mul_sub, Matrix.mul_one, mul_vecMulVec,
      forceFree, zero_vecMulVec, sub_zero]

def strain (B : Tensor) (lam mu V : ℝ) :=
  (1/(2*mu*V)) • (B - (lam * B.trace/(3*lam+2*mu)) • (1 : Tensor))

def hooke (e : Tensor) (lam mu : ℝ) : Tensor :=
  (lam * e.trace) • (1 : Tensor) + (2*mu) • e

theorem strain_symm (B : Tensor) (lam mu V : ℝ) (h : Bᵀ = B) :
    (strain B lam mu V)ᵀ = strain B lam mu V := by
  simp [strain,h]

theorem inverse_hooke (B : Tensor) (lam mu V : ℝ)
    (hm : 0 < mu) (hv : 0 < V) (hb : 0 < 3*lam+2*mu) :
    V • hooke (strain B lam mu V) lam mu = B := by
  have ht : (strain B lam mu V).trace = B.trace/(V*(3*lam+2*mu)) := by
    rw [strain, trace_smul, trace_sub, trace_smul, trace_one, Fintype.card_fin]
    simp only [smul_eq_mul, Nat.cast_ofNat]
    let t := lam * B.trace/(3*lam+2*mu)
    have h : t*(3*lam+2*mu) = lam * B.trace := div_mul_cancel₀ _ hb.ne'
    change 1/(2*mu*V) * (B.trace - t*3) = B.trace/(V*(3*lam+2*mu))
    rw [eq_div_iff (mul_ne_zero hv.ne' hb.ne')]
    field_simp
    linarith only [h]
  have h1 : V * (lam * (B.trace/(V*(3*lam+2*mu)))) =
      lam * B.trace/(3*lam+2*mu) := by
    simp only [div_eq_mul_inv, _root_.mul_inv_rev]
    calc
      _ = lam * B.trace * (3 * lam + 2 * mu)⁻¹ * (V * V⁻¹) := by ring
      _ = _ := by rw [mul_inv_cancel₀ hv.ne', mul_one]
  have h2 : V * (2*mu) * (1/(2*mu*V)) = 1 := by field_simp
  rw [hooke,ht,strain,smul_add,smul_smul,smul_smul,smul_smul,h1,h2,one_smul]
  abel

def eps (Y G : Values) : Tensor := (1/2 : ℝ) • (Y*Gᵀ + G*Yᵀ)

theorem kinematics (X G : Values) (e : Tensor) (hs : eᵀ = e)
    (coord : X * Gᵀ = 1) : eps (e*X) G = e := by
  have h : G*Xᵀ = 1 := by
    simpa only [transpose_mul, transpose_transpose, transpose_one] using congrArg transpose coord
  rw [eps, transpose_mul, hs, Matrix.mul_assoc, coord, Matrix.mul_one, ← Matrix.mul_assoc, h,
      Matrix.one_mul]
  ext i j
  simp
  ring

/-- The affine local solve reproduces the balanced nodal forces. -/
theorem equilibrate (Q X G : Values) (b : Fin 4 → ℝ)
    (lam mu V : ℝ) (hm : 0 < mu) (hv : 0 < V) (hb : 0 < 3*lam+2*mu)
    (forceFree : Q *ᵥ (fun _ => 1) = 0)
    (momentFree : (Q * Xᵀ)ᵀ = Q * Xᵀ)
    (barycentric : Xᵀ * G = 1 - vecMulVec (fun _ => 1) b)
    (coord : X * Gᵀ = 1) :
    let Y := strain (Q * Xᵀ) lam mu V * X
    (V • hooke (eps Y G) lam mu) * G = Q := by
  dsimp only
  rw [kinematics X G _ (strain_symm _ _ _ _ momentFree) coord,
      inverse_hooke _ _ _ _ hm hv hb]
  exact lift Q X G b forceFree barycentric

theorem exact_cost (Q X : Values) (lam mu V : ℝ) :
    let B := Q * Xᵀ
    let Y := strain B lam mu V * X
    (Q * Yᵀ).trace = ((B * Bᵀ).trace - lam*B.trace^2/(3*lam+2*mu))/(2*mu*V) := by
  dsimp only
  rw [transpose_mul, ← Matrix.mul_assoc, strain, transpose_smul, transpose_sub,
      transpose_smul, transpose_one, Matrix.mul_smul, Matrix.mul_sub, Matrix.mul_smul,
      Matrix.mul_one, trace_smul, trace_sub, trace_smul]
  simp only [smul_eq_mul]
  ring

end LocalEdit.Triangle

