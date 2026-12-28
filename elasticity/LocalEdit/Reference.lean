module

public import LocalEdit.StressError
public import LocalEdit.Energy
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Positivity

/-!
A coarse but explicit stability certificate for checking refined full solves.
The geometric input is a clamped face path, or the corresponding norm estimate.
-/
@[expose] public section
noncomputable section
open Matrix

namespace LocalEdit.Reference

variable {I N : Type*} [Fintype I] [Fintype N]

def sym (G : I × I → ℝ) (k : I × I) := (G k + G k.swap) / 2

def outer (u v : I → ℝ) (k : I × I) := u k.1 * v k.2

theorem jump_identity (u v : I → ℝ) :
    2 * two (sym (outer u v)) ^ 2 =
      two (outer u v)^2 + (u ⬝ᵥ v)^2 := by
  rw [two_sq, two_sq, Fintype.sum_prod_type, Fintype.sum_prod_type]
  have hswap : (∑ i, ∑ j, (u j * v i)^2) = ∑ i, ∑ j, (u i * v j)^2 :=
    Finset.sum_comm
  have hp := pairs_dot u v
  unfold dotProduct at hp
  rw [Fintype.sum_prod_type] at hp
  unfold dotProduct
  rw [← hp]
  simp only [sym, outer, pairs, Prod.swap_prod_mk]
  have hid (i j : I) : ((u i * v j + u j * v i)/2)^2 =
      (u i * v j)^2 / 4 + (u j * v i)^2 / 4 + (u i*u j*(v i*v j))/2 := by ring
  simp only [hid, Finset.sum_add_distrib]
  simp only [div_eq_mul_inv, ← Finset.sum_mul]
  rw [hswap]
  ring

theorem rank_one_step {G H : I × I → ℝ} (g : ℝ) (hg : 0 ≤ g)
    (hG : two (sym G) ≤ g) (hH : two (sym H) ≤ g)
    (rank : ∃ u v, H-G = outer u v) :
    two (H-G) ≤ 3*g := by
  have hsym : sym (H-G) = sym H + -sym G := by
    funext k
    simp only [sym, Pi.sub_apply, Pi.add_apply, Pi.neg_apply]
    ring
  have hb : two (sym (H-G)) ≤ 2*g := by
    rw [hsym]
    have h := two_add (sym H) (-sym G)
    rw [two_neg] at h
    linarith
  have hs := pow_le_pow_left₀ (two_nn _) hb 2
  obtain ⟨u,v,h⟩ := rank
  rw [h] at hs ⊢
  apply (sq_le_sq₀ (two_nn _) (by positivity)).mp
  linarith only [jump_identity u v, hs, sq_nonneg (u ⬝ᵥ v), sq_nonneg g]

/-- Traverse at most m elements from a clamped triangular face. G 0 is
the zero exterior gradient. A shorter path can be padded by repeated elements. -/
theorem path_stability (G : ℕ → I × I → ℝ) (U : ℕ → ℝ) (m : ℕ) (s : ℝ)
    (hs : 0 ≤ s) (g0 : G 0 = 0) (u0 : U 0 = 0)
    (strain : ∀ i ≤ m, two (sym (G i)) ≤ 15*s)
    (jump : ∀ i < m, ∃ u v, G (i+1) - G i = outer u v)
    (edge : ∀ i < m, |U (i+1) - U i| ≤ 2*two (G (i+1))) :
    |U m| ≤ 90*(m : ℝ)^2*s := by
  have grad : ∀ i ≤ m, two (G i) ≤ i * (45*s) := by
    intro i
    induction i with
    | zero =>
      intro _
      simp [g0, two]
    | succ i ih =>
      intro hi
      have hstep := rank_one_step (15*s) (by positivity)
        (strain i (by omega)) (strain (i+1) hi) (jump i hi)
      have h := two_add (G (i+1) - G i) (G i)
      rw [sub_add_cancel] at h
      rw [Nat.cast_succ]
      linarith only [hstep, h, ih (by omega)]
  have total : (∑ i ∈ Finset.range m, |U (i+1)-U i|) ≤
      ∑ _i ∈ Finset.range m, 2*((m : ℝ)*(45*s)) := by
    apply Finset.sum_le_sum
    intro i hi
    have hi' := Finset.mem_range.mp hi
    have bound : (↑(i+1) : ℝ) ≤ (m : ℝ) := Nat.cast_le.mpr hi'
    have hstep := (grad (i+1) hi').trans (mul_le_mul_of_nonneg_right bound (by positivity))
    exact (edge i hi').trans (mul_le_mul_of_nonneg_left hstep (by norm_num))
  have h := (Finset.abs_sum_le_sum_abs _ _).trans total
  rw [Finset.sum_range_sub U, u0, sub_zero, Finset.sum_const, Finset.card_range, nsmul_eq_mul] at h
  linarith only [h]

theorem linear_bound (p v : N → ℝ) (M : ℝ) (h : ∀ i, |v i| ≤ M) :
    |p ⬝ᵥ v| ≤ M * ∑ i, |p i| := by
  unfold dotProduct
  apply (Finset.abs_sum_le_sum_abs _ _).trans
  rw [Finset.mul_sum]
  apply Finset.sum_le_sum
  intro i _
  rw [abs_mul, mul_comm]
  exact mul_le_mul_of_nonneg_right (h i) (abs_nonneg _)

/-- The checker may use any approximate field. The bound only needs its residual. -/
theorem residual_check {K : Matrix N N ℝ} (hK : K.PosSemidef)
    (C : ℝ) (hC : 0 ≤ C)
    (stable : ∀ v i, |v i| ≤ C * Real.sqrt (a K v v))
    (u w f : N → ℝ) (hu : K *ᵥ u = f) :
    let r := f - K *ᵥ w
    let rho := ∑ i, |r i|
    Real.sqrt (a K (u-w) (u-w)) ≤ C*rho ∧
      ∀ i, |u i - w i| ≤ C^2*rho := by
  let e := u - w
  let r := f - K *ᵥ w
  let rho := ∑ i, |r i|
  let t := Real.sqrt (a K e e)
  have he : K *ᵥ e = r := by rw [show e = u-w from rfl, mulVec_sub, hu]
  have ht : t^2 = r ⬝ᵥ e := by
    rw [show t = _ from rfl, Real.sq_sqrt (energy_nonneg hK _), a, he, dotProduct_comm]
  have hsq : t^2 ≤ C*t*rho := ht.le.trans ((le_abs_self _).trans
    (linear_bound r e (C*t) (stable e)))
  have hr : 0 ≤ rho := Finset.sum_nonneg fun _ _ => abs_nonneg _
  have bound : t ≤ C*rho := by
    rcases (Real.sqrt_nonneg (a K e e)).eq_or_lt with hz | hp
    · exact hz.symm.le.trans (mul_nonneg hC hr)
    · apply (mul_le_mul_iff_right₀ hp).mp
      change t*t ≤ t*(C*rho)
      linarith only [hsq]
  refine ⟨bound, fun i => ?_⟩
  exact (stable e i).trans ((mul_le_mul_of_nonneg_left bound hC).trans_eq
    (by ring : C*(C*rho) = C^2*rho))

end LocalEdit.Reference

