import test from 'node:test';
import assert from 'node:assert/strict';
import { picturesToCheck, sidesTogether, toStudy, withRemembered } from '../src/choose.js';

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

const inner = (id, sharp, pieces, boxes) => ({ id, sharp, seen: { side: 'inside', open: true, sure: true, pieces, boxes } });
const insideOf = (...insides) => sidesTogether([...five, ...insides]).filter((v) => v.seen.side === 'inside').map((v) => v.id);

test('of the open insides the one that shows the most pieces goes', () => {
  const full = inner(7, 8, ['base', 'tray', 'spring', 'lid']);
  assert.deepEqual(insideOf(full, inner(8, 9, ['base'])), [7]);
  assert.deepEqual(insideOf(inner(8, 9, ['base']), full), [7], 'whichever came first');
  assert.deepEqual(insideOf(full, inner(8, 9, ['Left clip', 'left_clip', 'left-clip', 'left clip', 'base'])), [7], 'one piece named twice is one');
  assert.deepEqual(ids(sidesTogether([...five, full, inner(8, 9, ['base'])])), [1, 2, 3, 4, 7, 5], 'the other sides stay as they are');
});

test('a much more blurred inside does not win by its pieces', () => {
  const sharp = inner(8, 100, ['base']);
  assert.deepEqual(insideOf(inner(7, 49, ['base', 'tray', 'lid']), sharp), [8]);
  assert.deepEqual(insideOf(inner(7, 50, ['base', 'tray', 'lid']), sharp), [7]);
});

test('with as many pieces the inside they fill more of goes, then the sharper one', () => {
  const large = inner(7, 8, ['base', 'lid'], { base: [0.1, 0.1, 0.8, 0.4], lid: [0.1, 0.5, 0.8, 0.4] });
  const small = inner(8, 9, ['base', 'lid'], { base: [0.4, 0.4, 0.2, 0.1], lid: [0.4, 0.5, 0.2, 0.1] });
  assert.deepEqual(insideOf(large, small), [7]);
  const nested = inner(9, 9, ['base', 'lid'], { base: [0.1, 0.1, 0.8, 0.5], lid: [0.1, 0.1, 0.8, 0.5] });
  assert.deepEqual(insideOf(large, nested), [7], 'what lies in two boxes counts once');
  assert.deepEqual(insideOf(large, { ...large, id: 9, sharp: 9 }), [9]);
});

test('an inside without pieces, boxes or sharpness is no trouble', () => {
  const bare = { id: 7, seen: { side: 'inside', open: true, sure: true } };
  const [full, one] = [inner(8, 8, ['base', 'tray']), inner(9, 9, ['base'])];
  assert.deepEqual(insideOf(bare), [7]);
  assert.deepEqual(insideOf(bare, full, one), [8], 'one added by hand does not make the others count as blurred');
  assert.deepEqual(insideOf({ ...bare, seen: { ...bare.seen, pieces: ['base', 'tray', 'lid'] } }, full), [7]);
  assert.deepEqual(insideOf({ ...bare, sharp: 9 }, { ...bare, id: 10 }), [10], 'one added by hand was picked as a good one');
});

test('an inside that is closed or in doubt goes only when no sure, open one is known', () => {
  const doubtful = { ...inner(7, 90, ['base', 'tray', 'lid']), seen: { side: 'inside', open: true, sure: false, pieces: ['base', 'tray', 'lid'] } };
  const closed = { id: 8, sharp: 90, seen: { side: 'inside', open: false, sure: true, pieces: ['base', 'tray'] } };
  assert.deepEqual(insideOf(doubtful, closed, inner(9, 5, ['base'])), [9]);
  assert.deepEqual(insideOf(doubtful, closed), [8]);
  assert.deepEqual(insideOf(doubtful), [7]);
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

const looksLike = (...pairs) => (a, b) => a === b || pairs.some(([x, y]) => a.id === x && b.id === y);

test('a side known only from a picture that was not kept counts in every comparison', () => {
  const kept = [view(1, 'front'), view(3, 'left'), view(5, 'top'), view(6)];
  assert.equal(sidesTogether(kept), null);
  const all = withRemembered(kept, [view(2, 'back'), view(4, 'bottom'), view(7, 'right', { sure: false })], looksLike());
  assert.deepEqual(ids(all), [2, 4, 1, 3, 5, 6], 'only what is known for sure is added');
  assert.deepEqual(ids(sidesTogether(all)).sort(), [1, 2, 3, 4, 5]);
  assert.deepEqual(ids(picturesToCheck(all).others).sort(), [1, 2, 3, 4, 5, 6]);
});

test('a scene goes once, as the picture whose side is known', () => {
  const [front, unnamed] = [view(1, 'front'), view(2)];
  assert.deepEqual(ids(withRemembered([front, unnamed], [front, view(8, 'front'), view(9, 'bottom')], looksLike([8, 1], [9, 2]))), [9, 1]);
});

test('a side they named wins over what Claude saw in a picture like it', () => {
  const theirs = { id: 1, sharp: 10, seen: { side: 'back', open: false, sure: true, said: true, pieces: [] } };
  assert.deepEqual(ids(withRemembered([theirs], [view(8, 'front')], looksLike([8, 1]))), [1]);
});
