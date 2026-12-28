module

public import LocalEdit.RationalChecks
import Mathlib.Tactic.Ring
import Mathlib.Tactic.NormNum
import Mathlib.Tactic.FieldSimp

/-!
Check full sparse equilibrium and all four reported intervals using an integer
witness for a rational displacement field. The supplied nodal equations,
stress operators and output indices are inputs to the proof.
-/
@[expose] public section

namespace LocalEdit.Witness
open Replay

abbrev Sparse := List (Nat × Int)

structure Equation where
  i : Nat
  lhs : Sparse
  load : Int

structure Stress where
  xx : Sparse
  yy : Sparse
  zz : Sparse
  xy : Sparse
  yz : Sparse
  xz : Sparse

structure Field where
  x : Nat → Int
  denom : Int
  kScale : Int
  sScale : Int
  system : List Equation
  elements : List Stress
  tip : Nat
  mid : Nat

def dot (x : Nat → Int) : Sparse → Int
  | [] => 0
  | (j,c) :: tail => c*x j + dot x tail

noncomputable def applyRow (u : Nat → ℝ) : Sparse → ℝ
  | [] => 0
  | (j,c) :: tail => (c : ℝ)*u j + applyRow u tail

noncomputable def displacement (f : Field) (i : Nat) : ℝ := (f.x i : ℝ) / f.denom

theorem dot_sound (f : Field) (r : Sparse) :
    applyRow (displacement f) r = (dot f.x r : ℝ) / f.denom := by
  induction r with
  | nil => simp [applyRow, dot]
  | cons term r ih =>
    rcases term with ⟨j,c⟩
    rw [applyRow, ih, dot, Int.cast_add, Int.cast_mul, displacement]
    ring

def loadWork (f : Field) : Sparse := f.system.map fun r => (r.i, r.load)

noncomputable def balanced (f : Field) : Prop :=
  ∀ r ∈ f.system, applyRow (displacement f) r.lhs / f.kScale = (r.load : ℝ)/f.kScale

noncomputable def strainStress (f : Field) (s : Stress) : Fin 6 → ℝ :=
  let read := fun op => applyRow (displacement f) op / (f.sScale : ℝ)
  ![read s.xx, read s.yy, read s.zz, read s.xy, read s.yz, read s.xz]

/-- Four times the element moment after clearing the fourth power of the scale. -/
def intMoment (f : Field) (s : Stress) : Int :=
  let d := dot f.x
  ((d s.xx - d s.yy)^2 + (d s.yy - d s.zz)^2 + (d s.zz - d s.xx)^2 +
    6*((d s.xy)^2 + (d s.yz)^2 + (d s.xz)^2))^2

def scale4 (f : Field) : Int := 4 * (f.denom*f.sScale)^4

def intSum (f : Field) : List Stress → Int
  | [] => 0
  | s :: tail => intMoment f s + intSum f tail

noncomputable def realSum (f : Field) : List Stress → ℝ
  | [] => 0
  | s :: tail => vm2 (strainStress f s)^2 + realSum f tail

/-- An explicit stress definition with regularizer epsilon = 1/1000. -/
noncomputable def fullPeak (f : Field) :=
  peak ((1:ℝ)/1000^4 + realSum f f.elements)

theorem moment_sound (f : Field) (s : Stress) :
    vm2 (strainStress f s)^2 = (intMoment f s : ℝ) / scale4 f := by
  simp [intMoment, strainStress, dot_sound, scale4, vm2]
  ring

theorem sum_sound (f : Field) (l : List Stress) :
    realSum f l = (intSum f l : ℝ) / scale4 f := by
  induction l with
  | nil => simp [realSum, intSum]
  | cons s l ih =>
    rw [realSum, intSum, moment_sound, ih, Int.cast_add, add_div]

def momentFraction (f : Field) : Fraction :=
  ⟨scale4 f + 1000^4 * intSum f f.elements, 1000^4 * scale4 f⟩

theorem fraction_sound (f : Field) (hd : 0 < f.denom) (hs : 0 < f.sScale) :
    peak (momentFraction f).value = fullPeak f := by
  have hz : (scale4 f : ℝ) ≠ 0 := by
    unfold scale4
    positivity
  unfold fullPeak
  rw [sum_sound]
  congr 1
  simp only [momentFraction, Fraction.value, Int.cast_add, Int.cast_mul, Int.cast_pow,
    Int.cast_ofNat]
  field_simp

/-- r supplies only the endpoints. Every reference value is computed anew. -/
def recompute (f : Field) (r : Row) : Row :=
  ⟨{ r.compliance with y := ⟨dot f.x (loadWork f), f.denom * f.kScale⟩ },
   { r.tip with y := ⟨f.x f.tip, f.denom⟩ },
   { r.mid with y := ⟨f.x f.mid, f.denom⟩ },
   { r.moment with y := momentFraction f }⟩

def verify (f : Field) (r : Row) : Bool :=
  decide (0 < f.denom ∧ 0 < f.kScale ∧ 0 < f.sScale) &&
  f.system.all (fun e => decide (dot f.x e.lhs = e.load * f.denom)) &&
  check (recompute f r)

def Certified (f : Field) (r : Row) : Prop :=
  balanced f ∧
  Encases r.compliance (applyRow (displacement f) (loadWork f) / f.kScale) ∧
  Encases r.tip (displacement f f.tip) ∧ Encases r.mid (displacement f f.mid) ∧
  Encases r.moment (fullPeak f)

theorem verify_sound {f : Field} {r : Row} (h : verify f r) : Certified f r := by
  simp only [verify, Bool.and_eq_true, decide_eq_true_eq, List.all_eq_true] at h
  obtain ⟨⟨⟨hd,_hk,hs⟩,hbal⟩,hout⟩ := h
  have hreal : (f.denom : ℝ) ≠ 0 := by positivity
  obtain ⟨hc,ht,hm,hp⟩ := check_sound hout
  refine ⟨?_, ?_, ht, hm, ?_⟩
  · intro e he
    rw [dot_sound, hbal e he, Int.cast_mul, mul_div_cancel_right₀ _ hreal]
  · rw [dot_sound]
    simp [recompute, Encases, Fraction.value] at hc
    simpa [Encases, Fraction.value, div_eq_mul_inv, mul_assoc, mul_comm, mul_left_comm] using hc
  · rw [← fraction_sound f hd hs]
    exact hp

end LocalEdit.Witness

