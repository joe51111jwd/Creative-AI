module

public import LocalEdit.Trial
public import LocalEdit.CubeData
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.FieldSimp
import Mathlib.Tactic.NormNum

/-!
The actual 5 × 3 × 2 small beam. The direct model is independent of the
assembled matrices in the Python program. The six edge orders are the
permutations of x, y, z. Element volume is 1/6, λ = μ = 1 and stiffness
and loads are multiplied by 60. The full x=0 face has zero displacement.
Every scalar state coordinate is indexed as 36*(x-1)+9*y+3*z+component.
-/
@[expose] public section
namespace LocalEdit.Beam
open LocalEdit.Trial LocalEdit.Witness
open LocalEdit.Trial.Tree

/-- Return one nodal reading with a sign, omitting prescribed coordinates. -/
def nodal (cell vertex : ℕ) (axis : Fin 3) (sign : ℤ) : Sparse :=
  let x := cell/6 + vertex/4
  let y := (cell/2)%3 + (vertex/2)%2
  let z := cell%2 + vertex%2
  if x=0 then [] else [(36*(x-1)+9*y+3*z+axis.val,sign)]

/-- On a Kuhn tetrahedron a Cartesian derivative is just an edge difference. -/
def diff (cell : ℕ) (k : Fin 6) (component axis : Fin 3) : Sparse :=
  merge (nodal cell (Cube.Data.low k axis) component (-1))
    (nodal cell (Cube.Data.high k axis) component 1)

def tet (cell : ℕ) (k : Fin 6) : Tree :=
  let d := diff cell k
  let x := d 0 0
  let y := d 1 1
  let z := d 2 2
  let tr := merge x (merge y z)
  let normal := join (join (square 10 tr) (square 20 x)) (join (square 20 y) (square 20 z))
  let shear := join (square 10 (merge (d 0 1) (d 1 0)))
    (join (square 10 (merge (d 1 2) (d 2 1))) (square 10 (merge (d 0 2) (d 2 0))))
  join normal shear

def cube (cell skip : ℕ) : Tree :=
  let t := fun k : Fin 6 => if k.val = skip then empty else tet cell k
  join (join (join (t 0) (t 1)) (join (t 2) (t 3))) (join (t 4) (t 5))

def block (i j k l : ℕ) := join (join (cube i 6) (cube j 6)) (join (cube k 6) (cube l 6))

/-- All 26 fixed cubes, balanced for efficient reduction in the kernel. -/
def common : Tree :=
  join (join (join (block 1 2 3 4) (block 6 7 8 9)) (join (cube 10 6) (cube 11 6)))
    (join (join (block 13 14 15 16) (block 17 18 19 20))
      (join (block 21 22 23 24) (block 25 26 27 28)))

/-- Exactly one tetrahedron is absent from each of cells 0, 5, 12 and 29. -/
abbrev Choice := Fin 6 × Fin 6 × Fin 6 × Fin 6

def model (d : Choice) : Tree :=
  join common (join (join (cube 0 d.1.val) (cube 5 d.2.1.val))
    (join (cube 12 d.2.2.1.val) (cube 29 d.2.2.2.val)))

/-- 60 times the physical load (1/5, 1/10, −1/4) at (5,3,2). -/
def load : Sparse := [(177,12),(178,6),(179,-15)]

noncomputable def C (x : State) := applyRow x load / 60
noncomputable def trialValue (d : Choice) (x : State) :=
  (2*applyRow x load - energy x (model d))/60

theorem variational {d : Choice} {x : State} (h : Trial.Equilibrium (model d) load x)
    (v : State) : trialValue d v ≤ C x :=
  div_le_div_of_nonneg_right (Trial.lower h v) (by norm_num)

def winner₁ : Choice := (3,0,4,2)
def winner₂ : Choice := (5,0,4,2)
def next : Choice := (4,0,4,2)

/-- The two missing elements have identical free strain forms after clamping. -/
theorem tied_tet : ∀ u : State, energy u (tet 0 3) = energy u (tet 0 5) := by
  intro u
  rfl

def denom : Int := 2^20
def places : Int := 10^15
noncomputable def threshold : ℝ := 6769/10000

/-- One displacement field gives a separable compliance floor over the entire
family. Each entry is an integer work, in units of 1/(60*denom^2). -/
structure Table where
  offset : Int
  t₀ : Fin 6 → Int
  t₁ : Fin 6 → Int
  t₂ : Fin 6 → Int
  t₃ : Fin 6 → Int

def Table.value (t : Table) (d : Choice) :=
  t.offset - (t.t₀ d.1 + t.t₁ d.2.1 + (t.t₂ d.2.2.1 + t.t₃ d.2.2.2))

def Table.valid (t : Table) (z : Nat → Int) : Bool :=
  decide (t.offset = 2*denom*dot z load - cost z common ∧
    ∀ i : Fin 6, t.t₀ i = cost z (cube 0 i.val) ∧ t.t₁ i = cost z (cube 5 i.val) ∧
      t.t₂ i = cost z (cube 12 i.val) ∧ t.t₃ i = cost z (cube 29 i.val))

def Table.hit (t : Table) (d : Choice) :=
  decide (6769*60*denom^2 < 10000*t.value d)

theorem table_formula {t : Table} {z : Nat → Int} (h : t.valid z) (d : Choice) :
    t.value d = 2*denom*dot z load - cost z (model d) := by
  obtain ⟨e,c⟩ := of_decide_eq_true h
  rw [Table.value,e,(c _).1,(c _).2.1,(c _).2.2.1,(c _).2.2.2,model,
      cost,cost,cost,cost]
  ring

theorem test_sound {t : Table} {z : Nat → Int} {d : Choice}
    (h : t.valid z) (hx : t.hit d) : threshold < trialValue d (FieldData.mk z denom).u := by
  have hm : 6769*60*denom^2 < 10000*t.value d := of_decide_eq_true hx
  rw [table_formula h] at hm
  have hr : (6769:ℝ)*60*denom^2 <
      10000*(2*(denom:ℝ)*dot z load-(cost z (model d):ℝ)) := by exact_mod_cast hm
  rw [trialValue,dot_eval,cost_correct]
  simp only [threshold]
  have hp : (0:ℝ) < denom := by norm_num [denom]
  field_simp
  linarith only [hr]

def endpoints (x : FieldData) (l h : Int) := decide (0 < x.den ∧
    l*60*x.den < dot x.num load * places ∧ dot x.num load * places < h*60*x.den)

theorem endpoints_sound {x : FieldData} {l h : Int} (he : endpoints x l h) :
    (l : ℝ)/places < C x.u ∧ C x.u < (h : ℝ)/places := by
  obtain ⟨hd,a,b⟩ := of_decide_eq_true he
  have hp : (0:ℝ) < places := by norm_num [places]
  have hh : (0:ℝ) < x.den := by exact_mod_cast hd
  rw [C,dot_eval,div_div]
  constructor
  · rw [div_lt_div_iff₀ hp (by positivity), mul_comm (x.den:ℝ) 60, ← mul_assoc]
    exact_mod_cast a
  · rw [div_lt_div_iff₀ (by positivity) hp,mul_comm (x.den:ℝ) 60, ← mul_assoc]
    exact_mod_cast b

def rest (d : Choice) := d ≠ winner₁ ∧ d ≠ winner₂ ∧ d ≠ next

def Covered (a b : Table) (d : Choice) : Bool :=
  decide (d=winner₁ ∨ d=winner₂ ∨ d=next ∨ a.hit d ∨ b.hit d)

def checkAll (p : Choice → Bool) : Bool :=
  decide (∀ i j k l : Fin 6, p (i,j,k,l) = true)

abbrev cover (a b : Table) : Bool := checkAll (Covered a b)

private theorem unroll (p : Choice → Bool)
    (h : checkAll p) (d : Choice) : p d = true := by
  unfold checkAll at h
  exact (of_decide_eq_true h) d.1 d.2.1 d.2.2.1 d.2.2.2

theorem cover_point {a b : Table} {d : Choice}
    (h : cover a b) (hd : rest d) : a.hit d ∨ b.hit d := by
  unfold cover at h
  have q := unroll (Covered a b) h d
  simp only [Covered,decide_eq_true_eq] at q
  rcases q with h1|h2|h3|h4|h5
  · exact (hd.1 h1).elim
  · exact (hd.2.1 h2).elim
  · exact (hd.2.2 h3).elim
  · exact .inl h4
  · exact .inr h5

theorem cover_sound {a b : Table} {x y : Nat → Int}
    (h : cover a b) (ha : a.valid x) (hb : b.valid y)
    (d : Choice) (hd : rest d) : ∃ v, threshold < trialValue d v := by
  rcases cover_point h hd with h4|h5
  · exact ⟨_, test_sound ha h4⟩
  · exact ⟨_, test_sound hb h5⟩

/-- A standalone finite optimization statement. Values are certified for
every equilibrium and the lower witnesses for all other choices require no
hypothesis that the corresponding linear system was solved. -/
def Ranking : Prop :=
  ∃ best third : State,
    Trial.Equilibrium (model winner₁) load best ∧ Trial.Equilibrium (model winner₂) load best ∧
    Trial.Equilibrium (model next) load third ∧
    676709040779505/10^15 < C best ∧ C best < 676709040779507/10^15 ∧
    676783469665113/10^15 < C third ∧ C third < 676783469665115/10^15 ∧
    C best + 7/100000 < C third ∧ C third < threshold ∧
    (∀ d, rest d → ∃ v, threshold < trialValue d v) ∧
    (∀ d u, Trial.Equilibrium (model d) load u →
      ((d = winner₁ ∨ d = winner₂) ∧ C u = C best) ∨
      (d = next ∧ C u = C third) ∨ (rest d ∧ threshold < C u))

theorem rank_of {x y : FieldData}
    (a : Trial.valid (model winner₁) load x)
    (b : Trial.valid (model winner₂) load x)
    (c : Trial.valid (model next) load y)
    (hx : endpoints x 676709040779505 676709040779507)
    (hy : endpoints y 676783469665113 676783469665115)
    (out : ∀ d, rest d → ∃ v, threshold < trialValue d v) : Ranking := by
  have ax := valid_sound a
  have bx := valid_sound b
  have cy := valid_sound c
  have e := endpoints_sound hx
  have f := endpoints_sound hy
  norm_num [places] at e f
  refine ⟨x.u,y.u,ax,bx,cy,?_,?_,?_,?_,?_,?_,out,?_⟩
  · norm_num; linarith only [e.1]
  · norm_num; linarith only [e.2]
  · norm_num; linarith only [f.1]
  · norm_num; linarith only [f.2]
  · linarith only [e.2,f.1]
  · unfold threshold; linarith only [f.2]
  intro d u h
  by_cases h₁ : d=winner₁
  · subst d; exact .inl ⟨.inl rfl,congrArg (· / 60) (same h ax)⟩
  by_cases h₂ : d=winner₂
  · subst d; exact .inl ⟨.inr rfl,congrArg (· / 60) (same h bx)⟩
  by_cases h₃ : d=next
  · subst d; exact .inr (.inl ⟨rfl,congrArg (· / 60) (same h cy)⟩)
  have r : rest d := ⟨h₁,h₂,h₃⟩
  obtain ⟨v,hv⟩ := out d r
  exact .inr (.inr ⟨r,hv.trans_le (variational h v)⟩)

end LocalEdit.Beam

