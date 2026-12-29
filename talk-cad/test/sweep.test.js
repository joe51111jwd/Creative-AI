// The room that the pieces need while they move.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mechanismOf, pointAt } from '../src/linkage.js';
import { restBox, sweptBox } from '../src/sweep.js';

const cornersOf = (b) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [b[i & 1][0], b[(i >> 1) & 1][1], b[(i >> 2) & 1][2]]);
const near = (a, b, off) => a.flat().forEach((v, i) => assert.ok(Math.abs(v - b.flat()[i]) < off, `${JSON.stringify(a)} is not ${JSON.stringify(b)}`));

const groups = [
  { name: '', box: [[-30, -20, 0], [30, 20, 20]] },
  { name: 'lid', box: [[-30, -20, 20], [30, 20, 26]] },
  { name: 'drawer', box: [[-25, -20, 2], [25, 15, 18]] },
  { name: 'latch', box: [[-5, -24, 18], [5, -20, 26]] }, // sits on the lid and turns with it
];
const mechanism = mechanismOf({
  params: {},
  joints: [
    { id: 'hinge', group: 'lid', axis: '-X', at: [0, 20, 20], min: 0, max: 110, now: 0 },
    { id: 'slide', group: 'drawer', type: 'slide', axis: '-Y', min: 0, max: 40, now: 0 },
    { id: 'catch', group: 'latch', on: 'lid', axis: 'X', at: [0, -20, 26], min: 0, max: 90, now: 0 },
  ],
});
const at = (k) => ({ hinge: 110 * k, slide: 40 * k, catch: 90 * k });
const ends = [{ t: 0, values: at(0) }, { t: 2, values: at(1) }];

test('the box holds every corner all along the way, also with only the two ends given', () => {
  const [low, high] = sweptBox(groups, mechanism, ends);
  for (let i = 0; i <= 51; i++) {
    for (const { name, box } of groups) {
      for (const corner of cornersOf(box)) {
        const p = pointAt(mechanism.joints, at(i / 51), name, corner);
        assert.ok(p.every((v, k) => v >= low[k] - 1e-9 && v <= high[k] + 1e-9), `"${name}" reaches ${p}, outside ${low} to ${high}`);
      }
    }
  }
});

test('the box is no larger than the pieces need', () => {
  const only = (name) => sweptBox(groups.filter((g) => g.name === name), mechanism, ends);
  near(only('drawer'), [[-25, -60, 2], [25, 15, 18]], 1e-9);
  const lid = cornersOf(groups[1].box);
  const places = Array.from({ length: 1101 }, (_, i) => at(i / 1100)).flatMap((values) => lid.map((p) => pointAt(mechanism.joints, values, 'lid', p)));
  near(only('lid'), [Math.min, Math.max].map((most) => [0, 1, 2].map((k) => most(...places.map((p) => p[k])))), 0.2);
});

test('without moments it is the box of the model at rest', () => {
  near(sweptBox(groups, mechanism, []), [[-30, -24, 0], [30, 20, 26]], 1e-9);
});

test('a piece built in any pose is brought back to its place at rest', () => {
  for (const { name, box } of groups) {
    const points = cornersOf(box).map((p) => pointAt(mechanism.joints, at(0.6), name, p));
    const mesh = { vertices: [999, 999, 999, ...points.flat()], triangles: [0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 8] };
    near(restBox(mechanism, at(0.6), name, mesh, [1, 3]), box, 1e-9);
  }
});
