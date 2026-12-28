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

### D-002: Preserve the elasticity study as a standalone reference
- Date: 2026-12-28
- Status: Accepted
- Decided by: Codex for T-006
- Context: The study has its own Python dependencies, Lean pins and reproducible data.
- Decision: Keep the distribution intact in `elasticity/`. Link it from the root and place the optional standalone example in `examples/`.
- Why: The checks use relative paths and exact file hashes. Keeping the project together preserves those checks.
- Alternatives rejected: Installing its tooling at the repository root would impose a stack on the draft project.
- Consequences: Run study commands inside `elasticity/`. The repository needs no new service, secret or production dependency.

### D-003: Keep proof exports on a dedicated Git branch
- Date: 2026-12-28
- Status: Accepted
- Decided by: Codex for T-006
- Context: The optional archive is 163,676,188 bytes. A single file would exceed GitHub's regular Git file limit. The release upload host returned HTTP 403.
- Decision: Store four consecutive parts, their hashes and the Lean ZIP on `codex/elasticity-proof-data`. Pin the download links to [the data commit](https://github.com/joe51111jwd/Creative-AI/tree/bead22e1d49c1fb5922e82e8af0df7729f6b8c8e).
- Why: Readers can reconstruct the original file with standard tools. Source review and single-branch study checkouts can omit the exports.
- Alternatives rejected: A third-party file host would add an external dependency and a separate access policy.
- Consequences: Retain this branch separately. A regular clone of all branches will download the data as well. The snapshot README explains how to reassemble, check and replay the proof terms.
