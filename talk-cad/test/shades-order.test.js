import test from 'node:test';
import assert from 'node:assert/strict';
import { SHADES, shadesOf } from '../src/shades.js';

const part = (...groups) => ({ features: groups.map((group, i) => ({ id: `s${i}`, ...(group && { group }) })) });
const names = (p) => Object.fromEntries([...shadesOf(p)].map(([group, shade]) => [group, shade.name]));

// CIELAB, where the distance between two colours is about as large as it looks.
function lab(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92));
  const [x, y, z] = [
    (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505,
    0.2126 * r + 0.7152 * g + 0.0722 * b,
    (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089,
  ].map((v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116));
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const apart = (a, b) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));

test('the fixed body is grey, and the others go by the order they first appear in', () => {
  assert.deepEqual(names(part('lid', null, 'tray', 'lid')), { '': 'grey', lid: 'blue', tray: 'green' });
  assert.deepEqual(names(part()), { '': 'grey' });
});

test('hiding a step changes no colour', () => {
  const p = part(null, 'lid', 'tray', 'pin');
  const before = shadesOf(p);
  for (const f of p.features) {
    f.off = true;
    assert.deepEqual(shadesOf(p), before);
  }
});

test('with more groups than colours they repeat, and grey stays with the fixed body', () => {
  const all = [...shadesOf(part(...Array.from({ length: 20 }, (_, i) => `g${i}`))).values()].slice(1);
  assert.equal(all.length, 20);
  assert.ok(all.every((s) => s && s.name !== 'grey'));
  assert.equal(all[SHADES.length - 1], all[0]);
});

test('every colour is light, unlike the others and far from the orange of cut material', () => {
  SHADES.forEach(({ name, color }, i) => {
    assert.ok(lab(color)[0] > 65, `${name} is dark`);
    for (const orange of ['#ff7a1a', '#e0a458']) assert.ok(apart(color, orange) > 35, `${name} is near ${orange}`);
    for (const other of SHADES.slice(i + 1)) assert.ok(apart(color, other.color) > 20, `${name} is like ${other.name}`);
  });
});
