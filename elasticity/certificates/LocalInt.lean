module

public import CubeNorm
import Mathlib.Tactic.FinCases
import Mathlib.Tactic.Ring
import Mathlib.Tactic.NormNum

/-!
An integer local evaluator for the unit Kuhn cube. Its displacement array
uses the same lexicographic vertex, then component, ordering as CubeNorm.
Only the proof layer uses finite sums and real matrices. The evaluator
takes nine directed differences per tetrahedron and sums the surviving
terms of the signed transpose at each output coordinate.
-/

@[expose] public section
open LocalEdit Matrix

namespace BeamCert.IntCell

def sum6 (f : Fin 6 → ℤ) : ℤ := f 0 + f 1 + f 2 + f 3 + f 4 + f 5

def slot (v : ℕ) (t : Fin 3) : Fin 24 :=
  Fin.ofNat 24 (3 * v + t.val)

/-- Component t, derivative along axis r. -/
def difference (x : Fin 24 → ℤ) (k : Fin 6) (t r : Fin 3) : ℤ :=
  x (slot (Cube.Data.high k r) t) - x (slot (Cube.Data.low k r) t)

def components (x : Fin 24 → ℤ) (k : Fin 6) : Fin 6 → ℤ :=
  let p := difference x k
  ![p 0 0, p 1 1, p 2 2, p 0 1 + p 1 0, p 1 2 + p 2 1, p 0 2 + p 2 0]

/-- Lamé parameters equal to one and engineering shears in slots 3,4,5. -/
def pack (a b c xy yz xz : ℤ) (i : Fin 6) : ℤ :=
  let tr := a + b + c
  match i.val with
  | 0 => tr + 2*a
  | 1 => tr + 2*b
  | 2 => tr + 2*c
  | 3 => xy
  | 4 => yz
  | _ => xz

/-- The six paths spelled out so kernel reduction sees literal indices. -/
def pathStress (x : Fin 24 → ℤ) (k : Fin 6) : Fin 6 → ℤ :=
  match k.val with
  | 0 => pack (x 12 - x 0) (x 19 - x 13) (x 23 - x 20)
      ((x 18 - x 12) + (x 13 - x 1))
      ((x 22 - x 19) + (x 20 - x 14))
      ((x 21 - x 18) + (x 14 - x 2))
  | 1 => pack (x 12 - x 0) (x 22 - x 16) (x 17 - x 14)
      ((x 21 - x 15) + (x 13 - x 1))
      ((x 16 - x 13) + (x 23 - x 17))
      ((x 15 - x 12) + (x 14 - x 2))
  | 2 => pack (x 18 - x 6) (x 7 - x 1) (x 23 - x 20)
      ((x 6 - x 0) + (x 19 - x 7))
      ((x 22 - x 19) + (x 8 - x 2))
      ((x 21 - x 18) + (x 20 - x 8))
  | 3 => pack (x 21 - x 9) (x 7 - x 1) (x 11 - x 8)
      ((x 6 - x 0) + (x 22 - x 10))
      ((x 10 - x 7) + (x 8 - x 2))
      ((x 9 - x 6) + (x 23 - x 11))
  | 4 => pack (x 15 - x 3) (x 22 - x 16) (x 5 - x 2)
      ((x 21 - x 15) + (x 16 - x 4))
      ((x 4 - x 1) + (x 23 - x 17))
      ((x 3 - x 0) + (x 17 - x 5))
  | _ => pack (x 21 - x 9) (x 10 - x 4) (x 5 - x 2)
      ((x 9 - x 3) + (x 22 - x 10))
      ((x 4 - x 1) + (x 11 - x 5))
      ((x 3 - x 0) + (x 23 - x 11))

def stress (m : Option (Fin 6)) (x : Fin 24 → ℤ) (k : Fin 6) : Fin 6 → ℤ :=
  if some k = m then 0 else pathStress x k

def index (j : Fin 24) (r : Fin 3) : Fin 6 :=
  ![![0, 3, 5], ![3, 1, 4], ![5, 4, 2]] (Fin.ofNat 3 j.val) r

def incidence (k : Fin 6) (j : Fin 24) (r : Fin 3) : ℤ :=
  if j.val / 3 = Cube.Data.high k r then 1
  else if j.val / 3 = Cube.Data.low k r then -1 else 0

def scatter (k : Fin 6) (s : Fin 6 → ℤ) (j : Fin 24) : ℤ :=
  incidence k j 0 * s (index j 0) + incidence k j 1 * s (index j 1) +
  incidence k j 2 * s (index j 2)

/-- The 24 assembled rows. A stress component enters with a plus sign
at the head of its directed edge and a minus sign at the tail. -/
def forceRows (s : Fin 6 → Fin 6 → ℤ) (j : Fin 24) : ℤ :=
  match j.val with
  | 0 => -s 0 0 - s 1 0 - s 2 3 - s 3 3 - s 4 5 - s 5 5
  | 1 => -s 0 3 - s 1 3 - s 2 1 - s 3 1 - s 4 4 - s 5 4
  | 2 => -s 0 5 - s 1 5 - s 2 4 - s 3 4 - s 4 2 - s 5 2
  | 3 => -s 4 0 + s 4 5 - s 5 3 + s 5 5
  | 4 => -s 4 3 + s 4 4 - s 5 1 + s 5 4
  | 5 => -s 4 5 + s 4 2 - s 5 4 + s 5 2
  | 6 => -s 2 0 + s 2 3 + s 3 3 - s 3 5
  | 7 => -s 2 3 + s 2 1 + s 3 1 - s 3 4
  | 8 => -s 2 5 + s 2 4 + s 3 4 - s 3 2
  | 9 => -s 3 0 + s 3 5 - s 5 0 + s 5 3
  | 10 => -s 3 3 + s 3 4 - s 5 3 + s 5 1
  | 11 => -s 3 5 + s 3 2 - s 5 5 + s 5 4
  | 12 => s 0 0 - s 0 3 + s 1 0 - s 1 5
  | 13 => s 0 3 - s 0 1 + s 1 3 - s 1 4
  | 14 => s 0 5 - s 0 4 + s 1 5 - s 1 2
  | 15 => -s 1 3 + s 1 5 + s 4 0 - s 4 3
  | 16 => -s 1 1 + s 1 4 + s 4 3 - s 4 1
  | 17 => -s 1 4 + s 1 2 + s 4 5 - s 4 4
  | 18 => s 0 3 - s 0 5 + s 2 0 - s 2 5
  | 19 => s 0 1 - s 0 4 + s 2 3 - s 2 4
  | 20 => s 0 4 - s 0 2 + s 2 5 - s 2 2
  | 21 => s 0 5 + s 1 3 + s 2 5 + s 3 0 + s 4 3 + s 5 0
  | 22 => s 0 4 + s 1 1 + s 2 4 + s 3 3 + s 4 1 + s 5 3
  | _ => s 0 2 + s 1 4 + s 2 2 + s 3 5 + s 4 4 + s 5 5

/-- Six times the stiffness applied to the integer nodal vector. -/
def force (m : Option (Fin 6)) (x : Fin 24 → ℤ) (j : Fin 24) : ℤ :=
  forceRows (stress m x) j

def square (a : ℤ) := a * a

def twiceVM2 (s : Fin 6 → ℤ) : ℤ :=
  square (s 0 - s 1) + square (s 1 - s 2) + square (s 2 - s 0) +
  6 * (square (s 3) + square (s 4) + square (s 5))

/-- Four times the unregularized fourth moment of the six samples. -/
def moment (m : Option (Fin 6)) (x : Fin 24 → ℤ) : ℤ :=
  sum6 fun k => square (twiceVM2 (stress m x k))

noncomputable section

def map (m : Option (Fin 6)) (k : Fin 6) : Matrix (Fin 6) (Fin 24) ℝ :=
  if some k = m then 0 else Brick.realM (Cube.Data.grad k)

def stiffness (m : Option (Fin 6)) : Matrix (Fin 24) (Fin 24) ℝ :=
  Elasticity.stiffness (fun _ => 1) (fun _ => 1) (fun _ => 1/6) (map m)

private def lift {n : ℕ} (x : Fin n → ℤ) : Fin n → ℝ := fun i => x i

private theorem sum_cast (f : Fin 6 → ℤ) :
    (sum6 f : ℝ) = ∑ i, (f i : ℝ) := by
  simp [sum6, Fin.sum_univ_six]

/-- Check the two integer stencils against the library strain matrices.
The first check identifies every entry of a single directional derivative.
The second identifies each column by its three signed contributions. -/
private theorem difference_entries : ∀ (t r : Fin 3) (k : Fin 6) (i : Fin 24),
    Cube.Data.partialEntry t r k i =
      (if i = slot (Cube.Data.high k r) t then 1 else 0) -
      (if i = slot (Cube.Data.low k r) t then 1 else 0) := by
  decide +kernel

private theorem scatter_entries : ∀ (k i : Fin 6) (j : Fin 24),
    (Cube.Data.grad k i j : ℤ) =
      (if i = index j 0 then incidence k j 0 else 0) +
      (if i = index j 1 then incidence k j 1 else 0) +
      (if i = index j 2 then incidence k j 2 else 0) := by
  let lhs (k i : Fin 6) (j : Fin 24) : ℤ := Cube.Data.grad k i j
  change ∀ (k i : Fin 6) (j : Fin 24), lhs k i j = _
  decide +kernel +revert

private theorem difference_eq (x : Fin 24 → ℤ) (k : Fin 6) (t r : Fin 3) :
    (∑ i, (Cube.Data.partialEntry t r k i : ℝ) * (x i : ℝ)) =
      (difference x k t r : ℝ) := by
  simp [difference_entries, difference, sub_mul, Finset.sum_sub_distrib]

private theorem components_eq (x : Fin 24 → ℤ) (k : Fin 6) :
    Brick.realM (Cube.Data.grad k) *ᵥ lift x = lift (components x k) := by
  funext i
  fin_cases i <;>
    simp [mulVec, dotProduct, Brick.realM, Cube.Data.grad, lift, components, add_mul,
      Finset.sum_add_distrib, difference_eq]

/-- Match every literal stress component to the directional differences. -/
private theorem pathStress_eq (x : Fin 24 → ℤ) (k : Fin 6) :
    pathStress x k =
      let e := components x k
      let tr := e 0 + e 1 + e 2
      ![tr + 2 * e 0, tr + 2 * e 1, tr + 2 * e 2, e 3, e 4, e 5] := by
  funext i
  fin_cases k <;> fin_cases i <;> rfl

private theorem stress_eq (m : Option (Fin 6)) (x : Fin 24 → ℤ) (k : Fin 6) :
    hooke 1 1 (map m k *ᵥ lift x) = lift (stress m x k) := by
  by_cases h : some k = m
  · funext i
    fin_cases i <;> simp [map, stress, h, hooke, lift]
  · simp only [map, stress, h, ite_false, components_eq, pathStress_eq]
    funext i
    fin_cases i <;> simp [hooke, lift]

private theorem scatter_eq (k : Fin 6) (s : Fin 6 → ℤ) (j : Fin 24) :
    ((Brick.realM (Cube.Data.grad k))ᵀ *ᵥ lift s) j = (scatter k s j : ℝ) := by
  simp [mulVec, dotProduct, Brick.realM, lift, scatter_entries, scatter, add_mul,
    Finset.sum_add_distrib, ite_mul]

set_option maxHeartbeats 3000000 in
private theorem forceRows_eq (s : Fin 6 → Fin 6 → ℤ) (j : Fin 24) :
    forceRows s j = sum6 (fun k => scatter k (s k) j) := by
  fin_cases j <;>
    norm_num [forceRows, sum6, scatter, incidence, index, Cube.Data.high, Cube.Data.low, Fin.ofNat] <;>
    ring

private theorem local_force (m : Option (Fin 6)) (x : Fin 24 → ℤ) (k : Fin 6) (j : Fin 24) :
    ((map m k)ᵀ *ᵥ hooke 1 1 (map m k *ᵥ lift x)) j =
      (scatter k (stress m x k) j : ℝ) := by
  rw [stress_eq]
  by_cases h : some k = m
  · simp [map, stress, h, scatter]
  · rw [map, ite_eq_right h, scatter_eq]

private theorem force_unscaled (m : Option (Fin 6)) (x : Fin 24 → ℤ) (j : Fin 24) :
    (stiffness m *ᵥ lift x) j = (force m x j : ℝ) / 6 := by
  rw [stiffness, Elasticity.stiffness, sum_mulVec, Finset.sum_apply, force, forceRows_eq, sum_cast,
    div_eq_mul_inv (∑ i, (scatter i (stress m x i) j : ℝ)), Finset.sum_mul]
  apply Finset.sum_congr rfl
  intro k _
  rw [Elasticity.element, smul_mulVec, ← mulVec_mulVec, ← mulVec_mulVec,
    Elasticity.apply_material, Pi.smul_apply, smul_eq_mul, local_force]
  ring

private theorem scale (x : Fin 24 → ℤ) (d : ℤ) :
    (fun i => (x i : ℝ) / (d : ℝ)) = (d : ℝ)⁻¹ • lift x := by
  funext i
  rw [Pi.smul_apply, smul_eq_mul, div_eq_mul_inv, mul_comm]
  rfl

/-- Correct nodal force at scale d. The equality also holds for d = 0
under Lean's totalized division convention. -/
theorem force_sound (m : Option (Fin 6)) (x : Fin 24 → ℤ) (d : ℤ) (j : Fin 24) :
    (stiffness m *ᵥ (fun i => (x i : ℝ) / (d : ℝ))) j =
      (force m x j : ℝ) / (6 * (d : ℝ)) := by
  rw [scale, mulVec_smul, Pi.smul_apply, smul_eq_mul, force_unscaled]
  simp only [div_eq_mul_inv, _root_.mul_inv_rev]
  ring

private theorem twice_eq (s : Fin 6 → ℤ) :
    (twiceVM2 s : ℝ) = 2 * vm2 (lift s) := by
  simp [twiceVM2, square, vm2, lift]
  ring

private theorem moment_unscaled (m : Option (Fin 6)) (x : Fin 24 → ℤ) :
    (moment m x : ℝ) =
      4 * ∑ k, (vm2 (hooke 1 1 (map m k *ᵥ lift x))) ^ 2 := by
  rw [moment, sum_cast, Finset.mul_sum]
  apply Finset.sum_congr rfl
  intro k _
  rw [square, Int.cast_mul, twice_eq, stress_eq]
  ring

private theorem vm_scale (e : Fin 6 → ℝ) (c : ℝ) :
    vm2 (hooke 1 1 (c • e)) ^ 2 = c ^ 4 * vm2 (hooke 1 1 e) ^ 2 := by
  have h (s : Fin 6 → ℝ) : vm2 (c • s) = c^2 * vm2 s := by
    simp [vm2]
    ring
  rw [← Elasticity.apply_material, mulVec_smul, Elasticity.apply_material, h]
  ring

/-- Correct fourth stress moment. Any regularizer is added separately. -/
theorem moment_sound (m : Option (Fin 6)) (x : Fin 24 → ℤ) (d : ℤ) :
    ∑ k : Fin 6, (vm2 (hooke 1 1 (map m k *ᵥ (fun i => (x i : ℝ) / (d : ℝ)))))^2 =
      (moment m x : ℝ) / (4 * (d : ℝ)^4) := by
  rw [scale, moment_unscaled]
  simp only [mulVec_smul, vm_scale, ← Finset.mul_sum, div_eq_mul_inv, _root_.mul_inv_rev, inv_pow]
  ring

end

end BeamCert.IntCell
