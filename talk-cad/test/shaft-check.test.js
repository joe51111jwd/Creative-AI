// What the build report says of a gear whose hole does not fit the shaft of the motor or the smooth rod it sits on.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shaftProblems } from '../src/shaft-check.js';

const motor = (more) => ({ id: 'motor', type: 'bought', group: 'motor', part: 'stepper nema17', axis: '+Z', at: [0, 0, 0], ...more });
const gear = (bore, more) => ({ id: 'pinion', type: 'gear', group: 'pinion', at: [0, 0, 8], teeth: 20, module: 1, h: 8, bore, ...more });
const partOf = (...features) => ({ params: { b: { label: 'x', value: 0.8, unit: 'cm', source: 'guess' } }, features });
const rod = (d, more) => ({ id: 'hub', type: 'cylinder', group: 'pinion', at: [0, 0, 8], d, h: 8, ...more });
const drill = (d, more) => ({ id: 'drill', type: 'hole', group: 'pinion', at: [0, 0, 16], d, depth: 'through', ...more });

const quiet = (part, why) => assert.deepEqual(shaftProblems(part), [], why);
function one(part, text) {
  const problems = shaftProblems(part);
  assert.equal(problems.length, 1, JSON.stringify(problems));
  assert.deepEqual([problems[0].id, problems[0].level], ['pinion', 'warning']);
  assert.match(problems[0].text, text);
}

test('a bore that is too wide or too narrow tells the one to send', () => {
  one(partOf(motor(), gear(8)), /^gear "pinion" has a bore of 8 mm but sits on the shaft of "motor", which is 5 mm across, so it spins loose: send "bore":5\.2$/);
  one(partOf(motor(), gear(3)), /bore of 3 mm .* 5 mm across, so it does not go on: send "bore":5\.2$/);
  one(partOf(motor(), gear('b')), /bore of 8 mm/);
  one(partOf(motor({ part: 'stepper nema23' }), gear(5)), /6\.35 mm across.*"bore":6\.55$/);
  one(partOf(motor({ part: 'stepper 28BYJ-48' }), gear(8, { at: [0, 0, 2] })), /5 mm across, so it spins loose: send "bore":5\.2$/);
});

test('a bore that fits gives nothing', () => {
  for (const bore of [5, 5.2, 5.5]) quiet(partOf(motor(), gear(bore)), `${bore}`);
});

test('it holds whichever way the motor points, and only along its shaft', () => {
  one(partOf(motor({ axis: '-Y', at: [0, 30, 5] }), gear(8, { axis: '+Y', at: [0, 10, 5] })), /8 mm/);
  one(partOf(motor(), gear(8, { axis: '-Z', at: [0, 0, 20] })), /8 mm/);
  one(partOf(motor({ part: 'gearmotor TT' }), gear(8, { at: [0, 0, -27] })), /5\.4 mm across/);
  quiet(partOf(motor(), gear(8, { at: [0, 0, 24] })), 'past the end');
  quiet(partOf(motor(), gear(8, { at: [20, 0, 8] })), 'beside the motor');
  quiet(partOf(motor(), gear(8, { axis: '+X' })), 'across the shaft');
});

test('servos, gears without a bore, copies and steps that are off give nothing', () => {
  quiet(partOf(motor({ part: 'servo standard' }), gear(8, { at: [0, 0, 0] })));
  for (const bore of [0, undefined, 'nothing']) quiet(partOf(motor(), gear(bore)));
  quiet(partOf(motor(), gear(8, { at: [40, 0, 8] }), { id: 'more', type: 'copy', of: 'pinion', group: 'other', move: [-40, 0, 0] }));
  quiet(partOf(motor({ off: true }), gear(8)));
  quiet(partOf(motor({ op: 'cut' }), gear(8)));
  quiet(partOf(motor({ part: 'no such motor' }), gear(8)));
});

test('a gear is told of once, however many shafts it misses', () => {
  const at = [[0, 0, 0], [40, 0, 0]];
  one(partOf(motor({ at }), gear(8, { at: at.map(([x]) => [x, 0, 8]) })), /8 mm/);
});

test('what fills the hole takes the shaft instead', () => {
  quiet(partOf(motor(), gear(8), rod(8)), 'a hub');
  quiet(partOf(motor(), gear(8), rod(7.8, { group: 'hub' })), 'a hub of its own');
  quiet(partOf(motor(), gear(12, { teeth: 30 }), rod(16)), 'a hub that is wider than the hole');
  quiet(partOf(motor(), gear(20, { teeth: 40, at: [0, 0, 12] }), motor({ id: 'coupling', group: 'coupling', part: 'coupling 5x8', at: [0, 0, 10] })), 'a coupling');
  one(partOf(motor(), gear(8), rod(12, { at: [0, 0, 16] })), /8 mm/); // a hub behind the gear
  one(partOf(motor(), gear(8), rod(5, { group: 'axle' })), /8 mm/);
});

test('what lies around the gear does not fill its hole', () => {
  one(partOf(motor(), gear(8), gear(undefined, { id: 'ring', group: 'ring', teeth: 60, inside: true, od: 70 })), /8 mm/);
  one(partOf(motor(), rod(60, { id: 'case', group: 'case' }), drill(50, { group: 'case' }), gear(8)), /8 mm/);
  const [body, cavity] = [rod(60, { group: undefined }), drill(50, { group: undefined })];
  one(partOf(motor(), body, cavity, gear(8, { group: undefined })), /8 mm/);
});

test('a later cut that widens the whole hole is not judged, and any other is no excuse', () => {
  quiet(partOf(motor(), gear(3), drill(5.2)));
  quiet(partOf(motor(), gear(3), motor({ id: 'seat', op: 'cut', group: 'pinion', gap: 0.1 })));
  one(partOf(motor(), gear(3), drill(8, { depth: 2 })), /3 mm/);
  one(partOf(motor(), gear(8), drill(5)), /8 mm/);
  one(partOf(motor(), drill(5.2), gear(3)), /3 mm/);
});

const axle = (more) => ({ id: 'axle', type: 'bought', group: 'axle', part: 'rod 8mm', len: 60, axis: '+Z', at: [0, 0, -10], ...more });
const fixed = (group, on) => ({ id: `${group}_on`, type: 'fixed', group, on });
const hinge = (group) => ({ id: `${group}_turn`, type: 'hinge', group, axis: '+Z', at: [0, 0, 0], min: -360, max: 360, now: 0 });
const joined = (joints, ...features) => ({ ...partOf(...features), joints });

test('a bore that is smaller than a smooth rod tells the one to send', () => {
  one(partOf(axle(), gear(3)), /^gear "pinion" has a bore of 3 mm but sits on the rod "axle", which is 8 mm across, so it does not go on: send "bore":8\.2$/);
  one(joined([hinge('pinion')], axle(), gear(3)), /3 mm/);
  for (const d of [3, 4, 5, 6, 8, 10, 12]) one(partOf(axle({ part: `rod ${d}mm` }), gear(d - 1)), new RegExp(`${d} mm across.*"bore":${d}\\.2$`));
  quiet(partOf(axle(), gear(8.2)));
});

test('a rod counts only along its length', () => {
  quiet(partOf(axle({ len: 18 }), gear(3)), 'it ends where the gear starts');
  one(partOf(axle({ len: 'b*3' }), gear(3)), /3 mm/);
  one(partOf(axle({ axis: '-X', at: [30, 0, 8] }), gear(3, { axis: '+X', at: [0, 0, 8] })), /3 mm/);
  quiet(partOf(axle({ len: undefined }), gear(3)), 'no length');
  quiet(partOf(axle({ op: 'cut', gap: 0.1 }), gear(3)), 'an opening for a rod');
});

test('a hole that is wider than the rod is wrong only when the gear turns with it', () => {
  quiet(partOf(axle(), gear(12)), 'nothing joins them');
  quiet(joined([hinge('pinion')], axle(), gear(12)), 'it turns on the rod');
  quiet(joined([hinge('pinion'), hinge('axle')], axle(), gear(12)), 'both turn by themselves');
  const loose = /bore of 12 mm .*rod "axle".* so it spins loose: send "bore":8\.2$/;
  one(partOf(axle({ group: 'pinion' }), gear(12)), loose);
  one(partOf(axle({ group: undefined }), gear(12, { group: undefined })), loose);
  one(joined([hinge('pinion'), fixed('axle', 'pinion')], axle(), gear(12)), loose);
  one(joined([hinge('axle'), fixed('pinion', 'axle')], axle(), gear(12)), loose);
  one(joined([hinge('hub'), fixed('pinion', 'hub'), fixed('axle', 'hub')], axle(), gear(12)), loose);
});

test('the large and the tapered bearings fill the hole of a gear up to their outside', () => {
  const joints = [hinge('axle'), fixed('pinion', 'axle')];
  for (const [part, across] of [['bearing 6006', 55], ['bearing 6810', 65], ['bearing 30206', 62]]) {
    const on = (bore) => joined(joints, axle(), axle({ id: 'bearing', group: 'bearing', part, len: undefined, at: [0, 0, 8] }), gear(bore, { teeth: 90 }));
    quiet(on(across + 0.2), part);
    one(on(across - 2), /spins loose/);
  }
});

test('a gear on a bearing or a sleeve around the rod is fine', () => {
  const bearing = axle({ id: 'bearing', group: 'bearing', part: 'bearing 608', len: undefined, at: [0, 0, 8] });
  const joints = [hinge('axle'), fixed('pinion', 'axle')];
  quiet(joined(joints, axle(), bearing, gear(22.2, { teeth: 40 })));
  quiet(joined(joints, axle(), rod(12, { group: 'sleeve' }), gear(12.2)));
});

test('a rod end is not a rod that a gear sits on', () => {
  quiet(partOf(axle({ part: 'rod end M6', len: undefined }), gear(12)));
  quiet(partOf(axle({ part: 'rod end M6', len: undefined, group: 'pinion' }), gear(24)));
});
