// What the build report says of a bought bearing that is loose in the hole that holds it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { movementProblems } from '../src/engine.js';
import { seatProblems } from '../src/seat-check.js';

// Along each axis, with places as [first, second, along]: [0, 0, 5] is 5 mm up the line of the bearing.
const LINES = {
  Z: ([a, b, c]) => [a, b, c],
  X: ([a, b, c]) => [c, a, b],
  Y: ([a, b, c]) => [a, c, b],
};

function along(letter) {
  const put = LINES[letter];
  const axis = `+${letter}`;
  const round = (id, group, d, h, from = 0, more) => ({ id, type: 'cylinder', group, axis, at: put([0, 0, from]), d, h, ...more });
  return {
    round,
    bearing: (more) => ({ id: 'b', type: 'bought', group: 'b', part: 'bearing 608', axis, at: put([0, 0, 0]), ...more }),
    plate: (h = 7, [a, b] = [0, 0], from = 0, more) => ({ id: 'plate', type: 'extrude', group: 'plate', axis, at: put([a, b, from]), depth: h, shape: { kind: 'rect', w: 80, h: 80 }, ...more }),
    hole: (d, more) => ({ id: 'seat', type: 'hole', group: 'plate', axis: `-${letter}`, at: put([0, 0, 7]), d, depth: 'through', ...more }),
    put,
  };
}
const partOf = (...features) => ({ params: { w: { label: 'x', value: 2.6, unit: 'cm', source: 'guess' } }, features });
const quiet = (part, why) => assert.deepEqual(seatProblems(part), [], why);
function told(part, ...texts) {
  const problems = seatProblems(part);
  assert.equal(problems.length, texts.length, JSON.stringify(problems));
  texts.forEach((text, i) => assert.match(problems[i].text, text));
  assert.ok(problems.every(({ id, level }) => id === 'b' && level === 'warning'));
}

for (const letter of 'XYZ') {
  const { round, bearing, plate, hole, put } = along(letter);

  test(`a bearing in a hole that is too wide is told along ${letter}`, () => {
    const text = /^bearing "b" is 22 mm across but sits in "seat", which is 26 mm wide, so it is loose in its seat: send "d":22\.4, or put/;
    told(partOf(plate(), hole(26), bearing()), text);
    told(partOf(plate(), hole('w'), bearing()), text);
    told(partOf(plate(7, [20, -15]), hole(26), bearing()), text);
    told(partOf(plate(), hole(26), bearing({ at: put([0, 0, 7]), axis: `-${letter}` })), text);
    for (const d of [22, 22.4, 22.5, 20]) quiet(partOf(plate(), hole(d), bearing()), `${d} mm`);
  });

  test(`a printed ring between them keeps it silent along ${letter}`, () => {
    const on = (...more) => partOf(plate(), hole(26), bearing(), ...more);
    quiet(on(round('ring', 'ring', 25.8, 7), hole(22.2, { id: 'bore', group: 'ring' })), 'a cylinder');
    quiet(on({ id: 'ring', type: 'tube', group: 'ring', d: 25.8, wall: 1.8, path: [put([0, 0, 0]), put([0, 0, 7])] }), 'a tube');
    quiet(partOf(plate(), hole(26), round('ring', 'plate', 26, 7), hole(22.4, { id: 'bore' }), bearing()), 'one that is part of the plate');
    told(on(round('ring', 'ring', 25.8, 7), hole(24, { id: 'bore', group: 'ring' })), /"bore", which is 24 mm wide/);
    told(on(round('rod', 'rod', 8, 40, -10)), /"seat"/);
    told(on(round('ring', 'ring', 25.8, 7, 7)), /"seat"/);
  });

  test(`a seat that fits is enough beside a wider passage along ${letter}`, () => {
    const seat = round('fit', 'plate', 22.4, 5, 0, { op: 'cut' });
    const passage = (from) => round('passage', 'plate', 30, 20, from, { op: 'cut' });
    quiet(partOf(plate(20), seat, passage(5), bearing()), 'it sticks out of its seat');
    quiet(partOf(plate(20), round('fit', 'plate', 22.4, 7, 0, { op: 'cut' }), passage(7), bearing()));
    quiet(partOf(plate(5, [0, 0], 30), hole(30), bearing()), 'a hole in a plate further on');
    told(partOf(plate(20), seat, passage(0), bearing()), /"passage", which is 30 mm/);
  });

  test(`the narrow hole for the shaft is not the seat along ${letter}`, () => {
    told(partOf(plate(12), hole(12, { cbore: { d: 26, depth: 7 }, axis: `+${letter}`, at: put([0, 0, 0]) }), bearing()), /"seat", which is 26 mm wide.*send "d":22\.4 in its "cbore"/);
    quiet(partOf(plate(12), hole(12, { cbore: { d: 22.4, depth: 7 }, axis: `+${letter}`, at: put([0, 0, 0]) }), bearing()));
    told(partOf(plate(12), hole(12, { id: 'shaft' }), round('seat', 'plate', 26, 7, 0, { op: 'cut' }), bearing()), /"seat"/);
    told(partOf(plate(12), round('seat', 'plate', 26, 7, 0, { op: 'cut' }), hole(12, { id: 'shaft' }), bearing()), /"seat"/);
  });
}

const { round, bearing, plate, hole } = along('Z');

test('every kind of round cut is a seat', () => {
  const cut = (more) => partOf(plate(), { id: 'seat', group: 'plate', op: 'cut', axis: '+Z', at: [0, 0, 0], ...more }, bearing());
  told(cut({ type: 'extrude', depth: 7, shape: { kind: 'circle', d: 26 } }), /send "d":22\.4/);
  told(cut({ type: 'bought', part: 'bearing 608', gap: 2 }), /26 mm wide.*send "gap":0\.2/);
  quiet(cut({ type: 'bought', part: 'bearing 608', gap: 0.2 }));
  const turned = (r) => ({ type: 'revolve', axis: 'Z', profile: [[0, 0], [r, 0], [r, 7], [0, 7]] });
  told(cut(turned(13)), /send a radius of 11\.2/);
  quiet(cut(turned(11.2)));
});

test('a linear bearing is told with its own size', () => {
  told(partOf(plate(24), hole(18), bearing({ part: 'bearing LM8UU' })), /^linear bearing "b" is 15 mm across.*send "d":15\.4/);
  quiet(partOf(plate(24), hole(15.3), bearing({ part: 'bearing LM8UU' })));
});

test('a bearing in the wall of a hollow box is told, and one in the room inside is not', () => {
  const box = (from) => plate(60, [0, 0], from, { hollow: { t: 7, open: ['+X'] } });
  told(partOf(box(0), hole(26), bearing()), /"seat"/);
  quiet(partOf(box(-30), hole(26), bearing()));
});

test('nothing is said of what cannot be worked out or is not there', () => {
  quiet(partOf(plate(), hole('nothing'), bearing()), 'an unknown hole');
  quiet(partOf(plate(), hole(26), bearing({ at: ['nothing', 0, 0] })), 'an unknown place');
  quiet(partOf(plate(), { id: 'seat', type: 'extrude', group: 'plate', op: 'cut', axis: '+Z', at: [0, 0, 0], depth: 7, shape: { kind: 'rect', w: 26, h: 26 } }, bearing()), 'not round');
  quiet(partOf(plate(), hole(26, { off: true }), bearing()), 'off');
  quiet(partOf(plate(), hole(26), bearing({ op: 'cut' })), 'an opening');
  quiet(partOf(plate(), hole(26), bearing({ part: 'no such part' })));
  quiet(partOf(plate(), hole(26, { at: [10, 0, 7] }), bearing()), 'a hole beside it');
  quiet(partOf(plate(), hole(26), { id: 'room', type: 'pocket', group: 'plate', for: 'b', gap: 0.2 }, bearing()), 'a pocket');
  quiet(partOf(round('wheel', 'wheel', 40, 7), bearing()), 'an overlap');
});

test('two copies in one hole step are told once', () => {
  told(partOf(plate(7, [30, 0]), hole(26, { at: [[0, 0, 7], [40, 0, 7]] }), bearing({ at: [[0, 0, 0], [40, 0, 0]] })), /"seat"/);
});

test('the check of the whole model tells it', () => {
  assert.match(movementProblems(partOf(plate(), hole(26), bearing())).map(({ text }) => text).join(), /loose in its seat/);
});
