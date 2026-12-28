module

public import LocalEdit.Energy
import Mathlib.Tactic.FieldSimp
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.Ring

/-! Mathematical model of the fixed-point operators. These identities use
arbitrary integers. The implementation must reject every failed narrowing.
The word-range estimates are in the Arithmetic module. -/
@[expose] public section
open Matrix
namespace LocalEdit.Interval

structure Box where
  lo : ℤ
  hi : ℤ

def Box.holds (a : Box) (p : ℕ) (x : ℝ) : Prop :=
  a.lo ≤ (2:ℝ)^p*x ∧ (2:ℝ)^p*x ≤ a.hi

def plus (a b : Box) : Box := ⟨a.lo+b.lo,a.hi+b.hi⟩
def minus (a b : Box) : Box := ⟨a.lo-b.hi,a.hi-b.lo⟩
def meet (a b : Box) : Box := ⟨max a.lo b.lo, min a.hi b.hi⟩

def times (p : ℕ) (a b : Box) : Box :=
  let m := min (min (a.lo*b.lo) (a.lo*b.hi)) (min (a.hi*b.lo) (a.hi*b.hi))
  let M := max (max (a.lo*b.lo) (a.lo*b.hi)) (max (a.hi*b.lo) (a.hi*b.hi))
  ⟨m >>> p, -((-M) >>> p)⟩

def ratio (p : ℕ) (n d : ℤ) : Box :=
  let z := n*2^p
  let q := z.tdiv d
  let r := z.tmod d
  ⟨q - (if r < 0 then 1 else 0), q + (if 0 < r then 1 else 0)⟩

def over (p : ℕ) (a b : Box) : Box :=
  ⟨(ratio p a.lo (if a.lo < 0 then b.lo else b.hi)).lo,
    (ratio p a.hi (if a.hi < 0 then b.hi else b.lo)).hi⟩

variable {p : ℕ} {x y : ℝ} {a b : Box}

theorem plus_correct (hx : a.holds p x) (hy : b.holds p y) : (plus a b).holds p (x+y) := by
  simp only [Box.holds,plus,Int.cast_add,mul_add]
  exact ⟨add_le_add hx.1 hy.1,add_le_add hx.2 hy.2⟩

theorem minus_correct (hx : a.holds p x) (hy : b.holds p y) :
    (minus a b).holds p (x-y) := by
  simp only [Box.holds,minus,Int.cast_sub,mul_sub]
  exact ⟨sub_le_sub hx.1 hy.2,sub_le_sub hx.2 hy.1⟩

theorem meet_correct (ha : a.holds p x) (hb : b.holds p x) : (meet a b).holds p x := by
  simp only [Box.holds,meet,Int.cast_max, Int.cast_min]
  exact ⟨max_le ha.1 hb.1,le_min ha.2 hb.2⟩

theorem narrow {l h u v s t : ℝ} (hl : l ≤ s) (hh : s ≤ h)
    (hu : u ≤ l*t ∧ l*t ≤ v) (hv : u ≤ h*t ∧ h*t ≤ v) : u ≤ s*t ∧ s*t ≤ v := by
  rcases le_total 0 t with ht|ht
  · exact ⟨hu.1.trans (mul_le_mul_of_nonneg_right hl ht),
      (mul_le_mul_of_nonneg_right hh ht).trans hv.2⟩
  · exact ⟨hv.1.trans (mul_le_mul_of_nonpos_right hh ht),
      (mul_le_mul_of_nonpos_right hl ht).trans hu.2⟩

theorem corners {l h u v s t : ℝ} (hs : l ≤ s ∧ s ≤ h) (ht : u ≤ t ∧ t ≤ v) :
    min (min (l*u) (l*v)) (min (h*u) (h*v)) ≤ s*t ∧
      s*t ≤ max (max (l*u) (l*v)) (max (h*u) (h*v)) := by
  apply narrow hs.1 hs.2
  · rw [mul_comm l t]
    apply narrow ht.1 ht.2
    · rw [mul_comm u l]
      exact ⟨min_le_of_left_le (min_le_left _ _),le_max_of_le_left (le_max_left _ _)⟩
    · rw [mul_comm v l]
      exact ⟨min_le_of_left_le (min_le_right _ _),le_max_of_le_left (le_max_right _ _)⟩
  · rw [mul_comm h t]
    apply narrow ht.1 ht.2
    · rw [mul_comm u h]
      exact ⟨min_le_of_right_le (min_le_left _ _),le_max_of_le_right (le_max_left _ _)⟩
    · rw [mul_comm v h]
      exact ⟨min_le_of_right_le (min_le_right _ _),le_max_of_le_right (le_max_right _ _)⟩

theorem shift_lower (p : ℕ) (m : ℤ) :
    ((m >>> p : ℤ) : ℝ) * 2^p ≤ (m : ℝ) := by
  rw [Int.shiftRight_eq_div_pow]
  have h := Int.ediv_mul_le m (by positivity : (↑(2^p : ℕ) : ℤ) ≠ 0)
  simpa only [Int.cast_mul, Int.cast_natCast, Nat.cast_pow,Nat.cast_ofNat, Int.cast_pow, Int.cast_ofNat] using
    (Int.cast_le (R := ℝ)).mpr h

theorem shift_upper (p : ℕ) (m : ℤ) :
    (m : ℝ) ≤ ((-((-m) >>> p) : ℤ) : ℝ) * 2^p := by
  have h := shift_lower p (-m)
  rw [Int.cast_neg] at h ⊢
  linarith only [h]

theorem times_correct (hx : a.holds p x) (hy : b.holds p y) :
    (times p a b).holds p (x*y) := by
  let m := min (min (a.lo*b.lo) (a.lo*b.hi)) (min (a.hi*b.lo) (a.hi*b.hi))
  let M := max (max (a.lo*b.lo) (a.lo*b.hi)) (max (a.hi*b.lo) (a.hi*b.hi))
  have lowhi : (m:ℝ) ≤ (2^p*x)*(2^p*y) ∧ (2^p*x)*(2^p*y) ≤ (M:ℝ) := by
    simp only [m,M,Int.cast_min,Int.cast_max,Int.cast_mul]
    exact corners hx hy
  have h := show (2:ℝ)^p > 0 by positivity
  have eq : ((2:ℝ)^p*x)*(2^p*y) = 2^p*(x*y)*2^p := by ring
  rw [eq] at lowhi
  exact ⟨(mul_le_mul_iff_left₀ h).mp ((shift_lower p m).trans lowhi.1),
    (mul_le_mul_iff_left₀ h).mp (lowhi.2.trans (shift_upper p M))⟩

theorem truncation (z d : ℤ) (hd : 0 < d) :
    (z.tdiv d - (if z.tmod d < 0 then 1 else 0))*d ≤ z ∧
      z ≤ (z.tdiv d + (if 0 < z.tmod d then 1 else 0))*d := by
  have eq := Int.tdiv_mul_add_tmod z d
  have lo := Int.lt_tmod_of_pos z hd
  have hi := Int.tmod_lt_of_pos z hd
  rw [sub_mul, add_mul]
  split_ifs <;> simp only [one_mul,zero_mul] <;> omega

theorem ratio_correct (p : ℕ) (n d : ℤ) (hd : 0 < d) :
    (ratio p n d).holds p ((n:ℝ)/d) := by
  have h := truncation (n*2^p) d hd
  have hr : (0:ℝ) < d := Int.cast_pos.mpr hd
  rw [Box.holds, ← mul_div_assoc, mul_comm ((2:ℝ)^p),le_div_iff₀ hr,div_le_iff₀ hr]
  have ee : (↑(n*2^p : ℤ) : ℝ) = (n:ℝ)*2^p := by push_cast; rfl
  rw [← ee]
  exact ⟨by rw [← Int.cast_mul]; exact Int.cast_le.mpr h.1,
    by rw [← Int.cast_mul]; exact Int.cast_le.mpr h.2⟩

theorem denominator {l h u v s t : ℝ} (hs : l ≤ s ∧ s ≤ h) (ht : u ≤ t ∧ t ≤ v)
    (hu : 0 < u) : l/(if l < 0 then u else v) ≤ s/t ∧
      s/t ≤ h/(if h < 0 then v else u) := by
  have hp := hu.trans_le ht.1
  have hv := hp.trans_le ht.2
  constructor
  · refine le_trans ?_ (div_le_div_of_nonneg_right hs.1 hp.le)
    split
    · rw [div_le_div_iff₀ hu hp]
      exact mul_le_mul_of_nonpos_left ht.1 (by linarith)
    · exact div_le_div_of_nonneg_left (by linarith) hp ht.2
  · refine (div_le_div_of_nonneg_right hs.2 hp.le).trans ?_
    split
    · rw [div_le_div_iff₀ hp hv]
      exact mul_le_mul_of_nonpos_left ht.2 (by linarith)
    · exact div_le_div_of_nonneg_left (by linarith) hu ht.1

theorem over_correct (hx : a.holds p x) (hy : b.holds p y) (hd : 0 < b.lo) :
    (over p a b).holds p (x/y) := by
  have hc : (0:ℝ)<b.lo := Int.cast_pos.mpr hd
  have hd' : 0 < b.hi := Int.cast_pos.mp (hc.trans_le (hy.1.trans hy.2))
  have hf := denominator hx hy hc
  rw [mul_div_mul_left _ _ (by positivity : (2:ℝ)^p ≠ 0)] at hf
  have lo := (ratio_correct p a.lo (if a.lo < 0 then b.lo else b.hi) (by split <;> assumption)).1
  have hi := (ratio_correct p a.hi (if a.hi < 0 then b.hi else b.lo) (by split <;> assumption)).2
  simp only [Int.cast_ite, Int.cast_lt_zero] at lo hi hf
  exact ⟨lo.trans (mul_le_mul_of_nonneg_left hf.1 (by positivity)),
    (mul_le_mul_of_nonneg_left hf.2 (by positivity)).trans hi⟩

variable {N : Type*} [Fintype N]

/-- A second validated solve can intersect the first enclosure. A trial
midpoint need have no accuracy property at all. -/
theorem refinement {K : Matrix N N ℝ} (hK : K.PosDef) (x m d f : N → ℝ)
    (solution : K *ᵥ x = f) (correction : K *ᵥ d = f - K *ᵥ m)
    (l r : N → Box) (hl : ∀ i, (l i).holds p (x i))
    (hr : ∀ i, (r i).holds p (m i + d i)) (i : N) :
    (meet (l i) (r i)).holds p (x i) := by
  have h : x = m+d := hK.mulVec_injective (by rw [solution,mulVec_add,correction]; abel)
  refine meet_correct (hl i) ?_
  rw [h]
  exact hr i

end LocalEdit.Interval

