module

public import LocalEdit.RationalChecks
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.Ring
import Mathlib.Tactic.FieldSimp

/-!
Optimal outward rounding. A finite binary64 value is an integer mantissa
times 2^(k-1074) with at most 53 bits, k from 0 through 2045. Allowing
leading zeros gives the same set and includes subnormals and zero.
This certificate only proposes endpoint pairs in normal binades with
nonpositive scale exponent. Minimality is against *all* finite values.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Binary64
open Replay

def Rep (x : ℝ) : Prop := ∃ (a : ℤ) (k : ℕ), |a| < 2^53 ∧ k ≤ 2045 ∧
    x = (a:ℝ) * 2^k / 2^1074

structure Gap where
  a : ℤ
  p : ℕ

def left (g : Gap) := (g.a:ℝ) / 2^g.p
def right (g : Gap) := ((g.a:ℝ)+1) / 2^g.p

/-- A test may reject candidates outside the supported binades. -/
def valid (g : Gap) : Prop := g.p ≤ 1074 ∧ |g.a| < 2^53 ∧ |g.a+1| < 2^53 ∧
  (2^52 ≤ g.a ∨ g.a+1 ≤ -2^52)

def test (g : Gap) (t : Test) : Bool :=
  decide (g.p ≤ 1074 ∧ |g.a| < 2^53 ∧ |g.a+1| < 2^53 ∧
     (2^52 ≤ g.a ∨ g.a+1 ≤ -2^52) ∧
     0 < t.lo.q ∧ 0 < t.hi.q ∧
     g.a*t.lo.q < t.lo.p * (2:ℤ)^g.p ∧ t.hi.p*(2:ℤ)^g.p < (g.a+1)*t.hi.q)

theorem rep {a : ℤ} {p : ℕ} (h : |a| < 2^53) (hp : p ≤ 1074) : Rep ((a:ℝ)/2^p) := by
  refine ⟨a,1074-p,h,by omega,?_⟩
  apply (eq_div_iff (by positivity : (2:ℝ)^1074 ≠ 0)).mpr
  have he : (2:ℝ)^1074 = 2^p * 2^(1074-p) := by rw [← pow_add,Nat.add_sub_of_le hp]
  rw [he,← mul_assoc,div_mul_cancel₀ _ (by positivity)]

set_option exponentiation.threshold 1100 in
theorem integer_at_scale {y : ℝ} {p : ℕ} (hy : Rep y)
    (high : 2^52 ≤ |y*2^p|) : ∃ z : ℤ, y * 2^p = (z:ℝ) := by
  obtain ⟨a,k,ha,_,rfl⟩ := hy
  have he : (a:ℝ)*2^k/2^1074*2^p = a*2^(k+p)/2^1074 := by
    rw [pow_add,div_mul_eq_mul_div,mul_assoc]
  rw [he] at high ⊢
  have hk : 1074 ≤ k+p := by
    by_contra! hx
    have e : (2:ℝ)^(k+p+1) ≤ 2^1074 := pow_le_pow_right₀ (by norm_num) hx
    have az : |(a:ℝ)| < 2^53 := by exact_mod_cast ha
    rw [abs_div, abs_mul, abs_of_pos (by positivity : (0:ℝ)<2^(k+p)),
        abs_of_pos (by positivity : (0:ℝ)<2^1074), le_div_iff₀ (by positivity)] at high
    rw [pow_succ] at e
    linarith only [high,mul_lt_mul_of_pos_right az (by positivity : (0:ℝ)<2^(k+p)),e]
  refine ⟨a*2^(k+p-1074),?_⟩
  push_cast
  have eq : (2:ℝ)^(k+p) = 2^(k+p-1074) * 2^1074 := by
    rw [← pow_add, Nat.sub_add_cancel hk]
  rw [eq,← mul_assoc, mul_div_cancel_right₀ _ (by positivity)]

theorem no_middle {g : Gap} (h : valid g) {y : ℝ} (hy : Rep y) :
    ¬ (left g < y ∧ y < right g) := by
  rintro ⟨hl,hr⟩
  have hp : (0:ℝ) < 2^g.p := by positivity
  have h1 := (div_lt_iff₀ hp).mp hl
  have h2 := (lt_div_iff₀ hp).mp hr
  have high : 2^52 ≤ |y * 2^g.p| := by
    rcases h.2.2.2 with a|a
    · have t : 2^52 ≤ (g.a:ℝ) := by exact_mod_cast a
      exact (t.trans h1.le).trans (le_abs_self _)
    · have t : (g.a:ℝ)+1 ≤ -2^52 := by exact_mod_cast a
      have u := neg_le_abs (y*2^g.p)
      linarith only [t,h2,u]
  obtain ⟨z,hz⟩ := integer_at_scale hy high
  rw [hz] at h1 h2
  have hl' : g.a < z := by exact_mod_cast h1
  have hr' : z < g.a + 1 := by exact_mod_cast h2
  omega

def Best (g : Gap) (x : ℝ) : Prop :=
  Rep (left g) ∧ Rep (right g) ∧ left g < x ∧ x < right g ∧
   ∀ a b : ℝ, Rep a → Rep b → a ≤ x → x ≤ b → a ≤ left g ∧ right g ≤ b

theorem best {g : Gap} {t : Test} {x : ℝ} (h : test g t) (ht : Encases t x) : Best g x := by
  obtain ⟨hp,ha,hb,hi,hl,hr,h1,h2⟩ := of_decide_eq_true h
  have hg : valid g := ⟨hp,ha,hb,hi⟩
  have hl' : left g < t.lo.value := by
    apply (div_lt_div_iff₀ (by positivity : (0:ℝ)<2^g.p)
      (by exact_mod_cast hl : (0:ℝ)<t.lo.q)).mpr
    exact_mod_cast h1
  have hr' : t.hi.value < right g := by
    apply (div_lt_div_iff₀ (by exact_mod_cast hr : (0:ℝ)<t.hi.q)
      (by positivity : (0:ℝ)<2^g.p)).mpr
    exact_mod_cast h2
  have lo := hl'.trans_le ht.1
  have up := ht.2.trans_lt hr'
  refine ⟨rep ha hp,?_,lo,up,?_⟩
  · simpa only [right,Int.cast_add, Int.cast_one] using rep hb hp
  · intro a b hA hB ax xb
    exact ⟨le_of_not_gt (fun err => no_middle hg hA ⟨err,ax.trans_lt up⟩),
       le_of_not_gt (fun err => no_middle hg hB ⟨lo.trans_le xb,err⟩)⟩

end LocalEdit.Binary64
