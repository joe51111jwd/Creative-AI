module

public import LocalEdit.Witness
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.Ring

/-!
Small, executable certificates for compliance minimization. A mesh is a sum
of nonnegative squares of linear forms. It need not have a unique displacement.
All forces and stiffnesses use the same positive integer scaling factor.
The model and both its lower and upper checks are independent of Green data.
-/
@[expose] public section
namespace LocalEdit.Trial
open Witness

abbrev State := Nat → ℝ

structure FieldData where
  num : Nat → Int
  den : Int

noncomputable def FieldData.u (x : FieldData) : State :=
  fun i => (x.num i : ℝ) / x.den

theorem dot_eval (x : FieldData) (r : Sparse) :
    applyRow x.u r = (dot x.num r : ℝ) / x.den := by
  induction r with
  | nil => simp [applyRow,dot]
  | cons p r ih =>
    obtain ⟨j,a⟩ := p
    rw [applyRow,dot,ih,Int.cast_add,Int.cast_mul]
    unfold FieldData.u
    ring

theorem row_sub (x y : State) (r : Sparse) :
    applyRow (x-y) r = applyRow x r - applyRow y r := by
  induction r with
  | nil => simp [applyRow]
  | cons p r ih =>
    obtain ⟨j,a⟩ := p
    simp only [applyRow,ih,Pi.sub_apply]; ring

theorem row_append (x : State) (r s : Sparse) :
    applyRow x (r++s) = applyRow x r + applyRow x s := by
  induction r with
  | nil => simp [applyRow]
  | cons p r ih =>
    obtain ⟨j,a⟩ := p
    simp only [List.cons_append,applyRow,ih,add_assoc]

/-- A fuelled sparse sum. Even on unsorted data or with too little fuel
its linear action is correct, since the final fallback is concatenation. -/
def mergeAux : ℕ → Sparse → Sparse → Sparse
  | 0, xs, ys => xs ++ ys
  | _+1, [], ys => ys
  | _+1, xs, [] => xs
  | n+1, (i,a)::xs, (j,b)::ys =>
    if i < j then (i,a)::mergeAux n xs ((j,b)::ys)
    else if j < i then (j,b)::mergeAux n ((i,a)::xs) ys
    else if a+b=0 then mergeAux n xs ys else (i,a+b)::mergeAux n xs ys

def merge (r s : Sparse) := mergeAux (r.length+s.length) r s

theorem mergeAux_action (x : State) (n : ℕ) (r s : Sparse) :
    applyRow x (mergeAux n r s) = applyRow x r + applyRow x s := by
  induction n generalizing r s with
  | zero => exact row_append x r s
  | succ n ih =>
    rcases r with _|⟨⟨i,a⟩,xs⟩
    · simp [mergeAux,applyRow]
    rcases s with _|⟨⟨j,b⟩,ys⟩
    · simp [mergeAux,applyRow]
    rw [mergeAux]
    split
    · simp only [applyRow,ih]; ring
    split
    · simp only [applyRow,ih]; ring
    have hij : i=j := by omega
    subst j
    split
    · have hab : b = -a := by omega
      simp only [applyRow,ih,hab,Int.cast_neg]; ring
    · simp only [applyRow,ih,Int.cast_add]; ring

theorem merge_action (x : State) (r s : Sparse) :
    applyRow x (merge r s) = applyRow x r + applyRow x s :=
  mergeAux_action _ _ _ _

def scale (m : Int) (s : Sparse) :=
  if m=0 then [] else s.map fun p => (p.1,m*p.2)

theorem scale_action (x : State) (m : Int) (s : Sparse) :
    applyRow x (scale m s) = (m : ℝ) * applyRow x s := by
  unfold scale
  split
  · subst m; simp [applyRow]
  induction s with
  | nil => simp [applyRow]
  | cons p s ih =>
    obtain ⟨j,a⟩ := p
    simp only [List.map_cons,applyRow,Int.cast_mul,ih]; ring

inductive Tree
  | empty
  | square (w : ℕ) (s : Sparse)
  | join (t u : Tree)

/-- The constitutive model is specified by its square terms. -/
noncomputable def energy (v : State) : Tree → ℝ
  | .empty => 0
  | .square w s => (w : ℝ) * (applyRow v s)^2
  | .join a b => energy v a + energy v b

def cost (v : Nat → Int) : Tree → Int
  | .empty => 0
  | .square w s => (w : Int) * (dot v s)^2
  | .join a b => cost v a + cost v b

def force (v : Nat → Int) : Tree → Sparse
  | .empty => []
  | .square w s => scale (w * dot v s) s
  | .join a b => merge (force v a) (force v b)

theorem energy_nn (v : State) (t : Tree) : 0 ≤ energy v t := by
  induction t with
  | empty => exact le_rfl
  | square w s => rw [energy]; positivity
  | join _ _ h g => exact add_nonneg h g

theorem cost_correct (v : FieldData) (t : Tree) :
    energy v.u t = (cost v.num t : ℝ) / (v.den : ℝ)^2 := by
  induction t with
  | empty => simp [cost,energy]
  | square w s => simp [energy,cost,dot_eval]; ring
  | join a b h g => rw [energy,cost,h,g,Int.cast_add,add_div]

theorem square_expansion (v : State) (x : FieldData) (t : Tree) :
    energy (v-x.u) t = energy v t + energy x.u t -
      2 * applyRow v (force x.num t) / (x.den : ℝ) := by
  induction t with
  | empty => simp [energy,applyRow,force]
  | square w s =>
    simp only [energy,force,scale_action,Int.cast_mul,Int.cast_natCast,row_sub,dot_eval]
    ring
  | join a b h g =>
    simp only [energy,force,merge_action,h,g]
    ring

/-- Equivalent to weak equilibrium by polarization. No matrix or computed
displacement appears on the right as an assumption. -/
def Equilibrium (t : Tree) (f : Sparse) (u : State) : Prop :=
  ∀ v : State, energy (v-u) t = energy v t + energy u t - 2*applyRow v f

def valid (t : Tree) (f : Sparse) (x : FieldData) : Bool :=
  decide (0 < x.den ∧ force x.num t = scale x.den f)

theorem valid_sound {t : Tree} {f : Sparse} {x : FieldData}
    (checked : valid t f x) : Equilibrium t f x.u := by
  obtain ⟨hp,hf⟩ := of_decide_eq_true checked
  intro v
  have nz : (x.den:ℝ) ≠ 0 := by positivity
  rw [square_expansion,hf,scale_action]
  field_simp

theorem zero_cost (t : Tree) : energy 0 t = 0 := by
  have row (r : Sparse) : applyRow 0 r = 0 := by
    induction r with
    | nil => rfl
    | cons p r ih => obtain ⟨j,a⟩ := p; simp [applyRow,ih]
  induction t with
  | empty => rfl
  | square w s => simp [energy,row]
  | join a b h g => rw [energy,h,g,zero_add]

theorem work (t : Tree) (f : Sparse) (u : State) (h : Equilibrium t f u) :
    energy u t = applyRow u f := by
  have hr := h u
  rw [sub_self, zero_cost] at hr
  linarith only [hr]

theorem lower {t : Tree} {f : Sparse} {u : State} (h : Equilibrium t f u) (v : State) :
    2*applyRow v f - energy v t ≤ applyRow u f := by
  have hn := energy_nn (v-u) t
  rw [h,work t f u h] at hn
  linarith only [hn]

theorem same {t : Tree} {f : Sparse} {v u : State}
    (h : Equilibrium t f u) (g : Equilibrium t f v) :
    applyRow u f = applyRow v f := by
  have h1 := lower h v
  have h2 := lower g u
  rw [work t f v g] at h1
  rw [work t f u h] at h2
  linarith only [h1,h2]

end LocalEdit.Trial

