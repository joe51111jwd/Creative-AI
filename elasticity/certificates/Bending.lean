module

public import LocalEdit.Cube
public import Mathlib.Analysis.SpecialFunctions.Pow.Real
import Mathlib.Tactic.FinCases
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.NormNum
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.Ring

/-!
A bending test on a clamped n × 1 × 1 beam of unit Kuhn cubes.
We use the actual six gradient matrices, engineering shear and unit Lamé
parameters. Each tetrahedron contributes its volume times elastic density.
The tip value alone forces an n^(3/2) lower bound on a stability constant.
-/

@[expose] public section
noncomputable section

open Matrix LocalEdit
open LocalEdit.Brick (realM real_mul)
open LocalEdit.Cube (U)
open LocalEdit.Cube.Data (grad)

namespace BeamCert.Bending

/-- Restrict the nodal displacement ((1/2 - y)x, x²/2, 0) to cube i. -/
def u (i : ℕ) : U := fun j =>
  let v := j.val / 3
  let x : ℝ := i + (v / 4 : ℕ)
  let y : ℝ := ((v / 2) % 2 : ℕ)
  if j.val % 3 = 0 then (1 / 2 - y) * x
  else if j.val % 3 = 1 then x ^ 2 / 2
  else 0

/-- Integer coefficients of twice the displacement in the basis 1, i, i². -/
def coeff : Matrix (Fin 24) (Fin 3) ℤ := Matrix.of fun j r =>
  let v := j.val / 3
  let a : ℤ := (v / 4 : ℕ)
  let b : ℤ := 1 - 2 * ((v / 2) % 2 : ℕ)
  if j.val % 3 = 0 then ![b * a, b, 0] r
  else if j.val % 3 = 1 then ![a ^ 2, 2 * a, 1] r
  else 0

/-- Positive on the three paths where x precedes y. -/
def orientation : Fin 6 → ℤ := ![1, 1, -1, -1, 1, -1]

def response (k : Fin 6) : Matrix (Fin 6) (Fin 3) ℤ :=
  !![orientation k, 0, 0;
     0, 0, 0;
     0, 0, 0;
     -orientation k, 0, 0;
     0, 0, 0;
     0, 0, 0]

theorem u_coeff (i : ℕ) :
    u i = (1 / 2 : ℝ) • (realM coeff *ᵥ ![1, (i : ℝ), (i : ℝ) ^ 2]) := by
  funext j
  by_cases h : j.val % 3 = 0
  · norm_num [u, coeff, -Int.natCast_ediv, -Int.natCast_emod,
      Int.cast_natCast, h, realM, mulVec, dotProduct, Fin.sum_univ_succ]
    ring
  by_cases g : j.val % 3 = 1
  · norm_num [u, coeff, -Int.natCast_ediv, -Int.natCast_emod,
      Int.cast_natCast, h, g, realM, mulVec, dotProduct, Fin.sum_univ_succ]
    ring
  simp [u, coeff, h, g, realM, mulVec, dotProduct]

set_option maxHeartbeats 4000000 in
set_option maxRecDepth 32768 in
theorem gradient_coeff (k : Fin 6) : grad k * coeff = response k := by
  apply Brick.Data.checked
  exact (by decide +kernel : ∀ t, Brick.Data.checkEntries (grad t * coeff) (response t) = true) k

/-- The only nonzero strains are axial strain and its opposite xy shear. -/
theorem strain (i : ℕ) (k : Fin 6) :
    realM (grad k) *ᵥ u i =
    ![(orientation k : ℝ) / 2, 0, 0, -(orientation k : ℝ) / 2, 0, 0] := by
  rw [u_coeff, mulVec_smul, mulVec_mulVec, ← real_mul, gradient_coeff]
  funext j
  fin_cases j <;>
    norm_num [realM, response, mulVec, dotProduct, Fin.sum_univ_succ] <;> ring

theorem density_one (i : ℕ) (k : Fin 6) :
    density 1 1 (realM (grad k) *ᵥ u i) = 1 := by
  rw [strain]
  fin_cases k <;> norm_num [density, orientation]

def cubeEnergy (v : U) : ℝ :=
  ∑ k : Fin 6, (1 / 6 : ℝ) * density 1 1 (realM (grad k) *ᵥ v)

theorem cube_energy (i : ℕ) : cubeEnergy (u i) = 1 := by
  norm_num [cubeEnergy, density_one]

/-- Four vertices and three coordinates on each transverse face. -/
def left (v : U) (j : Fin 12) : ℝ := v ⟨j.val, by omega⟩
def right (v : U) (j : Fin 12) : ℝ := v ⟨12 + j.val, by omega⟩

theorem clamp : left (u 0) = 0 := by
  funext j
  have h : j.val / 3 / 4 = 0 := by omega
  simp [left, u, h]

theorem trace (i : ℕ) : right (u i) = left (u (i + 1)) := by
  funext j
  have hx : (12 + j.val) / 3 / 4 = 1 := by omega
  have hy : (12 + j.val) / 3 / 2 % 2 = j.val / 3 / 2 % 2 := by omega
  have hl : j.val / 3 / 4 = 0 := by omega
  have hc : (12 + j.val) % 3 = j.val % 3 := by omega
  simp only [right, left, u, hx, hy, hl, hc, Nat.cast_add, Nat.cast_one, Nat.cast_zero, add_zero]

/-- The transverse deflection agrees at all four vertices of the right face. -/
theorem tip_face (i : ℕ) (j : Fin 4) :
    right (u i) ⟨3 * j.val + 1, by omega⟩ = ((i : ℝ) + 1) ^ 2 / 2 := by
  have hx : (12 + (3 * j.val + 1)) / 3 / 4 = 1 := by omega
  have hc : (12 + (3 * j.val + 1)) % 3 = 1 := by omega
  simp [right, u, hx, hc]

abbrev Beam (n : ℕ) := Fin n → U

def Admissible {n : ℕ} (w : Beam n) : Prop :=
  (∀ i : Fin n, i.val = 0 → left (w i) = 0) ∧
  ∀ i j : Fin n, i.val + 1 = j.val → right (w i) = left (w j)

def beam (n : ℕ) : Beam n := fun i => u i.val

theorem admissible (n : ℕ) : Admissible (beam n) := by
  constructor
  · intro i hi
    simpa only [beam, hi] using clamp
  · intro i j hij
    simpa only [beam, hij] using trace i.val

def energy {n : ℕ} (w : Beam n) : ℝ := ∑ i : Fin n, cubeEnergy (w i)

theorem beam_energy (n : ℕ) : energy (beam n) = (n : ℝ) := by
  simp [energy, beam, cube_energy]

def tipValue {n : ℕ} (hn : 0 < n) (w : Beam n) : ℝ :=
  right (w ⟨n - 1, by omega⟩) 1

theorem tip {n : ℕ} (hn : 0 < n) :
    tipValue hn (beam n) = (n : ℝ) ^ 2 / 2 := by
  have h : ((n - 1 : ℕ) : ℝ) + 1 = n := by
    exact_mod_cast (show n - 1 + 1 = n by omega)
  have e : (⟨3 * (0 : Fin 4).val + 1, by decide⟩ : Fin 12) = 1 := by decide
  simpa only [tipValue, beam, h, e] using tip_face (n - 1) 0

/-- Any stability estimate covering even this one tip component on all
clamped conforming fields needs a coefficient of at least n sqrt(n) / 2. -/
theorem stability_lower_bound {n : ℕ} (hn : 0 < n) {C : ℝ}
    (bound : ∀ w : Beam n, Admissible w → |tipValue hn w| ≤ C * Real.sqrt (energy w)) :
    (n : ℝ) * Real.sqrt n / 2 ≤ C := by
  have hn' : (0 : ℝ) < n := by exact_mod_cast hn
  have hs : 0 < Real.sqrt n := Real.sqrt_pos.2 hn'
  have h := bound (beam n) (admissible n)
  rw [tip, beam_energy, abs_of_nonneg (by positivity)] at h
  apply (mul_le_mul_iff_left₀ hs).mp
  calc
    (n : ℝ) * Real.sqrt n / 2 * Real.sqrt n = (n : ℝ) * (Real.sqrt n)^2 / 2 := by ring
    _ = (n : ℝ)^2 / 2 := by rw [Real.sq_sqrt hn'.le]; ring
    _ ≤ C * Real.sqrt n := h

/-- A componentwise stability estimate at every node of the beam. -/
def Stable (n : ℕ) (C : ℝ) : Prop :=
  ∀ w : Beam n, Admissible w → ∀ i : Fin n, ∀ j : Fin 24,
    |w i j| ≤ C * Real.sqrt (energy w)

theorem coordinate_lower_bound {n : ℕ} (hn : 0 < n) {C : ℝ} (bound : Stable n C) :
    (n : ℝ) * Real.sqrt n / 2 ≤ C := by
  apply stability_lower_bound hn
  intro w hw
  unfold tipValue right
  exact bound w hw _ _

/-- Even an estimate required only beyond some finite length must have
exponent at least 3/2 if its prefactor is independent of length. -/
theorem exponent_lower_bound {C p : ℝ} {n₀ : ℕ}
    (bound : ∀ n : ℕ, n₀ ≤ n → Stable n (C * (n : ℝ) ^ p)) :
    (3 / 2 : ℝ) ≤ p := by
  by_contra h
  let d : ℝ := 3 / 2 - p
  have hd : 0 < d := sub_pos.mpr (lt_of_not_ge h)
  let X := max (2 * C) 1
  have hX : 0 < X := lt_of_lt_of_le zero_lt_one (le_max_right _ _)
  obtain ⟨n, hn⟩ := exists_nat_gt (max (n₀ : ℝ) (X ^ (1 / d)))
  have hn₀ : n₀ < n := by exact_mod_cast (lt_of_le_of_lt (le_max_left _ _) hn)
  have hn' : 0 < n := by omega
  have hnR : (0 : ℝ) < n := by exact_mod_cast hn'
  have large : 2 * C < (n : ℝ) ^ d := by
    calc
      2 * C ≤ X := le_max_left _ _
      _ = (X ^ (1 / d)) ^ d := by
        rw [← Real.rpow_mul hX.le, one_div, inv_mul_cancel₀ hd.ne', Real.rpow_one]
      _ < _ := Real.rpow_lt_rpow (Real.rpow_nonneg hX.le _)
        (lt_of_le_of_lt (le_max_right _ _) hn) hd
  have strict : 2 * C * (n : ℝ) ^ p < (n : ℝ) * Real.sqrt n := by
    calc
      _ < (n : ℝ) ^ d * (n : ℝ) ^ p :=
        mul_lt_mul_of_pos_right large (Real.rpow_pos_of_pos hnR p)
      _ = _ := by
        have power : d + p = 1 + 1 / 2 := by unfold d; ring
        rw [← Real.rpow_add hnR, power, Real.rpow_add hnR, Real.rpow_one,
          Real.sqrt_eq_rpow]
  linarith only [strict, coordinate_lower_bound hn' (bound n hn₀.le)]

end BeamCert.Bending
