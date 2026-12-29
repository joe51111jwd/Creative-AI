// The machines asked for from words, designed and scored from saved answers. No browser and no Claude.
import assert from 'node:assert/strict';
import { MACHINES } from '../scripts/machine-cases.mjs';
import { machineCheck } from '../scripts/machine-check.mjs';
import { describe, design, score } from '../scripts/machines.mjs';
import { emptyPart } from '../src/model.js';
import { loadKernel } from './load-kernel.js';
import { test } from './part.js';

const block = (id, group, at, w = 10) => ({ feature: { id, type: 'extrude', ...(group && { group }), at, depth: 10, shape: { kind: 'rect', w, h: 10 } } });
const base = block('base', '', [0, 0, 0], 120);
const jaw = (side, x, axis) => [block(side, side, [x, 0, 10.5]), { joint: { id: `${side}_slide`, group: side, type: 'slide', axis, min: 0, max: 15, now: 0 } }];
const knob = [
  { feature: { id: 'knob', type: 'cylinder', group: 'knob', at: [0, 0, 10.5], d: 9, h: 8 } },
  { joint: { id: 'knob_turn', group: 'knob', axis: '+Z', at: [0, 0, 0], min: 0, max: 180, now: 0 } },
];
const tie = (side) => ({ tie: { id: `${side}_tie`, joints: ['knob_turn', `${side}_slide`], ratio: '15/180' } });
const gripper = [base, ...knob, ...jaw('left', -40, '+X'), ...jaw('right', 40, '-X'), tie('left'), tie('right')];
const machine = MACHINES.find((m) => m.name === 'gripper');

// Answers each request with the next saved answer, and keeps what was asked.
async function designed(...answers) {
  const requests = [];
  const ask = async (request) => {
    requests.push(request);
    const lines = answers[requests.length - 1];
    if (!lines) throw new Error('it hung up');
    return lines.map((line) => JSON.stringify(line)).join('\n');
  };
  const made = await design({ say: machine.say, ask, sheet: async () => 'drawing', kernel: await loadKernel() });
  return { ...made, requests };
}

test('machines_are_four_with_wants_that_the_check_can_read', async () => {
  assert.equal(new Set(MACHINES.map((m) => m.name)).size, 4);
  for (const { name, say, wants, blind } of MACHINES) {
    assert.ok(say.trim(), name);
    assert.ok(say.split(/(?<=[.!?])\s+/).length <= 2, name);
    assert.equal(blind, false, name);
    const { lines } = await machineCheck(emptyPart(), wants); // throws on a want it does not know
    assert.equal(lines.filter((l) => l.check.startsWith('wanted')).length, wants.length, name);
  }
});

test('machines_saved_answers_are_designed_as_in_the_app_and_scored', async () => {
  const { part, requests, unanswered, seconds } = await designed([base], gripper);
  assert.deepEqual(unanswered, []);
  assert.deepEqual(requests.map((r) => r.images), [[], ['drawing']]);
  assert.ok(requests.every((r) => r.prompt.includes('MADE FROM WORDS ALONE')));
  assert.ok(requests[0].prompt.includes(`NEW words:\n${machine.say}`));
  const scored = await score(machine, part);
  assert.deepEqual(scored.failed, []);
  assert.equal(scored.passed, scored.checks);
  assert.match(describe([{ machine: 'gripper', run: 1, seconds, ...scored }]), /^gripper +1 +11 of 11 +\d+\.\d$/m);
});

test('machines_a_jaw_that_the_knob_leaves_behind_and_a_wrong_stroke_are_told', async () => {
  const { part } = await designed([base], [base, ...knob, ...jaw('left', -40, '+X'), ...jaw('right', 40, '-X')]);
  const scored = await score(machine, part);
  assert.equal(scored.passed, scored.checks - 1);
  assert.match(scored.failed[0], /^wanted: stroke 15: no slide goes along/);
  const text = describe([{ machine: 'gripper', run: 2, seconds: 61.25, ...scored }, { machine: 'piston', run: 1, failed: ['modelling took too long'] }]);
  assert.match(text, /^gripper +2 +10 of 11 +61\.3\n {4}wanted: stroke 15/m);
  assert.match(text, /^piston +1 +- +-\n {4}modelling took too long$/m);
});

test('machines_get_one_repair_and_an_answer_that_does_not_come_is_told', async () => {
  const bad = { feature: { ...block('grip', '', [0, 0, 0]).feature, depth: 'no_such_size' } };
  const mended = await designed([base], [...gripper, bad], [{ remove: 'grip' }]);
  assert.equal(mended.requests.length, 3);
  assert.deepEqual([mended.requests[2].images, mended.requests[2].effort], [[], 'medium']);
  assert.deepEqual((await score(machine, mended.part)).failed, []);
  const still = await designed([base], [...gripper, bad], [{ say: 'done' }]);
  assert.equal(still.requests.length, 3);
  assert.match((await score(machine, still.part)).failed[0], /^every step is built: grip/);
  assert.deepEqual((await designed([base])).unanswered, ['fill: it hung up']);
});
