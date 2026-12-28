module

public import LocalEdit.LoadTriple
import Mathlib.Tactic.Linarith

/-!
The work of a load-dependent trial needs just six integer energy tables:
the three individual fields, and their three pairwise sums. A verified
floor test excludes a design for every load in the square at once.
-/
@[expose] public section
namespace LocalEdit.Robust
open Beam Beam.Broken Trial Witness

structure Six where
  v : Triple
  i : Table
  j : Table
  k : Table
  ij : Table
  ik : Table
  jk : Table

def Six.Checked (a : Six) : Prop :=
  a.i.valid a.v.x ∧ a.j.valid a.v.y ∧ a.k.valid a.v.z ∧
  a.ij.valid (a.v.x+a.v.y) ∧ a.ik.valid (a.v.x+a.v.z) ∧ a.jk.valid (a.v.y+a.v.z)

def price (p : Choice) (w : Z) (t : Table) := 2*denom*dot w load - t.value p

theorem price_eq (p : Choice) {w : Z} {t : Table} (h : t.valid w) :
    price p w t = cost w (model p) := by rw [price,table_formula h,sub_sub_cancel]

def Six.costs (a : Six) (p : Choice) :=
  energyData (price p a.v.x a.i) (price p a.v.y a.j) (price p a.v.z a.k)
    (price p (a.v.x+a.v.y) a.ij) (price p (a.v.x+a.v.z) a.ik)
    (price p (a.v.y+a.v.z) a.jk)

theorem Six.costs_eq {a : Six} (h : a.Checked) (p : Choice) :
    a.costs p = a.v.energyCoeffs (model p) := by
  obtain ⟨g,i,j,k,l,m⟩ := h
  rw [costs,price_eq p g,price_eq p i,price_eq p j,price_eq p k,price_eq p l,price_eq p m]
  rfl

def Six.gap (a : Six) (b : Poly) (n : ℤ) (p : Choice) :=
  (a.v.force.delta (a.costs p) (2*denom) 1).delta b n (denom^2)

theorem above {a : Six} (ha : a.Checked) {b : Triple} {n : ℤ} (hb : b.solves winner₁ n)
    (hn : 0 < n) {p : Choice} (cut : 0 < (a.gap b.force n p).floor)
    {t m : ℝ} (ht : inside t) (hm : inside m) :
    compliance winner₁ t m < compliance p t m := by
  have h := domain_positive _ cut ht hm
  rw [Six.gap,Six.costs_eq ha,delta_eq,Int.cast_pow,← exact_value b hb] at h
  have hp : (0:ℝ)<n := by exact_mod_cast hn
  have hd : (0:ℝ)<denom := by norm_num [denom]
  apply (mul_lt_mul_iff_right₀ (show (0:ℝ) < 60*n*(denom:ℝ)^2 by positivity)).mp
  linarith only [h,mul_le_mul_of_nonneg_left (trial_poly a.v p t m) hp.le]

def pass (a b : Six) (w : Poly) (n : ℤ) (p : Choice) :=
  decide (p=winner₁ ∨ p=winner₂ ∨ p=Beam.next ∨ 0 < (a.gap w n p).floor ∨
    0 < (b.gap w n p).floor)

private theorem allCases (q : Choice → Bool) (h : checkAll q) (p : Choice) : q p = true := by
  unfold checkAll at h
  exact (of_decide_eq_true h) p.1 p.2.1 p.2.2.1 p.2.2.2

theorem exclusion {a b : Six} {w : Triple} {n : ℤ} (ha : a.Checked) (hb : b.Checked)
    (hw : w.solves winner₁ n) (hn : 0<n) (h : checkAll (pass a b w.force n))
    {p : Choice} (hp : rest p) {t m : ℝ} (ht : inside t) (hm : inside m) :
    compliance winner₁ t m < compliance p t m := by
  have h0 := allCases (pass a b w.force n) h p
  simp only [pass,decide_eq_true_eq] at h0
  rcases h0 with h1|h2|h3|h4|h5
  · exact (hp.1 h1).elim
  · exact (hp.2.1 h2).elim
  · exact (hp.2.2 h3).elim
  · exact above ha hw hn h4 ht hm
  · exact above hb hw hn h5 ht hm

end LocalEdit.Robust
