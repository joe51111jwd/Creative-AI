// Hoods, hose adapters and air ducts: lofts that go from a round section to another one. OpenCascade's own shell
// breaks the engine on some of them, so each runs on an engine of its own.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { makeCompound, makeVertex, measureDistanceBetween } from 'replicad';
import { loadKernel } from './load-kernel.js';
import { test } from './part.js';

const part = (f) => ({ name: 't', params: {}, features: [f], notes: [] });
const circle = (d) => ({ kind: 'circle', d });
const rect = (w, h, r) => ({ kind: 'rect', w, h, r });
const duct = (sections, open = ['+Z', '-Z'], more = {}) => ({ id: 'duct', type: 'loft', sections: sections.map(([h, shape]) => ({ h, shape })), hollow: { t: 2, open }, ...more });

/** Builds the duct on an engine that is new, and then a plain plate. Gives the walls all round, met square. */
async function measured(f) {
  const kernel = await loadKernel();
  const from = process.cpuUsage();
  const { problems, pieces } = kernel.build(part(f));
  const { user, system } = process.cpuUsage(from);
  const made = kernel.body().clone();
  const plate = kernel.build(part({ id: 'plate', type: 'extrude', depth: 5, shape: rect(40, 20) })).volume;
  kernel.build(part({ ...f, hollow: undefined }));
  const slants = (face) => Math.abs(face.normalAt().normalize().z) < 0.999;
  const outside = kernel.body().clone().faces.filter(slants);
  const group = (faces) => makeCompound(faces.map((face) => face.clone()));
  const spot = (face, u, v) => makeVertex(face.pointOnSurface(u, v).toTuple());
  const outer = group(outside);
  const inner = group(made.faces.filter((face) => slants(face) && measureDistanceBetween(spot(face, 0.5, 0.5), outer) > 1));
  const walls = outside.flatMap((face) => [0.3, 0.5, 0.7].map((v) => measureDistanceBetween(spot(face, 0.5, v), inner)));
  return { problems, pieces, plate, walls, seconds: (user + system) / 1e6 };
}

if (!isMainThread) parentPort.postMessage(await measured(workerData));

const threeSections = [[0, circle(60)], [25, rect(75, 40, 12)], [50, rect(100, 20, 4)]];
for (const [name, f, slow] of isMainThread ? [
  ['a circle to a wide rectangle', duct([[0, circle(60)], [50, rect(100, 40, 4)]])],
  ['a circle to a rectangle with large corners', duct([[0, circle(60)], [50, rect(80, 30, 8)]], undefined, { ruled: true })],
  ['a circle through one rectangle to another', duct(threeSections)],
  ['the same, open at the round end only', duct(threeSections, ['-Z']), true],
  ['the same as one smooth surface', duct(threeSections, undefined, { ruled: false }), true],
  ['a rectangle to a circle, open at the round end only', duct([[0, rect(100, 40, 4)], [50, circle(60)]], ['+Z']), true],
  ['a circle to an off-centre rectangle with sharp corners', duct([[0, circle(60)], [50, { ...rect(80, 50), c: [10, 0] }]]), true],
  ['a circle to a slot', duct([[0, circle(40)], [50, { kind: 'slot', len: 80, w: 30 }]]), true],
  ['a straight collar at both ends', duct([[0, circle(60)], [20, circle(60)], [50, rect(100, 40, 4)], [70, rect(100, 40, 4)]]), true],
] : []) {
  (slow ? test.slow : test)(`a duct is hollow in under four seconds and leaves the engine whole: ${name}`, async (t) => {
    const [{ problems, pieces, plate, walls, seconds }] = await once(new Worker(new URL(import.meta.url), { workerData: f }), 'message');
    t.diagnostic(`${seconds.toFixed(2)} s of processor time, walls of ${Math.min(...walls).toFixed(3)} to ${Math.max(...walls).toFixed(3)} mm`);
    assert.deepEqual(problems, []);
    assert.equal(pieces, 1);
    assert.ok(Math.abs(plate - 4000) < 1e-3, `a plate of ${plate}`);
    assert.ok(Math.min(...walls) > 1.99, `${Math.min(...walls)}`);
    assert.ok(Math.max(...walls) < 2.35, `${Math.max(...walls)}`); // the smooth one is a little thicker where it bends most
    assert.ok(seconds < 4, `${seconds} s`);
  });
}
