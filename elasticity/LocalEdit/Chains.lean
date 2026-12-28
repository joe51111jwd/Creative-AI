module

public import LocalEdit.Energy
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring

/-! Additive local certificates, screening, and accumulation of successive bounds. -/
@[expose] public section
noncomputable section
open Matrix

namespace LocalEdit

variable {N P I : Type*} [Fintype N] [Fintype P] [Fintype I]

theorem local_work_bound {L : Matrix P P ℝ} (hL : L.PosSemidef) (R : Matrix P N ℝ)
    (x : N → ℝ) (z : P → ℝ) :
    2 * (x ⬝ᵥ Rᵀ *ᵥ L *ᵥ z) ≤ a L z z + a L (R *ᵥ x) (R *ᵥ x) := by
  have h := energy_nonneg hL (z - R *ᵥ x)
  have sym := a_symm hL z (R *ᵥ x)
  unfold a at *
  rw [mulVec_sub, sub_dotProduct, dotProduct_sub, dotProduct_sub] at h
  rw [dotProduct_transpose_mulVec, dotProduct_comm (L *ᵥ _)]
  linarith only [h, sym]

/-- A family may share nodes. It must not count a piece of energy twice unless
the summed domination inequality has independently been proved. -/
theorem sum_patch_bound (K : Matrix N N ℝ) (L : I → Matrix P P ℝ)
    (R : I → Matrix P N ℝ) (z : I → P → ℝ) (e : N → ℝ)
    (hL : ∀ i, (L i).PosSemidef)
    (dom : ∀ v, ∑ i, a (L i) (R i *ᵥ v) (R i *ᵥ v) ≤ a K v v)
    (bal : K *ᵥ e = ∑ i, (R i)ᵀ *ᵥ L i *ᵥ z i) :
    a K e e ≤ ∑ i, a (L i) (z i) (z i) := by
  have h := Finset.sum_le_sum (s := Finset.univ)
    (fun i _ => local_work_bound (hL i) (R i) e (z i))
  rw [← Finset.mul_sum, ← dotProduct_sum, ← bal, Finset.sum_add_distrib] at h
  have he := dom e
  unfold a at *
  linarith only [h, he]

/-- If the stiffness change factors through the new local stiffness, it is
invisible to every local free mode. This is an exact rank certificate. -/
theorem range_preserves_support {K0 K : Matrix N N ℝ} (L : I → Matrix P P ℝ)
    (R : I → Matrix P N ℝ) (Z : I → Matrix P P ℝ)
    (old : K0.PosDef) (new : K.PosSemidef) (hL : ∀ i, (L i).PosSemidef)
    (dom : ∀ v, ∑ i, a (L i) (R i *ᵥ v) (R i *ᵥ v) ≤ a K v v)
    (change : ∀ v, K0 *ᵥ v - K *ᵥ v = ∑ i, (R i)ᵀ *ᵥ L i *ᵥ Z i *ᵥ R i *ᵥ v) :
    K.PosDef := by
  refine posDef_iff_dotProduct_mulVec.mpr ⟨new.isHermitian, fun v hv => ?_⟩
  have h0 : 0 < a K0 v v := by simpa [a] using old.dotProduct_mulVec_pos hv
  have h1 := energy_nonneg new v
  suffices h : 0 < a K v v by simpa [a] using h
  by_contra! h2
  have hz : ∀ i, L i *ᵥ R i *ᵥ v = 0 := by
    intro i
    have hup := (Finset.single_le_sum (f := fun j => a (L j) (R j *ᵥ v) (R j *ᵥ v))
      (fun j _ => energy_nonneg (hL j) _) (Finset.mem_univ i)).trans ((dom v).trans h2)
    have heq := le_antisymm hup (energy_nonneg (hL i) _)
    apply (hL i).dotProduct_mulVec_zero_iff.mp
    simpa [a] using heq
  have hwork : a K0 v v - a K v v = 0 := by
    unfold a
    rw [← dotProduct_sub, change, dotProduct_sum]
    apply Finset.sum_eq_zero
    intro i _
    rw [dotProduct_transpose_mulVec, dotProduct_comm (L i *ᵥ _)]
    change a (L i) (R i *ᵥ v) _ = 0
    rw [a_symm (hL i), a, hz, dotProduct_zero]
  linarith

/-- If using bounds on *increments*, endpoint sums telescope. -/
theorem telescope (val lo hi : ℕ → ℝ) (n : ℕ)
    (hb : ∀ i < n, lo i ≤ val (i+1) - val i ∧ val (i+1) - val i ≤ hi i) :
    val 0 + ∑ i ∈ Finset.range n, lo i ≤ val n ∧
      val n ≤ val 0 + ∑ i ∈ Finset.range n, hi i := by
  have lower := Finset.sum_le_sum (s := Finset.range n)
    (fun i h => (hb i (Finset.mem_range.mp h)).1)
  have upper := Finset.sum_le_sum (s := Finset.range n)
    (fun i h => (hb i (Finset.mem_range.mp h)).2)
  rw [Finset.sum_range_sub val] at lower upper
  constructor <;> linarith

theorem width_adds (l h : ℝ) (lo hi : ℕ → ℝ) (n : ℕ) :
    (h + ∑ i ∈ Finset.range n, hi i) - (l + ∑ i ∈ Finset.range n, lo i) =
      h-l + ∑ i ∈ Finset.range n, (hi i - lo i) := by
  rw [Finset.sum_sub_distrib]
  ring

/-- Minimizing with ties allowed to be discarded. -/
theorem prune {candidate incumbent lower upper : ℝ}
    (lo : lower ≤ candidate) (hi : incumbent ≤ upper) (cut : upper ≤ lower) :
    ¬ candidate < incumbent :=
  not_lt.mpr (hi.trans (cut.trans lo))

/-- A candidate that could be feasible and strictly better must be retained.
The incumbent is certified feasible by a separate upper test. -/
theorem constrained_prune {candidate incumbent lower upper s sLow limit sBest sHigh : ℝ}
    (lo : lower ≤ candidate) (hi : incumbent ≤ upper) (hs : sLow ≤ s)
    (hbest : sBest ≤ sHigh) (feasible : sHigh ≤ limit)
    (cut : upper ≤ lower ∨ limit < sLow) :
    sBest ≤ limit ∧ ¬ (s ≤ limit ∧ candidate < incumbent) := by
  refine ⟨hbest.trans feasible, ?_⟩
  rintro ⟨hs',better⟩
  rcases cut with c | c
  · exact prune lo hi c better
  · exact (not_lt.mpr (hs.trans hs')) c

end LocalEdit

