module

public import LocalEdit.Moments
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.FieldSimp
import Mathlib.Tactic.Ring

/-! A stronger stress bound at no extra asymptotic storage cost.
Take p = 1 to project onto the constant and reference profiles. Alternatively
take p = 0 to use only the reference. In this file real division by zero is
defined as zero, so a zero direction contributes no projection. The Python
code tests denominators before division and skips unsupported choices. -/
@[expose] public section
noncomputable section
open Matrix
namespace LocalEdit.Projection

variable {I : Type*} [Fintype I]

def remove (p x : I → ℝ) : I → ℝ := x - ((p ⬝ᵥ x)/(p ⬝ᵥ p)) • p

def residual (p a x : I → ℝ) : I → ℝ := remove (remove p a) (remove p x)

def score (p a x : I → ℝ) : ℝ :=
  (p ⬝ᵥ x)^2/(p ⬝ᵥ p) + (remove p a ⬝ᵥ x)^2/(remove p a ⬝ᵥ remove p a)

theorem remove_self (p : I → ℝ) : remove p p = 0 := by
  by_cases h : p = 0
  · simp [remove,h]
  · have nz : p ⬝ᵥ p ≠ 0 := fun t => h (dotProduct_self_eq_zero.mp t)
    simp [remove, div_self nz]

theorem transverse (p x : I → ℝ) : remove p x ⬝ᵥ p = 0 := by
  by_cases h : p ⬝ᵥ p = 0
  · simp [dotProduct_self_eq_zero.mp h]
  rw [remove, sub_dotProduct, smul_dotProduct, smul_eq_mul,
    div_mul_cancel₀ _ h, dotProduct_comm, sub_self]

theorem two_dot (v : I → ℝ) : two v ^ 2 = v ⬝ᵥ v := by
  rw [two_sq]
  simp only [dotProduct, pow_two]

theorem pyth (p x : I → ℝ) :
    two (remove p x)^2 = two x^2 - (p ⬝ᵥ x)^2/(p ⬝ᵥ p) := by
  rw [two_dot, two_dot]
  conv_lhs => rhs; unfold remove
  rw [dotProduct_sub, dotProduct_smul, transverse, smul_zero, sub_zero,
    remove, sub_dotProduct, smul_dotProduct, smul_eq_mul]
  ring

theorem decomposition (p a x : I → ℝ) :
    two (residual p a x)^2 = two x^2 - score p a x := by
  rw [residual, pyth, pyth, score]
  have h : remove p a ⬝ᵥ remove p x = remove p a ⬝ᵥ x := by
    conv_lhs => rhs; unfold remove
    rw [dotProduct_sub, dotProduct_smul, transverse, smul_zero, sub_zero]
  rw [h]
  ring

theorem remove_add (p x y : I → ℝ) :
    remove p (x+y) = remove p x + remove p y := by
  rw [remove, remove, remove, dotProduct_add, add_div, add_smul]
  abel

theorem remove_smul (p x : I → ℝ) (t : ℝ) :
    remove p (t • x) = t • remove p x := by
  rw [remove, remove, dotProduct_smul, smul_eq_mul, smul_sub, smul_smul, mul_div_assoc]

theorem residual_add (p a x y : I → ℝ) :
    residual p a (x+y) = residual p a x + residual p a y := by
  simp only [residual, remove_add]

theorem residual_smul (p a x : I → ℝ) (t : ℝ) :
    residual p a (t • x) = t • residual p a x := by
  simp only [residual, remove_smul]

theorem transverse_norm (p a x : I → ℝ) (t : ℝ) :
    two (t • residual p a x) = |t| * Real.sqrt (two x^2-score p a x) := by
  rw [← decomposition, Real.sqrt_sq (two_nn _)]
  apply (sq_eq_sq₀ (two_nn _) (mul_nonneg (abs_nonneg t) (two_nn _))).mp
  rw [mul_pow, sq_abs, two_dot, two_dot, smul_dotProduct, dotProduct_smul]
  simp only [smul_eq_mul]
  ring

theorem change_origin (p a b d : I → ℝ) (α : ℝ) :
    residual p a (a+b+d) = α • residual p a b +
      residual p a (d+(1-α) • b+((1-α)^2) • a) := by
  have hz : residual p a a = 0 := remove_self _
  rw [residual_add, residual_add, residual_add, residual_add, residual_smul,
      residual_smul, hz, smul_zero, zero_add, add_zero]
  funext i
  simp only [Pi.add_apply, Pi.smul_apply, smul_eq_mul]
  ring

theorem radius (p a z : I → ℝ) (hz : ∀ i, 0 ≤ z i) :
    two (residual p a z) ≤ Real.sqrt ((∑ i, z i)^2-score p a z) := by
  apply Real.le_sqrt_of_sq_le
  rw [decomposition, two_sq]
  exact sub_le_sub_right (Finset.sum_sq_le_sq_sum_of_nonneg (fun i _ => hz i)) _

theorem projected (p a b d : I → ℝ) (α : ℝ)
    (hz : ∀ i, 0 ≤ (d+(1-α) • b+((1-α)^2) • a) i) :
    let z := d+(1-α) • b+((1-α)^2) • a
    let center := |α| * Real.sqrt (two b^2-score p a b)
    let rad := Real.sqrt ((∑ i, z i)^2-score p a z)
    let P := score p a (a+b+d)
    P+(max 0 (center-rad))^2 ≤ two (a+b+d)^2 ∧
      two (a+b+d)^2 ≤ P+(center+rad)^2 := by
  intro z center rad P
  let x := α • residual p a b
  let y := residual p a z
  have hx : two x = center := transverse_norm _ _ _ _
  have hy : two y ≤ rad := radius p a z hz
  have hu : two (x+y) ≤ center+rad := (two_add _ _).trans (add_le_add hx.le hy)
  have hl : max 0 (center-rad) ≤ two (x+y) := by
    have h := two_add (x+y) (-y)
    rw [add_neg_cancel_right, two_neg] at h
    exact max_le (two_nn _) (by linarith only [hx,hy,h])
  have e : two (x+y)^2 = two (a+b+d)^2-P :=
    (congrArg (fun v => two v ^ 2) (change_origin p a b d α).symm).trans (decomposition _ _ _)
  constructor
  · have t := pow_le_pow_left₀ (le_max_left _ _) hl 2
    linarith only [e,t]
  · have t := pow_le_pow_left₀ (two_nn _) hu 2
    linarith only [e,t]

theorem vm_shift (s t : Fin 6 → ℝ) (β : ℝ) :
    0 ≤ vm2 t + β*(vm2 (s+t)-vm2 s-vm2 t) + β^2*vm2 s := by
  have he : vm2 t + β*(vm2 (s+t)-vm2 s-vm2 t) + β^2*vm2 s = vm2 (t+β • s) := by
    simp only [vm2, Pi.add_apply, Pi.smul_apply, smul_eq_mul]
    ring
  rw [he, ← vm_rep]
  exact Finset.sum_nonneg (fun _ _ => sq_nonneg _)

theorem score_zero (a x : I → ℝ) : score 0 a x = (a ⬝ᵥ x)^2/(a ⬝ᵥ a) := by
  simp [score,remove]

theorem score_mean (a x : I → ℝ) :
    let n := (Fintype.card I : ℝ)
    let A := ∑ i, a i
    let X := ∑ i, x i
    score (fun _ => 1) a x =
      X^2/n + (a ⬝ᵥ x - A*X/n)^2/(a ⬝ᵥ a - A^2/n) := by
  intro n A X
  let p : I → ℝ := fun _ => 1
  have hn : p ⬝ᵥ p = n := by simp [p, dotProduct,n]
  have ha : p ⬝ᵥ a = A := by simp [p, dotProduct,A]
  have hx : p ⬝ᵥ x = X := by simp [p, dotProduct,X]
  have h := pyth p a
  rw [two_dot, two_dot, hn, ha] at h
  change score p a x = _
  rw [score, hx, hn, h]
  have id : remove p a ⬝ᵥ x = a ⬝ᵥ x - A*X/n := by
    rw [remove,sub_dotProduct,smul_dotProduct,smul_eq_mul,hx,hn,ha]
    ring
  rw [id]

end LocalEdit.Projection

