// The warning before the disk is full, worked out from the free space and how fast the recording grows.
import assert from 'node:assert/strict';
import test from 'node:test';
import { spaceWarning } from '../src/recorder.js';

const SECOND = 2e6; // bytes
const warn = (minutes, seconds = 30) => spaceWarning(minutes * 60 * SECOND, seconds * SECOND, seconds);

test('plenty of space gives no warning', () => {
  assert.equal(warn(600), '');
  assert.equal(warn(10), '');
});

test('less than ten minutes says how many still fit', () => {
  assert.equal(warn(6), 'The disk is almost full: about 6 minutes of recording still fit. Stop and save, or free some space.');
  assert.equal(warn(6.9), warn(6), 'the same sentence until the whole number changes');
  assert.match(warn(9.9), /about 9 minutes of recording still fit\./);
  assert.match(warn(1.5), /about 1 minute of recording still fits\./);
  assert.match(warn(0.5), /less than a minute of recording still fits\./);
  assert.equal(warn(-1), warn(0.5));
});

test('nothing is said before it is known how fast the recording grows', () => {
  assert.equal(spaceWarning(1e6, 0, 30), '');
  assert.equal(spaceWarning(1e6, 0, 0), '');
  assert.equal(warn(6, 2), '');
  assert.equal(spaceWarning(undefined, 1e6, 30), '');
});
