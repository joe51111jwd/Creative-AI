module

public import LocalEdit.Reference
public import LocalEdit.Displayed
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.FieldSimp
import Mathlib.Tactic.Ring

/-!
Verification of the reported large-system enclosures from a compact, conditional
full-solve reference. The global data supplied externally are the residual
one-norm, trial output values, load norm and stability constant. Both signed
point errors and the uncertainty in the rooted stress are included.
-/
@[expose] public section
namespace LocalEdit.ResidualBox
open Replay Witness Binary64 Matrix Reference

def prod (x y : Fraction) : Fraction := ⟨x.p*y.p,x.q*y.q⟩

def scale (c : ℕ) (x : Fraction) : Fraction := ⟨c*x.p,x.q⟩

def shrink (t : Test) (r : Fraction) : Test :=
  ⟨⟨t.lo.p*r.q + t.lo.q*r.p,t.lo.q*r.q⟩,t.y,
   ⟨t.hi.p*r.q - t.hi.q*r.p,t.hi.q*r.q⟩⟩

theorem product (x y : Fraction) : (prod x y).value = x.value*y.value := by
  simp only [prod, Fraction.value, Int.cast_mul, div_mul_div_comm]

theorem scaled (c : ℕ) (x : Fraction) : (scale c x).value = c*x.value := by
  simp only [scale, Fraction.value, Int.cast_mul, Int.cast_natCast, mul_div_assoc]

theorem unshrink {t : Test} {r : Fraction} {x y : ℝ}
    (hq : 0 < r.q) (hl : 0 < t.lo.q) (hh : 0 < t.hi.q)
    (h : Encases (shrink t r) y) (err : |x-y| ≤ r.value) : Encases t x := by
  have hlo : (shrink t r).lo.value = t.lo.value+r.value := by
    simp only [shrink,Fraction.value,Int.cast_add,Int.cast_mul]
    have h0 : 0 < (r.q:ℝ) := by exact_mod_cast hq
    have h1 : 0 < (t.lo.q:ℝ) := by exact_mod_cast hl
    field_simp
  have hhi : (shrink t r).hi.value = t.hi.value-r.value := by
    simp only [shrink,Fraction.value,Int.cast_sub,Int.cast_mul]
    have h0 : 0 < (r.q:ℝ) := by exact_mod_cast hq
    have h1 : 0 < (t.hi.q:ℝ) := by exact_mod_cast hh
    field_simp
  rw [Encases,hlo,hhi] at h
  obtain ⟨a,b⟩ := abs_le.mp err
  constructor <;> linarith only [h.1,h.2,a,b]

theorem denominators {g : Gap} {t : Test} (h : test g t) : 0 < t.lo.q ∧ 0 < t.hi.q := by
  simp only [test,decide_eq_true_eq] at h
  exact ⟨h.2.2.2.2.1,h.2.2.2.2.2.1⟩

structure Receipt where
  C : ℕ
  load : Fraction
  residual : Fraction
  core : Row
  display : Screen
  variants : List Row

namespace Receipt

def delta (e : Receipt) := scale (e.C^2) e.residual
def work (e : Receipt) := prod e.load e.delta
def stress (e : Receipt) := scale (25*e.C) e.residual

def inner (e : Receipt) : Row :=
  ⟨shrink e.core.compliance e.work,shrink e.core.tip e.delta,
   shrink e.core.mid e.delta,shrink e.core.moment e.stress⟩

def accepted (e : Receipt) : Bool :=
  decide (0 < e.residual.q ∧ 0 < e.load.q) && check e.inner &&
  passes e.display e.core && e.variants.all (Witness.outer e.core)

def fits (r : Row) (c x y s : ℝ) : Prop :=
  Encases r.compliance c ∧ Encases r.tip x ∧ Encases r.mid y ∧ Encases r.moment s

def proves (e : Receipt) : Prop :=
  ∀ c x y s : ℝ, |c-e.core.compliance.y.value| ≤ e.work.value →
    |x-e.core.tip.y.value| ≤ e.delta.value → |y-e.core.mid.y.value| ≤ e.delta.value →
    |s-peak e.core.moment.y.value| ≤ e.stress.value →
    fits e.core c x y s ∧ ExactDisplay e.display c x y s ∧
    ∀ r ∈ e.variants, fits r c x y s

theorem sound {e : Receipt} (h : e.accepted) : e.proves := by
  simp only [accepted,Bool.and_eq_true,decide_eq_true_eq] at h
  obtain ⟨⟨⟨⟨hr,hl⟩,hc⟩,hg⟩,hvs⟩ := h
  have raw := hg
  simp only [passes,Bool.and_eq_true] at hg
  obtain ⟨⟨⟨d1,d2⟩,d3⟩,d4⟩ := hg
  obtain ⟨k1,k2,k3,k4⟩ := check_sound hc
  intro c x y s ec ex ey es
  have a := unshrink (t := e.core.compliance) (r := e.work) (mul_pos hl hr)
    (denominators d1).1 (denominators d1).2 k1 ec
  have b := unshrink (t := e.core.tip) (r := e.delta) hr
    (denominators d2).1 (denominators d2).2 k2 ex
  have d := unshrink (t := e.core.mid) (r := e.delta) hr
    (denominators d3).1 (denominators d3).2 k3 ey
  have z := unshrink (t := e.core.moment) (r := e.stress) hr
    (denominators d4).1 (denominators d4).2 k4 es
  refine ⟨⟨a,b,d,z⟩,pass_sound raw a b d z,?_⟩
  intro r inList
  have v := List.all_eq_true.mp hvs r inList
  simp only [Witness.outer,Bool.and_eq_true] at v
  exact ⟨widen v.1.1.1 a,widen v.1.1.2 b,widen v.1.2 d,widen v.2 z⟩

theorem batch {items : List Receipt} (h : items.all accepted) :
    ∀ e ∈ items, e.proves := fun e he => sound (List.all_eq_true.mp h e he)

variable {N I : Type*} [Fintype N] [Fintype I]

/-- Link the executable receipt to a whole-system equilibrium. The two stress
arrays include the same regularizer as one extra entry. The stress assumption
follows from the elementwise von Mises error inequality when 3*μ/V ≤ 625.
The residual and trial metadata have to come from the actual full system. -/
theorem global_bound {e : Receipt} (proved : e.proves)
    {K : Matrix N N ℝ} (hK : K.PosSemidef)
    (stable : ∀ v i, |v i| ≤ (e.C:ℝ) * Real.sqrt (a K v v))
    (u w f : N → ℝ) (hu : K *ᵥ u = f) (j k : N)
    (s t : I → ℝ)
    (stress_error : ∑ i, (s i - t i)^2 ≤ 625*a K (u-w) (u-w))
    (res : e.residual.value = ∑ i, |(f - K *ᵥ w) i|)
    (load : e.load.value = ∑ i, |f i|)
    (hc : e.core.compliance.y.value = f ⬝ᵥ w)
    (hx : e.core.tip.y.value = w j) (hy : e.core.mid.y.value = w k)
    (hs : peak e.core.moment.y.value = four t) :
    fits e.core (f ⬝ᵥ u) (u j) (u k) (four s) ∧
      ExactDisplay e.display (f ⬝ᵥ u) (u j) (u k) (four s) ∧
      ∀ r ∈ e.variants, fits r (f ⬝ᵥ u) (u j) (u k) (four s) := by
  obtain ⟨er, point⟩ := residual_check hK e.C (by positivity) stable u w f hu
  have hd : e.delta.value = (e.C:ℝ)^2 * ∑ i, |(f - K *ᵥ w) i| := by
    rw [delta,scaled,Nat.cast_pow,res]
  apply proved
  · rw [work,product,hd,load,mul_comm,hc,← dotProduct_sub]
    exact linear_bound f (u-w) _ point
  · rw [hd,hx]
    exact point j
  · rw [hd,hy]
    exact point k
  · obtain ⟨l,r⟩ := four_enclosure s t _ stress_error
    have eq : Real.sqrt (625*a K (u-w) (u-w)) = 25 * Real.sqrt (a K (u-w) (u-w)) := by
      rw [Real.sqrt_mul (by norm_num : (0:ℝ) ≤ 625)]
      rw [show (625:ℝ) = 25^2 by norm_num, Real.sqrt_sq (by norm_num : (0:ℝ) ≤ 25)]
    rw [eq] at l r
    rw [stress,scaled,hs,res,Nat.cast_mul,Nat.cast_ofNat,mul_assoc]
    exact abs_le.mpr ⟨by linarith only [l,er],by linarith only [r,er]⟩

end Receipt
end LocalEdit.ResidualBox
