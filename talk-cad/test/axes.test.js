// "How many axes does it have" and "which pieces can move": what moves by itself and what a tie takes along.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyLine, clone, emptyPart, movingAsked, movingSaid, plainWords } from '../src/model.js';

const step = (group, id = `${group}_body`) => ({ feature: { id, ...(group && { group }), type: 'cylinder', d: 5, h: 5 } });
const hinge = (group, more) => ({ joint: { id: `${group}_joint`, group, axis: '+Y', at: [0, 0, 0], min: -90, max: 90, ...more } });
const tie = (from, to) => ({ tie: { id: `${from}_${to}`, joints: [`${from}_joint`, `${to}_joint`], ratio: -1 } });
function partOf(groups, ...more) {
  const part = { ...emptyPart(), name: 'Desk robot' };
  for (const line of [step('', 'base'), ...groups.map((group) => step(group)), ...groups.map((group) => hinge(group)), ...more]) assert.notEqual(applyLine(part, line).kind, 'error', JSON.stringify(line));
  return part;
}
// What the page answers, or null when the words go to Claude. The part stays as it was.
const answers = (part) => (words) => {
  const before = clone(part);
  const asked = movingAsked(plainWords(words), part);
  const said = asked && movingSaid(asked, part);
  assert.deepEqual(part, before, words);
  return said;
};

const ARM = ['shoulder', 'upper_arm', 'forearm', 'wrist', 'gripper'];
const NAMES = 'shoulder, upper arm, forearm, wrist and gripper';
const AXES = ['How many axes does it have?', 'how many axes are there', 'how many axes does the arm have right now', 'how many axes does the desk robot have', 'how many axes has it got'];
const FREEDOMS = ['how many degrees of freedom does it have', 'how many degrees of freedom are there'];
const PIECES = ['How many joints are there?', 'how many joints does it have', 'how many moving pieces does it have', 'how many moving parts are there', 'Which pieces can move?', 'what parts can move', 'how many pieces move'];

test('without a joint nothing moves yet', () => {
  const said = answers(partOf([]));
  for (const words of [...AXES, ...FREEDOMS, ...PIECES]) assert.equal(said(words), 'Nothing moves yet.', words);
});

test('several joints are counted and named', () => {
  const said = answers(partOf(ARM));
  for (const words of AXES) assert.equal(said(words), `It has five axes: ${NAMES}.`, words);
  for (const words of FREEDOMS) assert.equal(said(words), `It has five degrees of freedom: ${NAMES}.`, words);
  for (const words of PIECES) assert.equal(said(words), `Five pieces can move: ${NAMES}.`, words);
});

test('one joint, and more than have a word', () => {
  const one = answers(partOf(['lid']));
  assert.equal(one('how many axes does it have'), 'It has one axis: lid.');
  assert.equal(one('how many degrees of freedom does it have'), 'It has one degree of freedom: lid.');
  assert.equal(one('how many joints are there'), 'One piece can move: lid.');
  assert.match(answers(partOf(Array.from({ length: 13 }, (_, i) => `key_${i}`)))('which pieces can move'), /^13 pieces can move: key 0, .* and key 12\.$/);
});

test('what a tie takes along is no axis', () => {
  const two = answers(partOf(['wrist', 'left_finger', 'right_finger'], tie('left_finger', 'right_finger')));
  assert.equal(two('how many joints are there'), 'Three pieces can move: wrist, left finger and right finger. Two move by themselves and one is taken along.');
  assert.equal(two('how many axes does it have'), 'It has two axes: wrist and left finger. One more piece is taken along: right finger.');
  const three = answers(partOf(['crank', 'left_flap', 'right_flap'], tie('crank', 'left_flap'), tie('crank', 'right_flap')));
  assert.equal(three('which pieces can move'), 'Three pieces can move: crank, left flap and right flap. One moves by itself and two are taken along.');
  assert.equal(three('how many degrees of freedom does it have'), 'It has one degree of freedom: crank. Two more pieces are taken along: left flap and right flap.');
});

test('a piece that is only fastened to a moving one is not counted', () => {
  const part = partOf(['arm'], step('motor'), { joint: { id: 'mount', type: 'fixed', group: 'motor', on: 'arm' } });
  assert.equal(answers(part)('which pieces can move'), 'One piece can move: arm.');
});

test('what is not clear goes to Claude', () => {
  const said = answers(partOf(ARM));
  for (const words of ['how many axes does it have and add one more', 'how many axes does it need', 'how many joints does the gripper have', 'how many axes should it have', 'how many pieces are there', 'it has five axes', 'which pieces can move faster', 'make it five axes']) assert.equal(said(words), null, words);
});

test('a size or step with that name goes to Claude', () => {
  const sized = (label) => ({ ...partOf(ARM), params: { n: { value: 4, label, source: 'said' } } });
  for (const label of ['Joints', 'Number of joints', 'Joint count']) assert.equal(answers(sized(label))('how many joints are there'), null, label);
  assert.equal(answers(sized('Number of joints'))('which pieces can move'), `Five pieces can move: ${NAMES}.`);
  for (const id of ['joint', 'joint_2']) assert.equal(answers(partOf(ARM, step('', id)))('how many joints are there'), null, id);
  assert.equal(answers(partOf(['arm', 'claw']))('how many joints does the arm have'), null, 'the arm is one piece here');
});

test('the axes of a ball joint are left to Claude, as only its last one is on a piece', () => {
  const said = answers(partOf([], step('rod'), hinge('swivel'), hinge('rod', { on: 'swivel', axis: '+X' })));
  for (const words of ['how many axes does it have', 'how many joints are there']) assert.equal(said(words), null, words);
  assert.equal(said('which pieces can move'), 'One piece can move: rod.');
});
