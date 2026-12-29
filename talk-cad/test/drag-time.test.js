// The script that times what each small movement of a joint slider costs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { describe, marked, marksOf, middle, PART, read } from '../scripts/drag-time.mjs';

// Marks as Chromium traces them, from rows of a name, the clock and the processor time in milliseconds.
const trace = (...rows) => rows.map(([name, clock, processor]) => ({ name: `drag-time ${name}`, ts: clock * 1000, tts: processor * 1000 }));
const near = (got, want) => assert.ok(Math.abs(got - want) < 1e-6, `${got}, not ${want}`);

const DRAG = trace(
  ['draw begin', 0, 0], ['draw end', 5, 5], // before the drag
  ['start', 10, 10], ['frame', 10, 10],
  ['move', 20, 11],
  ['turnJoint begin', 20, 11], ['poseJoints begin', 21, 12], ['poseJoints end', 23, 13], ['turnJoint end', 24, 14],
  ['frame', 30, 14],
  ['followHand begin', 30, 14], ['followHand end', 31, 15],
  ['move', 40, 15],
  ['turnJoint begin', 40, 15], ['turnJoint end', 42, 17],
  ['frame', 60, 17],
  ['settleTurn begin', 70, 17], ['followHand begin', 70, 17], ['followHand end', 71, 18],
  ['asked 7', 71, 18], ['engine.build begin', 71, 18], ['engine.build end', 72, 19],
  ['draw begin', 72, 19], ['draw end', 76, 22], ['save begin', 76, 22], ['save end', 77, 23], ['settleTurn end', 78, 24],
  ['draw begin', 90, 24], ['draw end', 99, 33], // the page draws by itself when the result is in
  ['result 7', 100, 33], ['frame', 105, 33], ['stop', 106, 33],
);

test('each call counts once, by the clock and by the processor, and only where the hand set it off', () => {
  const { calls, results, moves, rests, frames, lastResult } = read(marksOf([{ name: 'other', ts: 1 }, ...DRAG]));
  const times = (list) => list.map(({ clock, processor }) => [clock, processor].map((n) => +n.toFixed(6)));
  assert.deepEqual(times(calls.poseJoints), [[2, 1]]);
  assert.deepEqual(times(calls['engine.build']), [[1, 1]]);
  assert.deepEqual(times(calls.draw), [[4, 3]]);
  assert.deepEqual(times(calls.save), [[1, 1]]);
  assert.deepEqual(times(moves), [[5, 4], [2, 2]], 'what follows in the next frame belongs to its movement');
  assert.deepEqual(times(rests), [[8, 7]]);
  near(results[0], 29);
  near(lastResult, 60);
  near(frames.moving, 30);
  near(frames.after, 45);
});

test('the table names the call that takes the most', () => {
  const text = describe(read(marksOf(DRAG)));
  assert.match(text, /^draw\(\) +1 +4\.00 +4\.00 +3\.00 +3\.00$/m);
  assert.match(text, /^the whole movement +2 +3\.50 +5\.00 +3\.00 +4\.00$/m);
  assert.match(text, /Of the four calls draw\(\) takes the most/);
  assert.equal(middle([5, 1, 3]), 3);
  assert.equal(middle([4, 1, 3, 2]), 2.5);
});

test('marks without processor time are refused', () => {
  assert.throws(() => marksOf([{ name: 'drag-time start', ts: 1 }]), /no processor time/);
});

test('the calls that are timed are in app.js, and one that is gone is told', () => {
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  const out = marked(app);
  assert.ok(out.includes(app), 'the app itself stays as it is');
  assert.match(out, /^poseJoints = .* settleTurn = /);
  assert.throws(() => marked(app.replace('function save()', 'function keep()')), /no function save\(\)/);
});

test('the part has 50 steps, two joints and a tie', () => {
  assert.equal(PART.features.length, 50);
  assert.equal(new Set(PART.features.map((f) => f.id)).size, 50);
  assert.deepEqual([PART.joints.length, PART.ties.length], [2, 1]);
});
