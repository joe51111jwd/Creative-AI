// "How far can it reach" is answered from the joints of the part and the box of its last piece.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { minus, now } from '../scripts/stopwatch.mjs';
import { applyLine, emptyPart, plainWords } from '../src/model.js';
import { reachAsked, reachOf, reachSaid } from '../src/reach.js';

const block = (group) => ({ feature: { id: `${group}_body`, type: 'extrude', group, depth: 5, shape: { kind: 'rect', w: 10, h: 10 } } });
const hinge = (group, on, at, min, max, axis = '-Y') => ({ joint: { id: `${group}_turn`, group, on, axis, at, min, max, now: Math.max(min, 0) } });
const slide = (group, on, axis, max) => ({ joint: { id: `${group}_slide`, type: 'slide', group, on, axis, min: 0, max, now: 0 } });
const fixed = (group, on) => ({ joint: { id: `${group}_mount`, type: 'fixed', group, on } });
function partOf(...lines) {
  const part = { ...emptyPart(), name: 'Robot arm' };
  for (const line of lines) assert.notEqual(applyLine(part, line).kind, 'error', JSON.stringify(line));
  return part;
}
const near = (a, b, off = 0.05) => assert.ok(Math.abs(a - b) < off, `${a} is not ${b}`);
const ask = (part, words = 'how far can it reach') => reachAsked(plainWords(words), part);
const quickly = (work) => {
  // Processor time and the best of a few, as other work keeps this Mac busy.
  const all = [1, 2, 3].map(() => {
    const start = now();
    return { out: work(), took: minus(now(), start).processor };
  });
  const took = Math.min(...all.map((one) => one.took));
  assert.ok(took < 100, `took ${took} ms of processor time`);
  return all[0].out;
};
const reach = (part, boxes, words) => quickly(() => reachOf(ask(part, words), boxes)).far;

// Two links of 100 on a base that turns, with a tip that goes on for 30 from the wrist.
const arm = (elbow = [-150, 150], ...more) => partOf(...['base', 'upper_arm', 'forearm', 'gripper'].map(block), hinge('base', undefined, [0, 0, 0], -180, 180, '+Z'),
  hinge('upper_arm', 'base', [0, 0, 0], 0, 180), hinge('forearm', 'upper_arm', [100, 0, 0], ...elbow), hinge('gripper', 'forearm', [200, 0, 0], -90, 90), ...more);
const BOXES = { base: [[-30, -30, -20], [30, 30, 0]], upper_arm: [[0, 0, 0], [100, 0, 0]], forearm: [[100, 0, 0], [200, 0, 0]], gripper: [[200, 0, 0], [230, 0, 0]] };

test('a free arm reaches the length of its links and the rest of its tip', () => {
  near(reach(arm(), BOXES), 230);
  near(reach(arm(), BOXES, 'how far does the forearm reach'), 200);
  assert.equal(reachSaid(ask(arm()), BOXES, 'mm'), 'The gripper reaches 230 mm from the middle of the base.');
  assert.equal(reachSaid(ask(arm()), BOXES, 'in'), 'The gripper reaches 9.055 in from the middle of the base.');
});

test('an elbow that cannot straighten gives the shorter number', () => {
  const part = partOf(...['upper_arm', 'forearm'].map(block), hinge('upper_arm', undefined, [0, 0, 0], -90, 90), hinge('forearm', 'upper_arm', [100, 0, 0], 60, 150));
  near(reach(part, BOXES), 100 * Math.sqrt(3)); // two sides of 100 with 120 degrees between them
  assert.equal(reachSaid(ask(part), BOXES, 'mm'), 'The forearm reaches 173.2 mm from where the upper arm turns.');
});

test('a shoulder that cannot come down counts only what lies away from an upright axis', () => {
  const part = partOf(...['base', 'boom'].map(block), hinge('base', undefined, [0, 0, 0], -180, 180, '+Z'), hinge('boom', 'base', [0, 0, 0], 60, 90));
  near(reach(part, { base: BOXES.base, boom: [[0, 0, 0], [200, 0, 0]] }), 100);
});

test('a slide on the way reaches as far as it goes', () => {
  const part = partOf(...['mast', 'jib', 'trolley'].map(block), hinge('mast', undefined, [0, 0, 0], -180, 180, '+Z'), fixed('jib', 'mast'), slide('trolley', 'jib', '+X', 150));
  near(reach(part, { trolley: [[40, 0, 0], [50, 0, 0]] }), 200);
});

test('a joint that a tie moves follows, however far its own limits go', () => {
  const part = arm([-180, 180], { tie: { id: 'belt', joints: ['upper_arm_turn', 'forearm_turn'], ratio: 1 } });
  part.joints.find((j) => j.id === 'upper_arm_turn').min = 60;
  part.joints.find((j) => j.id === 'upper_arm_turn').max = 90;
  // The forearm is bent as far as the upper arm is lifted, so at 60 and 120 degrees it goes straight back up to the axis.
  const best = Math.max(...Array.from({ length: 301 }, (_, i) => ((60 + i / 10) * Math.PI) / 180).map((a) => Math.abs(100 * Math.cos(a) + 100 * Math.cos(2 * a))));
  near(reach(part, BOXES, 'how far does the forearm reach'), best);
});

test('pieces tied into a loop by pins reach what the loop allows', () => {
  const lamp = JSON.parse(readFileSync(new URL('./linkages/lamp.json', import.meta.url), 'utf8'));
  const part = lamp.part ?? lamp;
  const { bar_len: { value: bar } } = part.params;
  const elbow = [-bar / 2, bar * 0.866]; // from the lower hinge, in y and z
  const [y, z] = [-40, 25]; // a spot on the head, from its elbow
  const spot = [0, 50 + elbow[0] + y, 35 + elbow[1] + z];
  // The two bars keep the head upright, so the spot stays as far from the elbow in y and in z.
  const best = Math.max(...Array.from({ length: 6301 }, (_, i) => ((i / 100 - 8) * Math.PI) / 180)
    .map((a) => Math.hypot(elbow[0] * Math.cos(a) - elbow[1] * Math.sin(a) + y, elbow[0] * Math.sin(a) + elbow[1] * Math.cos(a) + z)));
  near(reach(part, { head: [spot, spot] }, 'how far does the head reach'), best);
});

test('the fingers of a gripper count as one with it, and a piece fastened to the last one goes along', () => {
  const fingers = ['left_finger', 'right_finger'];
  const part = arm(undefined, ...fingers.map(block), slide('left_finger', 'gripper', '+Y', 10), slide('right_finger', 'gripper', '-Y', 10));
  const boxes = { ...BOXES, left_finger: [[230, 0, 0], [270, 0, 0]], right_finger: [[230, 0, 0], [270, 0, 0]] };
  for (const words of ['how far can it reach', 'how far does the gripper reach', "what is the robot arm's reach"]) near(reach(part, boxes, words), Math.hypot(270, 10));
  assert.match(reachSaid(ask(part), boxes, 'mm'), /^The gripper reaches 270.2 mm/);
  const penned = arm(undefined, block('pen'), fixed('pen', 'gripper'));
  assert.equal(reachSaid(ask(penned), { ...BOXES, pen: [[230, 0, 0], [290, 0, 0]] }, 'mm'), 'The pen reaches 290 mm from the middle of the base.');
});

test('an arm of many joints is still quick', () => {
  const names = Array.from({ length: 9 }, (_, i) => `link_${'abcdefghi'[i]}`);
  const part = partOf(...names.map(block), ...names.map((name, i) => hinge(name, names[i - 1], [i * 50, 0, 0], -100, 100, i % 2 ? '-Y' : '+Z')));
  near(reach(part, { link_i: [[400, 0, 0], [450, 0, 0]] }), 450, 1);
});

test('without a clear chain of joints, or for other words, Claude answers', () => {
  const twoArms = partOf(...['left_arm', 'right_arm'].map(block), hinge('left_arm', undefined, [-50, 0, 0], -90, 90), hinge('right_arm', undefined, [50, 0, 0], -90, 90));
  assert.equal(ask(twoArms), null);
  assert.deepEqual(ask(twoArms, 'how far does the left arm reach').groups, ['left_arm']);
  assert.equal(ask(partOf(block('box'))), null);
  assert.equal(ask(partOf(block('drawer'), slide('drawer', undefined, '-Y', 50))), null);
  for (const words of ['how far does the wheel reach', 'can it reach the shelf', 'how far can it reach the shelf', 'how far does it reach at the moment', 'make it reach further', 'how far does it go']) assert.equal(ask(arm(), words), null, words);
  for (const words of ['How far can the arm reach?', 'what is its reach', "what's the maximum reach", 'what is the reach of the gripper', 'how far can it reach from the base', 'How far out can it reach in inches?']) assert.deepEqual(ask(arm(), words)?.groups, ['gripper'], words);
});
