# Recordings

Each session is one folder, `recordings/<date>-<time>/`. Start with `SUMMARY.md`; it is written for people and agents alike. Nothing here is ever committed to git. The app does not upload recordings; when it builds live, the words and pictures in `requests/` are what went to Claude, and the browser may have sent your voice to its maker to turn it into words. With "Only record, do not build" ticked, nothing goes to Claude and the voice is turned into words on this computer.

**Delete** in the list of recordings moves the folder to the Mac's Trash. To put it back, drag it into `recordings/`. If the Trash already held one of the same name, the folder gets a number at the end, and works under that name too.

| File | What it is |
|---|---|
| `SUMMARY.md`, `summary.json` | rates, problems the person marked, errors, and what led to what. Under each marked problem (`marks` in the JSON): the words around it, the model as it stood, the last request to Claude and any build problems. "Sides Claude saw" (`sides` in the JSON) has when each side was first seen for sure, and the kept pictures no `seen` event names |
| `session.json` | when, which browser, screen and app version, plus `name` and `notes`: what the person said the part was and what should have been right |
| `camera-1.mp4` | the camera with the microphone, meant to hold every frame. If it holds less than two thirds of the frames the page showed, `SUMMARY.md` says so under the film; `frames` and `shown` in the JSON are the two counts. A new number starts if the camera is changed |
| `screen-1.mp4` | the whole page as it looked, at most 10 frames a second to leave more room for the camera film. No wider than 2560 or taller than 1440. `model-1.mp4` instead if sharing the tab was declined or the browser could not film it |
| `model-1.mp4` alone | a session made by talking, with no camera: the 3D view with the microphone |
| `stills/000001.jpg` | full-size pictures, 2 a second |
| `views/001.jpg` | the sides the app itself noticed and kept |
| `requests/001.json` | everything Claude was sent, or would have been: `prompt` word for word, plus the part, talk and pictures it was made from |
| `requests/001-1.jpg` | the pictures that went with that request, in order |
| `models/001.jpg`, `.json` | the model after the request with the same number, from six sides (and cut open, when it has a hollow body or a spring), and as data (only when building live). A repair is included in the request it repairs, so it has no model of its own |
| `parts/1.json` | a part that was finished before “next part” or New part in the same recording, numbered in order. Only when building live, and only if there was one. `review.html` opens each of them |
| `frames.csv` | one line per camera frame the page drew: time, capture time, running count, size |
| `events.ndjson` | everything that happened, one JSON object per line |
| `project.json`, `model.step`, `model.stl` | the part as it stood when recording stopped. `review.html` saves the last two, and opens the first to go on working on it. The lists of recordings show the name of this part where the person typed none. When building live, `project.json` is written as soon as the films end, and again once the model is finished. A recording that was cut off before Stop has none of them: there `review.html` opens the newest of `models/` that can be read. It also does that when the page was closed after Stop and a newer model was made by then |

## Time

Every `t` is milliseconds since the recording began. A film begins at the `t` of its `film-start` event, so the picture at time `t` is `(t - starts_ms) / 1000` seconds into the film:

```
ffmpeg -ss 12.34 -i camera-1.mp4 -frames:v 1 frame.png
```

## Events

Each has `id`, `t`, `type` and usually `cause`, the `id` of what led to it. Follow `cause` upward to answer "why did this happen?" and search for a `cause` to answer "what did this do?".

| Type | Meaning |
|---|---|
| `partial`, `words` | what speech recognition made of the voice so far, and its final version |
| `heard` | words the app acted on (`via` voice, typed or measured), then `command` or `edit` if they were handled on the spot |
| `still` | a still, with `sharp` (higher is sharper) and `moved` (0 is steady) |
| `view` | the app decided this was a new side. `box`, when known, says where the whole part is, from what moved: `[x, y, w, h]` as fractions of the picture, from the top left corner |
| `side` | a side was ticked under "Show every side", once for each: `by` is `said` when the person named it, or `picture` when Claude saw it in one |
| `mark` | the person marked a problem. Look at the seconds before it |
| `request` | Claude was asked, or would have been (`sent: false`). `task` is what for: `rough`, `words`, `fill`, `look`, `check`, `repair`, `piece` (with the first step of that piece in `piece`), or `talk` when only recording. `model` is the one that was asked; when that one was not to be had, the usual one answered, and `model` of the `reply` says so. `causes` lists every phrase and picture behind it |
| `overtaken`, `landed` | the person spoke while the pictures were being worked out, so that went on to the side, and later its result began to go in (`lines` is how many were waiting). With `task` `repair`, a repair that had changed nothing yet was dropped. With `task` `rebuild`, the answer was all in and only the CAD engine was still at it, so the words did not wait for that |
| `dropped` | the late answer to `task` that was to fill in the rough sketch was left out, for the reason in `why`: words had made another model of it since. `lines` is how many were waiting |
| `line` | one line of Claude's answer, and whether it was applied. `refused` is a line about something outside the one piece that was asked for. `empty` lists the pictures of that request, by number, that do not show the part: those sides were dropped, though their files stay in `views/` |
| `line` | one line of Claude's answer, and whether it was applied. `empty` lists the pictures of that request, by number, that do not show the part: those sides were dropped, though their files stay in `views/` |
| `seen` | what Claude says one picture of a `request` shows. `picture` is its number there and `view` the kept side it stands for, or null if none was kept. `side` is `front`, `back`, `left`, `right`, `top`, `bottom` or `inside`, in the frame of the model. `open` says whether a moving piece stands open, `pieces` which pieces show, and `sure` is false when it could not tell. `boxes`, when given, says where pieces are in that picture: `[x, y, w, h]` as fractions of it, from the top left corner |
| `seen` | what Claude says one picture of a `request` shows. `picture` is its number there and `view` the kept side it stands for, or null if none was kept. `side` is `front`, `back`, `left`, `right`, `top`, `bottom` or `inside`, in the frame of the model. `open` says whether a moving piece stands open, `pieces` which pieces show, and `sure` is false when it could not tell. A later sure answer for the same `view` replaces an unsure one, never the other way round |
| `reply` | the whole answer, with `first_ms` and `ms` |
| `build` | the CAD engine rebuilt the part: time, volume, size, problems, and the whole part as data |
| `check` | the look for parts that stick out, springs without room and loose pieces, after the build it follows: time and warnings. Missing when a newer build came first |
| `model` | the model as it stood after a request |
| `part` | a finished part was put aside because the person began another: its `file` in `parts/` and its `name` |
| `kept` | a check left the model worse, so the one from before it was put back. `before` and `after` each have the number of `errors` and of `warnings` about loose pieces, parts through a wall, cuts that miss the part, hollow bodies left solid and springs inside the solid of a body. The `cause` is the request |
| `shown` | words the page put on screen |
| `stats` | once a second: how many of everything, sound level, dropped frames, how busy the page was |
| `stop` | the films end here. When building live, the model may still be finished after it |
| `press`, `mic`, `speech`, `visible`, `resize`, `error` | what they sound like |

## Working from a recording

1. Read `SUMMARY.md`: the notes, the marks and the errors say what to fix.
2. Look at the sharpest stills and `views/` to see the real part.
3. Open the `requests/*.json` around a mark. The `prompt` and pictures are exact, so running them again reproduces what the app would do.
4. If the pictures do not show what Claude needed, the fault is in choosing pictures (`src/camera.js`, `pictures()` in `src/app.js`). If they do, it is in the prompt (`src/prompt.js`) or the CAD steps (`src/kernel.js`).

`node scripts/summary.mjs recordings/<id>` writes the summary again.

`node scripts/delay.mjs recordings/<id> [recordings/<another>] [--list]` prints how long a sentence took to change the model, in the middle and at worst, how many changed nothing, and how much of the time went to each kind of request and to the rebuild; two recordings stand side by side. The first rows are over all sentences. The rows "asks for a change" leave out those that ask for none, so judge the goal for the delay on these. A sentence asks for none when it is

- only a remark ("okay", "um"), unless it may answer a yes or no question of Claude
- only pointing or announcing to show something, without a thing, a side, a size or an action ("like this")
- a command that the app handled itself
- answered alone and in words only, unless it has a size or a word for a change in it

When in doubt it counts as asking for a change.

Under a kind of request whose answers were put aside while another one ran (`overtaken` or `landed`), three more rows tell what became of the finished ones:

- "finished, then waited": from `reply` to `landed`, middle and worst, and 0 when it began to go in before the answer was complete. The goal is under 1 s
- "finished, never went in": it would have changed the model, but the recording ended without it
- "finished, not needed": it never went in either, but a newer request of the same kind was sent, words had made another model since (`dropped`), or it had no line that changes the model

`--list` also prints each sentence with its group and why, its seconds, and what made its first change: the task of the request, or `edit` or `command` when the app did it on the spot.

`node scripts/play-again.mjs recordings/<id> [--until 30] [--out .eval/play-again]` plays a recording into the app as a session: its film as the camera, its sound as the microphone, and the words when they were said or typed. The new recording is made in the out folder, to set beside the old one with `delay.mjs`. It takes as long as the session did and makes as many real Claude calls, so play one once for each change that matters. It needs `ffmpeg`. The copies of the film are deleted at the end; the new recording shows the same face, so it is as private as the old one.

`node scripts/say-case.mjs shape-bottle --out .eval/say/bottle [--words lines.txt]` makes such a session of any thing in `scripts/eval-cases.mjs`, from words alone, for `play-again.mjs` to play. So a change can be timed on more than the things that were filmed. The words are those of the case, or one sentence on each line of the file. `node scripts/say-case.mjs shape-bottle --score .eval/play-again/<id>` then scores the finished model against the true thing. For round shapes that takes a few minutes.

`node scripts/replay.mjs recordings/<id> [--runs 3] [--truth file.json]` sends the pictures in `views/` to Claude again without any words, with the same notes on time and the last known side as the app, and prints which side it named in each, how many are right, and the pieces each run modelled. The truth file says what each picture shows, such as `{"014":"front","001":"none"}`, with `none` for a picture without the part. The answers go to `.eval/replay` (or `--out`), never into the recording; keep truth files there too, since they are not to be committed either.
`node scripts/replay.mjs recordings/<id> [--runs 3] [--truth file.json] [--pieces]` sends the pictures in `views/` to Claude again without any words, and prints which side it named in each, how many are right, and the pieces each run modelled. The truth file says what each picture shows, such as `{"014":"front","001":"none"}`, with `none` for a picture without the part. The answers go to `.eval/replay` (or `--out`), never into the recording; keep truth files there too, since they are not to be committed either.

It also prints the seconds until the first full pass was in and until every piece was made, the number of steps, and the errors and warnings of the kernel, and saves the last MODEL picture of each run as a JPEG to lay beside the photos. With `--pieces` each piece is made again from its own pictures after the first full pass, at most four at the same time; those files have `-pieces` in their name. Without `--pieces`, every piece is made once the answer that brought the last new one is in. To compare the times, use `--runs 1` both ways: without `--pieces` up to four runs go side by side and slow each other down.

`node scripts/catch.mjs recordings/<id> [--from 0:00] [--to 1:00] [--movements]` plays the camera film through the camera code as it is now, in the installed Chrome, and prints how many pictures it keeps, how many a minute, the longest gap, and how many the recording itself had kept. The pictures go to `.eval/catch/<id>` (or `--out`), named by their minute and second in the film. A whole film is played in three stretches side by side, so it takes a third of its length. With `--movements` it also lists when each movement the camera code finds starts and ends in the film and how many frames it has, and saves those frames as `movement-<minute>-<second>.jpg` beside the others. A movement that runs over the border of two stretches is listed as two.
`node scripts/resend.mjs recordings/<id> 004 030 [--runs 3] [--movement picture.jpg]` sends the saved requests with those numbers to Claude again, with today's instructions and today's drawing of the model, and one repair if something could not be built. For each run it prints which bodies are hollow, which springs lie inside solid material, which parts stick out, and what could not be built. The model before and after each run (`<id>-004-1-before.jpg`, `<id>-004-1-after.jpg`), the part and the answers go to `.eval/resend` (or `--out`), never into the recording. The kernel report is made anew too, so it can hold warnings the app did not know then. Requests about one piece (`task` `piece`) cannot be sent again.
With `--movement .eval/catch/<id>/movement-<minute>-<second>.jpg` that picture goes along as in the app, with "it goes like this" as the newest words, and the joints and ties before and after each run are printed too. Requests with the task `rough`, `piece`, `repair` or `judge` are refused, as they never carry a movement.

`node scripts/sides.mjs recordings/<id> [--truth file.json] [--from 90 --to 150]` plays `camera-1.mp4` through `src/camera.js` in real time, and prints when each picture was kept and the longest gap. The truth file lists moments that must be caught, in seconds of the film, such as `{"front":[215,222]}`. A span starts with nothing kept, so only a whole film gives the true count. The pictures go to `.eval/sides` (or `--out`), never into the recording.

## From a recording to a practice set

A practice set is a real thing that changes to the app are tried on: pictures of its sides, and an answer file that says what it really looks like. Any recording made while building live can become one.

1. If the thing is blind, meaning it is only scored and never looked at or tuned on, get its blind score first. Once it is a practice set it can't be blind any more. See `--blind` in `scripts/verdict.mjs`. Machines made from words have blind ones as well: `node scripts/machines.mjs --blind` runs only those and prints just their scores and times, never what failed.
2. `node scripts/practice-from.mjs recordings/<id> <name>` makes `recordings/practice-<name>/`. It takes the best picture of each side Claude named, closed and open, ten at most, and copies them into `whole/`. The recording is not changed, and a folder that is already there is never written over.
3. Look at the pictures. Claude can name a side wrong: rename or delete such a picture, and its line under `pictures` in `answer.json`.
4. Fill in `answer.json`. Trace each piece in one picture that shows the thing from the side and at rest, as `[x, y]` points in pixels, under `outlines`. Add `tilt_deg`, the widths under `width_over_length`, and under `parts` what a good model has. Go by the real thing, not by the model the app made. The format, with an example, is at the top of `scripts/outline-score.mjs`. To score only the shape, take `parts` out.
5. Check it: `node scripts/outline-score.mjs recordings/practice-<name>/answer.json recordings/<id>/project.json` names any slip in the answer, and scores the model from the recording.

A set whose `outlines` or `parts` are still empty is not ready to be scored (`toFillIn` in `scripts/practice-from.mjs`).

These folders are private, as recordings are. Never commit or upload them.
