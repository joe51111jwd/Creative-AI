// Builds a part one step at a time, the way it grows in a session, and prints how long
// each step takes until the model could be shown and how long the checks take after that.
// Both are given on the clock and as processor time. The processor time is the one to judge
// by: with other work running, the clock says several times more for the same step.
//   node scripts/build-time.mjs [project.json or models/*.json of a recording]
// Without a file it uses the part below. The file is only read.
import { readFileSync, realpathSync } from 'node:fs';
import { availableParallelism, loadavg } from 'node:os';
import { fileURLToPath } from 'node:url';
import { finish } from '../src/kernel.js';
import { loadKernel } from '../test/load-kernel.js';
import { minus, now, plus } from './stopwatch.mjs';

const RUNS = 3;
const LIMIT = 2; // how many times as long a step may take with the checks

const cut = (id, more) => ({ id, type: 'extrude', op: 'cut', axis: '+Z', depth: 6, ...more });
const rect = (w, h) => ({ kind: 'rect', w, h });
const arm = {
  kind: 'path',
  start: [-80, 0],
  to: [[80, 0], [80, 18], { curve: [[40, 27], [0, 30], [-40, 26], [-80, 18]] }],
};

// Two hollow bodies, the upper one with a smooth curve, a spring between them and six cuts.
export const BUILT_IN = {
  name: 'Two hollow bodies',
  params: {},
  features: [
    { id: 'base', type: 'extrude', axis: '+Z', depth: 20, shape: rect(170, 36), hollow: { t: 2, open: '+Z' } },
    { id: 'arm', type: 'extrude', group: 'top', axis: '+Y', both: true, at: [0, 0, 10], depth: 30, shape: arm, hollow: { t: 2, open: '-Z' } },
    { id: 'magazine', type: 'extrude', group: 'top', axis: '+Z', at: [0, 0, 14], depth: 10, shape: rect(140, 16) },
    { id: 'ribs', type: 'extrude', axis: '+Z', at: [-60, -30, 0, 30, 60].map((x) => [x, 0, 1]), depth: 10, shape: rect(2, 33) },
    { id: 'spring', type: 'spring', axis: '+Z', at: [-45, 0, 1], d: 10, wire: 1, h: 16, turns: 8 },
    { id: 'floor_holes', type: 'hole', axis: '-Z', at: [[-70, 0, 2], [70, 0, 2]], d: 5, depth: 'through' },
    cut('floor_slot', { at: [15, 0, -1], shape: { kind: 'slot', len: 20, w: 5 } }),
    cut('channel', { group: 'top', at: [0, 0, 18], depth: 10, shape: rect(136, 12) }),
    cut('top_slot', { group: 'top', at: [20, 0, 34], depth: 10, shape: rect(30, 6) }),
    { id: 'side_holes', type: 'hole', group: 'top', axis: '+Y', at: [[-60, -15, 20], [60, -15, 20]], d: 4 },
    cut('end_notch', { at: [82, 0, 8], depth: 14, shape: rect(10, 12) }),
  ],
};

/** The part in a project.json, or in one of the models of a recording. */
export function readPart(file) {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  const part = data?.part ?? data;
  if (!Array.isArray(part?.features)) throw new Error(`${file} holds no part`);
  if (!part.features.some((f) => !f.off)) throw new Error(`The part in ${file} has no steps`);
  return part;
}

/** What each step takes when the part grows by it: [{ id, build, checks, failed }], with build and checks as { clock, processor } in milliseconds. */
export function grow(kernel, part, time = now) {
  const steps = part.features.filter((f) => !f.off);
  return steps.map(({ id }, i) => {
    const grown = { ...part, features: steps.slice(0, i + 1) };
    const start = time();
    const { problems } = kernel.build(grown, { later: true });
    const shown = time();
    finish(kernel.check());
    return { id, build: minus(shown, start), checks: minus(time(), shown), failed: problems.some((p) => p.id === id && p.level === 'error') };
  });
}

/** Other work only ever adds time, so each time is the least of all runs. */
export const fastest = (runs) => runs[0].map((step, i) => {
  const least = (what) => {
    const of = (kind) => Math.min(...runs.map((run) => run[i][what][kind]));
    return { clock: of('clock'), processor: of('processor') };
  };
  const [build, checks] = [least('build'), least('checks')];
  return { ...step, build, checks, total: plus(build, checks) };
});

export function describe(steps) {
  const seconds = (ms) => `${(ms / 1000).toFixed(2)} s`;
  const wide = Math.max(4, ...steps.map((s) => s.id.length));
  const row = (id, ...cells) => [id.padEnd(wide), ...cells.map((c) => c.padStart(9))].join('  ');
  const both = ({ clock, processor }) => [seconds(clock), seconds(processor)];
  const times = (s) => `${(s.total.processor / s.build.processor).toFixed(1)} times`;
  const slowest = steps.reduce((a, b) => (b.total.processor > a.total.processor ? b : a));
  const over = steps.filter((s) => s.total.processor > LIMIT * s.build.processor);
  return [
    row('', 'shown', '', 'checks', '', 'total', '').trimEnd(),
    row('step', ...Array(3).fill(['clock', 'processor']).flat()),
    ...steps.map((s) => row(s.id, ...both(s.build), ...both(s.checks), ...both(s.total)) + (s.failed ? '  could not be built' : '')),
    '',
    'By processor time, which other work on the computer hardly changes:',
    `Slowest step: ${slowest.id}, ${seconds(slowest.total.processor)} (${seconds(slowest.total.clock)} on the clock)`,
    over.length ? `More than twice as long with the checks: ${over.map((s) => `${s.id} (${times(s)})`).join(', ')}` : 'No step takes more than twice as long with the checks.',
  ].join('\n');
}

async function main() {
  const [file] = process.argv.slice(2);
  const part = file ? readPart(file) : BUILT_IN;
  const load = () => loadavg()[0].toFixed(1);
  const before = load();
  const runs = [];
  for (let i = 0; i < RUNS; i++) runs.push(grow(await loadKernel(), part));
  console.log(`${part.name || 'Part'}: each time is the fastest of ${RUNS} runs`);
  console.log(`Load of the computer: ${before} before, ${load()} after, with ${availableParallelism()} processors\n`);
  console.log(describe(fastest(runs)));
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
