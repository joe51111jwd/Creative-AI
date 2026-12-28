module

public import LocalEdit.Elasticity
public import LocalEdit.Limits
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.Ring

/-!
A singular exterior block needs only particular solutions of the load and
coupling columns. The residual free coordinates are genuine null modes.
The retained system can itself be singular. This file proves the equations
used by editbounds/singular.py and invariance of the nonlinear output.
-/
@[expose] public section
noncomputable section
open Matrix
namespace LocalEdit.Singular

variable {E T I : Type*} [Fintype E] [Fintype T] [Fintype I]

section Equations

variable {A : Matrix E E ℝ} {B H : Matrix E T ℝ} {c f : E → ℝ}

omit [Fintype T] in
theorem coupling_null (hA : A.PosSemidef) (hH : A * H = -B)
    {r : E → ℝ} (hr : A *ᵥ r = 0) : Bᵀ *ᵥ r = 0 := by
  have eq : B = -(A * H) := by rw [hH, neg_neg]
  rw [eq, transpose_neg, transpose_mul, hA.isHermitian.isSymm.eq, neg_mulVec,
    ← mulVec_mulVec, hr, mulVec_zero, neg_zero]

/-- No inverse occurs in this equivalence. It parametrizes the entire solution set. -/
theorem condense (hA : A.PosSemidef) (hH : A * H = -B) (hc : A *ᵥ c = f)
    (D : Matrix T T ℝ) (g : T → ℝ) (y : E → ℝ) (x : T → ℝ) :
    Equilibrium A B D f g y x ↔
    A *ᵥ (y - c - H *ᵥ x) = 0 ∧ (D + Bᵀ * H) *ᵥ x = g - Bᵀ *ᵥ c := by
  have hz : A *ᵥ (y - c - H *ᵥ x) = 0 ↔ A *ᵥ y + B *ᵥ x = f := by
    rw [mulVec_sub, mulVec_sub, hc, mulVec_mulVec, hH, neg_mulVec, sub_neg_eq_add,
      sub_add_eq_add_sub, sub_eq_zero]
  have identity (hr : A *ᵥ (y - c - H *ᵥ x) = 0) :
      Bᵀ *ᵥ y + D *ᵥ x = Bᵀ *ᵥ c + (D + Bᵀ * H) *ᵥ x := by
    have hb := coupling_null hA hH hr
    rw [mulVec_sub, mulVec_sub, sub_eq_zero] at hb
    rw [add_mulVec, ← mulVec_mulVec, ← hb]
    abel
  constructor
  · rintro ⟨h1,h2⟩
    refine ⟨hz.mpr h1, ?_⟩
    rw [← h2, identity (hz.mpr h1)]
    abel
  · rintro ⟨h1,h2⟩
    refine ⟨hz.mp h1, ?_⟩
    rw [identity h1, h2]
    abel

theorem output (H : Matrix E T ℝ) (c p y : E → ℝ) (q x : T → ℝ)
    (hnull : p ⬝ᵥ (y - c - H *ᵥ x) = 0) :
    p ⬝ᵥ y + q ⬝ᵥ x = p ⬝ᵥ c + (q + Hᵀ *ᵥ p) ⬝ᵥ x := by
  rw [dotProduct_sub, dotProduct_sub] at hnull
  rw [add_dotProduct, dotProduct_comm (Hᵀ *ᵥ _), dotProduct_transpose_mulVec]
  linarith only [hnull]

theorem compliance (hA : A.PosSemidef) (hH : A * H = -B) (hc : A *ᵥ c = f)
    (D : Matrix T T ℝ) (g : T → ℝ) (y : E → ℝ) (x : T → ℝ)
    (h : Equilibrium A B D f g y x) :
    f ⬝ᵥ y + g ⬝ᵥ x = f ⬝ᵥ c + (g - Bᵀ *ᵥ c) ⬝ᵥ x := by
  have hr := ((condense hA hH hc D g y x).mp h).1
  have work : f ⬝ᵥ (y - c - H *ᵥ x) = 0 := by
    rw [← hc, dotProduct_comm]
    change a A _ _ = 0
    rw [a_symm hA, a, hr, dotProduct_zero]
  have ht : Hᵀ *ᵥ f = -(Bᵀ *ᵥ c) := by
    rw [← hc, ← hA.isHermitian.isSymm.eq, mulVec_mulVec, ← transpose_mul,
      hH, transpose_neg, neg_mulVec]
  rw [output H c f y g x work, ht, sub_eq_add_neg]

end Equations

theorem linear_unique {K : Matrix E E ℝ} {f u v : E → ℝ} (p : E → ℝ)
    (hu : K *ᵥ u = f) (hv : K *ᵥ v = f)
    (obs : ∀ r, K *ᵥ r = 0 → p ⬝ᵥ r = 0) : p ⬝ᵥ u = p ⬝ᵥ v := by
  have h := obs (u-v) (by rw [mulVec_sub, hu, hv, sub_self])
  rwa [dotProduct_sub, sub_eq_zero] at h

theorem unique_or_unbounded {K : Matrix E E ℝ} {f u : E → ℝ} (p : E → ℝ)
    (hu : K *ᵥ u = f) : (∀ v, K *ᵥ v = f → p ⬝ᵥ u = p ⬝ᵥ v) ∨
      (∀ M : ℝ, ∃ v, K *ᵥ v = f ∧ M < p ⬝ᵥ v) ∧
      (∀ M : ℝ, ∃ v, K *ᵥ v = f ∧ p ⬝ᵥ v < M) := by
  by_cases h : ∀ r, K *ᵥ r = 0 → p ⬝ᵥ r = 0
  · exact .inl fun _ hv => linear_unique p hu hv h
  push Not at h
  obtain ⟨v, hv, hne⟩ := h
  have witness : ∃ r, K *ᵥ r = 0 ∧ 0 < p ⬝ᵥ r := by
    rcases hne.lt_or_gt with hn|hp
    · exact ⟨-v,by rw [mulVec_neg,hv,neg_zero],by rw [dotProduct_neg]; linarith⟩
    · exact ⟨v,hv,hp⟩
  obtain ⟨r,hr,hpos⟩ := witness
  refine .inr ⟨free_measurement hu hr hpos, fun M => ?_⟩
  have hm : 0 < (-p) ⬝ᵥ -r := by rw [neg_dotProduct,dotProduct_neg,neg_neg]; exact hpos
  obtain ⟨z,hz,hlt⟩ := free_measurement hu (by rw [mulVec_neg,hr,neg_zero]) hm (-M)
  exact ⟨z,hz,by rw [neg_dotProduct] at hlt; linarith only [hlt]⟩

open Elasticity

/-- No gauge is needed for stress. The stress norm of a free mode vanishes
element by element by positivity of each energy and the constitutive inequality. -/
theorem unique_vm {l m v : I → ℝ} (B : I → Matrix (Fin 6) E ℝ)
    (hv : ∀ i, 0 < v i) (hm : ∀ i, 0 ≤ m i) (hb : ∀ i, 0 ≤ 3*l i+2*m i)
    {u w f : E → ℝ} (hu : stiffness l m v B *ᵥ u = f)
    (hw : stiffness l m v B *ᵥ w = f) (i : I) :
    vm2 (hooke (l i) (m i) (B i *ᵥ u)) = vm2 (hooke (l i) (m i) (B i *ᵥ w)) := by
  have e : (∑ j, v j * density (l j) (m j) (B j *ᵥ (u-w))) = 0 := by
    rw [← assembly_work, a, mulVec_sub, hu, hw, sub_self, dotProduct_zero]
  have hsum := Finset.single_le_sum (s := Finset.univ)
    (f := fun j => v j * density (l j) (m j) (B j *ᵥ (u-w)))
    (fun j _ => mul_nonneg (hv j).le (density_nn (hm j) (hb j) _)) (Finset.mem_univ i)
  rw [e] at hsum
  have hd : density (l i) (m i) (B i *ᵥ (u-w)) ≤ 0 :=
    nonpos_of_mul_nonpos_right hsum (hv i)
  have stress := (isotropic_energy _ _ (hm i) (hb i) _).trans
    (mul_nonpos_of_nonneg_of_nonpos (mul_nonneg (by norm_num : (0:ℝ) ≤ 3) (hm i)) hd)
  let s := fun x => hooke (l i) (m i) (B i *ᵥ x)
  have sub : hooke (l i) (m i) (B i *ᵥ (u-w)) = s u - s w := by
    simp only [s, ← apply_material, mulVec_sub]
  rw [sub] at stress
  have h := (vm_change (s u) (s w)).trans stress
  have heq : Real.sqrt (vm2 (s u)) = Real.sqrt (vm2 (s w)) := by nlinarith only [h]
  have hnn (t : S) : 0 ≤ vm2 t := by unfold vm2; positivity
  exact (Real.sqrt_inj (hnn (s u)) (hnn (s w))).mp heq

end LocalEdit.Singular

