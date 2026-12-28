module

public import LocalEdit.LoadCuts
public import LocalEdit.LoadTrials
public import LocalEdit.LoadExact
public import LocalEdit.LoadRegion
import Mathlib.Tactic.Ring
import Mathlib.Tactic.NormNum
import Mathlib.Tactic.FieldSimp
import Mathlib.Tactic.Linarith

/-!
A closed-form quadratic switch verified from only two contenders. For
small perturbations all 1,296 linearly elastic beams must be considered.
The two trial families certify exclusion of all 1,293 other candidates at
every point of the real square, so the threshold is sharp, not sampled.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Robust
open Beam

theorem certificate : Certificate change := by
  refine ⟨change_inc,?_,?_⟩
  · have h : (0:ℝ) < bestDen := by exact_mod_cast best_pos
    have g : (0:ℝ) < nextDen := by exact_mod_cast next_pos
    refine ⟨60*(bestDen:ℝ)*nextDen,by positivity,?_⟩
    intro t m
    rw [← change_eq,delta_eq,← exact_value nextLoad next_valid,← exact_value bestLoad best_valid]
    ring
  intro d hd t m ht hm
  exact exclusion checked0 checked1 best_valid best_pos allCuts hd ht hm

theorem radius_exact :
    ∃ r : ℝ, 8079315485070909/10^18 < r ∧ r < 8079315485070910/10^18 ∧
      change.atLoad (-r) (-r) = 0 ∧ Region r := by
  apply isolate certificate (by norm_num) (by norm_num) (by norm_num)
  · have h : (0:ℝ) < (change.diagonal 8079315485070909 (10^18):ℝ) :=
      by exact_mod_cast left_sign
    rw [diagonal_eq _ _ _ (by norm_num)] at h
    simp only [Int.cast_pow,Int.cast_ofNat,neg_div] at h
    exact pos_of_mul_pos_right h (sq_nonneg _)
  · have h : (change.diagonal 8079315485070910 (10^18):ℝ) < 0 :=
      by exact_mod_cast right_sign
    rw [diagonal_eq _ _ _ (by norm_num)] at h
    simp only [Int.cast_pow,Int.cast_ofNat,neg_div] at h
    exact neg_of_mul_neg_right h (sq_nonneg _)

/-- An explicit near-threshold test and a losing counterexample. -/
theorem switch :
    Safe (8/1000) ∧
    (∀ d : Choice, Optimal (-81/10000) (-81/10000) d ↔ d=Beam.next) := by
  obtain ⟨r,l,h,_,g⟩ := radius_exact
  refine ⟨(g.1 _ (by norm_num)).mpr (by linarith only [l]),?_⟩
  rw [neg_div]
  exact g.2.2 (81/10000) (by linarith only [h]) (by norm_num)

end LocalEdit.Robust
