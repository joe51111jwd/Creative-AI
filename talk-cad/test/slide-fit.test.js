// What the build report says of pieces that slide with no room in their guide.
import assert from 'node:assert/strict';
import { loadKernel } from './load-kernel.js';
import { test } from './part.js';

const kernel = await loadKernel();
const block = (id, group, at, [w, d, h], more) => ({ id, group, type: 'extrude', at, depth: h, shape: { kind: 'rect', w, h: d }, ...more });
const slide = (group, axis, more) => ({ id: `${group}_slide`, type: 'slide', group, axis, min: 0, max: 30, now: 0, ...more });
const tight = (features, joints) => {
  const { problems } = kernel.build({ params: {}, features, joints });
  assert.deepEqual(problems.filter((p) => p.level === 'error'), []);
  return problems.filter((p) => p.kind === 'tight');
};

// A block with a slot 30 wide along Y and a tray that lies on its floor. `turn` tilts all of it about X.
const drawer = ({ wide = 30, up = 0, turn, slot, more = [] } = {}) => {
  const rot = turn && { rot: { axis: '+X', deg: turn, about: [0, 0, 0] } };
  return [
    block('body', '', [0, 0, 0], [40, 60, 20], rot),
    block('slot', '', [0, 0, 5], [30, 80, 30], { op: 'cut', ...rot, ...slot }),
    block('tray', 'tray', [0, 0, 5 + up], [wide, 50, 10], rot),
    ...more,
  ];
};
const tilted = (deg) => [0, -Math.cos((deg * Math.PI) / 180), -Math.sin((deg * Math.PI) / 180)];

test('a tray as wide as its slot is told once, with both pieces and the direction', () => {
  const [p, ...others] = tight(drawer(), [slide('tray', '-Y')]);
  assert.deepEqual(others, []);
  assert.deepEqual({ ...p, text: '' }, { id: null, level: 'warning', kind: 'tight', groups: ['tray', ''], tight: { groups: ['tray', ''], room: 0 }, text: '' });
  assert.match(p.text, /^"tray" .* the fixed body: there is no room between them in width \(along X\), .* leave 0\.2 to 0\.4 mm$/);
});

test('a tray with room at its sides may rest on the floor of the slot', () => {
  assert.deepEqual(tight(drawer({ wide: 29.6 }), [slide('tray', '-Y')]), []);
  assert.equal(tight(drawer({ wide: 29.94 }), [slide('tray', '-Y')])[0].tight.room, 0.06);
  assert.deepEqual(tight(drawer({ wide: 29.88 }), [slide('tray', '-Y')]), []);
});

test('a lid as thick as its groove has no room in height', () => {
  const groove = { at: [0, 0, 5], depth: 10 };
  assert.match(tight(drawer({ wide: 29.6, slot: groove }), [slide('tray', '-Y')])[0].text, /in height \(along Z\)/);
  assert.deepEqual(tight(drawer({ wide: 29.6, slot: { ...groove, depth: 10.3 } }), [slide('tray', '-Y')]), []);
});

test('the same along a slanted direction', () => {
  assert.equal(tight(drawer({ turn: 25 }), [slide('tray', tilted(25))]).length, 1);
  assert.deepEqual(tight(drawer({ wide: 29.6, turn: 25 }), [slide('tray', tilted(25))]), []);
});

const rod = (bore, { turn, half, id = 'rod', step } = {}) => {
  const rot = turn && { rot: { axis: '+X', deg: turn, about: [0, 0, 0] } };
  return [
    block('guide', '', [0, 0, 0], [30, 30, 30], rot),
    { id: 'bore', type: 'cylinder', op: 'cut', at: [0, 0, -5], d: bore, h: 40, ...rot },
    ...(half ? [block('open', '', [0, 10, -5], [40, 20, 40], { op: 'cut' })] : []),
    step ?? { id, type: 'cylinder', group: 'rod', at: [0, 0, -10], d: 8, h: 60, ...rot },
  ];
};

test('a rod is told by its diameter, also when slanted', () => {
  for (const [turn, axis] of [[undefined, '+Z'], [25, tilted(25 + 90)]]) {
    const [p, ...others] = tight(rod(8, { turn }), [slide('rod', axis)]);
    assert.deepEqual(others, []);
    assert.match(p.text, /no room between them in diameter/);
    assert.deepEqual(tight(rod(8.3, { turn }), [slide('rod', axis)]), []);
  }
});

test('a rod that lies in a half pipe can be lifted out, so nothing holds it', () => {
  assert.deepEqual(tight(rod(8, { half: true }), [slide('rod', '+Z')]), []);
});

test('the guide may be the piece that slides', () => {
  const [p] = tight(rod(8), [slide('rod', '+Z')]);
  const swapped = rod(8).map((f) => ({ ...f, group: f.group ? '' : 'sleeve' }));
  assert.deepEqual(p.groups, ['rod', '']);
  assert.deepEqual(tight(swapped, [slide('sleeve', '+Z')])[0].groups, ['sleeve', '']);
});

test('a hinge is left to the check of pins in their holes, so it is told once', () => {
  const [p, ...others] = tight(rod(8), [slide('rod', '+Z', { type: 'hinge', at: [0, 0, 0] })]);
  assert.deepEqual(others, []);
  assert.match(p.text, /has no room to turn in the hole/);
});

test('nothing is said of fixed joints and pieces that run through each other', () => {
  assert.deepEqual(tight(drawer(), [{ id: 'held', type: 'fixed', group: 'tray' }]), []);
  assert.deepEqual(tight(drawer({ wide: 31 }), [slide('tray', '-Y')]), []);
});

test('nothing is said of what is bought, also with a printed piece on it', () => {
  const knob = block('knob', 'rod', [0, 0, 40], [12, 12, 10]);
  const pin = { id: 'pin', group: 'rod', at: [0, 0, 40], axis: '-Z' };
  const said = (step, ...more) => tight([...rod(3, { step }), ...more], [slide('rod', '+Z')]).length;
  assert.equal(said({ ...pin, type: 'cylinder', d: 3, h: 40 }, knob), 1);
  assert.equal(said({ ...pin, type: 'bought', part: 'screw M3', len: 40 }), 0);
  assert.equal(said({ ...pin, type: 'bought', part: 'screw M3', len: 40 }, knob), 0);
});

test('a front fastened to the tray goes along with it', () => {
  const more = [block('front', 'front', [0, -30, 5], [30, 10, 10])];
  const joints = [slide('tray', '-Y'), { id: 'held', type: 'fixed', group: 'front', on: 'tray' }];
  assert.deepEqual(tight(drawer({ wide: 29.6, more }), joints).map((p) => p.groups), [['front', '']]);
});
