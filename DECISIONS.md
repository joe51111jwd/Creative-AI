# DECISIONS

Lightweight decision log (ADR style). Add an entry when you choose a library, pattern, schema, or approach that someone could reasonably question later. Newest at the bottom. Do not rewrite old entries: supersede them with a new one.

A decision may never contradict the locked `PROJECT_BRIEF.md`. If it needs to, raise a change request in `BRIEF_CHANGES.md` instead.

## Template

```
### D-NNN: short title
- Date: YYYY-MM-DD
- Status: Proposed | Accepted | Superseded by D-NNN
- Decided by: agent or human name
- Context: what forced a choice
- Decision: what we chose
- Why: the reasons
- Alternatives rejected: and why
- Consequences: what gets easier, what gets harder, what to revisit
```

## Log

### D-001: Use the agent framework docs for session continuity
- Date: <!-- FILL -->
- Status: Accepted
- Decided by: James Camarota
- Context: AI agents lose context between sessions.
- Decision: Keep state in repo docs (HANDOFF, LEDGER, BOARD, CHECKLIST, PLAN) and a locked PROJECT_BRIEF.
- Why: Docs in git survive any tool or session. Locking the brief prevents drift.
- Alternatives rejected: relying on chat history or tool memory.
- Consequences: every session must update the docs. CI enforces it.

### D-004: Talk CAD records locally and sends nothing unless asked
- Date: 2026-12-28
- Status: Accepted
- Decided by: James
- Context: problems with the app could not be traced back to what caused them.
- Decision: every session is recorded to a folder on his computer. Building live with Claude is a switch, off by default.
- Why: he said "it doesn't need to be sent to Claude. Just have it record all of it".
- Alternatives rejected: recording inside the Claude artifact, which cannot write files or keep long video.
- Consequences: recordings can be large, about 150 MB a minute at 1080p60 (estimate). They are ignored by git and must not be committed.

### D-005: Shape before length
- Date: 2026-12-28
- Status: Accepted
- Decided by: James
- Context: the first version asked for measurements early.
- Decision: the prompt settles outline and features first, asks for unseen sides, and measures last.
- Why: he said "focus on the actual shape rather than the length". With the right shape, one measurement sets the scale.
- Alternatives rejected: a long feature checklist in the prompt. It was slower with no clear gain.
- Consequences: judge changes with the scale-free shape score in `talk-cad/scripts/shape-score.mjs`, over several runs, since runs differ by up to 11 points.

### D-006: Talk CAD builds live by default
- Date: 2026-12-28
- Status: Accepted. Supersedes the part of D-004 that says live building is off by default. The rest of D-004 stands.
- Decided by: James
- Context: with building off, he could not see how good or bad the model was until later.
- Decision: pressing Start builds and records together. "Only record, do not build" is a tick box.
- Why: he said "it should be making the part as I say it, so I can see how good or bad it is, not just recording it and then we go back and we make the CAD later."
- How: a rough stand-in first, each sentence acted on alone with one picture, and the slow work from pictures done alongside.
- Alternatives rejected: a faster model (haiku) for everything. It was no quicker to a first shape and scored 31 to 49% on three of four parts where sonnet scored 75 to 97%, one run each.
- Consequences: words and some pictures go to Claude through his own Claude Code sign-in and use his plan. Recordings are still not uploaded.

### D-007: Talk CAD is words and pictures in, a good model out, fast
- Date: 2026-12-28
- Status: Accepted
- Decided by: James
- Context: cards were spreading over many extras (notes on old recordings, reading aloud, more save buttons), while the model itself still came out wrong.
- Decision: the one thing that counts now is making a high-quality model from only what the person says and shows, very fast, so nobody needs a 3D modelling program. Other work comes later.
- Why: he said "the main point is that we're trying to be able to have it create stuff from just words and vision. Then we can work on more stuff later", and that there is something in "input to output really, really quickly".
- How: every new card has to make the model better, make it faster, or need less from the person. A fault that stops or spoils a session also counts. Order: T-027, T-021 and T-026 (understands what it is shown), T-017 and T-018 (the right shapes), T-019 (each piece at the same time), T-020 (does not get worse).
- Consequences: other ideas go in the backlog as P3 and are not built yet. Cards already in work are finished.

### D-008: Two ways to start, from words alone or from a real part
- Date: 2026-12-28
- Status: Accepted. Adds to D-007
- Decided by: James
- Context: Talk CAD could only be started with a camera, and everything Claude was told assumed a real part to copy.
- Decision: the start screen has "Talk to CAD", which needs no part and no camera, and "Model from video".
- Why: he said "there should be a mode where it should just be like talk in CAD, talk to CAD, where I don't have to show a part and it models it. I can make CAD from scratch, just by talking."
- How: the same page, tools and prompt for both. With words alone Claude designs the thing, picks sensible sizes itself, says which it picked, and asks only what changes the design.
- Consequences: a new feature has to work, or stay out of sight, in both. Nothing may ask for the camera when a part is made from words alone.

### D-009: Making the pieces side by side stays off
- Date: 2026-12-29
- Status: Accepted
- Decided by: Claude (T-019i), by the rule of C-019d
- Context: `byPiece()` in `talk-cad/src/app.js` was off by default until shown to be better and not slower. Measured on 4 things, 3 runs each way, all 24 finished: commit 84f7e51, sonnet at low effort.
- Measured, as the mean of 3 runs. Spread is the highest score minus the lowest:

| Thing | Way | Shape score | Spread | Kernel errors | Every piece made (s) | Finished model (s) |
|---|---|---|---|---|---|---|
| shape-pebble-case | off | 62.7 | 1.9 | 0 | 190 | 257 |
| shape-pebble-case | on | 50.8 | 11.7 | 0 | 270 | 376 |
| shape-hinged-box | off | 82.4 | 5.1 | 0 | 63 | 85 |
| shape-hinged-box | on | 73.4 | 38.0 | 0 | 62 | 87 |
| 20261228-173736 | off | 79.7 | 9 | 0 | 301 | 422 |
| 20261228-173736 | on | 77.0 | 11 | 0 | 340 | 466 |
| 20261228-191812 | off | 82.7 | 1 | 0 | 192 | 258 |
| 20261228-191812 | on | 75.3 | 6 | 0 | 299 | 369 |
| Mean of the four | off | 76.9 | | 0 | 187 | 256 |
| Mean of the four | on | 69.1 | | 0 | 243 | 324 |

- Each run, 1 / 2 / 3:

| Thing | Way | Shape score | Every piece made (s) | Finished model (s) |
|---|---|---|---|---|
| shape-pebble-case | off | 61.6 / 63.5 / 62.9 | 270 / 100 / 199 | 366 / 137 / 268 |
| shape-pebble-case | on | 54.4 / 43.1 / 54.8 | 248 / 326 / 235 | 401 / 397 / 330 |
| shape-hinged-box | off | 79.9 / 85.0 / 82.4 | 62 / 69 / 59 | 81 / 95 / 79 |
| shape-hinged-box | on | 49.2 / 83.7 / 87.2 | 70 / 58 / 58 | 99 / 87 / 76 |
| 20261228-173736 | off | 82 / 74 / 83 | 320 / 321 / 262 | 454 / 423 / 388 |
| 20261228-173736 | on | 76 / 83 / 72 | 234 / 447 / 339 | 341 / 552 / 504 |
| 20261228-191812 | off | 82 / 83 / 83 | 235 / 160 / 182 | 309 / 217 / 249 |
| 20261228-191812 | on | 72 / 78 / 76 | 291 / 371 / 234 | 326 / 450 / 330 |

- Decision: off by default. `talk-cad-pieces` = true still switches it on in one browser.
- Why: the rule asks for a higher mean, nothing worse by more than the runs differ, and a finished model that is not later. With it on, the mean is 7.7 lower. shape-pebble-case is 11.9 worse at a spread of 11.7, and 20261228-191812 is 7.4 worse at a spread of 6. The finished model is later for 4 of 4 things, by 2 to 119 s.
- How to read it: the scores of the first two things are from `eval.mjs`, those of the recordings from `outline-score.mjs` with one traced answer for both. Kernel errors are those left in the finished model. The times are on the clock of a busy computer, so small differences in them say little.
- Consequences: measure again, the same way, after a change to how pieces are made. `eval.mjs` ends a run after 300 s without `--pieces` and after 600 s with it, so on a busy computer use `--child <run>`, which has no such limit.

### D-010: Better than the best AI CAD tool, first by working, then by speed
- Date: 2026-12-29
- Status: Accepted
- Decided by: James
- Context: Talk CAD made a 5-axis robot arm with the right joints, but out of flat plates and with pieces that hang in the air. Adam (adam.new) makes complete machines, in minutes.
- Decision: Talk CAD has to become better than Adam, above all where Adam struggles and at mechanism design. Quality comes first, then speed.
- Why: he said "find what it struggles on and beat it. Also beat it at its own game with mechanism design, everything. Make it work first, then work on speed."
- How: where two cards compete, the one that makes models right goes before the one that makes them faster. This changes the order in D-007, not its goal. Speed work that has begun is finished. T-044 counts as both, as it brings a right shape that is already there onto the screen.
- How it is measured: by machines that work when they are moved (calculated: ratios, strokes, no collisions, nothing floating), on many unlike machines, with some kept apart that nobody tunes on. Never by one test object.
- Consequences: a plan with tasks follows, once the measurements under way are in. No model is trained on James's Mac before he has said yes to that training.

### D-011: Strong machines: shapes that follow the load, and an order to put them together
- Date: 2026-12-29
- Status: Accepted
- Decided by: James
- Context: the robot arm from one sentence now has real motors, hollow links and no collisions, but it looks plain and nobody has worked out whether it is strong.
- Decision: machines from Talk CAD should be as strong as they look. Links and brackets can be grown from the load they carry, robot arms can be built like industrial ones, and every machine can be put together in a known order. Complex mechanisms, several in one machine, stay as important as before.
- Why: he said "Look at industrial robot arms: they're very strong, and they kind of have that different look to them", "organic shape generation for optimizing for certain structure measures" and "working also on the assembly and the putting together, and those complex mechanisms as well, is very important."
- How it is measured: by calculation. A grown part has to bend less than a plain one of the same weight, solved on the finished shape. An order of assembly has to be free of collisions at every step, with room for the screwdriver.
- Consequences: T-046 (sculpted shapes) is the ground this stands on. T-047 brings ball joints and heavy-duty parts. Prototypes for growing shapes, for the order of assembly, for the look of industrial arms and for joining several mechanisms are being made outside the factory. They come as tasks with a branch and numbers, so no cards for those before that.
