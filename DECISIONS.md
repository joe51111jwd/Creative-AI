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
