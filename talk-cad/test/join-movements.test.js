// The camera's answers about what moved, asked once a second, joined into one for each movement.
import test from 'node:test';
import assert from 'node:assert/strict';
import { joinMovements } from '../scripts/catch.mjs';

const answers = (...all) => all.map(([start, end, frames = 3]) => ({ start, end, frames }));
const joined = (...all) => joinMovements(answers(...all)).map((m) => [m.start, m.end]);

test('answers about the same movement become the longest of them, with its own frames', () => {
  const all = answers([10, 11, 2], [10, 12, 4], [10.2, 13, 6], [11, 13, 5], [12.5, 13, 2]);
  assert.deepEqual(joinMovements(all), [all[2]]);
});

test('separate movements stay apart, in the order of the film', () => {
  assert.deepEqual(joined([40, 45], [10, 12], [20, 21], [10, 11]), [[10, 12], [20, 21], [40, 45]]);
  assert.deepEqual(joined([10, 12], [12, 14]), [[10, 12], [12, 14]], 'one begins where the other ends');
  assert.deepEqual(joined([10, 14], [13, 17]), [[10, 14], [13, 17]], 'they share only a second');
});

test('one that goes on for a minute is not one long movement with a picture of its last seconds', () => {
  const got = joined(...Array.from({ length: 53 }, (_, i) => [i, i + 8]));
  assert.ok(got.length >= 7 && got.length <= 14, `${got.length}`);
  assert.ok(got.every(([start, end]) => end - start === 8));
  got.slice(1).forEach(([start], i) => assert.ok(start <= got[i][1], 'nothing left out between them'));
});

test('no answers, no movements', () => {
  assert.deepEqual(joinMovements([]), []);
});
