import { test } from './part.js';
import assert from 'node:assert/strict';
import { wrongFields } from '../src/fields.js';
import { layOut, unknownChars } from '../src/letters.js';
import { paramsUsed, scaleWhole } from '../src/model.js';
import { piecesOf } from '../src/pieces.js';
import { loadKernel } from './load-kernel.js';

const EVERY = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-.,/&+#:()';
const kernel = await loadKernel();
const part = (features, params = {}) => ({ name: 't', params, features, notes: [] });
const near = (got, want) => assert.ok(Math.abs(got - want) < 1e-3 * Math.max(1, Math.abs(want)), `got ${got}, wanted ${want}`);
const plate = { id: 'plate', type: 'extrude', depth: 5, shape: { kind: 'rect', w: 80, h: 30 } };
const words = (text, more = {}, h = 10) => ({ id: 'words', type: 'extrude', at: [0, 0, 5], depth: 1, shape: { kind: 'text', text, h }, ...more });
const areaOf = (loop) => Math.abs(loop.reduce((sum, [x, y], i) => sum + x * loop[(i + 1) % loop.length][1] - loop[(i + 1) % loop.length][0] * y, 0) / 2);
const inkOf = (text, h = 10) => layOut(text, h).letters.flatMap(({ outer, inner }) => [...outer.map(areaOf), ...inner.map((l) => -areaOf(l))]).reduce((a, b) => a + b, 0);
const build = (...features) => {
  const out = kernel.build(part(features));
  // Letters that stand alone are said to be separate pieces, which they are.
  assert.deepEqual(out.problems.filter(({ text }) => !text.includes('separate pieces')), []);
  return out;
};

test('a name is raised on a plate and cut into it', () => {
  const raised = build(plate, words('JAMES'));
  near(raised.volume, 80 * 30 * 5 + inkOf('JAMES'));
  near(raised.box[1][2], 6);
  near(build(plate, words('JAMES', { op: 'cut', axis: '-Z' })).volume, 80 * 30 * 5 - inkOf('JAMES'));
  const { box } = build(words('James', { at: [0, 0, 0] }));
  near(box[1][1] - box[0][1], 10);
  near(box[1][0] - box[0][0], layOut('JAMES', 10).width);
  near(box[1][0], -box[0][0]);
});

test('every character is drawn with its holes open', () => {
  for (const char of EVERY) near(build(words(char)).volume, inkOf(char));
  assert.deepEqual(['A', 'B', '8', 'C'].map((char) => layOut(char, 10).letters[0].inner.length), [1, 2, 2, 0]);
  assert.deepEqual(unknownChars(`${EVERY} ${EVERY.toLowerCase()}`), []);
});

test('text reads the right way round from outside on every face, raised and cut in', () => {
  // The "I" is on the left and has twice the material of the "-" on the right.
  const cube = { id: 'cube', type: 'extrude', at: [0, 0, -20], depth: 40, shape: { kind: 'rect', w: 40, h: 40 } };
  const right = { '-Y': [1, 0], '+Y': [-1, 0], '+X': [0, 1], '-X': [0, -1], '+Z': [1, 0], '-Z': [-1, 0] };
  for (const [face, [x, y]] of Object.entries(right)) {
    const [side, letter] = face;
    const spot = (v) => ['X', 'Y', 'Z'].map((name) => (name === letter ? v * (side === '+' ? 1 : -1) : 0));
    const into = `${side === '+' ? '-' : '+'}${letter}`;
    const half = { id: 'half', type: 'extrude', op: 'intersect', at: [x * 50, y * 50, -50], depth: 100, shape: { kind: 'rect', w: 100, h: 100 } };
    const seen = (step) => build(cube, step, half).volume - 40 * 40 * 20;
    const ways = [
      [1, { axis: face, at: spot(20) }],
      [1, { axis: into, at: spot(21) }],
      [-1, { op: 'cut', axis: into, at: spot(20) }],
      [-1, { op: 'cut', axis: face, at: spot(19) }],
      [-1, { op: 'cut', axis: into, at: spot(20), both: true, depth: 2 }],
    ];
    for (const [sign, way] of ways) {
      const got = seen(words('I-', way));
      // Less than the whole "I" lies on the right only when it is the "-" that is there.
      assert.ok(got * sign > 5 && got * sign < 15, `${face} ${JSON.stringify(way)}: ${got}`);
    }
  }
});

test('a raised letter can be hollow on every face, with the space inside turned as the letter is', () => {
  const cube = { id: 'cube', type: 'extrude', at: [0, 0, -20], depth: 40, shape: { kind: 'rect', w: 40, h: 40 } };
  const letter = (axis, more) => {
    const at = ['X', 'Y', 'Z'].map((name) => (name === axis[1] ? 20 * (axis[0] === '+' ? 1 : -1) : 0));
    return build(cube, words('L', { axis, at, depth: 6, hollow: { t: 1, open: [] }, ...more }, 20)).volume - 40 ** 3;
  };
  const ink = inkOf('L', 20);
  const space = 18 * 2 + 10 * 2 + (1 - Math.PI / 4); // walls of 1 leave 2 of its strokes, which are 4 wide; around the inner corner the wall is round
  for (const axis of ['+X', '-X', '+Y', '-Y', '+Z', '-Z']) {
    near(letter(axis), ink * 6 - space * 4);
    near(letter(axis, { within: { axis, shape: { kind: 'rect', w: 60, h: 60 } } }), ink * 6 - space * 4);
  }
});

test('a character that is not drawn is left out with one warning', () => {
  const { volume, problems } = kernel.build(part([plate, words('J@M@S!', { at: [[-20, 0, 5], [20, 0, 5]] }, 5)]));
  assert.deepEqual(problems, [{ id: 'words', level: 'warning', text: '"@", "!" cannot be drawn, so they were left out of the text' }]);
  near(volume, 80 * 30 * 5 + 2 * inkOf('JMS', 5));
  const wrong = (shape) => kernel.build(part([plate, words('', { shape })])).problems.filter((p) => p.level === 'error').map((p) => p.text);
  assert.deepEqual(wrong({ kind: 'text', text: '@', h: 5 }), ['its "text" has no letters or numbers that can be drawn']);
  assert.deepEqual(wrong({ kind: 'text', h: 5 }), ['"text" in "shape" is missing']);
  assert.deepEqual(wrong({ kind: 'text', text: 'A' }), ['"h" in "shape" is missing']);
});

test('text is only refused where it cannot work', () => {
  const sections = [0, 5].map((h) => ({ h, shape: { kind: 'text', text: 'A', h: 5 } }));
  assert.deepEqual(kernel.build(part([{ id: 'a', type: 'loft', sections }])).problems.map((p) => p.text), ['text only works in an extrude, not in a loft']);
  const stencil = build({ ...plate, shape: { ...plate.shape, holes: [{ kind: 'text', text: 'AB 8', h: 10 }] } });
  near(stencil.volume, 5 * (80 * 30 - inkOf('AB 8')));
});

test('words are not taken for sizes when a part is scaled or its sizes are looked up', () => {
  const p = part([words('length 10', { shape: { kind: 'text', text: 'length 10', h: 'length/4' } }), words(24, {}, 8)], { length: { label: 'Length', value: 40, unit: 'mm', source: 'said' } });
  scaleWhole(p, 2);
  assert.deepEqual(p.features.map((f) => f.shape.text), ['length 10', 24]);
  assert.equal(p.features[1].shape.h, 16);
  assert.equal(p.params.length.value, 80);
  assert.deepEqual([...paramsUsed(words('length'), p)], []);
  assert.equal(wrongFields(words('x', {}, true), true), '"h" in "shape" is not a size: true');
  assert.equal(piecesOf(p).length, 1);
});

test('twenty letters are put on a plate in under a second', () => {
  // The best of three, as the first is slower and other work on the machine counts too.
  const times = ['ABDOPQR8960ABDOPQR89', 'QUICK BROWN FOX 1234', 'AAAAABBBBB8888800000'].map((text) => {
    const start = process.cpuUsage();
    build(plate, words(text, {}, 4));
    const { user, system } = process.cpuUsage(start);
    return (user + system) / 1e3;
  });
  assert.ok(Math.min(...times) < 1000, `${times} ms`);
});
