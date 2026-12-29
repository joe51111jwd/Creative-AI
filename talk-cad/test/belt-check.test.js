// What the build report says of pulleys on one belt that turn at the wrong ratio, the wrong way, or not together.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { beltProblems } from '../src/belt-check.js';

const at = (u, v, d, side) => ({ c: [u, v], d, ...(side && { side }) });
const hinge = (group, spot, more) => ({ id: `${group}_turn`, group, axis: '+Z', at: spot, min: -360, max: 360, now: 0, ...more });
const tie = (a, b, ratio) => ({ id: `${a}_${b}`, joints: [`${a}_turn`, `${b}_turn`], ratio });

// Pulleys "a", "b" and so on, each a disc on a hinge of its own.
function drive(around, ties, { hinges = {}, step, shape, place = ([u, v]) => [u, v, 0], params = {}, joints = [], extra = [] } = {}) {
  const names = around.map((_, i) => 'abc'[i]);
  return {
    params,
    features: [
      ...names.map((group, i) => ({ id: `${group}_disc`, type: 'cylinder', group, at: place(around[i].c), d: around[i].d, h: 8 })),
      { id: 'band', type: 'extrude', group: 'band', depth: 6, shape: { kind: 'belt', around, t: 2, ...shape }, ...step },
      ...extra,
    ],
    joints: [...names.map((group, i) => hinge(group, place(around[i].c), hinges[group])), ...joints],
    ties,
  };
}
const quiet = (part, why) => assert.deepEqual(beltProblems(part), [], why);
function one(part, ...texts) {
  const problems = beltProblems(part);
  assert.equal(problems.length, 1, JSON.stringify(problems));
  assert.deepEqual([problems[0].id, problems[0].level], ['a_turn', 'warning']);
  for (const text of texts) assert.match(problems[0].text, text);
}

const two = [at(0, 0, 20), at(80, 0, 40)];
const three = [at(0, 0, 20), at(80, 0, 40), at(30, 60, 30)];
const pressed = [at(0, 0, 20), at(80, 0, 40), at(40, 17, 10, 'outside')];

test('right drives give nothing', () => {
  quiet(drive(two, [tie('a', 'b', 0.5)]));
  quiet(drive(two, [tie('b', 'a', 2)]), 'told the other way round');
  quiet(drive(two, [tie('a', 'b', 0.504)]), 'within one percent');
  quiet(drive(three, [tie('a', 'b', 0.5), tie('a', 'c', '20/30')]));
  quiet(drive(three, [tie('a', 'b', 0.5), tie('b', 'c', '40/30')]), 'the first and the last by way of the second');
  quiet(drive(pressed, [tie('a', 'b', 0.5), tie('a', 'c', -2)]), 'a tensioner outside');
});

test('a wrong ratio tells the right one', () => {
  one(drive(two, [tie('a', 'b', 2)]), /"a_turn" and "b_turn" .*"a_b" with a ratio of 2 but the belt in "band" .* at 0\.5$/);
  one(drive(two, [tie('a', 'b', -0.5)]), / at 0\.5$/);
  one(drive(two, [tie('a', 'b', 0.51)]), / at 0\.5$/);
  one(drive(three, [tie('a', 'b', 0.5), tie('a', 'c', 1.5)]), /"c_turn"/, / at 0\.6667$/);
  one(drive(pressed, [tie('a', 'b', 0.5), tie('a', 'c', 2)]), / at -2$/);
});

test('the sign goes by which way the axes point', () => {
  const facing = { hinges: { b: { axis: '-Z' } } };
  quiet(drive(two, [tie('a', 'b', -0.5)], facing));
  one(drive(two, [tie('a', 'b', 0.5)], facing), / at -0\.5$/);
  quiet(drive(pressed, [tie('a', 'b', 0.5), tie('a', 'c', 2)], { hinges: { c: { axis: '-Z' } } }), 'outside and turned round');
});

test('a missing tie tells the ratio it needs, once for each pulley that is left behind', () => {
  one(drive(two, []), /belt in "band"/, /"joints":\["a_turn","b_turn"\] and "ratio":0\.5$/);
  one(drive(two, undefined), /"ratio":0\.5$/);
  one(drive(three, [tie('a', 'b', 0.5)]), /"joints":\["a_turn","c_turn"\] and "ratio":0\.6667$/);
  one(drive(pressed, [tie('a', 'b', 0.5)]), /"ratio":-2$/);
  assert.equal(beltProblems(drive(three, [])).length, 2);
});

test('the belt is found wherever and however its step stands', () => {
  const wrong = [tie('a', 'b', 2)];
  const cases = {
    'on the XZ plane': { step: { axis: '-Y', at: [5, 6, 7] }, place: ([u, v]) => [5 + u, 0, 7 + v], hinges: { a: { axis: '+Y' }, b: { axis: '+Y' } } },
    'on the YZ plane': { step: { axis: '+X' }, place: ([u, v]) => [0, u, v], hinges: { a: { axis: '+X' }, b: { axis: '+X' } } },
    'an outline moved and turned': { shape: { c: [10, 0], angle: 90 }, place: ([u, v]) => [10 - v, u, 0] },
    'a step turned about its place': { step: { rot: { axis: 'Z', deg: 90 }, at: [3, 0, 0] }, place: ([u, v]) => [3 - v, u, 0] },
    'one of two copies': { step: { repeat: { linear: { count: 2, step: [0, 200, 0] } } }, place: ([u, v]) => [u, v + 200, 0] },
    'two belts side by side': { step: { repeat: { linear: { count: 2, step: [0, 0, 10] } } } },
    'sizes by name': { params: { far: { label: 'far', value: 8, unit: 'cm', source: 'guess' } }, around: [two[0], at('far', 0, 'far/2')] },
  };
  for (const [name, { around = two, ...more }] of Object.entries(cases)) {
    assert.equal(beltProblems(drive(around, wrong, more)).length, 1, name);
    quiet(drive(around, [tie('a', 'b', 0.5)], more), name);
    one(drive(around, [], more), /"ratio":0\.5$/);
  }
});

test('what cannot be judged gives nothing', () => {
  const wrong = [tie('a', 'b', 2)];
  quiet({ params: {}, features: [] });
  quiet(drive(two, wrong, { hinges: { b: { at: [80.2, 0, 0] } } }), 'a hinge beside its pulley');
  quiet(drive(two, wrong, { hinges: { b: { axis: '+X' } } }), 'a hinge across');
  quiet(drive(two, wrong, { hinges: { b: { type: 'slide' } } }), 'a slide');
  quiet(drive(two, wrong, { step: { off: true } }), 'a step that is off');
  quiet(drive(two, wrong, { step: { op: 'cut' } }), 'a groove for a belt');
  quiet(drive(two, wrong, { shape: { t: 'gone' } }), 'a size that is missing');
  quiet(drive(two, [tie('a', 'b', 'gone')]), 'a ratio that is missing');
  quiet(drive(two, [{ id: 'empty' }, tie('a', 'b', 0.5)]), 'a tie that ties nothing');
  quiet(drive([at(0, 0, 20), at(5, 0, 40)], wrong), 'pulleys that no belt can run round');
  const arm = { joints: [hinge('arm', [0, 40, 0])], extra: [{ id: 'bar', type: 'cylinder', group: 'arm', at: [0, 40, 0], d: 5, h: 5 }] };
  quiet(drive(two, wrong, { ...arm, hinges: { b: { on: 'arm' } } }), 'one pulley on a moving arm');
  assert.equal(beltProblems(drive(two, wrong, { ...arm, hinges: { a: { on: 'arm' }, b: { on: 'arm' } } })).length, 1, 'both on the same arm');
  const hand = { joints: [hinge('hand', [80, 0, 0])], extra: [{ id: 'bar', type: 'cylinder', group: 'hand', at: [80, 0, 9], d: 5, h: 5 }] };
  quiet(drive(two, wrong, hand), 'two hinges on the axis of one pulley');
});
