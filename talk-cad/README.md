# Talk CAD

Hold a real part up to the camera, turn it around, put a ruler on it and say what it is. An exact, editable CAD model builds itself beside the camera while you talk. No 3D scan.

- **Say it:** "It's a bracket, sixty millimetres wide, four mil plate, two six mil holes forty apart."
- **Show it:** new sides are noticed and modelled as you turn the part, even if you say nothing. Once a few sides are in, the shape is checked against all of them.
- **Measure it:** lay a ruler on the part and Claude reads it, or freeze the picture and drag marks for a more careful reading.
- **Fix it:** say "make the wall three millimetres", or type over any size. "Undo" and "check it" work by voice too.
- **Save it:** STEP for any CAD program, STL for printing, or a project file to open here again.

Sizes Claude has judged by eye are marked as guesses, and it asks for the one that matters most next. A size you said or measured is never replaced by a guess.

## How it works

```
camera, mic ──> app.js ──> prompt.js ──> Claude ──> one JSON line per change
                  ^                                        │
                  │                                  model.js applies it
              viewer.js <── kernel.js in worker.js <───────┘
```

The part is a list of named sizes and a list of steps (extrude, hole, fillet and so on) that refer to them. Claude streams changes to that list, and each line is rebuilt the moment it arrives. The solid comes from OpenCascade through [replicad](https://replicad.xyz), so it is real CAD geometry and not a mesh. Simple edits such as "wall thickness four mil" never leave the page.

| File | What it does |
|---|---|
| `src/app.js` | runs the session |
| `src/model.js` | sizes, steps, expressions, numbers out of speech |
| `src/kernel.js` | builds the solid from the steps |
| `src/prompt.js` | everything Claude is told |
| `src/recorder.js`, `record-panel.js`, `trace.js`, `review.js` | recording a session and watching it back |
| `src/camera.js`, `voice.js`, `measure.js`, `viewer.js`, `panel.js` | the parts of the screen |

## Running it on your computer

Double-click `start.command` on a Mac, or:

```
npm install
npm run vendor     # bundles the CAD kernel and three.js into vendor/
npm run serve      # http://localhost:4747, in Chrome
```

Run this way it **records**: the camera at up to 60 frames a second, your voice, the screen, stills, and every event with what caused it, into `recordings/`. [RECORDINGS.md](RECORDINGS.md) explains the files. Nothing is sent to Claude unless you tick "Build the model live with Claude", which uses the Claude Code CLI signed in on this computer. Pages under `review.html` play a recording back.

The published page is a Claude artifact instead: it uses the viewer's own Claude account, needs no key, and never records.

```
npm test           # kernel, logic, and the whole page in Chromium (needs Playwright)
npm run eval       # accuracy check against rendered parts; makes real Claude calls
```

## Limits

- A ruler read from a picture is good to about a millimetre, and only where it touches the part. Say or measure the sizes that matter.
- Threads are recorded by name on the hole and are not cut into the model.
- Best for made things: plates, brackets, housings, shafts, flanges. Free-form shapes come out as approximations.
- It will not model weapons or parts of them.
