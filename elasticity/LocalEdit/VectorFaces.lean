module

public import LocalEdit.VectorLayer
import Mathlib.Tactic.FinCases
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.FieldSimp

/-!
Direct face compatibility for the ordered P1 prisms. These are rank-one
gradient jump identities for arbitrary nodal values. No continuity of
the actual normal stress is assumed across a mesh face.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Solid
open Column Pressure

def outer (b n : Vec) : Gradient :=
  fun i => (b i*n 0, b i*n 1, b i*n 2)

theorem change_eq (x : Gradient) (b n : Vec) : eng (x + outer b n) = eng x + change b n := by
  funext i
  fin_cases i <;> simp [eng,outer,change] <;> ring

theorem normalize {n : Vec} (hn : 0 < normSq n) (b : Vec) :
    ∃ c t, normSq t = 1 ∧ change c t = change b n := by
  let a := Real.sqrt (normSq n)
  have hp : 0 < a := Real.sqrt_pos.mpr hn
  let c : Vec := fun i => b i * a
  let t : Vec := fun i => n i / a
  have he (i j : Fin 3) : c i * t j = b i * n j := by
    dsimp only [c,t]
    field_simp
  refine ⟨c,t,?_,?_⟩
  · change (n 0/a)^2 + (n 1/a)^2 + (n 2/a)^2 = 1
    rw [div_pow,div_pow,div_pow,← add_div,← add_div]
    change normSq n / a^2 = 1
    rw [show a^2 = normSq n from Real.sq_sqrt hn.le,div_self hn.ne']
  · funext i
    fin_cases i <;> simp [change,he]

theorem compatible {x y : Gradient} (n b : Vec) (hn : 0 < normSq n)
    (he : y = x + outer b n) : Face 0 3 (stress x) (stress y) := by
  obtain ⟨c,t,ht,hc⟩ := normalize hn b
  refine ⟨eng x,c,t,ht,rfl,?_⟩
  rw [hc,he,← change_eq]
  rfl

theorem faceAB (p : ℝ) (x y : Section) : Face 0 3 (sa p x y) (sb p x y) := by
  let b : Vec := fun i => (y i).2.1-(y i).1-((x i).2.1-(x i).1)
  refine compatible ![1,1/p,1] b ?_ ?_
  · simp [normSq]
    positivity
  · funext i
    ext <;> simp [gradB,gradA,g₁,g₀,outer,b] <;> ring

theorem faceBC {p : ℝ} (hp : 0 < p) (q : ℝ) (x y : Section) :
    Face 0 3 (sb p x y) (sc p q x y) := by
  let b : Vec := fun i => ((y i).2.2-(y i).1)/q -
    ((x i).2.2-(x i).2.1+(y i).2.1-(y i).1)/p
  refine compatible ![0,1,p] b ?_ ?_
  · simp [normSq]
    positivity
  · funext i
    ext <;> simp [gradC,gradB,g₂,g₁,outer,b]
    field_simp
    ring

theorem faceCA (p q : ℝ) (x y u : Section) :
    Face 0 3 (sc p q x y) (sa q y u) := by
  let b : Vec := fun i => (u i).1-(y i).1 - ((y i).1-(x i).2.2+p*(((y i).2.2-(y i).1)/q))
  refine compatible ![0,0,1] b (by simp [normSq]) ?_
  funext i
  ext <;> simp [gradA,gradC,g₀,g₂,outer,b]

end LocalEdit.Solid
