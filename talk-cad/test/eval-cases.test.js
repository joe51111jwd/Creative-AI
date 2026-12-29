// The accuracy check knows which side of the part each of its shots looks at.
import assert from 'node:assert/strict';
import test from 'node:test';
import { sideOf } from '../scripts/eval-cases.mjs';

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
