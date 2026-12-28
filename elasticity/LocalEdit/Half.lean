module

public import LocalEdit.FiniteWidths
import Mathlib.Tactic.Linarith

/-!
A lower bound on a family drawn from a finite set of element shapes.
Any valid factor-two upper certificate must probe over half of the groups
on the nominal input. Even an algorithm asked to certify just one of the
three output types is subject to this lower bound.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Column.FiniteWidths

inductive Output where
  | compliance
  | displacement
  | stress

variable {m : ℕ}

def value (ε : ℝ) (d : Data m) (u : Field (4*m)) : Output → ℝ
  | .compliance => load (4*m) u
  | .displacement => (u 0).1
  | .stress => peak (total ε (widths d) u)

/-- Soundness on all binary inputs and accuracy only on the wide input.
An interval [L,U] with U ≤ 2L for a positive quantity satisfies the
second assumption as soon as its lower endpoint is sound. -/
theorem inspect_half (hm : 0 < m) (p : Procedure m) (s : Output)
    {ε : ℝ} (hε : ε^4 ≤ 1)
    (sound : ∀ d, allowed d → ∀ u, solved (widths d) u → value ε d u s ≤ p.upper d)
    (accurate : ∀ u, solved (widths (wide m)) u →
      p.upper (wide m) ≤ 2 * value ε (wide m) u s) :
    m < 2 * (p.path (wide m)).toFinset.card := by
  by_contra! hbad
  let seen := (p.path (wide m)).toFinset
  let free := Finset.univ \ seen
  have hk : m ≤ 2 * free.card := by
    have eq : free.card = m - seen.card := by
      rw [Finset.card_sdiff_of_subset (Finset.subset_univ _), Finset.card_univ,
        Fintype.card_fin]
    change 2*seen.card ≤ m at hbad
    omega
  have hagree (i : Fin m) (hi : i ∈ p.path (wide m)) : hidden free i = wide m i := by
    have hs : i ∈ seen := List.mem_toFinset.mpr hi
    have hn : i ∉ free := by simp [free,hs]
    simp [hidden,wide,hn]
  have he := (p.transcript hagree).1
  obtain ⟨u,hu,_⟩ := stable (ok (d:=wide m) (fun _ => Or.inl rfl))
  obtain ⟨v,hv,_⟩ := stable (ok (hidden_allowed free))
  have ha := accurate u hu
  have hb := sound _ (hidden_allowed free) v hv
  rw [he] at hb
  obtain ⟨hc,hx,hs⟩ := separated hm free hk hu hv hε
  have good : value ε (hidden free) v s ≤ 2 * value ε (wide m) u s := hb.trans ha
  cases s with
  | compliance => exact hc.not_ge good
  | displacement => exact hx.not_ge good
  | stress => exact hs.not_ge good

end LocalEdit.Column.FiniteWidths
