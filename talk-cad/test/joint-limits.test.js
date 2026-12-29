// "What are the joint limits" and "where are the joints now": all joints that move by themselves in one answer, without waiting for Claude.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyLine, clone, eachJointAsked, eachJointSaid, emptyPart, plainWords } from '../src/model.js';
import { appWith } from './commands.js';

const step = (group, id = `${group}_body`) => ({ feature: { id, ...(group && { group }), type: 'cylinder', d: 5, h: 5 } });
const joint = (group, min, max, now, more) => ({ joint: { id: `${group}_joint`, group, axis: '+Y', at: [0, 0, 0], min, max, now, ...more } });
function partOf(joints, ...more) {
  const part = { ...emptyPart(), name: 'Machine' };
  for (const line of [step('', 'frame'), ...joints.map((j) => step(j.joint.group)), ...joints, ...more]) assert.notEqual(applyLine(part, line).kind, 'error', JSON.stringify(line));
  return part;
}
// What the page answers, or null when the words go to Claude. The part stays as it was.
const answers = (part, unit = 'mm') => (words) => {
  const before = clone(part);
  const asked = eachJointAsked(plainWords(words), part);
  const said = asked && eachJointSaid(asked, part, unit);
  assert.deepEqual(part, before, words);
  return said;
};

const ENDS = ['What are the joint limits?', 'what are the limits of the joints', 'how far does each joint go', 'how far do the joints turn', 'how far can all the joints move', 'what is the range of each joint'];
const PLACES = ['what are the angles of the joints', 'Where are the joints now?', 'where are the joints right now', 'what are the joint angles', 'what angles are the joints at'];
const ARM = partOf([joint('base', -90, 90, 20), joint('shoulder', -45, 60, -12.34), joint('upper_arm', 0, 110, 1)]);
const DRAWER = partOf([joint('drawer', 0, 127, 25.4, { type: 'slide', axis: '-Y' }), joint('lid', 0, 110, 45)]);
const CRANK = partOf([joint('crank', 0, 360, 30), joint('piston', -500, 500, 0, { type: 'slide', axis: '+X' })], { tie: { id: 'drive', joints: ['crank_joint', 'piston_joint'], ratio: 0.1 } });

test('an arm tells both ends or the place of every joint', () => {
  for (const words of ENDS) assert.equal(answers(ARM)(words), 'Base from -90 to 90 degrees, shoulder from -45 to 60 degrees, upper arm from 0 to 110 degrees.', words);
  for (const words of PLACES) assert.equal(answers(ARM)(words), 'Base at 20 degrees, shoulder at -12.3 degrees, upper arm at 1 degree.', words);
});

test('a slide is told in the unit on screen', () => {
  for (const [unit, ends, place] of [['mm', '0 mm to 127 mm', '25.4 mm'], ['in', '0 in to 5 in', '1 in']]) {
    for (const words of ENDS) assert.equal(answers(DRAWER, unit)(words), `Drawer from ${ends}, lid from 0 to 110 degrees.`, words);
    for (const words of PLACES) assert.equal(answers(DRAWER, unit)(words), `Drawer at ${place}, lid at 45 degrees.`, words);
  }
});

test('a piece that a tie takes along is left out, and a full turn has no ends', () => {
  for (const words of ENDS) assert.equal(answers(CRANK)(words), 'Crank all the way round.', words);
  for (const words of PLACES) assert.equal(answers(CRANK)(words), 'Crank at 30 degrees.', words);
});

test('at most eight are named', () => {
  const keys = (count) => answers(partOf(Array.from({ length: count }, (_, i) => joint(`key_${i}`, 0, 10, 0))));
  assert.match(keys(8)(ENDS[0]), /, key 7 from 0 to 10 degrees\.$/);
  assert.match(keys(11)(ENDS[0]), /, key 7 from 0 to 10 degrees, and 3 more\.$/);
  assert.match(keys(9)(PLACES[0]), /, key 7 at 0 degrees, and 1 more\.$/);
});

test('without joints, with such a name on a size or step, and for other sentences there is no answer', () => {
  const sized = (label) => ({ ...ARM, params: { n: { value: 4, label, source: 'said' } } });
  const named = (id) => partOf([joint('base', -90, 90, 0)], step('', id));
  const ball = partOf([joint('rod', -20, 20, 0, { on: 'swivel' })], joint('swivel', -20, 20, 0));
  for (const words of [...ENDS, ...PLACES]) {
    for (const part of [emptyPart(), partOf([]), ...['Joint limits', 'Joint 2 limit', 'Angle of the joints'].map(sized), ...['joints', 'joint_2'].map(named), ball]) assert.equal(answers(part)(words), null, words);
    assert.notEqual(answers(sized('Elbow joint width'))(words), null, words);
  }
  for (const words of ['what are the joint limits and make them wider', 'how far should the joints go', 'where are the joints weak', 'what are the limits', 'set the joint limits to 90 degrees', 'how far does the shoulder joint go']) assert.equal(answers(ARM)(words), null, words);
});

test('the page takes these sentences, also on the example, and lists one when two joints move by themselves', () => {
  const app = (part, more) => appWith({ part, pieces: 3, ...more });
  for (const part of [ARM, DRAWER, CRANK]) for (const words of [...ENDS, ...PLACES]) for (const example of [false, true]) assert.equal(app(part, { example }).runs(words), 'sayEachJoint', words);
  const lists = (part) => app(part).listed.some(({ examples }) => examples.includes('what are the joint limits'));
  assert.deepEqual([ARM, DRAWER, CRANK, partOf([])].map(lists), [true, true, false, false]);
  assert.equal(app(partOf([])).runs(ENDS[0]), false);
});
