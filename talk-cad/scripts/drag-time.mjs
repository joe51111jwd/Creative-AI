// Times what each small movement of a joint slider costs: poseJoints(), engine.build(), draw() and save(), on a part of
// 50 steps with two tied wheels, once with an empty undo list and once with 20 undo steps.
//   node scripts/drag-time.mjs [commit]
// With a commit it measures the app as it was then, from a copy in the temporary folder. It takes about ten seconds.
// The app itself does not change: performance marks are added to app.js on its way to the browser. Chromium's trace gives
// each mark the clock and the processor time of the page's thread. Judge by the processor time, as other work on the
// computer hardly changes it. Frames, and the wait for the engine in its worker, have only a clock time.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { minus, plus } from './stopwatch.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const MOVES = 60; // one in each frame, a degree each
const UNDOS = [0, 20];
const PREFIX = 'drag-time ';
const CALLS = ['poseJoints', 'engine.build', 'draw', 'save'];
const HAND = ['turnJoint', 'followHand', 'settleTurn']; // what a hand on a slider sets off, as far as that version has it
const REST = 'settleTurn';
const NONE = { clock: 0, processor: 0 };

const around = (n, r, x, from = 0) => Array.from({ length: n }, (_, i) => {
  const a = ((from + (i * 360) / n) * Math.PI) / 180;
  return [+(x + r * Math.cos(a)).toFixed(3), +(r * Math.sin(a)).toFixed(3)];
});
const cylinder = (id, at, d, h, group) => ({ id, type: 'cylinder', at, d, h, ...(group && { group }) });
const hole = (id, at, d, group) => ({ id, type: 'hole', axis: '-Z', at, d, depth: 'through', ...(group && { group }) });
const box = (id, at, w, h, depth, group) => ({ id, type: 'extrude', at, depth, shape: { kind: 'rect', w, h }, ...(group && { group }) });
const size = (label, value) => ({ label, value, unit: 'mm', source: 'guess' });
const wheel = (group, x, d) => [
  cylinder(`${group}_axle`, [x, 0, 'base_t'], 'axle_d', 9),
  cylinder(`${group}_washer`, [x, 0, 'base_t'], 14, 1.8),
  cylinder(`${group}_disc`, [x, 0, 12], d, 6, group),
  hole(`${group}_bore`, [x, 0, 18], 'axle_d+0.4', group),
];
const EDGE = Array.from({ length: 11 }, (_, i) => -65 + 13 * i);

/** A plate with two wheels that turn each other, made of 50 plain steps. */
export const PART = {
  name: 'Two wheels',
  params: {
    base_l: size('Base length', 160), base_w: size('Base width', 120), base_t: size('Base thickness', 10), axle_d: size('Axle diameter', 8),
    small_d: size('Small wheel diameter', 40), big_d: size('Big wheel diameter', 80), post_d: size('Post diameter', 6), hole_d: size('Hole diameter', 5),
  },
  features: [
    box('base', [0, 0, 0], 'base_l', 'base_w', 'base_t'),
    ...wheel('small', -42, 'small_d'),
    ...wheel('big', 20, 'big_d'),
    ...around(4, 15, -42).map((at, i) => hole(`small_hole_${i + 1}`, [...at, 18], 4, 'small')),
    ...around(3, 9.5, -42, 45).map((at, i) => box(`small_block_${i + 1}`, [...at, 17], 3, 3, 5, 'small')),
    ...around(6, 28, 20).map((at, i) => hole(`big_hole_${i + 1}`, [...at, 18], 'hole_d', 'big')),
    ...around(6, 18, 20, 30).map((at, i) => cylinder(`big_peg_${i + 1}`, [...at, 17], 4, 7, 'big')),
    ...EDGE.map((x, i) => cylinder(`post_${i + 1}`, [x, 52, 9], 'post_d', 11)),
    ...EDGE.map((x, i) => hole(`edge_hole_${i + 1}`, [x, -52, 'base_t'], 'hole_d')),
  ],
  joints: [
    { id: 'small_turn', group: 'small', axis: '+Z', at: [-42, 0, 0], min: 0, max: 180, now: 0 },
    { id: 'big_turn', group: 'big', axis: '+Z', at: [20, 0, 0], min: -90, max: 0, now: 0 },
  ],
  ties: [{ id: 'mesh', joints: ['small_turn', 'big_turn'], ratio: -0.5 }],
};

/** app.js with a mark before and after each call. A function that is gone or renamed is an error, not a row of zeros. */
export function marked(source) {
  const has = (name) => new RegExp(`^function ${name}\\(`, 'm').test(source);
  for (const name of ['turnJoint', 'poseJoints', 'draw', 'save']) if (!has(name)) throw new Error(`app.js has no function ${name}() to time`);
  const names = ['poseJoints', 'draw', 'save', ...HAND].filter(has);
  // Functions are there before the first line runs, so whatever is handed one of them gets the timed one.
  return `${names.map((name) => `${name} = window.dragTime.timed('${name}', ${name});`).join(' ')} ${source}\nengine.build = window.dragTime.timedBuild(engine.build);\n`;
}

// Run in the page before app.js.
function setUp(prefix) {
  const mark = (name) => performance.mark(prefix + name);
  const timed = (name, run) => (...args) => {
    mark(`${name} begin`);
    try {
      return run(...args);
    } finally {
      mark(`${name} end`);
    }
  };
  let asked = 0;
  let waiting = 0;
  const frame = () => new Promise((ok) => requestAnimationFrame(ok));
  const slider = () => document.querySelector('#joint-small_turn');
  const press = () => slider().dispatchEvent(new PointerEvent('pointerdown'));
  const move = (to) => {
    slider().value = to;
    slider().dispatchEvent(new Event('input'));
  };
  const rested = async () => {
    await new Promise((ok) => setTimeout(ok, 400)); // longer than the page waits for the hand to rest
    while (waiting) await frame();
  };
  window.dragTime = {
    timed,
    timedBuild(build) {
      const call = timed('engine.build', build);
      return (...args) => {
        const id = ++asked;
        waiting++;
        mark(`asked ${id}`);
        const done = call(...args);
        done.finally(() => {
          mark(`result ${id}`);
          waiting--;
        });
        return done;
      };
    },
    rested,
    // Each press is an undo step of its own.
    async presses(count) {
      for (let i = 0; i < count; i++) {
        press();
        move(i % 2 ? 0 : 5);
        await frame();
      }
      await rested();
    },
    async drag(count) {
      let over = false;
      const tick = () => {
        mark('frame');
        if (!over) requestAnimationFrame(tick);
      };
      await frame();
      mark('start');
      tick();
      press();
      for (let i = 1; i <= count; i++) {
        await frame();
        mark('move');
        move(i);
      }
      await rested();
      over = true;
      mark('stop');
    },
  };
}

/** The marks of one drag, in order, out of a Chromium trace: [{ name, clock, processor }] in milliseconds. */
export function marksOf(events) {
  const marks = events.filter((e) => e.name.startsWith(PREFIX)).sort((a, b) => a.ts - b.ts)
    .map((e) => ({ name: e.name.slice(PREFIX.length), clock: e.ts / 1000, processor: e.tts / 1000 }));
  if (marks.some((m) => !Number.isFinite(m.processor))) throw new Error('This browser gives no processor time with its marks');
  return marks.slice(marks.findIndex((m) => m.name === 'start'), marks.findIndex((m) => m.name === 'stop') + 1);
}

/** What the drag took: { calls, results, moves, rests } as lists, and the frames and the last result on the clock. */
export function read(marks) {
  const calls = Object.fromEntries(CALLS.map((name) => [name, []]));
  const asked = new Map();
  const results = [];
  const moves = [];
  const rests = [];
  const frames = { moving: 0, after: 0 };
  const count = marks.filter((m) => m.name === 'move').length;
  const open = [];
  let lastFrame = null;
  let lastMove = null;
  let lastResult = null;
  for (const m of marks) {
    const [name, what] = m.name.split(' ');
    if (what === 'begin') open.push(m);
    else if (what === 'end') {
      const took = minus(m, open.pop());
      const byHand = open.some((o) => HAND.includes(o.name.split(' ')[0])); // the page also draws when a result comes in
      if (calls[name] && byHand) calls[name].push(took);
      if (byHand || !HAND.includes(name)) continue;
      if (name === REST) rests.push(took);
      else if (moves.length) moves.push(plus(moves.pop(), took));
    } else if (name === 'move') {
      moves.push(NONE);
      lastMove = m.clock;
    } else if (name === 'asked') asked.set(what, m.clock);
    else if (name === 'result' && asked.has(what)) {
      results.push(m.clock - asked.get(what));
      lastResult = m.clock - lastMove;
    } else if (name === 'frame') {
      const part = moves.length < count || lastFrame < lastMove ? 'moving' : 'after';
      if (lastFrame !== null) frames[part] = Math.max(frames[part], m.clock - lastFrame);
      lastFrame = m.clock;
    }
  }
  return { calls, results, moves, rests, frames, lastResult };
}

/** The middle of some numbers. */
export function middle(list) {
  const sorted = [...list].sort((a, b) => a - b);
  const half = sorted.length / 2;
  return sorted.length % 2 ? sorted[Math.floor(half)] : (sorted[half - 1] + sorted[half]) / 2;
}

export function describe({ calls, results, moves, rests, frames, lastResult }) {
  const ms = (n) => n.toFixed(2);
  const row = (name, ...cells) => [name.padEnd(34), ...cells.map((c) => String(c).padStart(9))].join(' ');
  const both = (list) => ['clock', 'processor'].flatMap((kind) => {
    const all = list.map((t) => t[kind]);
    return all.length ? [ms(middle(all)), ms(Math.max(...all))] : ['-', '-'];
  });
  const line = (name, list) => row(name, list.length, ...both(list));
  const total = (name) => calls[name].reduce((sum, t) => sum + t.processor, 0);
  const most = CALLS.reduce((a, b) => (total(b) > total(a) ? b : a));
  return [
    row('milliseconds', 'times', 'clock', '', 'processor', '').trimEnd(),
    row('', '', 'middle', 'worst', 'middle', 'worst'),
    line('poseJoints()', calls.poseJoints),
    line('engine.build(), on the page', calls['engine.build']),
    row('engine.build(), until its result', results.length, ...(results.length ? [ms(middle(results)), ms(Math.max(...results))] : ['-', '-']), '-', '-'),
    line('draw()', calls.draw),
    line('save()', calls.save),
    line('the whole movement', moves),
    line('once the hand rests', rests),
    `Longest frame: ${ms(frames.moving)} while moving, ${ms(frames.after)} after that. The engine's last result was in ${ms(lastResult)} after the last movement.`,
    `Of the four calls ${most}() takes the most: ${CALLS.map((name) => `${name} ${ms(total(name))}`).join(', ')} of processor time in the whole drag.`,
  ].join('\n');
}

/** A copy of the app as it was at a commit, with the libraries of this folder. */
function copyOf(commit) {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'talk-cad-drag-time-')));
  process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
  const files = execFileSync('git', ['archive', commit], { cwd: ROOT, maxBuffer: 2 ** 30 });
  execFileSync('tar', ['-x', '-C', dir], { input: files });
  for (const name of ['node_modules', 'vendor']) symlinkSync(realpathSync(path.join(ROOT, name)), path.join(dir, name));
  return dir;
}

async function measure({ bench, until }, undos) {
  const { page } = bench;
  const shown = () => until((n) => document.querySelectorAll('#steps li').length === n && document.querySelector('#joint-small_turn'), PART.features.length);
  await page.evaluate(() => [localStorage, sessionStorage].forEach((store) => store.clear()));
  await page.reload();
  await page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part: PART })) });
  await shown();
  await page.evaluate(() => window.dragTime.rested());
  await page.evaluate(() => localStorage.removeItem('talk-cad-undo')); // opening it was a step
  await page.reload();
  await shown();
  await page.evaluate(() => window.dragTime.rested());
  await page.evaluate((n) => window.dragTime.presses(n), undos);
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad-undo'))?.past.length ?? 0);
  if (kept !== undos) throw new Error(`The page has ${kept} undo steps, not ${undos}`);
  const browser = page.context().browser();
  await browser.startTracing(page, { categories: ['blink.user_timing'] });
  await page.evaluate((n) => window.dragTime.drag(n), MOVES);
  const { traceEvents } = JSON.parse(String(await browser.stopTracing()));
  const stands = await page.evaluate(() => ['small', 'big'].map((id) => document.querySelector(`#joint-${id}_turn`).valueAsNumber));
  if (stands[0] !== MOVES || stands[1] !== -MOVES / 2) throw new Error(`The wheels stand at ${stands}`);
  if (bench.errors.length) throw new Error(bench.errors.join('\n'));
  return read(marksOf(traceEvents));
}

async function main() {
  const [commit] = process.argv.slice(2);
  const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
  const root = commit ? copyOf(git('rev-parse', '--verify', `${commit}^{commit}`)) : ROOT;
  process.chdir(root); // the helpers read the example pictures from there
  const helpers = await import(pathToFileURL(path.join(root, 'test/page.js')));
  const app = marked(readFileSync('src/app.js', 'utf8'));
  helpers.openPage(`(${setUp})(${JSON.stringify(PREFIX)})`);
  helpers.test('a slider dragged through 60 small movements', async () => {
    await helpers.bench.page.route('**/src/app.js*', (route) => route.fulfill({ contentType: 'text/javascript', body: app }));
    const version = commit ? git('log', '-1', '--format=%h %s', commit) : `${git('log', '-1', '--format=%h %s')}${git('status', '--porcelain', '--', 'src') ? ', with changes' : ''}`;
    console.log(`${version}\n${MOVES} movements, one in each frame, on ${PART.features.length} steps. Load of the computer: ${loadavg()[0].toFixed(1)}`);
    for (const undos of UNDOS) console.log(`\n${undos ? `With ${undos} undo steps` : 'With an empty undo list'}\n${describe(await measure(helpers, undos))}`);
    console.log('');
  });
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
