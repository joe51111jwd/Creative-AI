import { test } from './part.js';
import assert from 'node:assert/strict';
import { importSTEP, measureVolume } from 'replicad';
import { loadKernel } from './load-kernel.js';

const kernel = await loadKernel();
const PI = Math.PI;
const part = (features) => ({ name: 't', params: {}, features, notes: [] });
const near = (got, want, tol) => assert.ok(Math.abs(got - want) <= Math.abs(want) * tol, `got ${got}, wanted ${want}`);
const clean = (out) => assert.deepEqual(out.problems, []);
const boxIs = (out, want) => out.box.flat().forEach((v, i) => assert.ok(Math.abs(v - want.flat()[i]) < 1e-3, `box ${JSON.stringify(out.box)}`));

// A part built as it is, and again with all its holes cut from the whole wall. `turned` tells whether the first way was used.
async function rowsBothWays(features) {
  let turned = 0;
  const watch = (Builder) => loadKernel((r) => ({ getOC: () => new Proxy(r.getOC(), { get: (oc, name) => (name === 'TopoDS_Builder' ? Builder(oc) : oc[name]) }) }));
  const time = (k) => {
    const from = process.cpuUsage();
    const out = k.build(part(features));
    const { user, system } = process.cpuUsage(from);
    return { out, took: user + system, body: k.body() };
  };
  const plain = time(await watch(() => class { constructor() { throw new Error('no'); } }));
  const fast = time(await watch((oc) => (turned++, oc.TopoDS_Builder)));
  near(fast.out.volume, plain.out.volume, 1e-3);
  boxIs(fast.out, plain.out.box);
  assert.deepEqual([fast.out.problems, fast.out.pieces, fast.body.faces.length], [plain.out.problems, plain.out.pieces, plain.body.faces.length]);
  return { turned: turned > 0, fast, plain };
}
const cup = (more = {}) => ({ id: 'cup', type: 'cylinder', d: 60, h: 60, hollow: { t: 2, open: ['+Z'] }, ...more });
const around = (count, more = {}) => ({ circle: { count, axis: 'Z', center: [0, 0, 0], ...more } });
const up = (count, step) => ({ linear: { count, step: [0, 0, step], centered: true } });
const drill = (repeat, more = {}) => ({ id: 'holes', type: 'hole', axis: '-X', at: [30, 0, 30], d: 5, depth: 10, repeat, ...more });

test.slow('rows of many holes in a straight round wall take about half the time, and give the same solid', async () => {
  await rowsBothWays([cup(), drill([around(24), up(4, 10)])]); // the first time everything is slow
  const { turned, fast, plain } = await rowsBothWays([cup({ d: 60.5 }), drill([around(24), up(4, 10)], { at: [30.25, 0, 30] })]);
  assert.ok(turned);
  clean(fast.out);
  assert.equal(fast.out.pieces, 1);
  assert.ok(fast.took < plain.took * 0.6, `${(fast.took / plain.took).toFixed(2)} of the time`);
});

test('rows of holes with other counts, in another wall, over a part of the turn or on another axis are repeated from the first', async () => {
  const lying = { circle: { count: 18, axis: 'X', center: [0, 4, 5] } };
  for (const features of [
    [cup({ d: 80, h: 40, hollow: { t: 3, open: ['+Z'] } }), drill([up(3, 9), around(15)], { at: [40, 0, 20] })],
    [cup({ round: 1 }), drill([around(9, { angle: -150 }), up(3, 12)])],
    [cup({ axis: '+X', at: [3, 4, 5], hollow: { t: 2, open: ['+X'] } }), drill([lying, { linear: { count: 2, step: [12, 0, 0] } }], { axis: '-Z', at: [30, 4, 35] })],
    [cup(), { id: 'slots', type: 'extrude', op: 'cut', axis: '-X', at: [31, 0, 30], depth: 5, shape: { kind: 'rect', w: 4, h: 6 }, repeat: [around(11), up(2, 15)] }],
  ]) {
    const { turned, fast } = await rowsBothWays(features);
    assert.ok(turned);
    clean(fast.out);
  }
});

test('rows of holes that meet each other, a rim or another step are cut from the whole wall', async () => {
  const handle = { id: 'handle', type: 'extrude', at: [34, 0, 20], depth: 9, shape: { kind: 'rect', w: 12, h: 6 } };
  for (const features of [
    [cup(), drill([around(24), up(1, 0)], { d: 9 })],
    [cup(), drill([around(12), up(2, 58)])],
    [cup(), handle, drill([around(12), up(2, 10)])],
    [cup(), drill([{ mirror: 'Z', at: 30 }, around(24)])], // each lies on its own mirrored copy
  ]) assert.equal((await rowsBothWays(features)).turned, false);
});

test('a wall with repeated holes takes further steps and goes into a file', async () => {
  const features = [cup(), drill([around(12), up(2, 20)])];
  const before = kernel.build(part(features)).volume;
  const out = kernel.build(part([...features, { id: 'soft', type: 'fillet', r: 0.5, edges: { face: '+Z' } }, { id: 'drain', type: 'hole', axis: '-Z', at: [0, 0, 2], d: 8, depth: 'through' }]));
  clean(out);
  assert.equal(out.pieces, 1);
  assert.ok(out.volume < before - PI * 4 ** 2 * 2);
  const read = await importSTEP(kernel.step('Cup'));
  near(measureVolume(read), out.volume, 1e-3);
  assert.equal(read.faces.length, kernel.body().faces.length);
});
