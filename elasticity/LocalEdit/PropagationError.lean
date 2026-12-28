module

public import LocalEdit.Radius
public import LocalEdit.Packed
import Mathlib.Tactic.Ring

/-!
Finite-dimensional error propagation from a componentwise certificate.
The dot-product, packed monomial and quadratic estimates make no sign
assumptions on the trial displacement or entries of the stress matrix.
-/
@[expose] public section
noncomputable section
open Matrix
namespace LocalEdit.Radius

def product (x r y s : ℝ) := |x| * s + r * (|y| + s)

theorem product_bound {x r y s a b : ℝ} (ha : |a-x| ≤ r) (hb : |b-y| ≤ s) :
    |a*b - x*y| ≤ product x r y s := by
  have h : |b| ≤ |y| + s := by
    calc
      _ = |y + (b-y)| := by rw [add_sub_cancel]
      _ ≤ |y| + |b-y| := abs_add_le _ _
      _ ≤ _ := add_le_add_right hb _
  rw [show a*b-x*y = x*(b-y)+(a-x)*b by ring]
  refine (abs_add_le _ _).trans ?_
  rw [abs_mul,abs_mul]
  exact add_le_add (mul_le_mul_of_nonneg_left hb (abs_nonneg x))
    (mul_le_mul ha h (abs_nonneg b) ((abs_nonneg _).trans ha))

theorem add_bound {x r y s a b : ℝ} (ha : |a-x| ≤ r) (hb : |b-y| ≤ s) :
    |(a+b) - (x+y)| ≤ r + s := by
  rw [add_sub_add_comm]
  exact (abs_add_le _ _).trans (add_le_add ha hb)

variable {N I : Type*} [Fintype N] [Fintype I]

theorem sum_bound {a x r : I → ℝ} (h : ∀ i, |a i - x i| ≤ r i) :
    |(∑ i, a i) - (∑ i, x i)| ≤ ∑ i, r i := by
  rw [← Finset.sum_sub_distrib]
  exact (Finset.abs_sum_le_sum_abs _ _).trans (Finset.sum_le_sum fun i _ => h i)

def quadratic (H : Matrix N N ℝ) (c r : N → ℝ) :=
  ∑ i, product (c i) (r i) ((H *ᵥ c) i) (radius H r i)

theorem quadratic_bound (H : Matrix N N ℝ) {x c r : N → ℝ} (h : Near x c r) :
    |x ⬝ᵥ H *ᵥ x - c ⬝ᵥ H *ᵥ c| ≤ quadratic H c r := by
  exact sum_bound (a:=fun i => x i * (H *ᵥ x) i) (x:=fun i => c i * (H *ᵥ c) i)
    (fun i => product_bound (h i) (mapped H h i))

omit [Fintype N] in
theorem augment_bound {x c r : N → ℝ} (h : Near x c r) :
    Near (augment x) (augment c) (affineRow 0 r) := by
  rintro (_|i)
  · simp [augment,affineRow]
  · exact h i

def monomials [LinearOrder N] (c r : N → ℝ) : Packed.Upper N → ℝ :=
  fun p => product (c p.val.1) (r p.val.1) (c p.val.2) (r p.val.2)

omit [Fintype N] in
theorem mono_bound [LinearOrder N] {x c r : N → ℝ} (h : Near x c r) :
    Near (Packed.mono x) (Packed.mono c) (monomials c r) :=
  fun p => product_bound (h p.val.1) (h p.val.2)

def stress (L : Matrix (Fin 6) N ℝ) (c r : N → ℝ) :=
  let q := vm2 (L *ᵥ c)
  let u := quadratic Packed.W (L *ᵥ c) (radius L r)
  product q u q u

theorem stress_bound (L : Matrix (Fin 6) N ℝ) {x c r : N → ℝ} (h : Near x c r) :
    |vm2 (L *ᵥ x)^2 - vm2 (L *ᵥ c)^2| ≤ stress L c r := by
  have g : |vm2 (L *ᵥ x) - vm2 (L *ᵥ c)| ≤ quadratic Packed.W (L *ᵥ c) (radius L r) := by
    rw [← Packed.W_eq,← Packed.W_eq]
    exact quadratic_bound _ (mapped L h)
  rw [pow_two,pow_two]
  exact product_bound g g

end LocalEdit.Radius
