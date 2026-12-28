module

public import LocalEdit.Family
public import LocalEdit.Midpoint
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring

/-!
A local force trial on each lost element. There is no convergence assumption.
Minimizing the resulting lower bound over a family needs only the individual
and pairwise terms. All operators act on the original constrained space.
-/
@[expose] public section
noncomputable section
open Matrix
namespace LocalEdit.Interactions

variable {I N P : Type*} [Fintype I] [Fintype N] [Fintype P]
variable (D : I → Matrix P P ℝ) (R : I → Matrix P N ℝ)

def src (x : I → P → ℝ) := ∑ i, (R i)ᵀ *ᵥ D i *ᵥ x i

def removed (A K : Matrix N N ℝ) : Prop :=
  ∀ t, A *ᵥ t - K *ᵥ t = src D R (fun i => R i *ᵥ t)

theorem apply_src (x : I → P → ℝ) (t : N → ℝ) :
    t ⬝ᵥ src D R x = ∑ i, a (D i) (R i *ᵥ t) (x i) := by
  rw [src,dotProduct_sum]
  apply Finset.sum_congr rfl
  intro i _
  rw [a,dotProduct_transpose_mulVec,dotProduct_comm]

variable {A K : Matrix N N ℝ} {u v f : N → ℝ} {x : I → P → ℝ}

theorem residual (edit : removed D R A K)
    (old : A *ᵥ u = f) (trial : A *ᵥ (v-u) = src D R x) :
    f - K *ᵥ v = src D R (fun i => R i *ᵥ v - x i) := by
  calc
    _ = (A *ᵥ v - K *ᵥ v) - A *ᵥ (v-u) := by rw [mulVec_sub,old]; abel
    _ = _ := by
      rw [edit,trial]
      simp only [src,mulVec_sub,Finset.sum_sub_distrib]

/-- The correction uses only the trial on affected nodes and anchor responses
to the point measurements. It is the first part of the midpoint goal estimate. -/
theorem local_center (edit : removed D R A K) (ha : A.PosSemidef)
    (old : A *ᵥ u = f) (trial : A *ᵥ (v-u) = src D R x)
    (p q t : N → ℝ) (dual : A *ᵥ q = p) :
    p ⬝ᵥ v + t ⬝ᵥ (f - K *ᵥ v) = p ⬝ᵥ u +
      ∑ i, (a (D i) (R i *ᵥ q) (x i) + a (D i) (R i *ᵥ t) (R i *ᵥ v-x i)) := by
  have h : p ⬝ᵥ (v-u) = q ⬝ᵥ src D R x := by
    rw [← trial, ← dual,dotProduct_comm]
    exact a_symm ha (v-u) q
  rw [dotProduct_sub,apply_src] at h
  rw [residual D R edit old trial,apply_src,Finset.sum_add_distrib]
  linarith only [h]

/-- Explicit local lift of the remaining residual via the exact post-edit patch
operators. In the code R may also be a full cube restriction with the lost
element embedded in it by zeros. -/
theorem local_balance (edit : removed D R A K) (old : A *ᵥ u = f)
    (trial : A *ᵥ (v-u) = src D R x) (L Z : I → Matrix P P ℝ)
    (factor : ∀ i, L i * Z i = D i) :
    f - K *ᵥ v = ∑ i, (R i)ᵀ *ᵥ L i *ᵥ Z i *ᵥ (R i *ᵥ v - x i) := by
  rw [residual D R edit old trial,src]
  apply Finset.sum_congr rfl
  intro i _
  rw [mulVec_mulVec _ (L i) (Z i),factor]

/-- Two nonnegative remainders separate the interaction lower bound from
the exact compliance. The first is local and the second is the solve error. -/
theorem identity (edit : removed D R A K) (ha : A.PosSemidef) (hk : K.PosSemidef)
    (hd : ∀ i, (D i).PosSemidef) (old : A *ᵥ u = f)
    (trial : A *ᵥ (v-u) = src D R x) (w : N → ℝ) (solved : K *ᵥ w = f) :
    f ⬝ᵥ w = f ⬝ᵥ u + (∑ i, a (D i) ((2:ℝ) • (R i *ᵥ u) - x i) (x i)) +
      a A (v-u) (v-u) + (∑ i, a (D i) (R i *ᵥ v - x i) (R i *ᵥ v - x i)) +
      a K (w-v) (w-v) := by
  have h1 := local_center D R edit ha old trial f u v old
  have h2 : a A (v-u) (v-u) = ∑ i, a (D i) (R i *ᵥ (v-u)) (x i) := by
    rw [a,trial,apply_src]
  have h3 : f ⬝ᵥ w = (f ⬝ᵥ v + v ⬝ᵥ (f - K *ᵥ v)) + a K (w-v) (w-v) := by
    have hs := a_symm hk w v
    unfold a at *
    rw [solved] at hs
    rw [mulVec_sub,solved,sub_dotProduct,dotProduct_sub,dotProduct_sub,
      dotProduct_comm f w, dotProduct_comm f v]
    linarith only [hs]
  rw [h3,h1,h2]
  congr 1
  rw [add_assoc, add_assoc, ← Finset.sum_add_distrib, ← Finset.sum_add_distrib]
  congr 1
  apply Finset.sum_congr rfl
  intro i _
  have hs := a_symm (hd i) (x i) (R i *ᵥ v)
  unfold a at *
  simp only [mulVec_sub, dotProduct_sub, sub_dotProduct, smul_dotProduct, smul_eq_mul, hs]
  ring

section Pairs
variable [LinearOrder I]

theorem sum_pairs (b : I → I → ℝ) (h : ∀ i j, b i j = b j i) :
    ∑ i, ∑ j, b i j = ∑ i, (b i i + ∑ j, if j < i then 2*b i j else 0) := by
  let low := fun i j => if j < i then b i j else 0
  have split (i j : I) : b i j =
      (if j=i then b i i else 0) + low i j + low j i := by
    rcases lt_trichotomy j i with hj|hj|hj
    · simp [low,hj,hj.ne,not_lt.mpr hj.le]
    · subst j; simp [low]
    · simp [low,hj,hj.ne',not_lt.mpr hj.le,h i j]
  have combine (i j : I) : (if j < i then 2*b i j else 0) = low i j + low i j := by
    unfold low
    split <;> ring
  calc
    _ = ∑ i, ∑ j, ((if j=i then b i i else 0) + low i j + low j i) :=
      Finset.sum_congr rfl fun i _ => Finset.sum_congr rfl fun j _ => split i j
    _ = _ := by
      simp only [combine, Finset.sum_add_distrib, Finset.sum_ite_eq', Finset.mem_univ,
        ite_true]
      rw [Finset.sum_comm (f := fun i j => low j i)]
      ring

/-- Only the diagonal and signed pair interactions remain in this floor. -/
theorem pair_floor (edit : removed D R A K) (ha : A.PosSemidef) (hk : K.PosSemidef)
    (hd : ∀ i, (D i).PosSemidef) (old : A *ᵥ u = f) (x : I → P → ℝ)
    (δ : I → N → ℝ) (response : ∀ i, A *ᵥ δ i = (R i)ᵀ *ᵥ D i *ᵥ x i)
    (w : N → ℝ) (solved : K *ᵥ w = f) :
    f ⬝ᵥ u + (∑ i, (a (D i) ((2:ℝ) • (R i *ᵥ u) - x i) (x i) + a A (δ i) (δ i) +
      ∑ j, if j < i then 2*a A (δ i) (δ j) else 0)) ≤ f ⬝ᵥ w := by
  let v := u + ∑ i, δ i
  have delta : v-u = ∑ i, δ i := add_sub_cancel_left _ _
  have trial : A *ᵥ (v-u) = src D R x := by
    rw [delta, mulVec_sum, src]
    exact Finset.sum_congr rfl fun i _ => response i
  have tot : a A (v-u) (v-u) =
      ∑ i, (a A (δ i) (δ i) + ∑ j, if j < i then 2*a A (δ i) (δ j) else 0) := by
    rw [delta, ← sum_pairs (fun i j => a A (δ i) (δ j)) (fun _ _ => a_symm ha _ _)]
    simp only [a,mulVec_sum,sum_dotProduct,dotProduct_sum]
    exact Finset.sum_comm
  have h := identity D R edit ha hk hd old trial w solved
  have bound := Finset.sum_nonneg (s := Finset.univ)
    (fun i _ => energy_nonneg (hd i) (R i *ᵥ v-x i))
  rw [tot,Finset.sum_add_distrib] at h
  rw [Finset.sum_add_distrib,Finset.sum_add_distrib]
  linarith only [h,bound,energy_nonneg hk (w-v)]

end Pairs
end LocalEdit.Interactions

