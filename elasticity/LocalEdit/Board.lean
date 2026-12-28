module

public import LocalEdit.Broken

/-!
Each leaf of this extra grouping names one stress sample as well as
the corresponding seven energy squares. The definitionally checked
identity body_eq ties it to exactly the same model as the optimizer.
-/
@[expose] public section
namespace LocalEdit.Beam.Broken
open Trial Witness

namespace Part

def cube (c skip : ℕ) : Part :=
  let t := fun k : Fin 6 => if k.val = skip then empty else piece c k
  join (join (join (t 0) (t 1)) (join (t 2) (t 3))) (join (t 4) (t 5))

def four (i j k l : ℕ) :=
  join (join (cube i 6) (cube j 6)) (join (cube k 6) (cube l 6))

def common : Part :=
  join (join (join (four 1 2 3 4) (four 6 7 8 9)) (join (cube 10 6) (cube 11 6)))
    (join (join (four 13 14 15 16) (four 17 18 19 20))
      (join (four 21 22 23 24) (four 25 26 27 28)))

def geometry (d : Choice) : Part :=
  join common (join (join (cube 0 d.1.val) (cube 5 d.2.1.val))
    (join (cube 12 d.2.2.1.val) (cube 29 d.2.2.2.val)))

theorem cube_body (c k : ℕ) : (cube c k).body = Beam.cube c k := by
  simp only [cube,body,Beam.cube]
  simp only [apply_ite body,body]

theorem common_body : common.body = Beam.common := rfl

theorem body_eq (d : Choice) : (geometry d).body = model d := by
  simp only [geometry,model,body,common_body,cube_body]

def list : Part → List (ℕ × Fin 6)
  | .empty => []
  | .piece c k => [(c,k)]
  | .join a b => a.list ++ b.list

end Part

def board := Part.geometry winner₁

theorem sample_count : board.list.length = 176 := by decide +kernel

/-- The three force vectors use the physical stiffness multiplier 60.
The probes are z on node (5,0,0) and y on node (2,3,0). -/
def tip : Sparse := [(146,60)]
def middle : Sparse := [(64,60)]

structure Field where
  x : Z
  y : Y

def Lower (p : Part) (d : ℤ) (f g : Sparse) (a b : Field) :=
  d*(dot a.x g + dot b.x f) - p.intWork (shared a.x) (shared b.x)

def Upper (p : Part) (a b : Field) := p.intWork a.y b.y

def Gap (p : Part) (d : ℤ) (f : Sparse) (a : Field) :=
  Upper p a a - Lower p d f f a a

def fieldSum (a : Field) : Y := fun c i => a.x i + a.y c i

end LocalEdit.Beam.Broken
