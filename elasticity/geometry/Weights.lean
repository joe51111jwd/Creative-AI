module

public import Repair
public import Walk
import Mathlib.Tactic.Ring
import Mathlib.Tactic.NormNum
import Mathlib.Tactic.Positivity

/-!
An integer certificate for upward-rounded square roots of the inverse
diagonal, with no supplied inverse off-diagonal data needed by a query.
-/

@[expose] public section
noncomputable section
namespace BeamCert.Grid
open Matrix LocalEdit Response

variable (g : Grid)

structure Col where
  x : g.ZField
  d : ℤ
  top : ℤ

-- Grid is an explicit parameter to the structure in the public interface.
def column (i : g.Dof) : g.ZField := Pi.single i 1

theorem column_eq (i : g.Dof) : g.values (g.column i) 1 = Pi.single i 1 := by
  funext j
  simp [column,values,Pi.single_apply]

def checkCol (scale : ℤ) (i : g.Dof) (c : g.Col) : Bool :=
  g.balanced g.whole (g.column i) 1 c.x c.d &&
    decide (0 < c.top ∧
      (c.top - 1)^2 * c.d < c.x i * scale^2 ∧ c.x i * scale^2 ≤ c.top^2 * c.d)

def rounded (scale : ℤ) (table : g.Dof → g.Col) : g.Field :=
  fun i => ((table i).top:ℝ) / scale

theorem col_bounds {scale : ℤ} (pos : 0 < scale) (i : g.Dof) (c : g.Col)
    (h : g.checkCol scale i c) :
    0 < (c.top:ℝ) ∧
    (((c.top:ℝ)-1)/scale)^2 < unit g g.whole i i ∧
    unit g g.whole i i ≤ ((c.top:ℝ)/scale)^2 := by
  rw [checkCol, Bool.and_eq_true] at h
  have eq := g.exact_solution _ _ _ _ _ h.1
  rw [column_eq] at eq
  have id : unit g g.whole i = g.values c.x c.d :=
    Matrix.mulVec_injective_of_isUnit (g.supported g.whole).isUnit
      ((columns _ _ i).trans eq.symm)
  obtain ⟨nn,lo,hi⟩ := of_decide_eq_true h.2
  have hd : 0 < (c.d:ℝ) := by exact_mod_cast (of_decide_eq_true h.1).1
  have hs : 0 < (scale:ℝ) := by exact_mod_cast pos
  rw [id,values,div_pow,div_pow]
  refine ⟨by exact_mod_cast nn,(div_lt_div_iff₀ (by positivity) hd).mpr ?_,
    (div_le_div_iff₀ hd (by positivity)).mpr ?_⟩
  · exact_mod_cast lo
  · exact_mod_cast hi

theorem certify {scale : ℤ} (pos : 0 < scale) (table : g.Dof → g.Col)
    (ok : ∀ i, g.checkCol scale i (table i)) :
    Diagonal (g.K g.whole) (g.rounded scale table) := by
  refine of_columns (g.supported _) (columns _ _) ?_ ?_
  · intro i
    exact div_nonneg (g.col_bounds pos i _ (ok i)).1.le (by exact_mod_cast pos.le)
  · intro i
    exact (g.col_bounds pos i _ (ok i)).2.2

end BeamCert.Grid
