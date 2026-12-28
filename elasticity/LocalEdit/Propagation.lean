module

public import LocalEdit.Trial

/-!
An executable certificate of rigidity for sums of strain squares. Bits in
a natural number index the coordinates known to vanish for zero energy.
Drop those columns of every row. A surviving nonzero singleton fixes
one more coordinate. Each sweep is sound even if it proves nothing new.
-/
@[expose] public section
namespace LocalEdit.Trial
open Witness

def Known (x : State) (m : ℕ) := ∀ j, m.testBit j = true → x j = 0

theorem known_zero (x : State) : Known x 0 := by
  intro j h
  simp at h

def dropKnown (m : ℕ) : Sparse → Sparse
  | [] => []
  | (j,c)::r => if m.testBit j then dropKnown m r else (j,c)::dropKnown m r

theorem dropKnown_action {x : State} {m : ℕ} (h : Known x m) (r : Sparse) :
    applyRow x (dropKnown m r) = applyRow x r := by
  induction r with
  | nil => rfl
  | cons p r ih =>
    obtain ⟨j,c⟩ := p
    rw [dropKnown]
    split
    · rename_i hj
      rw [ih, applyRow, h j hj,mul_zero,zero_add]
    · rw [applyRow,ih,applyRow]

def resolve (m : ℕ) : Sparse → ℕ
  | [(j,c)] => if c = 0 then m else m ||| (2^j)
  | _ => m

theorem resolve_sound {x : State} {m : ℕ} {r : Sparse} (h : Known x m)
    (hz : applyRow x r = 0) : Known x (resolve m r) := by
  rcases r with _|⟨⟨j,c⟩,_|⟨p,r⟩⟩
  · exact h
  · rw [resolve]
    split
    · exact h
    · rename_i hc
      have cp : (c:ℝ) ≠ 0 := by exact_mod_cast hc
      simp only [applyRow,add_zero] at hz
      have hx := (mul_eq_zero.mp hz).resolve_left cp
      intro i hi
      simp only [Nat.testBit_or,Nat.testBit_two_pow,Bool.or_eq_true,decide_eq_true_eq] at hi
      rcases hi with g|g
      · exact h _ g
      · rwa [← g]
  · exact h

def sweep : Tree → ℕ → ℕ
  | .empty, m => m
  | .square w s, m => if w=0 then m else resolve m (dropKnown m s)
  | .join a b, m => sweep b (sweep a m)

theorem split_zero {x : State} {a b : Tree} (h : energy x (.join a b) = 0) :
    energy x a = 0 ∧ energy x b = 0 := by
  have ha := energy_nn x a
  have hb := energy_nn x b
  rw [energy] at h
  constructor <;> linarith only [ha,hb,h]

theorem sweep_sound {x : State} {m : ℕ} {t : Tree}
    (h : Known x m) (hz : energy x t = 0) : Known x (sweep t m) := by
  induction t generalizing m with
  | empty => exact h
  | square w s =>
    rw [sweep]
    split
    · exact h
    · rename_i hw
      have hp : (w : ℝ) ≠ 0 := by exact_mod_cast hw
      rw [energy] at hz
      apply resolve_sound h
      rw [dropKnown_action h]
      exact (sq_eq_zero_iff.mp ((mul_eq_zero.mp hz).resolve_left hp))
  | join a b ha hb =>
    obtain ⟨ga,gb⟩ := split_zero hz
    exact hb (ha h ga) gb

/-- Support of a row or a tree lies in the first n coordinates. -/
def inside (n : ℕ) : Sparse → Bool
  | [] => true
  | (j,_)::r => decide (j<n) && inside n r

def inBounds (n : ℕ) : Tree → Bool
  | .empty => true
  | .square _ r => inside n r
  | .join a b => inBounds n a && inBounds n b

end LocalEdit.Trial
