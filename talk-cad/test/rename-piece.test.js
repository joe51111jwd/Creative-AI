// "Rename the lid to cover": one piece gets another name wherever the part names it.
import assert from 'node:assert/strict';
import { applyLine, clone, emptyPart, groupsIn, jointsNamed, nameGiven, pieceRenamed, renameGroup, stepsNamed } from '../src/model.js';
import { loadKernel } from './load-kernel.js';
import { test } from './part.js';

const box = (id, w, h, depth, more) => ({ feature: { id, type: 'extrude', depth, shape: { kind: 'rect', w, h }, ...more } });
const hinge = (id, group, more) => ({ joint: { id, group, axis: '+X', at: [0, 20, 20], min: 0, max: 90, now: 0, ...more } });
const partOf = (...lines) => {
  const part = { ...emptyPart(), name: 'Tool box' };
  for (const line of lines) assert.notEqual(applyLine(part, line).kind, 'error', JSON.stringify(line));
  return part;
};
// The lid is named by its joint and a joint on it, a tie, a copy, a pocket and a spring, and is also the id of a size, a step and a joint.
const CASE = partOf(
  { param: 'lid', value: 4, label: 'Lid' },
  box('body', 60, 40, 20),
  box('lid', 50, 30, 'lid', { group: 'lid', at: [0, 0, 18] }),
  { feature: { id: 'room', type: 'pocket', for: 'lid', gap: 0.5 } },
  { feature: { id: 'twin', type: 'copy', group: 'spare', of: 'lid', move: [100, 0, 0] } },
  { feature: { id: 'coil', type: 'spring', group: 'knob', to: 'lid', axis: '+Z', at: [0, 0, 40], d: 6, wire: 0.8, h: 12, turns: 5 } },
  box('grip', 8, 8, 5, { group: 'knob', at: [0, 0, 52] }),
  box('latch_body', 5, 5, 5, { group: 'latch', at: [0, -40, 0] }),
  hinge('lid', 'lid'),
  hinge('latch_turn', 'latch', { on: 'lid' }),
  hinge('knob_turn', 'knob'),
  { tie: { id: 'pin', groups: ['knob', 'lid'], at: [0, 0, 30], along: '+Y' } },
);
const things = (part) => [...part.features, ...part.joints, ...part.ties];

test('the new name stands wherever the old one did, and nothing else changes', () => {
  const before = clone(CASE);
  const { group, name, taken } = pieceRenamed('Rename the lid to cover.', CASE);
  assert.deepEqual([group, name, taken], ['lid', 'cover', false]);
  const after = renameGroup(CASE, group, name);
  assert.deepEqual(CASE, before, 'the part it was given stays');
  assert.equal(things(after).flatMap(groupsIn).includes('lid'), false);
  assert.deepEqual(things(after).map(groupsIn), things(before).map((v) => groupsIn(v).map((g) => (g === 'lid' ? 'cover' : g))));
  assert.deepEqual(things(after).map(({ id }) => id), things(before).map(({ id }) => id));
  assert.deepEqual([after.params, after.features[1].depth], [before.params, 'lid']);
  assert.deepEqual(jointsNamed('cover', after).map(({ id }) => id), ['lid'], '"open the cover" moves it');
  assert.deepEqual(stepsNamed('cover', after).map(({ id }) => id), ['lid']);
  assert.deepEqual(renameGroup(after, 'cover', 'lid'), before);
  assert.deepEqual(renameGroup({ features: [] }, 'lid', 'cover'), { features: [] }, 'a part from before there were joints');
});

test('the part builds to the same', async () => {
  const kernel = await loadKernel();
  const [was, is] = [CASE, renameGroup(CASE, 'lid', 'cover')].map((part) => kernel.build(part));
  assert.ok(was.volume > 0);
  assert.ok(Math.abs(is.volume - was.volume) < 1e-6 * was.volume);
  assert.deepEqual(is.problems.map((p) => p.text), was.problems.map((p) => p.text.replaceAll('"lid"', '"cover"')));
});

const ARM = partOf(box('base', 40, 40, 5), box('upper', 5, 5, 50, { group: 'upper_arm' }), box('fore', 5, 5, 50, { group: 'forearm' }), box('hand', 9, 9, 9, { group: 'left_grip' }), box('thumb', 9, 9, 9, { group: 'right_grip', off: true }), box('servo', 9, 9, 9, { group: 'elbow_motor' }), hinge('elbow', 'forearm'));

test('each way to say it gives the group and its new name', () => {
  const cases = {
    'rename the upper arm to boom': ['upper_arm', 'boom'], 'Okay, can you rename the arm to Boom, please?': ['upper_arm', 'boom'], 'call the upper arm the boom': ['upper_arm', 'boom'],
    'change the name of the forearm to dipper stick': ['forearm', 'dipper_stick'], 'rename forearm to the J-hook': ['forearm', 'j_hook'], 'rename the hand to étau': ['left_grip', 'etau'],
    'rename the right grip to thumb': ['right_grip', 'thumb'],
  };
  for (const [said, [group, name]] of Object.entries(cases)) assert.deepEqual(pieceRenamed(said, ARM), { group, name, taken: false }, said);
});

test('a name that another piece has is taken', () => {
  for (const name of ['forearm', 'Left grip', 'right grip', 'base', 'body']) assert.equal(pieceRenamed(`rename the upper arm to ${name}`, ARM)?.taken, true, name);
});

test('what does not clearly give one piece a name goes to Claude', () => {
  for (const said of [
    'rename the grip to claw', 'rename the elbow to boom', 'rename the base to foot', 'rename the wheel to boom', 'rename the upper arm', 'rename the upper arm to upper arm',
    'rename the upper arm to boom and make it longer', 'rename the upper arm to something shorter', 'rename the upper arm to 5 mm', 'rename the upper arm to 2nd', 'rename the upper arm to cover the hole',
    'call the upper arm done', 'call the upper arm the same as before', 'call the upper arm the other one', "don't rename the upper arm to boom", 'rename it to phone stand', '',
  ]) assert.equal(pieceRenamed(said, ARM), null, said);
  assert.equal(nameGiven('rename it to phone stand'), 'Phone stand');
});
