import test from 'node:test';
import assert from 'node:assert/strict';
import { boxOf, gammaFor, hasGlare, relightFor } from '../src/brighten.js';
import { greyOf } from '../src/camera.js';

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

// A picture of equal areas in these colours, a grey one given as a number, after what is done to it.
const areas = (...colours) => Uint8ClampedArray.from(colours.flatMap((c) => Array(100).fill([...(Array.isArray(c) ? c : [c, c, c]), 255]).flat()));
function sent(...colours) {
  const data = areas(...colours);
  relightFor(greyOf(data))?.(data);
  return colours.map((c, i) => (Array.isArray(c) ? [...data.slice(i * 400, i * 400 + 3)] : data[i * 400]));
}

test('pale steps are told apart much better, in the same order', () => {
  const [a, b, c] = sent(235, 242, 249);
  assert.ok(b - a >= 14 && c - b >= 14, `${a}, ${b}, ${c}`);
});

test('bringing down the glare never swaps two shades, and leaves the dark ones nearly as they are', () => {
  const all = Array.from({ length: 256 }, (_, v) => v);
  const after = sent(...all, ...Array(200).fill(240)).slice(0, 256);
  assert.ok(after[240] < 215, 'the glare is brought down');
  for (const v of all.slice(1)) assert.ok(after[v] >= after[v - 1], `${v - 1} and ${v} are swapped`);
  for (const v of all.slice(0, 100)) assert.ok(v - after[v] <= 7, `${v} became ${after[v]}`);
});

test('what is clipped stays white, and a picture with nothing else in its glare is left alone', () => {
  assert.equal(sent(255, 255, 240, 235)[0], 255);
  assert.equal(hasGlare(Array(1000).fill(255)), false);
  assert.deepEqual(sent(255, 255, 255, 120), [255, 255, 255, 120]);
});

test('a pale tint keeps its colour', () => {
  const [[r, g, b]] = sent([250, 240, 225]);
  assert.ok(r < 230);
  assert.ok(Math.abs(g / r - 240 / 250) < 0.01 && Math.abs(b / r - 225 / 250) < 0.01, `${r}, ${g}, ${b}`);
});

test('a dark part before a white wall is still brightened, and a normal picture is unchanged', () => {
  assert.ok(sent(30, 240, 245)[0] > 60);
  assert.deepEqual(sent(90, 130, 170, 210), [90, 130, 170, 210]);
  assert.deepEqual(sent(100, 130, 160, 240), [100, 130, 160, 240]);
});

test('the part is where its pieces are, when that is known', () => {
  assert.deepEqual(boxOf({ base: [0.25, 0.5, 0.25, 0.25], arm: [0.375, 0.25, 0.5, 0.125] }), [0.25, 0.25, 0.625, 0.5]);
  assert.equal(boxOf(undefined), null);
  assert.equal(boxOf({}), null);
});
