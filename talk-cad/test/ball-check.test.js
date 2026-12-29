// What the build report says of a ball joint that swings further than its neck and socket allow.
import assert from 'node:assert/strict';
import { finish } from '../src/kernel.js';
import { loadKernel } from './load-kernel.js';
import { test } from './part.js';

const kernel = await loadKernel();
const round = (id, group, at, d, h, more) => ({ id, type: 'cylinder', ...(group && { group }), at, d, h, ...more });
const hinge = (id, group, axis, limit, more) => ({ id, group, axis, at: [0, 0, 0], min: -limit, max: limit, now: 0, ...more });
const said = (part, how) => kernel.build(part, how).problems.filter((p) => /^the neck of the ball joint/.test(p.text));
const quiet = (part, why) => assert.deepEqual(said(part), [], why);

// A ball of radius 10 with a neck up, and a round socket that ends where its opening is 8 in radius.
const ball = (group, neck = 8) => [
  { id: 'ball', type: 'sphere', ...(group && { group }), at: [0, 0, 0], d: 20 },
  round('neck', group, [0, 0, 0], neck, 40),
];
const socket = (group, { r = 10, top = Math.sqrt(r * r - 64) } = {}) => [
  round('cup', group, [0, 0, -15], 30, 15 + top),
  { id: 'cavity', type: 'sphere', op: 'cut', ...(group && { group }), at: [0, 0, 0], d: 2 * r },
];
const swivel = (limit, more) => [
  hinge('pan', 'mount_pan', '+Z', 180),
  hinge('nod', 'mount_nod', '+X', limit, { on: 'mount_pan' }),
  hinge('lean', 'mount', '+Y', limit, { on: 'mount_nod', ...more }),
];
const partOf = (features, joints, more) => ({ name: 'x', params: {}, features, joints, ...more });
const mount = (limit, sizes) => partOf([...socket('', sizes), ...ball('mount', sizes?.neck)], swivel(limit));

// The angles in a warning, all near the one that is expected.
function allows(part, angle, near = 0.5) {
  const found = said(part);
  assert.equal(found.length, 1, JSON.stringify(found));
  assert.equal(found[0].level, 'warning');
  const angles = [...found[0].text.matchAll(/can swing ([\d.]+) degrees to each side/g)].map((m) => +m[1]);
  assert.ok(angles.length && angles.every((a) => Math.abs(a - angle) <= near), found[0].text);
  return found[0];
}

test('limits past what the neck and socket allow give one warning, with the angle and the limits to set', () => {
  const { id, text } = allows(mount(45), 29.6);
  assert.equal(id, 'nod');
  assert.match(text, /"nod" can .*?"min":-29 and "max":29; "lean" can .*?"min":-29 and "max":29\. Or make the neck thinner, it is 8 mm thick/);
  assert.ok(!text.includes('"pan"'), 'turning about the neck has no limit');
});

test('limits within it give nothing, nor do those up to 2 degrees over', () => {
  quiet(mount(25));
  quiet(mount(31));
});

test('it comes with the later checks', () => {
  assert.deepEqual(said(mount(45), { later: true }), []);
  assert.match(finish(kernel.check()).map((p) => p.text).join('\n'), /the neck of the ball joint of "mount"/);
});

const asin = (v) => (Math.asin(v) * 180) / Math.PI;
test('a thinner neck, and a socket with room around the ball, count as they are', () => {
  allows(mount(45, { neck: 4 }), asin(0.8) - asin(0.2));
  allows(mount(45, { r: 10.3 }), asin(8 / 10.3) - asin(4 / 10.3));
});

test('the ball may be on either piece, and only the limit that goes too far is named', () => {
  const part = partOf([...ball(''), ...socket('mount')], swivel(20, { max: 60 }));
  assert.match(allows(part, 29.6).text, /"lean" can swing [\d.]+ degrees to each side, so set "max":29\. Or/);
});

test('a slot in the rim lets the neck down on that side only', () => {
  const slot = { id: 'slot', type: 'extrude', op: 'cut', at: [10, 0, 0], depth: 20, shape: { kind: 'rect', w: 20, h: 9 } };
  const down = (min, max) => partOf([...socket(''), slot, ...ball('mount')], swivel(20, { min, max }));
  quiet(down(-20, 60));
  assert.match(said(down(-60, 60))[0]?.text ?? '', /"lean" can swing from -29\.\d to \d+(\.\d)? degrees, so set "min":-29\. Or/);
});

test('nothing is said of a plain hinge, a rod with pin ties, or without a ball or a socket', () => {
  const features = [...socket(''), ...ball('mount')];
  quiet(partOf(features, [hinge('nod', 'mount', '+X', 90)]), 'a plain hinge');
  const rod = { ties: [{ id: 'end', groups: ['mount', 'slider'], at: [0, 0, 40] }] };
  const slider = [round('block', 'slider', [0, 0, 40], 12, 10), { id: 'slide', type: 'slide', group: 'slider', axis: '+X', min: 0, max: 5, now: 0 }];
  quiet(partOf([...features, slider[0]], [...swivel(360), slider[1]], rod), 'a rod with a pin tie');
  quiet(partOf([round('cup', '', [0, 0, -30], 30, 15), ...ball('mount')], swivel(90)), 'no socket');
  quiet(partOf([...socket(''), round('peg', 'mount', [0, 0, -5], 8, 40)], swivel(90)), 'no ball');
});
