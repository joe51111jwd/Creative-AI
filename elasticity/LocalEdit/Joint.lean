module

public import LocalEdit.Envelope
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring

/-!
Information from a single old field. Boundary attainability, including
support before and after the edit, and a sharp joint inequality for a
pair consisting of work and one signed reading. The unknown exterior is
allowed any positive semidefinite completion as in LocalEdit.Envelope.
-/
@[expose] public section
noncomputable section
open Matrix

namespace LocalEdit.Joint
open Envelope

variable {N : Type*} [Fintype N] {A B R : Matrix N N ℝ}
variable {x y z r q v u w : N → ℝ}

def OnSpan (A : Matrix N N ℝ) (v x : N → ℝ) :=
  ∀ s t : ℝ, s • v + t • x ≠ 0 →
    0 < a A (s • v + t • x) (s • v + t • x)

theorem old_on_span (h : (A+R).PosDef) (hv : R *ᵥ v = 0) (hx : R *ᵥ x = 0) :
    OnSpan A v x := by
  intro s t hz
  have hp := h.dotProduct_mulVec_pos hz
  rw [star_trivial,add_mulVec] at hp
  have he : R *ᵥ (s • v + t • x) = 0 := by
    rw [mulVec_add,mulVec_smul,mulVec_smul,hx,hv,smul_zero,smul_zero,add_zero]
  rw [he,add_zero] at hp
  exact hp

theorem annihilated (h : (A+R) *ᵥ x = r) (hR : R.PosSemidef)
    (he : a A x x = x ⬝ᵥ r) : R *ᵥ x = 0 := by
  have h0 : a R x x = 0 := by
    rw [← h,add_mulVec,dotProduct_add] at he
    unfold a at he ⊢
    linarith only [he]
  exact hR.dotProduct_mulVec_zero_iff.mp (by simpa only [a,star_trivial] using h0)

section Null
variable [DecidableEq N]

def perpVec (x : N → ℝ) : Matrix N N ℝ := Envelope.drop x x (x ⬝ᵥ x)

theorem project (x z : N → ℝ) :
    perpVec x *ᵥ z = z - (x ⬝ᵥ z/(x ⬝ᵥ x)) • x := drop_act _ _ _ _

theorem kills (x : N → ℝ) : perpVec x *ᵥ x = 0 := by
  rw [project]
  by_cases hx : x = 0
  · rw [hx,smul_zero,sub_zero]
  have hn : x ⬝ᵥ x ≠ 0 := fun h => hx (dotProduct_self_eq_zero.mp h)
  rw [div_self hn,one_smul,sub_self]

def removeTwo (v x : N → ℝ) := perpVec (perpVec v *ᵥ x) * perpVec v

theorem span_of {z : N → ℝ} (h : removeTwo v x *ᵥ z = 0) :
    ∃ s t : ℝ, z = s • v + t • x := by
  rw [removeTwo,← mulVec_mulVec,project,sub_eq_zero] at h
  let p := perpVec v *ᵥ x
  let t := (p ⬝ᵥ perpVec v *ᵥ z)/(p ⬝ᵥ p)
  change perpVec v *ᵥ z = t • (perpVec v *ᵥ x) at h
  rw [project,project] at h
  refine ⟨v ⬝ᵥ z/(v ⬝ᵥ v)-t*(v ⬝ᵥ x/(v ⬝ᵥ v)), t, ?_⟩
  refine (sub_eq_iff_eq_add.mp h).trans ?_
  rw [smul_sub,smul_smul,sub_smul]
  abel

theorem supported (hA : A.PosSemidef) (hv : OnSpan A v x) :
    (A + (removeTwo v x)ᵀ * removeTwo v x).PosDef := by
  let D := removeTwo v x
  have hd : (Dᵀ*D).PosSemidef := by
    have hh := (PosSemidef.one : (1 : Matrix N N ℝ).PosSemidef).conjTranspose_mul_mul_same D
    rwa [conjTranspose_eq_transpose_of_trivial,mul_one] at hh
  apply PosDef.of_dotProduct_mulVec_pos (hA.add hd).isHermitian
  intro z hz
  rw [star_trivial,add_mulVec,dotProduct_add,← mulVec_mulVec,dotProduct_transpose_mulVec]
  by_cases hn : D *ᵥ z = 0
  · change 0 < a A z z + (D *ᵥ z) ⬝ᵥ (D *ᵥ z)
    rw [hn,dotProduct_zero,add_zero]
    obtain ⟨s,t,hst⟩ := span_of hn
    rw [hst] at hz ⊢
    exact hv s t hz
  · have hh := (PosDef.one : (1 : Matrix N N ℝ).PosDef).dotProduct_mulVec_pos hn
    rw [star_trivial,one_mulVec] at hh
    exact add_pos_of_nonneg_of_pos (energy_nonneg hA z) hh

end Null

theorem boundary (hA : A.PosSemidef) (hB : B.PosSemidef) (hu : A *ᵥ x = r) :
    Possible A B v r x ↔ OnSpan A v x ∧ OnSpan B v x := by
  classical
  constructor
  · rintro ⟨U,h,he⟩
    rw [add_mulVec,hu] at he
    have hx : U *ᵥ x = 0 := add_left_cancel (he.trans (add_zero _).symm)
    exact ⟨old_on_span h.after h.fixed hx,old_on_span h.before h.fixed hx⟩
  · rintro ⟨ha,hb⟩
    let D := removeTwo v x
    have hd : (Dᵀ*D).PosSemidef := by
      have hh := (PosSemidef.one : (1 : Matrix N N ℝ).PosSemidef).conjTranspose_mul_mul_same D
      rwa [conjTranspose_eq_transpose_of_trivial,mul_one] at hh
    refine ⟨Dᵀ*D,⟨hd,?_,supported hA ha,supported hB hb⟩,?_⟩
    · unfold D removeTwo
      rw [← mulVec_mulVec,← mulVec_mulVec,kills,mulVec_zero,mulVec_zero]
    · unfold D removeTwo
      rw [add_mulVec,← mulVec_mulVec,← mulVec_mulVec,kills,mulVec_zero,add_zero,hu]

/-- Exact feasibility, including both endpoints of the compliance range. -/
theorem reachable (hA : A.PosSemidef) (hB : B.PosSemidef) (h : Allowed A B v R)
    (hr : v ⬝ᵥ r = 0) :
    Possible A B v r x ↔
      (a A v x = 0 ∧ a A x x < x ⬝ᵥ r) ∨
      (A *ᵥ x = r ∧ OnSpan A v x ∧ OnSpan B v x) := by
  constructor
  · intro ok
    obtain ⟨ho,hx⟩ := necessary hr ok
    rcases hx.eq_or_lt with he|hi
    · have ha : A *ᵥ x = r := by
        obtain ⟨U,hh,hU⟩ := ok
        have hu := annihilated hU hh.psd he
        rwa [add_mulVec,hu,add_zero] at hU
      exact Or.inr ⟨ha,(boundary hA hB ha).mp ok⟩
    · exact Or.inl ⟨ho,hi⟩
  · rintro (⟨ho,hi⟩|⟨ha,hx⟩)
    · exact interior hA hB h hr ho hi
    · exact (boundary hA hB ha).mpr hx


theorem strict (hr : v ⬝ᵥ r = 0) (ok : Possible A B v r x)
    (hx : A *ᵥ x ≠ r) : a A x x < x ⬝ᵥ r := by
  refine (necessary hr ok).2.lt_of_ne (fun he => hx ?_)
  obtain ⟨U,h,hx⟩ := ok
  have e := annihilated hx h.psd he
  rwa [add_mulVec,e,add_zero] at hx

theorem no_lower (ok : Possible A B v r x) (hr : r ≠ 0) : 0 < x ⬝ᵥ r := by
  obtain ⟨U,h,hx⟩ := ok
  have hn : x ≠ 0 := by
    intro h0
    exact hr (hx.symm.trans (by rw [h0,mulVec_zero]))
  simpa only [star_trivial,hx] using h.after.dotProduct_mulVec_pos hn

theorem top_iff (hA : A.PosSemidef) (hr : v ⬝ᵥ r = 0)
    (hu : A *ᵥ u = r) (ok : Possible A B v r x) :
    x ⬝ᵥ r = u ⬝ᵥ r ↔ A *ᵥ x = r := by
  have e := a_symm hA u x
  unfold a at e
  rw [hu] at e
  constructor
  · intro ht
    by_contra hn
    have hi := strict hr ok hn
    have hp := energy_nonneg hA (u-x)
    unfold a at hi hp
    rw [sub_dotProduct,mulVec_sub,hu,dotProduct_sub,dotProduct_sub,e] at hp
    linarith only [hp,hi,ht]
  · intro hx
    rw [hx] at e
    exact e.symm

/-- Projection with denominators cleared. -/
def proj (u r x : N → ℝ) := (u ⬝ᵥ r) • x - (x ⬝ᵥ r) • u

theorem proj_ortho (u r x : N → ℝ) : proj u r x ⬝ᵥ r = 0 := by
  simp only [proj,sub_dotProduct,smul_dotProduct,smul_eq_mul]
  ring

theorem proj_pair (hA : A.PosSemidef) (hu : A *ᵥ u = r) (x w : N → ℝ) :
    a A (proj u r x) (proj u r w) =
    (u ⬝ᵥ r)*((u ⬝ᵥ r)*a A x w - (x ⬝ᵥ r)*(w ⬝ᵥ r)) := by
  have hs := a_symm hA u w
  unfold a at hs ⊢
  rw [hu] at hs
  simp only [proj,mulVec_sub,mulVec_smul,hu,sub_dotProduct,smul_dotProduct,
    dotProduct_sub,dotProduct_smul,smul_eq_mul,hs]
  ring

/-- A simultaneous reading and work bound. It is sharper than using
independent marginal ranges when either quantity is constrained. -/
theorem ellipse (hA : A.PosSemidef) (hr : v ⬝ᵥ r = 0) (ok : Possible A B v r x)
    (hu : A *ᵥ u = r) (ha : 0 < u ⬝ᵥ r) (hw : A *ᵥ w = q) :
    let m := u ⬝ᵥ r
    let t := x ⬝ᵥ r
    let d := m*(w ⬝ᵥ q) - (w ⬝ᵥ r)^2
    (m*(x ⬝ᵥ q)-t*(w ⬝ᵥ r))^2 ≤ t*(m-t)*d := by
  dsimp only
  have he := psd_cs hA (proj u r x) (proj u r w)
  have ht := energy_nonneg hA (proj u r w)
  rw [proj_pair hA hu,show a A w w = w ⬝ᵥ q by rw [a,hw]] at ht
  rw [proj_pair hA hu,proj_pair hA hu,proj_pair hA hu,
    show a A w w = w ⬝ᵥ q by rw [a,hw], show a A x w = x ⬝ᵥ q by rw [a,hw]] at he
  have hp := mul_le_mul_of_nonneg_right
    (mul_le_mul_of_nonneg_left (mul_le_mul_of_nonneg_left (necessary hr ok).2 ha.le) ha.le) ht
  apply (mul_le_mul_iff_right₀ (sq_pos_of_pos ha)).mp
  linarith only [he,hp]


theorem strict_ellipse (hA : A.PosSemidef) (hr : v ⬝ᵥ r = 0) (ok : Possible A B v r x)
    (hu : A *ᵥ u = r) (ha : 0 < u ⬝ᵥ r) (hw : A *ᵥ w = q)
    (hx : x ⬝ᵥ r < u ⬝ᵥ r) (hd : 0 < (u ⬝ᵥ r)*(w ⬝ᵥ q) - (w ⬝ᵥ r)^2) :
    let m := u ⬝ᵥ r
    let t := x ⬝ᵥ r
    let d := m*(w ⬝ᵥ q) - (w ⬝ᵥ r)^2
    (m*(x ⬝ᵥ q)-t*(w ⬝ᵥ r))^2 < t*(m-t)*d := by
  dsimp only
  have he := psd_cs hA (proj u r x) (proj u r w)
  have ht : 0 < (u ⬝ᵥ r)*((u ⬝ᵥ r)*(w ⬝ᵥ q) - (w ⬝ᵥ r)*(w ⬝ᵥ r)) := by
    rw [← sq]
    exact mul_pos ha hd
  rw [proj_pair hA hu,proj_pair hA hu,proj_pair hA hu,
    show a A w w = w ⬝ᵥ q by rw [a,hw], show a A x w = x ⬝ᵥ q by rw [a,hw]] at he
  have hs := strict hr ok (mt (top_iff hA hr hu ok).mpr hx.ne)
  have hp := mul_lt_mul_of_pos_right
    (mul_lt_mul_of_pos_left (mul_lt_mul_of_pos_left hs ha) ha) ht
  apply (mul_lt_mul_iff_right₀ (sq_pos_of_pos ha)).mp
  linarith only [he,hp]

theorem parameters (m t c l d : ℝ) (hm : 0 < m) (hd : 0 < d)
    (hi : (m*c-t*l)^2 < t*(m-t)*d) :
    ∃ p b : ℝ, p*m=t ∧ p*l+b*d=c ∧ p^2*m+b^2*(m*d)<t := by
  let p := t/m
  let b := (c-p*l)/d
  have hp : p*m=t := div_mul_cancel₀ _ hm.ne'
  have hb : p*l+b*d=c := by
    have e : b*d = c-p*l := div_mul_cancel₀ _ hd.ne'
    rw [e]
    ring
  refine ⟨p,b,hp,hb,?_⟩
  rw [← hp,← hb] at hi
  rw [← hp]
  apply (mul_lt_mul_iff_right₀ (mul_pos hm hd)).mp
  linarith only [hi]

theorem split (hA : A.PosSemidef) (hu : A *ᵥ u = r) (hwr : w ⬝ᵥ r = 0)
    (p b : ℝ) : a A (p • u + b • w) (p • u + b • w) =
      p^2*(u ⬝ᵥ r) + b^2*a A w w := by
  have hs := a_symm hA u w
  unfold a at hs ⊢
  rw [hu,hwr] at hs
  simp only [mulVec_add,mulVec_smul,hu,add_dotProduct,smul_dotProduct,
    dotProduct_add,dotProduct_smul,smul_eq_mul,hs,hwr]
  ring

/-- Every interior point of the ellipse is attained with both systems
still supported. Neither endpoint of a vertical slice needs to be attained. -/
theorem ellipse_sharp (hA : A.PosSemidef) (hB : B.PosSemidef) (h : Allowed A B v R)
    (hr : v ⬝ᵥ r = 0) (hq : v ⬝ᵥ q = 0) (hu : A *ᵥ u = r) (ha : 0 < u ⬝ᵥ r)
    (hw : A *ᵥ w = q) (hd : 0 < (u ⬝ᵥ r)*(w ⬝ᵥ q) - (w ⬝ᵥ r)^2)
    (t c : ℝ) (hi : ((u ⬝ᵥ r)*c-t*(w ⬝ᵥ r))^2 <
      t*((u ⬝ᵥ r)-t)*((u ⬝ᵥ r)*(w ⬝ᵥ q) - (w ⬝ᵥ r)^2)) :
    ∃ y, Possible A B v r y ∧ y ⬝ᵥ r = t ∧ y ⬝ᵥ q = c := by
  obtain ⟨p,b,hp,hb,he⟩ := parameters _ _ _ _ _ ha hd hi
  let y := p • u + b • proj u r w
  have hs := a_symm hA u w
  rw [a,a,hw,hu] at hs
  have h1 : y ⬝ᵥ r = t := by
    unfold y
    rw [add_dotProduct,smul_dotProduct,smul_dotProduct,proj_ortho,
      smul_zero,add_zero,smul_eq_mul,hp]
  have h2 : y ⬝ᵥ q = c := by
    unfold y proj
    simp only [add_dotProduct,sub_dotProduct,smul_dotProduct,smul_eq_mul,hs]
    linarith only [hb]
  refine ⟨y,interior hA hB h hr ?_ ?_, h1,h2⟩
  · unfold a y proj
    simp only [mulVec_add,mulVec_sub,mulVec_smul,hu,hw,dotProduct_add,dotProduct_sub,
      dotProduct_smul,hr,hq,smul_zero,sub_zero,add_zero]
  · rw [h1]
    unfold y
    rw [split hA hu (proj_ortho u r w),proj_pair hA hu,
      show a A w w = w ⬝ᵥ q by rw [a,hw],← sq]
    exact he

/-- For an unbounded work range the parabolic cross-section also has
open sides if its residual energy is positive. -/
theorem strict_parabola (hA : A.PosSemidef) (hr : v ⬝ᵥ r = 0) (ok : Possible A B v r x)
    (hn : ¬∃ z, A *ᵥ z = r) (k : ℝ) (hw : A *ᵥ w = q - k • r)
    (hp : 0 < a A w w) :
    (x ⬝ᵥ q - k*(x ⬝ᵥ r))^2 < (x ⬝ᵥ r)*a A w w := by
  have he := strict hr ok (fun hz => hn ⟨x,hz⟩)
  have hi := (psd_cs hA x w).trans_lt (mul_lt_mul_of_pos_right he hp)
  rw [show a A x w = x ⬝ᵥ A *ᵥ w from rfl,hw,dotProduct_sub,dotProduct_smul,smul_eq_mul] at hi
  exact hi


theorem strict_side (hA : A.PosSemidef) (hr : v ⬝ᵥ r = 0) (ok : Possible A B v r x)
    (hn : ¬∃ z, A *ᵥ z = r) (k : ℝ) (hw : A *ᵥ w = q - k • r)
    (hp : 0 < a A w w) : 0 < 4*k*(x ⬝ᵥ q) + a A w w := by
  apply pos_of_mul_pos_right _ (work_pos ok hn).le
  linarith only [strict_parabola hA hr ok hn k hw hp,
    sq_nonneg (x ⬝ᵥ q + k*(x ⬝ᵥ r))]

/-- A separating line for a work threshold T and a signed limit Z.
The witness weight l can be chosen in floating point or by exact rational
arithmetic. The decision only needs the following two scalar inequalities. -/
theorem screen (hA : A.PosSemidef) (hr : v ⬝ᵥ r = 0) (ok : Possible A B v r x)
    (hu : A *ᵥ u = r) (hw : A *ᵥ w = q)
    (T Z l : ℝ) (hl : 0 ≤ l)
    (hs : 2*(Z+l*T) < u ⬝ᵥ q + l*(u ⬝ᵥ r))
    (hd : (u ⬝ᵥ r)*(w ⬝ᵥ q+2*l*(u ⬝ᵥ q)+l^2*(u ⬝ᵥ r)) <
      (u ⬝ᵥ q + l*(u ⬝ᵥ r)-2*(Z+l*T))^2) :
    ¬ (x ⬝ᵥ r ≤ T ∧ x ⬝ᵥ q ≤ Z) := by
  rintro ⟨ht,hz⟩
  have he : A *ᵥ (w + l • u) = q + l • r := by rw [mulVec_add,mulVec_smul,hw,hu]
  have eq := a_symm hA w u
  rw [a,a,hu,hw] at eq
  have hi := signed hA hr ok hu he
  have ord : u ⬝ᵥ q+l*(u ⬝ᵥ r)-2*(Z+l*T) ≤
      u ⬝ᵥ q+l*(u ⬝ᵥ r)-2*(x ⬝ᵥ q+l*(x ⬝ᵥ r)) := by
    linarith only [hz,mul_le_mul_of_nonneg_left ht hl]
  have hh := pow_le_pow_left₀ (sub_pos.mpr hs).le ord 2
  simp only [add_dotProduct,smul_dotProduct,dotProduct_add,dotProduct_smul,smul_eq_mul,eq] at hi
  linarith only [hi,hd,hh]

end LocalEdit.Joint
