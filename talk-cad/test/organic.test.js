import { test } from './part.js';
import assert from 'node:assert/strict';
import { applyLine, clone, emptyPart, scaleGuesses, scaleWhole, scopeOf, spanOf } from '../src/model.js';
import { patchesOf, pointOf, sheetNet } from '../src/organic.js';
import { loadKernel } from './load-kernel.js';

const near = (a, b, slack, text) => assert.ok(Math.abs(a - b) <= slack, `${text ?? ''} ${a} is not within ${slack} of ${b}`);
const partOf = (...features) => ({ name: 'part', params: { t: { value: 2, unit: 'mm' }, rise: { value: 8, unit: 'mm' } }, features, joints: [], notes: [] });
const flatRows = [-30, 0, 30].map((y) => [-40, 0, 40].map((x) => [x, y, 0]));
const curved = { id: 'cover', type: 'sheet', t: 't', corners: 0.5, rows: [
  [[-40, -30, 0], [0, -30, 'rise'], [40, -30, 0]],
  [[-40, 0, 'rise'], [0, 0, '2*rise'], [40, 0, 'rise']],
  [[-40, 30, 0], [0, 30, 'rise'], [40, 30, 0]],
] };

test('patches beside each other share their whole side', () => {
  const net = sheetNet([[[-20, 0, 5], [0, 0, 0], [20, 0, 5]], [[-20, 30, 5], [0, 30, 0], [20, 30, 5]]], 2, 0.5, 6, 6);
  const patches = patchesOf(net);
  const sides = new Map();
  net.cells.forEach((cell, n) => {
    const p = patches[n];
    [[p[0][0], p[0][1], p[0][2], p[0][3]], [p[0][3], p[1][3], p[2][3], p[3][3]], [p[3][3], p[3][2], p[3][1], p[3][0]], [p[3][0], p[2][0], p[1][0], p[0][0]]]
      .forEach((line, i) => sides.set(`${cell[i]} ${cell[(i + 1) % 4]}`, line));
  });
  for (const [key, line] of sides) assert.deepEqual(sides.get(key.split(' ').reverse().join(' ')).toReversed(), line);
});

test('a sheet is equally thick up to its rim, and the rim is round', () => {
  const steps = Array.from({ length: 33 }, (_, i) => i / 16 - 1); // so close that the sheet is the bowl itself
  const rowsOf = (deep) => steps.map((v) => steps.map((u) => [40 * u, 30 * v, -deep * (u * u + v * v)]));
  // How far a point is from the bowl z = -deep * ((x / 40)² + (y / 30)²): along the slope at the nearest place of it.
  const away = ([x, y, z], deep) => {
    let [a, b, up] = [x, y, 0];
    for (let i = 0; i < 20; i++) {
      up = z + deep * ((a / 40) ** 2 + (b / 30) ** 2);
      [a, b] = [x - (2 * deep * a * up) / 1600, y - (2 * deep * b * up) / 900];
    }
    return Math.hypot(x - a, y - b, up);
  };
  const parts = Array.from({ length: 9 }, (_, i) => i / 8);
  for (const [name, deep] of [['flat', 0], ['curved', 8]]) for (const t of [2, 4]) for (const corners of [0, 0.5, 1]) {
    const text = `${name}, ${t} mm, corners ${corners}:`;
    const net = sheetNet(rowsOf(deep), t, corners);
    const patches = patchesOf(net);
    assert.equal(patches.length, 384, text);
    let worst = 0;
    for (const patch of patches.slice(0, net.rim)) for (const u of parts) for (const v of parts) {
      worst = Math.max(worst, Math.abs(away(pointOf(patch, u, v), deep) - t / 2));
    }
    assert.ok(worst < 0.03, `${text} ${worst} off`);
    if (name === 'flat') for (const patch of patches.slice(net.rim)) for (const u of parts) {
      const [x, y, height] = pointOf(patch, u, 0);
      const [cx, cy] = patch[0][0];
      near(Math.hypot(x - cx, y - cy, height), t / 2, 0.05, `${text} rim`);
    }
  }
});

test('a sheet goes through its points with its thickness', async () => {
  const kernel = await loadKernel();
  const flat = kernel.build(partOf({ id: 'seat', type: 'sheet', t: 't', rows: flatRows }));
  assert.deepEqual(flat.problems, []);
  near(flat.box[1][2] - flat.box[0][2], 2, 0.01, 'thickness');
  near(flat.volume, 2 * 80 * 60, 1000, 'volume');
  assert.equal(flat.pieces, 1);
  const thick = kernel.build(partOf({ id: 'seat', type: 'sheet', t: 4, rows: flatRows })); // the next test builds the curved ones
  assert.deepEqual(thick.problems, []);
  assert.equal(thick.pieces, 1);
  near(thick.box[1][2] - thick.box[0][2], 4, 0.01, 'thickness');
});

test('a curved sheet follows the sizes it names, and a hole goes through it', async () => {
  const kernel = await loadKernel();
  const build = (sizes, ...more) => {
    const part = partOf(curved, ...more);
    for (const [name, value] of Object.entries(sizes)) part.params[name].value = value;
    const out = kernel.build(part);
    assert.deepEqual(out.problems, []);
    assert.equal(out.pieces, 1);
    return out;
  };
  const thin = build({});
  near(thin.box[1][2], 17, 0.3, 'top');
  near(build({ t: 4 }).volume / thin.volume, 2, 0.15, 'twice as thick');
  near(build({ rise: 12 }).box[1][2], 25, 0.3, 'top of the deeper one');
  const holed = build({}, { id: 'bore', type: 'hole', axis: '-Z', at: [0, 0, 30], d: 10, depth: 'through' });
  near(thin.volume - holed.volume, Math.PI * 25 * 2, 8, 'what the hole takes away');
});

test('a sheet that cannot be made says why', async () => {
  const kernel = await loadKernel();
  const told = (more) => kernel.build(partOf({ ...curved, ...more })).problems.map((p) => p.text);
  assert.deepEqual(told({ t: 0 }), ['sheet thickness must be more than 0']);
  assert.deepEqual(told({ corners: 2 }), ['"corners" must be from 0 to 1']);
  assert.deepEqual(told({ rows: flatRows.slice(1, 2) }), ['a sheet needs at least 2 rows of at least 2 points']);
});

test('the first real length scales the points of a sheet, not how round its corners are', () => {
  const part = emptyPart();
  applyLine(part, { param: 'width', value: 80, unit: 'mm', source: 'guess' });
  applyLine(part, { feature: { id: 'cover', type: 'sheet', t: 2, corners: 0.5, rows: [[['-width/2', 0, 0], ['width/2', 0, 0]], [['-width/2', 60, 5], ['width/2', 60, 5]]] } });
  applyLine(part, { param: 'width', value: 160, unit: 'mm', source: 'said' });
  scaleGuesses(part, 'width', { value: 80, unit: 'mm', source: 'guess' }, 80);
  const [sheet] = part.features;
  assert.equal(sheet.corners, 0.5);
  assert.equal(sheet.t, 4);
  assert.deepEqual(sheet.rows[1][1], ['width/2', 120, 10]);
});

test.slow('a sheet is as large as its points say, and is scaled, turned, moved and mirrored like any other step', async () => {
  const kernel = await loadKernel();
  const build = (part) => {
    const out = kernel.build(part);
    assert.deepEqual(out.problems.filter(({ kind }) => kind !== 'loose'), []);
    return out;
  };
  const nearBox = (box, want, text) => box.flat().forEach((v, i) => near(v, want.flat()[i], 0.6, text));
  const square = { ...curved, corners: 0 }; // rounded corners would take away its lowest points
  const whole = build(partOf({ ...square, at: [60, 5, 0] }));
  nearBox(whole.box, [[19, -26, -1], [101, 36, 17]], 'moved');
  assert.deepEqual(spanOf(square, scopeOf(partOf())), [82, 62, 18]);

  const rounded = partOf(curved);
  const half = clone(rounded);
  scaleWhole(half, 0.5);
  near(build(half).volume / build(rounded).volume, 1 / 8, 1e-3, 'half as big');
  const mirrored = build(partOf({ ...square, at: [60, 5, 0], rot: { axis: 'Z', deg: 90 }, repeat: { mirror: 'X' } }));
  nearBox(mirrored.box, [[-91, -36, -1], [91, 46, 17]], 'turned and mirrored');
  near(mirrored.volume / whole.volume, 2, 1e-3, 'mirrored');
});
