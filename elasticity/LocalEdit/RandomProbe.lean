module

public import LocalEdit.SolidProbe
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.Ring
import Mathlib.Tactic.FieldSimp

/-!
Two information lower bounds on the minimally supported solid. An
always-finite upper bound requires all parameters. With any finite
distribution on adaptive procedures we also obtain an expectation bound
for a uniform per-input error probability, even when only one output is
requested. The alternative for each index is fixed before the seed is drawn.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Solid
open Column FiniteWidths
open scoped Classical

variable {m : ℕ}

/-- The finite upper may even be chosen to bound just one of the outputs. -/
theorem finite_requires_all (p : Procedure m) (ε : ℝ)
    (sound : ∀ h, normal h → ∀ v, after (widths h) v →
      applied (4*m) v ≤ p.upper h ∨ axialStart v ≤ p.upper h ∨
        peak (moment ε (widths h) v) ≤ p.upper h)
    {h : Data m} (hh : normal h) (i : Fin m) : i ∈ p.path h := by
  by_contra miss
  let a := |p.upper h|+1
  let d := 1/(6*a)
  have ha : 1≤a := le_add_of_nonneg_left (abs_nonneg _)
  have hp : 0<a := by linarith only [ha]
  have hd : 0<d := by unfold d; positivity
  have he : d≤1 := (div_le_iff₀ (by positivity : 0<6*a)).mpr (by linarith only [ha])
  let g := Function.update h i d
  have hg : normal g := by
    intro j
    by_cases e : j=i
    · subst j
      rw [show g i=d from Function.update_self _ _ _]
      exact ⟨hd,he⟩
    · rw [show g j=h j from Function.update_of_ne e _ _]
      exact hh j
  have same (j) (hj : j ∈ p.path h) : g j=h j := by
    exact Function.update_of_ne (fun e : j=i => miss (e ▸ hj)) _ _
  have ht := (p.transcript same).1
  obtain ⟨v,hv,_⟩ := exists_unique (good hg)
  obtain ⟨c,s⟩ := lower hg hv ε {i}
  rw [Finset.sum_singleton,show g i=d from Function.update_self _ _ _] at c s
  have h1 : 1/(3*d)=2*a := by unfold d; field_simp; ring
  have h2 : (1-d)/(2*d)=3*a-1/2 := by unfold d; field_simp; ring
  have h3 : (1-d)/(2*d) ≤ peak (moment ε (widths g) v) := by
    apply (pow_le_pow_iff_left₀ (div_nonneg (sub_nonneg.mpr he) (by positivity))
      (show 0≤peak (moment ε (widths g) v) from Real.sqrt_nonneg _) (by decide : (4:ℕ)≠0)).mp
    rw [peak_pow (moment_nn _ _ _)]
    exact s
  have hi : p.upper g < a := by
    rw [ht]
    exact lt_add_of_le_of_pos (le_abs_self _) one_pos
  rcases sound g hg v hv with w|w|w
  · linarith only [c,h1,ha,hi,w]
  · linarith only [c,h1,ha,hi,w,work_point hv]
  · linarith only [h2,h3,ha,hi,w]

def error (p : Procedure m) (s : Output) (ε : ℝ) (h : Data m) : ℝ :=
  if accurate s ε h (p.upper h) then 0 else 1

def hit (p : Procedure m) (i : Fin m) : ℝ :=
  if i ∈ (p.path (wide m)).toFinset then 1 else 0

def singled (i : Fin m) := alternative {i} (1/(256*m))

theorem one_width (hm : 0<m) :
    (0:ℝ) < 1/(256*m) ∧ 1/((256:ℝ)*m) ≤ 1/256 := by
  have h1 : (1:ℝ)≤m := by exact_mod_cast hm
  have h0 : (0:ℝ)<m := by exact_mod_cast hm
  exact ⟨by positivity,one_div_le_one_div_of_le (by norm_num) (by linarith only [h1])⟩

theorem coupled (hm : 0<m) (p : Procedure m) (s : Output)
    {ε : ℝ} (hε : ε^4 ≤ 1) (i : Fin m) :
    1 ≤ hit p i + error p s ε (wide m) + error p s ε (singled i) := by
  by_cases used : i ∈ (p.path (wide m)).toFinset
  · simp only [hit,ite_eq_left used,error]
    split_ifs <;> norm_num
  have he (j : Fin m) (hj : j ∈ p.path (wide m)) : singled i j = wide m j := by
    have hh : j≠i := fun e => used (List.mem_toFinset.mpr (e ▸ hj))
    simp [singled,alternative,wide,hh]
  have hw := (p.transcript he).1
  have hc : 256*m*(1/((256:ℝ)*m)) ≤ 3*(({i} : Finset (Fin m)).card:ℝ) := by
    have ht : (0:ℝ)<m := by exact_mod_cast hm
    rw [mul_one_div,div_self (by positivity)]
    norm_num
  obtain ⟨hp,hl⟩ := one_width hm
  simp only [hit,ite_eq_right used,error]
  split_ifs with a b b
  · rw [hw] at b
    exact False.elim (incompatible hm hε hp hl {i} hc s a b)
  all_goals norm_num

variable {Ω : Type*} [Fintype Ω]

theorem expected_probes (hm : 0<m) (p : Ω → Procedure m) (s : Output)
    {ε δ : ℝ} (hε : ε^4 ≤ 1) (a : Ω → ℝ) (ha : ∀ ω, 0 ≤ a ω)
    (mass : ∑ ω, a ω = 1)
    (reliable : ∀ h, normal h → ∑ ω, a ω * error (p ω) s ε h ≤ δ) :
    (m:ℝ)*(1-2*δ) ≤ ∑ ω, a ω * ((p ω).path (wide m)).toFinset.card := by
  have group (i : Fin m) : 1-2*δ ≤ ∑ ω, a ω * hit (p ω) i := by
    have hf := Finset.sum_le_sum (s:=Finset.univ) (fun ω _ =>
      mul_le_mul_of_nonneg_left (coupled hm (p ω) s hε i) (ha ω))
    simp only [mul_one,mul_add,Finset.sum_add_distrib,mass] at hf
    obtain ⟨hp,hl⟩ := one_width hm
    have hi : normal (singled i) := positive _ hp (by linarith only [hl])
    linarith only [hf,reliable (wide m) (wide_normal m),reliable (singled i) hi]
  have hf := Finset.sum_le_sum (s:=Finset.univ) (fun i _ => group i)
  rw [Finset.sum_const,Finset.card_univ,Fintype.card_fin,nsmul_eq_mul,Finset.sum_comm] at hf
  have eh (ω : Ω) : ∑ i, hit (p ω) i = ((p ω).path (wide m)).toFinset.card := by
    simp [hit]
    congr 1
    ext i
    simp
  simp only [← Finset.mul_sum,eh] at hf
  exact hf

end LocalEdit.Solid
