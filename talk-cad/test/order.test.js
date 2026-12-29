import test from 'node:test';
import assert from 'node:assert/strict';
import { applyLine, clone, emptyPart } from '../src/model.js';
import { changesLater, isOfLater, judgeOrder, newOrder, noteOrder, sortSteps } from '../src/order.js';

const step = (id, depth, more) => ({ feature: { id, type: 'extrude', at: [0, 0, 0], depth, shape: { kind: 'rect', w: 40, h: 20 }, ...more } });
const joint = (id, group, max = 90) => ({ joint: { id, group, axis: 'X', at: [0, 0, 0], min: 0, max, now: 0 } });
const size = (value, param = 'w') => ({ param, value, source: 'said' });
const motion = (id, joint, to) => ({ motion: { id, moves: [{ joint, to }] } });

function start(...lines) {
  const part = emptyPart();
  for (const line of lines) assert.ok(applyLine(part, line).changed, JSON.stringify(line));
  return part;
}

// Puts the answers onto a copy of the part in this order, each as [sentence, ...lines]. Tells what stayed out.
function play(from, ...answers) {
  const part = clone(from);
  const order = newOrder();
  const out = [];
  for (const [sentence, ...lines] of answers) {
    for (const line of lines) {
      const { goesIn, replaces, changes } = judgeOrder(order, line, sentence, part);
      if (!goesIn) {
        out.push(line);
        continue;
      }
      if (replaces) applyLine(part, { remove: replaces });
      const res = applyLine(part, line);
      assert.notEqual(res.kind, 'error', res.text);
      noteOrder(order, changes, sentence);
    }
  }
  return { part, out };
}

const hinged = () => start(step('base', 5), step('lid', 4, { group: 'lid' }), step('arm', 4, { group: 'arm' }), joint('arm_hinge', 'arm'));

test('two answers in both orders leave what the later sentence made', () => {
  const from = start(size(40), step('base', 5), step('lid', 4, { group: 'lid' }), joint('lid_hinge', 'lid'), step('arm', 4, { group: 'arm' }), joint('arm_hinge', 'arm'));
  const tie = (ratio) => ({ tie: { id: 'gears', joints: ['lid_hinge', 'arm_hinge'], ratio } });
  const early = [1, size(50), step('base', 6), joint('lid_hinge', 'lid', 100), tie(1), motion('open', 'lid_hinge', 30), { rename: 'Box' }];
  const late = [2, size(60), step('base', 7), joint('lid_hinge', 'lid', 110), tie(2), motion('unpack', 'lid_hinge', 60), { rename: 'Case' }];
  const inOrder = play(from, early, late);
  const turned = play(from, late, early);
  assert.deepEqual(turned.part, inOrder.part);
  assert.deepEqual([inOrder.out, turned.out], [[], early.slice(1)]);
  const { params, features, joints, ties, motion: moves, name } = turned.part;
  assert.deepEqual([params.w.value, features[0].depth, joints[0].max, ties[0].ratio, moves.id, name], [60, 7, 110, 2, 'unpack', 'Case']);
});

test('an older answer still changes what no later sentence has touched', () => {
  const from = start(size(40), step('base', 5), step('top', 5));
  const { part, out } = play(from, [2, step('base', 7)], [1, size(50)], [3, size(60)], [2, step('top', 8), step('new', 3)], [1, { say: 'Done.' }, { note: 'It is steel.' }]);
  assert.deepEqual(out, []);
  assert.deepEqual([part.params.w.value, ...part.features.map((f) => f.depth)], [60, 7, 8, 3]);
});

test('two joints with different ids for one lid leave the one of the later sentence', () => {
  const [early, late] = [[1, joint('lid_hinge', 'lid', 100)], [2, joint('lid_turn', 'lid', 110)]];
  for (const answers of [[early, late], [late, early]]) {
    const { part } = play(hinged(), ...answers);
    assert.deepEqual(part.joints.filter((j) => j.group === 'lid').map((j) => [j.id, j.max]), [['lid_turn', 110]]);
  }
  const part = start(step('lid', 4, { group: 'lid' }), joint('lid_hinge', 'lid'));
  assert.equal(judgeOrder(newOrder(), joint('lid_turn', 'lid'), 1, part).replaces, 'lid_hinge');
  assert.equal(judgeOrder(newOrder(), joint('lid_hinge', 'lid', 45), 1, part).replaces, null);
  const old = motion('open', 'lid_hinge', 30);
  assert.deepEqual(play(part, [2, joint('lid_turn', 'lid')], [1, old]).out, [old], 'it moves the joint that was replaced');
});

test('what a later sentence removed does not come back through an older answer', () => {
  const removed = play(hinged(), [2, { remove: 'base' }, { remove: 'arm_hinge' }], [1, step('base', 9), joint('arm_hinge', 'arm'), joint('arm_turn', 'arm')]);
  assert.deepEqual(removed.part.features.map((f) => f.id), ['lid', 'arm']);
  assert.deepEqual(removed.part.joints, []);
  assert.deepEqual(play(hinged(), [2, { remove: 'base' }], [3, step('base', 9)]).out, [], 'a still later sentence may bring it back');
  assert.equal(play(hinged(), [2, { remove: 'peg' }], [1, step('peg', 9)]).out.length, 1, 'it was not there yet');
});

test('an older removal leaves alone what a later sentence changed, and anything else of that name', () => {
  const from = start(step('lid', 4, { group: 'lid' }), step('knob', 2, { group: 'lid' }), joint('lid', 'lid'));
  assert.equal(play(from, [2, step('lid', 6)], [1, { remove: 'lid' }]).part.features.length, 2);
  assert.equal(play(from, [2, { remove: 'lid' }], [1, { remove: 'lid' }]).part.joints.length, 1);
});

test('a line stays out when it needs what a later sentence removed', () => {
  const from = start(size(3, 'd'), step('base', 5), step('lid', 4, { group: 'lid' }), step('knob', 4, { group: 'lid' }), step('arm', 4, { group: 'arm' }), joint('arm_hinge', 'arm'));
  const needing = [
    step('rib', 2, { group: 'lid' }), joint('lid_hinge', 'lid'), { tie: { id: 'pin', groups: ['arm', 'lid'], at: [0, 0, 0] } },
    { feature: { id: 'twin', type: 'copy', of: 'lid', group: 'twin', mirror: 'X' } }, step('around', 2, { outside: 'base' }), step('peg', 'd*2'),
  ];
  const gone = [2, { remove: 'lid' }, { remove: 'knob' }, { remove: 'base' }, { remove: 'd' }];
  assert.deepEqual(play(from, gone, [1, ...needing]).out, needing);
  assert.deepEqual(play(from, [2, { remove: 'lid' }], [1, needing[0], needing[1]]).out, [], 'the piece still has its knob');
  assert.deepEqual(play(from, [...gone, step('new_lid', 4, { group: 'lid' })], [1, needing[0], needing[1]]).out, [], 'they have made another');
});

test('lines of the same sentence never block each other', () => {
  const lines = [size(50), size(55), { remove: 'lid' }, step('lid', 6, { group: 'lid' }), joint('lid_hinge', 'lid'), joint('lid_turn', 'lid')];
  const { part, out } = play(hinged(), [1, ...lines]);
  assert.deepEqual(out, []);
  assert.deepEqual([part.params.w.value, part.features.at(-1).depth, part.joints.map((j) => j.id)], [55, 6, ['arm_hinge', 'lid_turn']]);
});

test('a line that did not go onto the part does not hold back an older one', () => {
  const part = hinged();
  const order = newOrder();
  assert.ok(judgeOrder(order, step('base', 9), 2, part).goesIn);
  assert.ok(judgeOrder(order, step('base', 7), 1, part).goesIn);
});

test('a repair leaves alone what a later sentence changed, unless it mends the answer to that one too', () => {
  const part = hinged();
  const order = newOrder();
  const lines = [[1, step('peg', 0)], [1, step('lid', 5, { group: 'lid' })], [2, step('base', 7)], [2, size(60)], [2, joint('lid', 'lid')], [3, step('knob', 0)]];
  for (const [sentence, line] of lines) {
    noteOrder(order, judgeOrder(order, line, sentence, part).changes, sentence);
    applyLine(part, line);
  }
  const theirs = (mends) => [step('peg', 4), step('new', 4), size(5, 'd'), step('base', 9), size(50), { remove: 'base' }, joint('lid_turn', 'lid'), step('knob', 2)].map((line) => {
    const left = changesLater(order, line, 1, mends);
    assert.equal(judgeOrder(order, line, 1, part, mends).goesIn, !left);
    return left;
  });
  assert.deepEqual(theirs(new Set()), [false, false, false, true, true, true, true, true]);
  assert.deepEqual(theirs(new Set([2])), [false, false, false, false, false, false, false, true]);
  const problemsOfLater = (mends) => ['peg', 'arm', 'base', 'lid', 'knob'].filter((id) => isOfLater(order, id, 1, mends));
  assert.deepEqual(problemsOfLater(new Set()), ['base', 'knob'], 'the step "lid" is its own, though the joint of that name is not');
  assert.deepEqual(problemsOfLater(new Set([2])), ['knob']);
});

// Undo steps as the app keeps them: the part from before each change, and the part after the last.
function stepsFrom(from, ...changes) {
  const now = clone(from);
  const steps = changes.map(([sentence, ...lines]) => {
    const part = clone(now);
    for (const line of lines) applyLine(now, line);
    return { sentence, part };
  });
  return { steps, now };
}
const has = ({ part }) => part.features.map((f) => f.id).join(' ');

test('undo steps go into the order the sentences were said in, whatever order they came in', () => {
  const { steps, now } = stepsFrom(start(step('base', 5)), [2, step('two', 1)], [4, step('four', 1)], [1, step('one', 1)], [3, step('three', 1)]);
  const sorted = sortSteps(steps, now);
  assert.deepEqual(sorted.map(({ sentence, from }) => [sentence, from]), [[1, 2], [2, 0], [3, 3], [4, 1]]);
  assert.deepEqual(sorted.map(has), ['base', 'base one', 'base two one', 'base two one three']);
  assert.equal(sortSteps(sorted, now), null, 'they are in order now');
});

test('no undo step passes a change by hand, and one that a later change needs stays below it', () => {
  const from = start(step('base', 5));
  const byHand = stepsFrom(from, [2, step('two', 1)], [undefined, step('base', 7)], [1, step('one', 1)]);
  assert.equal(sortSteps(byHand.steps, byHand.now), null);
  const needs = stepsFrom(from, [2, size(3, 'd')], [1, step('one', 'd*2')]);
  assert.equal(sortSteps(needs.steps, needs.now), null);
});

test('what an older sentence had to leave to a later one is in the undo step below that', () => {
  const { steps, now } = stepsFrom(start(size(40), step('base', 5)), [2, size(60)], [1, step('one', 1)]);
  const asked = [];
  const sorted = sortSteps(steps, now, (part, at, above) => {
    asked.push([at, above]);
    applyLine(part, size(50));
    return part;
  });
  assert.deepEqual(asked, [[1, [2]]]);
  assert.deepEqual([...sorted.map(({ part }) => part), now].map(({ params }) => params.w.value), [40, 50, 60]);
});
