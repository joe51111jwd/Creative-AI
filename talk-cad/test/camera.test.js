import test from 'node:test';
import assert from 'node:assert/strict';
import { closeWindow, leastNeeded } from '../src/camera.js';

const COLS = 40;
const ROWS = 30;
const MIDDLE = { x: 0.25, y: 0.25 };

// A map of change with one moving patch, given in cells.
function moving(x, y, w, h, amount = 200) {
  const map = new Float32Array(COLS * ROWS);
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) map[j * COLS + i] = amount;
  return map;
}

test('the close-up goes where the change is', () => {
  assert.deepEqual(closeWindow(moving(32, 0, 8, 6)), { x: 0.5, y: 0 });
  assert.deepEqual(closeWindow(moving(0, 24, 8, 6)), { x: 0, y: 0.5 });
  assert.deepEqual(closeWindow(moving(16, 11, 8, 8)), MIDDLE);
});

test('a part away from the edges sits in the middle of its close-up', () => {
  const { x, y } = closeWindow(moving(22, 8, 8, 6));
  assert.ok(Math.abs(x + 0.25 - 26 / COLS) <= 1 / COLS, `x ${x}`);
  assert.ok(Math.abs(y + 0.25 - 11 / ROWS) <= 1 / ROWS, `y ${y}`);
});

test('the larger of two changes wins', () => {
  const map = moving(30, 2, 8, 8);
  moving(2, 20, 6, 6, 60).forEach((v, i) => (map[i] += v));
  assert.deepEqual(closeWindow(map), { x: 0.5, y: 0 });
});

test('with nothing moving, or only camera noise, it is the middle', () => {
  assert.deepEqual(closeWindow(), MIDDLE);
  assert.deepEqual(closeWindow(new Float32Array(COLS * ROWS)), MIDDLE);
  assert.deepEqual(closeWindow(moving(20, 0, 20, 15, 3)), MIDDLE);
});

test('the close-up never leaves the frame', () => {
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const at = closeWindow(moving(x, y, 1, 1, 1e5));
      assert.ok(at.x >= 0 && at.x <= 0.5 && at.y >= 0 && at.y <= 0.5, `${x},${y} gave ${at.x},${at.y}`);
      assert.ok(x / COLS >= at.x && (x + 1) / COLS <= at.x + 0.5 && y / ROWS >= at.y && (y + 1) / ROWS <= at.y + 0.5, `${x},${y} is cut off`);
    }
  }
});

const views = (...sent) => sent.map((s) => ({ sent: s }));

test('the oldest picture Claude has seen goes first', () => {
  assert.equal(leastNeeded(views(true, true, false)), 0);
  assert.equal(leastNeeded(views(false, false, true, false, true, false, false)), 2);
});

test('when Claude has seen none of them, the oldest goes', () => {
  assert.equal(leastNeeded(views(false, false, false)), 0);
});
