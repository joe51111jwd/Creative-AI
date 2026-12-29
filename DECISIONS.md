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
