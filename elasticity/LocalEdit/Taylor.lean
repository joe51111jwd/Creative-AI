module

public import LocalEdit.Midpoint
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Abel
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.Ring

/-!
A stress-sensitive certificate for the fourth norm. Balance the derivative
at a broken midpoint with a single intact adjoint and a local correction.
The two scalar inequalities below account for the nonlinear remainder.
-/
@[expose] public section
noncomputable section
open Matrix

namespace LocalEdit.Taylor

variable {N P I J S : Type*} [Fintype N] [Fintype P] [Fintype I] [Fintype J]
  [Fintype S]

/-- Bound the fourth power of a single sample after removing its
first variation. A and D denote upper bounds for two squared seminorms. -/
theorem per_sample {q b d A D : ℝ} (hq : 0 ≤ q) (hd : 0 ≤ d)
    (cs : b^2 ≤ q*d) (qa : q ≤ A) (dd : d ≤ D) :
    0 ≤ (q+2*b+d)^2 - q^2 - 4*q*b ∧
    (q+2*b+d)^2 - q^2 - 4*q*b ≤
      (6*A + 4*Real.sqrt (A*D) + D)*d := by
  have hb : b ≤ Real.sqrt (A*D) :=
    Real.le_sqrt_of_sq_le (cs.trans (mul_le_mul qa dd hd (hq.trans qa)))
  constructor
  · linarith only [sq_nonneg (2*b+d), mul_nonneg hq hd]
  · linarith only [cs, mul_le_mul_of_nonneg_right qa hd,
      mul_le_mul_of_nonneg_right dd hd, mul_le_mul_of_nonneg_right hb hd]

def total (reg : ℝ) (q : S → ℝ) : ℝ := reg + ∑ s, (q s)^2
def slope (q b : S → ℝ) : ℝ := ∑ s, q s * b s

/-- The aggregate uses one global bound on sum d instead of multiplying
by the number of samples. The regularizer is the unchanged fourth power. -/
theorem remainder (q b d : S → ℝ) (A D reg : ℝ)
    (ha : 0 ≤ A) (hq : ∀ s, 0 ≤ q s) (hd : ∀ s, 0 ≤ d s)
    (cs : ∀ s, (b s)^2 ≤ q s * d s) (qa : ∀ s, q s ≤ A)
    (budget : ∑ s, d s ≤ D) :
    let t := total reg (fun s => q s + 2*b s + d s) - total reg q - 4*slope q b
    0 ≤ t ∧ t ≤ (6*A + 4*Real.sqrt (A*D) + D)*D := by
  let p s := (q s+2*b s+d s)^2 - (q s)^2 - 4*q s*b s
  have heq : total reg (fun s => q s + 2*b s + d s) - total reg q -
      4*slope q b = ∑ s, p s := by
    simp only [total, p, slope, Finset.sum_sub_distrib, Finset.mul_sum, mul_assoc]
    ring
  have h s := per_sample (hq s) (hd s) (cs s) (qa s)
    ((Finset.single_le_sum (f := d) (fun i _ => hd i) (Finset.mem_univ s)).trans budget)
  dsimp only
  rw [heq]
  constructor
  · exact Finset.sum_nonneg fun s _ => (h s).1
  · have hD : 0 ≤ D := (Finset.sum_nonneg fun s _ => hd s).trans budget
    apply le_trans (Finset.sum_le_sum fun s _ => (h s).2)
    rw [← Finset.mul_sum]
    exact mul_le_mul_of_nonneg_left budget (by positivity)

/-- A scaled support inequality for the fourth root, including zero
stress samples. No differentiability argument is needed. -/
theorem scale_sample {q b d : ℝ} (hq : 0 ≤ q) (hd : 0 ≤ d)
    (cs : b^2 ≤ q*d) (r : ℝ) :
    4*r^3*(q^2+q*b) ≤ 3*r^4*q^2 + (q+2*b+d)^2 := by
  have aux : 0 ≤ d - 2*(r-1)*b + (r-1)^2*q := by
    rcases hq.eq_or_lt with h | h
    · have hb' : b^2 ≤ 0 := by simpa [← h] using cs
      have hb : b = 0 := by nlinarith only [hb']
      simpa [← h, hb] using hd
    · apply nonneg_of_mul_nonneg_right _ h
      linarith only [sq_nonneg (b-(r-1)*q), cs]
  linarith only [sq_nonneg (q+2*b+d-r^2*q),
    mul_nonneg (mul_nonneg (sq_nonneg r) hq) aux]

theorem tangent (q b d : S → ℝ) (reg x y : ℝ)
    (hr : 0 ≤ reg) (hx : 0 < x) (hy : 0 < y)
    (hq : ∀ s, 0 ≤ q s) (hd : ∀ s, 0 ≤ d s)
    (cs : ∀ s, (b s)^2 ≤ q s*d s)
    (h0 : total reg q = x^4)
    (h1 : total reg (fun s => q s+2*b s+d s) = y^4) :
    x + slope q b / x^3 ≤ y := by
  let r := y / x
  have hpos : 0 < r := by unfold r; positivity
  have rex : r*x = y := div_mul_cancel₀ y hx.ne'
  have hs := Finset.sum_le_sum (s := Finset.univ)
    (fun i _ => scale_sample (hq i) (hd i) (cs i) r)
  simp only [← Finset.mul_sum, Finset.sum_add_distrib] at hs
  have eps : 4*r^3 * reg ≤ 3*r^4*reg + reg := by
    have := mul_le_mul_of_nonneg_right
      (scale_sample (q:=1) (b:=0) (d:=0) (by norm_num) (by norm_num) (by norm_num) r) hr
    linarith only [this]
  have step : 4*r^3*(total reg q + slope q b) ≤
      3*r^4*total reg q + total reg (fun i => q i+2*b i+d i) := by
    unfold total slope
    linarith only [hs, eps]
  rw [h0, h1, ← rex] at step
  rw [← le_sub_iff_add_le', div_le_iff₀ (by positivity : 0 < x^3), ← rex]
  apply (mul_le_mul_iff_right₀ (pow_pos hpos 3)).mp
  linarith only [step]


/-- Center of one correction. The equivalent expression in the implementation
is z' ((2L + D) η - g₀) / 2, using symmetry of L. -/
def center (L D : Matrix P P ℝ) (z η g₀ : P → ℝ) : ℝ :=
  ((L *ᵥ z) ⬝ᵥ η) - ((g₀ - D *ᵥ η) ⬝ᵥ z)/2

theorem center_eq {L : Matrix P P ℝ} (D : Matrix P P ℝ) (z η g₀ : P → ℝ)
    (hL : L.PosSemidef) :
    center L D z η g₀ = (z ⬝ᵥ (((2:ℝ) • L + D) *ᵥ η - g₀))/2 := by
  have sym := a_symm hL z η
  unfold a at sym
  rw [dotProduct_comm η] at sym
  simp only [center, add_mulVec, smul_mulVec, dotProduct_sub, sub_dotProduct,
    dotProduct_add, dotProduct_smul, smul_eq_mul, dotProduct_comm z g₀,
    dotProduct_comm z (D *ᵥ η)]
  linarith only [sym]

/-- The intact adjoint y accounts for every unchanged contribution, even
when the gradients at the new midpoint change inside the patch. -/
theorem variation {K : Matrix N N ℝ} (L D : I → Matrix P P ℝ)
    (R : I → Matrix P N ℝ) (e y : N → ℝ) (z w g₀ g : I → P → ℝ)
    (hK : K.PosSemidef) (hL : ∀ i, (L i).PosSemidef)
    (dom : ∀ v, ∑ i, a (L i) (R i *ᵥ v) (R i *ᵥ v) ≤ a K v v)
    (primal : K *ᵥ e = ∑ i, (R i)ᵀ *ᵥ L i *ᵥ z i)
    (adj : K *ᵥ y = ∑ i, (R i)ᵀ *ᵥ (g₀ i - D i *ᵥ R i *ᵥ y))
    (bal : ∀ i, L i *ᵥ w i = D i *ᵥ R i *ᵥ y + g i - g₀ i) :
    |(∑ i, g i ⬝ᵥ shifted R e z i) -
      ∑ i, center (L i) (D i) (z i) (R i *ᵥ y) (g₀ i)| ≤
      Real.sqrt (work L z z * work L w w)/2 := by
  have transfer := a_symm hK y e
  unfold a at transfer
  rw [primal, adj, dotProduct_sum, dotProduct_sum] at transfer
  simp only [dotProduct_transpose_mulVec] at transfer
  have ex : (∑ i, g i ⬝ᵥ shifted R e z i) -
      (∑ i, center (L i) (D i) (z i) (R i *ᵥ y) (g₀ i)) =
      work L (shifted R e z) w := by
    unfold center work a
    rw [Finset.sum_sub_distrib, transfer, ← Finset.sum_sub_distrib, ← Finset.sum_sub_distrib]
    apply Finset.sum_congr rfl
    intro i _
    rw [bal i, dotProduct_comm (shifted _ _ _ _)]
    simp only [shifted, sub_dotProduct, add_dotProduct, dotProduct_sub,
      dotProduct_smul, smul_eq_mul]
    ring
  have mid : work L (shifted R e z) (shifted R e z) ≤ work L z z / 4 := by
    linarith only [half_identity L R K e z hL primal, dom e]
  rw [ex]
  apply (work_cs L hL _ _).trans
  apply Real.sqrt_le_iff.mpr
  refine ⟨by positivity, ?_⟩
  rw [div_pow, Real.sq_sqrt (mul_nonneg (work_nn L hL z) (work_nn L hL w))]
  linarith only [mul_le_mul_of_nonneg_right mid (work_nn L hL w)]

/-- The exact symmetric generalized inverse checks needed for the local
gradient forces. Coefficients may be arbitrary real numbers. -/
theorem correction {L D B : Matrix P P ℝ} (A : J → Matrix P P ℝ)
    (x : J → P → ℝ) (r : J → ℝ) (y : P → ℝ)
    (hd : L * B * D = D) (ha : ∀ j, L * B * A j = A j) :
    let h := D *ᵥ y + ∑ j, r j • (A j *ᵥ x j)
    L *ᵥ B *ᵥ h = h := by
  dsimp only
  rw [Matrix.mulVec_mulVec, Matrix.mulVec_add, Matrix.mulVec_mulVec, hd,
    Matrix.mulVec_sum]
  simp_rw [Matrix.mulVec_smul, Matrix.mulVec_mulVec, ha]

theorem correction_energy {L B : Matrix P P ℝ} (h : P → ℝ)
    (sym : Bᵀ = B) (id : B * L * B = B) :
    a L (B *ᵥ h) (B *ᵥ h) = a B h h := by
  unfold a
  rw [dotProduct_comm, ← dotProduct_transpose_mulVec, sym, Matrix.mulVec_mulVec,
    Matrix.mulVec_mulVec, id]

def sample (A : I → J → Matrix P P ℝ) (v : I → P → ℝ) (s : I × J) : ℝ :=
  a (A s.1 s.2) (v s.1) (v s.1)

def mixed (A : I → J → Matrix P P ℝ) (v u : I → P → ℝ) (s : I × J) : ℝ :=
  a (A s.1 s.2) (u s.1) (v s.1)

def grad (A : I → J → Matrix P P ℝ) (v : I → P → ℝ) (i : I) : P → ℝ :=
  ∑ j, (sample A v (i, j)) • (A i j *ᵥ v i)

theorem slope_eq (A : I → J → Matrix P P ℝ) (v u : I → P → ℝ) :
    slope (sample A v) (mixed A v u) = ∑ i, grad A v i ⬝ᵥ u i := by
  simp only [slope, Fintype.sum_prod_type, grad, sum_dotProduct,
    smul_dotProduct, smul_eq_mul, mixed, a, dotProduct_comm (u _)]

omit [Fintype I] [Fintype J] in
theorem expansion (A : I → J → Matrix P P ℝ) (v u : I → P → ℝ)
    (ha : ∀ i j, (A i j).PosSemidef) :
    sample A (v + u) = fun s => sample A v s + 2*mixed A v u s + sample A u s := by
  funext s
  have sym := a_symm (ha s.1 s.2) (v s.1) (u s.1)
  unfold a at sym
  simp only [sample, mixed, Pi.add_apply, a, Matrix.mulVec_add, dotProduct_add,
    add_dotProduct, sym]
  ring


/-- Simultaneous lower bounds from convexity and an upper bound with
nonlinear remainder. The samples may be grouped arbitrarily into patches.
A removed element is represented by a zero sample matrix. For a P1 element
the matrix is TᵀWT, with T the stress map and W the von Mises quadratic.
The aggregate is regularized by adding reg to its fourth power. -/
theorem guaranteed {K : Matrix N N ℝ} (L D : I → Matrix P P ℝ)
    (R : I → Matrix P N ℝ) (A : I → J → Matrix P P ℝ)
    (e y : N → ℝ) (m z w g₀ : I → P → ℝ)
    (reg c Q X Y : ℝ)
    (hK : K.PosSemidef) (hL : ∀ i, (L i).PosSemidef)
    (hA : ∀ i j, (A i j).PosSemidef)
    (dom : ∀ v, ∑ i, a (L i) (R i *ᵥ v) (R i *ᵥ v) ≤ a K v v)
    (primal : K *ᵥ e = ∑ i, (R i)ᵀ *ᵥ L i *ᵥ z i)
    (adj : K *ᵥ y = ∑ i, (R i)ᵀ *ᵥ (g₀ i - D i *ᵥ R i *ᵥ y))
    (bal : ∀ i, L i *ᵥ w i = D i *ᵥ R i *ᵥ y + grad A m i - g₀ i)
    (hc : 0 ≤ c)
    (local_bound : ∀ i v, ∑ j, a (A i j) v v ≤ c * a (L i) v v)
    (hQ : 0 ≤ Q) (peak : ∀ s, sample A m s ≤ Q)
    (hr : 0 ≤ reg) (hx : 0 < X) (hy : 0 < Y)
    (mid : total reg (sample A m) = X^4)
    (tru : total reg (sample A (m + shifted R e z)) = Y^4) :
    let C := ∑ i, center (L i) (D i) (z i) (R i *ᵥ y) (g₀ i)
    let B := Real.sqrt (work L z z * work L w w)/2
    let V := c*(work L z z/4)
    X + (C-B)/X^3 ≤ Y ∧
    X^4 + 4*(C-B) ≤ Y^4 ∧
    Y^4 ≤ X^4 + 4*(C+B) + (6*Q + 4*Real.sqrt (Q*V) + V)*V := by
  let u := shifted R e z
  have hmid : work L u u ≤ work L z z / 4 := by
    unfold u
    linarith only [half_identity L R K e z hL primal, dom e]
  have budget : ∑ s, sample A u s ≤ c*(work L z z/4) := by
    rw [Fintype.sum_prod_type]
    apply le_trans (Finset.sum_le_sum (fun i _ => local_bound i (u i)))
    rw [← Finset.mul_sum]
    exact mul_le_mul_of_nonneg_left hmid hc
  have pos (v : I → P → ℝ) (s : I × J) : 0 ≤ sample A v s :=
    energy_nonneg (hA _ _) _
  have cs (s : I × J) : (mixed A m u s)^2 ≤ sample A m s * sample A u s := by
    rw [mul_comm]
    exact psd_cs (hA _ _) _ _
  rw [expansion A m _ hA] at tru
  have variation_bound := variation L D R e y z w g₀ (grad A m) hK hL dom primal adj bal
  rw [← slope_eq, abs_le] at variation_bound
  have vmin := variation_bound.1
  have vmax := variation_bound.2
  have tan := tangent _ _ _ reg X Y hr hx hy (pos m) (pos u) cs mid tru
  have rem := remainder _ _ _ _ _ reg hQ (pos m) (pos u) cs peak budget
  dsimp only at rem ⊢
  unfold u at tan rem
  rw [mid, tru] at rem
  refine ⟨le_trans ?_ tan, ?_, ?_⟩
  · exact add_le_add le_rfl (div_le_div_of_nonneg_right (by linarith only [vmin])
      (by positivity))
  · linarith only [vmin, rem.1]
  · linarith only [vmax, rem.2]


/-- Derive both global balance equations from the two stored intact
solutions and the local primal corrections. No new adjoint solve enters. -/
theorem intact (K₀ K : Matrix N N ℝ) (L D : I → Matrix P P ℝ)
    (R : I → Matrix P N ℝ) (v u y f : N → ℝ) (z g₀ : I → P → ℝ)
    (removed : ∀ x, K₀ *ᵥ x - K *ᵥ x = ∑ i, (R i)ᵀ *ᵥ D i *ᵥ R i *ᵥ x)
    (old : K₀ *ᵥ v = f) (new : K *ᵥ u = f)
    (dual : K₀ *ᵥ y = ∑ i, (R i)ᵀ *ᵥ g₀ i)
    (local_primal : ∀ i, L i *ᵥ z i = D i *ᵥ R i *ᵥ v) :
    K *ᵥ (u-v) = (∑ i, (R i)ᵀ *ᵥ L i *ᵥ z i) ∧
    K *ᵥ y = ∑ i, (R i)ᵀ *ᵥ (g₀ i - D i *ᵥ R i *ᵥ y) := by
  constructor
  · rw [mulVec_sub, new, ← old, removed]
    simp_rw [local_primal]
  · simp_rw [mulVec_sub, Finset.sum_sub_distrib, ← dual, ← removed, sub_sub_cancel]

omit [Fintype P] [Fintype I] in
/-- The displacement in the theorem really is the edited displacement
on each patch when m is the broken midpoint. -/
theorem recover (R : I → Matrix P N ℝ) (v u : N → ℝ) (z : I → P → ℝ) :
    (fun i => R i *ᵥ v + (1/2:ℝ) • z i) + shifted R (u-v) z =
      fun i => R i *ᵥ u := by
  funext i
  simp only [Pi.add_apply, shifted, mulVec_sub]
  abel

omit [Fintype J] in
/-- A reversible sum of positive excesses over the intact maximum is
a valid substitute for a maximum search over all current samples. -/
theorem peak_sum (q : I → J → ℝ) (q₀ : ℝ) (extra : I → ℝ)
    (nn : ∀ i, 0 ≤ extra i) (per : ∀ i j, q i j ≤ q₀ + extra i) (s : I × J) :
    q s.1 s.2 ≤ q₀ + ∑ i, extra i :=
  (per s.1 s.2).trans (add_le_add le_rfl
    (Finset.single_le_sum (f:=extra) (fun i _ => nn i) (Finset.mem_univ s.1)))

/-- The recorded endpoint is an identified summand. Cancelling its own
end rather than the opposite one preserves the exact endpoint sum. -/
theorem update [DecidableEq I] (lo hi l h : I → ℝ) (k : I) (x y : ℝ)
    (same : ∀ i, i ≠ k → l i = lo i ∧ h i = hi i)
    (replaced : l k = x ∧ h k = y) :
    (∑ i, l i) = (∑ i, lo i) - lo k + x ∧
    (∑ i, h i) = (∑ i, hi i) - hi k + y := by
  have one (a b : I → ℝ) (e : ℝ) (f : ∀ i, i ≠ k → a i = b i)
      (at_k : a k = e) :
      (∑ i, a i) = (∑ i, b i) - b k + e := by
    have aux := Finset.sum_congr (s₁ := Finset.univ.erase k)
      (s₂ := Finset.univ.erase k) (f := a) (g := b) rfl
      (fun i hi => f i (Finset.mem_erase.mp hi).1)
    rw [← Finset.sum_erase_add _ a (Finset.mem_univ k),
      ← Finset.sum_erase_add _ b (Finset.mem_univ k), at_k, aux]
    ring
  exact ⟨one l lo x (fun i h => (same i h).1) replaced.1,
    one h hi y (fun i h => (same i h).2) replaced.2⟩

end LocalEdit.Taylor
