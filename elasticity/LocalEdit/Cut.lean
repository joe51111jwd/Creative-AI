module

public import LocalEdit.Joint
import Mathlib.Topology.Order.DenselyOrdered
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.Ring
import Mathlib.Tactic.FunProp

/-!
Strict improvement under one non-strict linear constraint. A quadratic
decision test avoids square roots and remains exact at tangency.
-/
@[expose] public section
namespace LocalEdit.Cut
open Matrix Envelope Joint

variable {a b c U : ℝ}

theorem open_positive (f : ℝ → ℝ) (hf : Continuous f) (hU : 0 < U)
    (t : ℝ) (hl : 0 ≤ t) (hh : t ≤ U) (ht : 0 < f t) :
    ∃ x, 0 < x ∧ x < U ∧ 0 < f x := by
  by_contra hen
  have h : Set.Ioo 0 U ⊆ {x | f x ≤ 0} := by
    intro x hx
    exact le_of_not_gt fun hp => hen ⟨x,hx.1,hx.2,hp⟩
  have hz := closure_minimal h (isClosed_le hf continuous_const)
  rw [closure_Ioo hU.ne] at hz
  exact ht.not_ge (hz ⟨hl,hh⟩)

theorem quadratic (ha : 0 ≤ a) (hU : 0 < U) :
    (∃ t, 0 < t ∧ t < U ∧ 0 < b*t - a*t^2 - c) ↔
    c < 0 ∨ 0 < b*U-a*U^2-c ∨ (0 < b ∧ b < 2*a*U ∧ 4*a*c < b^2) := by
  constructor
  · rintro ⟨t,ht,hu,h⟩
    by_cases hb : b ≤ 0
    · left
      linarith only [h,mul_nonpos_of_nonpos_of_nonneg hb ht.le,mul_nonneg ha (sq_nonneg t)]
    right
    rcases le_or_gt (2*a*U) b with hv|hv
    · left
      have h1 : 0 ≤ b-a*(U+t) := by linarith only [hv,mul_le_mul_of_nonneg_left hu.le ha]
      linarith only [h,mul_nonneg (sub_nonneg.mpr hu.le) h1]
    right
    have hp := lt_of_not_ge hb
    have ha' : 0 < a := by
      by_contra! hn
      linarith only [hp,hv,mul_nonpos_of_nonpos_of_nonneg hn hU.le]
    exact ⟨hp,hv,by linarith only [mul_pos ha' h,sq_nonneg (2*a*t-b)]⟩
  · let f : ℝ → ℝ := fun t => b*t - a*t^2 - c
    have hf : Continuous f := by unfold f; fun_prop
    rintro (hc|hu|⟨hb,hv,h⟩)
    · exact open_positive f hf hU 0 le_rfl hU.le (by simp [f,hc])
    · exact open_positive f hf hU U hU.le le_rfl hu
    have hp : 0 < a := by
      by_contra! hn
      linarith only [hb,hv,mul_nonpos_of_nonpos_of_nonneg hn hU.le]
    let t := b/(2*a)
    have he : t*(2*a) = b := div_mul_cancel₀ b (by positivity)
    refine ⟨t,div_pos hb (by positivity),(div_lt_iff₀ (by positivity)).mpr ?_,?_⟩
    · linarith only [hv]
    apply pos_of_mul_pos_right _ hp.le
    rw [← he] at h ⊢
    linarith only [h]

def Pass (p q h z U : ℝ) : Prop :=
  0 < z ∨ h*U < z ∨ 0 < p*U-q*U^2-(h*U-z)^2 ∨
    (0 < p+2*h*z ∧ p+2*h*z < 2*(q+h^2)*U ∧ 4*(q+h^2)*z^2 < (p+2*h*z)^2)

theorem linear (h z : ℝ) (hU : 0 < U) :
    (∃ t, 0 < t ∧ t < U ∧ h*t < z) ↔ 0 < z ∨ h*U < z := by
  constructor
  · rintro ⟨t,ht,hu,he⟩
    rcases le_total 0 h with hh|hh
    · exact Or.inl ((mul_nonneg hh ht.le).trans_lt he)
    · exact Or.inr ((mul_le_mul_of_nonpos_left hu.le hh).trans_lt he)
  · let f : ℝ → ℝ := fun t => z-h*t
    have hf : Continuous f := by unfold f; fun_prop
    intro hl
    have : ∃ t, 0 < t ∧ t < U ∧ 0 < f t := by
      rcases hl with h0|h1
      · exact open_positive f hf hU 0 le_rfl hU.le (by simpa [f])
      · exact open_positive f hf hU U hU.le le_rfl (sub_pos.mpr h1)
    obtain ⟨t,ht,hu,he⟩ := this
    exact ⟨t,ht,hu,sub_pos.mp he⟩

theorem pass_iff (p q h z : ℝ) (hq : 0 ≤ q) (hU : 0 < U) :
    Pass p q h z U ↔ ∃ t, 0 < t ∧ t < U ∧ (h*t < z ∨ (h*t-z)^2 < p*t-q*t^2) := by
  have qual : (∃ t, 0 < t ∧ t < U ∧ (h*t-z)^2 < p*t-q*t^2) ↔
      0 < p*U-q*U^2-(h*U-z)^2 ∨
      (0 < p+2*h*z ∧ p+2*h*z < 2*(q+h^2)*U ∧ 4*(q+h^2)*z^2 < (p+2*h*z)^2) := by
    have hh := quadratic (a := q+h^2) (b := p+2*h*z) (c := z^2) (by positivity) hU
    rw [or_iff_right (not_lt.mpr (sq_nonneg z))] at hh
    have eq (t : ℝ) : (p+2*h*z)*t-(q+h^2)*t^2-z^2 = p*t-q*t^2-(h*t-z)^2 := by ring
    simp_rw [eq,sub_pos] at hh ⊢
    exact hh
  rw [Pass,← or_assoc,← linear h z hU,← qual]
  constructor
  · rintro (⟨t,ht,hu,he⟩|⟨t,ht,hu,he⟩)
    · exact ⟨t,ht,hu,.inl he⟩
    · exact ⟨t,ht,hu,.inr he⟩
  · rintro ⟨t,ht,hu,he|he⟩
    · exact Or.inl ⟨t,ht,hu,he⟩
    · exact Or.inr ⟨t,ht,hu,he⟩

theorem vertical {m h t Z W : ℝ} (hm : 0 < m) (hw : 0 < W) :
    (h*t < m*Z ∨ (h*t-m*Z)^2 < W) ↔ ∃ z, z ≤ Z ∧ (m*z-t*h)^2 < W := by
  constructor
  · rintro (l|r)
    · have eq : m*(h*t/m) = h*t := mul_div_cancel₀ _ hm.ne'
      exact ⟨h*t/m,(div_le_iff₀ hm).mpr (by linarith),
        by rw [eq,mul_comm h t,sub_self]; simpa using hw⟩
    · exact ⟨Z,le_rfl,by linarith only [r]⟩
  · rintro ⟨z,hz,hw'⟩
    rcases lt_or_ge (h*t) (m*Z) with l|r
    · exact Or.inl l
    have he : h*t-m*Z ≤ h*t-m*z := sub_le_sub_left (mul_le_mul_of_nonneg_left hz hm.le) _
    exact Or.inr ((pow_le_pow_left₀ (sub_nonneg.mpr r) he 2).trans_lt
      (by linarith only [hw']))


theorem at_top {m d h Z : ℝ} (hm : 0 < m) (hd : 0 < d) (hz : h ≤ Z) :
    Pass (d*m) d h (m*Z) m := by
  rcases hz.eq_or_lt with rfl|hh
  · have hp : 0 < d*m := mul_pos hd hm
    have h2 : 0 ≤ m*h^2 := mul_nonneg hm.le (sq_nonneg _)
    refine Or.inr (Or.inr (Or.inr ⟨by linarith only [hp,h2],by linarith only [hp],?_⟩))
    linarith only [pow_pos hp 2]
  exact Or.inr (Or.inl (by linarith only [mul_lt_mul_of_pos_left hh hm]))

variable {N : Type*} [Fintype N] {A B R : Matrix N N ℝ}
variable {r q v u w x : N → ℝ} {T Z : ℝ}

def Better (A B : Matrix N N ℝ) (v r q : N → ℝ) (T Z : ℝ) :=
  ∃ x, Possible A B v r x ∧ x ⬝ᵥ r < T ∧ x ⬝ᵥ q ≤ Z

theorem nonpositive (hr : v ⬝ᵥ r = 0) (hA : A.PosSemidef) (hT : T ≤ 0) :
    ¬ Better A B v r q T Z := by
  rintro ⟨x,ok,ht,_⟩
  exact ht.not_ge (hT.trans ((energy_nonneg hA x).trans (necessary hr ok).2))

theorem stationary (h : Allowed A B v R) (hT : 0 < T) :
    Better A B v 0 q T Z ↔ 0 ≤ Z := by
  constructor
  · rintro ⟨x,⟨_,hh,he⟩,_,hz⟩
    have hx := hh.after.mulVec_injective (he.trans (mulVec_zero _).symm)
    simpa [hx] using hz
  intro hz
  exact ⟨0,⟨R,h,mulVec_zero _⟩,by simpa using hT,by simpa using hz⟩

theorem ellipse_decision (hA : A.PosSemidef) (hB : B.PosSemidef) (h : Allowed A B v R)
    (hr : v ⬝ᵥ r = 0) (hq : v ⬝ᵥ q = 0) (hu : A *ᵥ u = r) (ha : 0 < u ⬝ᵥ r)
    (hw : A *ᵥ w = q) (hd : 0 < (u ⬝ᵥ r)*(w ⬝ᵥ q) - (w ⬝ᵥ r)^2) (hT : 0 < T) :
    let m := u ⬝ᵥ r
    let d := m*(w ⬝ᵥ q)-(w ⬝ᵥ r)^2
    Better A B v r q T Z ↔ Pass (d*m) d (w ⬝ᵥ r) (m*Z) (min T m) := by
  let m := u ⬝ᵥ r
  let d := m*(w ⬝ᵥ q)-(w ⬝ᵥ r)^2
  have hm : 0 < m := ha
  have hd' : 0 < d := hd
  have eq (t : ℝ) : d*m*t-d*t^2 = t*(m-t)*d := by ring
  have pos (t : ℝ) (ht : 0 < t) (h' : t < m) : 0 < t*(m-t)*d :=
    mul_pos (mul_pos ht (sub_pos.mpr h')) hd'
  have hPass := pass_iff (d*m) d (w ⬝ᵥ r) (m*Z) hd'.le (lt_min hT hm)
  simp_rw [eq] at hPass
  constructor
  · rintro ⟨x,ok,ht,hz⟩
    have hp := no_lower ok (by intro h0; simp [h0] at ha)
    rcases (finite hA hr ok hu).2.eq_or_lt with top|inside
    · have hx := (top_iff hA hr hu ok).mp top
      have hi := a_symm hA x w
      rw [a,a,hx,hw] at hi
      change Pass (d*m) d _ _ (min T m)
      rw [min_eq_right (top.symm.trans_lt ht : m < T).le]
      exact at_top hm hd' (hi.symm.trans_le hz)
    · apply hPass.mpr
      refine ⟨x ⬝ᵥ r,hp,lt_min ht inside,?_⟩
      exact (vertical hm (pos _ hp inside)).mpr
        ⟨_,hz,strict_ellipse hA hr ok hu ha hw inside hd⟩
  · intro hp
    obtain ⟨t,ht,hu',hz⟩ := hPass.mp hp
    obtain ⟨htT,htm⟩ := lt_min_iff.mp hu'
    obtain ⟨z,hzZ,hz'⟩ := (vertical hm (pos _ ht htm)).mp hz
    obtain ⟨y,ok,he,hf⟩ := ellipse_sharp hA hB h hr hq hu ha hw hd t z hz'
    exact ⟨y,ok,he.trans_lt htT,hf.trans_le hzZ⟩

theorem parabolic_decision (hA : A.PosSemidef) (hB : B.PosSemidef) (h : Allowed A B v R)
    (hr : v ⬝ᵥ r = 0) (hq : v ⬝ᵥ q = 0) (hn : ¬∃ z, A *ᵥ z = r)
    (k : ℝ) (hw : A *ᵥ w = q - k • r) (hp : 0 < LocalEdit.a A w w) (hT : 0 < T) :
    Better A B v r q T Z ↔ Pass (LocalEdit.a A w w) 0 k Z T := by
  have hPass := pass_iff (LocalEdit.a A w w) 0 k Z (le_refl _) hT
  simp only [zero_mul,sub_zero] at hPass
  have hh (t : ℝ) (ht : 0 < t) := vertical (m:=1) (h:=k) (t:=t) (Z:=Z)
    (by norm_num) (mul_pos hp ht)
  simp only [one_mul] at hh
  rw [hPass]
  constructor
  · rintro ⟨x,ok,ht,hz⟩
    have he := work_pos ok hn
    refine ⟨_,he,ht,(hh _ he).mpr ⟨_,hz,?_⟩⟩
    linarith only [strict_parabola hA hr ok hn k hw hp]
  · rintro ⟨t,ht,hu,hz⟩
    obtain ⟨z,hzZ,hz'⟩ := (hh _ ht).mp hz
    obtain ⟨y,ok,he,hf⟩ := parabolic_sharp hA hB h hr hq hn k hw t z
      (by linarith only [hz'])
    exact ⟨y,ok,he.trans_lt hu,hf.trans_le hzZ⟩


/-- A line can attain a tangency throughout the interval. -/
def Line (h z U : ℝ) := 0 < z ∨ h*U < z ∨ (h = 0 ∧ z = 0)

theorem line_iff (h z : ℝ) (hU : 0 < U) :
    Line h z U ↔ ∃ t, 0 < t ∧ t < U ∧ h*t ≤ z := by
  rw [Line,← or_assoc,← linear h z hU]
  constructor
  · rintro (⟨t,ht,hu,he⟩|⟨rfl,rfl⟩)
    · exact ⟨t,ht,hu,he.le⟩
    · exact ⟨U/2,by linarith,by linarith,by simp⟩
  rintro ⟨t,ht,hu,hz⟩
  rcases lt_trichotomy h 0 with hn|hz'|hp
  · left
    refine ⟨(U+t)/2,by linarith,by linarith,?_⟩
    exact (mul_lt_mul_of_neg_left (by linarith : t < (U+t)/2) hn).trans_le hz
  · subst h
    rw [zero_mul] at hz
    rcases hz.eq_or_lt with he|hp'
    · exact Or.inr ⟨rfl,he.symm⟩
    · exact Or.inl ⟨t,ht,hu,by simpa using hp'⟩
  · left
    refine ⟨t/2,by linarith,by linarith,?_⟩
    exact (mul_lt_mul_of_pos_left (by linarith : t/2 < t) hp).trans_le hz

def Top (A B : Matrix N N ℝ) (v r : N → ℝ) :=
  ∃ y, A *ᵥ y = r ∧ OnSpan A v y ∧ OnSpan B v y

theorem collapsed (hA : A.PosSemidef) (hr : v ⬝ᵥ r = 0)
    (hu : A *ᵥ u = r) (ha : 0 < u ⬝ᵥ r) (hw : A *ᵥ w = q)
    (hd : (u ⬝ᵥ r)*(w ⬝ᵥ q) - (w ⬝ᵥ r)^2 = 0) (ok : Possible A B v r x) :
    (u ⬝ᵥ r)*(x ⬝ᵥ q) = (w ⬝ᵥ r)*(x ⬝ᵥ r) := by
  have ht := ellipse hA hr ok hu ha hw
  dsimp only at ht
  rw [hd,mul_zero] at ht
  rw [mul_comm (w ⬝ᵥ r)]
  exact sub_eq_zero.mp (sq_eq_zero_iff.mp (ht.antisymm (sq_nonneg _)))

theorem segment_decision (hA : A.PosSemidef) (hB : B.PosSemidef) (h : Allowed A B v R)
    (hr : v ⬝ᵥ r = 0) (hu : A *ᵥ u = r) (ha : 0 < u ⬝ᵥ r)
    (hw : A *ᵥ w = q) (hd : (u ⬝ᵥ r)*(w ⬝ᵥ q) - (w ⬝ᵥ r)^2 = 0) (hT : 0 < T) :
    let m := u ⬝ᵥ r
    Better A B v r q T Z ↔ Line (w ⬝ᵥ r) (m*Z) (min T m) ∨
      (m < T ∧ w ⬝ᵥ r ≤ Z ∧ Top A B v r) := by
  dsimp only
  rw [line_iff _ _ (lt_min hT ha)]
  constructor
  · rintro ⟨x,ok,ht,hz⟩
    rcases (finite hA hr ok hu).2.eq_or_lt with top|inside
    · have he := (top_iff hA hr hu ok).mp top
      have hy := a_symm hA w x
      rw [a,a,he,hw] at hy
      exact Or.inr ⟨top.symm.trans_lt ht,hy.trans_le hz,x,he,(boundary hA hB he).mp ok⟩
    have hp := no_lower ok (by intro h0; simp [h0] at ha)
    exact Or.inl ⟨_,hp,lt_min ht inside,(collapsed hA hr hu ha hw hd ok).symm.trans_le
        (mul_le_mul_of_nonneg_left hz ha.le)⟩
  · rintro (⟨t,ht,ht',hz⟩|⟨hm,hz,y,he,ho⟩)
    · obtain ⟨htT,htm⟩ := lt_min_iff.mp ht'
      obtain ⟨y,ok,hy⟩ := sharp hA hB h hr hu t ht htm
      refine ⟨y,ok,hy.trans_lt htT,(mul_le_mul_iff_right₀ ha).mp ?_⟩
      rwa [collapsed hA hr hu ha hw hd ok,hy]
    have ok := (boundary hA hB he).mpr ho
    have hy := a_symm hA y w
    rw [a,a,he,hw] at hy
    exact ⟨y,ok,((top_iff hA hr hu ok).mpr he).trans_lt hm,hy.trans_le hz⟩

theorem ray_decision (hA : A.PosSemidef) (hB : B.PosSemidef) (h : Allowed A B v R)
    (hr : v ⬝ᵥ r = 0) (hn : ¬∃ z, A *ᵥ z = r)
    (k : ℝ) (hw : A *ᵥ w = q - k • r) (hp : LocalEdit.a A w w = 0) (hT : 0 < T) :
    Better A B v r q T Z ↔ Line k Z T := by
  rw [line_iff k Z hT]
  constructor
  · rintro ⟨x,ok,ht,hz⟩
    exact ⟨_,work_pos ok hn,ht,(side_linear hA hr ok k hw hp).symm.trans_le hz⟩
  rintro ⟨t,ht,htT,hz⟩
  obtain ⟨z,h0,h1⟩ := normalize hA hn
  have he := a_symm hA z w
  rw [LocalEdit.a,LocalEdit.a,hw,h0,dotProduct_zero,dotProduct_sub,
    dotProduct_smul,smul_eq_mul,h1,mul_one] at he
  obtain ⟨y,ok,hy,hq⟩ := restore hA hB h hr h0 h1 k (sub_eq_zero.mp he)
    t (k*t) (x := 0) (by simp [LocalEdit.a]) (by simpa [LocalEdit.a])
      (by simp)
  exact ⟨_,ok,hy.trans_lt htT,hq.trans_le hz⟩

theorem unbounded_free (hA : A.PosSemidef) (hB : B.PosSemidef) (h : Allowed A B v R)
    (hr : v ⬝ᵥ r = 0) (hn : ¬∃ z, A *ᵥ z = r)
    (hf : ∀ k : ℝ, ¬∃ z, A *ᵥ z = q - k • r) (hT : 0 < T) :
    Better A B v r q T Z := by
  obtain ⟨z,h0,h1⟩ := normalize hA hn
  obtain ⟨y,ok,hy,hq⟩ := parabolic_free hA hB h hr h0 h1 _ rfl (hf _)
    (T/2) Z (by linarith)
  exact ⟨_,ok,hy.trans_lt (by linarith),hq.le⟩

theorem finite_free (hA : A.PosSemidef) (hB : B.PosSemidef) (h : Allowed A B v R)
    (hr : v ⬝ᵥ r = 0) (hu : A *ᵥ u = r) (ha : 0 < u ⬝ᵥ r)
    (hw : ¬∃ w, A *ᵥ w = q) (hT : 0 < T) : Better A B v r q T Z := by
  obtain ⟨z,hz,hq⟩ := (Alternative.no_solution hA q).mp hw
  obtain ⟨t,ht,ht'⟩ := exists_between (lt_min hT ha)
  obtain ⟨htT,htm⟩ := lt_min_iff.mp ht'
  obtain ⟨y,ok,hy⟩ := sharp hA hB h hr hu t ht htm
  have hi := strict hr ok fun h0 =>
    (hy.trans_lt htm).ne ((top_iff hA hr hu ok).mpr h0)
  let c := (Z-y ⬝ᵥ q)/(z ⬝ᵥ q)
  have hz' := a_symm hA z u
  rw [LocalEdit.a,LocalEdit.a,hz,hu,dotProduct_zero] at hz'
  have ee : A *ᵥ (y+c • z) = A *ᵥ y := by rw [mulVec_add,mulVec_smul,hz,smul_zero,add_zero]
  have htEq : (y+c • z) ⬝ᵥ r = y ⬝ᵥ r := by rw [add_dotProduct,smul_dotProduct,hz',smul_zero,add_zero]
  refine ⟨y+c • z,?_,htEq.trans_lt (hy.trans_lt htT),?_⟩
  · apply interior hA hB h hr
    · rw [LocalEdit.a,ee]
      exact (necessary hr ok).1
    · have he := a_symm hA z y
      rw [LocalEdit.a,LocalEdit.a,hz,dotProduct_zero] at he
      rw [LocalEdit.a,ee,add_dotProduct,smul_dotProduct,he,smul_zero,add_zero,htEq]
      exact hi
  · rw [add_dotProduct,smul_dotProduct,smul_eq_mul,
      show c*(z ⬝ᵥ q) = Z - y ⬝ᵥ q from div_mul_cancel₀ _ hq]
    exact le_of_eq (by ring)


noncomputable def rest (A : Matrix N N ℝ) (v : N → ℝ) :=
  A - rankOne (A *ᵥ v) (v ⬝ᵥ A *ᵥ v)

theorem rest_root (hA : A.PosSemidef) (v : N → ℝ) : rest A v *ᵥ v = 0 := by
  rw [rest,sub_mulVec,(least_part hA (v:=v) rfl).2.1,sub_self]

theorem rest_at (hA : A.PosSemidef) (v x : N → ℝ) :
    rest A v *ᵥ x = A *ᵥ x - ((v ⬝ᵥ A *ᵥ x)/(v ⬝ᵥ A *ᵥ v)) • (A *ᵥ v) := by
  have hh := a_symm hA x v
  unfold LocalEdit.a at hh
  rw [rest,sub_mulVec,rank_act,dotProduct_comm (A *ᵥ v),hh]

theorem span_test (hB : B.PosSemidef) (h : Allowed A B v R)
    (hr : v ⬝ᵥ r = 0) (hx : 0 < x ⬝ᵥ r) :
    OnSpan B v x ↔ rest B v *ᵥ x ≠ 0 := by
  constructor
  · intro ok he
    rw [rest_at hB] at he
    let d := (v ⬝ᵥ B *ᵥ x)/(v ⬝ᵥ B *ᵥ v)
    have ny : -d • v + (1:ℝ) • x ≠ 0 := by
      intro h0
      have hz := congrArg (fun p => p ⬝ᵥ r) h0
      simp only [one_smul,add_dotProduct,smul_dotProduct,hr,smul_zero,zero_add,
        zero_dotProduct] at hz
      exact hx.ne' hz
    have hk : B *ᵥ (-d • v + (1:ℝ) • x) = 0 := by
      rw [one_smul,mulVec_add,mulVec_smul,neg_smul,add_comm,← sub_eq_add_neg]
      exact he
    have hpos := ok (-d) 1 ny
    rw [LocalEdit.a,hk,dotProduct_zero] at hpos
    exact hpos.false
  intro kept s t hn
  refine (energy_nonneg hB _).lt_of_ne ?_
  intro he
  have hz : B *ᵥ (s • v + t • x) = 0 :=
    hB.dotProduct_mulVec_zero_iff.mp (by rw [star_trivial]; exact he.symm)
  have hc : rest B v *ᵥ (s • v + t • x) = 0 := by
    rw [rest_at hB,hz,dotProduct_zero,zero_div,zero_smul,sub_zero]
  rw [mulVec_add,mulVec_smul,mulVec_smul,rest_root hB,smul_zero,zero_add] at hc
  have ht := (smul_eq_zero.mp hc).resolve_right kept
  apply hn
  apply h.before.mulVec_injective
  rw [mulVec_zero,add_mulVec,hz,zero_add,ht,zero_smul,add_zero,mulVec_smul,h.fixed,smul_zero]

/-- A solve and any spanning family of the nullspace suffice to test the
only exceptional endpoint of the line case. -/
theorem top_decision (hA : A.PosSemidef) (hB : B.PosSemidef) (h : Allowed A B v R)
    (hr : v ⬝ᵥ r = 0) (hu : A *ᵥ u = r) (ha : 0 < u ⬝ᵥ r) :
    Top A B v r ↔ rest B v *ᵥ u ≠ 0 ∨ ∃ n, A *ᵥ n = 0 ∧ rest B v *ᵥ n ≠ 0 := by
  have hpos (x : N → ℝ) (hx : A *ᵥ x = r) : 0 < x ⬝ᵥ r := by
    have hs := a_symm hA x u
    rw [LocalEdit.a,LocalEdit.a,hu,hx] at hs
    exact hs.symm ▸ ha
  have hspan (x : N → ℝ) (hx : A *ᵥ x = r) : OnSpan A v x := by
    have hswap : Allowed B A v R := ⟨h.psd,h.fixed,h.before,h.after⟩
    apply (span_test hA hswap hr (hpos x hx)).mpr
    rw [rest_at hA,hx,hr,zero_div,zero_smul,sub_zero]
    exact fun he => ha.ne' (by rw [he,dotProduct_zero])
  constructor
  · rintro ⟨x,hx,_,hs⟩
    by_cases hc : rest B v *ᵥ u = 0
    · refine Or.inr ⟨x-u,by rw [mulVec_sub,hx,hu,sub_self],?_⟩
      rw [mulVec_sub,hc,sub_zero]
      exact (span_test hB h hr (hpos x hx)).mp hs
    · exact Or.inl hc
  intro hy
  by_cases hc : rest B v *ᵥ u = 0
  · obtain ⟨n,hn,hn'⟩ := hy.resolve_left (not_not.mpr hc)
    have he : A *ᵥ (u+n) = r := by rw [mulVec_add,hu,hn,add_zero]
    refine ⟨_,he,hspan _ he,(span_test hB h hr (hpos _ he)).mpr ?_⟩
    rwa [mulVec_add,hc,zero_add]
  exact ⟨_,hu,hspan _ hu,(span_test hB h hr ha).mpr hc⟩

end LocalEdit.Cut
