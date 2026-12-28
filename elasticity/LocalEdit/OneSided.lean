module

public import LocalEdit.Batch

/-! Allow either endpoint to be absent without representing infinity by a
large finite sentinel. Reuse one exact sparse equilibrium proof across the
patches. Existence of the supplied inner box is sufficient for verification. -/
@[expose] public section

namespace LocalEdit.OneSided
open Replay Witness

structure Range where
  lo : Option Fraction
  hi : Option Fraction

structure Box where
  compliance : Range
  tip : Range
  mid : Range
  stress : Range

def Range.wider (b : Range) (a : Test) : Bool :=
  b.lo.all (fun r => r.le a.lo) && b.hi.all (fun r => a.hi.le r)

def Range.contains (b : Range) (v : ℝ) : Prop :=
  (∀ r, b.lo = some r → r.value ≤ v) ∧ (∀ r, b.hi = some r → v ≤ r.value)

theorem lift {a : Test} {b : Range} {v : ℝ} (h : b.wider a) (h₀ : Encases a v) :
    b.contains v := by
  obtain ⟨hl,hh⟩ := Bool.and_eq_true _ _ |>.mp h
  constructor
  · intro z hz
    rw [hz] at hl
    exact (Fraction.le_sound (show z.le a.lo from hl)).trans h₀.1
  · intro z hz
    rw [hz] at hh
    exact h₀.2.trans (Fraction.le_sound (show a.hi.le z from hh))

def valid (f : Field) (b : Box) : Prop :=
  balanced f ∧
  b.compliance.contains (applyRow (displacement f) (loadWork f) / f.kScale) ∧
  b.tip.contains (displacement f f.tip) ∧ b.mid.contains (displacement f f.mid) ∧
  b.stress.contains (fullPeak f)

def covered (a : Row) (b : Box) : Bool :=
  b.compliance.wider a.compliance && b.tip.wider a.tip &&
  b.mid.wider a.mid && b.stress.wider a.moment

theorem checked {f : Field} {a : Row} {l : List Box} (h : Certified f a)
    (hw : l.all (covered a)) : ∀ b ∈ l, valid f b := by
  intro b hb
  have he := List.all_eq_true.mp hw b hb
  simp only [covered,Bool.and_eq_true] at he
  obtain ⟨⟨⟨hc,ht⟩,hm⟩,hs⟩ := he
  obtain ⟨eq,c,t,m,s⟩ := h
  exact ⟨eq,lift hc c,lift ht t,lift hm m,lift hs s⟩

end LocalEdit.OneSided
