module

public import LocalEdit.ResidualField

/-!
Chunked sparse verification to cap memory. Each kernel reduction uses the
same field, denominator and ordering. The additivity proof combines disjoint
row lists and stress lists before the existing summary theorem is applied.
-/
@[expose] public section
namespace LocalEdit.Blocks
open Witness ResidualBox ResidualField

structure Block where
  rows : List Equation
  stress : List Stress

structure Totals where
  load : Int
  residual : Int
  work : Int
  moment : Int
  deriving DecidableEq

def join (p q : Block) : Block := ⟨p.rows ++ q.rows, p.stress ++ q.stress⟩

def add (a b : Totals) : Totals :=
  ⟨a.load+b.load,a.residual+b.residual,a.work+b.work,a.moment+b.moment⟩

def totals (f : Field) (p : Block) : Totals :=
  ⟨absLoad p.rows, absResidual f p.rows, dot f.x (p.rows.map fun r => (r.i,r.load)),
   intSum f p.stress⟩

def field (f : Field) (p : Block) : Field :=
  { f with system := p.rows, elements := p.stress }

theorem loads (p q : List Equation) : absLoad (p++q) = absLoad p + absLoad q := by
  induction p with
  | nil => simp [absLoad]
  | cons r p ih => simp only [List.cons_append,absLoad,ih,add_assoc]

theorem residuals (f : Field) (p q : List Equation) :
    absResidual f (p++q) = absResidual f p + absResidual f q := by
  induction p with
  | nil => simp [absResidual]
  | cons r p ih => simp only [List.cons_append,absResidual,ih,add_assoc]

theorem dots (x : Nat → Int) (p q : Sparse) :
    dot x (p++q) = dot x p + dot x q := by
  induction p with
  | nil => simp [dot]
  | cons r p ih => rcases r with ⟨j,c⟩; simp only [List.cons_append,dot,ih,add_assoc]

theorem stresses (f : Field) (p q : List Stress) :
    intSum f (p++q) = intSum f p + intSum f q := by
  induction p with
  | nil => simp [intSum]
  | cons r p ih => simp only [List.cons_append,intSum,ih,add_assoc]

theorem joined {f : Field} {p q : Block} {a b : Totals}
    (hp : totals f p = a) (hq : totals f q = b) :
    totals f (join p q) = add a b := by
  subst a b
  simp only [totals,join,add,loads,residuals,List.map_append,dots,stresses]

theorem same_residual (f : Field) (p : Block) (l : List Equation) :
    absResidual (field f p) l = absResidual f l := by
  induction l with
  | nil => rfl
  | cons e l ih => rw [absResidual,absResidual,ih]; rfl

theorem same_moment (f : Field) (p : Block) (l : List Stress) :
    intSum (field f p) l = intSum f l := by
  induction l with
  | nil => rfl
  | cons e l ih => rw [intSum,intSum,ih]; rfl

def finish (e : Receipt) (f : Field) (s : Totals) : Bool :=
  e.accepted && decide (0 < f.denom ∧ 0 < f.kScale ∧ 0 < f.sScale) &&
  same e.load ⟨s.load, f.kScale⟩ &&
  same e.residual ⟨s.residual, f.denom*f.kScale⟩ &&
  same e.core.compliance.y ⟨s.work,f.denom*f.kScale⟩ &&
  same e.core.tip.y ⟨f.x f.tip,f.denom⟩ &&
  same e.core.mid.y ⟨f.x f.mid,f.denom⟩ &&
  same e.core.moment.y ⟨scale4 f + 1000^4 * s.moment,1000^4 * scale4 f⟩

theorem checked {f : Field} {p : Block} {s : Totals} {e : Receipt}
    (hp : totals f p = s) (he : finish e f s) : Summary e (field f p) := by
  apply verified_summary
  subst s
  simp only [verified,recompute,momentFraction,same_residual,same_moment]
  exact he

end LocalEdit.Blocks
