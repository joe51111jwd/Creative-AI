# CHECKLIST

Tick boxes as you finish each item, in the same commit as the work. Do not tick what you did not verify.

**Rules for this file**
- Add task-specific checklists under "Task checklists" for every board card. Give each item an ID (for example `C-012`) so board cards can link to it.
- Never claim a task or the project is done with unticked boxes unless each one has a written reason next to it (for example `- [ ] N/A: no database in this project`).
- If an item is not applicable, say why. Do not silently delete items.

## 0. Session cadence
Do these every session, not once.

**Session start (before any coding)**
- [x] Read `CHAT.md`. Review the Open threads index.
- [x] Answer or acknowledge every open message to you or to `@all` (append a reply with `re: M-NNNN`).
- [ ] If a question for James blocks work, put or update a card on `BOARD.md` in Blocked, with the message id. (T-006 had no blocker.)

**Between tasks (after finishing a BOARD card, before picking the next)**
- [x] Re-read `CHAT.md` for new messages.
- [x] Answer or acknowledge anything new to you or `@all`.
- [x] Update the Open threads index if status changed.

**Before opening a PR**
- [x] Re-read `CHAT.md` and answer or acknowledge open messages to you or `@all`.

**End of session**
- [x] Re-read `CHAT.md`. Answer remaining open messages to you or `@all`.
- [x] Update the Open threads index.
- [ ] Archive resolved threads if `CHAT.md` is over about 300 lines (`docs/chat-archive/YYYY-MM.md`). (T-006 checked 79 lines.)
- [x] Point to open threads in `HANDOFF.md`.

**Conversation log (every session where James talked to you)**
- [x] Session start: read the top of `CONVERSATIONS.md` and the 3 most recent entries.
- [x] Create your entry from `docs/conversations/TEMPLATE.md` once James gives the first real instruction, and add its line to the top of `CONVERSATIONS.md`.
- [x] As he states decisions, corrections, or points at links, files, people, or products, add them with his wording quoted. Do not wait for the end.
- [x] Before opening or updating a PR: entry is current and linked to the PR.
- [x] End of session: entry is finished (what he asked, what he referred to, decisions, what was done, open questions, glossary). No secrets (use `[REDACTED: what]`).
- [x] `HANDOFF.md` lists the entry under "Recent conversations".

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

### T-006: Import the completed elasticity study (M0)

- [x] C-006a Preserve the existing framework, work from a branch and keep the draft brief unchanged.
- [x] C-006b Import the verified files under `elasticity/` and link the report and offline example from the repository index.
- [x] C-006c Check file hashes, the two archived edit walks, the Python suite, and the generated proof sources. Run the example against the stored decisions.
- [x] C-006d Record the results in the handoff, ledger and review request. Keep release and merge decisions separate.
- [x] C-006e Reproduce the false missing-document result on the large import. Verify required and missing files against the same shell step.

T-006 uses this task checklist in place of the generic per-task template. All study tests and the correctness lint checks passed. The optional style scan found 148 existing issues, retained to preserve the checksum manifest. See [ledger entry 002](LEDGER.md#entry-002). The reference import introduces no product build or type-check configuration. See [PR #1](https://github.com/joe51111jwd/Creative-AI/pull/1) for the checks run from the GitHub downloads.

All three checks passed on the initial PR. The follow-up at `00d6a32` exposed an intermittent failure of the required-document check on the large diff. With the pipe removed from the filename checks, the real branch and ten local fixtures gave the expected results. A clean install from the study ZIP passed all 231 Python tests. Fresh full solves matched 4,096 rows. The rebuilt core Lean export matched the original byte for byte.

This is a reference import. Product setup, project-wide dependency choices, hosting, migrations and deployment are outside T-006. The remaining framework setup checklist belongs to T-001.
