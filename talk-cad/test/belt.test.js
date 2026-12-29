// A belt or chain drawn tight round its pulleys.
import { test } from './part.js';
import assert from 'node:assert/strict';
import { measureDistanceBetween } from 'replicad';
import { beltBox, beltOutline } from '../src/belt.js';
import { unknownFields } from '../src/fields.js';
import { paramsUsed, scaleWhole, standsAt } from '../src/model.js';
import { buildPrompt } from '../src/prompt.js';
import { loadKernel } from './load-kernel.js';

const kernel = await loadKernel();
const T = 2;
const at = (u, v, d, side) => ({ c: [u, v], d, ...(side && { side }) });
const belt = (...around) => ({ kind: 'belt', around, t: T });
const size = (value) => ({ label: 'x', value, unit: 'mm', source: 'guess' });
const part = (shape, params = {}) => ({ name: 't', params, notes: [], features: [{ id: 'belt', type: 'extrude', depth: 6, shape }] });
const close = (got, want, off = 0.01) => assert.ok(Math.abs(got - want) < off, `got ${got}, wanted ${want}`);
const lengthOf = (shape) => beltOutline(shape, Number).length;
const refused = (shape, text) => assert.throws(() => beltOutline(shape, Number), (err) => text.test(err.message) || assert.fail(err.message));

// The formula in every handbook for an open belt, here along the middle of its thickness.
function byFormula(far, d1, d2) {
  const [a, b] = [d1 + T, d2 + T];
  const lean = Math.asin((b - a) / (2 * far));
  return 2 * far * Math.cos(lean) + (Math.PI * (a + b)) / 2 + lean * (b - a);
}

// Builds the belt with its pulleys as other pieces. It must be one closed band that touches each and overlaps none.
function fits(shape, params) {
  const out = kernel.build(part(shape, params));
  assert.deepEqual(out.problems, []);
  assert.equal(out.pieces, 1);
  close(out.volume, out.belts[0].length * T * 6, 0.05);
  const band = kernel.bodies()[0].body;
  const value = (v) => params?.[v]?.value ?? v;
  for (const { c, d } of shape.around) {
    kernel.build(part({ kind: 'circle', d: value(d), c: c.map(value) }));
    const pulley = kernel.bodies()[0].body;
    close(measureDistanceBetween(band, pulley), 0, 1e-4);
    let shared = 0;
    try {
      kernel.build(part({ kind: 'circle', d: value(d) - 0.01, c: c.map(value) }));
      shared = measureDistanceBetween(band, kernel.bodies()[0].body);
    } finally {
      close(shared, 0.005, 1e-3); // only just clear of a pulley that is a little smaller, so it doesn't run through it
    }
  }
  return out;
}

test('a belt round two pulleys has the length of the formula and touches both', () => {
  for (const [far, d1, d2] of [[80, 20, 20], [80, 20, 50], [80, 50, 20], [36, 12, 60]]) {
    const out = fits(belt(at(0, 0, d1), at(far, 0, d2)));
    close(out.belts[0].length, byFormula(far, d1, d2));
    close(out.belts[0].inside, byFormula(far, d1, d2) - Math.PI * T);
  }
});

test('three pulleys with one that presses from outside give one closed band, whichever way round they are listed', () => {
  const [a, b, press] = [at(0, 0, 20), at(80, 0, 30), at(40, 16, 12, 'outside')];
  const out = fits(belt(a, b, press));
  assert.ok(out.belts[0].length > byFormula(80, 20, 30) + 0.5);
  close(lengthOf(belt(press, b, a)), out.belts[0].length);
  fits(belt(at(0, 0, 20), at(80, 0, 20), at(30, 60, 30)));
});

test('pulleys in one straight row keep the belt straight past the middle one', () => {
  close(fits(belt(at(0, 0, 20), at(40, 0, 20), at(90, 0, 20))).belts[0].length, byFormula(90, 20, 20));
});

test('the belt follows when a pulley moves or grows', () => {
  const shape = belt(at(0, 0, 20), at('far', 0, 'big'));
  const step = part(shape, { far: size(80), big: size(40), outside: size(1) }).features[0];
  for (const [far, big] of [[80, 40], [110, 40], [110, 64]]) {
    close(fits(shape, { far: size(far), big: size(big) }).belts[0].length, byFormula(far, 20, big));
  }
  const pressed = { ...step, shape: belt(...shape.around, at(40, 30, 10, 'outside')) };
  assert.deepEqual([...paramsUsed(pressed, { params: { far: size(80), big: size(40), outside: size(1) } })], ['far', 'big'], '"outside" is a word there, not a size');
});

test('pulleys that no belt can run round are refused in plain words', () => {
  refused(belt(at(0, 0, 40), at(30, 0, 40)), /^pulley 1 at \[0, 0\] and pulley 2 at \[30, 0\] overlap, so no belt can run round them: their middles are 30 mm apart and need at least 40 mm$/);
  refused(belt(at(0, 0, 60), at(5, 0, 10)), /lie one inside the other/);
  refused(belt(at(0, 0, 20), at(80, 0, 20), at(40, 16.5, 32, 'outside'), at(40, -1, 2)), /does not fit between pulley 3 .* and pulley 4 /);
  refused(belt(at(0, 0, 20), at(80, 0, 20), at(40, 60, 10, 'outside')), /does not touch pulley 3 at \[40, 60\] .*leave out its "side"/);
  refused(belt(at(0, 0, 40), at(90, 0, 40), at(45, 5, 10)), /does not touch pulley 3 .*give it "side":"outside"/);
  refused(belt(at(0, 0, 10), at(80, 60, 10), at(80, 0, 10), at(0, 60, 10)), /in the order in which the belt meets them/);
  refused(belt(at(0, 0, 10)), /at least 2 pulleys/);
  refused(belt(at(0, 0, 10), at(40, 0, 10, 'left')), /"side" of pulley 2 can only be "outside"/);
  const { problems } = kernel.build(part(belt(at(0, 0, 40), at(30, 0, 40))));
  assert.match(problems[0].text, /overlap, so no belt/);
});

test('a belt is a known shape, and says which of its fields is missing', () => {
  assert.equal(unknownFields(part(belt(at(0, 0, 20), at(80, 0, 20, 'outside'))).features[0]), null);
  const told = (shape) => kernel.build(part(shape)).problems[0].text;
  assert.match(told({ kind: 'belt', around: [at(0, 0, 20), at(80, 0, 20)] }), /"t" in "shape" is missing/);
  assert.match(told(belt(at(0, 0, 20), { c: [80, 0], r: 10 })), /"d" in "around" is missing; "r" is not known/);
});

test('a belt has its place and size in the part, and scales with it', () => {
  const shape = belt(at(0, 0, 20), at(80, 0, 40), at(40, 17, 10, 'outside'));
  assert.deepEqual(beltBox(shape, Number), [[-12, -22], [102, 22]]);
  const p = part(shape);
  assert.deepEqual(standsAt(p.features[0], {})[0].mid, [45, 0, 3]);
  scaleWhole(p, 2);
  assert.deepEqual(p.features[0].shape, { kind: 'belt', around: [at(0, 0, 40), at(160, 0, 80), at(80, 34, 20, 'outside')], t: 4 });
});

test('Claude is told how long the belt is', () => {
  const p = part(belt(at(0, 0, 20), at(80, 0, 20)));
  assert.match(buildPrompt({ part: p, report: kernel.build(p) }), /the belt in "belt" is 229\.12 mm long along the middle of its thickness and 222\.83 mm along its inside\nevery step built/);
});
