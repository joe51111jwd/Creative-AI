// Sends the kept sides of a recording to Claude again, without any words, to
// count how many sides it names right and see which pieces it models.
//   node scripts/replay.mjs <recording folder> [--runs 3] [--truth file.json] [--out .eval/replay]
// The truth file says what each picture shows: {"014":"front","001":"none"}.
// The recording is only read. Costs a few Claude calls per run, four runs at a time.
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { ask as askClaude } from './ask.mjs';
import { serve } from './serve.mjs';
import { drawSheet } from './sheet.mjs';
import { loadKernel } from '../test/load-kernel.js';
import { applyLine, clone, emptyPart, hasInside, lineReader, modelText } from '../src/model.js';
import { buildPrompt } from '../src/prompt.js';

const OUT = fileURLToPath(new URL('../.eval/replay', import.meta.url));
const AT_ONCE = 4;
const LOOK = 3; // new sides in one look
const ASKS = 8; // as many of its own asks as the app reminds it of
const NONE = 'none';
const SIDES = ['front', 'back', 'left', 'right', 'top', 'bottom', 'inside', NONE];

// The kept sides in the order they were seen. The last line of an unfinished recording may be cut short.
export function readViews(folder) {
  const views = [];
  for (const line of readFileSync(path.join(folder, 'events.ndjson'), 'utf8').split('\n')) {
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    if (event?.type !== 'view' || !event.file) continue;
    const file = path.join(folder, 'views', path.basename(event.file));
    if (existsSync(file)) views.push({ name: path.parse(file).name, file });
    else console.error(`${event.file} is missing, so it is left out.`);
  }
  if (!views.length) throw new Error(`No kept sides in ${folder}`);
  return views;
}

function checkTruth(truth, views) {
  for (const [name, side] of Object.entries(truth)) {
    if (!views.some((v) => v.name === name)) throw new Error(`The truth file names picture "${name}", which the recording does not have`);
    if (!SIDES.includes(side)) throw new Error(`The truth file says "${side}" for picture ${name}. Use one of: ${SIDES.join(', ')}`);
  }
}

// Where a path really leads, also when its last folders are still to be made.
function realPath(file) {
  const full = path.resolve(file);
  return existsSync(full) ? realpathSync.native(full) : path.join(realPath(path.dirname(full)), path.basename(full));
}

export function refuseInside(folder, out) {
  const way = path.relative(realPath(folder), realPath(out));
  if (way !== '..' && !way.startsWith(`..${path.sep}`) && !path.isAbsolute(way)) throw new Error(`${out} is inside the recording, which is only read. Choose another --out.`);
}

// The steps of a part by the group they are in, those without one last.
export function piecesOf(part) {
  const groups = Map.groupBy(part.features, (f) => f.group ?? '');
  const named = [...groups].filter(([group]) => group).map(([group, steps]) => `${group} (${steps.map((f) => f.id).join(', ')})`);
  return [...named, ...(groups.get('') ?? []).map((f) => f.id)].join(', ') || 'nothing';
}

// One session without words. `sheet` draws the model as it was last built.
async function replayOnce({ views, ask, sheet, kernel }) {
  let part = emptyPart();
  let report = null;
  const [talk, asks, named, replies, failed] = [[], [], {}, [], []];

  // Gives what the answer could not do, and the steps it touched.
  async function send(task, sides, effort) {
    const pics = sides.map((view) => ({ view, data: readFileSync(view.file, 'base64'), text: 'A new side of the part, not studied yet.' }));
    if (task !== 'repair' && report && !report.empty) pics.unshift({ data: await sheet(report, part), text: modelText(part) });
    const before = clone(part);
    const errors = [];
    const touched = new Set();
    let stopped = false;
    const reader = lineReader((line) => {
      if (stopped) return;
      const res = applyLine(part, line);
      if (res.kind === 'error') errors.push(res.text);
      if (res.changed && ['feature', 'joint'].includes(res.kind)) touched.add(res.id);
      if (res.kind === 'say') talk.push({ who: 'claude', text: res.text });
      if (res.kind === 'ask') asks.push(res.text);
      const name = (picture, side) => {
        const view = pics[picture - 1]?.view; // the MODEL picture has none
        if (view) named[view.name] = side;
      };
      if (res.kind === 'empty') res.numbers.forEach((n) => name(n, NONE));
      if (res.kind === 'seen') res.pictures.forEach((p) => name(p.picture, p.side));
      if (res.kind === 'stop') {
        stopped = true;
        part = before;
      }
    }, (text) => errors.push(`this line was not valid JSON and was skipped, send it again: ${text.slice(0, 600)}`));
    const prompt = buildPrompt({ part, talk, pictures: pics.map((p) => p.text), report, task, lastAsk: asks.at(-1), asks: asks.slice(-ASKS) });
    try {
      const raw = await ask({ prompt, images: pics.map((p) => p.data), effort, onText: (text) => reader.push(text) });
      reader.push(raw, true);
      replies.push(`---- ${task} ${sides.map((v) => v.name).join(' ')}\n${raw}\n`);
    } catch (err) {
      // Every other answer would fail the same way, and say nothing about the pictures.
      if (['missing', 'signed_out', 'usage_limit'].includes(err.code)) throw err;
      failed.push(`${task} ${sides.map((v) => v.name).join(' ')}`.trim() + `: ${err.message}`);
    }
    report = kernel.build(part, { fine: true });
    return { errors: stopped ? [] : errors, touched };
  }

  for (let i = 0; i < views.length; i += LOOK) {
    const { errors, touched } = await send(i ? 'look' : 'fill', views.slice(i, i + LOOK), 'low');
    // As in the app: one go at mending what could not be built.
    const problems = [...report.problems.filter((p) => p.id === null || touched.has(p.id)), ...errors.map((text) => ({ id: null, level: 'error', text }))];
    if (errors.length || (touched.size && problems.length)) {
      report = { ...report, problems };
      await send('repair', [], 'medium');
    }
  }
  return { named, pieces: piecesOf(part), failed, part, replies };
}

const percent = (right, all) => `${all ? Math.round((right / all) * 100) : 0}% (${right} of ${all})`;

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
  return lines.join('\n');
}

// `openSheet` gives each run its own way to draw its model.
export async function replay({ folder, runs = 3, truth = null, out = OUT, ask = askClaude, openSheet }) {
  if (!Number.isInteger(runs) || runs < 1) throw new Error('--runs needs a whole number from 1 up');
  refuseInside(folder, out);
  const views = readViews(folder);
  if (truth) checkTruth(truth, views);
  mkdirSync(out, { recursive: true });
  const base = path.join(out, path.basename(path.resolve(folder)));
  const done = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, runs) }, async () => {
    while (next < runs) {
      const i = next++;
      const { replies, ...run } = await replayOnce({ views, ask, sheet: await openSheet(), kernel: await loadKernel() });
      done[i] = run;
      writeFileSync(`${base}-${i + 1}.json`, JSON.stringify(run, null, 1));
      writeFileSync(`${base}-${i + 1}-replies.txt`, replies.join('\n'));
    }
  }));
  const text = describe(views, truth, done);
  writeFileSync(`${base}.txt`, `${text}\n`);
  return { text, runs: done };
}

async function main() {
  const { values: opt, positionals: [folder] } = parseArgs({
    allowPositionals: true,
    options: { runs: { type: 'string', default: '3' }, truth: { type: 'string' }, out: { type: 'string', default: OUT } },
  });
  if (!folder) throw new Error('Say which recording: node scripts/replay.mjs <recording folder>');
  const truth = opt.truth ? JSON.parse(readFileSync(opt.truth, 'utf8')) : null;
  const { chromium } = createRequire(import.meta.url)('playwright');
  const server = await serve(0);
  const browser = await chromium.launch();
  const openSheet = async () => {
    const page = await browser.newPage();
    await page.goto(`http://localhost:${server.address().port}/scripts/photo.html`);
    return (report, part) => drawSheet(page, report, hasInside(part));
  };
  try {
    console.log((await replay({ folder, runs: +opt.runs, truth, out: opt.out, openSheet })).text);
  } finally {
    await browser.close();
    server.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main().catch((err) => {
    console.error(err.message);
    process.exit(1); // the other runs may still be waiting for an answer
  });
}
