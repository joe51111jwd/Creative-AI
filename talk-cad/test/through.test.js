import test from 'node:test';
import assert from 'node:assert/strict';
import { holdsPoint, meetingPlaces, meshed, surelyThrough, surfacesApart } from '../src/through.js';

// A box from one corner to the other, as twelve triangles.
function box([x, y, z], [X, Y, Z], inwards = false) {
  const p = [[x, y, z], [X, y, z], [X, Y, z], [x, Y, z], [x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z]];
  const sides = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  return sides.flatMap(([a, b, c, d]) => [[a, b, c], [a, c, d]]).map((abc) => (inwards ? abc.toReversed() : abc).map((i) => p[i]));
}
const solid = (...ends) => meshed(box(...ends));
const outer = solid([0, 0, 0], [40, 30, 20]);
const walls = meshed([...box([0, 0, 0], [40, 30, 20]), ...box([2, 2, 2], [38, 28, 18], true)]);
const through = (body, more = {}) => surelyThrough({ solid: body, outer, walls, gone: [], only: [], kept: [], ...more });
const bar = solid([10, 11, 7], [50, 17, 12]);

test('a bar from the space through the wall to the outside is found', () => {
  assert.equal(through(bar), true);
  assert.equal(through(solid([50, 11, 7], [10, 17, 12])), true, 'also when its triangles face inwards');
});

test('a bar that ends in the wall, comes from outside or only just sticks out is not', () => {
  assert.equal(through(solid([10, 11, 7], [39, 17, 12])), false);
  assert.equal(through(solid([39, 11, 7], [50, 17, 12])), false);
  assert.equal(through(solid([10, 11, 7], [40.1, 17, 12])), false);
  assert.equal(through(solid([-9, 11, 7], [40.1, 17, 12])), true, 'but it does on the other side');
  assert.equal(through(solid([2.5, 2.5, 7], [37.5, 27.5, 20.1])), false, 'also when a slanted line sees more of it');
});

test('what later cuts take away does not count, nor a wall that does not', () => {
  const hole = solid([36, 9, 5], [42, 19, 14]);
  assert.equal(through(bar, { gone: [hole] }), false);
  assert.equal(through(bar, { kept: [hole] }), false);
  assert.equal(through(bar, { only: [solid([-1, -1, -1], [39, 31, 21])] }), false);
  assert.equal(through(bar, { gone: [solid([36, 9, 5], [42, 12, 14])] }), true, 'part of it is left');
  assert.equal(through(bar, { gone: [solid([37, 11.01, 7.01], [41, 16.99, 11.99])] }), false, 'the sliver around a hole made for it');
});

test('a body of many triangles tells the same as one of few', () => {
  const finer = (list) => list.flatMap(([a, b, c]) => {
    const [ab, bc, ca] = [[a, b], [b, c], [c, a]].map(([p, q]) => p.map((v, k) => (v + q[k]) / 2));
    return [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]];
  });
  const fine = (body) => meshed(finer(finer(finer(body.triangles))));
  const more = { outer: fine(outer), walls: fine(walls) };
  assert.equal(through(fine(bar), more), true);
  assert.equal(through(fine(solid([10, 11, 7], [39, 17, 12])), more), false);
  assert.equal(through(bar, { ...more, gone: [fine(solid([36, 9, 5], [42, 19, 14]))] }), false);
});

test('surfaces are apart only where they surely do not meet', () => {
  assert.equal(surfacesApart(solid([5, 5, 5], [30, 20, 15]), outer), true);
  assert.equal(surfacesApart(solid([5, 5, 0.1], [30, 20, 15]), outer), false);
  assert.equal(surfacesApart(bar, outer), false);
  assert.equal(surfacesApart(solid([-5, -5, -5], [50, 40, 30]), outer), false, 'it goes around the other');
});

test('the places where surfaces may meet are told one by one', () => {
  const block = solid([0, 0, 0], [40, 30, 20]);
  assert.deepEqual(meetingPlaces(block, solid([0, 0, 20.3], [40, 30, 30]), Infinity), []);
  const table = meshed([...box([1, 1, 20], [5, 5, 30]), ...box([30, 20, 19], [35, 25, 30])]);
  const places = meetingPlaces(block, table, Infinity).sort((a, b) => a[0][0] - b[0][0]);
  assert.equal(places.length, 2);
  const holds = ([low, high], p) => p.every((v, k) => low[k] < v && v < high[k]);
  for (const p of [[1, 1, 20], [5, 5, 20]]) assert.ok(holds(places[0], p), 'where they touch');
  for (const p of [[30, 20, 20], [35, 25, 20]]) assert.ok(holds(places[1], p), 'where one goes into the other');
  assert.ok(places.every(([low, high]) => low[2] > 17 && high[2] < 22));
  assert.equal(meetingPlaces(block, table, 5), null, 'they are too large');
});

test('a point is in the material of a body, out of it, or too close to its surface to tell', () => {
  assert.equal(holdsPoint(walls, [1, 15, 10]), true);
  assert.equal(holdsPoint(walls, [20, 15, 10]), false, 'in the space inside');
  assert.equal(holdsPoint(walls, [50, 15, 10]), false);
  assert.equal(holdsPoint(walls, [0.01, 15, 10]), null);
});

test('a gap is seen whichever way two bodies are turned', () => {
  const turned = (list, deg) => {
    const [c, s] = [Math.cos(deg * Math.PI / 180), Math.sin(deg * Math.PI / 180)];
    return meshed(list.map((abc) => abc.map(([x, y, z]) => [x * c - y * s, x * s + y * c, z])));
  };
  const post = solid([-5, -5, 0], [5, 5, 20]);
  for (let deg = 0; deg < 360; deg += 15) {
    assert.equal(surfacesApart(turned(box([8, -1, 0], [20, 1, 20]), deg), post), true, `clear at ${deg}`);
    assert.equal(surfacesApart(turned(box([4, -1, 0], [20, 1, 20]), deg), post), false, `in it at ${deg}`);
  }
});

test('a thin pipe that goes slanted through the wall is found, one that ends in the wall is not', () => {
  // A square pipe of 6 mm with walls of 1 mm, 35 degrees off the way the wall faces.
  const pipe = (from, to) => {
    const [cos, sin] = [Math.cos(0.61), Math.sin(0.61)];
    const [a, b] = [[from, -3, -3], [to, 3, 3]];
    const ring = [...box(a, b), ...box([from, -2, -2], [to, 2, 2], true)].filter(([p, q, s]) => !(p[0] === q[0] && q[0] === s[0]));
    const ends = [from, to].flatMap((x, end) => [[-3, -3, 3, -2], [-3, 2, 3, 3], [-3, -2, -2, 2], [2, -2, 3, 2]].flatMap(([y, z, Y, Z]) => {
      const p = [[x, y, z], [x, Y, z], [x, Y, Z], [x, y, Z]];
      return [[p[0], p[1], p[2]], [p[0], p[2], p[3]]].map((abc) => (end ? abc : abc.toReversed()));
    }));
    return meshed([...ring, ...ends].map((abc) => abc.map(([x, y, z]) => [39 + x * cos - z * sin, 15 + y, 10 + x * sin + z * cos])));
  };
  assert.equal(through(pipe(-12, 20)), true);
  assert.equal(through(pipe(8, 20)), false);
  assert.equal(through(pipe(-12, 20), { gone: [solid([36, 0.5, 0.5], [41, 29.5, 19.5])] }), false, 'the wall is cut away there');
});
