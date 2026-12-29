// The finished parts that the browser keeps besides the part on screen.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEarlierParts } from '../src/earlier-parts.js';

// A browser's storage with room for so many characters.
function storage(room = Infinity) {
  const kept = new Map();
  return {
    kept,
    get: (k) => JSON.parse(kept.get(k) ?? 'null'),
    set(k, v) {
      const text = JSON.stringify(v);
      const others = [...kept].reduce((sum, [key, t]) => sum + (key === k ? 0 : t.length), 0);
      if (others + text.length > room) return false;
      kept.set(k, text);
      return true;
    },
  };
}
const entry = (n, size = 0) => ({ name: `Part ${n}`, time: n, part: { features: [n, 'x'.repeat(size)] } });
const times = (parts) => parts.list().map((p) => p.time);

test('the last ten are kept, newest first', () => {
  const parts = createEarlierParts(storage(), 'k');
  assert.deepEqual(times(parts), []);
  for (let n = 1; n <= 12; n++) parts.add(entry(n));
  assert.deepEqual(times(parts), [12, 11, 10, 9, 8, 7, 6, 5, 4, 3]);
});

test('the same part again is one entry, with the newest time', () => {
  const parts = createEarlierParts(storage(), 'k');
  parts.add(entry(1));
  parts.add(entry(2));
  parts.add({ ...entry(1), time: 3 });
  assert.deepEqual(times(parts), [3, 2]);
});

test('one is removed by its time', () => {
  const parts = createEarlierParts(storage(), 'k');
  for (const n of [1, 2, 3]) parts.add(entry(n));
  parts.remove(2);
  assert.deepEqual(times(parts), [3, 1]);
});

test('one that was removed goes back to its place, whole', () => {
  const parts = createEarlierParts(storage(), 'k');
  for (let n = 1; n <= 10; n++) parts.add(entry(n));
  for (const n of [10, 5, 1]) {
    const before = parts.list();
    parts.remove(n);
    assert.equal(parts.putBack(entry(n)), true);
    assert.deepEqual(parts.list(), before);
  }
});

test('one that was removed stays away when there is no room, and costs none of the others', () => {
  const parts = createEarlierParts(storage(), 'k');
  for (let n = 1; n <= 10; n++) parts.add(entry(n));
  parts.remove(5);
  parts.add(entry(11));
  assert.equal(parts.putBack(entry(5)), false);
  assert.deepEqual(times(parts), [11, 10, 9, 8, 7, 6, 4, 3, 2, 1]);

  const small = createEarlierParts(storage(1000), 'k');
  small.add(entry(1, 350));
  assert.equal(small.putBack(entry(0, 900)), false);
  assert.deepEqual(times(small), [1]);
});

test('one that was left again since it was removed is not listed twice', () => {
  const parts = createEarlierParts(storage(), 'k');
  parts.add(entry(1));
  parts.remove(1);
  parts.add({ ...entry(1), time: 2 });
  assert.equal(parts.putBack(entry(1)), true);
  assert.deepEqual(times(parts), [2]);
});

test('without room the oldest go first, and one that never fits costs none of the others', () => {
  const parts = createEarlierParts(storage(1000), 'k');
  for (const n of [1, 2, 3]) parts.add(entry(n, 350));
  assert.deepEqual(times(parts), [3, 2]);
  assert.equal(parts.add(entry(4, 2000)), false);
  assert.deepEqual(times(parts), [3, 2]);
});

test('they make room for something else, no more than it needs, and stay when that is of no use', () => {
  const store = storage(1000);
  const parts = createEarlierParts(store, 'k');
  for (const n of [1, 2, 3]) parts.add(entry(n, 200));
  assert.equal(parts.makeRoom(() => store.set('screen', 'x'.repeat(400))), true);
  assert.deepEqual(times(parts), [3, 2]);
  assert.equal(parts.makeRoom(() => store.set('screen', 'x'.repeat(2000))), false);
  assert.deepEqual(times(parts), [3, 2]);
});
