// Sends saved requests of a recording to Claude again with today's instructions,
// to see the model before and after.
//   node scripts/resend.mjs <recording folder> 004 030 [--runs 3] [--out .eval/resend]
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
import { buildPrompt } from '../src/prompt.js';

const OUT = fileURLToPath(new URL('../.eval/resend', import.meta.url));
const LEFT_SOLID = /^it was left solid|^"hollow" was left out/;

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

// What to look for in a built part.
export function findings(part, report, errors = []) {
  const solid = new Set(report.problems.filter((p) => p.level === 'error' || LEFT_SOLID.test(p.text)).map((p) => p.id));
  const texts = (test) => report.problems.filter(test).map((p) => (p.id && !p.text.startsWith(`"${p.id}"`) ? `"${p.id}": ${p.text}` : p.text));
  return {
    hollow: piecesOf({ features: part.features.filter((f) => !f.off && (f.hollow || f.type === 'shell') && !solid.has(f.id)) }),
    misplaced: texts((p) => p.level === 'warning' && /lies inside the solid of|sticks out/.test(p.text)),
    failed: [...texts((p) => p.level === 'error' || LEFT_SOLID.test(p.text)), ...errors],
  };
}

async function resendOnce({ request, ask, sheet, kernel }) {
  const { talk, unfinished, task, lastAsk, asks, units, effort } = request;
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
    const answer = await takeAnswer({ part, ask, prompt: buildPrompt({ ...input, part, units }), images, effort, onLine });
    replies.push(`---- ${input.task}\n${answer.failed === null ? answer.raw : `No whole answer: ${answer.failed}`}\n`);
    report = build(answer.part);
    return answer;
  };

  let answer = await send(request.part, { talk, unfinished, pictures: pictures.map((p) => p.text), report: seen, task, lastAsk, asks }, pictures.map((p) => p.data), effort);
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

export function describe(name, run) {
  return [
    name,
    `  hollow: ${run.hollow}`,
    `  inside solid material or sticking out: ${run.misplaced.join('; ') || 'nothing'}`,
    `  could not be built: ${run.failed.join('; ') || 'nothing'}`,
    ...run.gaveUp.map((text) => `  no whole answer, ${text}`),
    ...(run.empty ? ['  there is no model to draw'] : []),
  ].join('\n');
}

// `openSheet` gives each run its own way to draw its model.
export async function resend({ folder, numbers, runs = 3, out = OUT, ask = askClaude, openSheet }) {
  if (!Number.isInteger(runs) || runs < 1) throw new Error('--runs needs a whole number from 1 up');
  refuseInside(folder, out);
  const requests = [...new Set(numbers)].map((number) => readRequest(folder, number));
  mkdirSync(out, { recursive: true });
  const base = path.join(out, path.basename(path.resolve(folder)));
  const jobs = requests.flatMap((request) => Array.from({ length: runs }, (_, i) => ({ request, run: i + 1 })));
  const done = [];
  await fourAtATime(jobs.length, async (i) => {
    const { request, run } = jobs[i];
    const { before, after, replies, ...result } = await resendOnce({ request, ask, sheet: await openSheet(), kernel: await loadKernel() });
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
    options: { runs: { type: 'string', default: '3' }, out: { type: 'string', default: OUT } },
  });
  if (!folder || !numbers.length) throw new Error('Say which recording and requests: node scripts/resend.mjs <recording folder> 004 030');
  console.log((await withSheets((openSheet) => resend({ folder, numbers, runs: +opt.runs, out: opt.out, openSheet }))).text);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main().catch((err) => {
    console.error(err.message);
    process.exit(1); // the other runs may still be waiting for an answer
  });
}
