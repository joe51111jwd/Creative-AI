// Whether a model stands by itself, and in which pose it tips over.
import assert from 'node:assert/strict';
import { plainWords } from '../src/model.js';
import { standAsked, standSaid } from '../src/stand.js';
import { loadKernel } from './load-kernel.js';
import { test } from './part.js';

const box = (group, [x, y, z], [w, h, depth], more) => ({ id: `${group || 'base'}_box`, type: 'extrude', group, at: [x, y, z], depth, shape: { kind: 'rect', w, h }, ...more });
const hinge = (group, at, more) => ({ id: `${group}_turn`, group, type: 'hinge', axis: '+Y', at, min: 0, max: 90, now: 0, ...more });
const partOf = (features, joints = [], more) => ({ name: 'Stand', params: {}, features, joints, ...more });

async function said(part, unit = 'mm') {
  const kernel = await loadKernel();
  const mesh = kernel.build(part);
  return standSaid(part, mesh, kernel.masses(), unit);
}

test('a block stands, by the distance to the nearest edge of its base', async () => {
  assert.equal(await said(partOf([box('', [0, 0, 0], [100, 60, 20])])), 'It stands: its weight is 30 mm inside the edge of its base.');
  assert.equal(await said(partOf([box('', [200, 0, 5], [50.8, 60, 20])]), 'in'), 'It stands: its weight is 1 in inside the edge of its base.');
});

test('a long arm tips the model over to its own side', async () => {
  const post = box('', [0, 0, 0], [20, 20, 100]);
  // 40000 mm3 above the middle and 80000 mm3 at 110 mm from it: 73.3 mm, 63.3 mm past the edge.
  for (const [side, at, size] of [['right', [110, 0], [200, 20]], ['left', [-110, 0], [200, 20]], ['front', [0, -110], [20, 200]], ['back', [0, 110], [20, 200]]]) {
    const arm = box('', [...at, 80], [...size, 20], { id: 'arm' });
    assert.equal(await said(partOf([post, arm])), `It tips over to the ${side}: its weight is 63.3 mm outside its base. Make the base wider or screw it down.`);
  }
});

test('feet count as one base with what lies between them', async () => {
  const feet = [-40, 40].flatMap((x) => [-40, 40].map((y) => box('', [x, y, 0], [10, 10, 10], { id: `foot_${x < 0 ? 'l' : 'r'}${y < 0 ? 'f' : 'b'}` })));
  assert.match(await said(partOf([...feet, box('', [0, 0, 10], [90, 90, 10], { id: 'top' })])), /^It stands: its weight is 45 mm inside/);
});

const base = box('', [0, 0, 0], [60, 60, 10]);
const upright = box('arm', [0, 0, 10], [10, 10, 200]);

test('an arm that stands upright is told to tip over when stretched out, to the side it goes', async () => {
  const joint = hinge('arm', [0, 0, 15]);
  const text = await said(partOf([base, upright], [joint]));
  assert.equal(text, 'It stands: its weight is 30 mm inside the edge of its base. With the arm stretched out it tips over to the right. Make the base wider or screw it down.');
  assert.match(await said(partOf([base, upright], [{ ...joint, now: 90 }])), /^It tips over to the right: its weight is 3\.9 mm outside its base\./, 'as it stands now');
  assert.match(await said(partOf([box('', [0, 0, 0], [200, 200, 10]), upright], [joint])), /With the arm stretched out it still stands, with its weight \d+(\.\d)? mm inside\.$/);
  assert.match(await said(partOf([base, upright], [{ ...joint, max: 120 }])), /stretched out it tips over to the right\./, 'an arm that hangs beside the table does not carry the model');
});

test('two joints count together, and a full turn is tried on its way round', async () => {
  const parts = [base, box('lower', [0, 0, 10], [10, 10, 80]), box('upper', [0, 0, 90], [10, 10, 80])];
  const lower = hinge('lower', [0, 0, 15], { min: 0, max: 90 });
  const upper = hinge('upper', [0, 0, 95], { on: 'lower', min: -90, max: 90 });
  assert.match(await said(partOf(parts, [lower, upper])), /With the lower stretched out it still stands/);
  assert.match(await said(partOf([base, upright], [hinge('arm', [0, 0, 15], { min: -180, max: 180 })])), /With the arm stretched out it tips over/);
});

test('a joint that a tie moves goes along with the one that moves it', async () => {
  const parts = [base, box('arm', [-10, 0, 10], [10, 10, 300]), box('other', [10, 0, 10], [10, 10, 300])];
  const joints = [hinge('arm', [-10, 0, 15], { min: -90, max: 0 }), hinge('other', [10, 0, 15], { min: 0, max: 90 })];
  assert.match(await said(partOf(parts, joints)), /tips over/);
  assert.doesNotMatch(await said(partOf(parts, joints, { ties: [{ id: 'gears', joints: ['arm_turn', 'other_turn'], ratio: -1 }] })), /tips over/, 'they balance each other');
});

test('a bought servo at the end of the arm changes the answer', async () => {
  const short = box('arm', [0, 0, 10], [10, 10, 120]);
  const servo = { id: 'motor', type: 'bought', group: 'arm', part: 'servo standard', axis: '+Z', at: [0, 0, 130] };
  assert.match(await said(partOf([base, short], [hinge('arm', [0, 0, 15])])), /still stands/);
  assert.match(await said(partOf([base, short, servo], [hinge('arm', [0, 0, 15])])), /With the arm stretched out it tips over to the right/, 'also as the servo hangs below the table');
});

test('the question is told from one that says more or wants a change', () => {
  const part = partOf([base, upright]);
  const asks = (words) => Boolean(standAsked(plainWords(words), part));
  for (const words of ['Will it tip over?', 'does it tip over', 'will it fall over', 'does it stand on its own', 'does it stand by itself', 'is it stable', 'is the model stable', 'will the stand tip over', 'is it stable right now']) assert.ok(asks(words), words);
  for (const words of ['make it more stable', 'is this stable', 'it tips over', 'will it tip over with a phone on it', 'does it stand on the shelf', 'make it stand on its own', 'is it stable and strong', 'will the arm tip over', '']) assert.ok(!asks(words), words);
});
