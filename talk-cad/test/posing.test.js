// Pieces moved by their joints without the engine lie where the engine would put them.
import assert from 'node:assert/strict';
import { jointsOf, wayBetween } from '../src/linkage.js';
import { applyLine, emptyPart } from '../src/model.js';
import { loadKernel } from './load-kernel.js';
import { test } from './part.js';

const block = (id, w, h, depth, more) => ({ feature: { id, type: 'extrude', depth, shape: { kind: 'rect', w, h }, ...more } });
const LINES = [
  { param: 'deep', value: 40, source: 'said' },
  block('box', 40, 'deep', 16),
  block('lid', 40, 'deep', 4, { group: 'lid', at: [0, 0, 16] }),
  block('latch', 10, 4, 6, { group: 'latch', at: [0, -22, 14] }),
  block('knob', 4, 4, 3, { group: 'knob', at: [0, -22, 20] }),
  { joint: { id: 'lid_hinge', group: 'lid', axis: '-X', at: [0, 'deep/2', 16], min: 0, max: 100, now: 0 } },
  { joint: { id: 'latch_slide', type: 'slide', group: 'latch', on: 'lid', axis: '-Y', min: 0, max: 10, now: 0 } },
  { joint: { id: 'knob_turn', group: 'knob', on: 'latch', axis: '+Z', at: [0, -22, 20], min: -90, max: 90, now: 0 } },
];

function partAt(values) {
  const part = emptyPart();
  for (const line of LINES) assert.notEqual(applyLine(part, line).kind, 'error');
  for (const j of part.joints) j.now = values[j.id];
  return part;
}
const pointsOf = (out, { triangles: [start, count] }) => Array.from(out.triangles.subarray(start * 3, (start + count) * 3), (i) => [...out.vertices.subarray(i * 3, i * 3 + 3)]);
const moved = (m, p) => [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);

test('a hinged group, and those it carries, are posed where a build at those values puts them', async () => {
  const kernel = await loadKernel();
  const from = { lid_hinge: 25, latch_slide: 3, knob_turn: -40 }; // the model on show need not be closed
  const part = partAt(from);
  const shown = kernel.build(part);
  for (const to of [{ lid_hinge: 80, latch_slide: 3, knob_turn: -40 }, { lid_hinge: 0, latch_slide: 9, knob_turn: 75 }]) {
    const built = kernel.build(partAt(to));
    assert.deepEqual(built.problems.filter((p) => p.level === 'error'), []);
    assert.equal(wayBetween(jointsOf(part), from, to, ''), null, 'the fixed body stays');
    for (const name of ['lid', 'latch', 'knob']) {
      const way = wayBetween(jointsOf(part), from, to, name);
      const [a, b] = [shown, built].map((out) => pointsOf(out, out.groups.find((g) => g.name === name)));
      assert.ok(a.length > 0 && a.length === b.length);
      a.forEach((p, i) => assert.ok(Math.hypot(...moved(way, p).map((v, k) => v - b[i][k])) < 0.01, `${name}: ${moved(way, p)} is not ${b[i]}`));
    }
  }
});

test('a joint without a pivot moves nothing, and the others still move', () => {
  const part = partAt({ lid_hinge: 0, latch_slide: 0, knob_turn: 0 });
  part.joints[0].at = ['gone', 0, 0];
  const [from, to] = [0, 5].map((v) => ({ lid_hinge: v, latch_slide: v, knob_turn: 0 }));
  assert.deepEqual(moved(wayBetween(jointsOf(part), from, to, 'lid'), [1, 2, 3]), [1, 2, 3]);
  assert.deepEqual(moved(wayBetween(jointsOf(part), from, to, 'latch'), [1, 2, 3]), [1, -3, 3]);
});
