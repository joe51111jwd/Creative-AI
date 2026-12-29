// Sends the kept sides of a recording to Claude again, without any words, to
// count how many sides it names right and see which pieces it models.
//   node scripts/replay.mjs <recording folder> [--runs 3] [--truth file.json] [--pieces] [--out .eval/replay]
// The truth file says what each picture shows: {"014":"front","001":"none"}.
// With --pieces each piece is made again from its own pictures after the first full pass, as
// byPiece in src/app.js does. The runs then go one by one, so that four calls stay the most at once.
// The recording is only read. Costs a few Claude calls per run, four runs at a time.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { ask as askClaude } from './ask.mjs';
import { refuseInside } from './read-only.mjs';
import { serve } from './serve.mjs';
import { cutPicture, drawSheet, readyPicture } from './sheet.mjs';
import { loadKernel } from '../test/load-kernel.js';
import { clone, emptyPart, hasInside, lineForPiece, lineReader, modelText, plainWords, stillWanted } from '../src/model.js';
import { applySent, settleSent } from '../src/linkage.js';
import { piecesOf as findPieces } from '../src/pieces.js';
import { buildPrompt } from '../src/prompt.js';
import { knownBefore, newSide, seenAs } from '../src/turned.js';

const OUT = fileURLToPath(new URL('../.eval/replay', import.meta.url));
const AT_ONCE = 4;
const LOOK = 3; // new sides in one look; with the model and a known side that is 5 pictures, and the app sends 6 at most
const ASKS = 8; // as many of its own asks as the app reminds it of
const NONE = 'none';
const SIDES = ['front', 'back', 'left', 'right', 'top', 'bottom', 'inside', NONE];

// The kept sides in the order they were seen, with the time each was kept in milliseconds. The last line of an unfinished recording may be cut short.
export function readViews(folder) {
  const views = [];
  const times = new Map();
  for (const line of readFileSync(path.join(folder, 'events.ndjson'), 'utf8').split('\n')) {
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    if (event?.type !== 'view' || !event.file) continue;
    // As in the app: a better picture of a side keeps the time of the one it replaces.
    const kept = times.get(event.replaces) ?? event.t;
    times.set(event.view, kept);
    const file = path.join(folder, 'views', path.basename(event.file));
    if (existsSync(file)) views.push({ name: path.parse(file).name, file, kept });
    else console.error(`${event.file} is missing, so it is left out.`);
  }
  if (!views.length) throw new Error(`No kept sides in ${folder}`);
  return views.sort((a, b) => a.kept - b.kept);
}

function checkTruth(truth, views) {
  for (const [name, side] of Object.entries(truth)) {
    if (!views.some((v) => v.name === name)) throw new Error(`The truth file names picture "${name}", which the recording does not have`);
    if (!SIDES.includes(side)) throw new Error(`The truth file says "${side}" for picture ${name}. Use one of: ${SIDES.join(', ')}`);
  }
}

// The steps of a part by the group they are in, those without one last.
export function piecesOf(part) {
  const groups = Map.groupBy(part.features, (f) => f.group ?? '');
  const named = [...groups].filter(([group]) => group).map(([group, steps]) => `${group} (${steps.map((f) => f.id).join(', ')})`);
  return [...named, ...(groups.get('') ?? []).map((f) => f.id)].join(', ') || 'nothing';
}

// Asks Claude and hands on each line of the answer. Gives the whole answer, and `failed` says why there is none.
async function askLines({ ask, prompt, images, effort, onLine, onBad }) {
  const reader = lineReader(onLine, onBad);
  try {
    const raw = await ask({ prompt, images, effort, onText: (text) => reader.push(text) });
    reader.push(raw, true);
    return { raw, failed: null };
  } catch (err) {
    // Every other answer would fail the same way, and say nothing about the pictures.
    if (['missing', 'signed_out', 'usage_limit'].includes(err.code)) throw err;
    return { raw: '', failed: err.message };
  }
}

// Asks Claude and puts the lines of the answer on a copy of the part. `onLine` is told what came
// of each. Gives the new part, what could not be used, the steps it touched, whether
// it was `stopped`, and `failed` when the answer did not come in whole.
export async function takeAnswer({ part: before, ask, prompt, images, effort, onLine = () => {} }) {
  let part = clone(before);
  let errors = [];
  const touched = new Set();
  const sent = new Map();
  let stopped = false;
  const { raw, failed } = await askLines({ ask, prompt, images, effort, onLine(line) {
    if (stopped) return;
    const res = applySent(part, line, sent);
    if (res.kind === 'error') errors.push(res.text);
    if (res.changed && ['feature', 'joint', 'tie'].includes(res.kind)) touched.add(res.id);
    onLine(res);
    if (res.kind === 'stop') {
      stopped = true;
      part = clone(before);
    }
  }, onBad: (text) => errors.push(`this line was not valid JSON and was skipped, send it again: ${text.slice(0, 600)}`) });
  if (stopped) errors = [];
  else settleSent(part, sent);
  return { part, errors, touched, stopped, raw, failed };
}

// As in the app: one go at mending what could not be built. Gives the report to send with it, or null when all is well.
export function toRepair(report, { errors, touched }) {
  const problems = [...report.problems.filter((p) => p.id === null || touched.has(p.id)), ...errors.map((text) => ({ id: null, level: 'error', text }))];
  return errors.length || (touched.size && problems.length) ? { ...report, problems } : null;
}

// Does `count` jobs, at most four at a time.
export async function fourAtATime(count, job) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, count) }, async () => {
    while (next < count) await job(next++);
  }));
}

// Where a picture shows a piece, as piecePictures in src/app.js looks it up.
function boxOf(piece, seen) {
  const same = (a, b) => plainWords(a.replaceAll('_', ' ')) === plainWords(b.replaceAll('_', ' '));
  const boxes = Object.entries(seen?.boxes ?? {});
  return [piece.id, piece.name, piece.group].filter(Boolean).map((name) => boxes.find(([of]) => same(of, name))?.[1]).find(Boolean);
}

// The pictures of one piece, cut close where its place in them is known, and the model as it is by now.
async function piecePictures(piece, { part, report }, sheet) {
  let whole = 0;
  const photos = await Promise.all(piece.pictures.map(async (shot) => {
    const data = shot.data ?? readFileSync(shot.file, 'base64');
    const box = boxOf(piece, shot.seen);
    const cut = box && (await sheet.cut?.(data, box).catch(() => null));
    if (box && !cut) whole++;
    return { data: (await sheet.bright?.(cut || data)) ?? (cut || data), text: `${cut ? 'This piece, cut from a picture of the part' : 'A side of the part'}${shot.seen ? `, ${seenAs(shot.seen)}` : ''}.` };
  }));
  return { whole, pics: report.empty ? photos : [...photos, { data: await sheet(report, part), text: modelText(part) }] };
}

// Makes each piece again from its own pictures, four at a time, and puts each whole answer in or
// nothing of it, as makePieces and landPiece in src/app.js do.
//   shots() gives the kept pictures from old to new, each with its `file` or `data` and what was `seen` in it
//   sheet(report, part) draws the model; sheet.cut and sheet.bright, where there are any, cut and brighten a picture
//   now() gives { part, report }, and land() takes the new ones; the part is never changed in place
// Gives how many pieces there are in `all` and how many were `asked` for, the pictures sent `whole` though they have a box, and why
// pieces stayed `unchanged`. Null when there are fewer than two pieces.
export async function makePieces({ shots, now, land, ask, promptFor, sheet, kernel, effort = 'low', keepReply = () => {} }) {
  const ids = findPieces(now().part, shots()).map((p) => p.id);
  if (ids.length < 2) return null;
  const own = { all: ids.length, asked: 0, whole: 0, unchanged: [] };

  // Gives why the piece stays as it was.
  async function makePiece(id) {
    const found = findPieces(now().part, shots()).find((p) => p.id === id); // as it is by now
    if (!found?.pictures.length) return 'no picture shows it';
    const { pictures: _, ...piece } = found;
    const { pics, whole } = await piecePictures(found, now(), sheet);
    own.whole += whole;
    own.asked++;
    const was = now().part;
    const held = [];
    const errors = [];
    const answer = await askLines({ ask, prompt: promptFor('piece', pics, piece), images: pics.map((p) => p.data), effort, onLine: (line) => held.push(line), onBad: (text) => errors.push(`not readable as JSON: ${text.slice(0, 200)}`) });
    keepReply('piece', id, answer);
    if (answer.failed !== null) return answer.failed;
    const { part } = now();
    const draft = clone(part);
    const names = {};
    const touched = new Set();
    const sent = new Map();
    for (const given of held) {
      if (given.say || given.ask || given.seen || given.empty) continue;
      if (given.stop) return 'the answer stopped';
      const { line } = lineForPiece(given, piece, draft, names);
      if (!line || !stillWanted([line], was, part).length) continue;
      const res = applySent(draft, line, sent);
      if (res.kind === 'error' && !line.remove) errors.push(res.text);
      if (res.changed && ['feature', 'joint', 'tie'].includes(res.kind)) touched.add(res.id);
    }
    if (errors.length) return errors.join('; ');
    settleSent(draft, sent);
    const report = kernel.build(draft, { fine: true });
    if (report.problems.some((p) => p.level === 'error' && touched.has(p.id))) return 'the new version could not be built, so the earlier one was kept';
    land({ part: draft, report });
    return null;
  }

  await fourAtATime(ids.length, async (i) => {
    const reason = await makePiece(ids[i]);
    if (reason) own.unchanged.push(`${ids[i]}: ${reason}`);
  });
  return own;
}

// One session without words. `sheet` draws the model as it was last built, and `sheet.cut`,
// where there is one, cuts a box out of a picture.
async function replayOnce({ views: all, ask, sheet, kernel, byPiece }) {
  const views = all.map((v) => ({ ...v })); // each run sees its own sides in them
  let shown = views; // those without the part are dropped, as in the app
  let part = emptyPart();
  let report = null;
  const [talk, asks, named, replies, failed] = [[], [], {}, [], []];
  const began = performance.now();
  const seconds = { first: null, pieces: null, all: null };
  const time = () => (performance.now() - began) / 1000;
  const known = new Set();
  let own = null;

  const promptFor = (task, pics, piece) => buildPrompt({ part, talk, pictures: pics.map((p) => p.text), report, task, lastAsk: piece ? '' : asks.at(-1), asks: asks.slice(-ASKS), piece });
  const keepReply = (task, about, { raw, failed }) => failed === null && replies.push(`---- ${task} ${about}\n${raw}\n`);

  // Gives what the answer could not do, and the steps it touched.
  async function send(task, sides, effort) {
    const picture = (view, text) => ({ view, data: readFileSync(view.file, 'base64'), text });
    const pics = sides.toReversed().map((view) => picture(view, newSide(view, shown)));
    const earlier = sides.length && knownBefore(sides.at(-1), shown);
    if (earlier) pics.push(picture(earlier.view, earlier.text));
    if (task !== 'repair' && report && !report.empty) pics.unshift({ data: await sheet(report, part), text: modelText(part) });
    const viewOf = (n) => pics[n - 1]?.view; // the MODEL picture has none
    const about = sides.map((v) => v.name).join(' ');
    const answer = await takeAnswer({ part, ask, prompt: promptFor(task, pics), images: pics.map((p) => p.data), effort, onLine(res) {
      if (res.kind === 'say') talk.push({ who: 'claude', text: res.text });
      if (res.kind === 'ask') asks.push(res.text);
      if (res.kind === 'empty') {
        for (const view of res.numbers.map(viewOf).filter(Boolean)) {
          named[view.name] = NONE;
          shown = shown.filter((v) => v !== view);
        }
      }
      if (res.kind === 'seen') {
        for (const { picture: n, ...seen } of res.pictures) {
          const view = viewOf(n);
          if (!view || (view.seen?.sure && !seen.sure)) continue; // as in the app, a doubt does not undo what was sure
          view.seen = { ...(view.seen?.boxes && { boxes: view.seen.boxes }), ...seen }; // the boxes may be left out the second time
          named[view.name] = seen.side;
        }
      }
    } });
    keepReply(task, about, answer);
    if (answer.failed !== null) failed.push(`${task} ${about}`.trim() + `: ${answer.failed}`);
    part = answer.part;
    report = kernel.build(part, { fine: true });
    return { ...answer, whole: answer.failed === null && !answer.stopped };
  }

  // Of the sides sent so far, without those that do not show the part.
  const shots = () => views.filter((v) => named[v.name] && named[v.name] !== NONE);

  // Without requests of their own, the pieces are all made once the last new one is in.
  function notePieces() {
    const fresh = findPieces(part).filter((p) => !known.has(p.id));
    fresh.forEach((p) => known.add(p.id));
    if (fresh.length) seconds.pieces = time();
  }

  for (let i = 0; i < views.length; i += LOOK) {
    const answer = await send(i ? 'look' : 'fill', views.slice(i, i + LOOK), 'low');
    const { whole } = answer;
    const mend = toRepair(report, answer);
    if (mend) {
      report = mend;
      await send('repair', [], 'medium');
    }
    if (!i && whole) seconds.first = time();
    notePieces();
    if (!i && whole && byPiece) {
      own = await makePieces({ shots, now: () => ({ part, report }), land: (made) => ({ part, report } = made), ask, promptFor, sheet, kernel, keepReply });
      if (own) seconds.pieces = time();
      findPieces(part).forEach((p) => known.add(p.id));
    }
  }
  seconds.all = time();
  const picture = report.empty ? null : await sheet(report, part);
  return { named, pieces: piecesOf(part), failed, unchanged: own?.unchanged ?? [], own: byPiece ? (own ?? { asked: 0, whole: 0 }) : null, seconds, steps: part.features.length, problems: report.problems, part, replies, picture };
}

const percent = (right, all) => `${all ? Math.round((right / all) * 100) : 0}% (${right} of ${all})`;

const after = (s) => (s === null ? 'never' : `after ${s.toFixed(1)} s`);

function describeRun(run, n) {
  const { seconds, steps, problems, own, unchanged } = run;
  const count = (level) => problems.filter((p) => p.level === level).length;
  return [
    `Run ${n}: first full pass ${after(seconds.first)}, every piece made ${after(seconds.pieces)}, all sides worked in ${after(seconds.all)}`,
    `Run ${n}: ${steps} steps, kernel errors ${count('error')}, warnings ${count('warning')}`,
    ...problems.map((p) => `  ${p.level}${p.id ? ` in ${p.id}` : ''}: ${p.text}`),
    ...(own ? [`Run ${n}: ${own.asked} pieces asked for on their own${own.whole ? `, with ${own.whole} pictures sent whole that could not be cut close` : ''}`] : []),
    ...unchanged.map((text) => `  kept as it was, ${text}`),
  ];
}

// The table, the share that is right and the pieces, as text.
export function describe(views, truth, runs) {
  const columns = ['picture', ...(truth ? ['shows'] : []), ...runs.map((_, i) => `run ${i + 1}`)];
  const mark = (view, side) => (truth?.[view.name] ? (side === truth[view.name] ? ' ✓' : ' ✗') : '');
  const rows = views.map((v) => [v.name, ...(truth ? [truth[v.name] ?? '?'] : []), ...runs.map((r) => `${r.named[v.name] ?? '-'}${mark(v, r.named[v.name])}`)]);
  const widths = columns.map((c, i) => Math.max(c.length, ...rows.map((r) => r[i].length)));
  const lines = [columns, ...rows].map((r) => r.map((cell, i) => cell.padEnd(widths[i])).join('  ').trimEnd());
  if (truth) {
    const shown = views.filter((v) => truth[v.name] && truth[v.name] !== NONE);
    const right = runs.map((r) => shown.filter((v) => r.named[v.name] === truth[v.name]).length);
    const each = right.map((n, i) => `run ${i + 1} ${percent(n, shown.length)}`).join(', ');
    lines.push('', `Named right, of the pictures that show the part: ${percent(right.reduce((a, b) => a + b, 0), shown.length * runs.length)}. ${each}`);
  }
  lines.push('', ...runs.map((r, i) => `Pieces in run ${i + 1}: ${r.pieces}`));
  runs.forEach((r, i) => r.failed.forEach((text) => lines.push(`No whole answer in run ${i + 1}, ${text}`)));
  lines.push('', ...runs.flatMap((r, i) => describeRun(r, i + 1)));
  return lines.join('\n');
}

// `openSheet` gives each run its own way to draw its model.
export async function replay({ folder, runs = 3, truth = null, out = OUT, ask = askClaude, openSheet, pieces = false }) {
  if (!Number.isInteger(runs) || runs < 1) throw new Error('--runs needs a whole number from 1 up');
  refuseInside(folder, out);
  const views = readViews(folder);
  if (truth) checkTruth(truth, views);
  mkdirSync(out, { recursive: true });
  const base = path.join(out, path.basename(path.resolve(folder)) + (pieces ? '-pieces' : ''));
  const done = [];
  const job = async (i) => {
    const { replies, picture, ...run } = await replayOnce({ views, ask, sheet: await openSheet(), kernel: await loadKernel(), byPiece: pieces });
    done[i] = run;
    writeFileSync(`${base}-${i + 1}.json`, JSON.stringify(run, null, 1));
    writeFileSync(`${base}-${i + 1}-replies.txt`, replies.join('\n'));
    if (picture) writeFileSync(`${base}-${i + 1}.jpg`, picture, 'base64');
    else rmSync(`${base}-${i + 1}.jpg`, { force: true }); // one of an earlier replay
  };
  if (pieces) for (let i = 0; i < runs; i++) await job(i);
  else await fourAtATime(runs, job);
  const text = describe(views, truth, done);
  writeFileSync(`${base}.txt`, `${text}\n`);
  return { text, runs: done };
}

// Draws models on an open page, one at a time, because pieces made side by side share it. `ready` makes a whole picture
// ready to send as the app does, with the `box` its part is in, if known.
export function sheetsOn(page) {
  let last = Promise.resolve();
  const sheet = (report, part) => (last = last.then(() => drawSheet(page, report, hasInside(part))));
  return Object.assign(sheet, { cut: (data, box) => cutPicture(page, data, box), ready: async (data, box) => (await readyPicture(page, { data, box })).data });
}

// Opens a browser to draw models in, for as long as `work` takes.
export async function withSheets(work) {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const server = await serve(0);
  const browser = await chromium.launch();
  const openSheet = async () => {
    const page = await browser.newPage();
    await page.goto(`http://localhost:${server.address().port}/scripts/photo.html`);
    return sheetsOn(page);
  };
  try {
    return await work(openSheet);
  } finally {
    await browser.close();
    server.close();
  }
}

async function main() {
  const { values: opt, positionals: [folder] } = parseArgs({
    allowPositionals: true,
    options: { runs: { type: 'string', default: '3' }, truth: { type: 'string' }, pieces: { type: 'boolean', default: false }, out: { type: 'string', default: OUT } },
  });
  if (!folder) throw new Error('Say which recording: node scripts/replay.mjs <recording folder>');
  const truth = opt.truth ? JSON.parse(readFileSync(opt.truth, 'utf8')) : null;
  console.log((await withSheets((openSheet) => replay({ folder, runs: +opt.runs, truth, out: opt.out, openSheet, pieces: opt.pieces }))).text);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main().catch((err) => {
    console.error(err.message);
    process.exit(1); // the other runs may still be waiting for an answer
  });
}
