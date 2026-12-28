module

public import LocalEdit.ResidualBox
public import LocalEdit.Elasticity
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.FieldSimp
import Mathlib.Tactic.Ring

/-!
A large-system reference may come with the actual trial displacements.
In that case rederive the whole residual, load norm, and four output centers
from the sparse equations and stress operators. Exact solution is unnecessary.
-/
@[expose] public section
namespace LocalEdit.ResidualField
open Witness Replay ResidualBox

def absLoad : List Equation → Int
  | [] => 0
  | r :: rows => |r.load| + absLoad rows

def absResidual (f : Field) : List Equation → Int
  | [] => 0
  | r :: rows => |r.load * f.denom - dot f.x r.lhs| + absResidual f rows

noncomputable def loadOne (f : Field) : List Equation → ℝ
  | [] => 0
  | r :: rows => |(r.load:ℝ)/f.kScale| + loadOne f rows

noncomputable def residualOne (f : Field) : List Equation → ℝ
  | [] => 0
  | r :: rows =>
    |(r.load:ℝ)/f.kScale - applyRow (displacement f) r.lhs / f.kScale| +
      residualOne f rows

theorem load_spec (f : Field) (rows : List Equation) (hk : 0 < f.kScale) :
    loadOne f rows = (absLoad rows:ℝ) / f.kScale := by
  induction rows with
  | nil => simp [loadOne,absLoad]
  | cons r rows ih =>
    have h : 0 < (f.kScale:ℝ) := by exact_mod_cast hk
    rw [loadOne,ih,absLoad,Int.cast_add,add_div,abs_div,abs_of_pos h,Int.cast_abs]

theorem residual_spec (f : Field) (rows : List Equation) (hk : 0 < f.kScale)
    (hd : 0 < f.denom) :
    residualOne f rows = (absResidual f rows:ℝ) / ((f.denom:ℝ) * f.kScale) := by
  induction rows with
  | nil => simp [residualOne,absResidual]
  | cons r rows ih =>
    have h : 0 < (f.denom:ℝ) * f.kScale := by positivity
    have hh : 0 < (f.denom:ℝ) := by exact_mod_cast hd
    rw [residualOne,ih,absResidual,Int.cast_add,add_div,Int.cast_abs,dot_sound,
      Int.cast_sub,Int.cast_mul]
    congr 1
    rw [← abs_of_pos h,← abs_div]
    congr 1
    field_simp

def same (x y : Fraction) : Bool := x.le y && y.le x

theorem same_value {x y : Fraction} (h : same x y) : x.value = y.value := by
  rw [same,Bool.and_eq_true] at h
  exact le_antisymm (Fraction.le_sound h.1) (Fraction.le_sound h.2)

def verified (e : Receipt) (f : Field) : Bool :=
  let r := recompute f e.core
  e.accepted && decide (0 < f.denom ∧ 0 < f.kScale ∧ 0 < f.sScale) &&
  same e.load ⟨absLoad f.system, f.kScale⟩ &&
  same e.residual ⟨absResidual f f.system, f.denom*f.kScale⟩ &&
  same e.core.compliance.y r.compliance.y && same e.core.tip.y r.tip.y &&
  same e.core.mid.y r.mid.y && same e.core.moment.y r.moment.y

def Summary (e : Receipt) (f : Field) : Prop :=
  e.proves ∧ 0 < f.denom ∧ 0 < f.kScale ∧ 0 < f.sScale ∧
  e.load.value = loadOne f f.system ∧ e.residual.value = residualOne f f.system ∧
  e.core.compliance.y.value = applyRow (displacement f) (loadWork f) / f.kScale ∧
  e.core.tip.y.value = displacement f f.tip ∧ e.core.mid.y.value = displacement f f.mid ∧
  peak e.core.moment.y.value = fullPeak f

theorem verified_summary {e : Receipt} {f : Field} (h : verified e f) : Summary e f := by
  simp only [verified,Bool.and_eq_true,decide_eq_true_eq] at h
  obtain ⟨⟨⟨⟨⟨⟨⟨he,⟨hd,hk,hs⟩⟩,hl⟩,hr⟩,hc⟩,hx⟩,hy⟩,hp⟩ := h
  refine ⟨Receipt.sound he,hd,hk,hs,?_,?_,?_,same_value hx,same_value hy,?_⟩
  · rw [load_spec f f.system hk]
    exact same_value hl
  · rw [residual_spec f f.system hk hd,same_value hr]
    simp only [Fraction.value,Int.cast_mul]
  · rw [same_value hc,dot_sound]
    simp only [recompute,Fraction.value,Int.cast_mul]
    ring
  · rw [same_value hp]
    exact fraction_sound f hd hs


open Elasticity Binary64 Matrix

variable {N I : Type*} [Fintype N] [Fintype I]

noncomputable def samples (l m : I → ℝ) (B : I → Matrix (Fin 6) N ℝ) (u : N → ℝ) :=
  values (1/1000) fun i => hooke (l i) (m i) (B i *ᵥ u)

theorem sample_error {l m v : I → ℝ} (hm : ∀ i, 0 ≤ m i)
    (hb : ∀ i, 0 ≤ 3*l i+2*m i) (hv : ∀ i, 3*m i ≤ 625*v i)
    (B : I → Matrix (Fin 6) N ℝ) (u w : N → ℝ) :
    ∑ i, (samples l m B u i - samples l m B w i)^2 ≤
      625 * a (stiffness l m v B) (u-w) (u-w) := by
  rw [Fintype.sum_option,assembly_work,Finset.mul_sum]
  simp only [samples,values,sub_self,ne_eq,OfNat.ofNat_ne_zero,not_false_eq_true,
    zero_pow,zero_add]
  apply Finset.sum_le_sum
  intro i _
  refine (vm_change _ _).trans ?_
  rw [← apply_material,← apply_material,← mulVec_sub,← mulVec_sub,apply_material,← mul_assoc]
  exact (isotropic_energy _ _ (hm i) (hb i) _).trans
    (mul_le_mul_of_nonneg_right (hv i) (density_nn (hm i) (hb i) _))

/-- The sparse-to-matrix interface, geometry and stability remain explicit.
No assumption about the precision of a floating factorization is needed. -/
theorem assembled {e : Receipt} {f : Field} (h : Summary e f)
    {l m v : I → ℝ} (hm : ∀ i, 0 ≤ m i) (hb : ∀ i, 0 ≤ 3*l i+2*m i)
    (hv : ∀ i, 3*m i ≤ 625*v i) (B : I → Matrix (Fin 6) N ℝ)
    (stable : ∀ x i, |x i| ≤ (e.C:ℝ) * Real.sqrt (a (stiffness l m v B) x x))
    (u w F : N → ℝ) (hu : stiffness l m v B *ᵥ u = F) (j k : N)
    (res : residualOne f f.system = ∑ i, |(F - stiffness l m v B *ᵥ w) i|)
    (load : loadOne f f.system = ∑ i, |F i|)
    (hc : applyRow (displacement f) (loadWork f) / f.kScale = F ⬝ᵥ w)
    (hx : displacement f f.tip = w j) (hy : displacement f f.mid = w k)
    (hs : fullPeak f = four (samples l m B w)) :
    let s := four (samples l m B u)
    Receipt.fits e.core (F ⬝ᵥ u) (u j) (u k) s ∧
      ExactDisplay e.display (F ⬝ᵥ u) (u j) (u k) s ∧
      ∀ r ∈ e.variants, Receipt.fits r (F ⬝ᵥ u) (u j) (u k) s := by
  obtain ⟨he,_,_,_,hload,hres,hc',hx',hy',hs'⟩ := h
  have vol : ∀ i, 0 ≤ v i := by
    intro i
    linarith only [hv i,hm i]
  exact Receipt.global_bound he (assembly_psd vol hm hb B) stable u w F hu j k
    _ _ (sample_error hm hb hv B u w) (hres.trans res) (hload.trans load)
    (hc'.trans hc) (hx'.trans hx) (hy'.trans hy) (hs'.trans hs)

end LocalEdit.ResidualField
