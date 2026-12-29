// Has Claude model every practice set a few times from its pictures alone, without a word, and scores each model.
//   node scripts/practice.mjs [--folder recordings] [--runs 3] [--out .eval/practice]
// A practice set is a folder with an answer.json and JPEG pictures of a real thing in cut/, or else in whole/. As in
// the app, the pictures cut to the part are the ones to send. The format of the answer is at the top of
// outline-score.mjs. Its optional "requests" says which pictures go together, by their names without .jpg:
//   "requests": [{ "task": "fill", "pictures": ["front", "side"] }, { "task": "look", "pictures": ["back"] }]
// Without it there are three, in the order of the names: "fill" with the first six, "look" with the rest, if any, and
// "check" with the first six again. Each gets one repair when something could not be built.
// The sets are only read. The models and rows.json, which verdict.mjs compares, go to --out. Costs three to six Claude
// calls per run, four runs at a time. The models are scored after the last answer, as that work would slow the others.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { ask as askClaude } from './ask.mjs';
import { outlineScore, readAnswer } from './outline-score.mjs';
import { refuseInside } from './read-only.mjs';
import { fourAtATime, takeAnswer, toRepair, withSheets } from './replay.mjs';
import { minus, now, plus } from './stopwatch.mjs';
import { loadKernel } from '../test/load-kernel.js';
import { emptyPart, modelText } from '../src/model.js';
import { buildPrompt } from '../src/prompt.js';

const FOLDER = fileURLToPath(new URL('../recordings', import.meta.url));
const OUT = fileURLToPath(new URL('../.eval/practice', import.meta.url));
const MOST_PICTURES = 6; // as in the app
const EFFORT = { fill: 'low', look: 'low', check: 'medium', repair: 'medium' }; // as in the app
const STOPPED = { missing: 'Claude Code is not installed', signed_out: 'Claude is signed out', usage_limit: 'Claude is at its usage limit' };

const mean = (list) => list.reduce((sum, x) => sum + x, 0) / list.length;

function planOf(requests, names) {
  if (requests === undefined) {
    const [first, rest] = [names.slice(0, MOST_PICTURES), names.slice(MOST_PICTURES)];
    return [{ task: 'fill', pictures: first }, ...(rest.length ? [{ task: 'look', pictures: rest }] : []), { task: 'check', pictures: first }];
  }
  if (!Array.isArray(requests) || !requests.length) throw new Error('"requests" is not a list of requests');
  for (const { task, pictures } of requests) {
    if (!['fill', 'look', 'check'].includes(task)) throw new Error(`"requests" has the task "${task}". Use fill, look or check`);
    if (!Array.isArray(pictures) || !pictures.length) throw new Error(`The request "${task}" has no list of pictures`);
    const unknown = pictures.find((name) => !names.includes(name));
    if (unknown !== undefined) throw new Error(`The request "${task}" names the picture "${unknown}", which is not there`);
  }
  return requests;
}

/** Every practice set in the folder, checked before Claude is asked anything: [{ name, dir, answer, requests }]. */
export function findSets(folder) {
  const sets = [];
  for (const name of existsSync(folder) ? readdirSync(folder).sort() : []) {
    const dir = path.join(folder, name);
    if (!existsSync(path.join(dir, 'answer.json'))) continue;
    const jpegs = (kind) => (existsSync(path.join(dir, kind)) ? readdirSync(path.join(dir, kind)).filter((f) => /^[^.].*\.jpe?g$/i.test(f)) : []);
    const kind = ['cut', 'whole'].find((k) => jpegs(k).length);
    if (!kind) continue;
    const files = new Map(jpegs(kind).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map((f) => [path.parse(f).name, path.join(dir, kind, f)]));
    try {
      const answer = JSON.parse(readFileSync(path.join(dir, 'answer.json'), 'utf8'));
      readAnswer(answer);
      const requests = planOf(answer.requests, [...files.keys()]).map(({ task, pictures }) => ({ task, files: pictures.map((p) => files.get(p)) }));
      sets.push({ name, dir, answer, requests });
    } catch (err) {
      throw new Error(`The answer.json of ${name} can't be used: ${err.message}`);
    }
  }
  if (!sets.length) throw new Error(`No practice set in ${folder}: a folder with an answer.json and pictures in cut/ or whole/`);
  return sets;
}

function isRunning(pid) {
  if (!(pid > 0)) return false;
  try {
    process.kill(pid, 0); // only asks whether it is there
    return true;
  } catch (err) {
    return err.code === 'EPERM'; // someone else's
  }
}

// Gives what takes the lock away again.
function lock(out) {
  const file = path.join(out, 'lock');
  const take = () => writeFileSync(file, String(process.pid), { flag: 'wx' });
  try {
    take();
  } catch (err) {
    if (err.code !== 'EEXIST') throw err;
    const pid = Number(readFileSync(file, 'utf8'));
    if (isRunning(pid)) throw new Error(`Another practice run is under way (process ${pid}). If that is not so, delete ${file}`);
    rmSync(file, { force: true });
    take();
  }
  return () => rmSync(file, { force: true });
}

// One session without words. Gives the part and the times of its requests and builds.
async function model({ requests, ask, sheet, kernel, signal }) {
  let part = emptyPart();
  let report = null;
  let built = { clock: 0, processor: 0 };
  const [talk, asks, times, failed] = [[], [], [], []];
  const began = performance.now();

  async function send(task, files) {
    const pics = files.map((file) => ({ data: readFileSync(file, 'base64'), text: 'A side of the part.' }));
    if (task !== 'repair' && report && !report.empty) pics.unshift({ data: await sheet(report, part), text: modelText(part) });
    const prompt = buildPrompt({ part, talk, pictures: pics.map((p) => p.text), report, task, lastAsk: asks.at(-1), asks });
    const start = performance.now();
    const answer = await takeAnswer({ part, ask: (request) => ask({ ...request, signal }), prompt, images: pics.map((p) => p.data), effort: EFFORT[task], onLine(res) {
      if (res.kind === 'say') talk.push({ who: 'claude', text: res.text });
      if (res.kind === 'ask') asks.push(res.text);
    } });
    signal.throwIfAborted();
    times.push([task, (performance.now() - start) / 1000]);
    if (answer.failed !== null) failed.push(`${task} (${answer.failed})`);
    part = answer.part;
    const before = now();
    report = kernel.build(part, { fine: true });
    built = plus(built, minus(now(), before));
    return answer;
  }

  for (const { task, files } of requests) {
    const answer = await send(task, files);
    const mend = toRepair(report, answer);
    if (mend) {
      report = mend;
      await send('repair', []);
    }
  }
  return { part, times, built, failed, seconds: (performance.now() - began) / 1000 };
}

function describe({ name, run, times, built, failed, score }) {
  const s = (seconds) => `${seconds.toFixed(1)} s`;
  return [
    `${name} run ${run}: ${score.total.toFixed(1)} out of 100`,
    ...times.map(([task, seconds]) => `${task} ${s(seconds)}`),
    `built in ${s(built.processor / 1000)} of processor time (${s(built.clock / 1000)} on the clock)`,
    `missing: ${score.missing.join(', ') || 'nothing'}`,
  ].join(', ') + (failed.length ? `. No whole answer to ${failed.join(', ')}` : '');
}

/** Runs every set and gives the rows. `openSheet` opens a way to draw models, and `say` prints a line. */
export async function practice({ folder = FOLDER, runs = 3, out = OUT, ask = askClaude, openSheet, say = console.log }) {
  if (!Number.isInteger(runs) || runs < 1) throw new Error('--runs needs a whole number from 1 up');
  const sets = findSets(folder);
  for (const dir of [folder, ...sets.map((set) => set.dir)]) refuseInside(dir, out);
  mkdirSync(out, { recursive: true });
  const unlock = lock(out);
  try {
    const status = await ask.status?.();
    if (STOPPED[status]) throw new Error(`${STOPPED[status]}, so nothing was run.`);
    const jobs = sets.flatMap((set) => Array.from({ length: runs }, (_, i) => ({ ...set, run: i + 1 })));
    say(`Practising on ${sets.map((set) => set.name).join(', ')}, runs of each: ${runs}. The scores come after the last answer.`);

    const done = [];
    const sheets = []; // those not in use, as a browser draws on a few pages only
    const stop = new AbortController();
    await fourAtATime(jobs.length, async (i) => {
      if (stop.signal.aborted) return;
      const { name, run, requests } = jobs[i];
      try {
        const sheet = sheets.pop() ?? (await openSheet());
        const made = await model({ requests, ask, sheet, kernel: await loadKernel(), signal: stop.signal });
        sheets.push(sheet);
        writeFileSync(path.join(out, `${name}-${run}.json`), JSON.stringify(made.part, null, 1));
        done[i] = { ...jobs[i], ...made };
      } catch (err) {
        stop.abort(err); // every other run would fail the same way
      }
    });

    const kernel = await loadKernel();
    const scored = done.filter(Boolean).map((one) => ({ ...one, score: outlineScore(kernel, one.answer, one.part) }));
    const rows = scored.map(({ name, run, score, seconds }) => ({ case: name, run, score: +score.total.toFixed(1), seconds: +seconds.toFixed(1) }));
    if (rows.length) writeFileSync(path.join(out, 'rows.json'), JSON.stringify(rows, null, 1));
    scored.forEach((one) => say(describe(one)));
    for (const [name, own] of Map.groupBy(rows, (row) => row.case)) {
      const scores = own.map((row) => row.score);
      say(`${name}: mean ${mean(scores).toFixed(1)}, spread ${(Math.max(...scores) - Math.min(...scores)).toFixed(1)}, runs ${scores.length}`);
    }
    if (stop.signal.aborted) {
      const err = stop.signal.reason;
      const why = STOPPED[err.code] ? `${STOPPED[err.code]} (${err.message})` : err.message;
      throw new Error(`Stopped with ${rows.length} of ${jobs.length} runs finished: ${why}`, { cause: err });
    }
    return rows;
  } finally {
    unlock();
  }
}

async function main() {
  const { values: opt } = parseArgs({
    options: { folder: { type: 'string', default: FOLDER }, runs: { type: 'string', default: '3' }, out: { type: 'string', default: OUT } },
  });
  await withSheets((openSheet) => practice({ folder: opt.folder, runs: +opt.runs, out: opt.out, openSheet }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
