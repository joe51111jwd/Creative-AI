module

public import LocalEdit.Witness
public meta import Lean.Elab.Term
public meta import Lean.ToExpr

/-!
Fast input notation for sparse integer witnesses. This elaborator produces
only data expressions. All the proofs use the kernel on those expressions.
-/
public meta section
namespace LocalEdit.Input

open Lean Elab Term

private def integer (s : String) : TermElabM Int := do
  let some n := s.toInt? | throwError "integer expected: {s}"
  return n

private def natural (s : String) : TermElabM Nat := do
  let some n := s.toNat? | throwError "natural expected: {s}"
  return n

private def sparseRow (s : String) : TermElabM Expr := do
  if s == "" then return toExpr ([] : List (Nat × Int))
  let xs ← (s.splitOn " ").mapM fun pair => do
    let [j, v] := pair.splitOn "," | throwError "invalid column and weight"
    return (← natural j, ← integer v)
  return toExpr xs

private def listExpr (ty : Name) (items : List Expr) : Expr :=
  let nil := mkApp (mkConst ``List.nil [.zero]) (mkConst ty)
  let cons := mkApp (mkConst ``List.cons [.zero]) (mkConst ty)
  items.foldr (fun e t => mkApp2 cons e t) nil

elab "equations% " s:str : term => do
  let xs ← (s.getString.splitOn ";").mapM fun row => do
    let [i, f, a] := row.splitOn "|" | throwError "invalid equilibrium record"
    return mkApp3 (mkConst ``Witness.Equation.mk) (toExpr (← natural i))
      (← sparseRow a) (toExpr (← integer f))
  return listExpr ``Witness.Equation xs

elab "stresses% " s:str : term => do
  let xs ← (s.getString.splitOn ";").mapM fun rows => do
    let ops ← (rows.splitOn "|").mapM sparseRow
    unless ops.length == 6 do throwError "six stress components expected"
    return mkAppN (mkConst ``Witness.Stress.mk) ops.toArray
  return listExpr ``Witness.Stress xs

private def branch (bound : Nat) (left right : Expr) : Expr :=
  mkApp4 (mkConst ``cond [.succ .zero]) (mkConst ``Int)
    (mkApp2 (mkConst ``Nat.ble) (mkBVar 0) (toExpr bound)) left right

private partial def lookupTree (start : Nat) (xs : List Int) : Expr :=
  match xs with
  | [] => toExpr (0 : Int)
  | [v] => toExpr v
  | _ =>
    let k := xs.length/2
    branch (start+k-1) (lookupTree start (xs.take k)) (lookupTree (start+k) (xs.drop k))

elab "nodal% " s:str : term => do
  let xs ← (s.getString.splitOn " ").mapM integer
  let data := branch (xs.length-1) (lookupTree 0 xs) (toExpr (0 : Int))
  return mkLambda `i .default (mkConst ``Nat) data

end LocalEdit.Input

