// Asks Claude for the machines in machine-cases.mjs from words alone, and scores whether each one works when it is moved.
//   node scripts/machines.mjs [name ...] [--runs 3] [--blind] [--no-check]
// Without --blind it runs the practice machines and never names the blind ones. With --blind it runs only the blind ones, and
// prints just the checks passed and the seconds, not what failed or where the part is, so that nobody tunes on them by accident.
// A blind run without a score shows "-".
// It asks as the app does for a part made from words: the rough sketch, the full design, one repair when a step could
// not be built, and one check when any warning is left, also of pieces that run into each other on their way. Unlike the
// app it keeps what the check changed even when that is worse, and sends no repair after it. --no-check leaves the check
// out, to compare with scores from before there was one. Costs two to four Claude calls per run. Every run has its own
// process, four at a time, and waits for one answer before it asks for the next, so four requests are the most at once.
// Each part is saved as .eval/machines/<name>-<run>.json before it is scored; scripts/machine-check.mjs reads it, too.
// The seconds go from the first request until the last answer is built, with the look for collisions. Unlike the app no
// Claude process is started ahead, so each request takes a second or two longer. The scoring does not count.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { movementProblems } from '../src/engine.js';
import { finish } from '../src/kernel.js';
import { emptyPart, modelText } from '../src/model.js';
import { buildPrompt } from '../src/prompt.js';
import { loadKernel } from '../test/load-kernel.js';
import { ask as askClaude } from './ask.mjs';
import { enter, limitedRun } from './limited-run.mjs';
import { MACHINES } from './machine-cases.mjs';
import { machineCheck } from './machine-check.mjs';
import { fourAtATime, takeAnswer, toRepair, withSheets } from './replay.mjs';

const OUT = fileURLToPath(new URL('../.eval/machines', import.meta.url));
const LIMITS = { modelling: 900000, scoring: 900000 };
const EFFORT = { rough: 'low', fill: 'low', repair: 'medium', check: 'medium' };

// The report with all that the app knows of by the time it decides on a check.
function lookedOver(report, part, kernel) {
  let hits = [];
  try {
    hits = finish(kernel.touch());
  } catch {
    // as in the app, only the warnings of this look are lost
  }
  return { ...report, problems: [...report.problems, ...movementProblems(part), ...hits] };
}

/**
 * Has Claude design what is said, without the check at the end when `check` is false. Gives the part, the seconds it
 * took, and in `unanswered` the requests without a whole answer.
 */
export async function design({ say, ask, sheet, kernel, check = true }) {
  let part = emptyPart();
  let report = null;
  const talk = [{ who: 'person', text: say, fresh: true }];
  const [asks, unanswered] = [[], []];
  const began = performance.now();

  async function send(task) {
    const pics = task !== 'repair' && report && !report.empty ? [{ data: await sheet(report, part), text: modelText(part) }] : [];
    const prompt = buildPrompt({ part, talk, pictures: pics.map((p) => p.text), report, task, lastAsk: asks.at(-1), asks, real: false });
    const answer = await takeAnswer({ part, ask, prompt, images: pics.map((p) => p.data), effort: EFFORT[task], onLine(res) {
      if (res.kind === 'say') talk.push({ who: 'claude', text: res.text });
      if (res.kind === 'ask') asks.push(res.text);
    } });
    talk.forEach((t) => delete t.fresh);
    if (answer.failed !== null) unanswered.push(`${task}: ${answer.failed}`);
    part = answer.part;
    report = kernel.build(part, { fine: true });
    return answer;
  }

  await send('rough');
  const full = await send('fill');
  const mend = toRepair(report, full);
  if (mend) {
    report = mend;
    await send('repair');
  }
  // As mendDesign() in src/app.js: any warning is reason enough, an error alone is not, and nothing follows a design that failed.
  if (check && full.failed === null && !full.stopped) {
    report = lookedOver(report, part, kernel);
    if (report.problems.some((p) => p.level === 'warning')) await send('check');
  }
  return { part, seconds: (performance.now() - began) / 1000, unanswered };
}

/** How many checks a saved part passes, out of how many, and what failed. */
export async function score({ wants }, part) {
  const { lines } = await machineCheck(part, wants);
  const failed = lines.filter((l) => !l.passed).map((l) => `${l.joint ? `${l.joint} ` : ''}${l.check}: ${l.reason}`);
  return { passed: lines.length - failed.length, checks: lines.length, failed };
}

/** The machines to run: all of the practice ones, or with `blind` all of the blind ones, or those of them that are named. */
export function choose(names, blind) {
  const open = MACHINES.filter((m) => m.blind === blind);
  const unknown = names.find((name) => !open.some((m) => m.name === name));
  if (unknown) throw new Error(`There is no ${blind ? 'blind' : 'practice'} machine "${unknown}". There are: ${open.map((m) => m.name).join(', ')}`);
  return open.filter((m) => !names.length || names.includes(m.name));
}

/** The rows as a table, with what failed under each that is not blind. */
export function describe(rows) {
  const cells = [['machine', 'run', 'checks passed', 'seconds'], ...rows.map((r) => [r.machine, String(r.run), r.checks ? `${r.passed} of ${r.checks}` : '-', r.seconds?.toFixed(1) ?? '-'])];
  const wide = cells[0].map((_, k) => Math.max(...cells.map((row) => row[k].length)));
  const [head, ...lines] = cells.map((row) => row.map((cell, k) => cell.padEnd(wide[k])).join('  ').trimEnd());
  return [head, ...lines.flatMap((line, i) => [line, ...(rows[i].blind ? [] : rows[i].failed.map((text) => `    ${text}`))])].join('\n');
}

const fileOf = (machine, run) => path.join(OUT, `${machine.name}-${run}`);

async function runOne(machine, run, check) {
  const file = fileOf(machine, run);
  const keep = (row) => writeFileSync(`${file}.row.json`, JSON.stringify(row));
  const { part, seconds, unanswered } = await withSheets(async (openSheet) => design({ say: machine.say, ask: askClaude, sheet: await openSheet(), kernel: await loadKernel(), check }));
  writeFileSync(`${file}.json`, JSON.stringify(part, null, 1));
  const missing = unanswered.map((text) => `no whole answer to ${text}`);
  keep({ seconds, failed: missing }); // stays when the scoring takes too long
  await enter('scoring');
  const { failed, ...scored } = await score(machine, part);
  keep({ seconds, ...scored, failed: [...missing, ...failed] });
}

async function runAll(machines, runs, check) {
  mkdirSync(OUT, { recursive: true });
  const jobs = machines.flatMap((machine) => Array.from({ length: runs }, (_, i) => ({ machine, run: i + 1 })));
  const rows = [];
  await fourAtATime(jobs.length, async (i) => {
    const { machine, run } = jobs[i];
    const file = fileOf(machine, run);
    for (const end of ['.json', '.row.json']) rmSync(`${file}${end}`, { force: true }); // of an earlier round
    const log = await limitedRun([fileURLToPath(import.meta.url), machine.name, '--child', String(run), ...(machine.blind ? ['--blind'] : []), ...(check ? [] : ['--no-check'])], LIMITS);
    const row = existsSync(`${file}.row.json`) ? JSON.parse(readFileSync(`${file}.row.json`, 'utf8')) : { failed: [] };
    if (!row.checks) row.failed.push(log.trim().split('\n').at(-1) || 'it ended without a word');
    rows[i] = { machine: machine.name, blind: machine.blind, run, ...row };
  });
  console.log(describe(rows));
}

async function main() {
  const { values: opt, positionals: names } = parseArgs({ allowPositionals: true, options: { runs: { type: 'string', default: '1' }, child: { type: 'string' }, blind: { type: 'boolean', default: false }, 'no-check': { type: 'boolean', default: false } } });
  if (!/^[1-9]\d*$/.test(opt.runs)) throw new Error('--runs needs a whole number from 1 up');
  const chosen = choose(names, opt.blind);
  const check = !opt['no-check'];
  if (opt.child) await runOne(chosen[0], opt.child, check);
  else await runAll(chosen, +opt.runs, check);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
