module

public import LocalEdit.Packed
import Mathlib.Tactic.Ring

/-! Combining products with a common sorted four-index key. After grouping,
a degree-four polynomial in 13 homogeneous variables has only 1820 slots.
The two compare/exchanges match the inner loop for lexicographic pair order. -/
@[expose] public section
noncomputable section
open Matrix
namespace LocalEdit.Quartic
open Packed

variable {A K E T : Type*} [Fintype A] [Fintype K] [Fintype E] [Fintype T]

def grouped [DecidableEq K] (key : A → K) (c : A → ℝ) (j : K) :=
  ∑ i : {i : A // key i = j}, c i

omit [Fintype K] in
theorem group_one [DecidableEq K] (key : A → K) (c : A → ℝ) (v : K → ℝ) (j : K) :
    grouped key c j * v j =
      ∑ i : {i : A // key i = j}, c i * v (key i) := by
  rw [grouped, Finset.sum_mul]
  exact Finset.sum_congr rfl fun i _ => by rw [i.property]

theorem grouping [DecidableEq K] (key : A → K) (c : A → ℝ) (v : K → ℝ) :
    ∑ j, grouped key c j * v j = ∑ i, c i * v (key i) := by
  simp_rw [group_one]
  exact Fintype.sum_fiberwise key (fun i => c i * v (key i))

/-- Centre the displacement at any convenient known trace vector. -/
def shift (r : Option T → ℝ) (c : T → ℝ) : Option T → ℝ :=
  affineRow (r ⬝ᵥ augment c) (fun i => r (some i))

theorem recenter (r : Option T → ℝ) (c x : T → ℝ) :
    shift r c ⬝ᵥ augment (x-c) = r ⬝ᵥ augment x := by
  rw [shift, affine_evaluation]
  simp only [dotProduct,Fintype.sum_option,augment,Pi.sub_apply,mul_sub,Finset.sum_sub_distrib]
  ring

variable {J : Type*} [LinearOrder J]

abbrev Quad (J : Type*) := J × J × J × J

def merge (a b c d : J) : Quad J :=
  (a,min b c,min (max b c) d,max (max b c) d)

def mon (z : J → ℝ) (q : Quad J) := z q.1 * z q.2.1 * z q.2.2.1 * z q.2.2.2

def ordered (q : Quad J) : Prop := q.1 ≤ q.2.1 ∧ q.2.1 ≤ q.2.2.1 ∧ q.2.2.1 ≤ q.2.2.2

theorem merge_sorted {a b c d : J} (h : a ≤ b) (k : c ≤ d) (m : a ≤ c) :
    ordered (merge a b c d) := by
  refine ⟨le_min h m, le_min ?_ ((min_le_right b c).trans k), min_le_max⟩
  exact min_le_max

theorem rearrange (z : J → ℝ) (a b : J) :
    z (min a b) * z (max a b) = z a * z b := by
  rcases le_total a b with h|h
  · rw [min_eq_left h,max_eq_right h]
  · rw [min_eq_right h,max_eq_left h,mul_comm]

theorem merge_correct (z : J → ℝ) (a b c d : J) :
    mon z (merge a b c d) = (z a * z b) * (z c * z d) := by
  simp only [merge,mon]
  rw [mul_assoc _ (z (min (max b c) d)), rearrange, ← mul_assoc, mul_assoc (z a) (z (min b c)),
      rearrange]
  ring

def key (p : Upper J × Upper J) : Quad J :=
  let a := p.1.val.1
  let b := p.1.val.2
  let c := p.2.val.1
  let d := p.2.val.2
  if a ≤ c then merge a b c d else merge c d a b

theorem sorted (p : Upper J × Upper J) : ordered (key p) := by
  unfold key
  dsimp only
  split
  · exact merge_sorted p.1.property p.2.property ‹_›
  · exact merge_sorted p.2.property p.1.property (le_of_not_ge ‹_›)

theorem key_correct (z : J → ℝ) (p : Upper J × Upper J) :
    mon z (key p) = mono z p.1 * mono z p.2 := by
  unfold key
  dsimp only
  split
  · exact merge_correct z _ _ _ _
  · rw [merge_correct, mul_comm]
    rfl

variable [Fintype J]

def coeff4 (M : E → Matrix (Fin 6) J ℝ) :=
  let H := (table M)ᵀ * table M
  grouped key (fun p => H p.1 p.2)

theorem contract (M : E → Matrix (Fin 6) J ℝ) (z : J → ℝ) :
    ∑ q, coeff4 M q * mon z q = ∑ i, vm2 (M i *ᵥ z)^2 := by
  rw [coeff4, grouping, ← packed_gram, Fintype.sum_prod_type]
  simp only [dotProduct,mulVec]
  apply Finset.sum_congr rfl
  intro u _
  rw [Finset.mul_sum]
  apply Finset.sum_congr rfl
  intro v _
  rw [key_correct]
  ring

theorem no_slots (M : E → Matrix (Fin 6) J ℝ) (q : Quad J) (h : ¬ordered q) :
    coeff4 M q = 0 := by
  apply Finset.sum_eq_zero
  intro v _
  exact (h (v.property ▸ sorted v.val)).elim

end LocalEdit.Quartic

