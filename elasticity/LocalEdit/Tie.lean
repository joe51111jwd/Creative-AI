module

public import LocalEdit.Supported
import Mathlib.Tactic.Ring

/-! Swapping the two holes at the clamped end leaves all free element
strain forms unchanged. This proof depends only on the beam geometry. -/
@[expose] public section
namespace LocalEdit.Beam
open Trial Witness

theorem equal_work (v : State) : energy v (cube 0 3) = energy v (cube 0 5) := by
  have e : cube 0 3 = .join
      (.join (.join (tet 0 0) (tet 0 1)) (.join (tet 0 2) .empty))
      (.join (tet 0 4) (tet 0 5)) := rfl
  have f : cube 0 5 = .join
      (.join (.join (tet 0 0) (tet 0 1)) (.join (tet 0 2) (tet 0 3)))
      (.join (tet 0 4) .empty) := rfl
  rw [e,f]
  simp only [energy,tied_tet]
  ring

theorem same_model (v : State) : energy v (model winner₁) = energy v (model winner₂) :=
  congrArg (fun r => energy v common + ((r + energy v (cube 5 0)) +
    (energy v (cube 12 4) + energy v (cube 29 2)))) (equal_work v)

theorem geometric_tie : objective winner₁ = objective winner₂ := by
  have h : Trial.Equilibrium (model winner₂) load (embed (solution winner₁)) := by
    intro v
    rw [← same_model,← same_model,← same_model]
    exact solves winner₁ v
  exact congrArg (· / 60) (same h (solves winner₂))

end LocalEdit.Beam
