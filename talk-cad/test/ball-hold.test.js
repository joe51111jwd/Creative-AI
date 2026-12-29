// What the build report says of a ball joint whose socket lets the ball fall out, or does not let it in.
import assert from 'node:assert/strict';
import { finish } from '../src/kernel.js';
import { loadKernel } from './load-kernel.js';
import { test } from './part.js';

const kernel = await loadKernel();
const R = 10;
const INNER = 10.2; // the radius of the seat
const wide = { min: -40, max: 40, now: 0 };
const cylinder = (id, group, z, d, h, more) => ({ id, type: 'cylinder', ...(group && { group }), at: [0, 0, z], d, h, ...more });
const seat = (group, more) => ({ id: `${group || 'base'}_seat`, type: 'sphere', op: 'cut', ...(group && { group }), at: [0, 0, 0], d: 2 * INNER, ...more });
const stick = [{ id: 'ball', type: 'sphere', group: 'stick', at: [0, 0, 0], d: 2 * R }, cylinder('neck', 'stick', 0, 8, 40)];
const swivel = [
  { id: 'swing', group: 'stick_ball', axis: '+X', at: [0, 0, 0], ...wide },
  { id: 'tilt', group: 'stick', on: 'stick_ball', axis: '+Y', at: [0, 0, 0], ...wide },
];
const fixed = (group, on) => ({ id: `${group}_fixed`, type: 'fixed', group, ...(on && { on }), min: 0, max: 0, now: 0 });
// How far a socket reaches past the middle when its opening is this share of the ball.
const reachFor = (share) => Math.sqrt(INNER ** 2 - (share * R) ** 2);
const cup = (reach, group = '') => [cylinder('cup', group, -14, 28, 14 + reach), seat(group)];
const partOf = (features, joints = swivel, more) => ({ name: 'x', params: {}, features: [...features, ...stick], joints, ...more });
const said = (part, how) => kernel.build(part, how).problems.filter((p) => /^the ball of/.test(p.text));
const quiet = (part, why) => assert.deepEqual(said(part), [], why);
function one(part, text, id = 'tilt') {
  const found = said(part);
  assert.equal(found.length, 1, JSON.stringify(found));
  assert.deepEqual([found[0].id, found[0].level], [id, 'warning']);
  assert.match(found[0].text, text);
}
const FALLS = /^the ball of "stick" falls out of its socket in the fixed body, .* reach 3\.7 mm past the middle of the ball, where its opening is 19 mm wide/;
const SHUT = /^the ball of "stick" is 20 mm wide and the opening of its socket in the fixed body only 1[12](\.\d)? mm, so the ball has no way in: .*two halves.*cap.*slits.*18 mm to 19 mm wide/;

test('a half-open cup lets the ball fall out, and is told how far to reach', () => {
  one(partOf(cup(0)), FALLS);
  one(partOf(cup(-3)), FALLS);
  quiet(partOf(cup(3.7)), 'as it was told');
});

test('it comes with the later checks', () => {
  assert.deepEqual(said(partOf(cup(0)), { later: true }), []);
  assert.match(finish(kernel.check()).map((p) => p.text).join('\n'), /the ball of "stick" falls out/);
});

test('a closed socket in one piece gives the ball no way in, and one of 0.93 of the ball does', () => {
  one(partOf(cup(reachFor(0.6))), SHUT);
  quiet(partOf(cup(reachFor(0.93))));
});

test('two halves, a cap and slits let the ball in', () => {
  const reach = reachFor(0.6);
  const half = (group, side) => [
    { id: `${group}_block`, type: 'extrude', group, at: [side * 7, 0, -14], depth: 14 + reach, shape: { kind: 'rect', w: 14, h: 28 } }, seat(group),
  ];
  quiet(partOf([...half('left', -1), ...half('right', 1)], [...swivel, fixed('right', 'left')]), 'halves');
  quiet(partOf([...cup(0), cylinder('cap', 'cap', 0, 28, reach), seat('cap')], [...swivel, fixed('cap')]), 'cap');
  const slit = (axis) => ({ id: `slit_${axis[1]}`, type: 'extrude', op: 'cut', at: [0, 0, -4], depth: 30, shape: { kind: 'rect', w: axis === '+X' ? 40 : 1.5, h: axis === '+X' ? 1.5 : 40 } });
  quiet(partOf([...cup(reach), slit('+X'), slit('+Y')]), 'slits');
});

test('a magnet or a spring at the ball holds it', () => {
  const magnet = (z) => ({ id: 'hold', type: 'bought', part: 'magnet 6x2', at: [0, 0, z] });
  quiet(partOf([...cup(0), magnet(-10.5)]), 'magnet');
  one(partOf([...cup(0), cylinder('foot', '', -40, 28, 27), magnet(-38)]), FALLS);
  quiet(partOf([...cup(0), { id: 'coil', type: 'spring', group: 'coil', at: [0, 0, 9], d: 12, wire: 1, h: 10, turns: 4 }], [...swivel, fixed('coil')]), 'spring');
});

test('the socket may be on the piece that moves, tilted, and turn three ways', () => {
  const turned = { rot: { axis: '+X', deg: 50, about: [0, 0, 0] } };
  const on = (share) => [
    { id: 'post', type: 'sphere', at: [0, 0, 0], d: 2 * R }, cylinder('stem', '', 0, 8, 40, turned),
    cylinder('cup', 'arm', -14, 28, 14 + share, turned), seat('arm'),
  ];
  const joints = [
    { id: 'spin', group: 'a', axis: '+Z', at: [0, 0, 0], ...wide },
    { id: 'swing', group: 'b', on: 'a', axis: '+X', at: [0, 0, 0], ...wide },
    { id: 'tilt', group: 'arm', on: 'b', axis: '+Y', at: [0, 0, 0], ...wide },
  ];
  const part = (share) => ({ name: 'x', params: {}, features: on(share), joints });
  one(part(0), /^the ball of the fixed body falls out of its socket in "arm"/);
  one(part(reachFor(0.6)), /^the ball of the fixed body .* socket in "arm" only 1[12]/);
  quiet(part(reachFor(0.93)));
});

test('nothing is said of a plain hinge, a ball on a plate, two hinges without a ball or a hidden step', () => {
  quiet(partOf(cup(0), [{ id: 'tilt', group: 'stick', axis: '+Y', at: [0, 0, 0], ...wide }]), 'one hinge');
  quiet(partOf([cylinder('plate', '', -14, 60, 4)]), 'a plate');
  quiet({ ...partOf(cup(0)), features: [...cup(0), cylinder('neck', 'stick', -5, 8, 40)] }, 'no ball');
  quiet(partOf([...cup(0), cylinder('cap', '', 0, 28, 8, { off: true })]), 'a hidden cap');
});
