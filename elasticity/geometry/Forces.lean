module

public import Lower
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.Ring

/-!
Diagonal compliances give the *best* constant in two different norms.
The concrete example then gives a lower bound on the actual response
to a unit point load on every n × 2 × 2 beam.
-/
@[expose] public section
noncomputable section
open LocalEdit Matrix

namespace BeamCert.Response

variable {N : Type*} [Fintype N] [DecidableEq N]
variable {A : Matrix N N ℝ} {R : N → N → ℝ}

def Columns (A : Matrix N N ℝ) (R : N → N → ℝ) :=
  ∀ i, A *ᵥ R i = Pi.single i 1

theorem pairing (h : Columns A R) (v : N → ℝ) (i : N) : a A v (R i) = v i := by
  rw [a, h i, dotProduct_single, mul_one]

theorem point_energy (hp : A.PosDef) (h : Columns A R) (v : N → ℝ) (i : N) :
    (v i)^2 ≤ R i i * a A v v := by
  have hs := energy_cs hp v (R i)
  rw [pairing h, pairing h, mul_comm] at hs
  exact hs

theorem diag_nn (hp : A.PosDef) (h : Columns A R) (i : N) : 0 ≤ R i i :=
  (energy_nonneg hp.posSemidef _).trans_eq (pairing h (R i) i)

def EnergyBound (A : Matrix N N ℝ) (L : ℝ) :=
  ∀ (v : N → ℝ) i, (v i)^2 ≤ L * a A v v

def ResidualBound (A : Matrix N N ℝ) (L : ℝ) :=
  ∀ (v : N → ℝ) i, |v i| ≤ L * ∑ j, |(A *ᵥ v) j|

theorem energy_of_diagonal {L : ℝ} (hp : A.PosDef) (h : Columns A R)
    (diag : ∀ i, R i i ≤ L) : EnergyBound A L := by
  intro v i
  exact (point_energy hp h v i).trans
    (mul_le_mul_of_nonneg_right (diag i) (energy_nonneg hp.posSemidef v))

theorem diagonal_of_energy {L : ℝ} (hp : A.PosDef) (h : Columns A R)
    (bd : EnergyBound A L) (i : N) : R i i ≤ L := by
  have pos : 0 < a A (R i) (R i) := by
    have nz : R i ≠ 0 := by
      intro z
      have hi := congrFun (h i) i
      simp [z] at hi
    unfold a
    simpa only [star_trivial] using hp.dotProduct_mulVec_pos nz
  have b := bd (R i) i
  rw [pairing h] at pos b
  exact (mul_le_mul_iff_left₀ pos).mp (by simpa only [sq] using b : R i i * R i i ≤ L * R i i)

theorem residual_of_diagonal {L : ℝ} (hp : A.PosDef) (h : Columns A R)
    (diag : ∀ i, R i i ≤ L) : ResidualBound A L := by
  intro v i
  have hL := (diag_nn hp h i).trans (diag i)
  have col (j : N) : |R i j| ≤ L := by
    have b := energy_of_diagonal hp h diag (R i) j
    rw [pairing h] at b
    apply (sq_le_sq₀ (abs_nonneg _) hL).mp
    rw [sq_abs, sq L]
    exact b.trans (mul_le_mul_of_nonneg_left (diag i) hL)
  rw [← pairing h v i, a_symm hp.posSemidef, a, dotProduct, Finset.mul_sum]
  apply (Finset.abs_sum_le_sum_abs _ _).trans
  apply Finset.sum_le_sum
  intro j _
  rw [abs_mul]
  exact mul_le_mul_of_nonneg_right (col j) (abs_nonneg _)

theorem diagonal_of_residual {L : ℝ} (h : Columns A R)
    (bd : ResidualBound A L) (i : N) : R i i ≤ L := by
  have hi := bd (R i) i
  rw [h i] at hi
  refine (le_abs_self _).trans ?_
  simpa [Pi.single_apply,apply_ite abs] using hi

/-- Exact characterization, including sharpness by an actual column. -/
theorem exact_norm (hp : A.PosDef) (h : Columns A R) (L : ℝ) :
    (EnergyBound A L ↔ ∀ i, R i i ≤ L) ∧
    (ResidualBound A L ↔ ∀ i, R i i ≤ L) :=
  ⟨⟨diagonal_of_energy hp h, energy_of_diagonal hp h⟩,
    ⟨diagonal_of_residual h, residual_of_diagonal hp h⟩⟩

theorem attained [Nonempty N] (hp : A.PosDef) (h : Columns A R) :
    ∃ j, ResidualBound A (R j j) ∧ EnergyBound A (R j j) ∧
      (∀ L, ResidualBound A L → R j j ≤ L) ∧ (∀ L, EnergyBound A L → R j j ≤ L) := by
  obtain ⟨j,_,top⟩ := Finset.exists_max_image Finset.univ (fun i => R i i) Finset.univ_nonempty
  have largest : ∀ i, R i i ≤ R j j := fun i => top i (Finset.mem_univ i)
  exact ⟨j,residual_of_diagonal hp h largest,energy_of_diagonal hp h largest,
    fun _ b => diagonal_of_residual h b j,fun _ b => diagonal_of_energy hp h b j⟩

section Grid
variable (g : Grid) (m : g.Mask)

def unit (i : g.Dof) := g.solution m (Pi.single i 1)

theorem columns : Columns (g.K m) (unit g m) := fun _ => g.solves _ _

theorem upper : ResidualBound (g.K m) (coefficient g.nx ^ 2) := by
  have h := columns g m
  apply residual_of_diagonal (g.supported m) h
  apply diagonal_of_energy (g.supported m) h
  intro v i
  have b := (sq_le_sq₀ (abs_nonneg _)
    (mul_nonneg (coefficient_nonneg _) (Real.sqrt_nonneg _))).mpr (g.stable m v i)
  rw [sq_abs,mul_pow,Real.sq_sqrt (energy_nonneg (g.psd m) v)] at b
  exact b

end Grid

open Rect

/-- Concentrating an ordinary unit load suffices for cubic growth. -/
theorem actual_load {n : ℕ} (hn : 0 < n) :
    (n : ℝ)^3/28 ≤ unit (beam n) (intact n) (tip hn) (tip hn) := by
  have h := point_energy ((beam n).supported (intact n)) (columns _ _) (bend n) (tip hn)
  rw [tip_value, beam_energy] at h
  have p : (0:ℝ) < n := by exact_mod_cast hn
  apply (mul_le_mul_iff_left₀ p).mp
  linarith only [h]

theorem cubic {n : ℕ} (hn : 0 < n) (L : ℝ)
    (allowed : ResidualBound ((beam n).K (intact n)) L) :
    (n : ℝ)^3 / 28 ≤ L :=
  (actual_load hn).trans (diagonal_of_residual (columns _ _) allowed (tip hn))

end BeamCert.Response
