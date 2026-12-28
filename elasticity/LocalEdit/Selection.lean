module

public import LocalEdit.Energy
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.NormNum

/-! A finite selection certificate. Numerical bounds may come from
different methods at different rows. The verified table needs both
complete ID coverage and strict separation to prove a unique winner. -/
@[expose] public section
namespace LocalEdit.Ranking

structure Goal where
  winner : ℕ
  workLimit : ℕ
  motionLimit : ℕ
  stressCut : ℕ
  scale : ℕ

structure Row where
  id : ℕ
  workHi : ℕ
  motionHi : ℕ
  stressLo : ℕ
  stressHi : ℕ

def passes (g : Goal) (i : ℕ) (r : Row) : Bool :=
  r.id == i && decide (r.workHi ≤ g.workLimit) && decide (r.motionHi ≤ g.motionLimit) &&
  decide (r.stressLo ≤ r.stressHi) &&
  (if i = g.winner then decide (r.stressHi ≤ g.stressCut)
    else decide (g.stressCut < r.stressLo))

def checked (g : Goal) (first past : ℕ) : List Row → Bool
  | [] => first == past
  | r :: rs => passes g first r && checked g (first+1) past rs

theorem stitch {g : Goal} {a b c : ℕ} {xs ys : List Row}
    (h : checked g a b xs) (k : checked g b c ys) :
    checked g a c (xs ++ ys) := by
  induction xs generalizing a with
  | nil =>
    have eq : a = b := by simpa [checked] using h
    simpa [eq] using k
  | cons r rs ih =>
    rw [checked, Bool.and_eq_true] at h
    rw [List.cons_append, checked, Bool.and_eq_true]
    exact ⟨h.1, ih h.2⟩

theorem present {g : Goal} {a b : ℕ} {xs : List Row} (h : checked g a b xs)
    {i : ℕ} (start : a ≤ i) (last : i < b) :
    ∃ r ∈ xs, r.id = i ∧ passes g i r := by
  induction xs generalizing a with
  | nil =>
    have eq : a = b := by simpa [checked] using h
    exact False.elim (last.not_ge (eq ▸ start))
  | cons r rs ih =>
    rw [checked, Bool.and_eq_true] at h
    rcases start.eq_or_lt with e|e
    · subst i
      have p := h.1
      simp only [passes, Bool.and_eq_true, beq_iff_eq] at p
      exact ⟨r, List.mem_cons_self, p.1.1.1.1, h.1⟩
    · obtain ⟨s, mem, info⟩ := ih h.2 e
      exact ⟨s, List.mem_cons_of_mem _ mem, info⟩

/-- The link from each physical output to the four rounded integers must
be established separately. This hypothesis involves no comparison between
designs and no assumption that any constraint is satisfied. -/
def Encloses (g : Goal) (C U S : ℕ → ℝ) (r : Row) : Prop :=
  (g.scale:ℝ)*C r.id ≤ r.workHi ∧ (g.scale:ℝ)*|U r.id| ≤ r.motionHi ∧
  (r.stressLo:ℝ) ≤ g.scale*S r.id ∧ (g.scale:ℝ)*S r.id ≤ r.stressHi

theorem bounds {g : Goal} {n : ℕ} {xs : List Row} (h : checked g 0 n xs)
    {C U S : ℕ → ℝ} (he : ∀ r ∈ xs, Encloses g C U S r)
    {i : ℕ} (hi : i < n) :
    (g.scale:ℝ)*C i ≤ g.workLimit ∧ (g.scale:ℝ)*|U i| ≤ g.motionLimit ∧
    (if i = g.winner then (g.scale:ℝ)*S i ≤ g.stressCut
     else (g.stressCut:ℝ) < g.scale*S i) := by
  obtain ⟨r, hr, heq, hp⟩ := present h (Nat.zero_le _) hi
  have box := he r hr
  unfold Encloses at box
  rw [heq] at box
  simp only [passes, Bool.and_eq_true, decide_eq_true_eq] at hp
  refine ⟨box.1.trans (Nat.cast_le.mpr hp.1.1.1.2),
    box.2.1.trans (Nat.cast_le.mpr hp.1.1.2), ?_⟩
  split <;> rename_i eq
  · have hu : r.stressHi ≤ g.stressCut := by simpa [eq] using hp.2
    exact box.2.2.2.trans (Nat.cast_le.mpr hu)
  · have hl : g.stressCut < r.stressLo := by simpa [eq] using hp.2
    exact lt_of_lt_of_le (Nat.cast_lt.mpr hl) box.2.2.1

/-- Every admissible field collection represented by these rows has a
unique minimizer. All candidates in this particular certificate are feasible. -/
theorem unique {g : Goal} {n : ℕ} {xs : List Row} (h : checked g 0 n xs)
    (hw : g.winner < n) (hs : 0 < g.scale)
    {C U S : ℕ → ℝ} (he : ∀ r ∈ xs, Encloses g C U S r) :
    ∀ i < n, C i ≤ (g.workLimit:ℝ)/g.scale ∧ |U i| ≤ (g.motionLimit:ℝ)/g.scale ∧
      (i ≠ g.winner → S g.winner < S i) := by
  intro i hi
  have pos : (0:ℝ) < g.scale := by exact_mod_cast hs
  obtain ⟨w,p,s⟩ := bounds h he hi
  refine ⟨(le_div_iff₀' pos).mpr w, (le_div_iff₀' pos).mpr p, ?_⟩
  intro ne
  have top := (bounds h he hw).2.2
  rw [ite_eq_left rfl] at top
  rw [ite_eq_right ne] at s
  exact (mul_lt_mul_iff_right₀ pos).mp (lt_of_le_of_lt top s)

end LocalEdit.Ranking
