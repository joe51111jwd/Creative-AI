// A piece fastened to a moving one: a joint of the type "fixed" takes it along and gives it no movement of its own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rotationAt } from '../src/glb.js';
import { jointsOf, linkageProblems, moveTied, pointAt, poseOf, wayBetween } from '../src/linkage.js';
import { applyLine, asWritten, emptyPart, howFarAsked, jointsNamed, jointsOpened, placedJoints, scaleWhole, workingJoints } from '../src/model.js';
import { driversOf, roundOf } from '../src/motion.js';

const block = (group) => ({ feature: { id: `${group}_body`, type: 'extrude', group, depth: 5, shape: { kind: 'rect', w: 10, h: 10 } } });
const fixed = (group, on) => ({ joint: { id: `${group}_mount`, type: 'fixed', group, on } });
const base = { joint: { id: 'base_turn', group: 'base', axis: '+Z', at: [0, 0, 0], min: 0, max: 180, now: 0 } };
const arm = { joint: { id: 'arm_lift', group: 'arm', on: 'base', axis: '-Y', at: [0, 0, 10], min: 0, max: 90, now: 0 } };
function partOf(...lines) {
  const part = emptyPart();
  for (const line of lines) assert.notEqual(applyLine(part, line).kind, 'error', JSON.stringify(line));
  return part;
}
const robot = () => partOf(block('base'), block('arm'), block('motor'), block('pad'), base, arm, fixed('motor', 'arm'), fixed('pad', 'motor'));
const near = (a, b) => a.forEach((v, k) => assert.ok(Math.abs(v - b[k]) < 1e-6, `${a} is not ${b}`));
const ids = (joints) => joints.map((j) => j.id);

test('fixed_piece_goes_where_its_carrier_takes_it', () => {
  const joints = jointsOf(robot());
  const values = { base_turn: 90, arm_lift: 90, motor_mount: 0, pad_mount: 0 };
  // Lifted by 90 degrees, a point 40 out on the arm stands 40 above its pivot, and the turn of the base leaves it there.
  near(pointAt(joints, values, 'motor', [40, 0, 10]), [0, 0, 50]);
  near(pointAt(joints, values, 'motor', [40, 3, 10]), [-3, 0, 50]);
  for (const group of ['motor', 'pad']) {
    near(pointAt(joints, values, group, [40, 3, 12]), pointAt(joints, values, 'arm', [40, 3, 12]));
    assert.deepEqual(rotationAt(joints, values, group), rotationAt(joints, values, 'arm'));
    assert.deepEqual(wayBetween(joints, { ...values, arm_lift: 0 }, values, group), wayBetween(joints, { ...values, arm_lift: 0 }, values, 'arm'));
  }
});

test('fixed_joint_has_no_slider_and_no_command_or_play_moves_it', () => {
  const part = robot();
  const moving = ['base_turn', 'arm_lift'];
  for (const list of [workingJoints(part), placedJoints(part), jointsOpened(part), jointsNamed('everything', part), driversOf(part)]) assert.deepEqual(ids(list), moving);
  assert.deepEqual(jointsNamed('motor', part), []);
  assert.equal(howFarAsked('how far does the motor turn', part), null);
  const { moments } = roundOf(part);
  assert.ok(moments.every(({ values }) => values.motor_mount === 0));
  assert.ok(moments.some(({ values }) => values.arm_lift > 80));
  assert.equal(applyLine(part, { motion: { id: 'show', moves: [{ joint: 'motor_mount', to: 20 }] } }).kind, 'error');
});

test('fixed_joint_carries_a_hinge_of_its_own_further', () => {
  const part = partOf(block('base'), block('motor'), block('horn'), { joint: { ...base.joint, now: 90 } }, fixed('motor', 'base'),
    { joint: { id: 'horn_turn', group: 'horn', on: 'motor', axis: '+X', at: [20, 0, 0] } });
  const horn = placedJoints(part).find((j) => j.id === 'horn_turn');
  near(horn.at, [0, 20, 0]);
  near(horn.axis, [0, 1, 0]);
});

test('fixed_joint_that_makes_no_sense_is_refused_in_plain_words', () => {
  const part = robot();
  const refused = (joint) => {
    const res = applyLine(part, { joint });
    assert.equal(res.kind, 'error');
    return res.text;
  };
  assert.equal(refused({ id: 'm', type: 'fixed', group: 'cap' }), 'joint "m" needs "on": the name of the group that "cap" is fastened to');
  assert.match(refused({ id: 'm', type: 'fixed', group: 'cap', on: 'cap' }), /carry itself/);
  assert.match(refused({ id: 'base_turn', type: 'fixed', group: 'base', on: 'pad' }), /in a circle/);
  assert.match(refused({ id: 'm', type: 'glued', group: 'cap', on: 'arm' }), /unknown type "glued"/);
  assert.match(applyLine(part, { tie: { id: 't', joints: ['arm_lift', 'motor_mount'], ratio: 1 } }).text, /is fixed and does not move/);
});

test('fixed_joint_is_written_as_it_was_sent_and_scaling_leaves_it', () => {
  const part = robot();
  const written = () => asWritten(part.joints.find((j) => j.id === 'motor_mount'));
  assert.deepEqual(written(), fixed('motor', 'arm').joint);
  assert.equal(applyLine(part, { joint: written() }).changed, false);
  scaleWhole(part, 2);
  assert.deepEqual(written(), fixed('motor', 'arm').joint);
});

test('hinge_made_fixed_loses_its_moves_and_its_ratio', () => {
  const part = partOf(block('arm'), block('motor'), { joint: { ...base.joint, group: 'arm' } }, { joint: { id: 'motor_mount', group: 'motor', axis: '+Z', at: [0, 0, 0] } },
    { tie: { id: 'gears', joints: ['base_turn', 'motor_mount'], ratio: 2 } }, { motion: { id: 'show', moves: [{ joint: 'base_turn', to: 40 }, { joint: 'motor_mount', to: 20 }] } });
  applyLine(part, fixed('motor', 'arm'));
  assert.equal(part.ties, undefined);
  assert.deepEqual(part.motion.moves.map((m) => m.joint), ['base_turn']);
});

test('pin_in_a_fastened_piece_works_like_one_in_its_carrier', () => {
  const hinge = (group, at, more) => ({ joint: { id: group, group, axis: '-Y', at, min: -360, max: 360, now: 0, ...more } });
  const bars = (...lines) => partOf(...['crank', 'rod', 'rocker'].map(block), hinge('crank', [0, 0, 0]), hinge('rod', [0, 0, 20], { on: 'crank' }), hinge('rocker', [60, 0, 0]), ...lines);
  const pin = (group) => ({ tie: { id: 'pin', groups: ['rod', group], at: [60, 0, 40] } });
  const plain = bars(pin('rocker'));
  const lug = bars(block('lug'), fixed('lug', 'rocker'), pin('lug'));
  const turned = (part) => moveTied(part, 'crank', 30).values;
  const { lug_mount: still, ...others } = turned(lug);
  assert.equal(still, 0);
  assert.notEqual(others.rocker, 0);
  assert.deepEqual(others, turned(plain));
  assert.deepEqual(ids(driversOf(lug)), ids(driversOf(plain)));
  assert.deepEqual(linkageProblems(lug), linkageProblems(plain));
  lug.joints[0].now = 30;
  plain.joints[0].now = 30;
  const { lug_mount: _, ...pose } = poseOf(lug);
  assert.deepEqual(pose, poseOf(plain));
});
