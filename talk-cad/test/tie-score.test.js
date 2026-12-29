// The score for pieces that move each other, on parts built here instead of by Claude.
import assert from 'node:assert/strict';
import { pieceScore, shapeScore } from '../scripts/shape-score.mjs';
import { tieScore } from '../scripts/tie-score.mjs';
import { applyLine, emptyPart } from '../src/model.js';
import { loadKernel } from './load-kernel.js';
import { test } from './part.js';

const kernel = await loadKernel();
const rect = (w, h) => ({ kind: 'rect', w, h });

function built({ features, joints = [], ties = [] }) {
  const part = emptyPart();
  for (const [kind, lines] of Object.entries({ feature: features, joint: joints, tie: ties })) {
    for (const line of lines) assert.equal(applyLine(part, { [kind]: line }).kind, kind);
  }
  const out = kernel.build(part, { fine: true });
  assert.deepEqual(out.problems.filter((p) => p.level === 'error'), []);
  return { part, out: { ...out, body: kernel.body().clone(), bodies: kernel.bodies() } };
}
const score = (truth, model, poses) => tieScore(truth.part, model.part, pieceScore(truth.out, model.out, poses));
const posesOf = (truth) => shapeScore(truth.out, truth.out).poses();

// A crank 20 long that pushes a piston along X with a rod of 70. `k` makes it larger, and
// `turned` lays it along Y instead.
function engine({ k = 1, turned = false, crank = {}, ties } = {}) {
  const at = (x, y, z) => (turned ? [-y * k, x * k, z * k] : [x * k, y * k, z * k]);
  const flat = (w, h) => (turned ? rect(h * k, w * k) : rect(w * k, h * k));
  const block = (id, group, place, w, h, depth) => ({ id, type: 'extrude', ...(group && { group }), at: at(...place), depth: depth * k, shape: flat(w, h) });
  return built({
    features: [
      block('base', '', [40, 0, 0], 180, 60, 6),
      block('stop', '', [-45, 20, 6], 10, 20, 12), // tells the sides apart
      block('arm', 'crank', [10, 0, 7], 30, 10, 4),
      block('bar', 'rod', [55, 0, 12], 80, 8, 4),
      block('head', 'piston', [100, 0, 17], 30, 24, 10),
    ],
    joints: [
      { id: 'turn', group: 'crank', axis: '+Z', at: at(0, 0, 0), min: 0, max: 360, ...crank },
      { id: 'swing', group: 'rod', on: 'crank', axis: '+Z', at: at(20, 0, 0), min: -360, max: 360 },
      { id: 'push', group: 'piston', type: 'slide', axis: turned ? '+Y' : '+X', min: -50 * k, max: 10 * k },
    ],
    ties: ties ?? [{ id: 'pin', groups: ['rod', 'piston'], at: at(90, 0, 0) }],
  });
}

// Two gears side by side, whose middles stay where they are.
const gears = (ratio, small = {}) => built({
  features: [
    { id: 'base', type: 'extrude', at: [20, 0, 0], depth: 5, shape: rect(120, 60) },
    { id: 'one', type: 'cylinder', group: 'small', at: [0, 0, 6], d: 20, h: 8 },
    { id: 'two', type: 'cylinder', group: 'large', at: [31, 0, 6], d: 40, h: 8 },
  ],
  joints: [
    { id: 'a', group: 'small', axis: '+Z', at: [0, 0, 0], min: 0, max: 360, ...small },
    { id: 'b', group: 'large', axis: '+Z', at: [31, 0, 0], min: -360, max: 360 },
  ],
  ties: ratio ? [{ id: 'mesh', joints: ['a', 'b'], ratio }] : [],
});

test.slow('a crank and its piston: as they are, and without the tie', () => {
  const truth = engine();
  const poses = posesOf(truth);
  assert.equal(score(truth, truth, poses), 1);
  const loose = engine({ ties: [] });
  assert.equal(score(truth, loose, poses), 0);
  assert.equal(pieceScore(truth.out, loose.out, poses).moves.every((m) => m.score === 1), true, 'each joint on its own is right');
  assert.equal(score(truth, built({ features: [{ id: 'base', type: 'extrude', depth: 6, shape: rect(180, 60) }] })), 0);
});

test.slow('a model that is turned, larger, standing elsewhere or written the other way round moves the same', () => {
  const truth = engine();
  assert.equal(score(truth, engine({ k: 1.5, turned: true })), 1);
  const poses = posesOf(truth);
  assert.equal(score(truth, engine({ crank: { min: -180, max: 180 } }), poses), 1);
  assert.equal(score(truth, engine({ crank: { axis: '-Z' } }), poses), 1);
});

test.slow('a linkage that gets stuck at once gets nothing', () => {
  const truth = engine();
  const locked = engine({ ties: [{ id: 'pin', groups: ['rod', 'piston'], at: [90, 0, 0] }, { id: 'glue', groups: ['crank', 'piston'], at: [15, 0, 0] }] });
  assert.equal(score(truth, locked, posesOf(truth)), 0);
});

test.slow('gears turn on the spot, and the way and the ratio count', () => {
  const truth = gears(-0.5);
  const poses = posesOf(truth);
  assert.equal(score(truth, truth, poses), 1);
  assert.equal(score(truth, gears(0), poses), 0);
  assert.ok(score(truth, gears(0.5), poses) < 0.3, 'turning the other way');
  assert.ok(score(truth, gears(-2), poses) < 0.5, 'the ratio upside down');
});

test.slow('a way that is not a full turn is compared from end to end', () => {
  const truth = gears(-0.5, { min: -40, max: 80 });
  const poses = posesOf(truth);
  assert.equal(score(truth, truth, poses), 1);
  assert.equal(score(truth, gears(-0.5, { min: 0, max: 120 }), poses), 1);
  assert.equal(score(truth, gears(0.5, { min: 0, max: 120 }), poses), 0);
});

test.slow('a part without ties gets no tie score', () => {
  const plain = gears(0);
  assert.equal(score(plain, plain, posesOf(plain)), null);
});
