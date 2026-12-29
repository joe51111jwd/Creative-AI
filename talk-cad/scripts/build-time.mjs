// Builds a part one step at a time, the way it grows in a session, and prints how long
// each step takes until the model could be shown and how long the checks take after that.
//   node scripts/build-time.mjs [project.json or models/*.json of a recording]
// Without a file it uses the part below. The file is only read.
import { readFileSync, realpathSync } from 'node:fs';
import { availableParallelism, loadavg } from 'node:os';
import { fileURLToPath } from 'node:url';
import { finish } from '../src/kernel.js';
import { loadKernel } from '../test/load-kernel.js';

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

/** The milliseconds each step takes when the part grows by it: [{ id, build, checks, failed }]. */
export function grow(kernel, part, clock = () => performance.now()) {
  const steps = part.features.filter((f) => !f.off);
  return steps.map(({ id }, i) => {
    const grown = { ...part, features: steps.slice(0, i + 1) };
    const start = clock();
    const { problems } = kernel.build(grown, { later: true });
    const shown = clock();
    finish(kernel.check());
    return { id, build: shown - start, checks: clock() - shown, failed: problems.some((p) => p.id === id && p.level === 'error') };
  });
}

/** Other work only ever adds time, so each time is the least of all runs. */
export const fastest = (runs) => runs[0].map((step, i) => {
  const least = (what) => Math.min(...runs.map((run) => run[i][what]));
  const [build, checks] = [least('build'), least('checks')];
  return { ...step, build, checks, total: build + checks };
});

export function describe(steps) {
  const seconds = (ms) => `${(ms / 1000).toFixed(2)} s`;
  const wide = Math.max(4, ...steps.map((s) => s.id.length));
  const row = (id, ...cells) => [id.padEnd(wide), ...cells.map((c) => c.padStart(8))].join('  ');
  const times = (s) => `${(s.total / s.build).toFixed(1)} times`;
  const slowest = steps.reduce((a, b) => (b.total > a.total ? b : a));
  const over = steps.filter((s) => s.total > LIMIT * s.build);
  return [
    row('step', 'shown', 'checks', 'total'),
    ...steps.map((s) => row(s.id, seconds(s.build), seconds(s.checks), seconds(s.total)) + (s.failed ? '  could not be built' : '')),
    '',
    `Slowest step: ${slowest.id}, ${seconds(slowest.total)}`,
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
