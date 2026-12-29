// The cases of the accuracy check: what they model, and which side of the part each shot looks at.
import assert from 'node:assert/strict';
import test from 'node:test';
import { CASES, sideOf } from '../scripts/eval-cases.mjs';
import { shapeScore } from '../scripts/shape-score.mjs';
import { clone } from '../src/model.js';
import { piecesOf } from '../src/pieces.js';
import { loadKernel } from './load-kernel.js';

test('the box with a hinged lid has two moving pieces, and the score tells a changed lid', async () => {
  const { truth } = CASES.find((c) => c.name === 'shape-hinged-box');
  assert.deepEqual(piecesOf(truth).map((p) => p.id), ['box', 'lid']);
  const kernel = await loadKernel();
  const built = (part) => {
    const report = kernel.build(part, { fine: true });
    assert.deepEqual(report.problems, []);
    return { ...report, body: kernel.body().clone() };
  };
  const real = built(truth);
  assert.ok(shapeScore(real, built(clone(truth))).shape > 0.99);
  const closed = clone(truth);
  closed.joints[0].now = 0;
  assert.ok(shapeScore(real, built(closed)).shape < 0.8);
});

test('the side comes from where the camera stands and looks', () => {
  assert.equal(sideOf({ eye: [0, -230, 14], look: [0, 0, 13] }), 'front');
  assert.equal(sideOf({ eye: [0, -30, 290], look: [0, 0, 5] }), 'top');
  assert.equal(sideOf({ eye: [240, -50, 60], look: [0, 0, 12] }), 'right');
  assert.equal(sideOf({ eye: [-240, 0, 10] }), 'left');
  assert.equal(sideOf({ eye: [19, -10, 130], look: [19, 0, 6] }), 'top');
});

test('a part that is turned over or stood on edge shows another side', () => {
  assert.equal(sideOf({ rot: [180, 0, 0], eye: [-40, -60, 210], look: [2, 0, 10] }), 'bottom');
  assert.equal(sideOf({ rot: [180, 0, 0], eye: [0, -230, 14] }), 'back');
  assert.equal(sideOf({ rot: [90, 0, 0], eye: [0, -30, 170], look: [0, 0, 40] }), 'back');
  assert.equal(sideOf({ rot: [0, 90, 0], eye: [0, 0, 200] }), 'left');
  assert.equal(sideOf({ rot: [0, 0, 90], eye: [0, -200, 10] }), 'left');
  assert.equal(sideOf({ rot: [90, 0, 90], eye: [0, 0, 200] }), 'right');
});

test('a slanted shot that shows two sides about equally has none', () => {
  assert.equal(sideOf({ eye: [110, -190, 180], look: [0, 0, 8] }), null);
  assert.equal(sideOf({ rot: [180, 0, 0], eye: [100, -180, 150], look: [0, 0, 8] }), null);
});
