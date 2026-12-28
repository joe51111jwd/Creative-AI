module

public import LocalEdit.Stress
import Mathlib.Tactic.NormNum
import Mathlib.Tactic.Ring

/-!
Exact arithmetic replay. An input consists of rational endpoints and three
rational reference values plus a rational *fourth power* for the fourth output.
Integer comparisons suffice. No conversion to a machine float is involved.
-/
@[expose] public section

namespace LocalEdit.Replay

structure Fraction where
  p : Int
  q : Int

noncomputable def Fraction.value (r : Fraction) : ℝ := (r.p : ℝ) / (r.q : ℝ)

def Fraction.le (a b : Fraction) : Bool :=
  decide (0 < a.q ∧ 0 < b.q ∧ a.p * b.q ≤ b.p * a.q)

def Fraction.pow4 (a : Fraction) : Fraction := ⟨a.p^4, a.q^4⟩

theorem Fraction.le_sound {a b : Fraction} (h : a.le b) : a.value ≤ b.value := by
  obtain ⟨hq,hq',hc⟩ := of_decide_eq_true h
  apply (div_le_div_iff₀ (by exact_mod_cast hq : (0 : ℝ) < a.q)
    (by exact_mod_cast hq' : (0 : ℝ) < b.q)).mpr
  exact_mod_cast hc

theorem Fraction.pow4_value (a : Fraction) : a.pow4.value = a.value ^ 4 := by
  simp [pow4, value, div_pow]

structure Test where
  lo : Fraction
  y : Fraction
  hi : Fraction

def linear (x : Test) : Bool := x.lo.le x.y && x.y.le x.hi

def peakTest (x : Test) : Bool :=
  decide (0 < x.lo.q ∧ 0 < x.hi.q ∧ 0 ≤ x.y.p ∧ 0 ≤ x.hi.p) &&
    (decide (x.lo.p ≤ 0) || x.lo.pow4.le x.y) && x.y.le x.hi.pow4

theorem linear_correct {x : Test} (h : linear x) :
    x.lo.value ≤ x.y.value ∧ x.y.value ≤ x.hi.value := by
  rw [linear, Bool.and_eq_true] at h
  exact ⟨Fraction.le_sound h.1, Fraction.le_sound h.2⟩

theorem peak_correct {x : Test} (h : peakTest x) :
    x.lo.value ≤ peak x.y.value ∧ peak x.y.value ≤ x.hi.value := by
  simp only [peakTest, Bool.and_eq_true, Bool.or_eq_true, decide_eq_true_eq] at h
  obtain ⟨⟨⟨hl,hu,hp,hq⟩,lower⟩, upper⟩ := h
  have hden : 0 < x.y.q := (of_decide_eq_true upper).1
  have hy : 0 ≤ x.y.value := div_nonneg (by exact_mod_cast hp) (by exact_mod_cast hden.le)
  have hhi : 0 ≤ x.hi.value := div_nonneg (by exact_mod_cast hq) (by exact_mod_cast hu.le)
  have hn : 0 ≤ peak x.y.value := Real.sqrt_nonneg _
  have id : peak x.y.value ^ 4 = x.y.value := by
    rw [show (4 : ℕ) = 2 * 2 from rfl, pow_mul, peak, Real.sq_sqrt (Real.sqrt_nonneg _),
      Real.sq_sqrt hy]
  constructor
  · rcases lower with low | check
    · exact le_trans (div_nonpos_of_nonpos_of_nonneg
        (by exact_mod_cast low) (by exact_mod_cast hl.le)) hn
    by_cases hpos : 0 ≤ x.lo.value
    · apply (pow_le_pow_iff_left₀ hpos hn (by decide : (4:ℕ) ≠ 0)).mp
      rw [id, ← Fraction.pow4_value]
      exact Fraction.le_sound check
    · exact (not_le.mp hpos).le.trans hn
  · apply (pow_le_pow_iff_left₀ hn hhi (by decide : (4:ℕ) ≠ 0)).mp
    rw [id, ← Fraction.pow4_value]
    exact Fraction.le_sound upper

structure Row where
  compliance : Test
  tip : Test
  mid : Test
  moment : Test

def check (r : Row) : Bool :=
  linear r.compliance && linear r.tip && linear r.mid && peakTest r.moment

def Encases (x : Test) (v : ℝ) : Prop := x.lo.value ≤ v ∧ v ≤ x.hi.value

def Valid (r : Row) : Prop :=
  Encases r.compliance r.compliance.y.value ∧ Encases r.tip r.tip.y.value ∧
  Encases r.mid r.mid.y.value ∧ Encases r.moment (peak r.moment.y.value)

theorem check_sound {r : Row} (h : check r) : Valid r := by
  simp only [check, Bool.and_eq_true] at h
  obtain ⟨⟨⟨a,b⟩,c⟩,d⟩ := h
  exact ⟨linear_correct a, linear_correct b, linear_correct c, peak_correct d⟩

theorem batch_sound {rows : List Row} (h : rows.all check = true) : ∀ r ∈ rows, Valid r :=
  fun r hr => check_sound (List.all_eq_true.mp h r hr)

end LocalEdit.Replay

