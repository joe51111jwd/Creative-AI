module

public import LocalEdit.Ranking
public import LocalEdit.Supported
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.NormNum

/-!
Every one of the 6⁴ choices has a unique physical solution. The two
geometrically distinct minimizing choices are the only winners, with a
strict certified gap to the next compliance. Both common test fields are
necessary even if candidates may rescale a shared direction arbitrarily.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Beam
open LocalEdit.Trial Cert

theorem optimal :
    objective winner₁ = objective winner₂ ∧
    676709040779505/10^15 < objective winner₁ ∧ objective winner₁ < 676709040779507/10^15 ∧
    676783469665113/10^15 < objective next ∧ objective next < 676783469665115/10^15 ∧
    objective winner₁ + 7/100000 < objective next ∧
    (∀ d, rest d → objective next < objective d) ∧
    (∀ d, (∀ e, objective d ≤ objective e) ↔ d=winner₁ ∨ d=winner₂) := by
  obtain ⟨x,y,h1,h2,h3,a,b,c,g,gap,below,_,hc⟩ := verified_ranking
  have e1 : objective winner₁ = C x := congrArg (· / 60) (same (solves _) h1)
  have e2 : objective winner₂ = C x := congrArg (· / 60) (same (solves _) h2)
  have e3 : objective next = C y := congrArg (· / 60) (same (solves _) h3)
  have other (d : Choice) (hd : rest d) : C y < objective d := by
    rcases hc d _ (solves d) with h|h|h
    · rcases h.1 with ha|hb
      · exact (hd.1 ha).elim
      · exact (hd.2.1 hb).elim
    · exact (hd.2.2 h.1).elim
    · exact below.trans h.2
  have loses (d : Choice) (ha : d ≠ winner₁) (hb : d ≠ winner₂) : C x < objective d := by
    have p : C x < C y := by linarith only [gap]
    by_cases hn : d=next
    · rwa [hn,e3]
    · exact p.trans (other _ ⟨ha,hb,hn⟩)
  refine ⟨e1.trans e2.symm,e1.symm ▸ a,e1.symm ▸ b,e3.symm ▸ c,e3.symm ▸ g,
    ?_,?_,?_⟩
  · rwa [e1,e3]
  · rw [e3]; exact other
  intro d
  constructor
  · intro h
    by_contra! s
    have q := h winner₁
    rw [e1] at q
    exact (loses d s.1 s.2).not_ge q
  · intro hd e
    have win : objective d = C x := hd.elim (fun p => p.symm ▸ e1) (fun p => p.symm ▸ e2)
    rw [win]
    by_cases he : e=winner₁
    · rw [he,e1]
    by_cases hf : e=winner₂
    · rw [hf,e2]
    exact (loses e he hf).le

theorem two_needed_even_with_scaling (v : State) :
    ∃ d, rest d ∧ ∀ t : ℝ, trialValue d (t • v) < objective winner₁ := by
  have h (u : State) :
      trialValue left u + trialValue right u < 2 * objective winner₁ := by
    have m := lower (valid_sound pair_ok) u
    rw [scale_action,energy,scale_action] at m
    have c := pair_ub
    unfold C at c
    unfold trialValue
    norm_num at m
    linarith only [m,c,optimal.2.1]
  rcases le_total (energy v (model left)) (energy v (model right)) with hl|hr
  · refine ⟨right,by unfold rest; decide +kernel,?_⟩
    intro t
    have ht : trialValue right (t • v) ≤ trialValue left (t • v) := by
      unfold trialValue
      rw [energy_smul,energy_smul]
      exact div_le_div_of_nonneg_right (sub_le_sub_left (mul_le_mul_of_nonneg_left hl
        (sq_nonneg t)) _) (by norm_num)
    linarith only [ht,h (t • v)]
  · refine ⟨left,by unfold rest; decide +kernel,?_⟩
    intro t
    have ht : trialValue left (t • v) ≤ trialValue right (t • v) := by
      unfold trialValue
      rw [energy_smul,energy_smul]
      exact div_le_div_of_nonneg_right (sub_le_sub_left (mul_le_mul_of_nonneg_left hr
        (sq_nonneg t)) _) (by norm_num)
    linarith only [ht,h (t • v)]

end LocalEdit.Beam
