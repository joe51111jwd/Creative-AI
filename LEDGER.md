# LEDGER

Append-only session log. This is the project's memory.

**Rules**
- Add a new entry at the **bottom** at the end of every session. Newest last.
- Never edit, reorder, or delete an old entry. If an old entry was wrong, add a new entry that corrects it and references the old one by number.
- One entry per session. Be specific: file paths, command names, error messages. No vague summaries.
- Never put secrets or real personal data here.

## Entry template (copy this, do not edit this block)

```
### Entry NNN
- Date: YYYY-MM-DD HH:MM TZ
- Agent: tool and name (for example "Claude Code", "Cursor agent", "Codex")
- Goal: one line, plus board card IDs
- What changed:
  - path/to/file: what and why
- Decisions (and why):
  - decision, reason, alternatives rejected (also add to DECISIONS.md if lasting)
- Problems:
  - what went wrong, what you tried, current state (or "none")
- Brief conflicts or change requests: none, or reference to BRIEF_CHANGES.md item
- Next step: the single most useful thing the next session should do
```

## Entries

### Entry 001
- Date: <!-- FILL -->
- Agent: <!-- FILL -->
- Goal: Bootstrap agent framework
- What changed:
  - Framework docs added (AGENTS.md, HANDOFF.md, LEDGER.md, CHECKLIST.md, RULES.md, BOARD.md, PLAN.md, PROJECT_BRIEF.md, DECISIONS.md, BRIEF_CHANGES.md, CHAT.md).
- Decisions (and why):
  - none yet
- Problems:
  - none
- Brief conflicts or change requests: none
- Next step: run the first-run bootstrap in AGENTS.md and lock the brief with the user.

### Entry 003
- Date: 2026-12-28 19:45 America/New_York
- Agent: Claude Code
- Goal: move Talk CAD here from the private `TEMP` repo, T-007. Number 002 is used on `codex/elasticity-reanalysis`.
- What changed:
  - talk-cad/: the whole app, with its 4 commits
  - docs/conversations/2026-12-28-claude-code-talk-cad.md: what James asked for and why
  - BOARD, CHECKLIST, DECISIONS, HANDOFF, CONVERSATIONS, README: updated to match
- Decisions (and why):
  - D-004 and D-005, both from James
  - other `TEMP` projects were not copied, because this repo is public and some hold private business notes
- Problems:
  - never run on a Mac or with a real camera, voice or part
  - `HANDOFF.md`, `BOARD.md` and other logs also change in PR #1, so whichever merges second needs a small text merge
- Evidence: from a clean clone, `./start.command` was ready in 2 s and `npm test` passed 58 of 58
- Brief conflicts or change requests: none. The brief is still a draft and does not mention Talk CAD.
- Next step: T-008, once James has made recordings
