module

public import LocalEdit.StressError
public import Mathlib.LinearAlgebra.Dual.Lemmas
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.FieldSimp

/-!
An elastic column of P1 tetrahedra with only vertical displacements free.
A triangular section has vertices O=(0,0,z), A=(1,0,z), T=(0,w,z).
The staircase between two sections consists of OATO', ATO'A', TO'A'T'.
Only the widths w vary. Each Lamé modulus is 2.

A triple of displacements is ordered O,A,T. A gradient is ordered x,y,z.
Six times the tetrahedron volume is the first argument of `cell`.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Column

abbrev V := ℝ × ℝ × ℝ

def plain (x : ℝ) : V := (x,x,x)

def g₀ (p : ℝ) (u v : V) : V := (u.2.1-u.1, (u.2.2-u.1)/p, v.1-u.1)

def g₁ (p : ℝ) (u v : V) : V :=
  (v.2.1-v.1, (u.2.2-u.2.1+v.2.1-v.1)/p, v.2.1-u.2.1)

def g₂ (p q : ℝ) (u v : V) : V :=
  (v.2.1-v.1, (v.2.2-v.1)/q, v.1-u.2.2+p*((v.2.2-v.1)/q))

/-- Right end, opposite apex fixed one unit beyond O. -/
def cap (u : V) : V := (u.2.1-u.1, u.2.2-u.1, -u.1)

def cell (w : ℝ) (g h : V) : ℝ :=
  w/6 * (2*g.1*h.1 + 2*g.2.1*h.2.1 + 6*g.2.2*h.2.2)

def sample (g : V) := (16*g.2.2^2 + 12*(g.1^2 + g.2.1^2))^2

def strain (g : V) : Fin 6 → ℝ := ![0,0,g.2.2,0,g.2.1,g.1]

theorem physics (w : ℝ) (g : V) :
    cell w g g = w/6 * density 2 2 (strain g) ∧
    sample g = (vm2 (hooke 2 2 (strain g)))^2 := by
  simp [cell,density,sample,vm2,hooke,strain]
  constructor
  · left; ring
  · ring

/-- Interpolating gradient at three edges from the first named point.
Coordinates are relative to the lower section. -/
def matchEdge (g : V) (x y z u : ℝ) : Prop := x*g.1+y*g.2.1+z*g.2.2=u

theorem interpolation {p q : ℝ} (hp : 0 < p) (hq : 0 < q) (u v : V) :
    let a := g₀ p u v
    let b := g₁ p u v
    let c := g₂ p q u v
    matchEdge a 1 0 0 (u.2.1-u.1) ∧ matchEdge a 0 p 0 (u.2.2-u.1) ∧
    matchEdge a 0 0 1 (v.1-u.1) ∧
    matchEdge b 1 0 0 (v.2.1-v.1) ∧ matchEdge b 0 p (-1) (u.2.2-v.1) ∧
    matchEdge b 1 0 (-1) (u.2.1-v.1) ∧
    matchEdge c 1 0 0 (v.2.1-v.1) ∧ matchEdge c 0 q 0 (v.2.2-v.1) ∧
    matchEdge c 0 p (-1) (u.2.2-v.1) := by
  simp [matchEdge,g₀,g₁,g₂,mul_div_cancel₀ _ hp.ne',mul_div_cancel₀ _ hq.ne']
  ring

def slab (p q : ℝ) (u v x y : V) :=
  cell p (g₀ p u v) (g₀ p x y) + cell p (g₁ p u v) (g₁ p x y) +
  cell q (g₂ p q u v) (g₂ p q x y)

def fourth (p q : ℝ) (u v : V) :=
  sample (g₀ p u v) + sample (g₁ p u v) + sample (g₂ p q u v)

theorem cell_pos {w : ℝ} (hw : 0 < w) (g : V) : 0 ≤ cell w g g := by
  unfold cell
  apply mul_nonneg (by positivity)
  nlinarith [sq_nonneg g.1, sq_nonneg g.2.1, sq_nonneg g.2.2]

theorem cell_zero {w : ℝ} (hw : 0 < w) {g : V} (h : cell w g g ≤ 0) : g=0 := by
  have hz := nonpos_of_mul_nonpos_right h (by positivity : 0 < w/6)
  have a := sq_nonneg g.1
  have b := sq_nonneg g.2.1
  have c := sq_nonneg g.2.2
  ext <;> simp only [Prod.fst_zero,Prod.snd_zero] <;> nlinarith

theorem slab_pos {p q : ℝ} (hp : 0 < p) (hq : 0 < q) (u v : V) :
    0 ≤ slab p q u v u v :=
  add_nonneg (add_nonneg (cell_pos hp _) (cell_pos hp _)) (cell_pos hq _)

theorem first_zero {p q : ℝ} (hp : 0 < p) (hq : 0 < q) {u v : V}
    (h : slab p q u v u v ≤ 0) : u=plain v.1 := by
  have hz : g₀ p u v=0 := by
    apply cell_zero hp
    unfold slab at h
    linarith only [h,cell_pos hp (g₁ p u v),cell_pos hq (g₂ p q u v)]
  simp [g₀,Prod.ext_iff,div_eq_zero_iff,hp.ne',sub_eq_zero] at hz
  ext <;> simp [plain,hz.1,hz.2.1,hz.2.2]

theorem cap_zero {u : V} (h : cell 1 (cap u) (cap u) ≤ 0) : u=0 := by
  have hz := cell_zero (by norm_num) h
  simp [cap,Prod.ext_iff,sub_eq_zero] at hz
  ext <;> simp [hz.1,hz.2.1,hz.2.2]

theorem slab_symm (p q : ℝ) (u v x y : V) :
    slab p q u v x y = slab p q x y u v := by
  unfold slab cell
  ring

theorem slab_add (p q : ℝ) (u v x y z t : V) :
    slab p q u v (x+z) (y+t) = slab p q u v x y + slab p q u v z t := by
  simp only [slab,g₀,g₁,g₂,cell,Prod.fst_add,Prod.snd_add]
  ring

theorem slab_scale (p q : ℝ) (u v x y : V) (c : ℝ) :
    slab p q u v (c • x) (c • y) = c * slab p q u v x y := by
  simp [slab,g₀,g₁,g₂,cell]
  ring

theorem slab_rigid (p q : ℝ) (x : ℝ) (u v : V) :
    slab p q u v (plain x) (plain x) = 0 := by
  simp [slab,cell,g₀,g₁,g₂,plain]

end LocalEdit.Column
