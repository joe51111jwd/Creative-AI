import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keepsAway } from '../src/clear.js';

// The mesh of a surface over a square of `n` by `n` fields, from what gives the point and the normal at two shares.
function meshOf(at, n = 24) {
  const [vertices, normals, triangles] = [[], [], []];
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= n; j++) {
      const [p, out] = at(i / n, j / n);
      vertices.push(...p);
      normals.push(...out);
    }
  }
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const a = i * (n + 1) + j;
      triangles.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
    }
  }
  return { vertices, normals, triangles };
}
const joined = (...meshes) => meshes.reduce((all, m) => ({
  vertices: [...all.vertices, ...m.vertices],
  normals: [...all.normals, ...m.normals],
  triangles: [...all.triangles, ...m.triangles.map((i) => i + all.vertices.length / 3)],
}));
// Half a round wall, seen from outside, or with `way` -1 from inside.
const round = (radius, way = 1) => meshOf((s, t) => {
  const out = [Math.cos(s * Math.PI), Math.sin(s * Math.PI), 0];
  return [[out[0] * radius, out[1] * radius, t * 6], out.map((v) => v * way)];
});
const flat = (z, up = 1) => meshOf((s, t) => [[s * 9, t * 9, z], [0, 0, up]], 2);

test('a skin around a round or flat piece is clear when it is the gap away, and not when it is nearer', () => {
  assert.equal(keepsAway(round(5.4), round(5), 0.4), true);
  assert.equal(keepsAway(round(5.36), round(5), 0.4), false);
  assert.equal(keepsAway(flat(0.4), flat(0), 0.4), true);
  assert.equal(keepsAway(flat(0.37), flat(0), 0.4), false);
});

test('a hollow has to be wider than the gap', () => {
  assert.equal(keepsAway(round(1.6, -1), round(2, -1), 0.4), true);
  assert.equal(keepsAway(round(0.1, -1), round(0.5, -1), 0.4), false);
  assert.equal(keepsAway(round(0.1, -1), round(0.3, -1), 0.4), false);
});

test('another part of the piece that faces the skin has to stay away too, also between the corners of its mesh', () => {
  assert.equal(keepsAway(flat(0.4), joined(flat(0), flat(2, -1)), 0.4), true);
  assert.equal(keepsAway(flat(0.4), joined(flat(0), flat(0.7, -1)), 0.4), false);
  const tip = meshOf((s, t) => [[2 + s * 0.1, 2 + t * 0.1, 0.7], [0, 0, -1]], 1);
  assert.equal(keepsAway(flat(0.4), joined(flat(0), tip), 0.4), false);
});

test('a mesh that is too coarse for the gap tells nothing', () => {
  const coarse = (radius) => meshOf((s, t) => {
    const out = [Math.cos(s * Math.PI), Math.sin(s * Math.PI), 0];
    return [[out[0] * radius, out[1] * radius, t * 6], out];
  }, 3);
  assert.equal(keepsAway(coarse(5.4), coarse(5), 0.4), false);
  assert.equal(keepsAway({ vertices: [], normals: [], triangles: [] }, flat(0), 0.4), false);
});
