module

public import LocalEdit.Board
public import LocalEdit.Tie
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Linarith

/-!
Two real load perturbations at the observation nodes. The forces in
the tree model are multiplied by 60, including both increments. The
three component solutions exist by the same support proof for all choices.
-/
@[expose] public section
noncomputable section
open LocalEdit.Beam LocalEdit.Beam.Broken LocalEdit.Trial LocalEdit.Witness
namespace LocalEdit.Robust

def forceAt (t m : ℝ) (x : State) : ℝ :=
  applyRow x load + t * applyRow x tip + m * applyRow x middle

def combine (t m : ℝ) (x y z : State) : State := x + t • y + m • z

def equilibrated (d : Choice) (t m : ℝ) (u : State) :=
  ∀ w : State, bil w u (model d) = forceAt t m w

theorem combine_ok {d : Choice} {x y z : State}
    (hx : Trial.Equilibrium (model d) load x) (hy : Trial.Equilibrium (model d) tip y)
    (hz : Trial.Equilibrium (model d) middle z) (t m : ℝ) :
    equilibrated d t m (combine t m x y z) := by
  intro w
  rw [combine,bil_flip,bil_add,bil_add,bil_smul,bil_smul,bil_flip x,bil_flip y,bil_flip z,
    equilibrium_work hx,equilibrium_work hy,equilibrium_work hz]
  rfl

theorem existence (d : Choice) (t m : ℝ) : ∃ u, equilibrated d t m u := by
  obtain ⟨y,hy⟩ := (equilibrium_existsUnique (s:=tip) (rigid d) (full_scope d)
    (by decide +kernel)).exists
  obtain ⟨z,hz⟩ := (equilibrium_existsUnique (s:=middle) (rigid d) (full_scope d)
    (by decide +kernel)).exists
  exact ⟨_,combine_ok (solves d) hy hz t m⟩

def response (d : Choice) (t m : ℝ) := (existence d t m).choose

def compliance (d : Choice) (t m : ℝ) := forceAt t m (response d t m) / 60

theorem value {d : Choice} {t m : ℝ} {u : State} (h : equilibrated d t m u) :
    60 * compliance d t m = forceAt t m u := by
  have a : equilibrated d t m (response d t m) := (existence d t m).choose_spec
  rw [compliance, ← h (response d t m),bil_flip,a]
  ring

theorem trial (d : Choice) (t m : ℝ) (v : State) :
    2*forceAt t m v - energy v (model d) ≤ 60 * compliance d t m := by
  let x := response d t m
  have hx : equilibrated d t m x := (existence d t m).choose_spec
  have h := energy_nn (v-x) (model d)
  rw [← bil_self,bil_sub,bil_flip v (v-x),bil_flip x (v-x),bil_sub,bil_sub,
    bil_self, bil_flip x v,hx,hx] at h
  rw [value hx]
  linarith only [h]

theorem exact_trial (d : Choice) (t m : ℝ) :
    2*forceAt t m (response d t m) - energy (response d t m) (model d) =
      60 * compliance d t m := by
  have hx : equilibrated d t m (response d t m) := (existence d t m).choose_spec
  rw [← bil_self,hx,value hx]
  ring

theorem permanent_tie (t m : ℝ) : compliance winner₁ t m = compliance winner₂ t m := by
  have a := trial winner₁ t m (response winner₂ t m)
  have b := trial winner₂ t m (response winner₁ t m)
  rw [same_model,exact_trial] at a
  rw [← same_model,exact_trial] at b
  linarith only [a,b]

theorem original (d : Choice) : compliance d 0 0 = objective d := by
  have h : equilibrated d 0 0 (embed (solution d)) := by
    intro w
    simp [forceAt,equilibrium_work (solves d)]
  have g := value h
  simp only [forceAt,zero_mul,add_zero] at g
  rw [objective,C,← g]; ring

def Optimal (t m : ℝ) (d : Choice) := ∀ e, compliance d t m ≤ compliance e t m

def Safe (r : ℝ) : Prop :=
  ∀ t m : ℝ, |t| ≤ r → |m| ≤ r → Optimal t m winner₁

end LocalEdit.Robust
