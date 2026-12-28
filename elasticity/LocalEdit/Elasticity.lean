module

public import LocalEdit.StressError
public import LocalEdit.Midpoint
import Mathlib.Tactic.FinCases
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Linarith

/-! Assembly with engineering shear strains, physical stresses and a
regularized stress output. A strain-displacement matrix may include a
restriction to free degrees of freedom, or the restriction to a broken field.
Only the signed bulk and shear conditions are used for semidefiniteness. -/
@[expose] public section
noncomputable section
open Matrix
namespace LocalEdit.Elasticity

abbrev S := Fin 6 → ℝ

def material (l m : ℝ) : Matrix (Fin 6) (Fin 6) ℝ :=
  !![l+2*m,l,l,0,0,0; l,l+2*m,l,0,0,0; l,l,l+2*m,0,0,0;
     0,0,0,m,0,0; 0,0,0,0,m,0; 0,0,0,0,0,m]

theorem apply_material (l m : ℝ) (e : S) : material l m *ᵥ e = hooke l m e := by
  ext i
  fin_cases i <;> simp [material, mulVec, dotProduct, Fin.sum_univ_succ, hooke] <;> ring

theorem density_work (l m : ℝ) (e : S) : a (material l m) e e = density l m e := by
  rw [a, apply_material]
  simp [dotProduct, Fin.sum_univ_succ, density, hooke]
  ring

theorem density_split (l m : ℝ) (e : S) :
    density l m e = ((3*l+2*m)/3)*(e 0+e 1+e 2)^2 +
      (2*m/3)*((e 0-e 1)^2+(e 1-e 2)^2+(e 2-e 0)^2) +
      m*(e 3^2+e 4^2+e 5^2) := by
  unfold density
  ring

theorem density_nn {l m : ℝ} (hm : 0 ≤ m) (hb : 0 ≤ 3*l+2*m) (e : S) :
    0 ≤ density l m e := by
  rw [density_split]
  positivity

theorem material_psd {l m : ℝ} (hm : 0 ≤ m) (hb : 0 ≤ 3*l+2*m) :
    (material l m).PosSemidef := by
  refine posSemidef_iff_dotProduct_mulVec.mpr ⟨?_, fun x => ?_⟩
  · rw [isHermitian_iff_isSymm, Matrix.IsSymm]
    ext i j
    fin_cases i <;> fin_cases j <;> rfl
  · simpa only [star_trivial, ← density_work, a] using density_nn hm hb x

variable {N I : Type*} [Fintype N] [Fintype I]

def element (l m v : ℝ) (B : Matrix (Fin 6) N ℝ) : Matrix N N ℝ :=
  v • (Bᵀ * material l m * B)

omit [Fintype N] in
theorem element_psd {l m v : ℝ} (hv : 0 ≤ v) (hm : 0 ≤ m)
    (hb : 0 ≤ 3*l+2*m) (B : Matrix (Fin 6) N ℝ) : (element l m v B).PosSemidef := by
  simpa [element] using ((material_psd hm hb).conjTranspose_mul_mul_same B).smul hv

theorem element_work (l m v : ℝ) (B : Matrix (Fin 6) N ℝ) (u : N → ℝ) :
    a (element l m v B) u u = v * density l m (B *ᵥ u) := by
  rw [element, ← density_work, a, a, smul_mulVec, dotProduct_smul, smul_eq_mul,
    ← mulVec_mulVec, ← mulVec_mulVec, dotProduct_transpose_mulVec, dotProduct_comm]

def stiffness (l m v : I → ℝ) (B : I → Matrix (Fin 6) N ℝ) :=
  ∑ i, element (l i) (m i) (v i) (B i)

omit [Fintype N] in
theorem assembly_psd {l m v : I → ℝ} (hv : ∀ i, 0 ≤ v i) (hm : ∀ i, 0 ≤ m i)
    (hb : ∀ i, 0 ≤ 3*l i+2*m i) (B : I → Matrix (Fin 6) N ℝ) :
    (stiffness l m v B).PosSemidef :=
  posSemidef_sum _ fun i _ => element_psd (hv i) (hm i) (hb i) _

theorem assembly_work (l m v : I → ℝ) (B : I → Matrix (Fin 6) N ℝ) (u : N → ℝ) :
    a (stiffness l m v B) u u = ∑ i, v i * density (l i) (m i) (B i *ᵥ u) := by
  rw [a, stiffness, sum_mulVec, dotProduct_sum]
  exact Finset.sum_congr rfl fun i _ => element_work _ _ _ _ u

def values (eps : ℝ) (s : I → S) : Option I → ℝ
  | none => eps
  | some i => Real.sqrt (vm2 (s i))

theorem value_eq (eps : ℝ) (s : I → S) :
    four (values eps s) = peak (eps^4 + ∑ i, vm2 (s i)^2) := by
  have h i : 0 ≤ vm2 (s i) := by unfold vm2; positivity
  simp only [four, two, peak, Fintype.sum_option, values, Real.sq_sqrt (h _)]
  rw [show (eps^2)^2 = eps^4 by ring]

/-- A posteriori stress certificate for a broken trial strain. In the midpoint
algorithm eta2 equals a quarter of the equilibrated energy. The regularizer
makes no contribution to the difference. -/
theorem regularized {l m v : I → ℝ} (hm : ∀ i, 0 ≤ m i)
    (hb : ∀ i, 0 ≤ 3*l i+2*m i) (e t : I → S) (eps c eta2 : ℝ)
    (hc : 0 ≤ c) (hv : ∀ i, 3*m i ≤ c*v i)
    (err : ∑ i, v i * density (l i) (m i) (e i - t i) ≤ eta2) :
    let cost := fun x : I → S =>
      peak (eps^4 + ∑ i, vm2 (hooke (l i) (m i) (x i))^2)
    cost t - Real.sqrt (c*eta2) ≤ cost e ∧ cost e ≤ cost t + Real.sqrt (c*eta2) := by
  let s := fun (x : I → S) i => hooke (l i) (m i) (x i)
  change peak (eps^4 + ∑ i, vm2 (s t i)^2) - _ ≤ peak (eps^4 + ∑ i, vm2 (s e i)^2) ∧
    peak (eps^4 + ∑ i, vm2 (s e i)^2) ≤ peak (eps^4 + ∑ i, vm2 (s t i)^2) + _
  rw [← value_eq, ← value_eq]
  apply four_enclosure
  rw [Fintype.sum_option]
  simp only [values, sub_self, ne_eq, OfNat.ofNat_ne_zero, not_false_eq_true,
    zero_pow, zero_add]
  refine le_trans ?_ (mul_le_mul_of_nonneg_left err hc)
  rw [Finset.mul_sum]
  apply Finset.sum_le_sum
  intro i _
  have hs : s e i - s t i = hooke (l i) (m i) (e i - t i) := by
    simp only [s, ← apply_material, mulVec_sub]
  refine (vm_change (s e i) (s t i)).trans ?_
  rw [hs, ← mul_assoc]
  exact (isotropic_energy _ _ (hm i) (hb i) _).trans
    (mul_le_mul_of_nonneg_right (hv i) (density_nn (hm i) (hb i) _))

end LocalEdit.Elasticity

