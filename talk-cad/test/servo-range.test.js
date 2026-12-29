// What the build report says of a hinge that should turn further than its servo can.
import assert from 'node:assert/strict';
import { BOUGHT, boughtPart } from '../src/bought.js';
import { rangeProblems } from '../src/servo-range.js';
import { loadKernel } from './load-kernel.js';
import { test } from './part.js';

const box = (id, at, more) => ({ id, type: 'extrude', at, depth: 10, shape: { kind: 'rect', w: 60, h: 60 }, ...more });
const motor = { id: 'motor', type: 'bought', group: 'motor', part: 'servo micro', axis: '+Z', at: [0, 0, 0] };
const turn = (group, range, more) => ({ id: `${group}_turn`, group, axis: '+Z', at: [0, 0, 0], min: -range / 2, max: range / 2, now: 0, ...more });

// A turntable on the shaft of a servo, and beside it a second piece that `tie` moves along.
const table = (range, { servo, second, tie, more = [], params = {} } = {}) => ({
  name: 'x', params,
  features: [box('base', [0, 0, -40]), box('plate', [0, 0, 8], { group: 'table' }), ...(second ? [box('disc', [100, 0, 8], { group: 'second' })] : []), { ...motor, ...servo }, ...more],
  joints: [turn('table', range), ...(second ? [turn('second', second.range, { at: [100, 0, 0], ...second.joint })] : [])],
  ...(tie && { ties: [{ id: 'gears', joints: ['table_turn', 'second_turn'], ...tie }] }),
});
const said = (part) => rangeProblems(part, () => ({}));
const quiet = (part, why) => assert.deepEqual(said(part), [], why);
function warns(part, id, ...texts) {
  const found = said(part);
  assert.deepEqual(found.map((p) => [p.id, p.level]), [[id, 'warning']]);
  for (const text of texts) assert.match(found[0].text, text);
}

test('a servo on a hinge that goes all the way round is told of, with both numbers and the ways out', () => {
  warns(table(360), 'table_turn', /^joint "table_turn" should turn 360 degrees, from -180 to 180, but its servo, "servo micro", turns only about 180 in all: /, /narrower limits.* stepper or gear motor.* gears between/);
});

test('a hinge within the travel of its servo gives nothing, and each servo has its own travel', () => {
  quiet(table(180));
  warns(table(180, { servo: { part: 'servo standard' } }), 'table_turn', /"servo standard", turns only about 120 /);
  quiet(table(120, { servo: { part: 'servo standard' } }));
  quiet(table(180, { servo: { part: 'servo strong' } }));
});

test('steppers and gear motors turn on and on, and a servo that drives nothing or is off does not count', () => {
  for (const part of BOUGHT.filter((name) => /^(?:stepper|gearmotor) /.test(name))) {
    assert.equal(boughtPart(part).travel, undefined);
    quiet(table(360, { servo: { part } }), part);
  }
  quiet(table(360, { servo: { at: [0, 40, 0] } }), 'beside the hinge');
  quiet(table(360, { servo: { off: true } }));
});

test('what a tie moves along counts with its ratio', () => {
  quiet(table(180, { second: { range: 360 }, tie: { ratio: -2 } }), 'gears of 2 to 1 make a whole turn of half a turn');
  warns(table(180, { second: { range: 180 }, tie: { ratio: 0.5 } }), 'second_turn', /should turn 180 degrees, for which joint "table_turn" has to turn 360 degrees, but .* about 180 in all/, /"second_turn" moves further/);
  warns(table(180, { second: { range: 360 }, tie: { ratio: '-small/large' }, params: { small: { value: 20 }, large: { value: 20 } } }), 'second_turn', /has to turn 360 degrees/);
  quiet(table(60, { second: { range: 60 }, tie: { ratio: 0.333 } }), 'a rounded ratio');
});

test('a rack counts too, and a table or a tie that leads to the servo does not', () => {
  const slide = { type: 'slide', axis: '+X', min: 0, max: 100 };
  warns(table(180, { second: { joint: slide }, tie: { ratio: 0.35 } }), 'second_turn', /should slide 100 mm, for which joint "table_turn" has to turn 286 degrees/);
  quiet(table(180, { second: { range: 720 }, tie: { follows: [[0, 0], [90, 12]] } }));
  quiet(table(180, { second: { range: 720 }, tie: { joints: ['second_turn', 'table_turn'], ratio: 0.25 } }));
});

test('two servos on one hinge are told of once, by the one that turns least', () => {
  warns(table(200, { more: [{ ...motor, id: 'other', group: 'other', part: 'servo standard', axis: '-Z', at: [0, 0, 60] }] }), 'table_turn', /"servo standard", turns only about 120 /);
});

test('the engine tells it in the build report', async () => {
  const kernel = await loadKernel();
  const short = (part) => kernel.build(part).problems.filter((p) => /turns only about/.test(p.text)).map((p) => p.id);
  assert.deepEqual(short(table(360)), ['table_turn']);
  assert.deepEqual(short(table(180)), []);
});
