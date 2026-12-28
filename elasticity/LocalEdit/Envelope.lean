module

public import LocalEdit.Alternative
public import LocalEdit.Midpoint
import Mathlib.Tactic.FieldSimp
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring

/-!
Sharp information bounds. A known old displacement v identifies one action
of the unknown exterior. Allow any positive semidefinite exterior consistent
with that action, provided the old and new problems are both supported.
This is a relaxation of a specific mesh. The converse construction here need
not produce the stiffness matrix of another elastic mesh.
-/
@[expose] public section
noncomputable section
open Matrix

namespace LocalEdit.Envelope

variable {N : Type*} [Fintype N]
variable {v p q w r u x : N → ℝ} {A B E R : Matrix N N ℝ}

def rankOne (p : N → ℝ) (d : ℝ) := d⁻¹ • vecMulVec p p

theorem rank_act (p x : N → ℝ) (d : ℝ) :
    rankOne p d *ᵥ x = ((p ⬝ᵥ x)/d) • p := by
  rw [rankOne,smul_mulVec,vecMulVec_mulVec]
  ext i
  simp [div_eq_mul_inv]
  ring

theorem rank_energy (p x : N → ℝ) (d : ℝ) :
    a (rankOne p d) x x = (p ⬝ᵥ x)^2/d := by
  rw [a,rank_act,dotProduct_smul,smul_eq_mul,dotProduct_comm x p]
  ring

omit [Fintype N] in
theorem rank_psd (p : N → ℝ) {d : ℝ} (hd : 0 ≤ d) : (rankOne p d).PosSemidef := by
  have h : (vecMulVec p p).PosSemidef := by
    simpa only [star_trivial] using posSemidef_vecMulVec_self_star p
  exact h.smul (inv_nonneg.mpr hd)

/-- Includes the case vᵀEv = 0, where Ev = 0 and the least part is zero. -/
theorem least_part (hE : E.PosSemidef) (hv : E *ᵥ v = w) :
    (rankOne w (v ⬝ᵥ w)).PosSemidef ∧
    rankOne w (v ⬝ᵥ w) *ᵥ v = w ∧ (E - rankOne w (v ⬝ᵥ w)).PosSemidef := by
  have hd : 0 ≤ v ⬝ᵥ w := by rw [← hv]; exact energy_nonneg hE v
  have hp := rank_psd w hd
  refine ⟨hp, ?_, ?_⟩
  · rw [rank_act, dotProduct_comm w v]
    rcases hd.eq_or_lt with h|h
    · have eq : w = 0 := by
        rw [← hv] at h ⊢
        exact hE.dotProduct_mulVec_zero_iff.mp (by simpa only [star_trivial] using h.symm)
      rw [eq,smul_zero]
    · rw [div_self h.ne',one_smul]
  · apply PosSemidef.of_dotProduct_mulVec_nonneg (hE.isHermitian.sub hp.isHermitian)
    intro z
    rw [star_trivial,sub_mulVec,dotProduct_sub]
    apply sub_nonneg.mpr
    change a (rankOne w _) z z ≤ a E z z
    rw [rank_energy, dotProduct_comm w z]
    rcases hd.eq_or_lt with h|h
    · rw [← h,div_zero]
      exact energy_nonneg hE z
    · apply (div_le_iff₀ h).mpr
      rw [← hv]
      exact psd_cs hE z v

theorem completions (hE : E.PosSemidef) (hv : E *ᵥ v = w) :
    ∀ F : Matrix N N ℝ,
      (F.PosSemidef ∧ F *ᵥ v = w) ↔
      ∃ U : Matrix N N ℝ, U.PosSemidef ∧ U *ᵥ v = 0 ∧ F = rankOne w (v ⬝ᵥ w) + U := by
  intro F
  obtain ⟨hp,he,_⟩ := least_part hE hv
  constructor
  · rintro ⟨hF,hv'⟩
    refine ⟨_,(least_part hF hv').2.2,?_,?_⟩
    · rw [sub_mulVec,he,hv',sub_self]
    · abel
  · rintro ⟨U,hu,hn,rfl⟩
    exact ⟨hp.add hu,by rw [add_mulVec,hn,add_zero,he]⟩

/-- A is the known minimum part after the edit and B the minimum part
before it. The unknown remaining stiffness is R in both systems. -/
structure Allowed (A B : Matrix N N ℝ) (v : N → ℝ) (R : Matrix N N ℝ) : Prop where
  psd : R.PosSemidef
  fixed : R *ᵥ v = 0
  after : (A+R).PosDef
  before : (B+R).PosDef

def Possible (A B : Matrix N N ℝ) (v r x : N → ℝ) :=
  ∃ R, Allowed A B v R ∧ (A+R) *ᵥ x = r

theorem necessary (hr : v ⬝ᵥ r = 0) (ok : Possible A B v r x) :
    a A v x = 0 ∧ a A x x ≤ x ⬝ᵥ r := by
  obtain ⟨R,h,eq⟩ := ok
  have hh := a_symm h.psd v x
  rw [a,a,h.fixed,dotProduct_zero] at hh
  rw [← eq,add_mulVec,dotProduct_add,hh,add_zero] at hr
  refine ⟨hr,?_⟩
  rw [← eq,add_mulVec,dotProduct_add]
  exact le_add_of_nonneg_right (energy_nonneg h.psd x)

section Construct

variable [DecidableEq N]

def drop (x p : N → ℝ) (d : ℝ) : Matrix N N ℝ := 1 - d⁻¹ • vecMulVec x p

def fill (R : Matrix N N ℝ) (x p : N → ℝ) (d : ℝ) :=
  rankOne p d + (drop x p d)ᵀ * R * drop x p d

theorem drop_act (x p z : N → ℝ) (d : ℝ) :
    drop x p d *ᵥ z = z - (p ⬝ᵥ z/d) • x := by
  rw [drop,sub_mulVec,one_mulVec,smul_mulVec,vecMulVec_mulVec]
  ext i
  simp [div_eq_mul_inv]
  ring

theorem fill_energy (R : Matrix N N ℝ) (x p z : N → ℝ) (d : ℝ) :
    a (fill R x p d) z z =
      (p ⬝ᵥ z)^2/d + a R (drop x p d *ᵥ z) (drop x p d *ᵥ z) := by
  rw [← rank_energy,fill,a,a,a,add_mulVec,dotProduct_add,
    ← mulVec_mulVec,← mulVec_mulVec,dotProduct_transpose_mulVec,dotProduct_comm
      (R *ᵥ (drop x p d *ᵥ z))]

theorem fill_psd (hR : R.PosSemidef) (x p : N → ℝ) {d : ℝ} (hd : 0 < d) :
    (fill R x p d).PosSemidef := by
  have ht := hR.conjTranspose_mul_mul_same (drop x p d)
  rw [conjTranspose_eq_transpose_of_trivial] at ht
  exact (rank_psd p hd.le).add ht

theorem fill_supported (hA : A.PosSemidef) (hR : R.PosSemidef)
    (hk : (A+R).PosDef) (x p : N → ℝ) {d : ℝ} (hd : 0 < d) :
    (A + fill R x p d).PosDef := by
  apply PosDef.of_dotProduct_mulVec_pos (hA.add (fill_psd hR x p hd)).isHermitian
  intro z hz
  rw [star_trivial,add_mulVec,dotProduct_add]
  change 0 < a A z z + a (fill R x p d) z z
  rw [fill_energy]
  by_cases h : p ⬝ᵥ z = 0
  · rw [drop_act,h,zero_div,zero_smul,sub_zero,zero_pow (by decide : 2 ≠ 0),zero_div,zero_add]
    have e := hk.dotProduct_mulVec_pos hz
    rwa [star_trivial,add_mulVec,dotProduct_add] at e
  · exact add_pos_of_nonneg_of_pos (energy_nonneg hA z)
      (add_pos_of_pos_of_nonneg (div_pos (sq_pos_of_ne_zero h) hd) (energy_nonneg hR _))

end Construct

/-- Every strictly interior correction is realizable. Starting from any
admissible stiffness prevents the construction from introducing a mechanism. -/
theorem interior (hA : A.PosSemidef) (hB : B.PosSemidef) (h : Allowed A B v R)
    (hr : v ⬝ᵥ r = 0) (ho : a A v x = 0) (hd : a A x x < x ⬝ᵥ r) :
    Possible A B v r x := by
  classical
  let z := r - A *ᵥ x
  have hv : z ⬝ᵥ v = 0 := by
    rw [dotProduct_comm]
    exact (dotProduct_sub _ _ _).trans (by rw [hr, show v ⬝ᵥ A *ᵥ x = 0 from ho,sub_self])
  have hp : 0 < z ⬝ᵥ x := by
    rw [dotProduct_comm]
    change 0 < x ⬝ᵥ (r-A *ᵥ x)
    rw [dotProduct_sub]
    exact sub_pos.mpr hd
  refine ⟨fill R x z (z ⬝ᵥ x),⟨fill_psd h.psd x z hp,?_,
    fill_supported hA h.psd h.after x z hp,fill_supported hB h.psd h.before x z hp⟩,?_⟩
  · rw [fill,add_mulVec,rank_act,← mulVec_mulVec,← mulVec_mulVec,drop_act,
      hv,zero_div,zero_smul,zero_smul,sub_zero,h.fixed,mulVec_zero,add_zero]
  · rw [add_mulVec,fill,add_mulVec,rank_act,← mulVec_mulVec,← mulVec_mulVec,drop_act,
      div_self hp.ne',one_smul,one_smul,sub_self,mulVec_zero,mulVec_zero,add_zero]
    unfold z
    abel

/-- Transfer between a full answer and a correction about any multiple
of the old solution. This includes the zero-load case v = 0. -/
theorem centered (s : ℝ) :
    Possible A B v (s • (A *ᵥ v) + r) (s • v + x) ↔ Possible A B v r x := by
  have eq {U : Matrix N N ℝ} (h : Allowed A B v U) :
      (A+U) *ᵥ (s • v + x) = s • (A *ᵥ v) + (A+U) *ᵥ x := by
    rw [mulVec_add,mulVec_smul,add_mulVec,h.fixed,add_zero]
  constructor
  · rintro ⟨U,h,hu⟩
    rw [eq h,add_right_inj] at hu
    exact ⟨U,h,hu⟩
  · rintro ⟨U,h,hu⟩
    exact ⟨U,h,by rw [eq h,hu]⟩

theorem read_centered (hA : A.PosSemidef) (hr : v ⬝ᵥ r = 0)
    (ok : Possible A B v r x) (s t : ℝ) (q : N → ℝ) :
    (s • v + x) ⬝ᵥ (t • (A *ᵥ v) + q) =
      s*(v ⬝ᵥ (t • (A *ᵥ v) + q)) + x ⬝ᵥ q := by
  have hv := (a_symm hA x v).trans (necessary hr ok).1
  rw [add_dotProduct,smul_dotProduct,smul_eq_mul,dotProduct_add x,dotProduct_smul,
    smul_eq_mul,show x ⬝ᵥ A *ᵥ v = 0 from hv,mul_zero,zero_add]

theorem finite (hA : A.PosSemidef) (hr : v ⬝ᵥ r = 0)
    (ok : Possible A B v r x) (hu : A *ᵥ u = r) :
    0 ≤ x ⬝ᵥ r ∧ x ⬝ᵥ r ≤ u ⬝ᵥ r := by
  have hl := (necessary hr ok).2
  refine ⟨(energy_nonneg hA x).trans hl,?_⟩
  have hi := energy_nonneg hA (u-x)
  have hux := a_symm hA u x
  unfold a at hl hi hux
  rw [hu] at hux
  rw [sub_dotProduct,mulVec_sub,hu,dotProduct_sub,dotProduct_sub,hux] at hi
  linarith only [hi,hl]

theorem scaled (hA : A.PosSemidef) (hB : B.PosSemidef) (h : Allowed A B v R)
    (hr : v ⬝ᵥ r = 0) (hu : A *ᵥ u = r) (hp : 0 < u ⬝ᵥ r)
    (t : ℝ) (h0 : 0 < t) (h1 : t < 1) : Possible A B v r (t • u) := by
  apply interior hA hB h hr
  · rw [a, mulVec_smul,hu,dotProduct_smul,hr,smul_zero]
  · rw [a, mulVec_smul,hu,smul_dotProduct,dotProduct_smul,smul_dotProduct]
    simp only [smul_eq_mul]
    exact (mul_lt_mul_of_pos_left ((mul_lt_of_lt_one_left hp h1)) h0)

/-- The work increment can take every value strictly between the endpoints. -/
theorem sharp (hA : A.PosSemidef) (hB : B.PosSemidef) (h : Allowed A B v R)
    (hr : v ⬝ᵥ r = 0) (hu : A *ᵥ u = r) (c : ℝ) (hc : 0 < c) (hc' : c < u ⬝ᵥ r) :
    ∃ y, Possible A B v r y ∧ y ⬝ᵥ r = c := by
  have hp := hc.trans hc'
  refine ⟨_,scaled hA hB h hr hu hp (c/(u ⬝ᵥ r))
    (div_pos hc hp) ((div_lt_one hp).mpr hc'),?_⟩
  rw [smul_dotProduct,smul_eq_mul,div_mul_cancel₀ _ hp.ne']

/-- If the minimum stiffness cannot balance the load, every positive
work increment is possible, even though both full systems are supported. -/
theorem infinite (hA : A.PosSemidef) (hB : B.PosSemidef) (h : Allowed A B v R)
    (hr : v ⬝ᵥ r = 0) (hn : ¬∃ z, A *ᵥ z = r) (c : ℝ) (hc : 0 < c) :
    ∃ y, Possible A B v r y ∧ y ⬝ᵥ r = c := by
  obtain ⟨z,hz,hw⟩ := (Alternative.no_solution hA r).mp hn
  let y := (c/(z ⬝ᵥ r)) • z
  have hy : A *ᵥ y = 0 := by rw [show y = _ from rfl, mulVec_smul, hz, smul_zero]
  have eq : y ⬝ᵥ r = c := by
    unfold y
    rw [smul_dotProduct,smul_eq_mul,div_mul_cancel₀ _ hw]
  exact ⟨y,interior hA hB h hr (by rw [a,hy,dotProduct_zero])
    (by rw [a,hy,dotProduct_zero,eq]; exact hc),eq⟩


/-- Centered signed observations are bounded by the support function
of a possibly degenerate ellipsoid. -/
theorem signed (hA : A.PosSemidef) (hr : v ⬝ᵥ r = 0)
    (ok : Possible A B v r x) (hu : A *ᵥ u = r) (hw : A *ᵥ w = q) :
    (2 * (x ⬝ᵥ q) - u ⬝ᵥ q)^2 ≤ (u ⬝ᵥ r)*(w ⬝ᵥ q) := by
  have hx := (necessary hr ok).2
  have eq := a_symm hA u x
  unfold a at eq hx
  rw [hu] at eq
  have dist : a A ((2:ℝ)•x-u) ((2:ℝ)•x-u) ≤ u ⬝ᵥ r := by
    unfold a
    simp only [mulVec_sub,mulVec_smul,hu,sub_dotProduct,smul_dotProduct,
      dotProduct_sub,dotProduct_smul,smul_eq_mul]
    linarith only [eq,hx]
  have hi := (psd_cs hA ((2:ℝ)•x-u) w).trans
    (mul_le_mul_of_nonneg_right dist (energy_nonneg hA w))
  simpa only [a,hw,sub_dotProduct,smul_dotProduct,smul_eq_mul] using hi

theorem direction (hA : A.PosSemidef) (hB : B.PosSemidef) (h : Allowed A B v R)
    (hr : v ⬝ᵥ r = 0) (hu : A *ᵥ u = r) (ho : a A v w = 0) (t : ℝ)
    (ht : 4*t^2*a A w w < u ⬝ᵥ r) : Possible A B v r ((2:ℝ)⁻¹ • u + t • w) := by
  apply interior hA hB h hr
  · unfold a at ho ⊢
    rw [mulVec_add,mulVec_smul,mulVec_smul,hu,dotProduct_add,dotProduct_smul,
      dotProduct_smul,hr,ho,smul_zero,smul_zero,add_zero]
  · have eq := a_symm hA u w
    unfold a at eq ht ⊢
    rw [hu] at eq
    simp only [mulVec_add,mulVec_smul,hu,add_dotProduct,smul_dotProduct,dotProduct_add,
      dotProduct_smul,smul_eq_mul,eq]
    linarith only [ht]

theorem signed_sharp (hA : A.PosSemidef) (hB : B.PosSemidef) (h : Allowed A B v R)
    (hr : v ⬝ᵥ r = 0) (hq : v ⬝ᵥ q = 0) (hu : A *ᵥ u = r) (hw : A *ᵥ w = q)
    (c : ℝ) (hc : (2*c - u ⬝ᵥ q)^2 < (u ⬝ᵥ r)*(w ⬝ᵥ q)) :
    ∃ y, Possible A B v r y ∧ y ⬝ᵥ q = c := by
  have hb : 0 < w ⬝ᵥ q := by
    have he : 0 ≤ w ⬝ᵥ q := by rw [← hw]; exact energy_nonneg hA _
    exact he.lt_of_ne (by intro e; rw [← e,mul_zero] at hc; exact (sq_nonneg _).not_gt hc)
  let t := (c-u ⬝ᵥ q/2)/(w ⬝ᵥ q)
  have eq : t*(w ⬝ᵥ q) = c-u ⬝ᵥ q/2 := div_mul_cancel₀ _ hb.ne'
  have ht : 4*t^2*a A w w < u ⬝ᵥ r := by
    rw [a,hw]
    apply (mul_lt_mul_iff_of_pos_right hb).mp
    rw [show 4*t^2*(w ⬝ᵥ q)*(w ⬝ᵥ q) = (2*(t*(w ⬝ᵥ q)))^2 by ring,eq]
    linarith only [hc]
  refine ⟨_,direction hA hB h hr hu (by rw [a,hw,hq]) t ht,?_⟩
  rw [add_dotProduct,smul_dotProduct,smul_dotProduct,smul_eq_mul,smul_eq_mul,eq]
  ring

theorem signed_infinite (hA : A.PosSemidef) (hB : B.PosSemidef) (h : Allowed A B v R)
    (hr : v ⬝ᵥ r = 0) (hu : A *ᵥ u = r) (hp : 0 < u ⬝ᵥ r)
    (hn : ¬∃ z, A *ᵥ z = q) (c : ℝ) : ∃ y, Possible A B v r y ∧ y ⬝ᵥ q = c := by
  obtain ⟨z,hz,hw⟩ := (Alternative.no_solution hA q).mp hn
  let t := (c-u ⬝ᵥ q/2)/(z ⬝ᵥ q)
  have ht : 4*t^2*a A z z < u ⬝ᵥ r := by rw [a,hz,dotProduct_zero,mul_zero]; exact hp
  refine ⟨_,direction hA hB h hr hu (by rw [a,hz,dotProduct_zero]) t ht,?_⟩
  rw [add_dotProduct,smul_dotProduct,smul_dotProduct,smul_eq_mul,smul_eq_mul,
    show t*(z ⬝ᵥ q) = c-u ⬝ᵥ q/2 from div_mul_cancel₀ _ hw]
  ring


theorem degenerate (hA : A.PosSemidef) (ok : Possible A B v r x)
    (hu : A *ᵥ u = r) (hz : u ⬝ᵥ r = 0) : x = 0 := by
  have hn : A *ᵥ u = 0 := hA.dotProduct_mulVec_zero_iff.mp (by rw [star_trivial,hu,hz])
  obtain ⟨R,h,he⟩ := ok
  exact h.after.mulVec_injective (by rw [he,← hu,hn,mulVec_zero])

theorem work_pos (ok : Possible A B v r x) (hn : ¬∃ z, A *ᵥ z = r) : 0 < x ⬝ᵥ r := by
  obtain ⟨R,h,he⟩ := ok
  have hx : x ≠ 0 := by
    intro hz
    exact hn ⟨0,by rw [← he,hz,mulVec_zero,mulVec_zero]⟩
  simpa only [star_trivial,he] using h.after.dotProduct_mulVec_pos hx

theorem normalize (hA : A.PosSemidef) (hn : ¬∃ z, A *ᵥ z = r) :
    ∃ z, A *ᵥ z = 0 ∧ z ⬝ᵥ r = 1 := by
  obtain ⟨z,hz,hw⟩ := (Alternative.no_solution hA r).mp hn
  exact ⟨(z ⬝ᵥ r)⁻¹ • z, by rw [mulVec_smul,hz,smul_zero],
    by rw [smul_dotProduct,smul_eq_mul,inv_mul_cancel₀ hw]⟩

/-- When the work has no upper bound, a signed reading can still have
a sharp one-sided bound. First consider a fixed work increment. -/
theorem parabolic (hA : A.PosSemidef) (hr : v ⬝ᵥ r = 0)
    (ok : Possible A B v r x) (k : ℝ) (hw : A *ᵥ w = q - k • r) :
    (x ⬝ᵥ q - k*(x ⬝ᵥ r))^2 ≤ (x ⬝ᵥ r)*a A w w := by
  have hp := (psd_cs hA x w).trans
    (mul_le_mul_of_nonneg_right (necessary hr ok).2 (energy_nonneg hA w))
  rw [show a A x w = x ⬝ᵥ A *ᵥ w from rfl,hw,dotProduct_sub,dotProduct_smul,smul_eq_mul] at hp
  exact hp

theorem side (hA : A.PosSemidef) (hr : v ⬝ᵥ r = 0) (ok : Possible A B v r x)
    (hn : ¬∃ z, A *ᵥ z = r) (k : ℝ) (hw : A *ᵥ w = q - k • r) :
    0 ≤ 4*k*(x ⬝ᵥ q) + a A w w := by
  have hp := parabolic hA hr ok k hw
  apply nonneg_of_mul_nonneg_right _ (work_pos ok hn)
  linarith only [hp,sq_nonneg (x ⬝ᵥ q + k*(x ⬝ᵥ r))]

variable {z : N → ℝ}

/-- Restore a prescribed work t along a free mode of the minimum part.
This operation leaves both the controlled energy and the residual
measurement with zero reading on the mode unchanged. -/
theorem restore (hA : A.PosSemidef) (hB : B.PosSemidef) (h : Allowed A B v R)
    (hr : v ⬝ᵥ r = 0) (hz : A *ᵥ z = 0) (hzr : z ⬝ᵥ r = 1)
    (k : ℝ) (hzq : z ⬝ᵥ q = k) (t c : ℝ) (ho : a A v x = 0)
    (hx : a A x x < t) (hxc : x ⬝ᵥ (q - k • r) = c-k*t) :
    ∃ y, Possible A B v r y ∧ y ⬝ᵥ r = t ∧ y ⬝ᵥ q = c := by
  let y := x+(t-x ⬝ᵥ r) • z
  have he : A *ᵥ y = A *ᵥ x := by unfold y; rw [mulVec_add,mulVec_smul,hz,smul_zero,add_zero]
  have hy : y ⬝ᵥ r = t := by
    unfold y
    rw [add_dotProduct,smul_dotProduct,smul_eq_mul,hzr]
    ring
  have hi : a A y y < y ⬝ᵥ r := by
    have hn : z ⬝ᵥ A *ᵥ x = 0 := by
      change a A z x = 0
      rw [a_symm hA,a,hz,dotProduct_zero]
    rw [hy,a,he]
    unfold y
    rw [add_dotProduct,smul_dotProduct,hn,smul_zero,add_zero]
    exact hx
  refine ⟨y,interior hA hB h hr (by rw [a,he]; exact ho) hi,hy,?_⟩
  unfold y
  rw [dotProduct_sub,dotProduct_smul,smul_eq_mul] at hxc
  rw [add_dotProduct,smul_dotProduct,smul_eq_mul,hzq]
  linarith only [hxc]

theorem parabolic_sharp (hA : A.PosSemidef) (hB : B.PosSemidef) (h : Allowed A B v R)
    (hr : v ⬝ᵥ r = 0) (hq : v ⬝ᵥ q = 0) (hn : ¬∃ z, A *ᵥ z = r)
    (k : ℝ) (hw : A *ᵥ w = q - k • r) (t c : ℝ)
    (ht : (c - k*t)^2 < t*a A w w) :
    ∃ y, Possible A B v r y ∧ y ⬝ᵥ r = t ∧ y ⬝ᵥ q = c := by
  obtain ⟨z,hz,hzr⟩ := normalize hA hn
  have hzq : z ⬝ᵥ q = k := by
    have he := a_symm hA z w
    rw [a,a,hz,hw,dotProduct_zero,dotProduct_sub,dotProduct_smul,hzr,smul_eq_mul,mul_one] at he
    exact sub_eq_zero.mp he
  have hb := (energy_nonneg hA w).lt_of_ne (by
    intro he
    rw [← he,mul_zero] at ht
    exact (sq_nonneg _).not_gt ht)
  let d := (c-k*t)/a A w w
  have eq : d*a A w w = c-k*t := div_mul_cancel₀ _ hb.ne'
  apply restore hA hB h hr hz hzr k hzq t c (x := d • w)
  · rw [a,mulVec_smul,hw,dotProduct_smul,dotProduct_sub,dotProduct_smul,hq,hr,
      smul_zero,sub_zero,smul_zero]
  · apply (mul_lt_mul_iff_of_pos_right hb).mp
    rw [← eq] at ht
    unfold a at ht ⊢
    rw [mulVec_smul,smul_dotProduct,dotProduct_smul,smul_eq_mul,smul_eq_mul]
    linarith only [ht]
  · rw [smul_dotProduct,smul_eq_mul,← hw]
    exact eq

theorem parabolic_free (hA : A.PosSemidef) (hB : B.PosSemidef) (h : Allowed A B v R)
    (hr : v ⬝ᵥ r = 0) (hz : A *ᵥ z = 0) (hzr : z ⬝ᵥ r = 1)
    (k : ℝ) (hzq : z ⬝ᵥ q = k) (hn : ¬∃ w, A *ᵥ w = q - k • r) (t c : ℝ) (ht : 0 < t) :
    ∃ y, Possible A B v r y ∧ y ⬝ᵥ r = t ∧ y ⬝ᵥ q = c := by
  obtain ⟨l,hl,hp⟩ := (Alternative.no_solution hA _).mp hn
  let d := (c-k*t)/(l ⬝ᵥ (q-k • r))
  apply restore hA hB h hr hz hzr k hzq t c (x := d • l)
  · rw [a,mulVec_smul,hl,smul_zero,dotProduct_zero]
  · rw [a,mulVec_smul,hl,smul_zero,dotProduct_zero]; exact ht
  · rw [smul_dotProduct,smul_eq_mul]
    exact div_mul_cancel₀ _ hp


/-- Every strict point of the one-sided bound is achievable. When k = 0
and the residual energy is positive, the reading ranges over the whole line. -/
theorem side_sharp (hA : A.PosSemidef) (hB : B.PosSemidef) (h : Allowed A B v R)
    (hr : v ⬝ᵥ r = 0) (hq : v ⬝ᵥ q = 0) (hn : ¬∃ z, A *ᵥ z = r)
    (k : ℝ) (hw : A *ᵥ w = q - k • r) (hp : 0 < a A w w) (c : ℝ)
    (hc : 0 < 4*k*c + a A w w) : ∃ y, Possible A B v r y ∧ y ⬝ᵥ q = c := by
  suffices ∃ t, (c-k*t)^2 < t*a A w w by
    obtain ⟨t,ht⟩ := this
    obtain ⟨y,ok,_,hy⟩ := parabolic_sharp hA hB h hr hq hn k hw t c ht
    exact ⟨y,ok,hy⟩
  by_cases hk : k = 0
  · refine ⟨(c^2+1)/a A w w,?_⟩
    rw [hk,zero_mul,sub_zero,div_mul_cancel₀ _ hp.ne']
    linarith
  · refine ⟨(2*k*c+a A w w)/(2*k^2),?_⟩
    have he := mul_pos hp hc
    field_simp
    rw [div_lt_div_iff_of_pos_right (sq_pos_of_ne_zero hk)]
    linarith only [he]

theorem side_linear (hA : A.PosSemidef) (hr : v ⬝ᵥ r = 0) (ok : Possible A B v r x)
    (k : ℝ) (hw : A *ᵥ w = q - k • r) (hp : a A w w = 0) :
    x ⬝ᵥ q = k*(x ⬝ᵥ r) := by
  have he := parabolic hA hr ok k hw
  rw [hp,mul_zero] at he
  exact sub_eq_zero.mp (sq_eq_zero_iff.mp (le_antisymm he (sq_nonneg _)))


/-- A support completion exists as soon as the two minimum parts
control the one direction where adding stiffness is forbidden. -/
theorem supported_iff (hA : A.PosSemidef) (hB : B.PosSemidef) :
    (∃ R, Allowed A B v R) ↔ (v = 0 ∨ (0 < a A v v ∧ 0 < a B v v)) := by
  classical
  constructor
  · rintro ⟨R,h⟩
    by_cases hv : v = 0
    · exact Or.inl hv
    right
    constructor
    · simpa only [a,star_trivial,add_mulVec,h.fixed,add_zero] using h.after.dotProduct_mulVec_pos hv
    · simpa only [a,star_trivial,add_mulVec,h.fixed,add_zero] using h.before.dotProduct_mulVec_pos hv
  intro h
  let D := drop v v (v ⬝ᵥ v)
  have hd : (Dᵀ * D).PosSemidef := by
    have hi := (PosSemidef.one : (1 : Matrix N N ℝ).PosSemidef).conjTranspose_mul_mul_same D
    rwa [conjTranspose_eq_transpose_of_trivial,mul_one] at hi
  have fix : D *ᵥ v = 0 := by
    rw [show D = drop v v (v ⬝ᵥ v) from rfl,drop_act]
    by_cases hv : v = 0
    · rw [hv,smul_zero,sub_zero]
    have ne : v ⬝ᵥ v ≠ 0 := fun eq => hv (dotProduct_self_eq_zero.mp eq)
    rw [div_self ne,one_smul,sub_self]
  have pos (C : Matrix N N ℝ) (hc : C.PosSemidef) (hv : v = 0 ∨ 0 < a C v v) :
      (C+Dᵀ*D).PosDef := by
    apply PosDef.of_dotProduct_mulVec_pos (hc.add hd).isHermitian
    intro y hy
    rw [star_trivial,add_mulVec,dotProduct_add,← mulVec_mulVec,dotProduct_transpose_mulVec]
    by_cases hz : D *ᵥ y = 0
    · rw [hz,dotProduct_zero,add_zero]
      unfold D at hz
      rw [drop_act,sub_eq_zero] at hz
      rcases hv with hzv|hpos
      · rw [hzv,smul_zero] at hz
        exact (hy hz).elim
      have hn : v ⬝ᵥ y/(v ⬝ᵥ v) ≠ 0 := by
        intro he
        rw [he,zero_smul] at hz
        exact hy hz
      have eq (s : ℝ) : a C (s • v) (s • v) = s^2*a C v v := by
        simp only [a,mulVec_smul,smul_dotProduct,dotProduct_smul,smul_eq_mul]
        ring
      change 0 < a C y y
      rw [hz,eq]
      exact mul_pos (sq_pos_of_ne_zero hn) hpos
    have hp := (PosDef.one : (1 : Matrix N N ℝ).PosDef).dotProduct_mulVec_pos hz
    rw [star_trivial,one_mulVec] at hp
    exact add_pos_of_nonneg_of_pos (energy_nonneg hc y) hp
  exact ⟨_,⟨hd,by rw [← mulVec_mulVec,fix,mulVec_zero],
    pos A hA (h.imp_right And.left),pos B hB (h.imp_right And.right)⟩⟩

section Small
variable {I : Type*} [Fintype I] {H : Matrix I I ℝ} {S : Matrix I N ℝ}

/-- A surjective reduction is exact for testing whether the least
stiffness admits a solution. The reduction may have a large kernel. -/
theorem reduce (hs : Function.Surjective S.mulVec) (p : I → ℝ) :
    (∃ x, (Sᵀ*H*S) *ᵥ x = Sᵀ *ᵥ p) ↔ ∃ y, H *ᵥ y = p := by
  constructor
  · rintro ⟨x,hx⟩
    rw [← mulVec_mulVec,← mulVec_mulVec] at hx
    refine ⟨S *ᵥ x,?_⟩
    have e : Sᵀ *ᵥ (H *ᵥ S *ᵥ x - p) = 0 := by rw [mulVec_sub,hx,sub_self]
    obtain ⟨z,hz⟩ := hs (H *ᵥ S *ᵥ x - p)
    apply sub_eq_zero.mp
    apply dotProduct_self_eq_zero.mp
    have t := congrArg (fun l => z ⬝ᵥ l) e
    simp only [dotProduct_transpose_mulVec,dotProduct_zero,hz] at t
    exact t
  · rintro ⟨y,hy⟩
    obtain ⟨x,hx⟩ := hs y
    exact ⟨x,by rw [← mulVec_mulVec,← mulVec_mulVec,hx,hy]⟩

theorem pull (S : Matrix I N ℝ) (x : N → ℝ) (p : I → ℝ) :
    x ⬝ᵥ Sᵀ *ᵥ p = (S *ᵥ x) ⬝ᵥ p := by rw [dotProduct_transpose_mulVec,dotProduct_comm]

end Small


/-- Subtracting the half correction gives the exact work of the error. -/
theorem half_work (hA : A.PosSemidef) (x y : N → ℝ) :
    a A (x - (2:ℝ)⁻¹ • y) (x - (2:ℝ)⁻¹ • y) =
      a A x x - a A x y + a A y y / 4 := by
  have e := a_symm hA y x
  unfold a at e ⊢
  simp only [mulVec_sub,mulVec_smul,sub_dotProduct,smul_dotProduct,dotProduct_sub,
    dotProduct_smul,smul_eq_mul,e]
  ring

def exteriorLift (v w u : N → ℝ) := ((w ⬝ᵥ u)/(v ⬝ᵥ w)) • v

theorem lift_cost (hv : E *ᵥ v = w) (u : N → ℝ) :
    E *ᵥ exteriorLift v w u = rankOne w (v ⬝ᵥ w) *ᵥ u ∧
    a E (exteriorLift v w u) (exteriorLift v w u) = a (rankOne w (v ⬝ᵥ w)) u u := by
  refine ⟨by rw [exteriorLift,mulVec_smul,hv,rank_act],?_⟩
  rw [rank_energy,exteriorLift,a,mulVec_smul,hv,smul_dotProduct,dotProduct_smul,
    smul_eq_mul,smul_eq_mul]
  by_cases hd : v ⬝ᵥ w = 0
  · simp [hd]
  field_simp

/-- L is the local stiffness after the edit. Use one scalar multiple of
the old field for the entire exterior, and the true local correction on L.
Only the broken midpoint needs evaluation. The right-hand side is one
quarter of the sharp width of the entire compliance interval. -/
theorem broken {L : Matrix N N ℝ} (hL : L.PosSemidef) (hE : E.PosSemidef)
    (hv : E *ᵥ v = w) (hx : (L + E) *ᵥ x = r)
    (hu : (L + rankOne w (v ⬝ᵥ w)) *ᵥ u = r) :
    let y := exteriorLift v w u
    a L (x - (2:ℝ)⁻¹ • u) (x - (2:ℝ)⁻¹ • u) +
    a E (x - (2:ℝ)⁻¹ • y) (x - (2:ℝ)⁻¹ • y) = u ⬝ᵥ r / 4 := by
  dsimp only
  obtain ⟨he,ha⟩ := lift_cost hv u
  rw [half_work hL,half_work hE,ha]
  have x1 := congrArg (fun z => x ⬝ᵥ z) hx
  have u1 := congrArg (fun z => x ⬝ᵥ z) hu
  have u2 := congrArg (fun z => u ⬝ᵥ z) hu
  simp only [add_mulVec,dotProduct_add] at x1 u1 u2
  unfold a
  rw [he]
  linarith only [x1,u1,u2]

end LocalEdit.Envelope
