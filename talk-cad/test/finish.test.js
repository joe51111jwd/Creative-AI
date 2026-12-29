// Which requests may still begin in the time that is left after Stop.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDurations } from '../src/finish.js';

test('without an answer of that kind, about 40 seconds are needed', () => {
  const lasted = createDurations();
  lasted.add('look', 5000);
  assert.equal(lasted.fits('check', 39000), false);
  assert.equal(lasted.fits('check', 40000), true);
});

test('the slowest of the last three of that kind counts', () => {
  const lasted = createDurations();
  for (const ms of [80000, 33000, 38600, 18800]) lasted.add('look', ms);
  assert.equal(lasted.fits('look', 38000), false);
  assert.equal(lasted.fits('look', 39000), true);
});
