// The lock that keeps the screen on, with a stand-in for the browser's.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createAwake } from '../src/awake.js';

let page;
let locks;
let refuse;
const held = () => locks.filter((l) => !l.released).length;
const settled = () => new Promise((ok) => setImmediate(ok));
const show = (visible) => {
  page.hidden = !visible;
  if (!visible) for (const l of locks) l.released = true;
  page.dispatchEvent(new Event('visibilitychange'));
  return settled();
};
const browser = (wakeLock) => Object.defineProperty(globalThis, 'navigator', { value: { wakeLock }, configurable: true });

beforeEach(() => {
  page = globalThis.document = Object.assign(new EventTarget(), { hidden: false });
  locks = [];
  refuse = false;
  browser({
    async request() {
      if (refuse) throw new Error('not now');
      const lock = { released: false, release: async () => void (lock.released = true) };
      locks.push(lock);
      return lock;
    },
  });
});

test('one lock is held, a new one after the page was hidden, and none after release', async () => {
  const awake = createAwake();
  await show(true);
  assert.equal(locks.length, 0);
  awake.hold();
  await settled();
  await show(true);
  assert.deepEqual([locks.length, held()], [1, 1]);
  await show(false);
  assert.deepEqual([locks.length, held()], [1, 0]);
  await show(true);
  assert.deepEqual([locks.length, held()], [2, 1]);
  awake.release();
  assert.equal(held(), 0);
  await show(false);
  await show(true);
  assert.equal(locks.length, 2);
});

test('a lock that arrives after release is let go at once', async () => {
  const awake = createAwake();
  awake.hold();
  awake.release();
  await settled();
  assert.deepEqual([locks.length, held()], [1, 0]);
});

test('starting again before the first lock arrives keeps only one', async () => {
  const awake = createAwake();
  awake.hold();
  awake.release();
  awake.hold();
  await settled();
  assert.equal(held(), 1);
  awake.release();
  assert.equal(held(), 0);
});

test('a refused lock is asked for again when the page is seen', async () => {
  const awake = createAwake();
  refuse = true;
  awake.hold();
  await settled();
  refuse = false;
  await show(true);
  assert.equal(held(), 1);
});

test('a browser without wakeLock goes on as before', async () => {
  browser(undefined);
  const awake = createAwake();
  awake.hold();
  await show(true);
  awake.release();
});
