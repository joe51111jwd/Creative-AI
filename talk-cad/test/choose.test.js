import test from 'node:test';
import assert from 'node:assert/strict';
import { picturesToCheck, sidesTogether, toStudy } from '../src/choose.js';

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

const keptAt = (second, more) => ({ id: second, kept: 1e12 + second * 1000, ...more });

test('a look takes the newest picture, and others from all the time not studied yet', () => {
  const views = Array.from({ length: 30 }, (_, i) => keptAt(i));
  const five = ids(toStudy(views)).slice(0, 5);
  assert.equal(five[0], 29);
  const times = five.toSorted((a, b) => a - b);
  assert.equal(times[0], 0);
  for (const [i, t] of times.slice(1).entries()) assert.ok(t - times[i] >= 7 && t - times[i] <= 8, `${times}`);
  assert.deepEqual(ids(toStudy(views)).sort((a, b) => a - b), ids(views), 'each of them once');
  assert.deepEqual(ids(toStudy(views.slice(0, 3))), [2, 0, 1], 'all go when there is room');
  for (const limit of [2, 3, 4]) assert.ok(ids(toStudy(views)).slice(0, limit).includes(0), `the one shown first is among ${limit}`);
  assert.deepEqual(toStudy([]), []);
});

test('it is the time between pictures that counts, not how many there are', () => {
  const views = [0, 60, 100, 101, 102, 103, 104].map((second) => keptAt(second));
  assert.deepEqual(ids(toStudy(views)).slice(0, 3), [104, 0, 60]);
});

test('pictures added by hand go before those of the camera, but for the newest', () => {
  const byHand = { added: true };
  const views = [keptAt(0), keptAt(1, byHand), keptAt(2), keptAt(3, byHand), keptAt(4), keptAt(5)];
  assert.deepEqual(ids(toStudy(views)), [5, 3, 1, 0, 2, 4]);
  assert.deepEqual(ids(toStudy([...views, keptAt(6, byHand)])), [6, 3, 1, 5, 0, 2, 4]);
});

test('each side gets a second picture before any gets a third', () => {
  const views = [view(1, 'top'), view(2, 'top'), ...[3, 4, 5].map((id) => view(id, 'front', { sharp: 20 }))];
  assert.deepEqual(ids(picturesToCheck(views).again), [4, 1, 3]);
  assert.deepEqual(picturesToCheck([]), { others: [], again: [] });
});

const five = [view(1, 'front'), view(2, 'back'), view(3, 'left'), view(4, 'bottom'), view(5, 'top')];

test('sides go together once four are sure, with the bottom and two opposite ones', () => {
  assert.equal(sidesTogether([]), null);
  assert.equal(sidesTogether(five.slice(0, 3)), null);
  assert.equal(sidesTogether(five.filter((v) => v.seen.side !== 'bottom')), null);
  assert.equal(sidesTogether(five.filter((v) => v.seen.side !== 'back')), null, 'top and bottom are not the two');
  assert.deepEqual(ids(sidesTogether(five.slice(0, 4))), [1, 2, 3, 4]);
  assert.deepEqual(ids(sidesTogether([...five, view(6)])), [1, 2, 3, 4, 5], 'a picture nobody named may be a side twice');
});

test('a doubtful side does not count, and goes last', () => {
  const doubtful = view(9, 'back', { sure: false, sharp: 90 });
  assert.equal(sidesTogether([view(1, 'front'), doubtful, view(3, 'left'), view(4, 'bottom'), view(5, 'top')]), null);
  assert.deepEqual(ids(sidesTogether([...five.slice(0, 4), view(5, 'top', { sure: false }), doubtful])), [1, 2, 3, 4, 5]);
});

test('the open inside goes before the top and the second end', () => {
  const inside = view(7, 'inside', { open: true });
  assert.deepEqual(ids(sidesTogether([...five, view(6, 'right', { sharp: 20 }), inside])), [1, 2, 6, 4, 7, 5]);
  assert.deepEqual(ids(sidesTogether([...five, view(6, 'right', { sharp: 20 })])), [1, 2, 6, 4, 5, 3], 'there is none');
  assert.deepEqual(ids(sidesTogether([...five, view(8, 'top', { open: true, sharp: 50 })])), [1, 2, 3, 4, 8, 5], 'a side seen open shows it too');
});

test('free places go to more pictures of the open inside, the sharpest first', () => {
  const four = five.slice(0, 4);
  const inside = (id, options) => view(id, 'inside', { open: true, ...options });
  const three = [inside(7, { sharp: 30 }), inside(8, { sharp: 10 }), inside(9, { sharp: 20 })];
  assert.deepEqual(ids(sidesTogether([...four, ...three])), [1, 2, 3, 4, 7, 9]);
  assert.deepEqual(ids(sidesTogether([...five, ...three])), [1, 2, 3, 4, 7, 5], 'the top keeps its place');
  assert.deepEqual(ids(sidesTogether([...five, view(6, 'right'), ...three])), [1, 2, 6, 4, 7, 5], 'six sides are known');
  assert.deepEqual(ids(sidesTogether([...four, view(5, 'top', { sure: false }), ...three])), [1, 2, 3, 4, 7, 5], 'nor does a doubtful top lose it');
  assert.deepEqual(ids(sidesTogether([...four, three[1], view(6, 'left', { open: true, sharp: 40 })])), [1, 2, 3, 4, 8, 6], 'a side seen open counts');
});

test('a doubtful picture of the inside fills a free place only when no sure one is there', () => {
  const four = five.slice(0, 4);
  const inside = (id, options) => view(id, 'inside', { open: true, ...options });
  const doubtful = [inside(8, { sure: false, sharp: 90 }), inside(9, { sure: false, sharp: 80 })];
  assert.deepEqual(ids(sidesTogether([...four, inside(7), ...doubtful])), [1, 2, 3, 4, 7]);
  assert.deepEqual(ids(sidesTogether([...four, ...doubtful])), [1, 2, 3, 4, 8, 9]);
});

test('of two pictures of one side the sharpest goes', () => {
  assert.deepEqual(ids(sidesTogether([...five, view(6, 'front', { sharp: 20 }), view(7, 'bottom', { sharp: 5 })])), [6, 2, 3, 4, 5]);
});

test('the long sides both go, whichever way the model lies', () => {
  const all = [...five, view(6, 'right'), view(7, 'inside', { open: true })];
  const names = (box) => sidesTogether(all, box).map((v) => v.seen.side).slice(0, 3);
  assert.deepEqual(names([[0, 0, 0], [90, 20, 10]]).slice(0, 2), ['front', 'back']);
  assert.deepEqual(names([[0, 0, 0], [20, 90, 10]]).slice(0, 2), ['left', 'right']);
});
