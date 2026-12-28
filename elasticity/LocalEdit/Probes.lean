module

public import LocalEdit.Necks
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.FieldSimp
import Mathlib.Tactic.Linarith

/-!
An information lower bound for deterministic adaptive queries with arbitrary
real computation. A query can recover one whole group parameter. The tree may
depend on every invariant of the family, including the entire original
displacement, the load, old stresses, connectivity and the deletion.

Even allowing the procedure to choose which of three outputs to bound after
seeing the data, it must inspect *every* independent group on *each* input.
The access model excludes preprocessing summaries depending on the widths.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Column

inductive Procedure (m : ℕ) where
  | done (upper : ℝ)
  | read (i : Fin m) (next : ℝ → Procedure m)

namespace Procedure
variable {m : ℕ}

def upper : Procedure m → Data m → ℝ
  | .done a, _ => a
  | .read i p, h => upper (p (h i)) h

def path : Procedure m → Data m → List (Fin m)
  | .done _, _ => []
  | .read i p, h => i :: path (p (h i)) h

theorem transcript (p : Procedure m) {h g : Data m}
    (he : ∀ i ∈ p.path h, g i = h i) :
    p.upper g = p.upper h ∧ p.path g = p.path h := by
  induction p with
  | done => exact ⟨rfl,rfl⟩
  | read i q ih =>
    have hi : g i = h i := he i (by simp [path])
    have ht := ih (h i) (fun j hj => he j (by simp [path,hj]))
    simp only [upper,path,hi,ht.1,ht.2,and_self]

/-- Defeats any claimed bound simultaneously for all three outputs. -/
theorem adversary (p : Procedure m) (ε : ℝ) {h : Data m}
    (hh : admissible h) {i : Fin m} (miss : i ∉ p.path h) :
    ∃ g : Data m, admissible g ∧ (∀ j, j≠i → g j=h j) ∧
    p.upper g = p.upper h ∧ p.path g = p.path h ∧
    (∃! x, intact (widths g) x) ∧ (∃! x, solved (widths g) x) ∧
    ∀ u, solved (widths g) u →
      p.upper g < load (4*m) u ∧ p.upper g < (u 0).1 ∧
      p.upper g < peak (total ε (widths g) u) := by
  let M := p.upper h
  let R := |M| + 1
  have hR : 0 < R := by unfold R; positivity
  have h1 : 1 ≤ R := by unfold R; linarith [abs_nonneg M]
  have hM : M < R := by unfold R; linarith [le_abs_self M]
  let g := Function.update h i (1/(3*R))
  have hg : admissible g := by
    intro j
    by_cases e : j=i
    · subst j
      rw [show g i = 1/(3*R) from Function.update_self _ _ _]
      exact ⟨by positivity,(div_lt_one (by positivity : 0 < 3*R)).mpr (by linarith)⟩
    · rw [show g j = h j from Function.update_of_ne e _ _]
      exact hh j
  have agree (j : Fin m) (ne : j ≠ i) : g j = h j := Function.update_of_ne ne _ _
  obtain ⟨ha,hp⟩ := transcript (g:=g) (h:=h) p
    (fun j hj => agree j (fun e => miss (e ▸ hj)))
  have hw := width_positive hg
  refine ⟨g,hg,agree,ha,hp,⟨old _,common _,fun _ hx => old_unique hw hx⟩,stable hw,?_⟩
  intro u hu
  obtain ⟨a,b,c⟩ := three ε hg hu i
  have x : 1/(3*g i) = R := by
    rw [show g i = 1/(3*R) from Function.update_self _ _ _]
    field_simp
  have y : 4/(3*g i) = 4*R := by
    rw [← x]
    ring
  change p.upper g = M at ha
  exact ⟨by linarith only [ha,hM,a,x],by linarith only [ha,hM,b,x],
    by linarith only [ha,hM,hR,c,y]⟩

def sound (p : Procedure m) (ε : ℝ) : Prop :=
  ∀ h, admissible h → ∀ u, solved (widths h) u →
    load (4*m) u ≤ p.upper h ∨ (u 0).1 ≤ p.upper h ∨
    peak (total ε (widths h) u) ≤ p.upper h

theorem every_group {p : Procedure m} {ε : ℝ} (hs : sound p ε) {h : Data m}
    (hh : admissible h) (i : Fin m) : i ∈ p.path h := by
  by_contra miss
  obtain ⟨g,hg,_,_,_,_,⟨u,hu,_⟩,bad⟩ := adversary p ε hh miss
  obtain ⟨a,b,c⟩ := bad u hu
  rcases hs g hg u hu with e|e|e
  · exact a.not_ge e
  · exact b.not_ge e
  · exact c.not_ge e

theorem linear_lower_bound {p : Procedure m} {ε : ℝ} (hs : sound p ε) {h : Data m}
    (hh : admissible h) : m ≤ (p.path h).length := by
  have he : (p.path h).toFinset = Finset.univ :=
    Finset.eq_univ_of_forall fun i => List.mem_toFinset.mpr (every_group hs hh i)
  have hc := List.toFinset_card_le (l:=p.path h)
  simpa [he] using hc

end Procedure
end LocalEdit.Column
