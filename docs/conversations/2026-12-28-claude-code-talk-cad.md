# Talk CAD: build it, make it record on his Mac, get the shape right, move it here

## Header
- Date and time: 2026-12-28, finished about 19:45 America/New_York
- Agent: Claude Code, in a cloud session
- Session or chat link: in the commit trailers
- Related PRs, issues, commits: `55808e5`, `7b86dfd`, `802e395`, `eed3e19` on branch `claude/talk-cad`. No PR yet.
- Board cards touched: T-007 (done), T-008, T-009, T-010 (backlog)
- Status when this was written: handed off to a local session

## What James asked
1. Build an app that models a real part from a camera, a ruler and talking. He said: "I can hold a part up to a camera describe it or to around and as I do that, it will model the entire thing out cat no no three skin needed. All I need is like a ruler and I can hold up measurements next to it and it can model it as I speak." ("cat no no three skin" is dictation for "CAD, no 3D scan".)
2. Make it run on his computer and record everything. He said: "Let's make this something that is not just a Claude artifact, but something that runs on my computer. I want you to make it record all the data and actually record the entire thing once I start it, so that we can go back and actually see what we need to fix."
3. Correction on where the data goes: "No, it doesn't need to be sent to Claude. Just have it record all of it, and then you can go back in, and we can have the Software Factory and agents tackle all the problems."
4. What the recording must answer: "What creates what output? What are we taking? How many screenshots are we taking a second? We need the actual entire video as well, at 60 FPS or whatever."
5. Direction for the modelling: "right now, focus on the actual shape rather than the length. That's one of the biggest upgrades we need to make."
6. "Give me a chat summary to make this a local chat." This entry and `HANDOFF.md` are that summary.
7. Move the work to this repo: "Make sure that the whole repo has everything in it. What I want you to do is move all this stuff over to a new repo that I'm going to make for you. It's called Creative-AI."

## What James referred to
- **The Claude artifact:** the first version, a page inside Claude. [REDACTED: private claude.ai link]. It still has the older version, without recording or the shape changes.
- **Repos and projects:** `joe51111jwd/TEMP` (private) is where Talk CAD was built, on branch `claude/dreamy-keller-sq229j`, folder `talk-cad/`. That copy was left in place. `joe51111jwd/Creative-AI` is this repo. It was public when this was written.
- **"Software Factory":** something he wants to fix the problems found in recordings. Nothing with that name turned up in his repos or earlier sessions. Ask him what it is.
- **"This computer":** his Mac. The cloud session could not reach its files, so nothing has been run there by an agent.

## Decisions and preferences stated
- Decision: recordings stay on his computer. Nothing is sent to Claude unless "Build the model live with Claude" is ticked, and it is off by default.
- Decision: record as much as possible, with full video, so agents can fix problems from evidence.
- Decision: this repo should be private. He said: "make it private".
- Decision: shape comes before length. Settle the outline, holes, slots and how pieces join, then measure.
- Preference: he cares about speed. He asked "How fast can you do that?"

## What was done
- `55808e5`, `7b86dfd`: the app. Camera, voice, ruler reading, live CAD model, STEP and STL export.
- `802e395`: runs locally from `start.command`. Records camera with sound at up to 60 fps, the screen at 30 fps, 2 full-size stills a second, about 4 checks a second for a new side, and every event linked to its cause. It also saves the exact request Claude would have been sent. `review.html` plays a session back.
- `eed3e19`: the prompt settles shape first and asks for unseen sides before measurements. The model is compared with the part once, unprompted. One badly closed line no longer loses a whole answer.
- Moved here with its commits. All 50 files are byte-identical to the originals.
- Checked from a clean clone: install and start worked, 58 of 58 tests passed.
- Not done on purpose: other projects in `TEMP` were not copied. This repo is public and some of them hold private business notes. He was asked about them.

### Shape results
Rendered pictures, no ruler, no sizes spoken. The score is how much the model overlaps the true part after scaling to the same size. Range over 2 runs, after the self-check:

| Part | Score |
| --- | --- |
| Bracket with a brace | 99% |
| Stepped pulley | 94 to 95% |
| Pipe clamp | 92% |
| Lever with a forked end | 85% |
| Open case with posts inside | 79 to 84% |

The mean went from 88.4% (old prompt, no self-check) to 90.5% (new prompt with it). The same part can differ by up to 11 points between runs, so the prompt change alone may be noise. The self-check raised the mean from 87.8% to 90.5% over 10 runs and made none worse.

### Not tested
- A real camera, microphone, voice or part. Everything used simulated ones.
- macOS. `start.command` ran on Linux only.
- 1080p at 60 fps. 60 fps was confirmed at 640 by 360 only.

## Open questions and next steps
- [ ] Next step: James records two or three real parts, then an agent works through them (T-008).
- [ ] Question for James: should Talk CAD be the product in `PROJECT_BRIEF.md`? Blocks: T-001, and any milestone for T-008 to T-010.
- [ ] Question for James: what is the Software Factory, and where does it live?
- [ ] Next step for James: switch this repo to private in GitHub settings. The cloud session was refused (403) when it tried.
- [ ] Question for James: which other `TEMP` projects, if any, belong here?

## Glossary of James's shorthand
- "cat", "three skin": CAD, 3D scan (dictation errors)
- "screenshots": the still pictures taken from the camera
- "the length": measured sizes, as opposed to the shape

## Update log
- 2026-12-28, later: James corrected the default. He said: "it should be making the part as I say it, so I can see how good or bad it is, not just recording it and then we go back and we make the CAD later. That's not what we want to do." This replaces the first decision above about building being off by default. Recordings still stay on his computer. See D-006 and T-011.
