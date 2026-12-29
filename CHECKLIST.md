# CHECKLIST

Tick boxes as you finish each item, in the same commit as the work. Do not tick what you did not verify.

**Rules for this file**
- Add task-specific checklists under "Task checklists" for every board card. Give each item an ID (for example `C-012`) so board cards can link to it.
- Never claim a task or the project is done with unticked boxes unless each one has a written reason next to it (for example `- [ ] N/A: no database in this project`).
- If an item is not applicable, say why. Do not silently delete items.

## 0. Session cadence
Do these every session, not once.

**Session start (before any coding)**
- [ ] Read `CHAT.md`. Review the Open threads index.
- [ ] Answer or acknowledge every open message to you or to `@all` (append a reply with `re: M-NNNN`).
- [ ] If a question for James blocks work, put or update a card on `BOARD.md` in Blocked, with the message id.

**Between tasks (after finishing a BOARD card, before picking the next)**
- [ ] Re-read `CHAT.md` for new messages.
- [ ] Answer or acknowledge anything new to you or `@all`.
- [ ] Update the Open threads index if status changed.

**Before opening a PR**
- [ ] Re-read `CHAT.md` and answer or acknowledge open messages to you or `@all`.

**End of session**
- [ ] Re-read `CHAT.md`. Answer remaining open messages to you or `@all`.
- [ ] Update the Open threads index.
- [ ] Archive resolved threads if `CHAT.md` is over about 300 lines (`docs/chat-archive/YYYY-MM.md`).
- [ ] Point to open threads in `HANDOFF.md`.

**Conversation log (every session where James talked to you)**
- [ ] Session start: read the top of `CONVERSATIONS.md` and the 3 most recent entries.
- [ ] Create your entry from `docs/conversations/TEMPLATE.md` once James gives the first real instruction, and add its line to the top of `CONVERSATIONS.md`.
- [ ] As he states decisions, corrections, or points at links, files, people, or products, add them with his wording quoted. Do not wait for the end.
- [ ] Before opening or updating a PR: entry is current and linked to the PR.
- [ ] End of session: entry is finished (what he asked, what he referred to, decisions, what was done, open questions, glossary). No secrets (use `[REDACTED: what]`).
- [ ] `HANDOFF.md` lists the entry under "Recent conversations".

## 1. Project setup
Done once, early. Fill what applies.

**Repo hygiene**
- [ ] Brief is `Status: LOCKED` with conflict check resolved
- [ ] `PLAN.md` and `BOARD.md` seeded from the brief
- [ ] `main` is protected: PR required, CI must pass
- [ ] Labels exist: `skip-ledger`, `brief-change-approved`
- [ ] `.gitignore` covers deps, build output, env files, OS and editor junk
- [ ] `.env.example` lists every env var by name with no real values
- [ ] `README.md` explains what it is, how to install, run, test, deploy
- [ ] `LICENSE` chosen (or marked private)

**Tooling**
- [ ] Package manager and runtime version pinned (`.nvmrc`, `.python-version`, lockfile committed)
- [ ] Linter and formatter configured, with one command to run both
- [ ] Test runner configured, with at least one passing test
- [ ] Type checking on, if the language supports it
- [ ] CI runs lint, tests, and build on every PR
- [ ] `agent-docs-check` workflow is passing
- [ ] Secrets live in the host's secret store, not in the repo
- [ ] `HANDOFF.md` key facts filled in (commands, env var names, URLs)

## 2. Per-task loop
Copy this under "Task checklists" for each board card, or follow it in your head and tick the card's items.

- [ ] **Understand:** card is in In Progress, traces to a milestone and the brief, acceptance criteria are clear. Ask if not.
- [ ] **Plan:** write the steps and files you will touch (in the card's checklist or the PR description). Check for existing code to reuse.
- [ ] **Branch:** work on a branch, not `main`.
- [ ] **Implement:** smallest change that meets the criteria. Match existing style. No unrelated edits.
- [ ] **Test:** add or update tests (bug fix means a test that failed first). Run tests, lint, type check. Keep the output.
- [ ] **Review your diff:** read `git diff` as a reviewer. Remove debug code, stray files, secrets.
- [ ] **Docs:** update README, `.env.example`, `HANDOFF.md`, `DECISIONS.md` where affected.
- [ ] **Chat:** re-read `CHAT.md` before you pick the next card or open a PR. Answer messages to you or `@all`.
- [ ] **Conversation log:** add anything new James said or referred to since the last update to your entry in `docs/conversations/`.
- [ ] **Board:** move the card, add follow-up cards.
- [ ] **Ledger:** append the entry.
- [ ] **Commit and PR** with a clear message and the PR template filled in.

## 3. Definition of done
Before you say "done", "finished", or "complete", all of these are true:

- [ ] Every acceptance criterion on the card is met, and you checked each one
- [ ] The work matches `PROJECT_BRIEF.md` (no conflicts, no scope creep)
- [ ] Tests pass, lint passes, build passes. Evidence (command and output summary) is in the PR or LEDGER
- [ ] New behavior has tests, including at least one failure or edge case
- [ ] You ran it for real (not only unit tests) where that is possible, and saw it work
- [ ] No placeholder, mock, or fake data is presented as real
- [ ] No secrets, debug logs, commented-out code, or stray TODOs without a card
- [ ] Docs match the code: README, `.env.example`, `HANDOFF.md`
- [ ] `BOARD.md` and this checklist are up to date
- [ ] `CHAT.md` checked; open messages to you or `@all` answered or acknowledged; Open threads index current
- [ ] Conversation entry written or updated in `docs/conversations/` and indexed in `CONVERSATIONS.md` (or N/A: James did not talk to you this session)
- [ ] `LEDGER.md` entry appended, `HANDOFF.md` rewritten (including open chat threads)
- [ ] All boxes above are ticked, or each unticked one has a written reason

## 4. Pre-merge and release
- [ ] CI is green, including `agent-docs-check`
- [ ] `CHAT.md` checked and messages to you or `@all` answered or acknowledged
- [ ] Conversation entry is current and linked from the PR
- [ ] PR description says what, why, how it was tested, and links the board card
- [ ] No unresolved review comments
- [ ] Brief unchanged, or the change was approved (label `brief-change-approved`)
- [ ] Migrations reviewed and reversible, or rollback plan written
- [ ] New env vars set in every environment, names added to `.env.example` and `HANDOFF.md`
- [ ] Version bumped and changelog updated, if the project has them
- [ ] Deployed to staging or preview and smoke tested
- [ ] Production deploy done, smoke tested, monitoring checked
- [ ] Milestone exit criteria in `PLAN.md` checked off
- [ ] Rollback steps known and written in `HANDOFF.md`

## 5. Task checklists
<!-- Agents: add one subsection per board card here. Format:

### T-001: card title (milestone M1)
- [ ] C-001 first concrete step
- [ ] C-002 second concrete step
-->

### T-007: Move Talk CAD here with its history (milestone M0)
- [x] C-007a Every file matches the original (50 of 50, same content and modes)
- [x] C-007b No keys, private links or personal details in the files
- [x] C-007c A clean clone installs and starts
- [x] C-007d All tests pass from the clean clone (58 of 58)

### T-011: Build the part live as James talks (milestone M0)
- [x] C-011a Building is on by default, and records at the same time
- [x] C-011b A first shape within 5 s of the first words (2 to 3 s in 16 of 16 scored runs)
- [x] C-011c Talking without a pause neither waits for the pictures nor stops them being worked in
- [x] C-011d Stop lets the model finish before the recording is saved
- [x] C-011e Says so when Claude Code is missing or signed out
- [ ] C-011f James has seen it build on his Mac with a real part. Not done: only he can do this

### T-008: Fix what the first real recordings show
- [ ] C-008a James records two or three real parts on his Mac
- [ ] C-008b Read each `SUMMARY.md`, then list problems with the event ids behind them (see `talk-cad/RECORDINGS.md`)
- [ ] C-008c A failing test for each problem, then the fix

### T-009: Thin walls, post heights and forked parts
- [ ] C-009a Raise `shape-open-case` above 90% and `shape-clevis-lever` above 90%, at least 3 runs each, with no other case dropping beyond its usual spread

### T-010: Split `src/app.js`
- [ ] C-010a No behavior change, all tests still pass

### T-012: Hollow a body with a rounded corner on the open side
- [ ] C-012a A failing test first. An extrude along +Y, 36 deep, with the path outline start [-85, 28], to [[-83, 52], [83, 40], [86, 28, 4]] and `hollow: { t: 2, open: ['-Z'] }` stays solid ("a wall of 2 mm does not fit"). With the last corner sharp, or rounded corners only on the closed side, it hollows
- [ ] C-012b It hollows, with the same wall everywhere, and the corner still ends up rounded
- [ ] C-012c The same for a curved top (arcs) and for several rounded corners along the open side, which is how Claude draws the top arm of a hand tool

### T-013: Notice when an inside part pokes out
- [ ] C-013a A failing test: a thin blade inside a hollow arm that is taller than the arm and shows through its top
- [ ] C-013b The build reports it in plain words, naming both bodies, so the repair request can fix it. Parts meant to stick out, such as a pin through a hole made for it, are not reported

### T-014: Keep the model after every answer
- [ ] C-014a A failing test: two answers in a row under one request number leave two model files. `src/app.js` names them after the `requests` counter, so the second replaces the first; in one real recording six of them were lost that way
- [ ] C-014b `SUMMARY.md` and the review page point at the right file for each answer

### T-015: Page tests on a fresh copy
- [ ] C-015a `playwright` is in `devDependencies` of `talk-cad/package.json`, pinned like the others, and the README says how to get its browser
- [ ] C-015b `start.command` does not download that browser for someone who only wants to run the app
