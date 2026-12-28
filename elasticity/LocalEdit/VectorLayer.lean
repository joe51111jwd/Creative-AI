module

public import LocalEdit.VectorCell
import Mathlib.Tactic.FinCases
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Positivity

/-!
A positive-width vector slab with all nine nodal coordinates on the lower
face free. The stress of each one of its tetrahedra is calculated using
the interpolating gradients from the reference prism.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Solid
open Column Pressure

def layer (p q : ℝ) (x y u v : Section) :=
  pair p (sa p x y) (sa p u v) + pair p (sb p x y) (sb p u v) +
  pair q (sc p q x y) (sc p q u v)

def layer4 (p q : ℝ) (x y : Section) :=
  vm2 (sa p x y)^2 + vm2 (sb p x y)^2 + vm2 (sc p q x y)^2

def restraints (x : Section) := (x 0).1 = 0 ∧ (x 1).1 = 0 ∧ (x 1).2.1 = 0

theorem layer_pos {p q : ℝ} (hp : 0 < p) (hq : 0 < q) (x y : Section) :
    0 ≤ layer p q x y x y :=
  add_nonneg (add_nonneg (nonneg hp _) (nonneg hp _)) (nonneg hq _)

theorem layer_symm (p q : ℝ) (x y u v : Section) :
    layer p q x y u v = layer p q u v x y := by
  unfold layer
  rw [pair_swap p (sa p x y),pair_swap p (sb p x y),pair_swap q (sc p q x y)]

theorem layer_add (p q : ℝ) (x y u v a b : Section) :
    layer p q x y (u+a) (v+b) = layer p q x y u v + layer p q x y a b := by
  obtain ⟨e,f,g,_⟩ := stress_add_all p q 1 u v a b
  simp only [layer,e,f,g,pair_add]
  ring

theorem layer_smul (p q r : ℝ) (x y u v : Section) :
    layer p q x y (r • u) (r • v) = r * layer p q x y u v := by
  obtain ⟨e,f,g,_⟩ := stress_smul_all p q 1 r u v
  simp only [layer,e,f,g,pair_scale]
  ring

theorem killC (p q : ℝ) {x : Section} (h : sc p q x 0 = 0) :
    ∀ i, (x i).2.2 = 0 := by
  have x0 := congrFun h 5
  have x1 := congrFun h 4
  have x2 := congrFun h 2
  simp [sc,stress,hooke,eng,gradC,g₂] at x0 x1 x2
  intro i
  fin_cases i <;> assumption

theorem killB (p : ℝ) {x : Section} (h : sb p x 0 = 0) (ht : ∀ i, (x i).2.2 = 0) :
    ∀ i, (x i).2.1 = 0 := by
  have x0 := congrFun h 5
  have x1 := congrFun h 4
  have x2 := congrFun h 2
  simp [sb,stress,hooke,eng,gradB,g₁] at x0 x2
  simp [sb,stress,hooke,eng,gradB,g₁,x2,ht] at x1
  intro i
  fin_cases i <;> assumption

theorem killA (p : ℝ) {x : Section} (h : sa p x 0 = 0) (ht : ∀ i, (x i).2.2 = 0)
    (ha : ∀ i, (x i).2.1 = 0) : x=0 := by
  have x0 := congrFun h 5
  have x1 := congrFun h 4
  have x2 := congrFun h 2
  simp [sa,stress,hooke,eng,gradA,g₀] at x2
  simp [sa,stress,hooke,eng,gradA,g₀,x2,ha,ht] at x0 x1
  have h0 (i) : (x i).1=0 := by fin_cases i <;> assumption
  funext i
  exact Prod.ext (h0 i) (Prod.ext (ha i) (ht i))

theorem backward {p q : ℝ} (hp : 0<p) (hq : 0<q) {x : Section}
    (h : layer p q x 0 x 0 ≤ 0) : x=0 := by
  change energy p (sa p x 0)+energy p (sb p x 0)+energy q (sc p q x 0) ≤ 0 at h
  have ha := nonneg hp (sa p x 0)
  have hb := nonneg hp (sb p x 0)
  have hc := nonneg hq (sc p q x 0)
  have ht := killC p q (x:=x) (zero_energy hq (by linarith only [ha,hb,h]))
  have hw := killB p (x:=x) (zero_energy hp (by linarith only [ha,hc,h])) ht
  exact killA p (zero_energy hp (by linarith only [hb,hc,h])) ht hw

theorem right_rigid {x : Section} (h : restraints x) (hz : energy 1 (endS (-1) x) ≤ 0) :
    x = 0 := by
  have e := zero_energy one_pos hz
  have h0 := congrFun e 0
  have h1 := congrFun e 1
  have h2 := congrFun e 2
  have h3 := congrFun e 3
  have h4 := congrFun e 4
  have h5 := congrFun e 5
  obtain ⟨ax,ay,by'⟩ := h
  simp [endS,stress,hooke,eng,gradEnd,ax,ay,by'] at h0 h1 h2 h3
  simp [endS,stress,hooke,eng,gradEnd,ax,ay,h2] at h4 h5
  funext i
  fin_cases i <;> ext <;> assumption

def z (c : ℝ) : Section := ![0,0,plain c]

theorem z_ok (c : ℝ) : restraints (z c) := by simp [z,restraints]

theorem translation (p q c : ℝ) (x y : Section) : layer p q x y (z c) (z c) = 0 := by
  have hz (i) : ((z c) i).2.1 = ((z c) i).1 ∧ ((z c) i).2.2 = ((z c) i).1 := by
    fin_cases i <;> simp [z,plain]
  have ha : gradA p (z c) (z c) = 0 := by
    funext i
    simp [gradA,g₀,(hz i).1,(hz i).2]
  have hb : gradB p (z c) (z c) = 0 := by
    funext i
    simp [gradB,g₁,(hz i).1,(hz i).2]
  have hc : gradC p q (z c) (z c) = 0 := by
    funext i
    simp [gradC,g₂,(hz i).1,(hz i).2]
  have hs : stress 0 = 0 := by funext i; fin_cases i <;> simp [stress,eng,hooke]
  simp [layer,sa,sb,sc,ha,hb,hc,hs,pair]

theorem end_translation (d : ℝ) (x : Section) :
    pair 1 (endS d x) (endS d (z 1)) = d^2*(x 2).1 := by
  simp [pair,endS,stress,hooke,eng,gradEnd,z,plain]
  ring

end LocalEdit.Solid
