// Finds where two pieces first run into each other while a joint moves. Plain logic with no
// DOM and no kernel: it only needs the triangles of the pieces and how the joints move them.
//
// How deep a piece is in another is how far a point of its surface lies under the surface of
// the other. So a sheet thinner than twice DEEP is only found by what goes into the other piece.

import { drive, pointAt } from './linkage.js';
import { leadersOf, movedBy } from './model.js';

// Bodies that only touch may still share a sliver: less deep than this in mm, or smaller in mm3.
export const SLIVER = { deep: 0.05, volume: 1 };
// An overlap that comes on the way is a fit, not a hit, while it slides along the surface and stays
// thinner than `deep` in mm, and than this share of the material there: a pin through a sheet is half
// of it deep. Where a face is round its flat facets may go in further, up to `facets` of the smaller piece.
const THIN = { deep: 0.5, material: 0.4, facets: 1 / 200 };
const ROUND = 0.3; // radians: faces that meet at less than this are the facets of a round one
const ALONG = 0.2; // sine of the angle between the way and the surface: up to this it slides along it
const DEEP = 0.3; // mm: pieces that go into each other by more than this run into each other
const FIRST = 0.1; // mm: from this deep on they are said to have met, once they are known to go in DEEP
const MORE = 1.25; // times as deep as at the start is still the same fit
const STRIDE = 1; // mm that a corner of a piece may go in one step, so that no wall is jumped over
const [FEWEST, MOST] = [90, 1000]; // steps over the whole way of a joint
const CLOSE = { slide: 0.1, hinge: 0.25 }; // mm or degrees that the answer is narrowed down to
const LONG = 2; // mm: the corners speak for an edge that is no longer than this
const LEAF = 4; // triangles in the smallest boxes
const EPS = 1e-9;
const RAY = [0.5377, 0.3129, 0.7829]; // askew, so that it does not run along the faces of a part

// ---------- a mesh with its tree of boxes ----------

// `vertices` and `triangles` are flat lists, as the kernel makes them, with the triangles
// facing outwards. Corners at the same place are joined, as every face brings its own.
function meshOf({ name, vertices, triangles }) {
  const places = new Map();
  const points = [];
  const joined = Array.from({ length: vertices.length / 3 }, (_, i) => {
    const p = [0, 1, 2].map((k) => vertices[i * 3 + k]);
    const key = p.map((v) => Math.round(v * 1e4)).join();
    if (!places.has(key)) {
      places.set(key, places.size);
      points.push(...p);
    }
    return places.get(key);
  });
  const at = Float64Array.from(points);
  const tris = Int32Array.from(triangles, (i) => joined[i]);

  // Every edge belongs to one of its triangles, so that it is looked at once.
  const edges = [];
  const own = new Int32Array(tris.length).fill(-1);
  const around = Array.from({ length: places.size }, () => []); // the edges at each corner
  const known = new Map();
  const pairs = []; // the two triangles at each edge, by the corner that the edge starts from
  tris.forEach((a, i) => {
    const b = tris[i % 3 === 2 ? i - 2 : i + 1];
    const key = Math.min(a, b) * places.size + Math.max(a, b);
    if (a === b) return;
    if (known.has(key)) {
      pairs.push([known.get(key), i]);
      return;
    }
    known.set(key, i);
    own[i] = edges.length;
    around[a].push(edges.length);
    around[b].push(edges.length);
    edges.push([a, b]);
  });
  const ends = Int32Array.from(edges.flat());

  // The loose parts that the mesh is made of, each by one of its corners.
  const part = new Int32Array(places.size).fill(-1);
  const parts = [];
  for (const first of new Set(tris)) {
    if (part[first] >= 0) continue;
    const todo = [first];
    part[first] = parts.length;
    while (todo.length) {
      for (const e of around[todo.pop()]) {
        for (const v of edges[e]) {
          if (part[v] >= 0) continue;
          part[v] = parts.length;
          todo.push(v);
        }
      }
    }
    parts.push(first);
  }
  // Room for depth() to note where the edges cross another mesh, see noteCrossings(), and a triangle near each corner inside.
  const crossings = { last: new Int32Array(edges.length).fill(-1), edges: [], count: 0, far: [], out: [], triangle: [], before: [] };
  const guesses = new Int32Array(places.size);
  const outlines = outlinesOf(at, tris);
  const sags = sagsOf(at, tris, outlines.normals, pairs);
  return { name, at, tris, ends, own, around, part, parts, crossings, guesses, sags, ...outlines, ...treeOf(at, tris) };
}

// How far the facets around each corner may be from the round face that they stand for, or 0 where all is flat.
function sagsOf(at, tris, normals, pairs) {
  const sags = new Float64Array(at.length / 3);
  for (const [i, j] of pairs) {
    const [n, m] = [i, j].map((c) => normals.subarray(c - (c % 3), c - (c % 3) + 3));
    const [long, wide] = [Math.hypot(...n), Math.hypot(...m)];
    const turn = Math.acos(Math.min(1, (n[0] * m[0] + n[1] * m[1] + n[2] * m[2]) / (long * wide)));
    if (!(turn > 1e-3 && turn < ROUND)) continue;
    const [a, b] = [tris[i], tris[i % 3 === 2 ? i - 2 : i + 1]];
    const edge = Math.hypot(...[0, 1, 2].map((k) => at[a * 3 + k] - at[b * 3 + k]));
    const sag = (Math.min(long, wide) / edge / 2) * Math.tan(turn / 4); // of an arc over the narrower facet
    for (const v of [a, b]) sags[v] = Math.max(sags[v], sag);
  }
  return sags;
}

// The box around the triangles order[from] to order[to].
function boxAround(at, tris, order, from, to) {
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = from; i < to; i++) {
    for (let j = order[i] * 3, end = j + 3; j < end; j++) {
      const v = tris[j] * 3;
      for (let k = 0; k < 3; k++) {
        const value = at[v + k];
        if (value < box[k]) box[k] = value;
        if (value > box[k + 3]) box[k + 3] = value;
      }
    }
  }
  return box;
}

// The boxes, six numbers each: the lowest corner and the highest. Box n holds the triangles
// order[from[n]] to order[to[n]], and next[n] is the first of its two halves, or 0. It is a half
// of box whole[n], level[n] boxes below the first, and triangle t is in the smallest box leaf[t].
function treeOf(at, tris) {
  const count = tris.length / 3;
  const order = Int32Array.from({ length: count }, (_, i) => i);
  const middles = Float64Array.from({ length: count * 3 }, (_, i) => {
    const [t, k] = [i - (i % 3), i % 3];
    return at[tris[t] * 3 + k] + at[tris[t + 1] * 3 + k] + at[tris[t + 2] * 3 + k];
  });
  // Sorted once along each axis. A box is halved by its own part of one list, and the other two are split to match,
  // so that each part stays sorted and no box has to be sorted again.
  const sorted = [0, 1, 2].map((k) => order.slice().sort((a, b) => middles[a * 3 + k] - middles[b * 3 + k]));
  const second = new Uint8Array(count); // whether a triangle goes to the second half
  const spare = new Int32Array(count);
  const [boxes, from, to, next, whole, level] = [[], [0], [count], [], [0], [0]];
  const leaf = new Int32Array(count);
  for (let n = 0; n < from.length; n++) {
    const box = boxAround(at, tris, sorted[0], from[n], to[n]);
    boxes.push(...box);
    next.push(0);
    if (to[n] - from[n] <= LEAF) {
      for (let i = from[n]; i < to[n]; i++) leaf[sorted[0][i]] = n;
      continue;
    }
    const sides = [0, 1, 2].map((k) => box[k + 3] - box[k]);
    const k = sides.indexOf(Math.max(...sides));
    const half = (from[n] + to[n]) >> 1;
    for (let i = from[n]; i < to[n]; i++) second[sorted[k][i]] = i < half ? 0 : 1;
    for (const list of sorted) {
      if (list === sorted[k]) continue;
      let [low, high] = [from[n], 0];
      for (let i = from[n]; i < to[n]; i++) {
        if (second[list[i]]) spare[high++] = list[i];
        else list[low++] = list[i];
      }
      for (let i = 0; i < high; i++) list[low + i] = spare[i];
    }
    next[n] = from.length;
    from.push(from[n], half);
    to.push(half, to[n]);
    whole.push(n, n);
    level.push(level[n] + 1, level[n] + 1);
  }
  const [starts, stops, halves, wholes, levels] = [from, to, next, whole, level].map((list) => Int32Array.from(list));
  return { boxes: Float64Array.from(boxes), order: sorted[0], leaf, from: starts, to: stops, next: halves, whole: wholes, level: levels };
}

// ---------- one point and one mesh ----------

// How far a point is from the line between two corners, squared: w from the first, u from there to the second.
function offEdge(wx, wy, wz, ux, uy, uz) {
  const share = Math.min(Math.max((wx * ux + wy * uy + wz * uz) / (ux * ux + uy * uy + uz * uz), 0), 1) || 0;
  const [x, y, z] = [wx - share * ux, wy - share * uy, wz - share * uz];
  return x * x + y * y + z * z;
}

// How far a point is from the triangle whose corners start at t, squared.
function offTriangle(x, y, z, at, tris, t) {
  const a = tris[t] * 3;
  const b = tris[t + 1] * 3;
  const c = tris[t + 2] * 3;
  const ux = at[b] - at[a], uy = at[b + 1] - at[a + 1], uz = at[b + 2] - at[a + 2];
  const vx = at[c] - at[a], vy = at[c + 1] - at[a + 1], vz = at[c + 2] - at[a + 2];
  const wx = x - at[a], wy = y - at[a + 1], wz = z - at[a + 2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const full = nx * nx + ny * ny + nz * nz;
  const s = ((wy * vz - wz * vy) * nx + (wz * vx - wx * vz) * ny + (wx * vy - wy * vx) * nz) / full;
  const r = ((uy * wz - uz * wy) * nx + (uz * wx - ux * wz) * ny + (ux * wy - uy * wx) * nz) / full;
  if (s >= 0 && r >= 0 && s + r <= 1) return (wx * nx + wy * ny + wz * nz) ** 2 / full;
  return Math.min(offEdge(wx, wy, wz, ux, uy, uz), offEdge(wx, wy, wz, vx, vy, vz), offEdge(wx - ux, wy - uy, wz - uz, vx - ux, vy - uy, vz - uz));
}

// The same for the box whose six numbers start at o.
function offBox(x, y, z, boxes, o) {
  const dx = Math.max(boxes[o] - x, 0, x - boxes[o + 3]);
  const dy = Math.max(boxes[o + 1] - y, 0, y - boxes[o + 4]);
  const dz = Math.max(boxes[o + 2] - z, 0, z - boxes[o + 5]);
  return dx * dx + dy * dy + dz * dz;
}

const stack = new Int32Array(256); // the boxes still to look in: at most one for each time a mesh is halved, and one more

// How far p is from the surface, or 0 as soon as that is known to be no more than `least`.
// `guess` is a triangle that is likely to be near. Infinity when it is further than `reach`.
const nearest = { triangle: 0 };
function offSurface(mesh, p, least, guess, reach = Infinity) {
  const { at, tris, boxes, order, leaf, from, to, next, whole, level } = mesh;
  const x = p[0], y = p[1], z = p[2];
  const small = least * least;
  let best = offTriangle(x, y, z, at, tris, guess);
  nearest.triangle = guess;
  if (best <= small) return 0;
  const far = reach * reach;
  best = Math.min(best, far);
  // From the smallest box around the guess outwards: each time the other half of the box around it.
  let up = leaf[guess / 3];
  let left = level[up] + 1;
  stack[left - 1] = up;
  for (let i = left - 2; i >= 0; i--) {
    const first = next[whole[up]];
    stack[i] = up === first ? first + 1 : first;
    up = whole[up];
  }
  while (left) {
    const n = stack[--left];
    if (offBox(x, y, z, boxes, n * 6) >= best) continue;
    const half = next[n];
    if (half) {
      const one = offBox(x, y, z, boxes, half * 6);
      const two = offBox(x, y, z, boxes, half * 6 + 6);
      const swap = one < two ? 1 : 0; // the nearer half is looked in first
      if (Math.max(one, two) < best) stack[left++] = half + swap;
      if (Math.min(one, two) < best) stack[left++] = half + 1 - swap;
      continue;
    }
    for (let i = from[n]; i < to[n]; i++) {
      const off = offTriangle(x, y, z, at, tris, order[i] * 3);
      if (off >= best) continue;
      best = off;
      nearest.triangle = order[i] * 3;
    }
    if (best <= small) return 0;
  }
  return best < far ? Math.sqrt(best) : Infinity;
}

// Where the line from p along d goes through a triangle, in lengths of d: Infinity when it
// does not. `way.out` tells whether it leaves the piece there.
const way = { out: false };
function meets(px, py, pz, dx, dy, dz, at, a, b, c) {
  const ux = at[b] - at[a], uy = at[b + 1] - at[a + 1], uz = at[b + 2] - at[a + 2];
  const vx = at[c] - at[a], vy = at[c + 1] - at[a + 1], vz = at[c + 2] - at[a + 2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const slope = dx * nx + dy * ny + dz * nz;
  if (slope * slope <= 1e-20 * (dx * dx + dy * dy + dz * dz) * (nx * nx + ny * ny + nz * nz)) return Infinity; // runs along it
  const wx = px - at[a], wy = py - at[a + 1], wz = pz - at[a + 2];
  const qx = wy * dz - wz * dy, qy = wz * dx - wx * dz, qz = wx * dy - wy * dx;
  const s = -(vx * qx + vy * qy + vz * qz) / slope;
  const t = (ux * qx + uy * qy + uz * qz) / slope;
  if (!(s >= -EPS && t >= -EPS && s + t <= 1 + EPS)) return Infinity;
  way.out = slope > 0;
  return -(wx * nx + wy * ny + wz * nz) / slope;
}

function rayMeetsBox(x, y, z, boxes, o) {
  const near = Math.max(0, (boxes[o] - x) / RAY[0], (boxes[o + 1] - y) / RAY[1], (boxes[o + 2] - z) / RAY[2]);
  return near <= Math.min((boxes[o + 3] - x) / RAY[0], (boxes[o + 4] - y) / RAY[1], (boxes[o + 5] - z) / RAY[2]) + EPS;
}

// Whether p is in the piece: a line from there leaves it once more than it goes in.
function isInside({ at, tris, boxes, order, from, to, next }, p) {
  const x = p[0], y = p[1], z = p[2];
  if (offBox(x, y, z, boxes, 0) > 0) return false;
  let out = 0;
  let left = 0;
  stack[left++] = 0;
  while (left) {
    const n = stack[--left];
    if (!rayMeetsBox(x, y, z, boxes, n * 6)) continue;
    if (next[n]) {
      stack[left++] = next[n];
      stack[left++] = next[n] + 1;
      continue;
    }
    for (let i = from[n]; i < to[n]; i++) {
      const t = order[i] * 3;
      const far = meets(x, y, z, RAY[0], RAY[1], RAY[2], at, tris[t] * 3, tris[t + 1] * 3, tris[t + 2] * 3);
      if (far > 0 && far < Infinity) out += way.out ? 1 : -1;
    }
  }
  return out > 0;
}

// ---------- two meshes ----------

// A turn and a shift: { r, t }, with r in rows.
const put = ({ r, t }, x, y, z) => [0, 1, 2].map((k) => r[k * 3] * x + r[k * 3 + 1] * y + r[k * 3 + 2] * z + t[k]);
const back = ({ r, t }, p) => [0, 1, 2].map((k) => r[k] * (p[0] - t[0]) + r[k + 3] * (p[1] - t[1]) + r[k + 6] * (p[2] - t[2]));

// The box around each triangle and its direction, not of length 1, three numbers a triangle.
function outlinesOf(at, tris, spans = new Float64Array(tris.length * 2), normals = new Float64Array(tris.length)) {
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t] * 3, b = tris[t + 1] * 3, c = tris[t + 2] * 3;
    for (let k = 0; k < 3; k++) {
      const p = at[a + k], q = at[b + k], r = at[c + k];
      spans[t * 2 + k] = Math.min(p, q, r) - EPS;
      spans[t * 2 + k + 3] = Math.max(p, q, r) + EPS;
      const l = (k + 1) % 3, m = (k + 2) % 3;
      normals[t + k] = (at[b + l] - at[a + l]) * (at[c + m] - at[a + m]) - (at[b + m] - at[a + m]) * (at[c + l] - at[a + l]);
    }
  }
  return { spans, normals };
}

const wrap = (into, o, from, p) => {
  for (let k = 0; k < 3; k++) {
    if (from[p + k] < into[o + k]) into[o + k] = from[p + k];
    if (from[p + k + 3] > into[o + k + 3]) into[o + k + 3] = from[p + k + 3];
  }
};

// A mesh where `turn` puts it, with its boxes fitted anew. The next call for the same mesh writes over it.
function movedMesh(mesh, turn) {
  const { r, t } = turn;
  const { tris, order, from, to, next } = mesh;
  mesh.moved ??= { ...mesh, at: mesh.at.slice(), spans: mesh.spans.slice(), normals: mesh.normals.slice(), boxes: mesh.boxes.slice() };
  const { at, spans, normals, boxes } = mesh.moved;
  for (let i = 0; i < at.length; i += 3) {
    const x = mesh.at[i], y = mesh.at[i + 1], z = mesh.at[i + 2];
    for (let k = 0; k < 3; k++) at[i + k] = r[k * 3] * x + r[k * 3 + 1] * y + r[k * 3 + 2] * z + t[k];
  }
  outlinesOf(at, tris, spans, normals);
  for (let n = from.length - 1; n >= 0; n--) { // the halves come after the whole
    const o = n * 6;
    for (let k = 0; k < 6; k++) boxes[o + k] = k < 3 ? Infinity : -Infinity;
    if (next[n]) {
      wrap(boxes, o, boxes, next[n] * 6);
      wrap(boxes, o, boxes, next[n] * 6 + 6);
    } else for (let i = from[n]; i < to[n]; i++) wrap(boxes, o, spans, order[i] * 6);
  }
  return mesh.moved;
}

function apart(p, i, q, j) {
  return p[i] > q[j + 3] || q[j] > p[i + 3] || p[i + 1] > q[j + 4] || q[j + 1] > p[i + 4] || p[i + 2] > q[j + 5] || q[j + 2] > p[i + 5];
}

// Calls `each` with the triangles of a and b whose boxes meet, both in the same place.
function nearby(a, b, each) {
  const todo = [0, 0];
  while (todo.length) {
    const m = todo.pop();
    const n = todo.pop();
    if (apart(a.boxes, n * 6, b.boxes, m * 6)) continue;
    if (a.next[n] && (!b.next[m] || a.to[n] - a.from[n] >= b.to[m] - b.from[m])) {
      todo.push(a.next[n], m, a.next[n] + 1, m);
    } else if (b.next[m]) {
      todo.push(n, b.next[m], n, b.next[m] + 1);
    } else {
      for (let i = a.from[n]; i < a.to[n]; i++) {
        const t = a.order[i] * 3;
        if (apart(a.spans, t * 2, b.boxes, m * 6)) continue;
        for (let j = b.from[m]; j < b.to[m]; j++) {
          const s = b.order[j] * 3;
          if (!apart(a.spans, t * 2, b.spans, s * 2)) each(t, s);
        }
      }
    }
  }
}

const boxesMeet = (p, q) => [0, 1, 2].every((k) => p[k] <= q[k + 3] && q[k] <= p[k + 3]);

function boxAt({ boxes }, turn) {
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const p of cornersOf(boxes).map((c) => put(turn, ...c))) {
    p.forEach((v, k) => {
      box[k] = Math.min(box[k], v);
      box[k + 3] = Math.max(box[k + 3], v);
    });
  }
  return box;
}

const cornersOf = (box) => Array.from({ length: 8 }, (_, i) => [0, 1, 2].map((k) => box[k + ((i >> k) & 1) * 3]));

// Whether a triangle lies wholly on one side of the plane of another or in it, so that they do not cross.
// `offs` gets how far its corners are from that plane, in lengths of the normal, for noteCrossings().
const offs = [new Float64Array(3), new Float64Array(3)];
function besides({ at, tris }, t, other, s, offs) {
  const a = other.tris[s] * 3;
  const x = other.at[a], y = other.at[a + 1], z = other.at[a + 2];
  const nx = other.normals[s], ny = other.normals[s + 1], nz = other.normals[s + 2];
  const slack = 1e-5 * Math.sqrt(nx * nx + ny * ny + nz * nz);
  let sides = 0;
  let flat = true;
  for (let i = t; i < t + 3; i++) {
    const v = tris[i] * 3;
    const off = (at[v] - x) * nx + (at[v + 1] - y) * ny + (at[v + 2] - z) * nz;
    offs[i - t] = off;
    const side = off > slack ? 1 : off < -slack ? 2 : 3;
    sides |= side;
    if (side !== 3) flat = false;
  }
  return flat || sides !== 3;
}

// How far two corners are apart. Math.hypot() is many times slower.
function lengthOf(at, p, q) {
  const x = at[q * 3] - at[p * 3], y = at[q * 3 + 1] - at[p * 3 + 1], z = at[q * 3 + 2] - at[p * 3 + 2];
  return Math.sqrt(x * x + y * y + z * z);
}

// Notes where the edges of triangle t cross triangle s of another mesh: how far along, whether
// the edge leaves the other piece there, and s. `last` has the last one of each edge, or -1,
// and `before` the one before that.
function noteCrossings({ at, own, ends, crossings }, t, other, s, offs) {
  for (let i = 0; i < 3; i++) {
    const e = own[t + i];
    if (e < 0) continue;
    // Quicker to see than where it would cross: both ends are well on one side of the plane.
    const one = offs[i], two = offs[i === 2 ? 0 : i + 1];
    if (one * two > 0 && !(Math.abs(one) <= 1e-6 * Math.abs(two) || Math.abs(two) <= 1e-6 * Math.abs(one))) continue;
    const p = ends[e * 2] * 3, q = ends[e * 2 + 1] * 3;
    const far = meets(at[p], at[p + 1], at[p + 2], at[q] - at[p], at[q + 1] - at[p + 1], at[q + 2] - at[p + 2], other.at, other.tris[s] * 3, other.tris[s + 1] * 3, other.tris[s + 2] * 3);
    if (far < -EPS || far > 1 + EPS) continue;
    const { last, edges } = crossings;
    if (last[e] < 0) edges.push(e);
    const c = crossings.count++;
    crossings.before[c] = last[e];
    last[e] = c;
    crossings.far[c] = far;
    crossings.out[c] = way.out;
    crossings.triangle[c] = s;
  }
}

// The lists keep their length and are written over, as growing them anew at every step takes long.
function forgetCrossings(crossings) {
  for (const e of crossings.edges) crossings.last[e] = -1;
  crossings.edges.length = 0;
  crossings.count = 0;
}

// Where the last depth() found the deepest point and in which mesh, the direction of the surface
// nearest to it, and how much of the depth may come from the facets there.
const deepest = { at: null, other: null, normal: null, sag: 0 };

// How deep two pieces are in each other when `turn` puts a in the place of b. Anything no
// deeper than `least` counts as that, and it stops looking as soon as it finds more than `enough`.
function depth(a, b, turn, least, enough) {
  if (!boxesMeet(boxAt(a, turn), b.boxes)) return least;
  const moved = movedMesh(a, turn);
  forgetCrossings(moved.crossings);
  forgetCrossings(b.crossings);
  nearby(moved, b, (t, s) => {
    if (besides(moved, t, b, s, offs[0]) || besides(b, s, moved, t, offs[1])) return;
    noteCrossings(moved, t, b, s, offs[0]);
    noteCrossings(b, s, moved, t, offs[1]);
  });
  let most = least;
  for (const [mesh, other] of [[moved, b], [b, moved]]) {
    const { at, ends, around, guesses, sags, crossings: { last, edges, far, out, triangle, before } } = mesh;
    const on = (e, far) => {
      const p = ends[e * 2], q = ends[e * 2 + 1];
      const mix = (k) => at[p * 3 + k] + (at[q * 3 + k] - at[p * 3 + k]) * far;
      return [mix(0), mix(1), mix(2)];
    };
    const corner = (v) => [at[v * 3], at[v * 3 + 1], at[v * 3 + 2]];
    const sagOn = (e) => Math.max(sags[ends[e * 2]], sags[ends[e * 2 + 1]]);
    // False when the point turns out not to be in the other piece at all.
    const look = (p, guess, sag) => {
      // How far exactly comes last, as that is a long search for a point in the middle of a hole.
      if (offSurface(other, p, most, guess, most + EPS) <= most) return true;
      if (!isInside(other, p)) return false;
      const off = offSurface(other, p, most, guess);
      if (off > most) {
        most = off;
        deepest.at = p;
        deepest.other = other;
        deepest.normal = [0, 1, 2].map((k) => other.normals[nearest.triangle + k]);
        deepest.sag = Math.max(sag, ...[0, 1, 2].map((k) => other.sags[other.tris[nearest.triangle + k]]));
      }
      return true;
    };

    const todo = [];
    guesses.fill(-1);
    const inside = (v, guess) => {
      if (guesses[v] >= 0) return;
      guesses[v] = guess;
      todo.push(v);
    };
    const met = new Set(); // the loose parts that go through the surface of the other piece
    const list = [];
    for (const e of edges) {
      const p = ends[e * 2], q = ends[e * 2 + 1];
      met.add(mesh.part[p]);
      list.length = 0;
      for (let c = last[e]; c >= 0; c = before[c]) {
        let i = list.length; // in order from the start: there are only a few
        list.push(c);
        for (; i > 0 && far[list[i - 1]] > far[c]; i--) list[i] = list[i - 1];
        list[i] = c;
      }
      const long = lengthOf(at, p, q);
      for (let i = 0; i <= list.length; i++) {
        const [starts, stops] = [i > 0, i < list.length]; // whether the edge crosses the surface at either end
        if (!(starts && !out[list[i - 1]]) && !(stops && out[list[i]])) continue;
        const from = starts ? far[list[i - 1]] : 0;
        const to = stops ? far[list[i]] : 1;
        const near = triangle[list[stops ? i : i - 1]];
        const span = (to - from) * long;
        for (let share = 0.25; share < 1; share += 0.25) {
          // No point is further from the surface than from an end where the edge crosses that.
          const deepest = Math.min(starts ? share * span : Infinity, stops ? (1 - share) * span : Infinity);
          if (deepest <= most) continue;
          const k = from + (to - from) * share;
          const x = at[p * 3] + (at[q * 3] - at[p * 3]) * k, y = at[p * 3 + 1] + (at[q * 3 + 1] - at[p * 3 + 1]) * k, z = at[p * 3 + 2] + (at[q * 3 + 2] - at[p * 3 + 2]) * k;
          if (offTriangle(x, y, z, other.at, other.tris, near) > most * most) look([x, y, z], near, sagOn(e)); // most points are this near
        }
        if (most > enough) return most;
        if (!starts) inside(p, near);
        if (!stops) inside(q, near);
      }
    }
    mesh.parts.forEach((v, i) => {
      if (!met.has(i) && isInside(other, corner(v))) inside(v, 0);
    });
    // From the corners inside on to all that are joined to them without a crossing.
    while (todo.length) {
      const v = todo.pop();
      const within = look(corner(v), guesses[v], sags[v]);
      const near = nearest.triangle;
      if (most > enough) return most;
      if (!within) continue;
      for (const e of around[v]) {
        if (last[e] >= 0) continue;
        const next = ends[e * 2] === v ? ends[e * 2 + 1] : ends[e * 2];
        if (guesses[next] >= 0) continue;
        // Both corners of a long edge may lie on the surface with only its middle inside.
        if (lengthOf(at, v, next) > LONG) look(on(e, 0.5), near, sagOn(e));
        inside(next, near);
      }
    }
    if (most > enough) return most;
  }
  return most;
}

// ---------- the way of a joint ----------

// Where the joints put a group.
function turnOf(joints, values, group) {
  const t = pointAt(joints, values, group, [0, 0, 0]);
  const axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((p) => pointAt(joints, values, group, p).map((v, k) => v - t[k]));
  return { r: [0, 1, 2].flatMap((k) => axes.map((axis) => axis[k])), t };
}

// The same for a group as another one sees it.
function between(a, b) {
  const column = (c) => back({ r: b.r, t: [0, 0, 0] }, [a.r[c], a.r[c + 3], a.r[c + 6]]);
  const columns = [0, 1, 2].map(column);
  return { r: [0, 1, 2].flatMap((k) => columns.map((v) => v[k])), t: back(b, a.t) };
}

// How far the deepest point came from one turn to the next, and whether that was along the surface there.
function wayIn(from, to) {
  const { at, normal } = deepest;
  const old = put(from, ...back(to, at));
  const move = at.map((v, k) => v - old[k]);
  const far = Math.hypot(...move);
  return { far, along: Math.abs(move.reduce((sum, v, k) => sum + v * normal[k], 0)) <= ALONG * far * Math.hypot(...normal) };
}

// How thick the material is around the deepest point, straight through from the surface nearest to it.
function thickness(deep) {
  const { at: p, other: { at, tris }, normal } = deepest;
  const d = normal.map((v) => -v / Math.hypot(...normal));
  let through = Infinity;
  for (let t = 0; t < tris.length; t += 3) {
    const far = meets(...p, ...d, at, tris[t] * 3, tris[t + 1] * 3, tris[t + 2] * 3);
    if (far > 0 && far < through && way.out) through = far;
  }
  return deep + through;
}

const same = (p, q) => p.r.every((v, i) => Math.abs(v - q.r[i]) < EPS) && p.t.every((v, i) => Math.abs(v - q.t[i]) < 1e-6);

// Whether a tie joins two groups: a pin in its hole, or two gears. Two joints that both move a third one are not joined to each other.
const tied = ({ joints, ties }, a, b) => ties.some((tie) => {
  const groupOf = (id) => joints.find((j) => j.id === id).group;
  const pairs = tie.groups ? [tie.groups] : leadersOf(tie).map((id) => [groupOf(id), groupOf(movedBy(tie))]);
  return pairs.some((groups) => [a, b].every((name) => groups.some((g) => (g || '') === (name || ''))));
});

// The pairs of meshes that are not tied to each other, by their places in the list.
const pairsOf = (mechanism, full) => full.flatMap((a, i) => full.slice(i + 1).flatMap((b, k) => (tied(mechanism, a.name, b.name) ? [] : [{ a: i, b: i + 1 + k }])));

const sizeOf = ({ boxes }) => Math.hypot(...[0, 1, 2].map((k) => boxes[k + 3] - boxes[k]));

// How deep a fit of two meshes may be at the deepest point, which is `deep` in the other piece. `off` is as in findTouch().
const thinAt = (a, b, deep, off) => Math.min(
  THIN.deep + (deepest.sag && Math.max(off, Math.min(deepest.sag, THIN.facets * Math.min(sizeOf(a), sizeOf(b))))),
  THIN.material * thickness(deep),
);

const prepared = new WeakMap(); // the vertices of a piece -> its mesh, as a pose is looked at each time that a joint comes to rest

// Finds the pieces that are in each other with the joints at `values`, by joint id, and gives [{ groups: [a, b], deep }],
// the deepest first. What is no deeper than a fit, or than where the pieces were modelled, is left out, and so are tied
// pieces. `meshes`, `mechanism` and `off` are as in findTouch(), and it pauses after each pair, so that it can be stopped.
export function* findInPose(meshes, mechanism, values, off = 0) {
  const { joints } = mechanism;
  const full = meshes.filter((m) => m.triangles.length).map((m) => {
    if (!prepared.has(m.vertices)) prepared.set(m.vertices, meshOf(m));
    return { mesh: prepared.get(m.vertices), name: m.name };
  });
  const closed = Object.fromEntries(joints.map((j) => [j.id, 0]));
  const [still, turns] = [closed, values].map((at) => full.map(({ name }) => turnOf(joints, at, name)));
  const found = [];
  for (const { a, b } of pairsOf(mechanism, full)) {
    const [before, now] = [still, turns].map((list) => between(list[a], list[b]));
    if (same(before, now)) continue;
    yield;
    const [one, two] = [full[a].mesh, full[b].mesh];
    const deep = depth(one, two, now, DEEP, Infinity);
    if (deep <= DEEP) continue;
    const fit = Math.max(DEEP, thinAt(one, two, deep, off));
    if (deep > fit && deep > depth(one, two, before, 0, Infinity) * MORE + fit) found.push({ groups: [full[a].name, full[b].name], deep });
  }
  return found.sort((p, q) => q.deep - p.deep);
}

// Moves the joint `id` over its way, from where the pieces were modelled to both of its ends,
// or from where they stand with the other joints at the values in `start`, by joint id,
// and gives { joint, at, end, sunk, groups: [a, b] } for the place nearest to the start where two pieces
// run into each other, or null. `meshes` are the pieces as modelled, { name, vertices,
// triangles }, where the fixed body has no name. `at` is the last value found where they are
// still free of each other, on the way to `end`, the end of the joint on that side. `sunk` tells that
// they were in each other already at the start. `off` is how far the meshes may be from the real
// faces, as round pieces that fit go that much into each other when they turn: it only counts where a face is round. A generator that pauses after each step, so that it can be stopped.
export function* findTouch(meshes, mechanism, id, off = 0, start = {}) {
  const { joints } = mechanism;
  const joint = joints.find((j) => j.id === id);
  const full = meshes.filter((m) => m.triangles.length).map(meshOf);
  const corners = full.map((m) => cornersOf(m.boxes));
  const turnsAt = (values) => full.map((m) => turnOf(joints, values, m.name));

  const rest = Object.fromEntries(joints.map((j) => [j.id, start[j.id] ?? 0]));
  const still = turnsAt(rest);
  const pairs = pairsOf(mechanism, full);
  const deepIn = ({ a, b }, turn, limit) => depth(full[a], full[b], turn, limit, limit) > limit;

  // How deep a pair was at the start is only worked out once the two move against each other.
  const limitOf = (pair, more) => {
    if (pair.start === undefined) {
      pair.start = depth(full[pair.a], full[pair.b], between(still[pair.a], still[pair.b]), 0, Infinity);
      pair.sunk = pair.start > DEEP + (deepest.sag && off);
    }
    return pair.start * MORE + more;
  };

  // The last value between two places, given as the values of all joints, where a pair is still no deeper than `limit`.
  function* narrow(pair, { free, hit, limit }) {
    let [low, high] = [free, hit[id]];
    while (Math.abs(high - low[id]) > CLOSE[joint.type === 'slide' ? 'slide' : 'hinge']) {
      const { values } = drive(mechanism, low, id, (low[id] + high) / 2);
      if (values[id] === low[id]) break;
      const turns = turnsAt(values);
      if (deepIn(pair, between(turns[pair.a], turns[pair.b]), limit)) high = values[id];
      else low = values;
      yield;
    }
    return low[id];
  }

  // Looks at a pair that has moved from one turn to another, and tells whether it has surely run into
  // each other. `seen` has the overlap it is in: where that began, how deep it is and how far it went
  // where it slides along the surface, and how far it went into it before that. What slides and stays thin is a fit.
  function runsIn(pair, seen, from, to, free, hit) {
    const old = seen.get(pair);
    const limit = (more) => Math.max(limitOf(pair, more), old ? old.fit * MORE + more : 0);
    const least = limitOf(pair, DEEP);
    const deep = depth(full[pair.a], full[pair.b], to, least, Infinity);
    if (deep <= least) {
      if (old && !old.slides) return true; // it went right through something thin
      seen.delete(pair);
      return false;
    }
    const thin = thinAt(full[pair.a], full[pair.b], deep, off);
    const { far, along } = wayIn(from, to);
    let now = old;
    if (!old || (!along && deep > limit(DEEP))) {
      // Until it has slid further than it is deep it is still on its way into the same thing, and that began earlier.
      if (!old || old.slid > 2 * old.fit) now = { free, hit, limit: limit(FIRST), fit: 0, slides: false, slid: 0, into: 0 };
      seen.set(pair, now);
    }
    if (along) {
      now.slides = true;
      now.slid += far;
      now.fit = Math.max(now.fit, deep);
    } else if (!now.slides) now.into += far;
    return deep > thin || now.into > 2 * thin;
  }

  // Goes on beyond `end`, up to `last`, only to find out about an overlap that began before it.
  function* walk(begin, end, last = end) {
    const longest = (joint.max - joint.min) / FEWEST;
    const shortest = (joint.max - joint.min) / MOST;
    let step = shortest;
    let [before, now] = [begin, begin];
    let turns = turnsAt(now);
    const placed = new Map(pairs.map((pair) => [pair, between(still[pair.a], still[pair.b])]));
    const seen = new Map();
    let found = null;
    for (let first = true, stuck = null; ; first = false) {
      if (!first) {
        if (!stuck && seen.size && Math.abs(end - now[id]) < EPS) end = last;
        if (stuck || Math.abs(end - now[id]) < EPS) break;
        const to = now[id] + Math.sign(end - now[id]) * Math.min(step, Math.abs(end - now[id]));
        const next = drive(mechanism, now, id, to);
        const then = turnsAt(next.values);
        const far = Math.max(...corners.flatMap((list, i) => list.map((c) => Math.hypot(...put(then[i], ...c).map((v, k) => v - put(turns[i], ...c)[k])))));
        if (far > STRIDE * 1.01 && step > shortest) {
          step = Math.max(shortest, (step * 0.9 * STRIDE) / far);
          continue;
        }
        step = Math.min(longest, step * Math.min(2, STRIDE / (far || EPS)));
        step = Math.max(step, shortest);
        [before, now, turns, stuck] = [now, next.values, then, next.stuck];
      }
      const hits = [];
      for (const pair of pairs) {
        if (found && !seen.has(pair)) continue; // only what began earlier can still be nearer
        const turn = between(turns[pair.a], turns[pair.b]);
        const old = placed.get(pair);
        if (same(turn, old)) continue;
        placed.set(pair, turn);
        if (runsIn(pair, seen, old, turn, before, now)) hits.push(pair);
      }
      yield;
      for (const pair of hits) found = yield* nearer(found, pair, seen, last);
      if (found && !seen.size) return found;
    }
    // What was still on its way in when the joint came to its end.
    for (const [pair, { slides }] of [...seen]) if (!slides) found = yield* nearer(found, pair, seen, last);
    return found;
  }

  function* nearer(found, pair, seen, end) {
    const at = yield* narrow(pair, seen.get(pair));
    seen.delete(pair);
    return found && Math.abs(found.at) <= Math.abs(at) ? found : { joint: id, at, end, sunk: pair.sunk, groups: [full[pair.a].name, full[pair.b].name] };
  }

  const begin = drive(mechanism, rest, id, 0).values; // the nearest to 0 that its way allows
  const up = yield* walk(begin, joint.max);
  // The other way only matters as far as it is nearer.
  const down = yield* walk(begin, up ? Math.max(joint.min, -Math.abs(up.at)) : joint.min, joint.min);
  return down && !(up && Math.abs(up.at) < Math.abs(down.at)) ? down : up;
}
