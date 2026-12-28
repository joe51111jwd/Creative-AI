module

public import LocalEdit.Singular
import Mathlib.LinearAlgebra.FiniteDimensional.Lemmas
import Mathlib.Tactic.Linarith

/-!
Exact compatibility tests even when an entire part is floating. No local or
exterior matrix needs to be invertible. For a positive semidefinite block
stiffness the coupling lifts exist automatically. The same two nullspace
tests apply to a load and to a measurement. A failed test has a witness.
-/
@[expose] public section
noncomputable section
open Matrix

namespace LocalEdit.Alternative

variable {E T : Type*} [Fintype E] [Fintype T]
variable {A : Matrix E E ℝ} {B H : Matrix E T ℝ} {D : Matrix T T ℝ}
variable {f c p : E → ℝ} {g q : T → ℝ}

def Balanced (K : Matrix E E ℝ) (b : E → ℝ) : Prop :=
  ∀ z, K *ᵥ z = 0 → z ⬝ᵥ b = 0

/-- The finite-dimensional symmetric alternative including both directions. -/
theorem solvable (hA : A.PosSemidef) (f : E → ℝ) :
    (∃ u, A *ᵥ u = f) ↔ Balanced A f := by
  constructor
  · intro h r hr
    by_contra hn
    exact incompatible hA hr hn h
  intro ok
  let R := LinearMap.range A.mulVecLin
  let N := LinearMap.ker A.mulVecLin
  have ortho (z : E → ℝ) (hz : z ∈ N) (y : E → ℝ) (hy : y ∈ R) : z ⬝ᵥ y = 0 := by
    obtain ⟨x,hx⟩ := hy
    change A *ᵥ x = y at hx
    change A *ᵥ z = 0 at hz
    rw [← hx]
    change a A z x = 0
    rw [a_symm hA, a, hz, dotProduct_zero]
  have disj : Disjoint R N := Submodule.disjoint_def.mpr fun x hx hy =>
    dotProduct_self_eq_zero.mp (ortho x hy x hx)
  have comp : IsCompl R N :=
    (Submodule.isCompl_iff_disjoint R N
      (LinearMap.finrank_range_add_finrank_ker A.mulVecLin).ge).mpr disj
  have decomposition : f ∈ R ⊔ N := by rw [comp.codisjoint.eq_top]; trivial
  obtain ⟨y,hy,z,hz,hf⟩ := Submodule.mem_sup.mp decomposition
  have h := ok z hz
  rw [← hf, dotProduct_add, ortho z hz y hy, zero_add, dotProduct_self_eq_zero] at h
  rw [h, add_zero] at hf
  rw [← hf]
  exact hy

theorem no_solution (hA : A.PosSemidef) (f : E → ℝ) :
    (¬∃ u, A *ᵥ u = f) ↔ ∃ r, A *ᵥ r = 0 ∧ r ⬝ᵥ f ≠ 0 := by
  rw [solvable hA, Balanced]
  push Not
  rfl

omit [Fintype E] [Fintype T] in
theorem principal (hk : (fromBlocks A B Bᵀ D).PosSemidef) : A.PosSemidef :=
  hk.submatrix (Sum.inl : E → E ⊕ T)

theorem act (y : E → ℝ) (x : T → ℝ) :
    fromBlocks A B Bᵀ D *ᵥ Sum.elim y x =
      Sum.elim (A *ᵥ y + B *ᵥ x) (Bᵀ *ᵥ y + D *ᵥ x) := by
  rw [fromBlocks_mulVec]
  rfl

theorem split_dot (u v : E → ℝ) (x y : T → ℝ) :
    Sum.elim u x ⬝ᵥ Sum.elim v y = u ⬝ᵥ v + x ⬝ᵥ y := by
  rw [dotProduct_block]
  rfl

/-- This fact precedes the choice of a lift. -/
theorem decoupled (hk : (fromBlocks A B Bᵀ D).PosSemidef)
    {z : E → ℝ} (hz : A *ᵥ z = 0) : Bᵀ *ᵥ z = 0 := by
  have hn : fromBlocks A B Bᵀ D *ᵥ Sum.elim z 0 = 0 := by
    apply hk.dotProduct_mulVec_zero_iff.mp
    rw [star_trivial, act, split_dot, hz, mulVec_zero, zero_add, dotProduct_zero,
      zero_dotProduct, add_zero]
  rw [act, mulVec_zero, mulVec_zero, add_zero, add_zero] at hn
  exact funext fun i => congrFun hn (Sum.inr i)

theorem lift_exists (hk : (fromBlocks A B Bᵀ D).PosSemidef) :
    ∃ L : Matrix E T ℝ, A * L = -B := by
  have sol (j : T) : ∃ u, A *ᵥ u = fun i => -B i j := by
    apply (solvable (principal hk) _).mpr
    intro z hz
    have hb := congrFun (decoupled hk hz) j
    change (fun i => B i j) ⬝ᵥ z = 0 at hb
    change z ⬝ᵥ -(fun i => B i j) = 0
    rw [dotProduct_neg, dotProduct_comm, hb, neg_zero]
  choose l hl using sol
  refine ⟨Matrix.of fun i j => l j i, ?_⟩
  ext i j
  exact congrFun (hl j) i

theorem reduced_psd (hk : (fromBlocks A B Bᵀ D).PosSemidef) (hH : A * H = -B) :
    (D + Bᵀ * H).PosSemidef := by
  have hA := principal hk
  have hD : D.PosSemidef := hk.submatrix (Sum.inr : T → E ⊕ T)
  apply PosSemidef.of_dotProduct_mulVec_nonneg
  · have eq : B = -(A * H) := by rw [hH, neg_neg]
    unfold IsHermitian
    rw [conjTranspose_eq_transpose_of_trivial, transpose_add, hD.isHermitian.isSymm.eq,
      transpose_mul, transpose_transpose, eq, transpose_neg, transpose_mul,
      hA.isHermitian.isSymm.eq, Matrix.neg_mul, Matrix.mul_neg, Matrix.mul_assoc]
  · intro x
    have hx := hk.dotProduct_mulVec_nonneg (Sum.elim (H *ᵥ x) x)
    rw [star_trivial, act, split_dot, mulVec_mulVec, hH, neg_mulVec,
      neg_add_cancel, dotProduct_zero, zero_add] at hx
    rw [star_trivial, add_mulVec, ← mulVec_mulVec, add_comm (D *ᵥ x)]
    exact hx

theorem block_solution (y : E → ℝ) (x : T → ℝ) :
    fromBlocks A B Bᵀ D *ᵥ Sum.elim y x = Sum.elim f g ↔
      Equilibrium A B D f g y x := by
  rw [act]
  constructor
  · intro h
    exact ⟨funext fun i => congrFun h (Sum.inl i),
           funext fun j => congrFun h (Sum.inr j)⟩
  · rintro ⟨h₁,h₂⟩
    rw [h₁,h₂]

omit [Fintype E] [Fintype T] in
theorem unpair (z : E ⊕ T → ℝ) :
    Sum.elim (z ∘ Sum.inl) (z ∘ Sum.inr) = z := by
  funext i
  cases i <;> rfl

theorem null_pair (hA : A.PosSemidef) (hH : A * H = -B) (y : E → ℝ) (x : T → ℝ) :
    fromBlocks A B Bᵀ D *ᵥ Sum.elim y x = 0 ↔
      A *ᵥ (y - H *ᵥ x) = 0 ∧ (D + Bᵀ * H) *ᵥ x = 0 := by
  have h0 : Sum.elim (0 : E → ℝ) (0 : T → ℝ) = 0 := by
    funext i
    cases i <;> rfl
  have h := (block_solution (A:=A) (B:=B) (D:=D) (f:=0) (g:=0) y x).trans
    (Singular.condense hA hH (mulVec_zero A) D 0 y x)
  rw [h0,sub_zero,mulVec_zero,sub_zero] at h
  exact h

theorem split_null (hA : A.PosSemidef) (hH : A * H = -B)
    {z : E ⊕ T → ℝ} (hz : fromBlocks A B Bᵀ D *ᵥ z = 0) :
    A *ᵥ ((z ∘ Sum.inl) - H *ᵥ (z ∘ Sum.inr)) = 0 ∧
      (D + Bᵀ * H) *ᵥ (z ∘ Sum.inr) = 0 :=
  (null_pair hA hH _ _).mp (by rw [unpair]; exact hz)

theorem join_null (hA : A.PosSemidef) (hH : A * H = -B)
    {r : E → ℝ} {x : T → ℝ} (hr : A *ᵥ r = 0) (hx : (D + Bᵀ * H) *ᵥ x = 0) :
    fromBlocks A B Bᵀ D *ᵥ Sum.elim (r + H *ᵥ x) x = 0 :=
  (null_pair hA hH _ _).mpr ⟨by rw [add_sub_cancel_right,hr], hx⟩

/-- No mode can hide between the two tests. -/
def modes (hA : A.PosSemidef) (hH : A * H = -B) (D : Matrix T T ℝ) :
    (LinearMap.ker (fromBlocks A B Bᵀ D).mulVecLin) ≃ₗ[ℝ]
    (LinearMap.ker A.mulVecLin) × (LinearMap.ker (D+Bᵀ*H).mulVecLin) where
  toFun z :=
    (⟨z.val ∘ Sum.inl - H *ᵥ (z.val ∘ Sum.inr),
       (split_null hA hH (D:=D) (z:=z.val) z.property).1⟩,
     ⟨z.val ∘ Sum.inr,(split_null hA hH (D:=D) (z:=z.val) z.property).2⟩)
  invFun w := ⟨Sum.elim (w.1.val + H *ᵥ w.2.val) w.2.val,
    join_null hA hH (D:=D) (r:=w.1.val) (x:=w.2.val) w.1.property w.2.property⟩
  left_inv z := by
    apply Subtype.ext
    change Sum.elim (z.val ∘ Sum.inl - H *ᵥ (z.val ∘ Sum.inr) + H *ᵥ (z.val ∘ Sum.inr))
      (z.val ∘ Sum.inr) = z.val
    rw [sub_add_cancel,unpair]
  right_inv w := by
    apply Prod.ext
    · apply Subtype.ext
      exact add_sub_cancel_right w.1.val (H *ᵥ w.2.val)
    · rfl
  map_add' u v := by
    apply Prod.ext
    · apply Subtype.ext
      change (u.val ∘ Sum.inl + v.val ∘ Sum.inl) -
        H *ᵥ (u.val ∘ Sum.inr + v.val ∘ Sum.inr) =
        (u.val ∘ Sum.inl - H *ᵥ (u.val ∘ Sum.inr)) +
        (v.val ∘ Sum.inl - H *ᵥ (v.val ∘ Sum.inr))
      rw [mulVec_add]
      abel
    · rfl
  map_smul' a u := by
    apply Prod.ext
    · apply Subtype.ext
      change a • (u.val ∘ Sum.inl) - H *ᵥ (a • (u.val ∘ Sum.inr)) =
        a • (u.val ∘ Sum.inl - H *ᵥ (u.val ∘ Sum.inr))
      rw [mulVec_smul,smul_sub]
    · rfl

theorem nullity (hA : A.PosSemidef) (hH : A * H = -B) (D : Matrix T T ℝ) :
    Module.finrank ℝ (LinearMap.ker (fromBlocks A B Bᵀ D).mulVecLin) =
    Module.finrank ℝ (LinearMap.ker A.mulVecLin) +
      Module.finrank ℝ (LinearMap.ker (D + Bᵀ * H).mulVecLin) := by
  rw [(modes hA hH D).finrank_eq, Module.finrank_prod]

theorem pair_load (r f : E → ℝ) (x g : T → ℝ) (H : Matrix E T ℝ) :
    Sum.elim (r + H *ᵥ x) x ⬝ᵥ Sum.elim f g = r ⬝ᵥ f + x ⬝ᵥ (g + Hᵀ *ᵥ f) := by
  rw [split_dot,add_dotProduct,dotProduct_add,dotProduct_transpose_mulVec,
    dotProduct_comm (H *ᵥ x)]
  ring

/-- The two tests are necessary and sufficient, both for load balance
and for a unique reading. The second test has local dimension. -/
theorem balanced_iff (hA : A.PosSemidef) (hH : A * H = -B) :
    Balanced (fromBlocks A B Bᵀ D) (Sum.elim f g) ↔
      Balanced A f ∧ Balanced (D + Bᵀ * H) (g + Hᵀ *ᵥ f) := by
  constructor
  · intro ok
    constructor
    · intro r hr
      have h := ok _ (join_null hA hH hr (mulVec_zero (D+Bᵀ*H)))
      rwa [pair_load, zero_dotProduct, add_zero] at h
    · intro x hx
      have h := ok _ (join_null hA hH (mulVec_zero A) hx)
      rwa [pair_load, zero_dotProduct, zero_add] at h
  · rintro ⟨ha,hs⟩ z hz
    obtain ⟨hr,hx⟩ := split_null hA hH hz
    have h := pair_load (z ∘ Sum.inl - H *ᵥ (z ∘ Sum.inr)) f (z ∘ Sum.inr) g H
    rw [sub_add_cancel,unpair,ha _ hr,hs _ hx,add_zero] at h
    exact h

/-- Once prepared, balance of the first load never changes. -/
theorem equilibrium_iff (hk : (fromBlocks A B Bᵀ D).PosSemidef) (hH : A * H = -B) :
    (∃ y x, Equilibrium A B D f g y x) ↔
      Balanced A f ∧ Balanced (D + Bᵀ * H) (g + Hᵀ *ᵥ f) := by
  rw [← balanced_iff (principal hk) hH, ← solvable hk]
  constructor
  · rintro ⟨y,x,h⟩
    exact ⟨_, (block_solution _ _).mpr h⟩
  · rintro ⟨z,hz⟩
    exact ⟨z ∘ Sum.inl, z ∘ Sum.inr, (block_solution _ _).mp (by rw [unpair]; exact hz)⟩

omit [Fintype T] in
theorem adjusted (hA : A.PosSemidef) (hH : A * H = -B) (hc : A *ᵥ c = f) (g : T → ℝ) :
    g + Hᵀ *ᵥ f = g - Bᵀ *ᵥ c := by
  rw [← hc,← hA.isHermitian.isSymm.eq,mulVec_mulVec,← transpose_mul,hH,
    transpose_neg,neg_mulVec,sub_eq_add_neg]

/-- Complete test in terms of exactly the data used by the local solve. -/
theorem solve_local (hk : (fromBlocks A B Bᵀ D).PosSemidef) (hH : A * H = -B)
    (hc : A *ᵥ c = f) :
    (∃ y x, Equilibrium A B D f g y x) ↔
      ∀ r, (D + Bᵀ * H) *ᵥ r = 0 → r ⬝ᵥ (g - Bᵀ *ᵥ c) = 0 := by
  rw [equilibrium_iff hk hH,adjusted (principal hk) hH hc, and_iff_right
    ((solvable (principal hk) f).mp ⟨c,hc⟩)]
  rfl

/-- Failure of the analogous load test for a probe gives every real
value of the requested reading, even when a displacement solution exists. -/
theorem attainable {K : Matrix E E ℝ} {b u v : E → ℝ}
    (hu : K *ᵥ u = b) (h : ¬Balanced K v) (target : ℝ) :
    ∃ w, K *ᵥ w = b ∧ w ⬝ᵥ v = target := by
  unfold Balanced at h
  push Not at h
  obtain ⟨z, hz, hv⟩ := h
  refine ⟨u + ((target - u ⬝ᵥ v) / (z ⬝ᵥ v)) • z, ?_, ?_⟩
  · rw [mulVec_add, mulVec_smul, hu,hz, smul_zero, add_zero]
  · rw [add_dotProduct, smul_dotProduct, smul_eq_mul, div_mul_cancel₀ _ hv]
    ring

theorem classify (hA : A.PosSemidef) (hH : A * H = -B)
    {y : E → ℝ} {x : T → ℝ} (hu : Equilibrium A B D f g y x)
    (p : E → ℝ) (q : T → ℝ) :
    let good := Balanced A p ∧ Balanced (D + Bᵀ * H) (q + Hᵀ *ᵥ p)
    (good → ∀ y' x', Equilibrium A B D f g y' x' →
      y' ⬝ᵥ p + x' ⬝ᵥ q = y ⬝ᵥ p + x ⬝ᵥ q) ∧
    (¬good → ∀ a, ∃ y' x', Equilibrium A B D f g y' x' ∧
      y' ⬝ᵥ p + x' ⬝ᵥ q = a) := by
  dsimp only
  rw [← balanced_iff hA hH]
  have h := (block_solution _ _).mpr hu
  constructor
  · intro ok y' x' hv
    have he := (block_solution _ _).mpr hv
    have heq := ok (Sum.elim y' x' - Sum.elim y x)
      (by rw [mulVec_sub, he, h, sub_self])
    rwa [sub_dotProduct, split_dot, split_dot, sub_eq_zero] at heq
  · intro fail a
    obtain ⟨w,hw,hv⟩ := attainable h fail a
    refine ⟨w ∘ Sum.inl,w ∘ Sum.inr, (block_solution _ _).mp (by rw [unpair]; exact hw), ?_⟩
    rw [← split_dot,unpair,hv]

end LocalEdit.Alternative
