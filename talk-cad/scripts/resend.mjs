// Sends saved requests of a recording to Claude again with today's instructions,
// to see the model before and after.
//   node scripts/resend.mjs <recording folder> 004 030 [--runs 3] [--movement picture.jpg] [--out .eval/resend]
// With --movement a picture that catch.mjs --movements saved goes along, as if they had just shown it.
// The recording is only read. Costs one or two Claude calls per run, four runs at a time.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { ask as askClaude } from './ask.mjs';
import { refuseInside } from './read-only.mjs';
import { fourAtATime, piecesOf, takeAnswer, toRepair, withSheets } from './replay.mjs';
import { loadKernel } from '../test/load-kernel.js';
import { modelText } from '../src/model.js';
import { movementText } from '../src/movement.js';
import { buildPrompt } from '../src/prompt.js';

const OUT = fileURLToPath(new URL('../.eval/resend', import.meta.url));
const LEFT_SOLID = /^it was left solid|^"hollow" was left out/;
const SHOWN = 'it goes like this'; // what is said with a movement that is added
const STILL = ['rough', 'piece', 'repair', 'judge']; // the app sends no movement with these tasks
const MOST_PICTURES = 6; // in one request, as in src/app.js
// What the app puts before a movement: the pictures of what they say now, and movements shown before it.
const BEFORE_MOVEMENT = /^(The camera |The frozen picture |The part .* before they said |A MOVEMENT picture)|^[^,]* of that same picture,/;

// A saved request, with its pictures in base64.
export function readRequest(folder, number) {
  const file = path.join(folder, 'requests', `${number}.json`);
  if (!/^\d+$/.test(number) || !existsSync(file)) throw new Error(`The recording has no request "${number}"`);
  const request = JSON.parse(readFileSync(file, 'utf8'));
  if (request.task === 'piece') throw new Error(`Request ${number} is about one piece only, which cannot be sent again`);
  const pictures = request.pictures.map((p, i) => {
    const picture = path.join(folder, 'requests', path.basename(p.file ?? `${number}-${i + 1}.jpg`));
    if (!existsSync(picture)) throw new Error(`Picture ${path.basename(picture)} of request ${number} is missing`);
    return { text: p.text, data: readFileSync(picture, 'base64') };
  });
  return { ...request, number, pictures };
}

// The request as the app would have sent it, had they shown this movement as the last thing.
export function withMovement(request, data) {
  const { number, task, talk, pictures } = request;
  if (STILL.includes(task)) throw new Error(`Request ${number} has the task "${task}", which never carries a movement in the app. Choose one with words or a look.`);
  if (pictures.some((p) => /^A closer cut of picture \d/.test(p.text))) throw new Error(`Request ${number} was made from photos without the camera, so it cannot carry a movement`);
  const after = pictures.findIndex((p) => !BEFORE_MOVEMENT.test(p.text));
  return {
    ...request,
    real: true, // showing something starts the camera, which ends a part made from words alone
    talk: [...talk, { who: 'person', text: SHOWN, fresh: true }],
    pictures: pictures.toSpliced(after < 0 ? pictures.length : after, 0, { text: movementText(SHOWN), data }).slice(0, MOST_PICTURES),
  };
}

const movesOf = ({ joints = [], ties = [] }) => structuredClone({ joints, ties });

// What to look for in a built part.
export function findings(part, report, errors = []) {
  const solid = new Set(report.problems.filter((p) => p.level === 'error' || LEFT_SOLID.test(p.text)).map((p) => p.id));
  const texts = (test) => report.problems.filter(test).map((p) => (p.id && !p.text.startsWith(`"${p.id}"`) ? `"${p.id}": ${p.text}` : p.text));
  return {
    hollow: piecesOf({ features: part.features.filter((f) => !f.off && (f.hollow || f.type === 'shell') && !solid.has(f.id)) }),
    misplaced: texts((p) => p.level === 'warning' && /lies? inside the solid of|sticks out/.test(p.text)),
    failed: [...texts((p) => p.level === 'error' || LEFT_SOLID.test(p.text)), ...errors],
  };
}

async function resendOnce({ request, ask, sheet, kernel }) {
  const { talk, others, unfinished, task, lastAsk, asks, units, effort, real = true } = request; // older recordings do not say `real`
  const replies = [];
  const build = (part) => kernel.build(part, { fine: true });
  const draw = async (report, part) => (report.empty ? null : sheet(report, part));

  let report = build(request.part);
  const before = await draw(report, request.part);
  const pictures = request.pictures.map((p) => (before && p.text.startsWith('MODEL:') ? { text: modelText(request.part), data: before } : p));
  // A repair is about the lines that were refused then, which only the saved report knows.
  const seen = !request.report || task === 'repair' ? request.report : report;
  const said = [];
  const asked = [...(asks ?? [])];
  const onLine = (res) => {
    if (res.kind === 'say') said.push({ who: 'claude', text: res.text });
    if (res.kind === 'ask') asked.push(res.text);
  };
  const send = async (part, input, images, effort) => {
    const answer = await takeAnswer({ part, ask, prompt: buildPrompt({ ...input, part, units, real }), images, effort, onLine });
    replies.push(`---- ${input.task}\n${answer.failed === null ? answer.raw : `No whole answer: ${answer.failed}`}\n`);
    report = build(answer.part);
    return answer;
  };

  let answer = await send(request.part, { talk, others, unfinished, pictures: pictures.map((p) => p.text), report: seen, task, lastAsk, asks }, pictures.map((p) => p.data), effort);
  const gaveUp = answer.failed === null ? [] : [`${task}: ${answer.failed}`];
  const mend = ['rough', 'repair'].includes(task) ? null : toRepair(report, answer); // a sketch is not mended in the app either
  if (mend) {
    const earlier = [...talk.map(({ fresh, ...t }) => t), ...said];
    const mended = await send(answer.part, { talk: earlier, report: mend, task: 'repair', lastAsk: asked.at(-1), asks: asked }, [], 'medium');
    if (mended.failed !== null) {
      gaveUp.push(`repair: ${mended.failed}`);
      mended.errors.unshift(...answer.errors);
    }
    answer = mended;
  }
  return { part: answer.part, empty: report.empty, before, after: await draw(report, answer.part), replies, gaveUp, ...findings(answer.part, report, answer.errors) };
}

const round = (v) => +v.toFixed(2);

function movesText({ joints, ties }) {
  const place = (at) => `[${at.join(', ')}]`;
  return [
    ...joints.map((j) => `${j.id}: ${j.type ?? 'hinge'}, group ${j.group}${j.on ? ` on ${j.on}` : ''}, axis ${Array.isArray(j.axis) ? place(j.axis) : j.axis}${j.at ? `, point ${place(j.at)}` : ''}, min ${round(j.min)}, max ${round(j.max)}, now ${round(j.now)}`),
    ...ties.map((t) => `tie ${t.id}: ${t.joints ? `joints ${t.joints.join(' and ')}, ${t.follows ? `table ${JSON.stringify(t.follows)}` : t.ratios ? `ratios ${t.ratios.join(' and ')}` : `ratio ${t.ratio}`}` : `groups ${t.groups.join(' and ')}, point ${place(t.at)}${t.along ? `, along ${Array.isArray(t.along) ? place(t.along) : t.along}` : ''}`}`),
  ].map((line) => `\n    ${line}`).join('') || ' none';
}

export function describe(name, run) {
  return [
    name,
    `  hollow: ${run.hollow}`,
    `  inside solid material or sticking out: ${run.misplaced.join('; ') || 'nothing'}`,
    `  could not be built: ${run.failed.join('; ') || 'nothing'}`,
    ...(run.moves ? [`  joints before:${movesText(run.moves.before)}`, `  joints after:${movesText(run.moves.after)}`] : []),
    ...run.gaveUp.map((text) => `  no whole answer, ${text}`),
    ...(run.empty ? ['  there is no model to draw'] : []),
  ].join('\n');
}

// `openSheet` gives each run its own way to draw its model. `movement` is the file of a movement picture.
export async function resend({ folder, numbers, runs = 3, out = OUT, movement, ask = askClaude, openSheet }) {
  if (!Number.isInteger(runs) || runs < 1) throw new Error('--runs needs a whole number from 1 up');
  refuseInside(folder, out);
  if (movement !== undefined && !existsSync(movement)) throw new Error(`There is no movement picture ${movement}`);
  const shown = movement && readFileSync(movement, 'base64');
  const requests = [...new Set(numbers)].map((number) => readRequest(folder, number)).map((request) => (shown ? withMovement(request, shown) : request));
  mkdirSync(out, { recursive: true });
  const base = path.join(out, path.basename(path.resolve(folder)));
  const jobs = requests.flatMap((request) => Array.from({ length: runs }, (_, i) => ({ request, run: i + 1 })));
  const done = [];
  await fourAtATime(jobs.length, async (i) => {
    const { request, run } = jobs[i];
    const { before, after, replies, ...result } = await resendOnce({ request, ask, sheet: await openSheet(), kernel: await loadKernel() });
    if (shown) result.moves = { before: movesOf(request.part), after: movesOf(result.part) };
    done[i] = result;
    const file = `${base}-${request.number}-${run}`;
    if (before) writeFileSync(`${file}-before.jpg`, before, 'base64');
    if (after) writeFileSync(`${file}-after.jpg`, after, 'base64');
    writeFileSync(`${file}.json`, JSON.stringify(result, null, 1));
    writeFileSync(`${file}-replies.txt`, replies.join('\n'));
  });
  const text = jobs.map(({ request, run }, i) => describe(`${request.number} run ${run}`, done[i])).join('\n\n');
  writeFileSync(`${base}.txt`, `${text}\n`);
  return { text, runs: done };
}

async function main() {
  const { values: opt, positionals: [folder, ...numbers] } = parseArgs({
    allowPositionals: true,
    options: { runs: { type: 'string', default: '3' }, movement: { type: 'string' }, out: { type: 'string', default: OUT } },
  });
  if (!folder || !numbers.length) throw new Error('Say which recording and requests: node scripts/resend.mjs <recording folder> 004 030');
  console.log((await withSheets((openSheet) => resend({ folder, numbers, runs: +opt.runs, out: opt.out, movement: opt.movement, openSheet }))).text);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main().catch((err) => {
    console.error(err.message);
    process.exit(1); // the other runs may still be waiting for an answer
  });
}
