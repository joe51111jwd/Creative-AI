module

public import LocalEdit.Trial
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.FieldSimp
import Mathlib.Tactic.Ring

/-!
Complementary energy with different trial nodal values in each subdomain.
The local trial fields do not have to be traces of a single conforming
displacement. Only their assembled forces have to balance. Everything in
the checker is evaluated with integers and a positive common denominator.
-/
@[expose] public section
namespace LocalEdit.Trial
open Witness

inductive Plan
  | field (t : Tree) (z : Nat → Int)
  | pair (a b : Plan)

def Plan.body : Plan → Tree
  | .field t _ => t
  | .pair a b => .join a.body b.body

def Plan.effort : Plan → Int
  | .field t z => cost z t
  | .pair a b => a.effort + b.effort

def Plan.reaction : Plan → Sparse
  | .field t z => force z t
  | .pair a b => merge a.reaction b.reaction

def Plan.balanced (p : Plan) (d : Int) (f : Sparse) :=
  decide (0 < d ∧ p.reaction = scale d f)

theorem Plan.bound (p : Plan) (v : State) (d : Int) (hd : 0 < d) :
    2*applyRow v p.reaction * d - energy v p.body * (d:ℝ)^2 ≤ (p.effort:ℝ) := by
  induction p with
  | field t z =>
    let y : FieldData := ⟨z,d⟩
    have hh : (0:ℝ) < d := by exact_mod_cast hd
    have h := energy_nn (v-y.u) t
    rw [square_expansion,cost_correct] at h
    simp only [y] at h
    field_simp at h
    simp only [body,reaction,effort]
    linarith only [h]
  | pair a b i j =>
    rw [body,reaction,effort,merge_action,energy,Int.cast_add]
    linarith only [i,j]

theorem Plan.upper {p : Plan} {d : Int} {f : Sparse} (hp : p.balanced d f)
    {x : State} (he : Equilibrium p.body f x) :
    applyRow x f * (d:ℝ)^2 ≤ (p.effort:ℝ) := by
  unfold balanced at hp
  obtain ⟨hd,hf⟩ := of_decide_eq_true hp
  have h := p.bound x d hd
  rw [hf,scale_action,work p.body f x he] at h
  linarith only [h]

end LocalEdit.Trial
