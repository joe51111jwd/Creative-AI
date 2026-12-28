module

public import LocalEdit.Column
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.FieldSimp

/-!
Testing the real equilibrium equation by a unit axial step gives a force
balance on any cut. A thin cut forces high energy and high von Mises stress,
regardless of the widths on all other layers.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Column
variable {n : ℕ}

def step (i : Fin n) : Field n :=
  fun j => if j.val ≤ i.val then plain 1 else plain 0

def stressTerm (w : Width n) (u : Field n) (k : Fin n) :=
  fourth (w k.castSucc) (w k.succ) (u k.castSucc) (u k.succ)

def total (ε : ℝ) (w : Width n) (u : Field n) :=
  ε^4 + sample (cap (u (Fin.last n))) + ∑ i, stressTerm w u i

variable {w : Width n} {u : Field n}

theorem on_step (h : solved w u) (i : Fin n) :
    term w u (step i) i = 1 := by
  have h1 := h (step i)
  have h2 : step i (Fin.last n) = plain 0 := ite_eq_right (not_le.mpr i.isLt)
  have h0 : step i 0 = plain 1 := ite_eq_left (Nat.zero_le _)
  have off (j : Fin n) (_ : j ∈ Finset.univ) (hne : j ≠ i) : term w u (step i) j = 0 := by
    rcases lt_or_gt_of_ne hne with hl|hr
    · have g : step i j.castSucc = plain 1 := ite_eq_left hl.le
      have f : step i j.succ = plain 1 := ite_eq_left hl
      rw [term,g,f,slab_rigid]
    · have g : step i j.castSucc = plain 0 := ite_eq_right (not_le.mpr hr)
      have f : step i j.succ = plain 0 := ite_eq_right (not_le.mpr (by
        change i.val < j.val+1; omega))
      rw [term,g,f,slab_rigid]
  rw [form, Finset.sum_eq_single_of_mem i (Finset.mem_univ _) off] at h1
  simpa [load,h2,h0,cell,cap,plain] using h1

theorem axial {p : ℝ} {i : Fin n} (hp : 0 < p)
    (a : w i.castSucc=p) (b : w i.succ=p) (h : solved w u) :
    let x := u i.castSucc
    let y := u i.succ
    (g₀ p x y).2.2 + (g₁ p x y).2.2 + (g₂ p p x y).2.2 = -(1/p) := by
  have v := on_step h i
  have h0 : step i i.castSucc = plain 1 := ite_eq_left le_rfl
  have h1 : step i i.succ = plain 0 := ite_eq_right (Nat.not_succ_le_self _)
  have r₀ : g₀ p (plain 1) (plain 0) = (0,0,-1) := by simp [g₀,plain]
  have r₁ : g₁ p (plain 1) (plain 0) = (0,0,-1) := by simp [g₁,plain]
  have r₂ : g₂ p p (plain 1) (plain 0) = (0,0,-1) := by simp [g₂,plain]
  rw [term,a,b,h0,h1,slab,r₀,r₁,r₂] at v
  simp only [cell] at v
  dsimp only
  rw [← neg_div,eq_div_iff hp.ne']
  linarith only [v]

theorem vertical {p : ℝ} (hp : 0 < p) (g : V) : p*g.2.2^2 ≤ cell p g g := by
  unfold cell
  linarith only [mul_nonneg hp.le (sq_nonneg g.1),mul_nonneg hp.le (sq_nonneg g.2.1)]

theorem slab_work {p : ℝ} {x y : V} (hp : 0 < p)
    (flux : (g₀ p x y).2.2+(g₁ p x y).2.2+(g₂ p p x y).2.2= -(1/p)) :
    1/(3*p) ≤ slab p p x y x y := by
  let a := (g₀ p x y).2.2
  let b := (g₁ p x y).2.2
  let c := (g₂ p p x y).2.2
  have cs : (a+b+c)^2 ≤ 3*(a^2+b^2+c^2) := by
    nlinarith only [sq_nonneg (a-b),sq_nonneg (b-c),sq_nonneg (c-a)]
  have hf : (1/p)^2 ≤ 3*(a^2+b^2+c^2) := by
    change a+b+c= -(1/p) at flux
    rwa [flux,neg_sq] at cs
  have e : 1/(3*p) = p/3*(1/p)^2 := by field_simp
  rw [e,slab]
  apply le_trans (mul_le_mul_of_nonneg_left hf (by positivity : 0 ≤ p/3))
  dsimp only [a,b,c]
  linarith only [vertical hp (g₀ p x y),vertical hp (g₁ p x y),vertical hp (g₂ p p x y)]

theorem contribution {i : Fin n} {p : ℝ} (hp : 0 < p)
    (a : w i.castSucc=p) (b : w i.succ=p) (h : solved w u) :
    1/(3*p) ≤ term w u u i := by
  rw [term,a,b]
  exact slab_work hp (axial hp a b h)

theorem sample_nn (g : V) : 0 ≤ sample g := sq_nonneg _

theorem fourth_le (ε : ℝ) (s : Width n) (v : Field n) (i : Fin n) :
    stressTerm s v i ≤ total ε s v := by
  have ht (j : Fin n) : 0 ≤ stressTerm s v j :=
    add_nonneg (add_nonneg (sample_nn _) (sample_nn _)) (sample_nn _)
  exact (Finset.single_le_sum (f:=stressTerm s v) (fun k _ => ht k)
    (Finset.mem_univ i)).trans (le_add_of_nonneg_left
      (add_nonneg (by positivity : 0 ≤ ε^4) (sample_nn _)))

theorem vertical_peak {M : ℝ} {g : V} (hm : sample g ≤ M) : -4*g.2.2 ≤ peak M := by
  have a : 16*g.2.2^2 + 12*(g.1^2 + g.2.1^2) ≤ Real.sqrt M :=
    Real.le_sqrt_of_sq_le hm
  apply Real.le_sqrt_of_sq_le
  linarith only [a,sq_nonneg g.1,sq_nonneg g.2.1]

theorem fourth_peak {p M : ℝ} {x y : V} (hp : 0 < p)
    (flux : (g₀ p x y).2.2 + (g₁ p x y).2.2 + (g₂ p p x y).2.2 = -(1/p))
    (hm : fourth p p x y ≤ M) : 4/(3*p) ≤ peak M := by
  have hs := sample_nn (g₀ p x y)
  have ht := sample_nn (g₁ p x y)
  have hv := sample_nn (g₂ p p x y)
  unfold fourth at hm
  have a := vertical_peak (show sample (g₀ p x y) ≤ M by linarith only [hm,ht,hv])
  have b := vertical_peak (show sample (g₁ p x y) ≤ M by linarith only [hm,hs,hv])
  have c := vertical_peak (show sample (g₂ p p x y) ≤ M by linarith only [hm,hs,ht])
  rw [show 4/(3*p)=4/3*(1/p) by field_simp]
  linarith only [a,b,c,flux]

/-- One slab suffices to make all three observables large. -/
theorem bottleneck (ε : ℝ) (hw : ∀ j, 0 < w j) {i : Fin n} {p : ℝ}
    (hp : 0 < p) (a : w i.castSucc=p) (b : w i.succ=p) (h : solved w u) :
    1/(3*p) ≤ load n u ∧ load n u = (u 0).1 + 2 ∧
    4/(3*p) ≤ peak (total ε w u) := by
  refine ⟨((contribution hp a b h).trans (term_le hw u i)).trans (h u).le,?_,?_⟩
  · change (u 0).1+(u (Fin.last n)).1=_
    rw [end_value h]
  · have x := fourth_le ε w u i
    rw [stressTerm,a,b] at x
    exact fourth_peak hp (axial hp a b h) x

end LocalEdit.Column
