module

public import LocalEdit.Uniform
public import LocalEdit.Half
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring
import Mathlib.Tactic.FieldSimp

/-!
An information lower bound with only six restraints and all spatial
components free on every interior section. The two allowed group shapes
are independent of the length of the column. Success means even a
two-sided factor-two estimate of a single chosen positive observable.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Solid
open Column FiniteWidths

variable {m : ℕ}

def reading (ε : ℝ) (h : Data m) (u : Motion (4*m)) : Output → ℝ
  | .compliance => applied (4*m) u
  | .displacement => axialStart u
  | .stress => peak (moment ε (widths h) u)

def accurate (s : Output) (ε : ℝ) (h : Data m) (answer : ℝ) : Prop :=
  ∀ u, after (widths h) u → reading ε h u s ≤ 2*answer ∧ answer ≤ 2*reading ε h u s

def alternative (free : Finset (Fin m)) (d : ℝ) : Data m :=
  fun i => if i ∈ free then d else 1

theorem positive (free : Finset (Fin m)) {d : ℝ} (hd : 0<d) (hd' : d≤1) :
    normal (alternative free d) := by
  intro i
  unfold alternative
  split
  · exact ⟨hd,hd'⟩
  · norm_num

theorem wide_normal (m : ℕ) : normal (wide m) := fun _ => ⟨one_pos,le_rfl⟩

/-- A relative separation sufficient even if there is just one hidden group,
provided its width is correspondingly smaller. -/
theorem constants {m k d : ℝ} (hm : 0<m) (hk : 0≤k) (hd : 0<d) (hs : d≤1/256)
    (hc : 256*m*d ≤ 3*k) :
    28*m < k*(1/(3*d)) ∧ 4^4*(19^4*m) < k*((1-d)/(2*d))^4 := by
  have hz : 256*m ≤ 3*k*(1/d) := by
    rw [mul_one_div,le_div_iff₀ hd]
    exact hc
  have hb : (256:ℝ) ≤ 1/d := by rw [le_div_iff₀ hd]; linarith only [hs]
  let t := (1-d)/(2*d)
  have he : t = (1/d-1)/2 := by unfold t; field_simp
  have ht : 255/2 ≤ t := by linarith only [he,hb]
  have hu : 255/256 * (1/d) ≤ 2*t := by linarith only [he,hb]
  have ha : 255/6*m ≤ k*t := by
    linarith only [hz,mul_le_mul_of_nonneg_left hu hk]
  have hp := pow_le_pow_left₀ (by norm_num : (0:ℝ)≤255/2) ht 3
  have hq := mul_le_mul ha hp (by norm_num) ((by positivity : 0≤255/6*m).trans ha)
  constructor
  · rw [show 1/(3*d) = (1/d)/3 by ring]
    linarith only [hm,hz]
  · change _ < k * t^4
    linarith only [hm,hq]

theorem separate {ε : ℝ} (hm : 0<m) (hε : ε^4≤1) {d : ℝ} (hd : 0<d) (hs : d≤1/256)
    (free : Finset (Fin m)) (hc : 256*m*d ≤ 3*(free.card:ℝ))
    {u v : Motion (4*m)} (hu : after (widths (wide m)) u)
    (hv : after (widths (alternative free d)) v) (s : Output) :
    4 * reading ε (wide m) u s < reading ε (alternative free d) v s := by
  obtain ⟨a,b⟩ := nominal hm hu hε
  obtain ⟨c,e⟩ := lower (positive free hd (by linarith only [hs])) hv ε free
  have eq (i : Fin m) (hi : i ∈ free) : alternative free d i = d := ite_eq_left hi
  have f1 : ∑ i ∈ free, 1/(3*alternative free d i) = free.card*(1/(3*d)) := by
    rw [← nsmul_eq_mul,← Finset.sum_const]
    exact Finset.sum_congr rfl (fun i hi => by rw [eq i hi])
  have f2 : ∑ i ∈ free, ((1-alternative free d i)/(2*alternative free d i))^4 =
      free.card*((1-d)/(2*d))^4 := by
    rw [← nsmul_eq_mul,← Finset.sum_const]
    exact Finset.sum_congr rfl (fun i hi => by rw [eq i hi])
  have hp : (0:ℝ)<m := by exact_mod_cast hm
  obtain ⟨p,q⟩ := constants hp (by positivity) hd hs hc
  cases s with
  | compliance =>
    simp only [reading]
    linarith only [a,p,c,f1]
  | displacement =>
    simp only [reading]
    linarith only [work_point hu,work_point hv,a,p,c,f1]
  | stress =>
    simp only [reading]
    by_contra! hn
    have ht := pow_le_pow_left₀ (show 0≤peak _ from Real.sqrt_nonneg _) hn 4
    rw [mul_pow,peak_pow (moment_nn _ _ _),peak_pow (moment_nn _ _ _)] at ht
    linarith only [b,q,e,f2,ht]

theorem incompatible {ε : ℝ} (hm : 0<m) (hε : ε^4≤1)
    {d : ℝ} (hd : 0<d) (hs : d≤1/256) (free : Finset (Fin m))
    (hc : 256*m*d ≤ 3*(free.card:ℝ)) (s : Output) {a : ℝ}
    (hw : accurate s ε (wide m) a) (hn : accurate s ε (alternative free d) a) : False := by
  obtain ⟨u,hu,_⟩ := exists_unique (good (wide_normal m))
  obtain ⟨v,hv,_⟩ := exists_unique (good (positive free hd (by linarith only [hs])))
  linarith only [separate hm hε hd hs free hc hu hv s,(hw u hu).2,(hn v hv).1]

/-- The proof applies a fortiori to a sound interval of ratio at most two.
The result counts distinct inspected groups, not just calls. -/
theorem inspect_two_thirds (hm : 0<m) (p : Procedure m) (s : Output)
    {ε : ℝ} (hε : ε^4 ≤ 1)
    (ok : ∀ h, (∀ i, h i=1 ∨ h i=1/256) → accurate s ε h (p.upper h)) :
    2*m < 3*(p.path (wide m)).toFinset.card := by
  by_contra! hbad
  let seen := (p.path (wide m)).toFinset
  let free := Finset.univ \ seen
  have hk : m ≤ 3*free.card := by
    have eq : free.card = m - seen.card := by
      rw [Finset.card_sdiff_of_subset (Finset.subset_univ _), Finset.card_univ,
        Fintype.card_fin]
    change 3*seen.card ≤ 2*m at hbad
    omega
  have hc : 256*m*(1/256:ℝ) ≤ 3*(free.card:ℝ) := by
    have ht : (m:ℝ) ≤ 3*(free.card:ℝ) := by exact_mod_cast hk
    linarith only [ht]
  have he (i : Fin m) (hi : i ∈ p.path (wide m)) :
      alternative free (1/256) i = wide m i := by
    have hs : i ∈ seen := List.mem_toFinset.mpr hi
    have hn : i ∉ free := by simp [free,hs]
    simp [alternative,wide,hn]
  have hw := ok (wide m) (fun _ => Or.inl rfl)
  have hn := ok (alternative free (1/256)) (by
    intro i
    unfold alternative
    split <;> simp)
  rw [(p.transcript he).1] at hn
  exact incompatible hm hε (by norm_num) le_rfl free hc s hw hn

end LocalEdit.Solid
