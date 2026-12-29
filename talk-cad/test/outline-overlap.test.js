import { test } from './part.js';
import assert from 'node:assert/strict';
import { meshOutline, outlineOverlap, outlineScores, tracedOutline } from '../scripts/outline-overlap.mjs';
import { shapeScore, turnMesh } from '../scripts/shape-score.mjs';
import { applyLine, emptyPart } from '../src/model.js';
import { loadKernel } from './load-kernel.js';

const kernel = await loadKernel();
const rect = (w, h) => ({ kind: 'rect', w, h, c: [0, 0] });

function built(...features) {
  const part = emptyPart();
  for (const feature of features) assert.equal(applyLine(part, { feature }).kind, 'feature');
  const out = kernel.build(part, { fine: true });
  assert.deepEqual(out.problems, []);
  return { ...out, body: kernel.body().clone() };
}
const block = (w, d, h) => built({ id: 'a', type: 'extrude', depth: h, shape: rect(w, d) });
const near = (got, want, by = 0.01) => assert.ok(Math.abs(got - want) <= by, `${got} is not about ${want}`);

test('a part is the same as itself from all three directions, also at another size', () => {
  const part = (s) => built(
    { id: 'a', type: 'extrude', depth: 20 * s, shape: rect(60 * s, 40 * s) },
    { id: 'b', type: 'cylinder', d: 13 * s, h: 45 * s, at: [15 * s, 5 * s, 0] },
    { id: 'c', type: 'cylinder', op: 'cut', d: 9 * s, h: 20 * s, at: [-15 * s, 5 * s, 0] },
  );
  assert.deepEqual(outlineScores(part(1), part(1)), { side: 1, front: 1, above: 1 });
  for (const score of Object.values(outlineScores(part(1), part(1.7)))) near(score, 1);
});

test('slanted sides count from the front and not from above', () => {
  const slanted = built({ id: 'a', type: 'loft', sections: [{ h: 0, shape: rect(60, 40) }, { h: 30, shape: rect(30, 40) }] });
  const { side, front, above } = outlineScores(block(60, 40, 30), slanted);
  assert.equal(above, 1);
  assert.equal(side, 1);
  near(front, 0.75);
});

test('a traced outline is compared with a mesh, whatever its unit and place', () => {
  const box = block(60, 40, 20);
  const trace = [[300, 100], [900, 100], [900, 300], [300, 300]];
  near(outlineOverlap(meshOutline(box, 'Y'), tracedOutline(trace)), 1);
  near(outlineOverlap(meshOutline(box, 'Z'), tracedOutline(trace)), 0.5); // wrong proportions
  assert.equal(outlineOverlap(meshOutline(box, 'Y'), tracedOutline([])), 0);
});

test('an opening is left open, and something that sticks out does not hide what fits', () => {
  const frame = built({ id: 'a', type: 'extrude', depth: 10, shape: rect(60, 60) }, { id: 'b', type: 'extrude', op: 'cut', depth: 10, shape: rect(30, 30) });
  near(outlineOverlap(meshOutline(block(60, 60, 10), 'Z'), meshOutline(frame, 'Z')), 0.75);
  const plain = [[0, 0], [100, 0], [100, 40], [0, 40]];
  const withPin = [[0, 0], [100, 0], [100, 40], [52, 40], [52, 80], [48, 80], [48, 40], [0, 40]];
  near(outlineOverlap(tracedOutline(plain), tracedOutline(withPin)), 4000 / 4160);
});

test('a model that stands another way is turned as the shape score found best', () => {
  const step = { id: 'b', type: 'extrude', depth: 35 };
  const truth = built({ id: 'a', type: 'extrude', depth: 20, shape: rect(60, 40) }, { ...step, at: [20, 10, 0], shape: rect(20, 20) });
  const model = built({ id: 'a', type: 'extrude', axis: '+X', depth: 20, shape: rect(60, 40) }, { ...step, axis: '+X', at: [0, 20, 10], shape: rect(20, 20) });
  assert.ok(Math.min(...Object.values(outlineScores(truth, model))) < 0.8);
  for (const score of Object.values(outlineScores(truth, turnMesh(model, shapeScore(truth, model).turn)))) near(score, 1);
});
