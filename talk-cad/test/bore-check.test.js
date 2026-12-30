// What the build report says of a bought bearing, pulley or coupling that does not fit the bought shaft in it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boreProblems } from '../src/bore-check.js';
import { movementProblems } from '../src/engine.js';

const bought = (id, part, z = 0, more) => ({ id, type: 'bought', group: id, part, axis: '+Z', at: [0, 0, z], ...more });
const rod = (part, z = 0, more) => bought('rod', part, z, { len: 100, ...more });
const motor = (part = 'stepper nema17') => bought('motor', part);
const partOf = (...features) => ({ params: { w: { label: 'x', value: 0.8, unit: 'cm', source: 'guess' } }, features });

const quiet = (part, why) => assert.deepEqual(boreProblems(part), [], why);
function told(part, ...texts) {
  const problems = boreProblems(part);
  assert.equal(problems.length, texts.length, JSON.stringify(problems));
  texts.forEach((text, i) => assert.match(problems[i].text, text));
  assert.ok(problems.every(({ level }) => level === 'warning'));
}

test('a bearing on a rod of another size tells the one that fits', () => {
  quiet(partOf(rod('rod 8mm'), bought('b', 'bearing 608', 20)));
  told(partOf(rod('rod 6mm'), bought('b', 'bearing 608', 20)), /^bearing "b" has a hole of 8 mm but sits on "rod", which is 6 mm across, so it sits loose: use "bearing 626"$/);
  told(partOf(rod('rod 8mm'), bought('b', 'bearing 626', 20)), /does not go on: use "bearing 608"$/);
  told(partOf(rod('lead screw T8'), bought('b', 'bearing 626', 20)), /use "bearing 608"$/);
  told(partOf(rod('rod 8mm'), bought('b', 'bearing LM10UU', 20)), /^linear bearing .*use "bearing LM8UU"$/);
});

test('the rod is changed when no such part has the right hole', () => {
  told(partOf(rod('rod 4mm'), bought('b', 'bearing 608', 20)), /use "rod 8mm"$/);
  told(partOf(rod('rod 5mm'), bought('b', 'bearing LM6UU', 20)), /use "rod 6mm"$/);
  told(partOf(motor('stepper nema23'), bought('p', 'pulley GT2-20 8mm', 12)), /6\.35 mm across.*no pulley on the list fits it, so put a printed sleeve/);
});

test('a pulley keeps its teeth where it can', () => {
  told(partOf(motor(), bought('p', 'pulley GT2-20 8mm', 12)), /^pulley "p" has a hole of 8 mm but sits on "motor", which is 5 mm across.*use "pulley GT2-20 5mm"$/);
  quiet(partOf(motor(), bought('p', 'pulley GT2-20 5mm', 12)));
  told(partOf(rod('rod 8mm'), bought('p', 'pulley GT2-16 5mm', 12)), /use "pulley GT2-20 8mm"$/);
});

test('each end of a coupling is judged by the shaft that comes in there', () => {
  const joined = (part, z = 11, more) => partOf(motor(), bought('c', part, z, more), rod('rod 8mm', 25));
  quiet(joined('coupling 5x8'));
  quiet(joined('coupling 5x8', 5), 'the shaft reaches past the middle');
  told(joined('coupling 5x5'), /hole of 5 mm at that end but sits on "rod".*does not go on: use "coupling 5x8"$/);
  const turned = joined('coupling 5x8', 36, { axis: '-Z' });
  told(turned, /"motor".*turn it round/, /"rod".*turn it round/);
  told(partOf(motor('stepper nema23'), bought('c', 'coupling 5x8', 8), rod('rod 8mm', 25)), /"motor".*use "coupling 6\.35x8"$/);
  told(partOf(rod('rod 8mm'), bought('c', 'coupling 5x8', 20)), /"rod".*use "coupling 8x8"$/);
});

test('a printed sleeve between them keeps it silent, and a housing around them does not', () => {
  const on = (...more) => partOf(rod('rod 6mm'), bought('b', 'bearing 608', 20), ...more);
  const printed = (more) => ({ id: 'sleeve', group: 'sleeve', at: [0, 0, 20], ...more });
  const bore = { id: 'bore', type: 'hole', group: 'sleeve', at: [0, 0, 27], d: 6.2, depth: 'through' };
  quiet(on(printed({ type: 'cylinder', d: 'w', h: 7 }), bore), 'a cylinder');
  quiet(on(printed({ type: 'tube', d: 7.9, wall: 0.9, path: [[0, 0, 0], [0, 0, 7]] })), 'a tube');
  quiet(on(printed({ type: 'revolve', axis: 'Z', profile: [[3.1, -2], [6, -2], [6, 0], [4, 0], [4, 7], [3.1, 7]] })), 'one with a collar');
  told(on(printed({ type: 'cylinder', d: 40, h: 7 })), /626/);
  told(on(printed({ type: 'cylinder', d: 8, h: 7, at: [0, 0, 40] })), /626/);
  quiet(partOf(motor(), bought('p', 'pulley GT2-20 8mm', 12), printed({ type: 'cylinder', d: 8, h: 16, at: [0, 0, 8] })), 'on a motor');
});

test('each pair is told of once, and only when they share a stretch of one line', () => {
  told(partOf(rod('rod 6mm'), bought('b', 'bearing 608', 0, { at: [[0, 0, 20], [0, 0, 60]] })), /626/);
  told(partOf(rod('rod 6mm', 0, { axis: '-X' }), bought('b', 'bearing 608', 0, { axis: '+X', at: [-50, 0, 0] })), /626/);
  quiet(partOf(rod('rod 6mm'), bought('b', 'bearing 608', 100)), 'past the end');
  quiet(partOf(rod('rod 6mm'), bought('b', 'bearing 608', 20, { at: [30, 0, 20] })), 'beside it');
  quiet(partOf(rod('rod 6mm'), bought('b', 'bearing 608', 20, { axis: '+X' })), 'across it');
  quiet(partOf(rod('rod 6mm'), bought('b', 'bearing 608', 20, { op: 'cut' })), 'an opening');
  quiet(partOf(rod('rod 6mm', 0, { off: true }), bought('b', 'bearing 608', 20)), 'off');
  quiet(partOf(rod('rod 6mm', 0, { len: 'nothing' }), bought('b', 'bearing 608', 20), bought('x', 'no such part')), 'not known');
});

test('a rod end is no rod: nothing runs on its ring, and it is never the rod to use', () => {
  quiet(partOf(bought('end', 'rod end M6', 20), bought('b', 'bearing 608', 20)));
  quiet(partOf(bought('end', 'rod end M6', 0, { axis: '+X' }), bought('b', 'bearing 608', 0, { axis: '+X' })));
  told(partOf(rod('rod 4mm'), bought('b', 'bearing 6004', 20)), /^(?!.*rod end)/);
});

const drawn = (d, more) => ({ id: 'shaft', type: 'cylinder', group: 'shaft', at: [0, 0, 0], d, h: 100, ...more });

test('a drawn shaft fits the large and the tapered bearings of its size only', () => {
  for (const part of ['bearing 6006', 'bearing 6806', 'bearing 30206']) {
    for (const d of [30, 29.8, 29.5]) quiet(partOf(drawn(d), bought('b', part, 20)), `${d} in ${part}`);
    told(partOf(drawn(28), bought('b', part, 20)), /bearing "b" has a hole of 30 mm but sits on "shaft", which is 28 mm across, so it sits loose: make "shaft" 30 mm across$/);
    told(partOf(drawn(30.5), bought('b', part, 20)), /does not go on: make "shaft" 30 mm across$/);
  }
  told(partOf(drawn(25), bought('b', 'bearing 6006', 20)), /^bearing .*use "bearing 6005"$/);
  told(partOf(drawn(25), bought('b', 'bearing 30206', 20)), /^tapered bearing .*use "bearing 30205"$/);
  told(partOf(drawn(40), bought('b', 'bearing 30206', 20)), /use "bearing 30208"$/);
  told(partOf({ id: 'shaft', type: 'tube', d: 28, wall: 3, path: [[0, 0, 0], [0, 0, 100]] }, bought('b', 'bearing 6006', 20)), /28 mm across/);
});

test('a drawn cylinder that is no shaft of the bearing is not judged', () => {
  const b = bought('b', 'bearing 6006', 20);
  quiet(partOf(drawn(60), b), 'a housing');
  quiet(partOf(drawn(28, { h: 20 }), b), 'it ends at the bearing');
  quiet(partOf(drawn(28, { op: 'cut' }), b), 'a cut');
  quiet(partOf(drawn(28), drawn(30, { id: 'journal', at: [0, 0, 20], h: 13 }), b), 'a journal around it');
  quiet(partOf(drawn(50), { ...b, id: 'seat', op: 'cut', group: 'shaft', gap: 0.1 }, b), 'a post with a seat cut in it');
  quiet(partOf(drawn(28, { d: 'nothing' }), b), 'not known');
});

test('the check of the whole model tells it', () => {
  assert.match(movementProblems(partOf(rod('rod 6mm'), bought('b', 'bearing 608', 20))).map(({ text }) => text).join(), /bearing 626/);
});
