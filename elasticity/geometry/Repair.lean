module

public import Diagonal
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.NormNum
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Positivity

/-!
Simultaneous bounds for a unit-cube grid with at most one loss per cube.
The intact field and one upper weight per free coordinate suffice.
-/

@[expose] public section
noncomputable section
namespace BeamCert.Grid
open LocalEdit Matrix Response

variable (g : Grid)

def whole : g.Mask := fun _ => none

theorem compare (m : g.Mask) (v : g.Field) :
    a (g.K g.whole) v v ≤ 11 * a (g.K m) v v := by
  rw [g.assembly,g.assembly,Finset.mul_sum]
  exact Finset.sum_le_sum fun c _ => cost_le (m c) (g.localVec v c)

open Elasticity

theorem sample18 (m : g.Mask) (u w : g.Field) :
    ∑ i, (g.samples m u i - g.samples m w i)^2 ≤
      18 * a (g.K m) (u-w) (u-w) := by
  rw [Fintype.sum_option, K,assembly_work,Finset.mul_sum]
  simp only [samples, ResidualField.samples,values,sub_self,ne_eq,OfNat.ofNat_ne_zero,
    not_false_eq_true,zero_pow,zero_add]
  apply Finset.sum_le_sum
  intro i _
  refine (vm_change _ _).trans ?_
  rw [← apply_material,← apply_material,← mulVec_sub,← mulVec_sub,apply_material,← mul_assoc]
  exact (isotropic_energy _ _ (by norm_num : (0:ℝ) ≤ 1)
      (by norm_num : (0:ℝ) ≤ 3*1+2*1) _).trans_eq (by ring)

def Simultaneous (m : g.Mask) (f t w : g.Field) : Prop :=
  let u := g.solution m f
  let r := f - g.K m *ᵥ w
  let η := weighted t r
  let L := f ⬝ᵥ w + w ⬝ᵥ r
  let S := fun z => four (g.samples m z)
  L ≤ f ⬝ᵥ u ∧ f ⬝ᵥ u ≤ L + 11 * η^2 ∧
  (∀ i, |u i - w i| ≤ 11 * t i * η) ∧
  (∀ b, |b ⬝ᵥ u - b ⬝ᵥ w| ≤ 11 * weighted t b * η) ∧
  S w - 15 * η ≤ S u ∧ S u ≤ S w + 15 * η

theorem from_diagonal {t : g.Field} (cert : Diagonal (g.K g.whole) t)
    (m : g.Mask) (f w : g.Field) : g.Simultaneous m f t w := by
  let u := g.solution m f
  let r := f - g.K m *ᵥ w
  let η := weighted t r
  have hn : 0 ≤ η := weighted_nn cert.nn _
  have eq : g.K m *ᵥ (u-w) = r := by rw [mulVec_sub,g.solves]
  have pos : (0:ℝ) ≤ 11 := by norm_num
  have comp := g.compare m
  have hw := Response.work cert (g.psd m) pos comp (g.solves m f) w
  have he : a (g.K m) (u-w) (u-w) ≤ 11 * η^2 :=
    Response.error cert (g.psd m) pos comp eq
  have hs := four_enclosure (g.samples m u) (g.samples m w) (18*(11*η^2))
    ((g.sample18 m u w).trans (mul_le_mul_of_nonneg_left he (by norm_num)))
  have size : Real.sqrt (18*(11*η^2)) ≤ 15 * η := by
    apply Real.sqrt_le_iff.mpr
    exact ⟨by positivity,by nlinarith [sq_nonneg η]⟩
  have L : f ⬝ᵥ w + w ⬝ᵥ r = 2 * (f ⬝ᵥ w) - a (g.K m) w w := by
    unfold r a
    rw [dotProduct_sub,dotProduct_comm w f]
    ring
  refine ⟨L.trans_le hw.1, hw.2.trans_eq (congrArg (· + 11 * η^2) L.symm), ?_, ?_, ?_, ?_⟩
  · exact fun i => point cert (g.psd m) pos comp eq i
  · intro b
    rw [← dotProduct_sub]
    exact observable cert (g.psd m) pos comp eq b
  · exact (sub_le_sub_left size _).trans hs.1
  · exact hs.2.trans (add_le_add_right size _)

/-- With an exact intact solution the residual needs only the change
of stiffness. A force increment can be added separately. -/
theorem sparse (m : g.Mask) (f d : g.Field) :
    f + d - g.K m *ᵥ g.solution g.whole f =
      d + (g.K g.whole - g.K m) *ᵥ g.solution g.whole f := by
  rw [sub_mulVec, g.solves, add_comm f, add_sub_assoc]

end BeamCert.Grid
