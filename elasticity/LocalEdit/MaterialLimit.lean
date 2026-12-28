module

public import LocalEdit.Cube
import Mathlib.Tactic.FinCases
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring
import Mathlib.Tactic.NormNum

/-!
The sharp cube constant from the equal-Lamé example cannot be uniform
in the bulk-to-shear ratio. The witness has only u_y(1,0,0) nonzero.
In lexicographic vertex/component order this is column 13.
-/
@[expose] public section
noncomputable section
open Matrix
namespace LocalEdit.Cube.MaterialLimit
open Data

def v : U := Pi.single 13 1

def strain (k : Fin 6) := Brick.realM (grad k) *ᵥ v

theorem column (k : Fin 6) (i : Fin 6) : strain k i = (grad k i 13:ℝ) := by
  simp [strain,v,mulVec,dotProduct,Pi.single_apply,Brick.realM]

def e (k : Fin 6) : Fin 6 → ℤ :=
  if k=0 then ![0,-1,0,1,0,0] else if k=1 then ![0,0,0,1,-1,0] else 0

theorem check : ∀ k i : Fin 6, grad k i 13 = e k i := by decide +kernel

theorem value (k : Fin 6) : strain k = fun i => (e k i : ℝ) := by
  funext i; rw [column,check]

def work (l m : ℝ) (k : Fin 6) :=
  a (Elasticity.element l m (1/6) (Brick.realM (grad k))) v v

def remaining (l m : ℝ) :=
  work l m 1 + work l m 2 + work l m 3 + work l m 4 + work l m 5

theorem formula (l m : ℝ) (k : Fin 6) :
    work l m k = if k=0 then (l+3*m)/6 else if k=1 then 2*m/6 else 0 := by
  rw [work, Elasticity.element_work]
  change (1/6:ℝ) * density l m (strain k) = _
  rw [value]
  fin_cases k <;> norm_num [density,e] <;> ring

theorem exact_values (l m : ℝ) :
    remaining l m = 2*m/6 ∧
    work l m 0 + remaining l m = (l+5*m)/6 := by
  norm_num [remaining,formula]
  ring

theorem no_uniform (K : ℝ) : ∃ l : ℝ, 0 < l ∧ 0 < remaining l 1 ∧
    K * remaining l 1 < work l 1 0 + remaining l 1 := by
  let l := 2*|K|+1
  refine ⟨l,by unfold l; positivity,?_,?_⟩
  · rw [(exact_values _ _).1]; norm_num
  · rw [(exact_values _ _).2,(exact_values _ _).1]
    unfold l; linarith only [le_abs_self K]

end LocalEdit.Cube.MaterialLimit
