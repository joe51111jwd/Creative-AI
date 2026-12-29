// "Move the gripper 50 mm down" finds where the joints of an arm go for that.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aimAsked, aimAt, aimed } from '../src/aim.js';
import { boxAfter, jointsOf, pointAt } from '../src/linkage.js';
import { applyLine, emptyPart, plainWords, stepsMoved } from '../src/model.js';
import { appWith } from './commands.js';

const block = (group) => ({ feature: { id: `${group}_body`, type: 'extrude', group, depth: 5, shape: { kind: 'rect', w: 10, h: 10 } } });
const hinge = (group, on, at, min, max, axis = '+Y', now = 0) => ({ joint: { id: `${group}_turn`, group, on, axis, at, min, max, now } });
const slide = (group, on, axis, min, max) => ({ joint: { id: `${group}_slide`, type: 'slide', group, on, axis, min, max, now: 0 } });
function partOf(...lines) {
  const part = { ...emptyPart(), name: 'Machine' };
  for (const line of lines) assert.notEqual(applyLine(part, line).kind, 'error', JSON.stringify(line));
  return part;
}
const blocks = (...groups) => groups.map(block);

// Straight up from the origin when both joints are at 0: two links of 100 with the gripper on the last one.
const upright = (now = 0, elbow = 0) => partOf(...blocks('upper', 'gripper'), hinge('upper', undefined, [0, 0, 0], -90, 90, '+Y', now), hinge('gripper', 'upper', [0, 0, 100], -120, 120, '+Y', elbow));
const TIP = [[-5, -5, 195], [5, 5, 205]];
// Two upright hinges and a spindle that goes up and down.
const scara = (elbow = 60) => partOf(...blocks('inner', 'outer', 'spindle'), hinge('inner', undefined, [0, 0, 0], -120, 120, '+Z'), hinge('outer', 'inner', [100, 0, 0], -140, 140, '+Z', elbow), slide('spindle', 'outer', '+Z', -60, 20));
const SPINDLE = [[175, -5, -20], [185, 5, 40]];
// A wrist that a belt keeps level, on two links that lie along X.
const level = () => partOf(...blocks('upper', 'fore', 'hand'), hinge('upper', undefined, [0, 0, 0], -80, 80), hinge('fore', 'upper', [100, 0, 0], -130, 130, '+Y', 30), hinge('hand', 'fore', [200, 0, 0], -30, 30, '+Y', -15),
  { tie: { id: 'belt', joints: ['fore_turn', 'hand_turn'], ratio: -0.5 } });
const HAND = [[200, -5, -5], [240, 5, 5]];

const pose = (part) => Object.fromEntries(part.joints.map((j) => [j.id, j.now]));
// The box as modelled, brought to where the joints stand, as the page does.
const boxNow = (part, group, box) => boxAfter([{ name: group, box }], jointsOf(part), Object.fromEntries(part.joints.map((j) => [j.id, 0])), pose(part), [group]);
const middle = (box) => box[0].map((v, k) => (v + box[1][k]) / 2);
const inLimits = (part, values) => part.joints.forEach((j) => assert.ok(values[j.id] >= j.min - 1e-5 && values[j.id] <= j.max + 1e-5, `${j.id} at ${values[j.id]}`));
const far = (a, b) => Math.hypot(...a.map((v, k) => v - b[k]));

// Moves the piece by a sentence, and checks what does not depend on it.
function move(part, box, words) {
  const asked = aimAsked(plainWords(words), part);
  assert.ok(asked, words);
  const from = middle(boxNow(part, asked.group, box));
  const goal = from.map((v, k) => v + asked.by[k]);
  const { values, said } = aimed(asked, part, boxNow(part, asked.group, box));
  if (values) inLimits(part, values);
  const { off } = aimAt(part, asked.group, from, goal);
  return { values, said, off, from, goal, asked };
}
// The same for a goal in reach. `box` is as modelled, with all joints at 0.
function arrives(part, box, words) {
  const { values, said, goal, asked } = move(part, box, words);
  const at = pointAt(jointsOf(part), values, asked.group, middle(box));
  assert.ok(far(at, goal) < 0.5, `${words}: ${at} is not ${goal}`);
  assert.match(said, / moved /);
  return values;
}

test('an upright arm with two hinges brings its end where it was asked', () => {
  for (const words of ['Move the gripper 50 mm down.', 'move the gripper down 50 mm', 'lower the gripper by 50 mm', 'lower the hand by 2 in']) arrives(upright(), TIP, words);
  const bent = upright(20, 60);
  for (const words of ['raise the gripper by 30 mm', 'move the gripper 30 mm to the left', 'move the claw 30 mm to the right']) arrives(bent, TIP, words);
});

test('it starts from where the joints stand and takes a small change', () => {
  const part = upright(20, 60);
  const values = arrives(part, TIP, 'move the gripper 1 mm down');
  for (const j of part.joints) assert.ok(Math.abs(values[j.id] - j.now) < 3, `${j.id} went to ${values[j.id]}`);
});

test('a SCARA arm goes up and down by its slide and sideways by its hinges', () => {
  const down = arrives(scara(), SPINDLE, 'move the spindle 50 mm down');
  assert.ok(Math.abs(down.spindle_slide + 50) < 0.5);
  assert.ok(Math.abs(down.inner_turn) < 0.5 && Math.abs(down.outer_turn - 60) < 0.5);
  for (const words of ['move the spindle 40 mm to the left', 'move the spindle 30 mm forward', 'move the spindle 30 mm back']) {
    assert.ok(Math.abs(arrives(scara(), SPINDLE, words).spindle_slide) < 0.5, words);
  }
});

test('forward is towards the one who looks at the front', () => {
  const by = (words) => aimAsked(plainWords(words), scara()).by;
  assert.deepEqual(by('move the spindle 30 mm forward'), [0, -30, 0]);
  assert.deepEqual(by('move the spindle 30 mm back'), [0, 30, 0]);
  assert.deepEqual(by('move the spindle 3 cm to the right'), [30, 0, 0]);
});

test('a tied joint keeps to its tie, and its limits hold the others too', () => {
  const kept = (values) => assert.ok(Math.abs(values.hand_turn + values.fore_turn / 2) < 0.01, JSON.stringify(values));
  for (const words of ['raise the hand by 50 mm', 'move the hand 8 mm to the left', 'lower the hand by 10 mm']) kept(arrives(level(), HAND, words));
  // The hand reaches its end at 30 degrees, so the forearm gets no further than 60.
  const { values, said, off } = move(level(), HAND, 'move the hand 200 mm to the left');
  kept(values);
  assert.ok(off > 1 && Math.abs(values.fore_turn) < 60.1);
  assert.match(said, /^The hand only gets [\d.]+ mm to the left/);
});

test('out of reach it goes to the nearest place, and says how far it got', () => {
  const mast = partOf(...blocks('mast', 'hook'), hinge('mast', undefined, [0, 0, 0], -90, 90, '+Z'), slide('hook', 'mast', '+Z', -32, 0));
  const down = move(mast, [[90, -5, -5], [110, 5, 5]], 'move the hook 50 mm down');
  assert.equal(down.said, 'The hook only gets 32 mm down.');
  assert.ok(Math.abs(down.off - 18) < 0.05, `${down.off}`);

  // As near as any pose on a fine grid.
  for (const [part, box, words] of [[upright(20, 60), TIP, 'move the gripper 300 mm to the right'], [upright(20, 60), TIP, 'lower the gripper by 400 mm'], [scara(), SPINDLE, 'move the spindle 250 mm to the left'], [scara(), SPINDLE, 'move the spindle 90 mm back']]) {
    const { off, goal, asked } = move(part, box, words);
    const joints = jointsOf(part);
    const grid = (left, values) => (left.length
      ? Math.min(...Array.from({ length: 61 }, (_, i) => grid(left.slice(1), { ...values, [left[0].id]: left[0].min + (i / 60) * (left[0].max - left[0].min) })))
      : far(pointAt(joints, values, asked.group, middle(box)), goal));
    const turning = part.joints.filter((j) => j.type !== 'slide');
    const best = grid(turning, pose(part));
    assert.ok(off <= best + 0.05, `${words}: ${off} mm off, and the grid finds ${best}`);
  }
});

test('nothing moves when it is as far as it goes already', () => {
  const { values, said } = move(upright(), TIP, 'raise the gripper by 50 mm');
  assert.equal(values, null);
  assert.equal(said, "The gripper can't get any further up from here.");
});

test('the gripper is the piece that carries the jaw when only the joint of the jaw is called so', () => {
  const part = partOf(...blocks('upper', 'fore', 'roll', 'jaw'), hinge('upper', undefined, [0, 0, 0], -90, 90), hinge('fore', 'upper', [0, 0, 100], -90, 90), hinge('roll', 'fore', [0, 0, 200], -90, 90, '+Z'),
    { joint: { ...hinge('jaw', 'roll', [5, 0, 200], 0, 35, '+Z').joint, id: 'gripper' } });
  for (const words of ['move the gripper 50 mm down', 'raise the hand by 50 mm']) assert.equal(aimAsked(words, part)?.group, 'roll', words);
});

test('what is no distance, or for a piece on fewer than two joints, is left alone', () => {
  for (const words of ['raise the gripper 20 degrees', 'move the gripper 50 down', 'move the gripper down', 'move the upper 50 mm down', 'move the lid 5 mm up', 'the gripper should be 5 mm higher', 'move the gripper 50 mm down and 20 mm to the left']) {
    assert.equal(aimAsked(plainWords(words), upright()), null, words);
  }
  const box = partOf(...blocks('lid'), hinge('lid', undefined, [0, 0, 0], 0, 90));
  assert.equal(aimAsked('move the lid 5 mm up', box), null);
  assert.equal(stepsMoved('move the lid 5 mm up', box), null);
  assert.equal(appWith({ part: box, pieces: 2 }).runs('move the lid 5 mm up'), false, 'Claude gets it, as before');
});

test('the page takes the sentence, also before another one', () => {
  const { runs, splits } = appWith({ part: upright(), pieces: 3 });
  for (const words of ['Move the gripper 50 mm down.', 'raise the gripper by 50 mm', 'please move the gripper 30 mm to the left']) assert.equal(runs(words), 'aimPiece', words);
  assert.deepEqual(splits('Move the gripper 50 mm down and show me the back'), ['move the gripper 50 mm down', 'show me the back']);
  assert.notEqual(runs('raise the gripper 20 degrees'), 'aimPiece');
});
