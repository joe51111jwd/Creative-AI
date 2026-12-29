import test from 'node:test';
import assert from 'node:assert/strict';
import { bentTriangles, staysApart } from '../src/gap.js';

// A coarse mesh of a ball, with the normals of the ball itself.
function ball(rad, at = [0, 0, 0], rows = 12) {
  const vertices = [];
  const normals = [];
  const triangles = [];
  for (let i = 0; i <= rows; i++) {
    for (let j = 0; j <= 2 * rows; j++) {
      const [a, b] = [(Math.PI * i) / rows, (Math.PI * j) / rows];
      const n = [Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a)];
      normals.push(...n);
      vertices.push(...n.map((v, k) => at[k] + rad * v));
      if (i === rows || j === 2 * rows) continue;
      const k = i * (2 * rows + 1) + j;
      if (i > 0) triangles.push(k, k + 2 * rows + 1, k + 1);
      if (i < rows - 1) triangles.push(k + 1, k + 2 * rows + 1, k + 2 * rows + 2);
    }
  }
  return bentTriangles({ vertices, normals, triangles });
}

const OFF = 0.2; // the flat triangles of a ball of 10 mm with 12 rows are nearly so far off it

test('coarse meshes tell the gap between curved surfaces far closer than they follow them', () => {
  const apart = (gap) => staysApart(ball(10.3), ball(10, [0, 0, 0], 13), { gap, off: OFF, step: 3 });
  assert.equal(apart(0.285), true);
  assert.equal(apart(0.315), false);
});

test('a surface that comes too near on one side is found, whichever of the two is looked from', () => {
  const [skin, moved] = [ball(10.3), ball(10, [0.06, 0.03, 0], 13)];
  for (const [a, b] of [[skin, moved], [moved, skin]]) assert.equal(staysApart(a, b, { gap: 0.285, off: OFF, step: 3 }), false);
});

test('a small thing between the corners of a large flat triangle is found', () => {
  const flat = bentTriangles({ vertices: [-50, -50, 0, 50, -50, 0, 0, 60, 0], normals: [0, 0, 1, 0, 0, 1, 0, 0, 1], triangles: [0, 1, 2] });
  const near = (z) => staysApart(flat, ball(1, [3, 4, z]), { gap: 0.3, off: 0.05, step: 3 });
  assert.equal(near(1.2), false);
  assert.equal(near(1.4), true);
});
