module

public import LocalEdit.Witness
public import LocalEdit.ReadData

/-! Share a full sparse field proof between several independent enclosures.
The inner box can be their coordinatewise intersection. Lean checks that
the claimed boxes really contain it, without trusting this choice. -/
@[expose] public section
namespace LocalEdit.Witness
open Replay

def widens (a b : Test) : Bool := b.lo.le a.lo && a.hi.le b.hi

def outer (a b : Row) : Bool :=
  widens a.compliance b.compliance && widens a.tip b.tip &&
  widens a.mid b.mid && widens a.moment b.moment

theorem widen {a b : Test} {x : ℝ} (h : widens a b) (inside : Encases a x) : Encases b x := by
  rw [widens, Bool.and_eq_true] at h
  exact ⟨(Fraction.le_sound h.1).trans inside.1, inside.2.trans (Fraction.le_sound h.2)⟩

theorem nested {f : Field} {a b : Row} (ha : Certified f a) (h : outer a b) :
    Certified f b := by
  simp only [outer,Bool.and_eq_true] at h
  obtain ⟨⟨⟨hc,ht⟩,hm⟩,hs⟩ := h
  obtain ⟨eq,c,t,m,s⟩ := ha
  exact ⟨eq,widen hc c,widen ht t,widen hm m,widen hs s⟩

theorem many {f : Field} {a : Row} {variants : List Row} (ha : Certified f a)
    (h : variants.all (outer a)) : ∀ b ∈ variants, Certified f b :=
  fun b hb => nested ha (List.all_eq_true.mp h b hb)

end LocalEdit.Witness

