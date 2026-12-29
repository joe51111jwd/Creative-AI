// Playing a finished, detailed model stays smooth: no frame takes the page more than 33 ms of work.
import assert from 'node:assert/strict';
import { applyLine, emptyPart } from '../src/model.js';
import { roundOf } from '../src/motion.js';
import { bench, openPage, steps, test } from './page.js';

const MOST = 33; // ms of work for one frame
const TO_START = 400; // ms in which the pieces go to where the round begins, as in app.js

// A made-up press: a crank wheel pushes a ram down on a spring and drives a pinion, behind a hinged door.
const make = (id, type, more) => ({ feature: { id, type, ...more } });
const block = (id, at, [w, h], depth, more) => make(id, 'extrude', { at, depth, shape: { kind: 'rect', w, h }, ...more });
const around = (count, center) => ({ circle: { count, axis: 'Y', center, angle: 360 } });
const [WHEEL, PINION] = [[0, 0, 110], [42, 0, 110]];
const PRESS = [
  block('housing', [0, 0, 0], [120, 60], 160, { hollow: { t: 3, open: ['-Y'] } }),
  block('back_ribs', [0, 25, 10], [3, 6], 140, { repeat: { linear: { count: 7, step: [15, 0, 0], centered: true } } }),
  block('floor_ribs', [0, 0, 2], [3, 52], 5, { repeat: { linear: { count: 5, step: [22, 0, 0], centered: true } } }),
  make('axle', 'cylinder', { axis: '+Y', at: [0, 8, 110], d: 10, h: 20 }),
  make('small_axle', 'cylinder', { axis: '+Y', at: [42, 8, 110], d: 5, h: 20 }),
  make('vents', 'extrude', { op: 'cut', axis: '+X', at: [-61, 0, 30], depth: 5, shape: { kind: 'slot', len: 30, w: 4 }, repeat: { linear: { count: 8, step: [0, 0, 12] } } }),
  make('feet', 'cylinder', { axis: '-Z', at: [45, 18, 1], d: 14, h: 7, round: 1, repeat: [{ mirror: 'X' }, { mirror: 'Y' }] }),
  make('return_spring', 'spring', { axis: '+Z', at: [0, 0, 6], d: 18, wire: 2, h: 23, turns: 6, to: 'ram' }),
  make('wheel', 'cylinder', { group: 'wheel', axis: '+Y', at: WHEEL, d: 60, h: 7 }),
  make('wheel_teeth', 'extrude', { group: 'wheel', axis: '+Y', at: [0, 0, 141], depth: 7, shape: { kind: 'rect', w: 2.4, h: 4 }, repeat: around(36, WHEEL) }),
  make('wheel_holes', 'hole', { group: 'wheel', axis: '+Y', at: [20, 0, 110], d: 9, depth: 'through', repeat: around(6, WHEEL) }),
  make('crank_pin', 'cylinder', { group: 'wheel', axis: '-Y', at: [0, 1, 90], d: 5, h: 11 }),
  make('pinion', 'cylinder', { group: 'pinion', axis: '+Y', at: PINION, d: 16, h: 7 }),
  make('pinion_teeth', 'extrude', { group: 'pinion', axis: '+Y', at: [42, 0, 118.5], depth: 7, shape: { kind: 'rect', w: 2, h: 3 }, rot: { axis: 'Y', deg: 15, about: PINION }, repeat: around(12, PINION) }),
  make('pinion_hub', 'cylinder', { group: 'pinion', axis: '-Y', at: [42, 1, 110], d: 9, h: 6, round: 1 }),
  make('rod', 'extrude', { group: 'rod', axis: '-Y', at: [0, -2, 65], depth: 5, shape: { kind: 'slot', len: 62, w: 12, angle: 90 }, round: 1 }),
  make('rod_eyes', 'cylinder', { group: 'rod', axis: '-Y', at: [[0, -2, 90], [0, -2, 40]], d: 15, h: 6 }),
  make('rod_bores', 'hole', { group: 'rod', axis: '-Y', at: [[0, -2, 90], [0, -2, 40]], d: 5, depth: 'through' }),
  make('ram', 'cylinder', { group: 'ram', axis: '+Z', at: [0, 4, 28], d: 24, h: 24, round: 2 }),
  make('ram_grooves', 'revolve', { group: 'ram', op: 'cut', axis: 'Z', at: [0, 4, 34], profile: [[11, 0], [13, 0], [13, 2], [11, 2]], repeat: { linear: { count: 3, step: [0, 0, 5] } } }),
  make('ram_slot', 'extrude', { group: 'ram', op: 'cut', axis: '-Y', at: [0, -1, 40], depth: 12, shape: { kind: 'rect', w: 18, h: 30 } }),
  make('ram_pin', 'cylinder', { group: 'ram', axis: '-Y', at: [0, 0, 40], d: 5, h: 9 }),
  block('door', [0, -33, 0], [120, 5], 160, { group: 'door', round: 1.5 }),
  make('door_slots', 'extrude', { group: 'door', op: 'cut', axis: '+Y', at: [0, -37, 60], depth: 9, shape: { kind: 'slot', len: 70, w: 4 }, repeat: { linear: { count: 8, step: [0, 0, 10] } } }),
  make('knob', 'revolve', { group: 'door', axis: 'Y', at: [48, -35, 80], profile: [[0, 0], [5, 0], [5, -8], { curve: [[10, -13], [7, -20], [0, -22]] }] }),
  { joint: { id: 'wheel_turn', group: 'wheel', axis: '+Y', at: WHEEL, min: 0, max: 360, now: 0 } },
  { joint: { id: 'pinion_turn', group: 'pinion', axis: '+Y', at: PINION, min: -2000, max: 2000, now: 0 } },
  { joint: { id: 'rod_turn', group: 'rod', on: 'wheel', axis: '+Y', at: [0, 0, 90], min: -720, max: 720, now: 0 } },
  { joint: { id: 'ram_slide', group: 'ram', type: 'slide', axis: '+Z', min: -5, max: 60, now: 0 } },
  { joint: { id: 'door_hinge', group: 'door', axis: '-Z', at: [-60, -30, 0], min: 0, max: 110, now: 0 } },
  { tie: { id: 'gears', joints: ['wheel_turn', 'pinion_turn'], ratio: -3 } },
  { tie: { id: 'ram_joint', groups: ['rod', 'ram'], at: [0, 0, 40] } },
];
const part = emptyPart();
for (const line of PRESS) assert.ok(applyLine(part, line).changed, JSON.stringify(line));
const round = roundOf(part);

openPage({ content: `localStorage.setItem('talk-cad', ${JSON.stringify(JSON.stringify({ part }))}); sessionStorage.setItem('talk-cad-here', 'true')` });

// The time the page's own thread worked on each frame, in ms. This is processor time and not time on the
// clock, so other programs don't count. A task belongs to the frame that was marked last,
// and one of less than a microsecond comes without a time.
function workOf({ traceEvents }) {
  const marks = traceEvents.filter((e) => e.name === 'smooth-frame').sort((a, b) => a.ts - b.ts);
  const own = traceEvents.filter((e) => e.name === 'RunTask' && e.pid === marks[0].pid && e.tid === marks[0].tid).sort((a, b) => a.ts - b.ts);
  assert.ok(own.some((e) => e.tdur > 0), 'the browser tells the processor time of each task');
  const work = marks.map(() => 0);
  let frame = -1;
  for (const { ts, dur, tdur = 0 } of own) {
    while (marks[frame + 1]?.ts < ts + dur) frame++;
    if (frame >= 0) work[frame] += tdur / 1000;
  }
  return work;
}

test('the detailed model is finished', async () => {
  assert.equal(part.features.length, 25);
  await bench.page.locator('#play').waitFor({ timeout: 300000 });
  assert.equal(await steps(), 25);
});

test('no frame of a full round takes the page more than 33 ms of work', async () => {
  const browser = bench.page.context().browser();
  await browser.startTracing(bench.page, { categories: ['-*', 'blink.user_timing', 'disabled-by-default-devtools.timeline'] });
  const { times, ends } = await bench.page.evaluate((long) => new Promise((done) => {
    const [times, ends] = [[], {}];
    const sliders = [...document.querySelectorAll('#joints [type=range]')];
    let began = null;
    requestAnimationFrame(function frame(now) {
      performance.mark('smooth-frame');
      times.push(now);
      for (const { id, value } of sliders) ends[id] = Math.max(ends[id] ?? -Infinity, Number(value));
      if (began === null) document.querySelector('#play').click();
      began ??= now;
      if (now - began < long) requestAnimationFrame(frame);
      else done({ times, ends });
    });
  }), TO_START + round.seconds * 1000);
  const work = workOf(JSON.parse(await browser.stopTracing()));
  const between = times.slice(1).map((t, i) => t - times[i]);
  const told = (list) => {
    const sorted = list.toSorted((a, b) => a - b);
    return `longest ${sorted.at(-1).toFixed(1)} ms, middle ${sorted[sorted.length >> 1].toFixed(1)} ms`;
  };
  console.log(`${times.length} frames. The page's own work: ${told(work)}. Between frames: ${told(between)}.`);
  assert.ok(ends['joint-wheel_turn'] > 350 && ends['joint-door_hinge'] > 105, `the model went its full round: ${JSON.stringify(ends)}`);
  assert.ok(Math.max(...work) < MOST, `frame ${work.indexOf(Math.max(...work))} took ${Math.max(...work).toFixed(1)} ms of work`);
  assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []);
});
