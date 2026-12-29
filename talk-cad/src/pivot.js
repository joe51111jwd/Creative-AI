// Tells when the axis of a hinge lies outside the pieces it joins, or only outside the one that carries it, so that one would swing
// round a point in empty space.
// Plain logic with no DOM and no kernel: it only needs the triangles of the pieces as modelled, where every joint stands at 0.

import { chainOf, jointsOf } from './linkage.js';
import { formatSize } from './model.js';

const FAR = { least: 3, share: 0.1 }; // how far a pivot may be from its pieces: in mm, and as a share of the longest side of the smaller one
const OPENING = 120; // degrees: a piece goes around the axis when no gap in it, seen from there, is wider than this
const ROUNDS = 100; // to find the point of a box that is nearest to a slanted line

export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => v.map((x) => x / Math.hypot(...v));
const mm = (v) => formatSize(+v.toFixed(1), 'mm');

// Two directions square to `dir` and to each other: along them the axis is a single point.
export function acrossOf(dir) {
  const least = dir.map(Math.abs).indexOf(Math.min(...dir.map(Math.abs)));
  const u = unit(cross(dir, [0, 1, 2].map((k) => +(k === least))));
  return [u, cross(dir, u)];
}

// Calls `see` with the corners of each triangle as seen along the axis, which is at 0, 0 there, until it gives true.
function someTriangle(meshes, { at, dir }, see) {
  const [u, v] = acrossOf(dir);
  const [atU, atV] = [dot(at, u), dot(at, v)];
  return meshes.some(({ vertices, triangles }) => {
    const flat = new Float64Array((vertices.length / 3) * 2);
    for (let i = 0, k = 0; i < vertices.length; i += 3) {
      flat[k++] = vertices[i] * u[0] + vertices[i + 1] * u[1] + vertices[i + 2] * u[2] - atU;
      flat[k++] = vertices[i] * v[0] + vertices[i + 1] * v[1] + vertices[i + 2] * v[2] - atV;
    }
    for (let t = 0; t < triangles.length; t += 3) {
      const [a, b, c] = [triangles[t], triangles[t + 1], triangles[t + 2]];
      if (see(flat[2 * a], flat[2 * a + 1], flat[2 * b], flat[2 * b + 1], flat[2 * c], flat[2 * c + 1])) return true;
    }
    return false;
  });
}

// How far 0, 0 is from the line between two points.
function toSide(ax, ay, bx, by) {
  const [x, y] = [bx - ax, by - ay];
  const k = Math.min(1, Math.max(0, -(ax * x + ay * y) / (x * x + y * y || 1)));
  return Math.hypot(ax + k * x, ay + k * y);
}

// How far the axis passes from a piece, or 0 as soon as that is known to be no more than `most`.
function missBy(meshes, axis, most) {
  let least = Infinity;
  const near = someTriangle(meshes, axis, (ax, ay, bx, by, cx, cy) => {
    const [ab, bc, ca] = [ax * by - ay * bx, bx * cy - by * cx, cx * ay - cy * ax];
    const through = (ab > 0 && bc > 0 && ca > 0) || (ab < 0 && bc < 0 && ca < 0);
    least = through ? 0 : Math.min(least, toSide(ax, ay, bx, by), toSide(bx, by, cx, cy), toSide(cx, cy, ax, ay));
    return least <= most;
  });
  return near ? 0 : least;
}

// Whether a piece that the axis misses goes around it, as a ring does.
export function goesAround(meshes, axis) {
  const seen = new Uint8Array(360); // the degrees around the axis in which there is something
  const side = (ax, ay, bx, by) => {
    const [start, turn] = [Math.atan2(ay, ax), Math.atan2(ax * by - ay * bx, ax * bx + ay * by)].map((v) => (v * 180) / Math.PI);
    const last = Math.floor(Math.max(start, start + turn));
    for (let k = Math.floor(Math.min(start, start + turn)); k <= last; k++) seen[(k + 720) % 360] = 1;
  };
  someTriangle(meshes, axis, (ax, ay, bx, by, cx, cy) => {
    side(ax, ay, bx, by);
    side(bx, by, cx, cy);
    side(cx, cy, ax, ay);
    return false;
  });
  let [gap, widest] = [0, 0];
  for (let k = 0; k < 720; k++) { // twice round, for a gap that goes on past the start
    gap = seen[k % 360] ? 0 : gap + 1;
    widest = Math.max(widest, gap);
  }
  return widest <= OPENING;
}

function boxOf(meshes) {
  const [low, high] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (const { vertices } of meshes) {
    for (let i = 0; i < vertices.length; i++) {
      low[i % 3] = Math.min(low[i % 3], vertices[i]);
      high[i % 3] = Math.max(high[i % 3], vertices[i]);
    }
  }
  return [low, high];
}

const longest = ([low, high]) => Math.max(...high.map((v, k) => v - low[k]));

// Where the pivot may belong: the point nearest to the axis of where the boxes of the two pieces meet, or of the room between them.
function pivotBetween(a, b, { at, dir }) {
  const ends = [0, 1, 2].map((k) => [Math.max(a[0][k], b[0][k]), Math.min(a[1][k], b[1][k])].sort((p, q) => p - q));
  let p = at;
  for (let i = 0; i < ROUNDS; i++) {
    const along = dot(p, dir) - dot(at, dir);
    p = at.map((v, k) => Math.min(Math.max(v + along * dir[k], ends[k][0]), ends[k][1]));
  }
  return p;
}

// The corner of a piece that is nearest to a point.
function cornerNear(meshes, p) {
  let [least, corner] = [Infinity, p];
  for (const { vertices } of meshes) {
    for (let i = 0; i < vertices.length; i += 3) {
      const away = Math.hypot(vertices[i] - p[0], vertices[i + 1] - p[1], vertices[i + 2] - p[2]);
      if (away < least) [least, corner] = [away, [vertices[i], vertices[i + 1], vertices[i + 2]]];
    }
  }
  return corner;
}

// The joints that a tie moves together. What carries both sides of a pin is not a part of its loop.
export function tiedIn({ ties = [] }, joints) {
  return new Set(ties.flatMap((t) => {
    if (t.joints) return t.joints;
    const [a, b] = t.groups.map((group) => chainOf(joints, group).map((j) => j.id));
    return [...a.filter((id) => !b.includes(id)), ...b.filter((id) => !a.includes(id))];
  }));
}

// What to say in the build report about hinges whose axis misses the one that carries the piece, and maybe the piece as well.
// `pieces` are the groups that have something in them, as { group, meshes, springs }, where meshes() gives a list of
// { vertices, triangles } and springs() those of them that are springs. A generator that pauses after each hinge.
export function* findPivots(part, pieces) {
  const found = [];
  const joints = jointsOf(part);
  const tied = tiedIn(part, joints);
  const moverOf = (group) => chainOf(joints, group)[0]?.id; // groups with the same one are one body, as are all that nothing moves
  const hidden = part.features.filter((f) => f.off && f.op !== 'cut' && f.type !== 'hole' && f.type !== 'pocket').map((f) => moverOf(f.group));
  for (const joint of joints) {
    if ((joint.type ?? 'hinge') !== 'hinge' || tied.has(joint.id) || !pieces.some((p) => p.group === joint.group)) continue;
    const movers = [joint.id, moverOf(joint.on)];
    const bodies = movers.map((id) => pieces.filter((p) => moverOf(p.group) === id));
    // With no piece to turn on, or a step hidden, what the axis runs through may just not be there.
    if (!bodies[1].length || movers.some((id) => hidden.includes(id))) continue;
    const meshes = bodies.map((list) => list.flatMap((p) => p.meshes()));
    const boxes = meshes.map(boxOf);
    const most = Math.max(FAR.least, FAR.share * Math.min(...boxes.map(longest)));
    const [fromPiece, fromCarrier] = meshes.map((mesh) => missBy(mesh, joint, most));
    yield;
    if (!fromCarrier || meshes.some((mesh, i) => [fromPiece, fromCarrier][i] && goesAround(mesh, joint))) continue;
    // An axle of its own holds a piece that its carrier does not reach.
    if (!fromPiece && pieces.some((p) => !bodies.flat().includes(p) && !missBy(p.meshes(), joint, most))) continue;
    // A spring wound around the axis shows that it is meant to be there, whichever group has it.
    if (!pieces.some((p) => p.springs().some((spring) => goesAround([spring], joint)))) {
      const place = pivotBetween(...boxes, joint);
      const there = { at: place, dir: joint.dir };
      const onPiece = meshes.some((mesh) => !missBy(mesh, there, most));
      const to = (onPiece ? place : cornerNear(meshes[0], place)).map((v) => +v.toFixed(1) || 0);
      const carrier = joint.on ? `"${joint.on}"` : 'the fixed body';
      const text = fromPiece
        ? `passes ${mm(fromPiece)} from "${joint.group}" and ${mm(fromCarrier)} from ${carrier}: move "at" to about [${to.join(', ')}]`
        : `runs through "${joint.group}" but passes ${mm(fromCarrier)} from ${carrier} that carries it: move "at" to about [${to.join(', ')}], or let ${carrier} reach the axis`;
      found.push({ id: joint.id, level: 'warning', text: `the axis of "${joint.id}" ${text}` });
    }
  }
  return found;
}
