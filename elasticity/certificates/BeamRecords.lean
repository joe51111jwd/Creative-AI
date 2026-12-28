module

public import Stability
public import CutMargins
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Positivity

/-!
Bridge from observations of a trial field on this grid to CutMargins.
Stability, support, equilibrium and the stress inequality are conclusions.
The trial summaries themselves must still correspond to the physical field.
-/

@[expose] public section
noncomputable section
namespace BeamCert.Grid
open Matrix LocalEdit LocalEdit.ResidualBox CutMargins

variable (g : Grid) (m : g.Mask) (f : g.Field) (j k : g.Dof)

abbrev count := Fintype.card (Option g.Tet)

def catalog : Fin g.count ≃ Option g.Tet := (Fintype.equivFin (Option g.Tet)).symm

def indexed (v : g.Field) (i : Fin g.count) := g.samples m v (g.catalog i)

theorem four_indexed (v : g.Field) : four (g.indexed m v) = four (g.samples m v) := by
  unfold four two
  congr 2
  exact Fintype.sum_equiv (g.catalog) _ _ (fun _ => rfl)

theorem sum_indexed (v w : g.Field) :
    ∑ i, (g.indexed m v i - g.indexed m w i)^2 ≤
      625 * a (g.K m) (v-w) (v-w) := by
  refine Eq.trans_le ?_ (g.stress_error m v w)
  exact Fintype.sum_equiv (g.catalog) _ _ (fun _ => rfl)

def instanceOf (w : g.Field) : Instance :=
  { n := g.size, count := g.count, K := g.K m, f := f, u := g.solution m f, w := w,
    tip := j, mid := k, stress := g.indexed m (g.solution m f), trialStress := g.indexed m w }

/-- Four readings and a residual norm of a supplied trial field. -/
structure Trial (w : g.Field) (e : Receipt) : Prop where
  residual : e.residual.value = ∑ i, |(f - g.K m *ᵥ w) i|
  work : e.core.compliance.y.value = f ⬝ᵥ w
  tip : e.core.tip.y.value = w j
  mid : e.core.mid.y.value = w k
  moment : peak e.core.moment.y.value = four (g.samples m w)

/-- No assumption about the exact solution or solver precision. -/
theorem of_trial {w : g.Field} {e : Receipt}
    (coarse : coefficient g.nx ≤ (e.C:ℝ))
    (load : e.load.value = ∑ i, |f i|)
    (trial : g.Trial m f j k w e) :
    (g.instanceOf m f j k w).Matches e := by
  refine ⟨g.psd m, ?_, g.solves m f, g.sum_indexed m _ _, trial.residual, load,
    trial.work, trial.tip, trial.mid, ?_⟩
  · intro v i
    exact (g.stable m v i).trans (mul_le_mul_of_nonneg_right coarse (Real.sqrt_nonneg _))
  · exact trial.moment.trans (g.four_indexed m w).symm

/-- A complete discrete statement for an arbitrary load and pair of probes
on the structured grid. Reading the numerical certificate needs the five
trial identities and a check on two scalar input values. -/
theorem certified {w : g.Field} {e : Receipt}
    (coarse : coefficient g.nx ≤ (e.C:ℝ))
    (load : e.load.value = ∑ i, |f i|)
    (trial : g.Trial m f j k w e) (ok : e.accepted) :
    let u := g.solution m f
    let C := f ⬝ᵥ u
    let S := four (g.samples m u)
    g.K m *ᵥ u = f ∧ (∀ v, g.K m *ᵥ v = f → v = u) ∧
    Receipt.fits e.core C (u j) (u k) S ∧
    Binary64.ExactDisplay e.display C (u j) (u k) S ∧
    ∀ b ∈ e.variants, Receipt.fits b C (u j) (u k) S := by
  have cert := Instance.outputs (g.of_trial m f j k coarse load trial) ok
  unfold Instance.Outputs Instance.work Instance.motion Instance.other Instance.objective at cert
  simp only [instanceOf] at cert
  erw [g.four_indexed m (g.solution m f)] at cert
  exact ⟨g.solves m f, fun _ h => Matrix.mulVec_injective_of_isUnit
    (g.supported m).isUnit (h.trans (g.solves m f).symm), cert⟩

end BeamCert.Grid
