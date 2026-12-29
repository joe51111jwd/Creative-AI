import test from 'node:test';
import assert from 'node:assert/strict';
import { picturesToCheck } from '../src/choose.js';

const view = (id, side, { open = false, sure = true, sharp = 10 } = {}) => ({ id, sharp, ...(side && { seen: { side, open, sure, pieces: [] } }) });
const ids = (list) => list.map((v) => v.id);
const front = { side: 'front', open: false, sure: true };

test('sides shown early come before more pictures of the front', () => {
  const fronts = [7, 8, 9, 10, 11, 12].map((id) => view(id, 'front', { sharp: id }));
  const views = [view(1, 'bottom'), view(2, 'inside', { open: true, sharp: 9 }), view(3), view(4), view(5), view(6), ...fronts];
  const { others, again } = picturesToCheck(views);
  assert.deepEqual(ids(others), [12, 1, 2, 6, 3, 4, 5]);
  assert.deepEqual(ids(again), [11, 10, 9, 8, 7]);
  assert.deepEqual(ids(picturesToCheck(views, [front]).others), [1, 2, 6, 3, 4, 5], 'the front is in the request already');
});

test('of each side the sure picture goes, then the sharpest, then the newest', () => {
  const { others } = picturesToCheck([
    view(1, 'front', { sure: false, sharp: 90 }), view(2, 'front', { sharp: 20 }), view(3, 'front'),
    view(4, 'top', { sure: false }), view(5, 'top', { sure: false, sharp: 30 }),
    view(6, 'left'), view(7, 'left'),
  ]);
  assert.deepEqual(ids(others), [2, 7, 5]);
});

test('another side goes before the same side open, and that before one nobody named', () => {
  const views = [view(1, 'back', { sure: false }), view(2), view(3, 'front', { open: true, sharp: 50 }), view(4, 'front')];
  assert.deepEqual(ids(picturesToCheck(views, [front]).others), [1, 3, 2]);
  assert.deepEqual(ids(picturesToCheck(views, [front]).again), [4]);
});

test('pictures without a side are spread over the session', () => {
  const views = Array.from({ length: 9 }, (_, i) => view(i));
  assert.deepEqual(ids(picturesToCheck(views).others).slice(0, 5), [8, 0, 4, 2, 6]);
});

test('each side gets a second picture before any gets a third', () => {
  const views = [view(1, 'top'), view(2, 'top'), ...[3, 4, 5].map((id) => view(id, 'front', { sharp: 20 }))];
  assert.deepEqual(ids(picturesToCheck(views).again), [4, 1, 3]);
  assert.deepEqual(picturesToCheck([]), { others: [], again: [] });
});
