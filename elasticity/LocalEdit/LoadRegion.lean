module

public import LocalEdit.LoadPolynomial
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.NormNum

/-!
If just two operators can be optimal and their compliance difference is a
quadratic increasing in both coordinates, its diagonal zero determines the
largest symmetric square of loads for which the incumbent remains optimal.
The criterion covers every point of each square, including non-rational loads.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Robust
open Beam

def Pair (d : Choice) := d=winner₁ ∨ d=winner₂

def Region (r : ℝ) : Prop :=
  (∀ s : ℝ, 0 ≤ s → (Safe s ↔ s ≤ r)) ∧
  (∀ t m : ℝ, |t| ≤ r → |m| ≤ r → ∀ d, Optimal t m d ↔
    Pair d ∨ (d=Beam.next ∧ t = -r ∧ m = -r)) ∧
  (∀ s : ℝ, r < s → s ≤ 1/40 → ∀ d, Optimal (-s) (-s) d ↔ d=Beam.next)

theorem unique_radius {r s : ℝ} (hr : 0 ≤ r) (hs : 0 ≤ s)
    (h : Region r) (g : Region s) : r=s := by
  exact le_antisymm ((g.1 r hr).mp ((h.1 r hr).mpr le_rfl))
    ((h.1 s hs).mp ((g.1 s hs).mpr le_rfl))

structure Certificate (q : Poly) : Prop where
  increasing : q.increasing
  gap : ∃ k : ℝ, 0 < k ∧ ∀ t m, q.atLoad t m =
    k*(compliance Beam.next t m - compliance winner₁ t m)
  excluded : ∀ d, rest d → ∀ t m, inside t → inside m →
    compliance winner₁ t m < compliance d t m

variable {q : Poly}

theorem same_work {d : Choice} (h : Pair d) (t m : ℝ) :
    compliance d t m = compliance winner₁ t m := by
  rcases h with rfl|rfl
  · rfl
  · exact (permanent_tie t m).symm

theorem win_iff (h : Certificate q) {t m : ℝ} (ht : inside t) (hm : inside m) (d : Choice) :
    Optimal t m d ↔ (Pair d ∧ 0 ≤ q.atLoad t m) ∨
      (d=Beam.next ∧ q.atLoad t m ≤ 0) := by
  obtain ⟨k,hk,he⟩ := h.gap
  have nonneg : 0 ≤ q.atLoad t m ↔ compliance winner₁ t m ≤ compliance Beam.next t m := by
    rw [he,← mul_zero k,mul_le_mul_iff_right₀ hk,sub_nonneg]
  have nonpos : q.atLoad t m ≤ 0 ↔ compliance Beam.next t m ≤ compliance winner₁ t m := by
    rw [he,← mul_zero k,mul_le_mul_iff_right₀ hk,sub_nonpos]
  rw [nonneg,nonpos]
  constructor
  · intro best
    by_cases hd : Pair d
    · have a := best Beam.next
      rw [same_work hd] at a
      exact .inl ⟨hd,a⟩
    by_cases hn : d=Beam.next
    · subst d; exact .inr ⟨rfl,best winner₁⟩
    have bad : rest d := ⟨fun g => hd (.inl g),fun g => hd (.inr g),hn⟩
    exact ((h.excluded _ bad _ _ ht hm).not_ge (best winner₁)).elim
  intro best e
  have le1 : compliance d t m ≤ compliance winner₁ t m := by
    rcases best with h1|⟨rfl,h2⟩
    · exact (same_work h1.1 t m).le
    · exact h2
  by_cases ha : Pair e
  · rwa [same_work ha]
  by_cases hb : e=Beam.next
  · subst e
    rcases best with h1|⟨rfl,_⟩
    · rw [same_work h1.1]; exact h1.2
    · exact le_rfl
  have other : rest e := ⟨fun g => ha (.inl g),fun g => ha (.inr g),hb⟩
  exact le1.trans (h.excluded e other _ _ ht hm).le

private theorem on_corner {r : ℝ} (h : 0 ≤ r) (g : r ≤ 1/40) : inside (-r) := by
  rwa [inside,abs_neg,abs_of_nonneg h]

theorem corner_minimum (h : Certificate q) {r : ℝ} (hr : 0 < r) (top : r ≤ 1/40)
    (zero : q.atLoad (-r) (-r) = 0) {t m : ℝ} (ht : |t| ≤ r) (hm : |m| ≤ r) :
    0 ≤ q.atLoad t m ∧ (q.atLoad t m ≤ 0 ↔ t = -r ∧ m = -r) := by
  have a : inside t := ht.trans top
  have b : inside m := hm.trans top
  have c := on_corner hr.le top
  rcases (abs_le.mp ht).1.eq_or_lt with et|lt
  · subst t
    rcases (abs_le.mp hm).1.eq_or_lt with em|lm
    · subst m; rw [zero]; simp
    · have g := grow_right q h.increasing c b c lm
      rw [zero] at g
      exact ⟨g.le,iff_of_false g.not_ge (fun s => lm.ne' s.2)⟩
  · have g := grow_left q h.increasing c a c lt
    rw [zero] at g
    have pos : 0 < q.atLoad t m := by
      rcases (abs_le.mp hm).1.eq_or_lt with em|lm
      · rwa [← em]
      · exact g.trans (grow_right q h.increasing c b a lm)
    exact ⟨pos.le,iff_of_false pos.not_ge (fun s => lt.ne' s.1)⟩

theorem region_of_root (h : Certificate q) {r : ℝ} (hr : 0 < r) (top : r < 1/40)
    (zero : q.atLoad (-r) (-r) = 0) : Region r := by
  have winners : ∀ t m : ℝ, |t| ≤ r → |m| ≤ r → ∀ d, Optimal t m d ↔
      Pair d ∨ (d=Beam.next ∧ t = -r ∧ m = -r) := by
    intro t m ht hm d
    have g := corner_minimum h hr top.le zero ht hm
    rw [win_iff h (ht.trans top.le) (hm.trans top.le),g.2,and_iff_left g.1]
  have outside : ∀ s : ℝ, r < s → s ≤ 1/40 → ∀ d, Optimal (-s) (-s) d ↔ d=Beam.next := by
    intro s a b d
    have c := on_corner (hr.trans a).le b
    have u := on_corner hr.le top.le
    have g := (grow_left q h.increasing c u c (neg_lt_neg a)).trans
      (grow_right q h.increasing c u u (neg_lt_neg a))
    rw [zero] at g
    rw [win_iff h c c]
    simp only [not_le.mpr g,and_false,false_or,and_iff_left g.le]
  refine ⟨?_,winners,outside⟩
  intro s _
  constructor
  · intro good
    by_contra! bad
    let v : ℝ := min s (1/40)
    have hv : r < v := lt_min bad top
    have gv : |-v| ≤ s := by
      rw [abs_neg,abs_of_pos (hr.trans hv)]
      exact min_le_left _ _
    have hv' := (outside v hv (min_le_right _ _) winner₁).mp (good _ _ gv gv)
    exact (by decide +kernel : winner₁ ≠ Beam.next) hv'
  · intro small t m ht hm
    exact (winners t m (ht.trans small) (hm.trans small) winner₁).mpr (.inl (.inl rfl))

theorem isolate {lo hi : ℝ} (h : Certificate q)
    (hl : 0 < lo) (hlh : lo < hi) (hh : hi < 1/40)
    (pl : 0 < q.atLoad (-lo) (-lo)) (ph : q.atLoad (-hi) (-hi) < 0) :
    ∃ r : ℝ, lo < r ∧ r < hi ∧ q.atLoad (-r) (-r) = 0 ∧ Region r := by
  have iv := intermediate_value_Icc' hlh.le (diagonal_continuous q).continuousOn
  obtain ⟨r,⟨a,b⟩,hz⟩ := iv (show (0:ℝ) ∈ _ from ⟨ph.le,pl.le⟩)
  change q.atLoad (-r) (-r) = 0 at hz
  have al : lo < r := a.lt_of_ne (by rintro rfl; exact pl.ne' hz)
  have bl : r < hi := b.lt_of_ne (by rintro rfl; exact ph.ne hz)
  exact ⟨r,al,bl,hz,region_of_root h (hl.trans al) (bl.trans hh) hz⟩

end LocalEdit.Robust
