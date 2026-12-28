module

public import LocalEdit.ResidualBox
public import LocalEdit.Selection
import Mathlib.Tactic.Positivity

/-!
A second route to the single-cut result. It connects full residual
records to the feasible-set comparison. Unlike the standalone selective
table, this argument can use all of the exhaustive controls.

The geometric facts, stiffness assembly and the trial summaries in
`Instance.Matches` are input hypotheses. The comparison, transfer
of all numerical margins and interval tests are proved here.
-/
@[expose] public section

namespace CutMargins
open LocalEdit LocalEdit.ResidualBox Matrix

/-- The two rows for one cut come from different runs. -/
structure Sample where
  selection : Ranking.Row
  control : Receipt

/-- The hypotheses describe each model separately. They contain no
bounds on the outputs and no ordering information about the cuts. -/
structure Instance where
  n : ℕ
  count : ℕ
  K : Matrix (Fin n) (Fin n) ℝ
  f : Fin n → ℝ
  u : Fin n → ℝ
  w : Fin n → ℝ
  tip : Fin n
  mid : Fin n
  stress : Fin count → ℝ
  trialStress : Fin count → ℝ

namespace Instance

noncomputable def work (d : Instance) := d.f ⬝ᵥ d.u
noncomputable def motion (d : Instance) := d.u d.tip
noncomputable def other (d : Instance) := d.u d.mid
noncomputable def objective (d : Instance) := four d.stress

/-- Both stress vectors include the same regularizing entry. The generic
load, equilibrium and stability assumptions have no dependence on the
claimed optimizer. -/
structure Matches (d : Instance) (e : Receipt) : Prop where
  psd : d.K.PosSemidef
  stable : ∀ v i, |v i| ≤ (e.C:ℝ) * Real.sqrt (a d.K v v)
  solves : d.K *ᵥ d.u = d.f
  stressEstimate : ∑ i, (d.stress i - d.trialStress i)^2 ≤
      625*a d.K (d.u-d.w) (d.u-d.w)
  residual : e.residual.value = ∑ i, |(d.f - d.K *ᵥ d.w) i|
  load : e.load.value = ∑ i, |d.f i|
  trialWork : e.core.compliance.y.value = d.f ⬝ᵥ d.w
  trialTip : e.core.tip.y.value = d.w d.tip
  trialMid : e.core.mid.y.value = d.w d.mid
  trialMoment : peak e.core.moment.y.value = four d.trialStress

def Outputs (d : Instance) (e : Receipt) : Prop :=
  Receipt.fits e.core d.work d.motion d.other d.objective ∧
  Binary64.ExactDisplay e.display d.work d.motion d.other d.objective ∧
  ∀ b ∈ e.variants, Receipt.fits b d.work d.motion d.other d.objective

theorem outputs {d : Instance} {e : Receipt} (h : d.Matches e) (ok : e.accepted) :
    d.Outputs e :=
  Receipt.global_bound (Receipt.sound ok) h.psd h.stable d.u d.w d.f h.solves d.tip d.mid
    d.stress d.trialStress h.stressEstimate h.residual h.load
    h.trialWork h.trialTip h.trialMid h.trialMoment
end Instance

def fraction (m : ℤ) (n : ℕ) : Replay.Fraction := ⟨m,n⟩

theorem value (m : ℕ) (n : ℕ) :
    (fraction m n).value = (m:ℝ)/n := by simp [fraction, Replay.Fraction.value]

theorem negValue (m : ℕ) (n : ℕ) :
    (fraction (-(m:ℤ)) n).value = -((m:ℝ)/n) := by
  simp [fraction, Replay.Fraction.value, neg_div]

def agrees (g : Ranking.Goal) (s : Sample) : Bool :=
  let r := s.selection
  let e := s.control
  e.accepted &&
    e.core.compliance.hi.le (fraction r.workHi g.scale) &&
    (fraction (-(r.motionHi:ℤ)) g.scale).le e.core.tip.lo &&
    e.core.tip.hi.le (fraction r.motionHi g.scale) &&
    (fraction r.stressLo g.scale).le e.core.moment.lo &&
    e.core.moment.hi.le (fraction r.stressHi g.scale)

def Valid (g : Ranking.Goal) (start stop : ℕ) (xs : List Sample) : Prop :=
  Ranking.checked g start stop (xs.map Sample.selection) ∧ xs.all (agrees g) = true

theorem join {g : Ranking.Goal} {i j k : ℕ} {xs ys : List Sample}
    (x : Valid g i j xs) (y : Valid g j k ys) : Valid g i k (xs ++ ys) := by
  constructor
  · rw [List.map_append]
    exact Ranking.stitch x.1 y.1
  · simp only [List.all_append, x.2, y.2, Bool.and_self]

theorem row {g : Ranking.Goal} {s : Sample} (positive : 0 < g.scale)
    (ok : agrees g s) {D : ℕ → Instance} (h : (D s.selection.id).Matches s.control) :
    (D s.selection.id).Outputs s.control ∧
    Ranking.Encloses g (fun i => (D i).work) (fun i => (D i).motion)
      (fun i => (D i).objective) s.selection := by
  simp only [agrees, Bool.and_eq_true] at ok
  obtain ⟨⟨⟨⟨⟨ha,hc⟩,hxl⟩,hxu⟩,hsl⟩,hsu⟩ := ok
  have out := Instance.outputs h ha
  have pos : (0:ℝ) < g.scale := by exact_mod_cast positive
  obtain ⟨cw,dx,_,st⟩ := out.1
  have c := cw.2.trans (Replay.Fraction.le_sound hc)
  have xl := (Replay.Fraction.le_sound hxl).trans dx.1
  have xu := dx.2.trans (Replay.Fraction.le_sound hxu)
  have sl := (Replay.Fraction.le_sound hsl).trans st.1
  have su := st.2.trans (Replay.Fraction.le_sound hsu)
  rw [value] at c xu sl su
  rw [negValue] at xl
  exact ⟨out, (le_div_iff₀' pos).mp c, (le_div_iff₀' pos).mp (abs_le.mpr ⟨xl,xu⟩),
    (div_le_iff₀' pos).mp sl, (le_div_iff₀' pos).mp su⟩

/-- From verified integer records and honest global model and trial data
to the unique strict minimum and all four component enclosures. -/
theorem conclude {g : Ranking.Goal} {n : ℕ} {xs : List Sample}
    (ok : Valid g 0 n xs) (winner : g.winner < n) (pos : 0 < g.scale)
    {D : ℕ → Instance} (data : ∀ s ∈ xs, (D s.selection.id).Matches s.control) :
    (∀ s ∈ xs, (D s.selection.id).Outputs s.control) ∧
    ∀ i < n, (D i).work ≤ (g.workLimit:ℝ)/g.scale ∧
      |(D i).motion| ≤ (g.motionLimit:ℝ)/g.scale ∧
      (i ≠ g.winner → (D g.winner).objective < (D i).objective) := by
  have info := fun s hs => row pos (List.all_eq_true.mp ok.2 s hs) (data s hs)
  refine ⟨fun s hs => (info s hs).1, Ranking.unique ok.1 winner pos
    (C := fun i => (D i).work) (U := fun i => (D i).motion)
    (S := fun i => (D i).objective) ?_⟩
  intro r hr
  obtain ⟨s, mem, rfl⟩ := List.mem_map.mp hr
  exact (info s mem).2

end CutMargins
