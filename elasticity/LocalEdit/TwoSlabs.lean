module

public import LocalEdit.Pressure
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.Ring
import Mathlib.Tactic.FieldSimp

/-!
Hydrostatic stresses need not be small relative to the von Mises stress.
Two adjacent slabs, a narrow one and its thicker neighbor, transmit the same
force. In a continuous piecewise affine displacement this forces a large
deviator *somewhere*, even if each interior vertex has all components free.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Pressure

/-- Face-compatible cells, with two integrated axial virtual work tests.
Volumes times six are h,h,h and h,h,3-2h. -/
structure Slabs (lam mu h : ℝ) (s : Fin 6 → Tensor) : Prop where
  hpos : 0 < h
  hsmall : h ≤ 1
  narrow : h * (s 0 2 + s 1 2 + s 2 2) = -6
  thick : h*s 3 2 + h*s 4 2 + (3-2*h)*s 5 2 = -6
  f01 : Face lam mu (s 0) (s 1)
  f12 : Face lam mu (s 1) (s 2)
  f23 : Face lam mu (s 2) (s 3)
  f34 : Face lam mu (s 3) (s 4)
  f45 : Face lam mu (s 4) (s 5)

variable {lam mu h M : ℝ} {s : Fin 6 → Tensor}

/-- A bound that holds for the maximum as well as the smooth aggregate. -/
theorem stress_gap (g : Slabs lam mu h s) (hmu : 0 < mu) (hb : 0 ≤ 3*lam+2*mu)
    (hm : 0 ≤ M) (hs : ∀ i, vm2 (s i) ≤ M^2) :
    6/h - 6 ≤ ((12-3*h)*((3*lam+2*mu)/(3*mu))+4) * M := by
  have h3 : 0 ≤ 3-h := by linarith only [g.hsmall]
  have h5 : 0 ≤ 3-2*h := by linarith only [g.hsmall]
  have h0 := g.hpos.le
  have j01 := jump hmu hb hm (hs 0) (hs 1) g.f01
  have j12 := jump hmu hb hm (hs 1) (hs 2) g.f12
  have j23 := jump hmu hb hm (hs 2) (hs 3) g.f23
  have j34 := mul_le_mul_of_nonneg_left (jump hmu hb hm (hs 3) (hs 4) g.f34) h3
  have j45 := mul_le_mul_of_nonneg_left (jump hmu hb hm (hs 4) (hs 5) g.f45) h5
  have hp : h*p (s 3) + h*p (s 4) + (3-2*h)*p (s 5) - (p (s 0)+p (s 1)+p (s 2))
      ≤ (12-3*h)*((3*lam+2*mu)/(3*mu))*M := by
    linarith only [j01,j12,j23,j34,j45]
  have lo : p (s 0)+p (s 1)+p (s 2) ≤ - (6/h) + 2*M := by
    have w : 6/h = -(s 0 2 + s 1 2 + s 2 2) := by
      rw [div_eq_iff g.hpos.ne']
      linarith only [g.narrow]
    rw [w]
    linarith only [(axial hm (hs 0)).1,(axial hm (hs 1)).1,(axial hm (hs 2)).1]
  have hi : -6-2*M ≤ h*p (s 3) + h*p (s 4) + (3-2*h)*p (s 5) := by
    linarith only [g.thick,mul_le_mul_of_nonneg_left (axial hm (hs 3)).2 h0,
      mul_le_mul_of_nonneg_left (axial hm (hs 4)).2 h0,
      mul_le_mul_of_nonneg_left (axial hm (hs 5)).2 h5]
  linarith only [lo,hi,hp]

theorem positive_lambda (g : Slabs 2 2 h s) (hm : 0 ≤ M) (hs : ∀ i, vm2 (s i) ≤ M^2) :
    (1-h)/(4*h) ≤ M := by
  have he := stress_gap g (by norm_num) (by norm_num) hm hs
  have hh := g.hpos
  have ht : 6/h - 6 ≤ 24*M := by linarith only [he,mul_nonneg hh.le hm]
  field_simp at ht ⊢
  linarith only [ht]

theorem zero_lambda (g : Slabs 0 3 h s) (hm : 0 ≤ M) (hs : ∀ i, vm2 (s i) ≤ M^2) :
    (1-h)/(2*h) ≤ M := by
  have he := stress_gap g (by norm_num) (by norm_num) hm hs
  have hh := g.hpos
  have ht : 6/h - 6 ≤ 12*M := by linarith only [he,mul_nonneg hh.le hm]
  field_simp at ht ⊢
  linarith only [ht]

/-- The remainder may include the regularization, all other elements, or both. -/
theorem smooth_lower (g : Slabs 0 3 h s) {r : ℝ} (hr : 0 ≤ r) :
    (1-h)/(2*h) ≤ peak (r + ∑ i, vm2 (s i)^2) := by
  refine zero_lambda g (Real.sqrt_nonneg _) ?_
  intro i
  have hi : vm2 (s i)^2 ≤ ∑ j, vm2 (s j)^2 :=
    Finset.single_le_sum (f:=fun j => vm2 (s j)^2) (fun j _ => sq_nonneg _)
      (Finset.mem_univ i)
  rw [peak,Real.sq_sqrt (Real.sqrt_nonneg _)]
  exact (le_abs_self _).trans (by
    rw [← Real.sqrt_sq_eq_abs]
    exact Real.sqrt_le_sqrt (hi.trans (le_add_of_nonneg_left hr)))

end LocalEdit.Pressure
