import { test } from './part.js';
import assert from 'node:assert/strict';
import { coilMesh, shortestCoil, turnsWithLegs } from '../src/coil.js';
import { loadKernel } from './load-kernel.js';

const minus = (a, b) => a.map((v, k) => v - b[k]);
const plus = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
const dot = (a, b) => a.reduce((sum, v, k) => sum + v * b[k], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => a.map((v) => v / Math.hypot(...a));
const points = (list) => Array.from({ length: list.length / 3 }, (_, i) => [...list.subarray(i * 3, i * 3 + 3)]);
const boxOf = (list) => [Math.min, Math.max].map((pick) => [0, 1, 2].map((k) => list.reduce((v, p) => pick(v, p[k]), list[0][k])));

const SPRING = { d: 20, wire: 2, turns: 7.5 };
const TILTED = unit([1, -2, 0.7]);

// How far a point is from the nearest of the lines, given as pairs of points.
function offLines(p, ends) {
  let least = Infinity;
  for (let i = 0; i < ends.length; i += 2) {
    const along = minus(ends[i + 1], ends[i]);
    const t = Math.min(1, Math.max(0, dot(minus(p, ends[i]), along) / dot(along, along)));
    least = Math.min(least, Math.hypot(...minus(p, plus(ends[i], along, t))));
  }
  return least;
}

// How often the wire goes around the axis, followed along the long line, which comes first.
function turnsOf(mesh, from, dir) {
  const ends = points(mesh.lines);
  let angle = 0;
  for (let i = 0; i < ends.length && (!i || ends[i].join() === ends[i - 1].join()); i += 2) {
    const [a, b] = [ends[i], ends[i + 1]].map((p) => plus(minus(p, from), dir, -dot(minus(p, from), dir)));
    angle += Math.atan2(dot(cross(a, b), dir), dot(a, b));
  }
  return angle / (2 * Math.PI);
}

function isClosed({ vertices, normals, triangles }) {
  const at = points(vertices);
  const looks = points(normals);
  const ids = at.map((p) => p.join());
  const sides = new Map();
  let volume = 0;
  for (let i = 0; i < triangles.length; i += 3) {
    const three = [...triangles.subarray(i, i + 3)];
    const [a, b, c] = three.map((n) => at[n]);
    const out = cross(minus(b, a), minus(c, a));
    volume += dot(a, cross(b, c)) / 6;
    for (const n of three) assert.ok(dot(unit(out), looks[n]) > 0.9, `triangle ${i / 3} looks another way than its normals`);
    three.forEach((n, k) => {
      const side = `${ids[n]} ${ids[three[(k + 1) % 3]]}`;
      sides.set(side, (sides.get(side) ?? 0) + 1);
    });
  }
  for (const [side, count] of sides) {
    const [a, b] = side.split(' ');
    assert.ok(count === 1 && sides.get(`${b} ${a}`) === 1, `the side ${side} is not shared by two triangles`);
  }
  looks.forEach((n) => assert.ok(Math.abs(Math.hypot(...n) - 1) < 1e-5));
  return volume;
}

test('a coil takes the place of the spring that the kernel makes', async () => {
  const kernel = await loadKernel();
  const cases = [
    { axis: '+Z', dir: [0, 0, 1], at: [0, 0, 0], h: 30, d: 20, wire: 2, turns: 3 },
    { axis: '-X', dir: [-1, 0, 0], at: [5, -3, 8], h: 40, d: 12, wire: 1.5, turns: 7.5 },
    { axis: '+Y', dir: [0, 1, 0], at: [-10, 4, 0], h: 25, d: 30, wire: 1, turns: 4.25 },
    { axis: '-Y', dir: [0, -1, 0], at: [2, 4, 1], h: 12, d: 14, wire: 1.5, turns: 5, legs: [20, 12], angle: 70 },
    { axis: '+X', dir: [1, 0, 0], at: [0, 0, 0], h: 9, d: 14, wire: 1.5, turns: 3.2, legs: [9, 25] },
  ];
  for (const { axis, dir, at, h, ...spring } of cases) {
    const made = kernel.build({ name: 't', params: {}, notes: [], features: [{ id: 's', type: 'spring', axis, at, h, ...spring }] });
    assert.deepEqual(made.problems, []);
    const mesh = coilMesh(at, plus(at, dir, h), spring);
    const [got, want] = [mesh, made].map((m) => boxOf(points(m.vertices)).flat());
    got.forEach((v, i) => assert.ok(Math.abs(v - want[i]) < spring.wire / 10, `${axis}: box ${got}, wanted ${want}`));
    // Its lines follow the wire, so they also tell where it starts and which way it winds.
    const drawn = points(mesh.lines);
    for (const p of points(made.lines)) assert.ok(offLines(p, drawn) < spring.wire / 10, `${axis}: no line near ${p}`);
  }
});

test('a coil is closed and looks outwards, in any direction and with part turns', () => {
  for (const dir of [[0, 0, 1], [0, 0, -1], [1, 0, 0], [0, -1, 0], TILTED]) {
    for (const turns of [0.5, 1, 7.5]) {
      const spring = { ...SPRING, turns };
      const from = [3, 4, 5];
      const mesh = coilMesh(from, plus(from, dir, 40), spring);
      const wireLong = Math.hypot(2 * Math.PI * 9 * turns, 38);
      const want = Math.PI * wireLong;
      const volume = isClosed(mesh);
      assert.ok(Math.abs(volume / want - 1) < 0.04, `volume ${volume}, wanted ${want}`);
    }
  }
});

test('a coil with legs is closed, and they do not change with its length', () => {
  const spring = { ...SPRING, legs: [15, 25], angle: 40 };
  for (const dir of [[0, 0, 1], [0, -1, 0], TILTED]) {
    for (const long of [30, 60]) {
      const mesh = coilMesh([3, 4, 5], plus([3, 4, 5], dir, long), spring);
      const volume = isClosed(mesh);
      const turns = turnsWithLegs(7.5, 40);
      const want = Math.PI * (Math.hypot(2 * Math.PI * 9 * turns, long - 2) + 40);
      assert.ok(Math.abs(volume / want - 1) < 0.04, `volume ${volume}, wanted ${want}`);
    }
  }
});

test('the turns change as little as they can for the angle between the legs', () => {
  const cases = [[5, 180, 5], [5, 0, 4.5], [5, 90, 4.75], [5.2, 90, 5.25], [7.5, 0, 7.5], [7.5, 360, 7.5], [4.75, 270, 4.75], [0.3, 180, 1]];
  for (const [turns, angle, want] of cases) assert.ok(Math.abs(turnsWithLegs(turns, angle) - want) < 1e-9, `${turns} turns at ${angle}: ${turnsWithLegs(turns, angle)}`);
  assert.equal(shortestCoil({ d: 20, wire: 2, turns: 5, legs: [5, 5], angle: 90 }), 11.5);
});

test('a coil keeps its turns and its wire at half and at double length', () => {
  for (const long of [30, 60, 120]) {
    const mesh = coilMesh([1, 2, 3], plus([1, 2, 3], TILTED, long), SPRING);
    assert.ok(Math.abs(turnsOf(mesh, [1, 2, 3], TILTED) - 7.5) < 0.01);
    const heights = points(mesh.vertices).map((p) => dot(minus(p, [1, 2, 3]), TILTED));
    assert.ok(Math.abs(Math.min(...heights)) < 0.1 && Math.abs(Math.max(...heights) - long) < 0.1);
    const first = points(mesh.vertices).slice(0, 16);
    assert.ok(Math.abs(Math.hypot(...minus(first[0], first[8])) - 2) < 1e-4);
  }
});

test('a coil is never drawn shorter than with its turns touching', () => {
  assert.equal(shortestCoil(SPRING), 17);
  const shortest = coilMesh([0, 0, 0], [0, 0, 17], SPRING);
  assert.deepEqual(coilMesh([0, 0, 0], [0, 0, 5], SPRING), shortest);
  assert.deepEqual(coilMesh([0, 0, 0], [0, 0, 0], SPRING), shortest);
  isClosed(shortest);
});

test('a small tilt changes the picture only a little', () => {
  for (const dir of [[0, 0, 1], [0, 0, -1], [0, 1, 0], [-1, 0, 0]]) {
    const straight = points(coilMesh([0, 0, 0], dir.map((v) => v * 40), SPRING).vertices);
    for (const tilt of [[0.01, 0, 0], [0, 0.01, 0], [0, 0, 0.01]]) {
      const tilted = points(coilMesh([0, 0, 0], plus(dir, tilt).map((v) => v * 40), SPRING).vertices);
      straight.forEach((p, i) => assert.ok(Math.hypot(...minus(p, tilted[i])) < 1));
    }
  }
});

test('a coil of 20 turns takes less than 5 ms of processor time', () => {
  const took = Array.from({ length: 15 }, (_, i) => {
    const start = process.cpuUsage();
    coilMesh([0, 0, 0], [0, 0, 60 + i], { d: 20, wire: 2, turns: 20 });
    const { user, system } = process.cpuUsage(start);
    return (user + system) / 1000;
  }).sort((a, b) => a - b);
  assert.ok(took[7] < 5, `took ${took} ms`);
});
