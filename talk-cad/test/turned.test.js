import test from 'node:test';
import assert from 'node:assert/strict';
import { SHOWN_FIRST, newSide, shownFirst, takenAfter } from '../src/turned.js';

const view = (id, more) => ({ id, kept: 1e12 + id * 1000, ...more });
const marked = (views, known) => views.filter((v) => newSide(v, views, known).includes(SHOWN_FIRST)).map((v) => v.id);

test('only the oldest picture of the camera is marked as shown first', () => {
  const views = [view(1), view(4), view(9)];
  assert.deepEqual(marked(views), [1]);
  assert.equal(takenAfter(views[0], views), ' Shown first: this side is the front.');
  assert.equal(takenAfter(views[1], views), ' Taken 3 s after the side kept before it.');
  assert.deepEqual(marked(views.slice(1)), [4], 'the next one counts when the first did not show the part');
});

test('a side that is only a guess leaves the mark, one known for certain takes it away', () => {
  const seen = (sure) => ({ seen: { side: 'left', open: false, sure } });
  assert.deepEqual(marked([view(1, seen(false)), view(4), view(9)]), [1]);
  for (const i of [0, 1, 2]) assert.deepEqual(marked([1, 4, 9].map((id, n) => view(id, n === i && seen(true)))), []);
});

test('the mark is gone once they said which side a picture shows, also one that was not kept', () => {
  assert.deepEqual(marked([view(1), view(4)], true), []);
});

test('a photo added by hand is never marked, and does not keep the mark from the camera', () => {
  const byHand = { added: true };
  assert.deepEqual(marked([view(1, byHand), view(4), view(6, byHand), view(9)]), [4]);
  assert.deepEqual(marked([view(1, byHand), view(4, byHand)]), []);
});

test('a picture that is not among the kept ones is not marked', () => {
  assert.equal(shownFirst(view(1), [view(4)]), '');
});
