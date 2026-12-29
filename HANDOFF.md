# HANDOFF

Read this when you come back. Rewrite it fully at the end of every session. Facts only, no history (history lives in `LEDGER.md`).

## Current status
`talk-cad/` holds Talk CAD on branch `claude/talk-cad`: a local web app that builds a CAD model live with Claude while James talks and shows the part, and records the whole session at the same time. All tests pass. No agent has run it on a Mac or with a real camera, voice or part. The elasticity study is separate work by Codex in [PR #1](https://github.com/joe51111jwd/Creative-AI/pull/1).

## What's next (ordered)
1. James updates his copy and tries it on two or three real parts, including one with thin walls or a hidden pocket.
2. T-008: go through those recordings and fix what they show. Start with each `SUMMARY.md`.
3. T-009: thin walls, post heights and forked parts.
4. T-001: settle the brief with James. No milestone covers Talk CAD until then.

## Key facts

**Brief status:** DRAFT, version 0

**Stack:** plain JavaScript modules, Node 22 or newer, Chrome. CAD kernel is OpenCascade through replicad 1.2.2, three.js 0.182.0. No build step beyond `npm run vendor`, no hosting, no database.

**Commands** (run in `talk-cad/`)
| Task | Command |
| --- | --- |
| Install | `npm install && npm run vendor` |
| Run locally | `./start.command` (installs on first run), or `npm run serve` |
| Test | `npm test` (about 60 s, needs Playwright with Chromium) |
| Accuracy check | `npm run eval -- shape-open-case --runs 3 --check medium` (real Claude calls) |
| Lint / format | none set up |
| Deploy | none, it runs locally |

**Environment variables (names only, never values)**
| Name | Purpose | Where it is set |
| --- | --- | --- |
| `PORT` | server port, 4747 if unset | shell, optional |
| `TALK_CAD_RECORDINGS` | where recordings go, `talk-cad/recordings/` if unset | shell, optional |

**Where things are**
| What | Where |
| --- | --- |
| How the app fits together | `talk-cad/README.md` |
| Recording format, and how to work from one | `talk-cad/RECORDINGS.md` |
| Everything Claude is told | `talk-cad/src/prompt.js` |
| Shape test parts and score | `talk-cad/scripts/eval-cases.mjs`, `shape-score.mjs` |

## Open chat threads
- none for Talk CAD

## Recent conversations
- 2026-12-28, Claude Code: Talk CAD, [entry](docs/conversations/2026-12-28-claude-code-talk-cad.md)

## Open questions
- [ ] James: is Talk CAD the product for `PROJECT_BRIEF.md`? Blocks T-001 and milestones for T-008 to T-010.
- [ ] James: what is the "Software Factory" he wants to run on the recordings?
- [ ] James decided this repo should be private ("make it private", 2026-12-28). An agent could not change the setting, so he has to: Settings, General, Danger Zone, Change visibility. Check that it is done.

## Gotchas and landmines
- Live building is on by default (D-006). It uses the `claude` command signed in on the computer and that plan's usage. Recording alone does not need it.
- A running server loads its own new code when a page is reloaded, never during a recording or an answer (`talk-cad/scripts/update.mjs`). One started before that existed has to be closed once.
- A sentence must never wait for the pictures to be worked in. See `overtake` and `land` in `talk-cad/src/app.js`, and `test/live.test.js`.
- `record.test.js` checks the camera's frame rate, so it can fail when other browsers run at the same time. Run it alone before believing it.
- Recordings are large and may show a person's face, voice and room. They are ignored by git. Never commit one.
- Never call `SpeechRecognition.available()`. It crashes headless Chromium.
- Shape scores for the same part differ by up to 11 points between runs. Use at least 3 runs before calling a change better.
- Keep the LIMITS section in `prompt.js`. It stops the app from modelling weapons and weapon parts.
- PR #1 edits the same log files, so expect a small text merge in `HANDOFF.md`, `BOARD.md` and others.

## Last updated
- By: Claude Code
- Date: 2026-12-28 20:30 America/New_York
- Last Talk CAD commit: `0ebaa3a`
