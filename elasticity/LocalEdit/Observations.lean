module

public import LocalEdit.Batch
import Mathlib.Tactic.Ring

/-!
Allow two arbitrary signed linear readings, including interpolated and
multi-point observations. These are checked directly from their coefficients
and a full equilibrium field, independently of the computed local proposal.
-/
@[expose] public section
namespace LocalEdit.Observed
open Witness Replay

structure Rows where
  first : Sparse
  second : Sparse
  denom : Int

def evaluate (f : Field) (l : Sparse) (d : Int) : Fraction :=
  ⟨dot f.x l, f.denom*d⟩

theorem functional (f : Field) (l : Sparse) (d : Int) :
    (evaluate f l d).value = applyRow (displacement f) l / (d:ℝ) := by
  rw [dot_sound]
  simp [evaluate,Fraction.value,div_mul_eq_div_div]

def values (f : Field) (q : Rows) (b : Row) : Row :=
  let work := recompute f b
  { work with
    tip := { b.tip with y := evaluate f q.first q.denom }
    mid := { b.mid with y := evaluate f q.second q.denom } }

def accepted (f : Field) (q : Rows) (b : Row) : Bool :=
  decide (0 < f.denom ∧ 0 < f.kScale ∧ 0 < f.sScale ∧ 0 < q.denom) &&
  f.system.all (fun e => decide (dot f.x e.lhs = e.load * f.denom)) &&
  check (values f q b)

def Confirmed (f : Field) (q : Rows) (b : Row) : Prop :=
  balanced f ∧
  Encases b.compliance (applyRow (displacement f) (loadWork f) / f.kScale) ∧
  Encases b.tip (applyRow (displacement f) q.first / q.denom) ∧
  Encases b.mid (applyRow (displacement f) q.second / q.denom) ∧
  Encases b.moment (fullPeak f)

theorem sound {f : Field} {q : Rows} {b : Row} (h : accepted f q b) :
    Confirmed f q b := by
  simp only [accepted, Bool.and_eq_true, decide_eq_true_eq,List.all_eq_true] at h
  obtain ⟨⟨⟨hd,_,hs,_⟩,hbal⟩,hout⟩ := h
  have hd' : (f.denom : ℝ) ≠ 0 := by positivity
  obtain ⟨hc,ht,hm,hp⟩ := check_sound hout
  refine ⟨?_,?_,?_,?_,?_⟩
  · intro e he
    rw [dot_sound, hbal e he, Int.cast_mul,mul_div_cancel_right₀ _ hd']
  · rw [dot_sound]
    simp [values,recompute, Encases, Fraction.value] at hc
    simpa [Encases, Fraction.value,div_eq_mul_inv,mul_assoc,mul_comm,mul_left_comm] using hc
  · rw [← functional]
    exact ht
  · rw [← functional]
    exact hm
  · rw [← fraction_sound f hd hs]
    exact hp

end LocalEdit.Observed
