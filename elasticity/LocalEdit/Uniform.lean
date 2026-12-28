module

public import LocalEdit.EndCorrection
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.Ring
import Mathlib.Tactic.NormNum

/-!
For unit widths the difference between actual and periodic stress has
uniformly small energy. This suffices for a linear bound on the fourth
moment. The estimates here are deliberately rounded outwards.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Solid
open Column Pressure

variable {n : ℕ} {u : Motion n}

theorem add_operators (v w : Motion n) (i : Fin n) :
    A (v+w) i = A v i + A w i ∧ B (v+w) i = B v i + B w i ∧
    C (v+w) i = C v i + C w i ∧ R (v+w) = R v + R w := by
  obtain ⟨a,b,c,_⟩ := stress_add_all 1 1 (-1) (v.val i.castSucc) (v.val i.succ)
    (w.val i.castSucc) (w.val i.succ)
  have d := (stress_add_all 1 1 (-1) (far v) 0 (far w) 0).2.2.2
  exact ⟨a,b,c,d⟩

theorem trial_data (i : Fin n) :
    A (trial n) i = P0 ∧ B (trial n) i = P1 ∧ C (trial n) i = P2 ∧ R (trial n) = PC := by
  obtain ⟨j,ha,hb⟩ := along i
  simp only [A,B,C,R,ha,hb,periodA,periodB,periodC,far_trial,periodEnd,and_self]

theorem stress_cap {x y : Tensor} {k : ℝ} (h : vm2 x ≤ k) (he : energy 1 y ≤ G) :
    vm2 (x+y) ≤ 2*k+7 := by
  have ht : 108*G ≤ 7 := by norm_num [G]
  linarith only [h,he,ht,vm2_bound y,vm2_shift x y]

theorem each_sample (hn : 0<n) (h : after (Nominal.unit n) u) (i : Fin n) :
    vm2 (A u i) ≤ 53 ∧ vm2 (B u i) ≤ 53 ∧ vm2 (C u i) ≤ 53 ∧ vm2 (R u) ≤ 295 := by
  let e := u-trial n
  have he : trial n + e = u := add_sub_cancel _ _
  obtain ⟨a,b,c,d⟩ := add_operators (trial n) e i
  obtain ⟨ea,eb,ec,ed⟩ := trial_data i
  rw [he,ea] at a
  rw [he,eb] at b
  rw [he,ec] at c
  rw [he,ed] at d
  rw [a,b,c,d]
  have hu : bil (Nominal.unit n) e e ≤ G := error_cost hn h
  have hl : unitB e i ≤ G := (layer_le Nominal.unit_pos e i).trans hu
  have hr : energy 1 (R e) ≤ G := (right_le Nominal.unit_pos e).trans hu
  obtain ⟨ha,hb,hc⟩ := costs e i
  obtain ⟨sa,sb,sc,sr⟩ := period_vm
  exact ⟨(stress_cap sa (ha.trans hl)).trans (by norm_num),
    (stress_cap sb (hb.trans hl)).trans (by norm_num),
    (stress_cap sc (hc.trans hl)).trans (by norm_num),(stress_cap sr hr).trans (by norm_num)⟩

theorem sample_sq {x : Tensor} {b : ℝ} (h : vm2 x ≤ b) : vm2 x^2 ≤ b^2 :=
  pow_le_pow_left₀ (by unfold vm2; positivity) h _

theorem uniform_moment (hn : 0<n) (h : after (Nominal.unit n) u) {ε : ℝ} (hε : ε^4 ≤ 1) :
    moment ε (Nominal.unit n) u ≤ 1+295^2+n*(3*53^2) := by
  have hc (i : Fin n) : momentLayer (Nominal.unit n) u i ≤ 3*53^2 := by
    obtain ⟨a,b,c,_⟩ := each_sample hn h i
    change vm2 (A u i)^2+vm2 (B u i)^2+vm2 (C u i)^2 ≤ _
    linarith only [sample_sq a,sample_sq b,sample_sq c]
  have hs : ∑ i, momentLayer (Nominal.unit n) u i ≤ n*(3*53^2) := by
    simpa using Finset.sum_le_sum (s:=Finset.univ) fun i _ => hc i
  have he := sample_sq (each_sample hn h (fstIdx hn)).2.2.2
  exact add_le_add (add_le_add hε he) hs

theorem nominal {m : ℕ} (hm : 0<m) {u : Motion (4*m)}
    (h : after (widths (FiniteWidths.wide m)) u) {ε : ℝ} (hε : ε^4 ≤ 1) :
    applied (4*m) u ≤ 7*m ∧ moment ε (widths (FiniteWidths.wide m)) u ≤ 19^4*m := by
  have hn : 0 < 4*m := by omega
  have ht : (1:ℝ) ≤ m := by exact_mod_cast hm
  rw [FiniteWidths.w_eq] at h ⊢
  have hc := (compliance_band hn h).2
  have hs := uniform_moment hn h hε
  unfold tariff at hc
  push_cast at hc hs
  exact ⟨by linarith only [ht,hc],by linarith only [ht,hs]⟩

end LocalEdit.Solid
