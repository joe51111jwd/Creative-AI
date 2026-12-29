// What the build report says of a linear bearing or carriage that runs off the end of its rod or rail.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { movementProblems } from '../src/engine.js';
import { applyLine } from '../src/model.js';
import { railProblems } from '../src/rail-check.js';

const bought = (id, part, more) => ({ id, type: 'bought', part, axis: '+Z', at: [0, 0, 0], ...more });
const rod = (more) => bought('rod', 'rod 8mm', { len: 100, ...more });
const bearing = (more) => bought('lm8', 'bearing LM8UU', { group: 'carriage', ...more });
const rail = (more) => bought('rail', 'linear rail MGN12', { len: 200, ...more });
const block = (more) => bought('block', 'carriage MGN12H', { group: 'carriage', ...more });
const slide = (max, more) => ({ id: 'go', type: 'slide', group: 'carriage', axis: '+Z', min: 0, max, now: 0, ...more });
const partOf = (features, joints, more) => ({ params: {}, features, joints: [joints].flat(), ...more });

const quiet = (part, why) => assert.deepEqual(railProblems(part), [], why);
function one(part, text) {
  const problems = railProblems(part);
  assert.equal(problems.length, 1, JSON.stringify(problems));
  assert.deepEqual([problems[0].id, problems[0].level], ['go', 'warning']);
  assert.match(problems[0].text, text);
}

test('a bearing sent past the end of its rod tells the length and the limit, and either one settles it', () => {
  const part = partOf([rod(), bearing()], slide(200));
  one(part, /^joint "go" runs the linear bearing "lm8" 124 mm off the \+Z end of "rod" at 200 mm, .*"len":224 in all, or send "max":76 for the joint$/);
  assert.equal(movementProblems(part).filter(({ text }) => text.includes('"len":224')).length, 1);
  quiet(partOf([rod(), bearing()], slide(60)));
  quiet(partOf([rod(), bearing()], slide(76)));
  quiet(partOf([rod({ len: 224 }), bearing()], slide(200)));
});

test('a slide along X, a rod drawn the other way and one that starts too late', () => {
  const lying = (more) => partOf([rod({ axis: '+X', ...more }), bearing({ axis: '+X' })], slide(200, { axis: '+X' }));
  one(lying(), /124 mm off the \+X end .*"len":224 in all, or send "max":76/);
  one(lying({ axis: '-X', at: [100, 0, 0] }), /off the \+X end .*"len":224 in all and its "at" 124 mm further out toward the \+X end, or send "max":76/);
  one(partOf([rod(), bearing({ at: [0, 0, 60] })], slide(0, { min: -90 })), /30 mm off the -Z end .*at -90 mm, the lower end .*"len":130 in all and its "at" 30 mm further out toward the -Z end, or send "min":-60/);
  one(partOf([rod(), bearing({ at: [0, 0, 60] })], slide(90, { min: -90 })), /30 mm off the -Z end .* and the .* 74 mm off the \+Z end .*longer at both ends, with "len":204 in all .*"min":-60 and "max":16 for/);
  one(partOf([rod(), bearing()], slide(200, { axis: '-Z' })), /200 mm off the -Z end of/);
});

test('a carriage on a linear rail is told of in the same way', () => {
  one(partOf([rail(), block()], slide(180, { axis: '+X' })), /the carriage "block" 25\.4 mm off the \+X end of "rail" at 180 mm.*"len":225\.4 in all, or send "max":154\.6 for/);
  quiet(partOf([rail(), block()], slide(154.6, { axis: '+X' })));
  const turned = { rot: { axis: 'Z', deg: 90 } };
  one(partOf([rail(turned), block(turned)], slide(180, { axis: '+Y' })), /25\.4 mm off the \+Y end/);
  one(partOf([rail({ axis: '+X' }), block({ axis: '+X' })], slide(180, { axis: '+Y' })), /25\.4 mm off the \+Y end/);
  quiet(partOf([rail(), block({ axis: '-Z' })], slide(180, { axis: '+X' })), 'it faces the other way');
});

test('sizes and expressions count', () => {
  const size = (value) => ({ label: 'x', value, unit: 'mm', source: 'guess' });
  const sized = (travel) => {
    const part = partOf([rod({ len: 'rod_l' }), bearing()], [], { params: { rod_l: size(100), travel: size(travel) } });
    const { now, ...line } = slide('travel + 10');
    applyLine(part, { joint: line });
    return part;
  };
  one(sized(90), /24 mm off .*"len":124 in all, or send "max":76/);
  quiet(sized(60));
});

test('a joint tied to another one goes only as far as that one takes it', () => {
  const tied = (max) => partOf([rod(), bearing()], [slide(500, { min: -500 }), { id: 'turn', group: 'pulley', axis: '+Z', at: [50, 0, 0], min: 0, max, now: 0 }], { ties: [{ id: 'belt', joints: ['turn', 'go'], ratio: 0.1 }] });
  one(tied(1000), /24 mm off the \+Z end of "rod" at 100 mm.*"len":124 in all, or send "max":76/);
  quiet(tied(700));
});

test('two rods with two bearings on each give one warning for each rod, for the bearing that is furthest out', () => {
  const at = [[0, 0, 0], [0, 0, 40]];
  const both = [rod(), rod({ id: 'rod_b', at: [50, 0, 0] }), bearing({ at }), bearing({ id: 'lm8_b', at: at.map(([, y, z]) => [50, y, z]) })];
  const problems = railProblems(partOf(both, slide(60)));
  assert.equal(problems.length, 2);
  for (const { text } of problems) assert.match(text, /24 mm off .*"len":124 in all, or send "max":36/);
  one(partOf([rod({ at: [[0, 0, 0], [50, 0, 0]] }), bearing({ at: [[0, 0, 0], [50, 0, 40]] })], slide(60)), /24 mm off .*"max":36/);
});

test('rods from end to end are one, and a gap ends it', () => {
  const next = (z) => rod({ id: 'rod_b', at: [0, 0, z] });
  quiet(partOf([rod(), next(100), bearing()], slide(170)));
  one(partOf([rod(), next(100), bearing()], slide(200)), /24 mm off the \+Z end of "rod_b".*"len":124 in all, or send "max":176/);
  one(partOf([rod(), next(150), bearing()], slide(200)), /off the \+Z end of "rod" /);
});

test('a stage on a stage has its own rod, and what is fastened to a piece goes along with it', () => {
  const gantry = slide(300, { id: 'gantry_go', group: 'gantry', axis: '+X' });
  one(partOf([rod({ group: 'gantry' }), bearing()], [gantry, slide(200, { on: 'gantry' })]), /124 mm off/);
  one(partOf([rod({ group: 'frame' }), bearing({ group: 'holder' })], [slide(200), { id: 'f', type: 'fixed', group: 'frame' }, { id: 'h', type: 'fixed', group: 'holder', on: 'carriage' }]), /124 mm off/);
});

test('nothing is said without a rod on that line, or when it cannot be told', () => {
  quiet(partOf([bearing()], slide(200)));
  quiet(partOf([rod({ at: [20, 0, 0] }), bearing()], slide(200)), 'beside it');
  quiet(partOf([rod({ axis: '+X' }), bearing()], slide(200)), 'across it');
  quiet(partOf([rod({ group: 'carriage' }), bearing()], slide(200)), 'the rod goes along');
  quiet(partOf([rod({ off: true }), bearing()], slide(200)));
  quiet(partOf([rod({ op: 'cut' }), bearing()], slide(200)), 'only its opening');
  quiet(partOf([rod({ len: 'nope' }), bearing()], slide(200)));
  quiet({ params: {}, features: [rod(), bearing()] });
});

test('no limit is given when the bearing sticks out as modelled', () => {
  one(partOf([rod(), bearing({ at: [0, 0, 90] })], slide(50)), /64 mm off .*"len":164 in all$/);
});
