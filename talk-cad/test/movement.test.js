// Which frames of the last seconds are picked to show a movement, from made-up signatures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { captions, inRows, pickMovement } from '../src/movement.js';

const COLS = 40;
const ROWS = 30;

// A bright block of 8 by 10 cells, `x` cells from the left, seen by a camera with a little noise.
const block = (x, tick = 0) => {
  const sig = new Float32Array(COLS * ROWS);
  for (let i = 0; i < sig.length; i++) {
    const row = Math.floor(i / COLS);
    const covered = Math.max(0, Math.min(1, (i % COLS) + 1 - x, x + 8 - (i % COLS)));
    sig[i] = (row >= 10 && row < 20 ? covered * 120 : 0) + ((i * 7 + tick * 3) % 3);
  }
  return sig;
};
const film = (places) => places.map((x, i) => ({ at: 5000 + i * 260, sig: block(x, i) }));
const still = (x, looks) => Array(looks).fill(x);
const picked = (places) => {
  const frames = film(places);
  return pickMovement(frames)?.map((f) => frames.indexOf(f)) ?? null;
};

test('a still scene, one look or none at all is no movement', () => {
  assert.equal(picked(still(5, 30)), null);
  assert.equal(picked([5]), null);
  assert.equal(picked([]), null);
});

test('still, moving, still: at most 6 in order, from one end of the movement to the other', () => {
  const steps = Array.from({ length: 11 }, (_, i) => 2 + 2.5 * (i + 1));
  const got = picked([...still(2, 8), ...steps, ...still(29.5, 9)]);
  assert.equal(got.length, 6);
  assert.deepEqual(got, got.toSorted((a, b) => a - b));
  assert.equal(got[0], 7, 'the last look before it moved');
  assert.equal(got.at(-1), 18, 'the first look at its end');
});

test('a short movement gives only the frames that differ', () => {
  assert.deepEqual(picked([...still(5, 6), ...still(20, 6)]), [5, 6]);
});

test('they are spread by how much changed, not by time', () => {
  // It creeps for 12 looks, then goes the rest of the way in 8.
  const places = [...Array.from({ length: 12 }, (_, i) => 2 + i * 0.25), ...Array.from({ length: 8 }, (_, i) => 7 + i * 3)];
  const got = picked([...still(2, 3), ...places, ...still(28, 3)]);
  assert.equal(got.length, 6);
  assert.ok(got.filter((i) => i >= 14).length >= 4, got.join());
});

test('a movement too slow to tell one look from the next is found', () => {
  const got = picked([...still(2, 4), ...Array.from({ length: 20 }, (_, i) => 2 + (i + 1) * 0.3), ...still(8, 4)]);
  assert.ok(got.length > 1);
  assert.ok(got[0] >= 3 && got[0] <= 5, got.join());
  assert.ok(got.at(-1) >= 21 && got.at(-1) <= 23, got.join());
});

test('opened, held open and closed again shows all three, without the pause', () => {
  assert.deepEqual(picked([...still(5, 4), ...still(20, 10), ...still(5, 4)]), [3, 4, 14]);
});

test('a movement that comes halfway back ends where it had gone furthest', () => {
  assert.deepEqual(picked([...still(5, 8), ...still(7, 5), ...still(6, 8)]), [7, 8]);
  for (const far of [1.5, 2, 2.5]) {
    const got = picked([...still(5, 8), ...still(5 + far, 5), ...still(5 + far / 2, 8)]);
    assert.ok(got === null || (got[0] === 7 && got.at(-1) >= 8), `${far}: ${got}`);
  }
});

test('however a hand sways, the frames come in order or there are none', () => {
  let seed = 1;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let found = 0;
  for (let run = 0; run < 100; run++) {
    let x = 12;
    const step = 0.5 + random() * 2;
    const got = picked(Array.from({ length: 30 }, () => (x = Math.max(0, Math.min(30, x + (random() - 0.5) * step)))));
    if (!got) continue;
    found++;
    assert.ok(got.length >= 2 && got.length <= 6, `run ${run}: ${got}`);
    assert.ok(got.every((k, i) => !i || k > got[i - 1]), `run ${run}: ${got}`);
  }
  assert.ok(found > 15 && found < 100, `${found} runs moved`);
});

test('something that goes round and round never shows the same twice in a row', () => {
  const places = Array.from({ length: 30 }, (_, i) => 2 + 9 * (i % 3));
  const got = picked(places);
  assert.ok(got.length > 2 && got.length <= 6);
  got.slice(1).forEach((k, i) => assert.notEqual(places[k], places[got[i]], got.join()));
});

test('up to 3 pictures stand in one row, more in two', () => {
  assert.deepEqual(inRows(2), [[0, 0], [1, 0]]);
  assert.deepEqual(inRows(3), [[0, 0], [1, 0], [2, 0]]);
  assert.deepEqual(inRows(5), [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1]]);
});

test('each has its number and its time from the first', () => {
  assert.deepEqual(captions([{ at: 9000 }, { at: 9520 }, { at: 10200 }]), ['1  0.0 s', '2  0.5 s', '3  1.2 s']);
});
