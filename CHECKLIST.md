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
- [x] C-008a James records two or three real parts on his Mac
- [x] C-008b Read each `SUMMARY.md`, then list problems with the event ids behind them (see `talk-cad/RECORDINGS.md`)
- [ ] C-008c A failing test for each problem, then the fix

### T-009: Thin walls, post heights and forked parts
- [ ] C-009a Raise `shape-open-case` above 90% and `shape-clevis-lever` above 90%, at least 3 runs each, with no other case dropping beyond its usual spread. Not yet, measured at 776ad6ba (LEDGER entry 017): after the check the open case has 84.6 and 75.8 (run 3 stopped at 85.8 before the check), the lever 82.8, 80.3 and 84.4. Still missing: the right width for the length on the open case, the pocket on the underside of the lever and several small sizes there, a full third run of the open case, and the other cases, which were not run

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

### T-016 to T-024: what James's second stapler recording showed
The recording is `~/Creative-AI/talk-cad/recordings/20261228-191812` on his Mac, app version 92bb24a. His own notes are at the top of its `SUMMARY.md`. It shows his face and home: never commit or upload anything from it. Nothing may be written for staplers in particular; every fix has to help any object.

His notes, and where each one goes:
- "the top hinge sliders just do not work": cards #378, #379 and #383, wanted first, and T-016
- "it just uses flat lines and curves": T-017
- "this whole thing should be kind of hollow", the spring "not in the right way", the grooves' depth: T-018, with T-012 and T-013
- "taking a lot of images, splitting them up into different parts, and then getting those parts made", and faster: T-019
- "start to degrade in the actual quality of the model": T-020
- the front and the metal piece are wrong "even though I showed it to it directly": T-021, with cards #360, #361 and #362

### T-016: After Stop, save once, say so, and keep the model moving
After Stop at 4:43 the model was ready at 4:54, but the recording ended at 5:47. In between `finishRecording` in `talk-cad/src/app.js` waited for model.step and model.stl (75 MB, 1.5 million triangles). The button still read "Finishing the model. Press to stop now" and James pressed it 30 times.
- [ ] C-016a A failing test: pressing Stop again while the files are being made starts no second save. By the code, every press calls `finishRecording` again, because `recorder.on` stays true until the files are ready, so each one queues another STEP export
- [ ] C-016b The films stop and project.json is written at once. The STEP and STL files follow
- [ ] C-016c The button says the files are being saved and cannot be pressed
- [ ] C-016d The hinge slider still moves the model while files are made. At 5:28 it stood at 24° and the model did not move before the end

### T-017: Smooth curves in an outline
The top of the arm is one long smooth curve. The model has three straight lines with 20 mm rounded corners, because a path only knows lines, rounded corners and single arcs.
- [ ] C-017a A path can hold a smooth curve through several points, in the kernel and in the prompt. A shallow arch through five points gives one smooth face with no edges across it
- [ ] C-017b A curve or arc can carry on from the line before it without a kink
- [ ] C-017c The prompt says to use it for any edge that bends gradually
- [ ] C-017d It works together with "round" and "hollow"

### T-018: Hollow from the start, with the inside inside
The inside was in view from 1:51, but `top_arm` and `magazine` (the metal staple channel, really a thin U of bent sheet) began as solid blocks and were never made hollow. Pockets and ribs were cut into and stuck onto the solid arm later, so the grooves have no depth. `pusher_spring` lies half in the channel's outer face, because there is no room inside it.
- [x] C-018a For every body, Claude decides from the pictures whether it is a shell, bent sheet or solid, and sends it that way in the first full pass. Seen in 3 of 3 runs of request 004 and in the lid of the egg case (LEDGER entry 031)
- [ ] C-018b When a later picture shows the inside of a body that is still solid, that body is sent again as a hollow one, instead of pockets being cut into it. Not yet: the stapler's arm was in 10 of 12 runs, its metal channel in 2 of 12 (entry 031)
- [ ] C-018c Springs, rods and sliders lie inside the hollow they belong to. Not yet: the long spring did in 1 of 6 runs (entry 031)
- [x] C-018d Shown by sending requests 004, 028, 030, 033 and 034 of the recording to Claude again, at least 3 times each, with pictures of the models before and after, plus one other hollow object. Done, all 15 and 3 results are in entry 031; they do not come out right every time

### T-019: Each piece from its own pictures, at the same time
- [ ] C-019a After the first full pass the app knows the pieces (such as base, arm, channel and springs) and which of the kept pictures show each one best
- [ ] C-019b Each piece gets its own request, with only its own pictures cut close to it, and comes back whole. Several run at the same time, and each piece appears as soon as it is ready
- [ ] C-019c Redoing one piece leaves the others alone. Where they meet, they share the same named sizes
- [ ] C-019d Measured on both stapler recordings and two other objects: the time until every piece is made, and pictures beside the real thing. Only goes in if it is better and not slower than today

### T-020: The model must not get worse
The model looked cleanest around 1:40, with 9 steps. It ended with 27, many of them patches on a wrong body. The comparison with the photos (`check`) did not run once in the whole session: it waits until no new side is left to study, and is turned off by Stop.
- [ ] C-020a The comparison also runs while the person keeps talking, after every few changes, and once before the recording is saved. It may remove and replace steps
- [ ] C-020b The model from before is kept. If the new one matches the photos less, or has more loose or poking pieces, the earlier one stays
- [ ] C-020c A detail that does not fit its body leads to a better body, not to a patch

### T-021: The right picture for the words, newest sides first
The app kept 14 sides and never sent 5 of them: views/058, 077, 095, 102 and 132 (the last one shows no part). views/102 (3:38) is a sharp picture of the front with the metal channel. The words about it, "you can also see the front of the stapler" and "So the front looks like", were answered at 3:47 (requests/031) with only the picture of a later sentence, "Okay now I'm gonna open it up one more time", when the stapler had left the view. Nothing was modelled. The sides that were studied had waited 64 to 132 s, because `waiting()` in `talk-cad/src/app.js` takes the oldest first.
- [ ] C-021a Card #360 sends the picture of each waiting sentence. On top of that: when the part cannot be seen in it, the last picture before it that does show the part goes instead
- [ ] C-021b The newest side is studied first, and one look takes all the sides that wait, up to the limit
- [ ] C-021c A side the person names, such as "the front", is remembered with its picture, and that picture is sent whenever they talk about that side again

### T-022: Talk about the app is not about the part
James said "we need some sort of like ring light feature", about the app. The answer (requests/029) was "Adding a ring around the round spring pocket", and `spring_ring` stayed in the model.
- [ ] C-022a Wishes and remarks about the app, the camera or the light change nothing in the model. Tested with that sentence and a few others, and "add a ring around the hole" still adds one

### T-023: Light the part with the screen
James asked for something like a ring light. The part is black, and the ribs inside only showed once he held a phone light to it (from 3:17).
- [ ] C-023a A button, and saying "light on" or "light off", turns a wide bright white frame around the camera picture on and off
- [ ] C-023b When the part is too dark to make out, the app offers it once

### T-024: Pieces that come apart move apart
From 3:48 James swung the arm up away from the metal channel (requests/033-2.jpg) and said "It separates this part". In the model both are in the group "top", so they can only move together.
- [ ] C-024a When a picture shows two pieces of one group apart, they become two groups, each with its own joint. Both may turn about the same pin
- [ ] C-024b Each has its own slider, and "open" and "close" by voice still work

### T-025: Make the CAD engine tests run again
Since 7ed37e6 (T-013) `talk-cad/test/kernel.test.js` stops with "Identifier 'arm' has already been declared", so none of its 65 tests run. T-008g already had a `const arm` near line 370, and T-013 added another near line 435. With the second one renamed, all 65 pass.
- [x] C-025a One of the two has another name, and all tests in the file run and pass. Done by hand, so only C-025b is left
- [x] C-025b In `talk-cad/test/live.test.js`, "what the pictures show goes in line by line, also after they spoke" (T-008ai) failed 3 times out of 3 at d75293b, and the 12 tests after it are skipped. It waits for a third look, but the test film had shown only two different sides and both were already sent. It gets its new side in a way that does not depend on the film. Done in 6ba4d98 (card #433): the test shows its own side, and it and the tests after it pass on GitHub

### T-026: Take pictures all the time and keep the best ones
James expects the app to take pictures often. Today `watch` in `talk-cad/src/camera.js` looks at the camera about 4 times a second, but keeps a side only when the part is held still for half a second and the whole view differs clearly from every side already kept. In recording 20261228-191812 that gave 14 sides in 283 s, one every 20 s. Whatever he showed while moving, and details that change only a small part of the view, were never kept. Only six sides are held at a time.
- [ ] C-026a While the part is in view, a picture is taken at least twice a second, also while it moves. Of pictures that look alike the sharpest stays, and blurred ones are dropped
- [ ] C-026b Two pictures count as different by what changed around the part, not by the whole view, so a new detail or an opened part is kept
- [ ] C-026c Enough are kept to cover a whole session (at least 40), without the page slowing down or the camera film losing frames
- [ ] C-026d Each request still carries only the few that fit what is being modelled, so answers do not get slower. This feeds T-019 (each piece from its own pictures) and T-021 (the right picture for the words)
- [ ] C-026e Measured on the camera films of both stapler recordings: how many sides and details are caught before and after, and that views/102 (the front) and the open inside are among them

### T-027: Showing a side is enough, without saying which one it is
James: "I shouldn't have to say, 'Oh, this is the front,' 'Oh, this is the back.' I should just be able to show it to you, and it should understand." This goes before T-022 to T-026.

Why he has to say it today:
- `SHOW` in `talk-cad/src/record-panel.js` asks for one side after the other, and a side is ticked only when he says its name (`sideShown`) or presses it. The app never looks at the picture for that
- while he talks, his pictures go out with the task `words`, which says to use the picture only where the words point at something. At 2:55 and 3:41 in recording 20261228-191812 he showed the front, and nothing was modelled
- cards #387 and #423 build further on spoken names. That is fine as an extra, but it must never be needed

Claude can already do it. All 14 kept sides of that recording were sent without any words, twice each, with the picture of the model beside them (Sonnet, low effort). It saw every time when no part was in view (4 pictures), and got the front (014, 102), the bottom (022) and the opened stapler (058, 085) right both times. It also said by itself what the model lacked: the hollow cap, the metal channel with two round holes, the short wide spring. Two weak spots: it mixed up left and right on 077, and took the lit inside (095) for the bottom both times.
The pictures alone also gave a better inside than the words did. Nine of those sides (the ones without a part left out by hand) were sent in five requests, without a word, twice, at 6f769fa. Both models had the base, the arm on its hinge, the short spring in its place in the base and the metal channel as an open U with its holes. With the words, at d75293b, the spring became a long rod on the outside and the channel a solid block. So the pictures lead, and the words add to them.
- [ ] C-027a Nothing on screen and nothing Claude says asks the person to name a side or press one. The list shows what the app has seen, and ticks itself from the pictures
- [ ] C-027b For each new picture the app knows which side or inside it shows, which pieces, whether it is open, and whether the part is in view at all, all in the frame of the model. Claude says so in an answer line of its own
- [ ] C-027c It uses how the part was turned since the picture before to tell left from right, and an opened inside from the bottom. When it is still not sure it goes on and settles it with the next picture. It does not ask
- [ ] C-027d A side shown while the person says nothing, or talks about something else, is modelled just as well as one they name. Pictures are studied next to the words, not after them (builds on T-021b and T-026)
- [ ] C-027e A name the person does say still counts, and wins over what the app thought
- [ ] C-027f Shown on both stapler recordings and one other object, with every word left out, at least 3 times each: the sides are named right in 9 of 10 pictures that show the part, and the model has the same pieces as with the words

### T-028: A change shows at once, the check for parts that stick out runs after it
James is waiting for this one before he tests again. Now that bodies really come out hollow, `findSticking` in `talk-cad/src/kernel.js` (T-013) takes most of every rebuild. Measured at 6b84af6 on two staplers of 14 and 17 steps with a hollow arm and a hollow channel, adding one step at a time: 45 of 60 s and 33 of 54 s were spent in it, on a busy Mac. Single steps took 8 to 14 s, and one more hole in the base 6 to 11 s. The hinge alone took 0.5 to 4 s.

Why: it compares every hollow step with every other step, and each comparison takes several cuts of whole bodies. One new cut in a group changes `laterCuts`, so every pair of that group is worked out again.
- [ ] C-028a The changed model is on screen before any check that only gives a warning starts (`findSticking`, `findSunkSprings`). Their warnings follow, and still reach Claude with the next request
- [ ] C-028b A newer change does not wait for a check of an older one. That check stops, or runs in the second engine that makes the files (T-016b)
- [ ] C-028c The check itself is much cheaper: pairs that a new step does not touch are not worked out again, and what several pairs share is made once
- [ ] C-028d Measured on a part with two hollow bodies, one with a smooth curve, and at least 6 cuts: no single step takes more than twice as long as without the check, and the existing tests for parts that stick out still pass

### T-029: Organic shapes, rounded all over and hollow
James will test a pair of wireless earbuds in their charging case next: a pebble-shaped case with a hinged lid, and two buds whose round head runs smoothly into a stem. Nothing may be made for that object alone. The same shapes are in a computer mouse, a bottle, a spoon or a game controller.

Measured at 9171d1a with parts written by hand, straight into `talk-cad/src/kernel.js`:
- a smooth loft (`"ruled":false`) of four rounded rectangles with `round` 4 and `hollow` 1.5 took 25.6 s and came out solid: "it was left solid: the shape is not possible with these sizes". The same body without `hollow` took 3.6 s and was right
- a sphere with `"scale":[1,0.7,1.2]` came out as a plain sphere, and nothing said that `scale` is not known. There is no step for an egg or bean shape
- a ball joined to a stem, then a fillet where they meet: "no edge matches its edges selection". No SELECT finds the line where two bodies meet unless it is a circle or lies in a plane, so a head cannot run softly into a stem
- these do work: a smooth loft with sections that are moved sideways, a circle that turns into a rounded rectangle, and a revolve whose profile is a smooth curve
- [ ] C-029a A smooth body with several sections and soft edges comes out hollow, in a few seconds, open on a named side. When it really cannot be made hollow, that is known quickly
- [ ] C-029b One step makes an egg, bean or pebble: a ball with its own size in each direction
- [ ] C-029c A step can say that it blends into what is already there, with a radius: the line where the two bodies meet becomes a soft hollow curve, whatever shape that line has. A radius that is too large is made smaller and reported, as `round` does
- [ ] C-029d A loft can end in a soft dome instead of a flat face, at either end
- [ ] C-029e A section can run along a smooth path and change its size and shape on the way, for handles, stems and spouts
- [ ] C-029f A field that a step does not know is reported back to Claude, never silently left out
- [ ] C-029g `GUIDE` says when to use which of these, with one short example that is not one of the test objects. Claude picks them for rounded things instead of blocks with rounded edges
- [ ] C-029h The mesh of a rounded body looks smooth on screen and still turns without a hitch

### T-030: Things made of several pieces, that the person can take apart and move
James: "especially with multiple parts in an assembly and it being able to move those around". Now a piece moves only by a slider in the panel, along the one joint of its group, and every piece has the same grey.
- [ ] C-030a Drag a piece in the 3D view with the mouse and it moves the way its joint lets it: a lid turns, a drawer slides. Dragging beside the part still turns the view
- [ ] C-030b A piece with no joint, or one that comes right out of its place, can be lifted out and moved and turned freely, and goes back to its place with one press or "put it back"
- [ ] C-030c "Take it apart" and "put it together", by voice or with one button, spread the pieces out so that each can be seen whole. This changes the view, not the model, and is not saved as sizes
- [ ] C-030d Each piece has its own shade, the same in the 3D view, the list of pieces and the MODEL picture that Claude gets, so that Claude can tell the pieces apart too
- [ ] C-030e A pair, such as left and right, is modelled once and mirrored or copied as its own piece, with its own joint. A change to one changes both
- [ ] C-030f A piece that sits in another gets a pocket that follows its shape with a small gap, made from the piece itself, so that the two never run through each other. When two pieces do overlap in the closed position, Claude is told which and by how much
- [ ] C-030g Checked in a real browser with a case, a hinged lid and two pieces that lift out

### T-031: Test organic things and things of several pieces, with a score
The test parts in `talk-cad/scripts/eval-cases.mjs` are mostly plates and blocks, so nobody can see whether T-029 and T-030 make the app better.
- [ ] C-031a At least five new test things, made as CAD by hand so that the right answer is known: a pebble case with a lid and two pieces that lift out, a computer mouse, a bottle with a cap, a spoon or a handle that bends, and one thing with a spring and a hinge. None is a copy of a real product
- [ ] C-031b Their pictures are drawn from many sides, open and closed, some dark and some slanted, the way a person would turn them before a camera
- [ ] C-031c Each is run with pictures only, with words only, and with both, at least twice, and scored with `scripts/shape-score.mjs`. Each piece also gets its own score, and so does the way it moves
- [ ] C-031d The scores before and after T-029 and T-030 are in the notes, with the time until the first shape and until the last change

### T-032: Send the best pictures, cut to the part and brightened
James: "use all the frames" of his films, then "reverse engineer how you did that so we can do that for all other models". The app made his stapler again at 9e23735, from pictures only, without a word or a hint. Scored against the real outline (T-033), out of 100:

| Pictures | Score |
|---|---|
| his live session | 75 |
| the sides the app kept itself, one or two at a time (4 replays, two of them with words) | 74, 76, 80, 84 |
| ten sides picked from both films, whole pictures, in three requests of 6, 4 and 6 | 86, 86 |
| the same ten, cut to the part and brightened | 89, 92 |

With the picked pictures it found the grooves and the label recess underneath, the anvil, both springs, the rod and the pusher without being told. The second row differs from the third in the pictures and also in how many go together, so which of the two helps more is not known yet. The last two rows differ only in the cutting and brightening.
- [ ] C-032a The sharpness of a picture is judged on the part, not on the whole view. Judged on the whole view, a sharp room behind a blurred part wins
- [ ] C-032b Every picture that goes to Claude is cut to the part with some room around it, and scaled so that its long side is about 1500 pixels. When the part cannot be found the whole picture is sent
- [ ] C-032c A dark part is brightened until its details show: the darkest quarter of the cut comes to about a third of full brightness (gamma 0.4 to 0.9 in the test). The kept file stays as it was filmed. A pale or shiny part needs the opposite: its bright areas are brought down until edges show. The stapler is black, so this half is not tested yet, and the earbuds are white
- [ ] C-032d As soon as enough sides are in, one full pass gets the best six different ones together: both long sides, an end, the underside, and the open inside. Later sides go in as they come
- [ ] C-032e Each side keeps its best picture of the whole session, also one taken while the part moves (builds on T-026), and a later, better one takes its place
- [ ] C-032f Measured with T-033, before and after

### T-041: A piece that is lifted off stays in the picture
Found by T-032f (`talk-cad/TRIED.md`). With pictures cut to the part, the blind thing `shape-bottle` of `scripts/eval-cases.mjs` fell from 82.7 to 67.2, more than the 12.0 its runs differed. In all three runs the bottle came out too tall, 135 to 161 mm at about 60 wide against about 120 with whole pictures, and in two of them the cap scored 0.

The pictures behind it are the two of its second turn, "the cap comes off". The cap hangs above the neck in both, and the cut keeps the bottle and leaves the cap out. `npm run eval -- shape-bottle --shots` makes them without asking Claude: `shape-bottle-1-1-0-look.jpg` and `shape-bottle-1-1-1-look.jpg`, beside the whole ones without `-look`. That the missing cap is the cause is likely, not proven: after the first turn, where nothing is cut away, the scores were lower too (63 to 69 against 60 to 84).
- [ ] C-041a A picture in which a piece stands apart from the rest is cut around all pieces, whatever the thing is, or sent whole
- [ ] C-041b Scored again with whole and cut pictures, three runs each, and no blind thing loses more than its spread

### T-033: Practise on the recorded staplers and keep only what scores better
James: "use those two videos as training data to just keep training off of it, to keep training whatever's working". The practice set is in `recordings/practice-stapler/` of the main checkout, with a README: ten pictures, the real outline and widths, a scorer that needs no Claude, and a runner. It is private, like all recordings: never commit or upload anything from it.
- [ ] C-033a `scripts/practice.mjs` runs every practice set it finds in the recordings folder through the same code the app uses, three times, and prints each score, the time and what is missing. The scorer in it is general: it takes the outlines and the list of parts from the answer file of the set
- [ ] C-033b A change to what Claude is told, to the pictures, or to the order of the requests is kept only when the mean of three runs goes up by more than the runs differ among themselves. The table of what was tried, kept and dropped is in the notes, so nobody tries the same thing twice
- [ ] C-033c No fitting to the stapler. James: "make sure the stuff you're doing is generalized and you're not just overfitting on this one particular problem". The things are split in two: practice things, which may be looked at and tuned on, and blind things, which are only scored. A change is kept only when it helps the practice things on average and makes no blind thing worse. The blind score is the one that is reported
- [ ] C-033d At least four blind things of different kinds before the first change is kept: something rounded, something pale or shiny, something with several loose pieces, and something plain such as a bracket (T-031, `scripts/eval-cases.mjs`). James's earbuds are blind the first time: score them before anybody looks at what went wrong
- [ ] C-033e Nothing in the app or in `GUIDE` names, describes or measures a practice thing, and no rule is added that only makes sense for one of them. Each kept change says in one line why it should help for any object
- [ ] C-033f It stays cheap: only cards that change one of those three things run it, at most two rounds each, and not while another card runs it
- [ ] C-033g A new recording that James is happy with can become a practice set in a few steps, which are written down. The earbuds can become one after their blind score
- [ ] C-033h First question to settle: the sides the app kept itself, sent in the same three requests as the picked ones

### T-034: A slower, stronger look at the whole model in the background, once the sides are in
James: "the shape of the actual base is a little bit off". The last request of a practice run (T-033), the check of the whole model against six pictures, was done twice from the same two starting points: once by Sonnet and once by Opus, both at low effort.

| Check by | Outline of the base | Total score | Time to answer |
|---|---|---|---|
| Sonnet | 88, 85 | 89, 92 | about 31 s |
| Opus | 91, 91 | 89, 93 | 93 and 99 s |

Opus also gave the base its slanted sides, the bevel around the top and the seam near the bottom, by making it a loft in place of a block. All three are on the real one, and the score does not count them yet. It is three times slower, so nobody may have to wait for it. Two runs on one object prove little: settle it with the blind things in T-033 first.
- [ ] C-034a Once the main sides are in and the person pauses, one stronger check of the whole model runs beside everything else. Words and new sides never wait for it
- [ ] C-034b What it changes is laid over what has happened since, and nothing the person said, typed or undid is lost
- [ ] C-034c It is taken back when it makes the match with the pictures worse (T-020)
- [ ] C-034d Which model does it is one setting, and it falls back to the usual one when the stronger one is not there
- [ ] C-034e The scorer in T-033 also compares the outline from the front and from above, so slanted sides and bevels count
- [ ] C-034f A single change on a finished, detailed model shows in under a second of the computer's own work (belongs to T-028). Measured at 9e37010 with `later: true`: a 27-step model with a hollow arm, ribs and springs needed 5.7 s of processor time after its arm got wider. Of the 10.3 s it took on the busy Mac, about half went to fusing each later step into the body again (`combine`), 2.9 s to the wall check (`thinOne`, cards #563 and #570) and 0.9 s to `countPieces`. The simpler model from his second test needed 1.0 s, nearly half of it `countPieces`
- [ ] C-034g Speed is always given as processor time beside the clock time. With the factory running, the same change took 2 to 6 times longer on the clock than on the processor, so clock time alone says little

Tried and dropped, so do not repeat it: numbered lines drawn over the pictures to measure by. It scored 82 and 87, against 89 and 92 for the same pictures without them.

### T-035: Pieces that move each other: rods, linkages, gears and slots
James: "The final thing you need to add is motion. You need to get motion working, animations, linkages, all that stuff." Today each joint moves on its own. Turning a crank does not move the rod and the piston.

The hard part is done and tested: `talk-cad/src/linkage.js`, `drive(mechanism, values, id, to)` moves one joint and gives back where every other one goes, or what stopped it. It has no kernel and no DOM, and a whole turn of a crank takes about 3 ms (`test/linkage.test.js`).

Claude can also write it. Asked in one sentence each, without a picture, for a crank with a piston, a lamp arm that keeps its head level, and a pair of gears, Sonnet at low effort got the joints and ties of all three right the first time (23 to 30 s). Every one runs over its whole way. The three answers are in `test/linkages/`. This text was added to the prompt:

    PIECES THAT MOVE EACH OTHER. A joint moves one group, in one way. When moving one piece also moves another, say how with ties, each a line of its own:
    {"tie":{"id","groups":["rod","piston"],"at":[x,y,z]}}  A pin that holds one point of two groups together while both move, such as the far end of a rod. Every group still has its one joint: give a rod or link its joint at one end, "on" the group that carries that end, and a tie at its other end. "at" is where the pin is as modelled, with every joint at 0. Add "along":"X" when the pin can slide that way in a slot of the first group.
    {"tie":{"id","joints":["small_turn","large_turn"],"ratio":-0.5}}  The second joint moves "ratio" times as far as the first: gears (minus teeth of the first over teeth of the second when both turn about the same axis), belts, a rack or a screw (mm per degree).
    Pieces must fit together with every joint at 0: model them all in that one pose. Give a joint that a tie moves wide limits, such as -360 to 360, unless something stops it.

- [ ] C-035a `{"tie":...}` is a line of its own in `applyLine`, saved with the part, undone, renamed and removed like a joint. A tie that names a group or joint that is not there says so to Claude. Sizes work in "at" and "ratio"
- [ ] C-035b Moving any joint, by slider, by dragging the piece, by voice or by Claude, moves everything tied to it through `drive()`. Dragging the piston turns the crank too
- [ ] C-035c When the pieces lock or reach their end they stop there, and the panel says which piece stops it. They never jump or come apart
- [ ] C-035d Claude knows ties (the text above, tried again on things that are not in `test/linkages/`), and is told when a linkage cannot move over the way its joints allow
- [ ] C-035e When a size changes, the tied pieces still meet. When they no longer can, Claude is told
- [ ] C-035f Only the turning is worked out again while something moves, never the bodies, so that it follows the mouse

### T-036: Play how it works, with one button or by voice
- [ ] C-036a A play button under the model, and "show me how it works", "play it", "stop", "slower" by voice. It moves smoothly at the speed of the screen, eased at both ends, and goes round or back and forth until it is stopped
- [ ] C-036b Without anything set, the app finds out by itself what to move: the joints no tie moves, a full turn for one that can go round, otherwise from one end to the other. In the three tries Claude never sent a motion of its own, so this must not depend on it
- [ ] C-036c Claude or the person can say the order: `{"motion":{"id","moves":[{"joint","to","s"}]}}`, such as open the lid, then slide the tray out. "First this, then that" changes it
- [ ] C-036d The view stays still while it plays. It is fitted once around everything the pieces pass through
- [ ] C-036e The sliders move along, and grabbing one or a piece takes over at once
- [ ] C-036f Checked in a real browser: no frame of a finished, detailed model takes longer than 33 ms

### T-037: Learn how it moves by watching the person move it
The point of the app is words and pictures. The person opens the thing, turns the crank or squeezes the handle in front of the camera, and the model does the same.
- [ ] C-037a When a piece moves against the rest while the thing is held up, a short row of pictures of it goes to Claude together, in order and with their times, as one movement
- [ ] C-037b From them come the joint, its limits as far as the person moved it, and which pieces moved together (a tie). The model takes the pose it is held in
- [ ] C-037c "It goes like this" while moving it is enough. Nobody has to name a hinge
- [ ] C-037d Measured with things that are not the stapler, and with the two stapler recordings, where the arm and the magazine are opened several times

### T-038: Springs that stretch, and pieces that stop where they touch
- [ ] C-038a A spring that sits between two pieces gets longer and shorter as they move, and keeps its number of turns and its wire. A bent spring in a hinge opens and closes with it
- [ ] C-038b While a joint is moved over its way, the app finds where two pieces first run into each other. Claude is told, and it can become the limit of the joint
- [ ] C-038c Pieces that are meant to touch or slide on each other, such as gear teeth or a piston in its guide, do not count as running into each other
- [ ] C-038d This runs beside everything else and never holds up the movement

### T-039: Save the movement as a film and as a 3D file that moves
- [ ] C-039a "Save the animation" writes an MP4 of one full round, in the view that is on screen
- [ ] C-039b And a GLB with the movement in it, that plays in other viewers
- [ ] C-039c STEP and STL stay as they are, in the pose on screen

### T-040: Something on the model within a few seconds of every sentence
James's second stapler session was played into version 462 again: his film as the camera, his sound, his words at their own times, and Claude itself. The model came out better (84 of 100 against the traced side view, 75 in his own session) and rebuilding takes 0.1 s instead of 0.6 s. But from the end of a sentence to a change in the model it now takes 22 s in the middle and 66 s at worst. In his own session that was 15 s and 35 s. The CAD engine no longer holds it up. The wait is for Claude, nearly all of it before the first word: 11.5 s for spoken sentences, where it was 4.2 s.

What is known, from one run of each, so the numbers are rough:
- A spoken sentence now sends 36,000 to 52,000 letters, where it was 15,000 to 24,000, and its own instructions (`TASKS.words` in `talk-cad/src/prompt.js`) grew from 669 letters to 4,063. The answers grew from 168 letters to 956 in the middle, so more is also done for each sentence
- Part of it is not ours. Five requests of the old session, sent again as they were, took about one and a half times as long as that evening
- With the old short instructions in the new requests, the first word came after 13 s in the middle (5 requests). With the new ones it was 15 s in the session and 22 s when sent again
- Thinking cannot be switched off from outside. `MAX_THINKING_TOKENS=0`, `CLAUDE_CODE_DISABLE_THINKING=1`, `CLAUDE_CODE_DISABLE_ADAPTIVE_THINKING=1` and `alwaysThinkingEnabled: false` were tried, and Claude still thought for up to 2,500 tokens. What does help is asking for less
- Asked only for "a simple stand-in, one to three steps, it is worked out properly in a moment", the same model finished in 3 to 10 s. The wording is not right yet: in three of the five tries it only said something and added nothing

Measured again on 2026-12-29 (C-040e). "Now" is version 649 (97ec60d0). Versions count the commits to `talk-cad`. Each recording was played once per version, on a busy Mac (load 117 to 225), so the seconds are rough. Times are from `scripts/delay.mjs`, scores from the private practice set:

| What | Version | Middle | Worst | Score of 100 |
| --- | --- | --- | --- | --- |
| Stapler 20261228-191812, his own session | 31 | 15.0 s | 34.8 s | 75 |
| the same, played again | 462 | 22 s | 66 s | 84 |
| the same, played again | **649** | **12.2 s** | **31.2 s** | **91** |
| Stapler 20261228-173736, his own session | 5 | 9.0 s | 24.8 s | 56 |
| the same, played again | 462 | not measured | not measured | not measured |
| the same, played again | **649** | **13.6 s** | **26.0 s** | **84** |
| Aim | | 6 s | 15 s | no lower |
| Box with a hinged lid, `shape-hinged-box`, 3 runs with `--check low` | **649** | **89 s for all answers** | **91 s for all answers** | **86.0** (61.3, 86.0, 86.4) |

The box has no sentences to time, so its seconds are all answers of a run added up (89, 91 and 81 s). Its first rough shape came after 2 s each time. On version 644 it had 81.3 on average (69.9 to 87.2), scored as Claude left it. Scored that way it now has 77.6 (62.3, 84.6, 85.8), which is within what the runs differ.

**The aim for speed is missed, the one for the score is met.** The first stapler is faster than version 462 and than his own session. The second is slower than his own session, but there 22 of 39 sentences changed the model, where it was 13. What takes the time:
- Waiting for the sentence before. The quick answer itself ends after 1.4 s in the middle (5.9 s at worst) in the first recording and 2.5 s (4.7 s) in the second. But it goes out only together with the full `words` request, and new words wait while an earlier `words` answer is still coming. That was so for 28 of the 31 sentences that a quick answer showed first, and for 14 of 15 in the second. Before their request went out, the 31 and the 15 had waited 6.6 s and 8.3 s in the middle. Sentence to change was 10.4 s (23.3 s at worst) and 11.1 s (22.8 s)
- Sentences that the full `words` answer showed first, 12 and 5 of them: 14.7 s in the middle and 31.2 s at worst, and 19.9 s and 24.8 s. A `words` answer ends after 10.5 s (21.6 s) and 12.4 s (29.0 s), and its prompt still has 47,730 and 44,559 letters in the middle
- One sentence in each waited for something else: 25.4 s for a `look`, and 26.0 s for a `repair`, the worst of the second recording
- A `check` takes longest of all, 56.4 s in the middle of three and 62.7 s for the only one in the second, but no sentence got its first change from one

Stand-ins: quick answers put in 13 and 8. Of these 11 and 6 are in the finished models, each sent again by a full answer under the same id. None was left over, and by name and place none is there twice. The first model may have one other thing twice: `circle_pin` and `foot_disc`, both a disc in the recess underneath. Neither is a stand-in.

- [x] C-040a Two answers to a sentence. A quick one with short instructions puts a simple stand-in on the model or changes the size that was said. The full one follows and takes the stand-in's place under the same id, so nothing is there twice. When the words are not about the part, there is no stand-in
- [ ] C-040b A request carries only the rules this moment needs, such as nothing about hinges when no picture shows a movement. It is tried on things that are not the stapler, and the models must not get worse
- [x] C-040c An answer that comes late does not undo what was said meanwhile. In this session a check asked for at 108 s was put into the model at 193 s, after a dozen more sentences
- [x] C-040d After "Stop and save" the recording is safe within 10 s, and the model is finished after that. Here it was still finishing the model after 89 s, and the limit in `catchUp` in `talk-cad/src/app.js` is 90 s. This belongs with C-016b
- [ ] C-040e Measured by playing a session back, with both stapler recordings and at least one other thing. The first change after a sentence comes within 6 s in the middle and 15 s at worst, and the finished model scores no lower than before. Speed and score are always given together

### T-042: The quick question at once, and no lettering in the room for moving pieces
James's second stapler session was played again into e4ace555, with most of T-040 in it. The model is the best so far: 92 of 100 against the traced side view, after 84 in version 462 and 75 in his own session, and every part was found. The films now end the moment Stop is pressed. But from the end of a sentence to a change in the model it still takes 18 s in the middle and 49 s at worst. In version 462 that was 22 s and 66 s, in his own session 15 s and 35 s. One run each, so the numbers are rough. Two things hold it up, and neither has to do with staplers:

- **The quick question waits in line.** A quick answer is there 1.5 s after it was asked for. But it is only asked for together with the full one, and the full ones go one after another and take 2 to 35 s each. So a sentence waits 4.5 s in the middle and 25 s at worst before its quick question even goes out
- **Lettering makes the room for a moving piece slow.** The arm had raised text on it, and the post had a pocket `for` the arm. Building those 11 steps takes 21 s of processor time. Without the text it is 3 s, without the pocket 5 s. Any small thing added to the arm afterwards made the pocket again: a plain cylinder took 13 s

- [x] C-042a The quick question goes out as soon as a sentence ends, also while a full answer is still on its way. Its stand-in goes in at once, and the full answer that covers the sentence later takes its place. Sentences that come right after each other may share one
- [ ] C-042b When the words name something that is not in the model yet, the quick answer puts a stand-in there instead of only saying that it is coming. In this session 6 of 19 did ("here's our spring" did, "you can see the grooves" did not). When the words may have been misheard it does not announce that something is removed: "and cancel those grooves I'm talking about" was "and can see those grooves"
- [ ] C-042c The room for a moving piece (`pocket` with `for`) is made from the piece without its lettering and other shallow marks on the surface, and is not made again when a change to the piece lies inside the room it already has. Tried on a lid, a drawer and a lever with text on them
- [ ] C-042d Measured with `scripts/play-again.mjs` and `scripts/delay.mjs` on this session and one that is not a stapler. The goal of C-040e stays: 6 s in the middle, 15 s at worst, and the model scores no lower

### T-043: One full question for each sentence, side by side
James's second stapler session was played again at 60ea0c3c, with T-042 in it. The quick question now goes out at once, and what it puts on the model is there after 3 to 7 s. But only 14 of the 47 sentences that changed the model got their first change that way. The other 33 waited for the full `words` answer: 17.9 s in the middle over all sentences, 55 s at worst. Of those 33, in the middle: 9.0 s waiting in line, 13.2 s until Claude's first word, 1.4 s from there to the change (worst 35, 35 and 2.4 s). One run on a busy Mac, so the seconds are rough.

**Why: the questions pile up.** Only one full question is in flight at a time. While it is answered, more sentences come in, and they all go into the next one with all their pictures. That one takes longer, so still more pile up. How long Claude takes until its first word goes with how much there is to do, not with how long the prompt is: prompts of 68,000 and 79,000 letters with one short sentence were answered after 2.6 to 2.8 s, one of 60,000 with six sentences and six pictures after 24.5 s. Over the 23 full questions the first word goes with the number of pictures (0.78) and the length of the answer (0.71) much more than with the letters asked (0.40). So C-040b, fewer rules in a request, is not what helps most here.

**Tried once by hand**, with the same saved questions and Sonnet at low effort. Seconds until the first change:

| Question | All sentences at once | Each sentence by itself, all sent together |
| --- | --- | --- |
| six sentences, six pictures | 25.7 | 5.9, 9.8, 17.1; three answered in words only, after 5 to 10 s |
| five sentences, six pictures | 21.0 | 8.2, 8.8; three answered in words only, after 2 to 3 s |

Not tried: whether the finished model is as good. Two of the five answers sent the same joint, so what happens then has to be settled.

- [ ] C-043a A sentence gets its full question as soon as it has ended, with its own pictures and its own stand-in, also while others are being answered. A sentence that was cut off goes together with its other half, and sentences right after each other that belong together may share one. There is a limit to how many run at once, chosen by measuring
- [ ] C-043b Answers may come back in any order. When two change the same step, size or joint, the one for the later sentence stays, as C-040c does for late answers. Undo takes back one sentence at a time
- [ ] C-043c A question knows which sentences others are working on right now, so that nothing is made twice
- [ ] C-043d A sentence about how a piece moves ("the lid opens about 100 degrees") changes the model within 10 s too. Today the quick answer only announces it
- [ ] C-043e `scripts/delay.mjs` shows sentences that ask for no change ("Like this", "Okay") apart from the others, so that the goal is measured on those that do
- [ ] C-043f Measured before and after with `scripts/play-again.mjs` on this session and on two things that are not a stapler, two runs each, as one run can be off by 6 points. The goal of C-040e stays: 6 s in the middle, 15 s at worst, and the models score no lower
  - The stapler half is measured (T-043f-1, `talk-cad/TRIED.md`): 12.0 and 14.6 s in the middle before, 6.3 and 7.4 s now; 51.9 and 40.4 s at worst before, 66.3 and 62.8 s now. Goal missed, score kept. The two other things are still to do

### T-044: A finished answer never lies waiting
James showed his stapler a third time (178 s, at f6e1f06b). The body came out closer than ever, but he said "It's very slow". For 75 s he looked at three plain boxes, although the right shape was ready after 38 s.

**Why:** the first `look`, with six pictures, was asked at 4.9 s and overtaken by his words at 8.4 s. Its answer was complete at 38.4 s and went into the model at 83.4 s. `freeAside()` in `talk-cad/src/app.js` begins with `if (turn) return;`, so what was overtaken only goes in when no other question is running. Someone who keeps talking keeps one running all the time.

| Session | Question | Finished at | In the model at | Lay ready |
| --- | --- | --- | --- | --- |
| third stapler session | look | 38 s | 83 s | 45 s |
| third stapler session | look | 126 s | 153 s | 28 s |
| second session played again at f6e1f06b | look | 11 s | 33 s | 22 s |
| | check | 74 s | 128 s | 54 s |
| | check | 236 s | 281 s | 45 s |
| | look | 229 s | 286 s | 57 s |
| | look | 318 s | never | session ended |
| | check | 356 s | never | session ended |

T-043 lets the answers to several sentences go in side by side. As its card for sending them is written, the first sketch, `look`, `fill` and `check` stay as they are, so this delay would remain.

- [ ] C-044a A failing test first: a `look` is overtaken by words, ends while the answer to those words is still running, and goes into the model right then, not when the other has ended
- [ ] C-044b Its lines go in while they arrive, also when another answer is running. What the person has said or set since then wins, as `src/order.js` decides it for sentences. Nothing they removed comes back
- [ ] C-044c An answer that replaces the rough sketch takes its place in one step, and what the words have added to the sketch since is kept or asked again, as `land()` does today
- [ ] C-044d Undo takes back such an answer as one step, without what the person said in between
- [ ] C-044e When the session ends, a finished answer still goes in. "Stop" gives the model as good as it is known
- [ ] C-044f `scripts/delay.mjs` also shows how long finished answers lay waiting: middle and worst, for each kind of question. The goal is under 1 s
- [ ] C-044g Measured before and after with `scripts/play-again.mjs`, on a stapler session and on two other things, two runs each. The models score no lower

### T-045: An empty start, and pieces that follow the hand
James, as the page opened: "do we have a random stapler in the middle? It doesn't even look like the correct stapler." It was the last part, and its name was still in the title. He had to find "New part" first. Later, about a joint slider: "It doesn't update instantly. When I move it, it then updates after I move it, after I stop moving it".

What happens on each small movement of a slider: `turnJoint()` in `talk-cad/src/app.js` calls `poseJoints()`, `engine.build()`, `draw()` and `save()`. The first one is enough to move the piece. In his film the model moved during the drag, but in jumps. Which of the four takes the time has not been measured yet.

- [ ] C-045a Opening the page shows an empty view, ready to talk to or to show a part to. The last part is one press or one sentence away ("go on with the last one"), with a small picture of it and its name. Nothing is ever lost by this
- [ ] C-045b A reload in the middle of a session, or an update of the app by itself, still brings back the part that was being worked on
- [ ] C-045c Measured first: milliseconds for each of the four calls per movement, on a model of 50 steps with joints
- [ ] C-045d While a slider or a piece is dragged, only its place is worked out and shown, on every frame. Saving, the list of steps, the sizes and the engine come when the hand rests, at most a quarter second later
- [ ] C-045e The sizes shown in the view follow during the drag or fade out, so that they never show the old value beside a moved piece

### T-046: Sculpted shapes: "sheet" and "flow"
James: "It needs to be able to build organic shapes, like interesting stuff." Eight ambitious things were tried at f2175747, first by Claude with today's steps, then by hand with the same steps. A sculpted arm link, a turbine wheel and a ribbed gearbox housing came out well. A game controller, a mouse, a shell chair and a frame that flows did not, and by hand they were not much better. So the engine is the limit there, not Claude. Two abilities are missing:

- one soft skin over several forms that melt into each other, hollow if wanted
- a thin sheet that curves in two directions

**A prototype works.** It is on the local branch `try/shapes` of this repo (not on GitHub): `talk-cad/src/organic.js` (418 lines, plain arithmetic), its steps in `src/kernel.js`, tests in `test/organic.test.js`, the text for Claude in `experiments/shapes/prompt-new.mjs`, all pictures in `experiments/shapes/contact-sheet.jpg`. It works the skin out as smooth patches, and OpenCascade only sews them into a solid, so later cuts and holes work. It was written before gears and bought parts landed, so three files need merging: `src/kernel.js`, `src/model.js`, `test/fields.test.js`.

Measured there, in seconds of processor time: `sheet` 1.6, `flow` 3 to 10 (a coil 26), each later cut 2 to 6. 90% of the walls of the link, mouse and controller are within 0.3 mm of the size asked for; the thinnest places are 3.1 mm of 4 and 1.5 mm of 2. Claude used the new steps rightly in three of four first tries: the chair was convincing at once, the controller came out as two hollow halves with its buttons too low, the frame had ragged thin rims, and for the mouse it did not use them.

- [ ] C-046a `sheet` is a step of the app: in `GUIDE`, in the fields that are known, in the Steps list, with its sizes changeable later, saved, undone and drawn like every other step. This one first
- [ ] C-046b `flow` the same, with a finer grid where a form is thin. A plate thinner than two cells frays today, and thin legs show creases
- [ ] C-046c Both take under 3 s of processor time for a usual body. About two thirds of `flow` is our own arithmetic, so it can be made faster
- [ ] C-046d Later cuts, holes and joints work on them, and STEP, STL and 3MF files of them open. Not tried yet: STEP, and `fillet`, `chamfer` and `shell` on such a body. What cannot work is refused with a plain sentence for Claude
- [ ] C-046e The two sides of a sheet are as far apart at its rim as in its middle. Today it is about 0.1 mm too thick on each side near the rim
- [ ] C-046f Claude picks them by itself for sculpted things, and not for plain ones. The guide's example is none of the test objects
- [ ] C-046g A sweep that is mirrored and blended crashed the kernel twice (`arm_spines` in `experiments/shapes/claude/drone.json` on that branch). A failing step never takes the whole kernel down: it is left out and reported
- [ ] C-046h Tried in the real browser, and on four sculpted things that are not in the prototype, two runs each. `test/kernel.test.js` and the page tests pass
- [ ] C-046i The folder `experiments/` does not come along. What is needed for tests is small and goes to `test/`

### T-047: Ball joints and heavy-duty parts
James, on the arm that Talk CAD makes today: "it could be making ball joints, things like that. Look at industrial robot arms: they're very strong, and they kind of have that different look to them." See D-011.

Today a ball joint can move (several hinges through one point), but nobody can see one: there is no ball, no socket and no ready part for it. And the bought parts end at small servos, NEMA 23 and small ball bearings, so an arm that should carry 10 kg gets the parts of a desk toy.

A ball in a socket holds when the socket reaches past the ball's middle. With the ball's radius R, the neck's radius n and the socket's opening o (a radius, smaller than R), it swings asin(o / R) - asin(n / R) to each side before the neck meets the rim. That is plain geometry with a sharp rim on the ball's surface; a thick rim or a chamfer changes it.

- [ ] C-047a Ready-made ball parts, sized by the thread or the ball: a rod end, a ball stud and a ball with its socket. Each sits right on "a rod with a ball at both ends" and "a camera mount that tilts every way"
- [ ] C-047b The swing a ball joint is given is no more than its neck and socket allow, and Claude is told when it is. It is also told when the socket does not hold the ball, or when the ball has no way in: a socket in two halves, a cap, or an opening only a little smaller than the ball in a material that gives
- [ ] C-047c Heavy-duty bought parts with sizes from public data sheets: a harmonic and a cycloidal reducer, crossed-roller and slewing bearings, larger ball and tapered roller bearings, NEMA 34, and a servo motor with a square flange. Each has its bolt circles, and the reducers their ratio and torque
- [ ] C-047d "How much can it lift" and the check for a weak joint count a reducer: motor torque times ratio times what is lost in it, and never more than the reducer itself can bear
- [ ] C-047e "Make a strong robot arm that lifts 10 kilos at one meter" picks parts that pass that check, two runs of two. Pick two more machines that need such parts, and do not tune on them

Not in here, because experiments are under way outside the factory and will come as tasks of their own: the look and the proportions of industrial arms in the robot arm's note, shapes grown from the load they carry, and the order in which a machine is put together.

### T-048: Machines that nobody wrote a note for
A person can name any machine. `canMove()` in `src/prompt.js` sends the text about joints, ties and motions only when the words hold a word like "hinge" or "wheel", when a note in `src/mechanisms.js` fits, or when the part has joints or more than one group already. Tried at d937d9c4 with plain requests: a sewing machine, a stand mixer, a bench drill, a coffee grinder, a bicycle, a drone, a printing press, a skateboard and a typewriter get neither a note nor that text at the start. A longer list of words would only move the gap.

- [ ] C-048a Claude itself says whether the thing moves, in the rough answer that comes first anyway, and the full question then gets the text. No list of machine names. A mug or a phone case still goes without it. Try it on ten machines and five things that do not move, none of them named above
- [ ] C-048b Where no note fits, Claude writes a short one itself first (bodies, proportions, which joints, what drives what, what must stay clear), and it goes along with the full question. It took 10 s, so it should run beside the rough sketch and not after it
- [ ] C-048c Keep C-048b only if it helps: six machines without a note, two runs each with and without, scored by `scripts/machine-check.mjs` and by eye without knowing which is which. In a first try, one run each, it made a sewing machine and a stand mixer look clearly more like the real thing (22.5 and 21.5 of 25 points against 20 and 19.5), but none of the four passed the machine check, and one of its designs took 81 s of processor time because of thin wires. An older version gained far more from it: a robot arm went from 14 to 21.5
- [ ] C-048d What was wrong in all four is worth a look by itself: a needle bar that hits its foot, a head that tilts only 2 degrees, pieces of one group that hang loose
