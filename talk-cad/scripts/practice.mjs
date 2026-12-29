// Has Claude model every practice set a few times from its pictures alone, without a word, and scores each model.
//   node scripts/practice.mjs --label "what is being tried" [--again] [--folder recordings] [--runs 3] [--cut | --whole | --pictures <folder>] [--out .eval/practice]
// A practice set is a folder with an answer.json and JPEG pictures of a real thing in whole/, as filmed, and
// maybe the same in cut/, cut to the part and brightened. It sends the whole ones as the app does since T-041b (TRIED.md):
// brightened by src/brighten.js on the page that draws the models. That goes by the place of the part, the "box" of the
// picture in the "pictures" of answer.json, or else by the middle. A set with only cut/ is sent with those, and a line says so.
// The format of the answer is at the top of outline-score.mjs. Its optional "requests" says which pictures go together, by their names without .jpg:
//   "requests": [{ "task": "fill", "pictures": ["front", "side"] }, { "task": "look", "pictures": ["back"] }]
// Without it there are three, in the order of the names: "fill" with the first six, "look" with the rest, if any, and
// "check" with the first six again. Each gets one repair when something could not be built.
// --cut sends the pictures in cut/ as they are, and --whole those in whole/, neither cut nor brightened, to compare before
// and after. Their files have "cut" or "whole" in their names, and their scores are in rows-cut.json or rows-whole.json.
// A set without the pictures asked for stops the run.
// "given" in a row says which pictures were sent. A rows.json from before 2026-12-30 doesn't have it and was made from those
// in cut/ where the set had any: compare it with the rows of --cut.
// --pictures tries other pictures in the same requests, scored the same way. The folder has the JPEG pictures for a set in
// a folder with the name of that set, and only those sets run. In the order of their names they take the places of the
// set's own pictures, in the order "requests" first names those, and are sent as they are. A picture without a place is
// not sent. It can't go together with --cut or --whole, which are about the set's own pictures.
// The sets are only read. The models and rows.json, which verdict.mjs compares, go to --out. Costs three to six Claude
// calls per run, four runs at a time. The models are scored after the last answer, as that work would slow the others.
// Only one practice at a time, and two finished rounds for one label with the same pictures unless --again is given: see practice-rounds.mjs.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { ask as askClaude } from './ask.mjs';
import { outlineScore, readAnswer } from './outline-score.mjs';
import { addRound, checkLabel, checkRounds, lock } from './practice-rounds.mjs';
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
const [BRIGHTENED, AS_FILMED, CUT, OTHERS] = ['whole pictures, brightened', 'whole pictures', 'cut pictures', 'other pictures']; // what a row says was "given"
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

// The pictures in a folder by their names without .jpg, in the order of those names.
function picturesIn(dir) {
  const jpegs = existsSync(dir) ? readdirSync(dir).filter((f) => /^[^.].*\.jpe?g$/i.test(f)) : [];
  return new Map(jpegs.sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map((f) => [path.parse(f).name, path.join(dir, f)]));
}

// The same requests with other pictures: each place in them gets the next one.
function swapPictures(requests, own, others) {
  const places = [...new Set(requests.flatMap((r) => r.pictures))];
  if (others.size < places.length) throw new Error(`its requests need ${places.length} pictures and --pictures has ${others.size}`);
  const files = [...others.values()];
  return new Map([...own.keys()].map((name) => [name, files[places.indexOf(name)]]));
}

/**
 * Every practice set in the folder, checked before Claude is asked anything: [{ name, dir, answer, given, requests }].
 * With `pictures`, only the sets that have other pictures there, and with those. `cut` takes the set's own pictures cut to
 * the part, and `whole` those as filmed. `given` says which were taken, and each file of a request has its `box`, if known.
 */
export function findSets(folder, pictures, { cut = false, whole = false } = {}) {
  if ([cut, whole, pictures !== undefined].filter(Boolean).length > 1) throw new Error('Give only one of --cut, --whole and --pictures');
  if (pictures !== undefined && !existsSync(pictures)) throw new Error(`There is no folder ${pictures}`);
  const sets = [];
  for (const name of existsSync(folder) ? readdirSync(folder).sort() : []) {
    const dir = path.join(folder, name);
    if (!existsSync(path.join(dir, 'answer.json'))) continue;
    const found = ['whole', 'cut'].map((kind) => ({ kind, own: picturesIn(path.join(dir, kind)) })).filter(({ own }) => own.size);
    const others = pictures === undefined ? null : picturesIn(path.join(pictures, name));
    if (!found.length || others?.size === 0) continue;
    const wanted = cut ? 'cut' : whole ? 'whole' : found[0].kind;
    const own = found.find(({ kind }) => kind === wanted)?.own;
    if (!own) throw new Error(`${name} has no pictures in ${wanted}/, so it can't be sent with --${wanted}`);
    const given = others ? OTHERS : wanted === 'cut' ? CUT : whole ? AS_FILMED : BRIGHTENED;
    try {
      const answer = JSON.parse(readFileSync(path.join(dir, 'answer.json'), 'utf8'));
      readAnswer(answer);
      const plan = planOf(answer.requests, [...own.keys()]);
      const files = others ? swapPictures(plan, own, others) : own;
      const boxOf = (file) => answer.pictures?.find((p) => path.join(dir, p.file) === file)?.box;
      const requests = plan.map(({ task, pictures }) => ({ task, files: pictures.map((p) => files.get(p)).map((file) => ({ file, box: boxOf(file) })) }));
      sets.push({ name, dir, answer, given, requests });
    } catch (err) {
      throw new Error(`The ${others ? 'set' : 'answer.json of'} ${name} can't be used: ${err.message}`);
    }
  }
  if (!sets.length && pictures !== undefined) throw new Error(`No practice set in ${folder} has pictures in ${pictures}: they go in a folder with the name of the set`);
  if (!sets.length) throw new Error(`No practice set in ${folder}: a folder with an answer.json and pictures in cut/ or whole/`);
  return sets;
}

// One session without words. Gives the part and the times of its requests and builds.
async function model({ requests, given, ask, sheet, kernel, signal }) {
  let part = emptyPart();
  let report = null;
  let built = { clock: 0, processor: 0 };
  const [talk, asks, times, failed] = [[], [], [], []];
  const began = performance.now();

  async function send(task, files) {
    const pics = [];
    for (const { file, box } of files) {
      const data = readFileSync(file, 'base64');
      pics.push({ data: given === BRIGHTENED ? await sheet.ready(data, box) : data, text: 'A side of the part.' });
    }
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

/** Runs every set and gives the rows. `label` names the change being tried, `openSheet` opens a way to draw models and make pictures ready, and `say` prints a line. */
export async function practice({ label, again = false, folder = FOLDER, runs = 3, cut = false, whole = false, out = OUT, pictures, ask = askClaude, openSheet, say = console.log }) {
  if (!Number.isInteger(runs) || runs < 1) throw new Error('--runs needs a whole number from 1 up');
  checkLabel(label);
  const sets = findSets(folder, pictures, { cut, whole });
  const given = [...new Set(sets.map((set) => set.given))].sort().join(' and ');
  const suffix = cut ? '-cut' : whole ? '-whole' : ''; // as in eval.mjs
  for (const dir of [folder, ...(pictures === undefined ? [] : [pictures]), ...sets.map((set) => set.dir)]) refuseInside(dir, out);
  mkdirSync(out, { recursive: true });
  const unlock = lock(folder);
  try {
    if (!again) checkRounds(folder, label, given);
    const status = await ask.status?.();
    if (STOPPED[status]) throw new Error(`${STOPPED[status]}, so nothing was run.`);
    const jobs = sets.flatMap((set) => Array.from({ length: runs }, (_, i) => ({ ...set, run: i + 1 })));
    say(`Practising on ${sets.map((set) => set.name).join(', ')}, runs of each: ${runs}, ${given}. The scores come after the last answer.`);
    const onlyCut = cut ? [] : sets.filter((set) => set.given === CUT).map((set) => set.name);
    if (onlyCut.length) say(`No pictures in whole/, so those in cut/ are sent, which the app would not do: ${onlyCut.join(', ')}`);

    const done = [];
    const sheets = []; // those not in use, as a browser draws on a few pages only
    const stop = new AbortController();
    await fourAtATime(jobs.length, async (i) => {
      if (stop.signal.aborted) return;
      const { name, run, requests, given } = jobs[i];
      try {
        const sheet = sheets.pop() ?? (await openSheet());
        const made = await model({ requests, given, ask, sheet, kernel: await loadKernel(), signal: stop.signal });
        sheets.push(sheet);
        writeFileSync(path.join(out, `${name}${suffix}-${run}.json`), JSON.stringify(made.part, null, 1));
        done[i] = { ...jobs[i], ...made };
      } catch (err) {
        stop.abort(err); // every other run would fail the same way
      }
    });

    const kernel = await loadKernel();
    const scored = done.filter(Boolean).map((one) => ({ ...one, score: outlineScore(kernel, one.answer, one.part) }));
    const rows = scored.map(({ name, run, given, score, seconds }) => ({ case: name, run, given, score: +score.total.toFixed(1), seconds: +seconds.toFixed(1) }));
    if (rows.length) writeFileSync(path.join(out, `rows${suffix}.json`), JSON.stringify(rows, null, 1));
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
    addRound(folder, label, given, mean(rows.map((row) => row.score)));
    return rows;
  } finally {
    unlock();
  }
}

async function main() {
  const { values: opt } = parseArgs({
    options: { label: { type: 'string' }, again: { type: 'boolean', default: false }, folder: { type: 'string', default: FOLDER }, runs: { type: 'string', default: '3' }, cut: { type: 'boolean', default: false }, whole: { type: 'boolean', default: false }, out: { type: 'string', default: OUT }, pictures: { type: 'string' } },
  });
  checkLabel(opt.label); // before a browser is opened
  await withSheets((openSheet) => practice({ label: opt.label, again: opt.again, folder: opt.folder, runs: +opt.runs, cut: opt.cut, whole: opt.whole, out: opt.out, pictures: opt.pictures, openSheet }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
