// What the build report says of a hinge whose axis lies outside the pieces it joins.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { finish } from '../src/kernel.js';
import { loadKernel } from './load-kernel.js';
import { test } from './part.js';

const kernel = await loadKernel();
const block = (id, group, at, w, h, depth, more) => ({ id, type: 'extrude', ...(group && { group }), at, depth, shape: { kind: 'rect', w, h }, ...more });
const round = (id, group, at, d, h, more) => ({ id, type: 'cylinder', ...(group && { group }), at, d, h, ...more });
const hinge = (group, axis, at, more) => ({ id: `${group}_turn`, group, axis, at, min: 0, max: 90, now: 0, ...more });
const partOf = (features, joints, more) => ({ name: 'x', params: {}, features, joints, ...more });
const said = (part, how) => kernel.build(part, how).problems.filter((p) => /^the axis of/.test(p.text));
const quiet = (part, why) => assert.deepEqual(said(part), [], why);
function one(part, text) {
  const found = said(part);
  assert.equal(found.length, 1, JSON.stringify(found));
  assert.deepEqual([found[0].id, found[0].level], ['arm_turn', 'warning']);
  assert.match(found[0].text, text);
}

const base = block('base', '', [0, 0, 0], 60, 60, 60);
const arm = block('arm', 'arm', [0, 0, 60], 120, 20, 10);
const ASTRAY = /^the axis of "arm_turn" passes 161\.2 mm from "arm" and 192\.4 mm from the fixed body: move "at" to about \[30, 0, 60\]$/;

test('a hinge beside a block and its arm gives one warning, with both distances and where it may belong', () => {
  one(partOf([base, arm], [hinge('arm', '-Y', [200, 0, 150])]), ASTRAY);
  one(partOf([base, arm], [hinge('arm', '-Y', ['far', 0, 150])], { params: { far: { value: 200, unit: 'mm' } } }), ASTRAY);
  one(partOf([base, arm], [hinge('arm', '-Y', [200, 0, 150], { now: 40 })]), ASTRAY);
});

test('it comes with the later checks, and is gone once the hinge is moved to the place it gives', () => {
  const part = partOf([base, arm], [hinge('arm', '-Y', [200, 0, 150])]);
  assert.deepEqual(said(part, { later: true }), []);
  assert.match(finish(kernel.check()).map((p) => p.text).join('\n'), ASTRAY);
  quiet(partOf([base, arm], [hinge('arm', '-Y', [30, 0, 60])]));
});

test('a slanted hinge is judged by its whole line', () => {
  quiet(partOf([base, arm], [hinge('arm', [1, 0, 1], [200, 0, 260])]), 'far off, but its line runs through both');
  one(partOf([base, arm], [hinge('arm', [1, 1, 0], [0, 0, 160])]), /passes 90 mm from "arm" and 100 mm from the fixed body/);
});

test('the piece that carries it is the one in "on", with all that is fastened to it', () => {
  const upper = block('upper', 'arm', [100, 0, 70], 100, 20, 10);
  const lower = block('lower', 'lower', [0, 0, 60], 120, 20, 10);
  const joints = (at) => [hinge('lower', '+Z', [0, 0, 0]), hinge('arm', '-Y', at, { on: 'lower' })];
  one(partOf([base, lower, upper], joints([0, 0, 0])), /and 60 mm from "lower"/);
  quiet(partOf([base, lower, upper], joints([55, 0, 70])));
  const pin = round('pin', 'pin', [200, 20, 150], 8, 40, { axis: '-Y' });
  const fastened = { id: 'pin_fixed', type: 'fixed', group: 'pin', on: 'arm', min: 0, max: 0, now: 0 };
  one(partOf([base, arm, pin], [hinge('arm', '-Y', [200, 0, 150]), fastened]), /runs through "arm" but passes 192\.4 mm from the fixed body/); // the pin turns along with the arm
});

test.slow('hinges that sit where hinges do give nothing', () => {
  const lid = block('lid', 'lid', [0, 0, 40], 80, 60, 4);
  const box = block('box', '', [0, 0, 0], 80, 60, 40, { hollow: { t: 2, open: ['+Z'] } });
  quiet(partOf([box, lid], [hinge('lid', '-X', [0, 30, 40])]), 'a lid on the edge of a hollow box');
  quiet(partOf([box, lid], [hinge('lid', '-X', [0, 32, 42])]), 'a little outside, as a knuckle is');
  const axle = round('axle', '', [0, 0, 0], 8, 40);
  quiet(partOf([axle, round('wheel', 'wheel', [0, 0, 20], 60, 10), { id: 'bore', type: 'hole', group: 'wheel', axis: '+Z', at: [0, 0, 20], d: 8.4, depth: 'through' }], [hinge('wheel', '+Z', [0, 0, 0])]), 'a wheel on an axle');
  quiet(partOf([block('post', '', [100, 0, 0], 20, 20, 60), round('ring', 'ring', [0, 0, 60], 180, 10, { hollow: { t: 6, open: ['+Z', '-Z'] } })], [hinge('ring', '+Z', [0, 0, 0])]), 'a ring about its middle');
});

test('a hinge at the end of an arm that sticks out past its base has nothing there to turn on', () => {
  const past = [hinge('arm', '-Y', [57, 0, 65])];
  one(partOf([base, arm], past), /^the axis of "arm_turn" runs through "arm" but passes 27\.5 mm from the fixed body that carries it: move "at" to about \[30, 0, 60\], or let the fixed body reach the axis$/);
  quiet(partOf([base, arm, block('lug', '', [50, 14, 0], 40, 6, 70)], past), 'a lug of the base beside the arm');
  quiet(partOf([base, arm, round('axle', 'axle', [57, 20, 65], 6, 40, { axis: '-Y' })], past), 'an axle of its own');
  quiet(partOf([base, arm], [hinge('arm', '-Y', [32, 0, 65])]), 'a little past the edge');
});

test('nothing is said of slides, tied joints, a hidden step or a hinge without a piece to turn on', () => {
  const far = hinge('arm', '-Y', [200, 0, 150]);
  quiet(partOf([base, arm], [{ id: 'arm_turn', type: 'slide', group: 'arm', axis: '+X', min: 0, max: 20, now: 0 }]));
  const other = block('other', 'other', [0, 25, 60], 60, 5, 10);
  quiet(partOf([base, arm, other], [far, hinge('other', '-Y', [0, 0, 60])], { ties: [{ id: 'both', joints: ['other_turn', 'arm_turn'], ratio: 1 }] }));
  quiet(partOf([base, arm, block('post', '', [200, 0, 0], 20, 20, 160, { off: true })], [far]));
  quiet(partOf([arm], [far]));
});

test('a spring wound around the axis shows that it is meant to be there, also as a piece of its own', () => {
  const arms = [block('low', '', [40, 0, -8], 60, 20, 3), block('arm', 'arm', [40, 0, 5], 60, 20, 3)];
  const coil = (at) => ({ id: 'coil', type: 'spring', group: 'wire', axis: '-Y', at, d: 10, wire: 1, h: 12, turns: 5 });
  const joints = [hinge('arm', '-Y', [0, 0, 0])];
  one(partOf([...arms, coil([60, 6, 0])], joints), /passes 11\.2 mm from "arm" and 11\.2 mm from the fixed body/);
  const wound = partOf([...arms, coil([0, 6, 0])], joints);
  quiet(wound);
  kernel.build(wound, { later: true });
  assert.ok(!finish(kernel.check()).some((p) => /^the axis/.test(p.text)));
});

const linkages = new URL('./linkages/', import.meta.url);
for (const file of readdirSync(linkages)) {
  test.slow(`the hinges of ${file} give nothing`, () => quiet(JSON.parse(readFileSync(new URL(file, linkages), 'utf8'))));
}
