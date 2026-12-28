module

public import LocalEdit.Circle
public import LocalEdit.Strain
import Mathlib.Tactic.FieldSimp
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring
import Mathlib.Tactic.NormNum

/-!
Rational enclosures for real observables from approximate fields. The
intervals follow from exact force balance, the checked integer energies
and comparisons of integer squares and fourth powers.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Beam.Broken
open Trial Witness

abbrev Limits := ℤ × ℤ × ℤ

def holds (t : Limits) (v : ℝ) : Prop :=
  0 < t.2.2 ∧ (t.1:ℝ) ≤ v*t.2.2 ∧ v*t.2.2 ≤ t.2.1

theorem bounds {l h n : ℤ} {v : ℝ} (hc : holds (l,h,n) v) :
    (l:ℝ)/n ≤ v ∧ v ≤ (h:ℝ)/n := by
  obtain ⟨hn,a,b⟩ := hc
  have hp : (0:ℝ) < n := by exact_mod_cast hn
  exact ⟨(div_le_iff₀ hp).mpr a,(le_div_iff₀ hp).mpr b⟩

def contains (a b : Limits) := decide
  (0 < a.2.2 ∧ a.1*b.2.2 ≤ b.1*a.2.2 ∧ b.2.1*a.2.2 ≤ a.2.1*b.2.2)

theorem weaken {a b : Limits} {v : ℝ} (h : contains a b) (g : holds b v) :
    (a.1:ℝ)/a.2.2 ≤ v ∧ v ≤ (a.2.1:ℝ)/a.2.2 := by
  unfold contains at h
  obtain ⟨hp,hl,hu⟩ := of_decide_eq_true h
  have ha : (0:ℝ) < a.2.2 := by exact_mod_cast hp
  have hb : (0:ℝ) < b.2.2 := by exact_mod_cast g.1
  have hv := bounds (l:=b.1) (h:=b.2.1) (n:=b.2.2) g
  constructor
  · exact le_trans ((div_le_div_iff₀ ha hb).mpr (by exact_mod_cast hl)) hv.1
  · exact le_trans hv.2 ((div_le_div_iff₀ hb ha).mpr (by exact_mod_cast hu))

variable {p : Part} {d : ℤ} {f g : Sparse} {a b : Field} {u : State}

theorem work_bounds (hd : 0 < d) (ha : (p.dual a.y).balanced d f)
    (he : Trial.Equilibrium p.body f u) :
    holds (Lower p d f f a a, Upper p a a, 60*d^2) (applyRow u f / 60) := by
  obtain ⟨l,h⟩ := diagonal_bound ha he
  simp only [holds,Int.cast_mul,Int.cast_ofNat,Int.cast_pow]
  refine ⟨by positivity,?_,?_⟩ <;> linarith only [l,h]

theorem point_bounds (hd : 0 < d) (ha : (p.dual a.y).balanced d f)
    (hb : (p.dual b.y).balanced d g) (he : Trial.Equilibrium p.body f u)
    {r : ℤ} (hr : 0 ≤ r ∧ Gap p d f a * Gap p d g b ≤ r^2) :
    holds (Lower p d f g a b + Upper p a b - r,
      Lower p d f g a b + Upper p a b + r, 120*d^2) (applyRow u g / 60) := by
  have h := abs_le.mp (signed_bound ha hb he hr)
  simp only [holds,Int.cast_mul,Int.cast_ofNat,Int.cast_pow,Int.cast_sub,Int.cast_add]
  refine ⟨by positivity,?_,?_⟩ <;> linarith only [h.1,h.2]

theorem root4 {x : ℝ} (h : 0 ≤ x) : peak (x^4) = x := by
  rw [show (4:ℕ) = 2*2 by decide,pow_mul,peak,
    Real.sqrt_sq (sq_nonneg _), Real.sqrt_sq h]

theorem root_bounds {x l h : ℝ} (hl : 0 ≤ l) (hh : 0 ≤ h)
    (low : l^4 ≤ x) (high : x ≤ h^4) : l ≤ peak x ∧ peak x ≤ h :=
  ⟨(root4 hl).symm.trans_le (peak_mono low),(peak_mono high).trans_eq (root4 hh)⟩

theorem center_bounds (hd : 0 < d) {m l h : ℤ}
    (calc_moment : (2*d)^4 + 1000^4 * p.intMoment (fieldSum a) = 1000^4 * m)
    (check : 0 ≤ l ∧ 0 ≤ h ∧ 0 ≤ m ∧ l^4 ≤ m ∧ m ≤ h^4) :
    (l:ℝ)/(2*d) ≤ p.smooth (midpoint d a) ∧ p.smooth (midpoint d a) ≤ (h:ℝ)/(2*d) := by
  have hd' : (0:ℝ) < d := by exact_mod_cast hd
  have e : (2*(d:ℝ))^4 + 1000^4 * (p.intMoment (fieldSum a):ℝ) = 1000^4 * (m:ℝ) :=
    by exact_mod_cast calc_moment
  have same : (1:ℝ)/1000^4 + ((2*(d:ℝ))⁻¹)^4 * p.intMoment (fieldSum a) =
      (m:ℝ)/(2*(d:ℝ))^4 := by
    rw [inv_pow]
    field_simp
    linarith only [e]
  obtain ⟨hl,hh,_,gl,gh⟩ := check
  simp only [Part.smooth,midpoint,Part.scaled_moment,same]
  apply root_bounds (by positivity) (by positivity)
  · rw [div_pow]
    exact div_le_div_of_nonneg_right (by exact_mod_cast gl) (by positivity)
  · rw [div_pow]
    exact div_le_div_of_nonneg_right (by exact_mod_cast gh) (by positivity)

theorem stress_bounds (hd : 0 < d) (ha : (p.dual a.y).balanced d f)
    (he : Trial.Equilibrium p.body f u) {m l h r : ℤ}
    (calc_moment : (2*d)^4 + 1000^4 * p.intMoment (fieldSum a) = 1000^4 * m)
    (check : 0 ≤ l ∧ 0 ≤ h ∧ 0 ≤ m ∧ l^4 ≤ m ∧ m ≤ h^4)
    (radius : 0 ≤ r ∧ 3*Gap p d f a ≤ 10*r^2) :
    holds (l-r,h+r,2*d) (p.smooth (conform u)) := by
  have hd' : (0:ℝ) < d := by exact_mod_cast hd
  have hp : (0:ℝ) < 2*d := by positivity
  have g := p.smooth_error (conform u) (midpoint d a)
  rw [mid_error hd ha he] at g
  have h0 := center_bounds (p:=p) (a:=a) hd calc_moment check
  have h1 : Real.sqrt ((3/10) * ((Gap p d f a:ℝ)/(2*d)^2)) ≤ (r:ℝ)/(2*d) := by
    have hx : (0:ℝ) ≤ r := by exact_mod_cast radius.1
    apply Real.sqrt_le_iff.mpr
    refine ⟨by positivity,?_⟩
    rw [div_pow]
    field_simp
    exact_mod_cast radius.2
  simp only [holds,Int.cast_add,Int.cast_sub,Int.cast_mul,Int.cast_ofNat]
  refine ⟨by positivity,(div_le_iff₀ hp).mp ?_,(le_div_iff₀ hp).mp ?_⟩
  · rw [sub_div]
    linarith only [h0.1,h1,g.1]
  · rw [add_div]
    linarith only [h0.2,h1,g.2]

end LocalEdit.Beam.Broken
