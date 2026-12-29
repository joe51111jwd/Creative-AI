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

### Entry 004
- Date: 2026-12-28 20:30 America/New_York
- Agent: Claude Code
- Goal: make Talk CAD build the part while James talks, T-011
- What changed:
  - talk-cad/src/app.js: building on by default; `rough`, `words` and `fill` requests; words overtake picture work (`overtake`, `land`); Stop waits for the model (`catchUp`)
  - talk-cad/src/prompt.js: wording for those three requests
  - talk-cad/scripts/ask.mjs: two Claude processes kept ready, an answer ends when the text does, clear reasons for failure
  - talk-cad/scripts/serve.mjs: `/claude` tells the page whether Claude can be reached; refuses to reopen an older copy that is still running
  - talk-cad/src/kernel.js: a rounding on the last or first corner of a drawn outline was silently dropped. Fixed with tests.
  - talk-cad/test/live.test.js: new, the default path from Start to a saved recording
- Decisions (and why):
  - D-006, from James
- Problems:
  - working in the pictures still takes 10 to 40 s, up to about 50 s on the forked lever
  - thin walls and forked parts are still wrong (T-009)
- Evidence: `npm test` passed 65 of 65. Real Claude, simulated camera and voice, four sentences 5 s apart: first shape 2.6 s after the first words, each later sentence visible in about 2 to 5.5 s. Eight rendered parts, 2 runs each: 99.1% mean shape score with sizes spoken or a ruler, 87.0% with neither.
- Brief conflicts or change requests: none. The brief is still a draft and does not mention Talk CAD.
- Next step: T-008, once James has tried it on real parts

### Entry 005
- Date: 2026-12-28 19:12 PST
- Agent: Claude Code
- Goal: get Talk CAD ready for James to show it the stapler again himself, with nothing in the app that is only there for staplers. T-008
- What changed:
  - talk-cad/src/version.js, talk-cad/scripts/record-store.mjs, talk-cad/index.html: the header shows the version (the number of commits to talk-cad/) and when it was updated, and says when a newer one is out
  - talk-cad/src/mechanisms.js: the desk stapler entry is gone. Once a part has a name, only the name picks an entry
  - BOARD.md, CHECKLIST.md: T-012 to T-015
- Decisions (and why):
  - James asked that nothing be hardcoded. The stapler entry was added after his stapler recording, so it would have made his own replay look better than it is. Do not add it back, and do not add an entry for whatever he records next
  - without it, a stapler's "hinge" brought in the door hinge entry, hence the rule about names
- Problems:
  - the top arm stays solid when Claude rounds its lower corners (T-012)
- Evidence: 176 of 176 tests passed, the page tests with their 9 s limit raised to 40 s because this Mac was busy. Two moments of the stapler recording sent to Claude again, twice, without the entry: both gave a base, an arm on a hinge, a staple channel and a coil spring, and a solid arm
- Brief conflicts or change requests: none. The brief is still a draft and does not mention Talk CAD.
- Next step: James shows it the stapler, then another part

### Entry 006
- Date: 2026-12-28 19:12 PST
- Agent: Claude Code
- Goal: correct entry 005. T-008
- What changed: nothing in the code
- Problems:
  - entry 005 says the arm came out solid in both replays. It did in one. In the other Claude cut the hollow as a separate step, and the staple tray came out as a loose strip floating above the arm
  - the replay sends only the recorded requests, not the repair request the app sends after a problem, so the app itself may do better
- Next step: as in entry 005

### Entry 007
- Date: 2026-12-28 19:33 PST
- Agent: Claude Code
- Goal: turn James's second stapler recording into work for the board. T-008
- What changed:
  - BOARD.md, CHECKLIST.md: T-016 to T-024, each with what was seen in recording 20261228-191812 and how to tell it is fixed. C-008a and C-008b are done
- Decisions (and why):
  - James wants each piece made from its own pictures, several at the same time (T-019). It is his own idea for both quality and speed
  - fixes must help any object. Nothing is written for staplers
  - T-016, T-017, T-018 and T-021 come first: he will notice them at once, and T-019 and T-020 build on them
- Problems:
  - C-016a comes from reading the code. A page test for it was tried twice and timed out while this Mac was overloaded, so it still has to be shown
- Evidence: SUMMARY.md, events.ndjson, the models and the request pictures of that recording
- Brief conflicts or change requests: none. The brief is still a draft and does not mention Talk CAD.
- Next step: the factory builds these. James tests again when T-016, T-017, T-018 and T-021 are in, with cards #378 and #379 for the hinge slider
