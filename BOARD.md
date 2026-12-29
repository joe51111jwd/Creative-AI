# BOARD

Kanban board. The work queue for every agent.

**Card format (one line each)**

`- T-NNN | P0-P3 | owner | CHECKLIST ref | title (milestone)`

- **ID:** `T-NNN`, never reused.
- **Priority:** P0 drop everything, P1 must have for the milestone, P2 should have, P3 nice to have.
- **Owner:** agent or person name, or `unassigned`.
- **CHECKLIST ref:** the task checklist in `CHECKLIST.md` (for example `CHECKLIST.md#t-001`) or item IDs (`C-001..C-004`).
- **Milestone:** the `PLAN.md` milestone it belongs to (`M1`).

**Rules**
1. Take the **top card in Next**. Move it to In Progress and set yourself as owner before you start.
2. Never work on something that is not on the board. Add a card (and a checklist item) first.
3. Every card must trace to a milestone in `PLAN.md`. If it cannot, it is scope creep: park it in Backlog and tell the user.
4. Blocked cards get a reason and what unblocks them on an indented line below. If the blocker is a question for James in `CHAT.md`, include the message id.
5. Done cards get the commit or PR reference. Do not move a card to Done until the definition of done in `CHECKLIST.md` is met.
6. Keep Next ordered by priority, then by dependency. Limit Next to about 5 cards and In Progress to one per agent.
7. Never delete cards. Done cards stay, so the history survives. Archive to `LEDGER.md` if the list gets long.

## Backlog
<!-- Ideas and later work. Not yet committed. -->
Talk CAD, from James (D-007 in `DECISIONS.md`): only what makes the model better or faster from words and pictures alone, or fixes a fault that spoils a session. Everything else waits.

- T-048 | P0 | unassigned | CHECKLIST.md#t-048 | Talk CAD: tell Claude how pieces move for every machine, not only when a listed word is said, and let it write its own building note when we have none (no milestone yet, needs the brief)
- T-047 | P1 | unassigned | CHECKLIST.md#t-047 | Talk CAD: real ball joints, and the reducers, large bearings and motors that make an industrial arm strong (no milestone yet, needs the brief)
- T-046 | P0 | unassigned | CHECKLIST.md#t-046 | Talk CAD: two new steps for sculpted shapes, "sheet" and "flow", from the working prototype on branch try/shapes (no milestone yet, needs the brief)
- T-044 | P0 | unassigned | CHECKLIST.md#t-044 | Talk CAD: put a finished picture answer into the model at once, also while the person keeps talking (no milestone yet, needs the brief)
- T-045 | P1 | unassigned | CHECKLIST.md#t-045 | Talk CAD: start with an empty page, and let a dragged piece follow the hand (no milestone yet, needs the brief)
- T-043 | P0 | unassigned | CHECKLIST.md#t-043 | Talk CAD: ask the full question for each sentence by itself and side by side, so that they no longer pile up (no milestone yet, needs the brief)
- T-042 | P0 | unassigned | CHECKLIST.md#t-042 | Talk CAD: ask the quick question the moment a sentence ends, and keep lettering out of the room for moving pieces (no milestone yet, needs the brief)
- T-040 | P0 | unassigned | CHECKLIST.md#t-040 | Talk CAD: show something on the model within a few seconds of every sentence (no milestone yet, needs the brief)
- T-035 | P0 | unassigned | CHECKLIST.md#t-035 | Talk CAD: pieces that move each other, with rods, linkages, gears and slots (no milestone yet, needs the brief)
- T-036 | P0 | unassigned | CHECKLIST.md#t-036 | Talk CAD: play how it works, with one button or by voice (no milestone yet, needs the brief)
- T-037 | P1 | unassigned | CHECKLIST.md#t-037 | Talk CAD: learn how it moves by watching the person move it (no milestone yet, needs the brief)
- T-038 | P1 | unassigned | CHECKLIST.md#t-038 | Talk CAD: springs that stretch, and pieces that stop where they touch (no milestone yet, needs the brief)
- T-039 | P2 | unassigned | CHECKLIST.md#t-039 | Talk CAD: save the movement as a film and as a 3D file that moves (no milestone yet, needs the brief)
- T-034 | P1 | unassigned | CHECKLIST.md#t-034 | Talk CAD: a slower, stronger look at the whole model in the background, once the sides are in (no milestone yet, needs the brief)
- T-032 | P0 | unassigned | CHECKLIST.md#t-032 | Talk CAD: send the best pictures, cut to the part and brightened (no milestone yet, needs the brief)
- T-041 | P1 | unassigned | CHECKLIST.md#t-041 | Talk CAD: a piece that is lifted off is cut out of the pictures, which made the blind bottle worse (no milestone yet, needs the brief)
- T-033 | P0 | unassigned | CHECKLIST.md#t-033 | Talk CAD: practise on the recorded staplers and keep only what scores better (no milestone yet, needs the brief)
- T-029 | P1 | unassigned | CHECKLIST.md#t-029 | Talk CAD: organic shapes, rounded all over and hollow (no milestone yet, needs the brief)
- T-030 | P1 | unassigned | CHECKLIST.md#t-030 | Talk CAD: things made of several pieces, that the person can take apart and move (no milestone yet, needs the brief)
- T-031 | P1 | unassigned | CHECKLIST.md#t-031 | Talk CAD: test organic things and things of several pieces, with a score (no milestone yet, needs the brief)
- T-008 | P1 | unassigned | CHECKLIST.md#t-008 | Talk CAD: fix what the first real recordings show (no milestone yet, needs the brief)
- T-009 | P2 | unassigned | CHECKLIST.md#t-009 | Talk CAD: thin walls, post heights and forked parts come out wrong (no milestone yet, needs the brief)
- T-010 | P3 | unassigned | CHECKLIST.md#t-010 | Talk CAD: split `src/app.js`, about 1,050 lines against the 300 line rule (no milestone yet, needs the brief)
- T-012 | P1 | unassigned | CHECKLIST.md#t-012 | Talk CAD: hollow a body whose outline has a rounded corner on the open side (no milestone yet, needs the brief)
- T-013 | P2 | unassigned | CHECKLIST.md#t-013 | Talk CAD: notice when a part inside pokes out through the body around it (no milestone yet, needs the brief)
- T-014 | P3 | unassigned | CHECKLIST.md#t-014 | Talk CAD: a recording keeps the model after every answer, not only the last one per request number (no milestone yet, needs the brief)
- T-015 | P3 | unassigned | CHECKLIST.md#t-015 | Talk CAD: `npm test` runs the page tests on a fresh copy (no milestone yet, needs the brief)
- T-016 | P1 | unassigned | CHECKLIST.md#t-016 | Talk CAD: after Stop, save once, say so, and keep the model moving meanwhile (no milestone yet, needs the brief)
- T-017 | P1 | unassigned | CHECKLIST.md#t-017 | Talk CAD: draw smooth curves in an outline, not straight lines with rounded corners (no milestone yet, needs the brief)
- T-018 | P1 | unassigned | CHECKLIST.md#t-018 | Talk CAD: make a hollow body hollow from the start, and put what is inside it inside (no milestone yet, needs the brief)
- T-019 | P1 | unassigned | CHECKLIST.md#t-019 | Talk CAD: make each piece from its own pictures, several at the same time (no milestone yet, needs the brief)
- T-020 | P1 | unassigned | CHECKLIST.md#t-020 | Talk CAD: the model must not get worse as the session goes on (no milestone yet, needs the brief)
- T-021 | P1 | unassigned | CHECKLIST.md#t-021 | Talk CAD: send Claude the picture that goes with the words, and the newest sides first (no milestone yet, needs the brief)
- T-022 | P2 | unassigned | CHECKLIST.md#t-022 | Talk CAD: do not model what the person says about the app (no milestone yet, needs the brief)
- T-023 | P2 | unassigned | CHECKLIST.md#t-023 | Talk CAD: light the part with the screen, like a ring light (no milestone yet, needs the brief)
- T-024 | P2 | unassigned | CHECKLIST.md#t-024 | Talk CAD: pieces that come apart in the hand move apart in the model (no milestone yet, needs the brief)
- T-025 | P2 | unassigned | CHECKLIST.md#t-025 | Talk CAD: make the last page test in T-025 independent of the test film (no milestone yet, needs the brief)
- T-028 | P0 | unassigned | CHECKLIST.md#t-028 | Talk CAD: a change shows at once, the check for parts that stick out runs after it (no milestone yet, needs the brief)
- T-027 | P0 | unassigned | CHECKLIST.md#t-027 | Talk CAD: showing a side is enough, without saying which one it is (no milestone yet, needs the brief)
- T-026 | P1 | unassigned | CHECKLIST.md#t-026 | Talk CAD: take pictures all the time and keep the best ones (no milestone yet, needs the brief)
- T-005 | P3 | unassigned | CHECKLIST.md#t-005 | Example backlog card, delete when real cards exist (M2)

## Next
<!-- Ready to start, ordered. Top card is picked first. -->
- T-001 | P1 | unassigned | CHECKLIST.md#t-001 | Complete project setup checklist (M0)
- T-002 | P1 | unassigned | CHECKLIST.md#t-002 | <!-- FILL: first feature card --> (M1)

## In Progress
<!-- One card per agent. -->

## Blocked
<!-- Format:
- T-0NN | P1 | owner | ref | title (M1)
  - Blocked by: reason. Unblocks when: condition.
-->

## Done
<!-- Format:
- T-0NN | P1 | owner | ref | title (M1) | PR #12 or commit abc1234, YYYY-MM-DD
-->
- T-011 | P1 | Claude Code | CHECKLIST.md#t-011 | Talk CAD: build the part live as James talks, by default (M0) | commit 0ebaa3a, 2026-12-28
- T-007 | P1 | Claude Code | CHECKLIST.md#t-007 | Move Talk CAD here with its history, at James's request (M0) | commit eed3e19, 2026-12-28
