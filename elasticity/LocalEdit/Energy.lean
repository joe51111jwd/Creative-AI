module

public import LocalEdit.Condensation
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Positivity

/-!
Local Neumann certificates. A patch energy need only be positive semidefinite.
Checking the exact residual identity is essential if the patch has rigid modes.
-/
@[expose] public section
noncomputable section
open Matrix

namespace LocalEdit

variable {N P : Type*} [Fintype N] [Fintype P]

def a (K : Matrix N N ℝ) (x y : N → ℝ) : ℝ := x ⬝ᵥ K *ᵥ y

theorem a_symm {K : Matrix N N ℝ} (hK : K.PosSemidef) (x y : N → ℝ) :
    a K x y = a K y x := by
  unfold a
  simpa only [hK.isHermitian.isSymm.eq] using (dotProduct_transpose_mulVec K x y)

theorem energy_nonneg {K : Matrix N N ℝ} (hK : K.PosSemidef) (x : N → ℝ) :
    0 ≤ a K x x := by
  simpa [a] using hK.dotProduct_mulVec_nonneg x

theorem energy_cs {K : Matrix N N ℝ} (hK : K.PosDef) (x y : N → ℝ) :
    a K x y ^ 2 ≤ a K x x * a K y y := by
  by_cases hy : y = 0
  · simp [hy, a]
  have hpos : 0 < a K y y := by simpa [a] using hK.dotProduct_mulVec_pos hy
  have h := energy_nonneg hK.posSemidef ((a K y y) • x - (a K x y) • y)
  have hsym := a_symm hK.posSemidef y x
  unfold a at *
  simp only [mulVec_sub, mulVec_smul, sub_dotProduct, smul_dotProduct,
    dotProduct_sub, dotProduct_smul, smul_eq_mul, hsym] at h
  apply (mul_le_mul_iff_right₀ hpos).mp
  linarith only [h]

/-- R restricts a global vector to patch coordinates. L is assembled using
only elements in that patch, with the actual post-edit moduli. -/
structure Certificate (K : Matrix N N ℝ) (r : N → ℝ)
    (L : Matrix P P ℝ) (R : Matrix P N ℝ) (z : P → ℝ) : Prop where
  psd : L.PosSemidef
  part : ∀ v, a L (R *ᵥ v) (R *ᵥ v) ≤ a K v v
  balance : r = Rᵀ *ᵥ (L *ᵥ z)

theorem part_of_remainder {K : Matrix N N ℝ} {L : Matrix P P ℝ} (R : Matrix P N ℝ)
    (h : (K - Rᵀ * L * R).PosSemidef) (v : N → ℝ) :
    a L (R *ᵥ v) (R *ᵥ v) ≤ a K v v := by
  have hv := energy_nonneg h v
  unfold a at *
  rw [sub_mulVec, dotProduct_sub, Matrix.mul_assoc, ← mulVec_mulVec,
    ← mulVec_mulVec, dotProduct_transpose_mulVec, dotProduct_comm (L *ᵥ _)] at hv
  exact sub_nonneg.mp hv

theorem patch_bound {K : Matrix N N ℝ} {L : Matrix P P ℝ}
    {R : Matrix P N ℝ} {z : P → ℝ} {r : N → ℝ}
    (c : Certificate K r L R z) (e : N → ℝ) (he : K *ᵥ e = r) :
    a K e e ≤ a L z z := by
  have id : a K e e = a L (R *ᵥ e) z := by
    unfold a
    rw [he, c.balance, dotProduct_transpose_mulVec, dotProduct_comm]
  have hz := energy_nonneg c.psd (z - R *ᵥ e)
  have hsym := a_symm c.psd z (R *ᵥ e)
  have hr := c.part e
  unfold a at *
  rw [mulVec_sub, sub_dotProduct, dotProduct_sub, dotProduct_sub] at hz
  linarith only [hz, hsym, hr, id]

/-- The reference solution eliminates the need for a global residual scan. -/
theorem edit_residual (K Δ : Matrix N N ℝ) (u f d : N → ℝ)
    (h : K *ᵥ u = f) :
    (f + d) - (K + Δ) *ᵥ u = d - Δ *ᵥ u := by
  rw [add_mulVec, h]
  abel

/-- A fully local expansion for the compliance lower endpoint. -/
theorem edit_lower (K Δ : Matrix N N ℝ) (u f d : N → ℝ) (h : K *ᵥ u = f) :
    2 * ((f + d) ⬝ᵥ u) - a (K + Δ) u u =
      f ⬝ᵥ u + 2 * (d ⬝ᵥ u) - a Δ u u := by
  unfold a
  rw [add_mulVec, h, dotProduct_add, add_dotProduct, dotProduct_comm u f]
  ring

theorem compliance_bounds {K : Matrix N N ℝ} {L : Matrix P P ℝ}
    {R : Matrix P N ℝ} {z : P → ℝ} {f u v : N → ℝ}
    (hK : K.PosSemidef) (hu : K *ᵥ u = f)
    (c : Certificate K (f - K *ᵥ v) L R z) :
    let low := 2 * (f ⬝ᵥ v) - a K v v
    low ≤ f ⬝ᵥ u ∧ f ⬝ᵥ u ≤ low + a L z z := by
  have id : f ⬝ᵥ u = 2 * (f ⬝ᵥ v) - a K v v + a K (u - v) (u - v) := by
    have hsym := a_symm hK u v
    unfold a at *
    rw [mulVec_sub, sub_dotProduct, dotProduct_sub, dotProduct_sub, hsym,
      hu, dotProduct_comm u f, dotProduct_comm v f]
    ring
  have hup := patch_bound c (u - v) (by rw [mulVec_sub, hu])
  dsimp only
  constructor <;> linarith only [id, hup, energy_nonneg hK (u - v)]

/-- The signed error in the dual-corrected output is an energy cross term. -/
theorem corrected_identity {K : Matrix N N ℝ} {f g u w : N → ℝ}
    (hK : K.PosSemidef) (hu : K *ᵥ u = f) (hw : K *ᵥ w = g) (v t : N → ℝ) :
    g ⬝ᵥ u - (g ⬝ᵥ v + t ⬝ᵥ (f - K *ᵥ v)) = a K (u - v) (w - t) := by
  have symm := a_symm hK (u - v) t
  unfold a at *
  rw [mulVec_sub, dotProduct_sub (u - v), symm, mulVec_sub, hw, hu,
    dotProduct_comm (u - v) g, dotProduct_sub g]
  ring

theorem point_bounds {Q : Type*} [Fintype Q] {K : Matrix N N ℝ}
    {L : Matrix P P ℝ} {R : Matrix P N ℝ} {z : P → ℝ}
    {M : Matrix Q Q ℝ} {S : Matrix Q N ℝ} {b : Q → ℝ}
    {f g u w v t : N → ℝ} (hK : K.PosDef) (hu : K *ᵥ u = f) (hw : K *ᵥ w = g)
    (cp : Certificate K (f - K *ᵥ v) L R z)
    (cd : Certificate K (g - K *ᵥ t) M S b) :
    let center := g ⬝ᵥ v + t ⬝ᵥ (f - K *ᵥ v)
    let radius := Real.sqrt (a L z z * a M b b)
    center - radius ≤ g ⬝ᵥ u ∧ g ⬝ᵥ u ≤ center + radius := by
  have hp := patch_bound cp (u - v) (by rw [mulVec_sub, hu])
  have hd := patch_bound cd (w - t) (by rw [mulVec_sub, hw])
  have hsq := (energy_cs hK (u - v) (w - t)).trans <| mul_le_mul hp hd
    (energy_nonneg hK.posSemidef _) (energy_nonneg cp.psd _)
  rw [← corrected_identity hK.posSemidef hu hw] at hsq
  have habs := Real.le_sqrt_of_sq_le (by rw [sq_abs]; exact hsq :
    |g ⬝ᵥ u - (g ⬝ᵥ v + t ⬝ᵥ (f - K *ᵥ v))| ^ 2 ≤ a L z z * a M b b)
  dsimp only
  obtain ⟨h1,h2⟩ := abs_le.mp habs
  constructor <;> linarith only [h1,h2]

end LocalEdit
