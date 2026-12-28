# Finite optimization and interacting deletions

## Two equal minima

On the \(5\times3\times2\) beam, one tetrahedron is removed from each of cubes \(0,5,12,29\). All indices start at zero. [The second assembler](family_check.py) solved each of the 1,296 full systems over the rationals. Every field had zero free-row residual. The four outputs agreed with the archive.

| Local choices in the four cubes | Rank | Compliance, approximately |
|:--|:--|--:|
| \((3,0,4,2)\), \((5,0,4,2)\) | tied first | 0.676709040779506 |
| \((4,0,4,2)\) | third | 0.676783469665114 |
| all 1,293 others | fourth or later | at least 0.677079702016457 |

The tie is structural. The cube origins are \((0,0,0),(0,2,1),(2,0,0),(4,2,1)\). They share no vertices. In each cube touching the clamp, choices 3 and 5 follow the paths \(y,z,x\) and \(z,y,x\). Three vertices are held and the fourth is the same free corner 111 in local coordinates. Only the \(x\)-derivative of the displacement survives, with identical coefficients. The removed free stiffness and stress operators coincide. [Direct grouping](family.json) gives 576 singleton, 288 double and 36 quadruple classes, hence 900 distinct free stiffness operators. This load also gives exactly 900 distinct compliances.

## What two trial fields certify

[The ranking check](optimizer.py) reads [RankData](../LocalEdit/RankData.lean) and [ShortData](../LocalEdit/ShortData.lean) independently of their generators. It verifies the physical load, cell list, numbering, both minimizing equilibria, the third-place equilibrium and an equilibrium on the mean of two stiffness matrices. The three stored 180-component rational fields reproduce the independent solutions. The shared winning field satisfies both winning systems.

For a candidate \(d\), define \(L_d(v)=2 f^\top v-v^\top K_d v\). Positive definiteness and force equilibrium give \(L_d(v)\le C_d\). [The discovery check](discovery.py) constructs two common trials without any multi-hole solution. Let \(u\) be the intact displacement and \(u_j\) the displacement after deleting only tetrahedron \(j\), numbered globally by six times the cube index plus the local choice. For each selected cube, rank its six isolated deletions by compliance, keeping the earliest index for a tie. Choose the best in each cube. Among the four gaps from best to next distinct compliance, the smallest is in cube 0. Blend its best two responses equally.

\[
 v_0=\tfrac12(u_3+u_4)+u_{30}+u_{76}+u_{176}-3u .
\]

Round each component by \(\lfloor 2^{20}v+1/2\rfloor/2^{20}\) for scoring. The worst trial score comes from maximizing the cost of the retained elements in each cube, with ties broken by the smallest local ID. This changes the choice in cube 29 from 2 to 1. Try adding multiples of \(u_{175}-u_{176}\) to the unrounded \(v_0\). The five multiples \(0,1/4,1/2,3/4,1\) leave 218, 64, 5, 3 and 56 choices respectively at or below 0.6769 after taking the better of the two rounded trial scores. Thus choose \(v_1=v_0+3(u_{175}-u_{176})/4\). These steps are a proposal heuristic. The certificate only needs the resulting trial integers and their checked energies.

[The discovery record](discovery.json) matches both fields and all 50 table entries. [The independent audit](optimizer.json) compares all 2,592 trial scores against direct full-matrix evaluation. The lower bounds exceed 0.6769 for all 1,293 choices outside the top three. The third-place choice has a lower bound above 0.67674557. A separate five-block equilibrium certificate gives an upper bound below 0.67670936 on both minimizing candidates. For each of the two candidates, the test verifies the modified intact equation, four local corrections, all 180 assembled force rows and the complementary energy over all 176 surviving tetrahedra. Their upper bound therefore separates the two winners from all 1,294 nonwinners without needing any exact multi-hole solution. The separate exact fields provide the sharper ranking and a gap exceeding 0.00007 to the third-place choice.

**A single common direction cannot do this even with a different real scale per candidate.** Take \(a=(3,0,4,1)\), \(b=(3,1,4,2)\) and \(K_*=(K_a+K_b)/2\). The exact rational solution of \(K_*y=f\) gives

\[
 f^\top y \simeq 0.6756753118943506 < 0.676 < C_{\rm best}.
\]

For any direction \(v\), choose \(d\) from \(a,b\) with the larger \(v^\top K_d v\). For every real \(t\),

\[
 L_d(tv)\le 2t f^\top v-t^2 v^\top K_*v\le f^\top y .
\]

This excludes a one-direction virtual-work certificate for these two choices even at the lower target \(C_{\rm best}\). It leaves open arbitrary other certificate types. The [short optimality statement](../LocalEdit/Short.lean) and [sharper ranking and necessity statements](../LocalEdit/Optimum.lean) concern this precise discrete model. Interpreting the analytical energy as P1 elasticity and reconstructing the program inputs are separate checks. Existence for all 1,296 physical systems follows also from the face-rigidity argument in [the P1 audit](P1.md).

## Search with local lower bounds

The [one-site check](family_check.py) verifies 24 guaranteed lower bounds on removed work against exact evaluations on the anchor. For each of 1,555 prefixes it compares the computed floor to the corresponding exact line-search bound with the least removal still possible. It then checks all 279 actual cuts, their incumbent upper witnesses, the 1,119 skipped descendants and all 177 visited boxes. The only unresolved rival is the second minimizer.

[The interaction replay](pair_replay.py) reads the 24 trial vectors from the local response construction. It forms the complete inverse and the individual deletion matrices using the second assembler. It checks every individual and pair score, including 100 negative pair contributions among 216. The resulting 34 cuts cover 1,294 choices. Both visited leaves attain the exact minimum. Every one of the 1,555 prefix floors is bounded by the least exact trial score among its completions.

The same replay verifies all 6,144 archived cumulative intervals over 2,048 designs of the dispersed stream, using direct rational solutions for its 1,940 distinct models. All 64 intact returns agreed. [The record](pair_replay.json) includes median widths from the ledger and all three interaction steps. Those measurements concern these particular edit sequences.

## Arbitrary trial vectors and relaxation

Each active hole has a local stiffness \(D_i\), trial vector \(a_i\) and force \(w_i=D_i a_i\). The multiplication is essential. A changed trial needs a new force. Let \(W\) denote the assembled forces, \(K\) the intact stiffness, \(A\) the edited stiffness, \(F\) the load and two observation columns, and \(V=K^{-1}(F+W)\). For each raw update [the independent test](interaction_check.py) constructs

\[
 L=F^\top V+V^\top F -V^\top A V,\qquad
 E=F^\top A^{-1}F-L.
\]

It verifies \(E\succeq0\) and \(H-E\succeq0\) by exact principal minors, where \(H\) is reconstructed from the residual lifts using a different set of fixed rigid coordinates on each cube. It computes the centered stress moment element by element. Dyadic brackets for the fourth root and the energy radius test the raw stress endpoints before intersection. It also checks exact solution inclusion, binary64 conversion or justified overflow refusal, and equality of each returned box to the running intersection.

[The sweep](interactions.json) uses a \(2\times2\times2\) beam. It covers all 48 singles and 1,008 pairs in different cubes, 50 fully punctured selections including holes sharing the center vertex, and eight trial types on a dense selection for every tested relaxation. The types include zero, translated rigid fields, opposite fields, adjoint-only fields and magnitudes near \(2^{60}\) and \(2^{-160}\). The relaxation factors are \(0,1,-1,1/8,3/2,-7/4,1024,-4096,2^{200}\). Four adjacent cubes sharing the edge \(X=Z=1,\ 1\le Y\le2\) supply a second exhaustive family.

Across 2,403 distinct models, the test verified all 3,706 raw boxes and 3,706 intersections. In 288 runs the final raw compliance width exceeded one million times its initial value. Eight binary64 conversions correctly refused out-of-range endpoints. A divergent iteration can yield an uninformative bound even when every exact interval is valid. All 10,368 exact leaf scores and 12,440 distinct prefix and trial-type combinations respected their lower bounds.

## Reproduction

The first two scripts generate their own cases. The optimizer and interaction replays compare the archived family outputs against the independent digest in family.json. The final test generates a separate mesh and trial sequences.

~~~bash
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 PYTHONDONTWRITEBYTECODE=1
.venv/bin/python -m audit.family_check
.venv/bin/python -m audit.discovery
.venv/bin/python -m audit.optimizer
.venv/bin/python -m audit.pair_replay
.venv/bin/python -m audit.interaction_check
~~~
