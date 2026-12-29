import test from 'node:test';
import assert from 'node:assert/strict';
import { gammaFor } from '../src/brighten.js';

// A quarter and a bit of the picture this dark, the rest white.
const picture = (dark) => Array.from({ length: 1000 }, (_, i) => (i % 10 < 3 ? dark : 255));
const near = (got, want) => assert.ok(Math.abs(got - want) < 0.001, `${got}, not ${want}`);

test('the darkest quarter of a dark picture comes to a third of full brightness', () => {
  for (const dark of [20, 40, 70]) near((dark / 255) ** gammaFor(picture(dark)), 0.33);
});

test('a black picture is brightened no further than 0.4', () => {
  for (const dark of [0, 1, 10]) assert.equal(gammaFor(picture(dark)), 0.4);
});

test('a normal and a bright picture stay as they are', () => {
  for (const dark of [85, 120, 200, 255]) assert.equal(gammaFor(picture(dark)), 1);
  assert.equal(gammaFor([]), 1);
});

test('a small dark spot does not make a picture dark', () => {
  assert.equal(gammaFor(Array.from({ length: 1000 }, (_, i) => (i < 200 ? 5 : 180))), 1);
});
