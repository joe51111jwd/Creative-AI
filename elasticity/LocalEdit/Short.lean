module

public import LocalEdit.Tie
public import LocalEdit.ShortChecks
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.NormNum
import Mathlib.Tactic.FieldSimp

/-!
A second, independent optimality proof using only two shared trial
directions, one conforming incumbent trial and one equilibrated witness.
In particular, no exact solution of any of the 1,296 edited systems
appears in this proof or its imports.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Beam
open LocalEdit.Trial LocalEdit.Witness Cert

theorem trial_floor {d : Choice} {z : Nat → Int} {n l : ℤ} (hn : 0 < n)
    (h : l * 60 * n^2 < 10^8 * (2 * n * dot z load - cost z (model d))) :
    (l:ℝ) / 10^8 < objective d := by
  have hr : (l:ℝ) * 60 * n^2 < 10^8 * (2 * (n:ℝ) * dot z load - (cost z (model d):ℝ)) :=
    by exact_mod_cast h
  have hp : (0:ℝ) < n := by exact_mod_cast hn
  let x : FieldData := ⟨z,n⟩
  refine lt_of_lt_of_le ?_ (variational (solves d) x.u)
  rw [trialValue,dot_eval,cost_correct]
  simp only [x]
  field_simp
  linarith only [hr]

theorem complementary_ceiling {d : Choice} {p : Plan} {n h : ℤ}
    (ht : p.body = model d) (ok : p.balanced n load)
    (hu : 10^8 * p.effort < h * 60 * n^2) : objective d < (h:ℝ) / 10^8 := by
  have he : Trial.Equilibrium p.body load (embed (solution d)) := by
    rw [ht]; exact solves d
  have up := Plan.upper ok he
  unfold Plan.balanced at ok
  have hp := (of_decide_eq_true ok).1
  have hh : (0:ℝ) < n := by exact_mod_cast hp
  have Hr : (10:ℝ)^8 * (p.effort:ℝ) < (h:ℝ) * 60 * n^2 := by exact_mod_cast hu
  rw [objective,C]
  apply lt_of_mul_lt_mul_right _ (sq_nonneg (n:ℝ))
  linarith only [up,Hr]

theorem incumbent :
    67670899/10^8 < objective winner₁ ∧ objective winner₁ < 67670936/10^8 :=
  ⟨trial_floor (n:=dualDen) (z:=commonNum) (by decide +kernel) primal_large,
   complementary_ceiling recovery_body dual_balanced dual_small⟩

theorem exclude (d : Choice) (h1 : d ≠ winner₁) (h2 : d ≠ winner₂) :
    67674557/10^8 < objective d := by
  by_cases hn : d=Beam.next
  · subst d
    have h := competitor
    rw [table_formula profile0] at h
    exact trial_floor (n:=denom) (z:=x0) (by decide +kernel) h
  obtain ⟨v,hv⟩ := cover_sound all_covered profile0 profile1 d ⟨h1,h2,hn⟩
  have g : (67674557:ℝ)/10^8 < threshold := by norm_num [threshold]
  exact (g.trans hv).trans_le (variational (solves d) v)

/-- A strict exhaustive comparison, with a certified gap of more than
0.00003621 between the winning pair and all 1,294 other candidates. -/
theorem short_optimal :
    67670899/10^8 < objective winner₁ ∧ objective winner₁ < 67670936/10^8 ∧
    objective winner₁ = objective winner₂ ∧
    (∀ d, (d=winner₁ ∨ d=winner₂) ∨ objective winner₁ + 3621/10^8 < objective d) ∧
    (∀ d, (∀ e, objective d ≤ objective e) ↔ d=winner₁ ∨ d=winner₂) := by
  have gap (d : Choice) (a : d ≠ winner₁) (b : d ≠ winner₂) :
      objective winner₁ + 3621/10^8 < objective d := by
    linarith only [incumbent.2,exclude d a b]
  refine ⟨incumbent.1,incumbent.2,geometric_tie,?_,?_⟩
  · intro d
    by_cases h1 : d=winner₁
    · exact .inl (.inl h1)
    by_cases h2 : d=winner₂
    · exact .inl (.inr h2)
    exact .inr (gap d h1 h2)
  intro d
  constructor
  · intro h
    by_contra! g
    linarith only [gap d g.1 g.2,h winner₁]
  · intro h e
    have hw : objective d = objective winner₁ := by
      rcases h with rfl|rfl
      · rfl
      · exact geometric_tie.symm
    rw [hw]
    by_cases a : e=winner₁
    · rw [a]
    by_cases b : e=winner₂
    · rw [b,geometric_tie]
    linarith only [gap e a b]

end LocalEdit.Beam
