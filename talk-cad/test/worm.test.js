// What the build report says of a worm and its wheel that do not fit each other.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { meshingProblems } from '../src/meshing.js';
import { wormProblems } from '../src/worm.js';

const size = (value, unit = 'mm') => ({ label: 'x', value, unit, source: 'guess' });
const hinge = (group, axis, at, more) => ({ id: `${group}_turn`, group, axis, at, min: -360, max: 360, now: 0, ...more });

// A worm of 20 mm with a ridge of 4 along X, over a wheel of 30 teeth of module 2 about Y: they mesh at 38 mm.
function drive({ z = 38, ratio = '-1/30', thread, wheel, worm, axle, joints = ['worm_turn', 'wheel_turn'], extra = [] } = {}) {
  return {
    params: { m: size(2), high: size(3.8, 'cm') },
    features: [
      { id: 'base', type: 'cylinder', d: 90, h: 3 },
      { id: 'core', type: 'cylinder', group: 'worm', axis: '+X', at: [-30, 0, z], d: 12, h: 60 },
      { id: 'ridge', type: 'thread', group: 'worm', axis: '+X', at: [-15, 0, z], d: 20, pitch: 6.283, h: 30, depth: 4, ...thread },
      { id: 'teeth', type: 'gear', group: 'wheel', axis: '+Y', at: [0, -5, 0], teeth: 30, module: 2, h: 10, bore: 6, ...wheel },
      ...extra,
    ],
    joints: [hinge('worm', '+X', [0, 0, z], worm), hinge('wheel', '+Y', [0, 0, 0], axle)],
    ties: [{ id: 'mesh', joints, ratio }],
  };
}
const quiet = (part, why) => assert.deepEqual(wormProblems(part), [], why);
function one(part, text) {
  const problems = wormProblems(part);
  assert.equal(problems.length, 1, JSON.stringify(problems));
  assert.deepEqual([problems[0].id, problems[0].level], [part.ties[0].joints[0], 'warning']);
  assert.match(problems[0].text, text);
}
const back = ['wheel_turn', 'worm_turn'];

test('a right worm drive gives nothing', () => {
  quiet(drive());
  quiet(drive({ z: 'high', thread: { pitch: 'pi*m' }, wheel: { module: 'm' } }), 'sizes by name');
  quiet(drive({ z: 38.4, thread: { pitch: 6.2 } }), 'within what is allowed');
  quiet(drive({ joints: back, ratio: -30 }), 'tied from wheel to worm');
});

test('a wrong ratio tells the right one', () => {
  one(drive({ ratio: -0.2 }), /^worm "worm" and wheel "wheel" are tied by "mesh" with a ratio of -0\.2 but .* 30 teeth turn at -1\/30$/);
  one(drive({ joints: back, ratio: '-1/30' }), /turn at -30$/);
});

test('a wrong sign tells the right one, by which side the wheel is on and which way the axes point', () => {
  one(drive({ ratio: '1/30' }), /ratio of 0\.03333 but .* turn at -1\/30$/);
  one(drive({ joints: back, ratio: 30 }), /turn at -30$/);
  quiet(drive({ z: -38, ratio: '1/30' }), 'the wheel above the worm');
  one(drive({ z: -38 }), /turn at 1\/30$/);
  quiet(drive({ ratio: '1/30', axle: { axis: '-Y' } }));
  quiet(drive({ ratio: '1/30', thread: { hand: 'left' } }), 'a left-handed worm');
  one(drive({ thread: { hand: 'left' } }), /turn at 1\/30$/);
  one(drive({ worm: { axis: '-X' } }), /turn at 1\/30$/);
  quiet(drive({ thread: { axis: '-X', at: [15, 0, 38] } }), 'the way a thread is drawn does not change its hand');
});

test('a wrong pitch tells the right one', () => {
  one(drive({ thread: { pitch: 5 } }), /^worm "worm" and wheel "wheel" do not fit: .* pitch of 5 mm but teeth of module 2 need 6\.283 mm$/);
});

test('a wrong distance tells the right one', () => {
  one(drive({ z: 41 }), /^worm "worm" and wheel "wheel" have their axes 41 mm apart but mesh at 38 mm$/);
  one(drive({ z: 36 }), /36 mm apart but mesh at 38 mm$/);
  quiet(drive({ z: 80, ratio: 1 }), 'they clearly do not touch');
});

test('a thread beside the wheel tells how far to move', () => {
  one(drive({ thread: { at: [20, 0, 38] } }), /^the thread of worm "worm" does not reach over the middle of wheel "wheel": move "worm" by \[-35, 0, 0\]$/);
  one(drive({ wheel: { at: [0, 15, 0] } }), /move "worm" by \[0, 20, 0\]$/);
});

test('what is no plain worm drive gives nothing', () => {
  const wrong = { ratio: 1, z: 41 };
  const plain = drive(wrong);
  plain.features = plain.features.filter((f) => f.type !== 'thread');
  quiet(plain, 'no thread');
  quiet(drive({ ...wrong, thread: { off: true } }), 'a thread that is left out');
  quiet(drive({ ...wrong, thread: { op: 'cut' } }), 'a tapped hole');
  quiet(drive({ ...wrong, thread: { repeat: { circle: { axis: '+X', center: [0, 0, 41], count: 2 } } } }), 'two starts');
  quiet(drive({ ...wrong, worm: { rise: 6.283 } }), 'a screw that moves along its axis');
  quiet(drive({ ...wrong, axle: { type: 'slide' } }), 'a slide');
  quiet(drive({ ...wrong, z: 0 }), 'axes that meet');
  quiet(drive({ ...wrong, thread: { pitch: 'gone' } }), 'a size that is missing');
  quiet({ params: {}, features: [] });
  const turning = drive({ ratio: 1, axle: { on: 'arm' } });
  turning.joints.push(hinge('arm', '+Y', [0, 0, 0]));
  quiet(turning, 'on a moving arm the teeth alone do not give the ratio');
});

test('a lead screw with a nut and a pair of spur gears give nothing', () => {
  const bolt = { type: 'thread', axis: '+Z', at: [0, 0, 0], d: 20, pitch: 4, h: 80, depth: 2 };
  quiet({
    params: {},
    features: [{ id: 'ridge', group: 'screw', ...bolt }, { id: 'nut_body', type: 'cylinder', group: 'nut', d: 30, h: 10 }, { id: 'groove', group: 'nut', op: 'cut', gap: 0.3, ...bolt }],
    joints: [hinge('screw', '+Z', [0, 0, 0]), hinge('nut', '+Z', [0, 0, 0], { type: 'slide' })],
    ties: [{ id: 'lead', joints: ['screw_turn', 'nut_turn'], ratio: '4/360' }],
  });
  const gear = (group, teeth, x) => ({ id: `${group}_gear`, type: 'gear', group, at: [x, 0, 0], teeth, module: 2, h: 8, bore: 5 });
  const spur = {
    params: {},
    features: [gear('small', 12, 0), { ...gear('big', 24, 36), turn: 187.5 }, { id: 'end', group: 'small', ...bolt }],
    joints: [hinge('small', '+Z', [0, 0, 0]), hinge('big', '+Z', [36, 0, 0])],
    ties: [{ id: 'mesh', joints: ['small_turn', 'big_turn'], ratio: -0.5 }],
  };
  quiet(spur);
  assert.deepEqual(meshingProblems(spur), []);
  assert.deepEqual(meshingProblems(drive({ ratio: -0.2 })), [], 'a worm drive is not told twice');
});
