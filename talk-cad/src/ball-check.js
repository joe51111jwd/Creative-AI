// Tells when a ball joint is given more swing than its neck and socket allow, so that the neck would go through the rim.
// Plain logic with no DOM and no kernel: it only needs the triangles of the pieces as modelled, where every joint stands at 0.

import { chainOf, jointsOf } from './linkage.js';
import { formatSize } from './model.js';
import { acrossOf, dot, tiedIn } from './pivot.js';

const RAD = Math.PI / 180;
const SPARE = 2; // degrees that a limit may go too far
const SAME = 0.01; // mm between the points of hinges that share one, and how far off square their axes may be
const OFF = 0.005; // of the radius: how far the corners of a sphere may lie off it
const FLAT = 0.9; // of the radius: a triangle that comes nearer to the middle than this is not a piece of a sphere
const BALL = 0.5; // the least share of a whole sphere that is a ball: the wall of a flat disc has less
const SOCKET = 0.1; // and that is a socket, which may be no more than a ring
const ROOM = { share: 0.15, more: 0.5 }; // how much wider than its ball a socket may be: a share of the radius, and mm
const PARTS = 4; // points looked at on each side of a triangle of the socket
const WIDEST = 80; // degrees from the middle of a neck to its side: with more it is a rod through the ball, or no neck
const ROUNDS = 200; // to find the middle of a neck

const scaled = (v, k) => v.map((x) => x * k);
const unit = (v) => scaled(v, 1 / Math.hypot(...v));
const between = (a, b) => Math.acos(Math.min(1, Math.max(-1, dot(a, b))));

// The triangles of a piece as seen from a point: their corners, and how far these are from it.
function seenFrom(meshes, at) {
  return meshes.flatMap(({ vertices, triangles }) => {
    const list = [];
    for (let t = 0; t < triangles.length; t += 3) {
      const corners = [0, 1, 2].map((i) => at.map((v, k) => vertices[3 * triangles[t + i] + k] - v));
      list.push({ corners, far: corners.map((c) => Math.hypot(...c)) });
    }
    return list;
  });
}

// The spheres around the point that a piece has walls on, as { radius, share, faces }. `side` is 1 for walls that face away from
// the point, as on a ball, and -1 for those that face it, as in a socket.
function spheresOf(seen, side) {
  const walls = seen.flatMap(({ corners: [a, b, c], far }) => {
    const radius = Math.max(...far);
    if (radius - Math.min(...far) > OFF * radius) return [];
    const [u, v] = [b, c].map((p) => p.map((x, k) => x - a[k]));
    const out = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const twice = Math.hypot(...out);
    return dot(a, out) * side >= FLAT * radius * twice && twice > 0 ? [{ radius, area: twice / 2, corners: [a, b, c] }] : [];
  }).sort((p, q) => p.radius - q.radius);
  const spheres = [];
  for (const { radius, area, corners } of walls) {
    let last = spheres.at(-1);
    if (!last || radius - last.radius > OFF * radius) spheres.push(last = { radius, share: 0, faces: [] });
    last.share += area / (4 * Math.PI * last.radius ** 2);
    last.faces.push(corners);
  }
  return spheres;
}

// The neck of a ball, where the piece goes on out of the sphere: the way it points, and its radius there. Null without one.
function neckOf(seen, radius) {
  const edge = radius * (1 + OFF);
  const rim = seen.flatMap(({ corners, far }) => [[0, 1], [1, 2], [2, 0]].flatMap(([i, j]) => {
    const [p, q] = far[i] < far[j] ? [i, j] : [j, i];
    if (far[p] > edge || far[q] <= edge) return [];
    const way = corners[q].map((v, k) => v - corners[p][k]);
    const [a, b, c] = [dot(way, way), dot(corners[p], way), far[p] ** 2 - radius ** 2];
    const k = Math.max(0, (Math.sqrt(Math.max(0, b * b - a * c)) - b) / a);
    return [unit(corners[p].map((v, n) => v + k * way[n]))];
  }));
  if (!rim.length) return null;
  // The middle of the smallest circle around the rim: a step towards the furthest point each time, and smaller steps as it goes on.
  const furthest = (from) => rim.reduce((far, p) => (dot(p, from) < dot(far, from) ? p : far));
  let middle = rim[0];
  for (let i = 2; i < ROUNDS; i++) {
    const to = furthest(middle);
    const next = middle.map((v, k) => v + (to[k] - v) / i);
    if (Math.hypot(...next) < SAME) return null;
    middle = unit(next);
  }
  const wide = between(middle, furthest(middle));
  return wide <= WIDEST * RAD ? { dir: middle, radius: radius * Math.sin(wide) } : null;
}

// The ways from the point to the wall of a socket, close enough together to have its rim.
const waysTo = ({ faces }) => faces.flatMap((corners) => corners.flatMap((a, i) => {
  const b = corners[(i + 1) % 3];
  return Array.from({ length: PARTS }, (_, n) => unit(a.map((v, k) => v + ((b[k] - v) * n) / PARTS)));
}));

// How far, in degrees, the neck turns about an axis each way before its side is at the wall of the socket: [low, high].
// For a round opening of radius o straight around the neck that is asin(o / R) - asin(n / R) both ways, with R where the rim lies.
function swingOf(neck, half, walls, axis) {
  const along = dot(neck, axis);
  const [u, v] = acrossOf(axis);
  const [x, y] = [dot(neck, u), dot(neck, v)];
  let [low, high] = [-Infinity, Infinity];
  if (Math.hypot(x, y) < SAME) return [low, high]; // it turns about its own line
  for (const p of walls) {
    if (between(neck, p) <= half) return [0, 0];
    const [pu, pv] = [dot(p, u), dot(p, v)];
    const reach = Math.hypot(x, y) * Math.hypot(pu, pv);
    const need = Math.cos(half) - along * dot(p, axis);
    if (need >= reach) continue; // it passes beside this point
    const middle = Math.atan2(x * pv - y * pu, x * pu + y * pv);
    const wide = Math.acos(Math.max(-1, need / reach));
    const turn = 2 * Math.PI;
    high = Math.min(high, (((middle - wide) % turn) + turn) % turn);
    low = Math.max(low, -((((-middle - wide) % turn) + turn) % turn));
  }
  return [low / RAD, high / RAD];
}

// A ball in one of two pieces and the socket around it in the other.
function pairIn([one, other]) {
  for (const [holder, around] of [[one, other], [other, one]]) {
    const sockets = spheresOf(around, -1).filter(({ share }) => share >= SOCKET);
    if (!sockets.length) continue;
    for (const ball of spheresOf(holder, 1).filter(({ share }) => share >= BALL)) {
      const socket = sockets.find(({ radius }) => radius >= ball.radius * (1 - 2 * OFF) && radius <= ball.radius * (1 + ROOM.share) + ROOM.more);
      const neck = socket && neckOf(holder, ball.radius);
      if (neck) return { neck, socket, isMoved: holder === one };
    }
  }
  return null;
}

// The hinges of the ball joint that ends in this one, the piece's own first: through one point, square to each other, and all
// but the first on groups without steps. A plain hinge gives only itself.
function hingesOf(joint, joints, part) {
  const hinges = [];
  for (const j of chainOf(joints, joint.group)) {
    const fits = (j.type ?? 'hinge') === 'hinge' && !j.rise
      && hinges.every((h) => Math.hypot(...h.at.map((v, k) => v - j.at[k])) <= SAME && Math.abs(dot(h.dir, j.dir)) <= SAME)
      && (!hinges.length || !part.features.some((f) => f.group === j.group));
    if (!fits) break;
    hinges.push(j);
  }
  return hinges;
}

// What to say in the build report about ball joints with limits that take the neck through the rim of the socket, once for each.
// `pieces` are the groups that have something in them, as { group, meshes } in findPivots(). Pauses after each ball joint.
export function* findBallLimits(part, pieces) {
  const found = [];
  const joints = jointsOf(part);
  const tied = tiedIn(part, joints); // their limits are wide on purpose, as the tie says how far they go
  const moverOf = (group) => chainOf(joints, group)[0]?.id;
  for (const joint of joints) {
    if (!pieces.some((p) => p.group === joint.group)) continue;
    const hinges = hingesOf(joint, joints, part);
    if (hinges.length < 2 || hinges.some((h) => tied.has(h.id))) continue;
    const bodies = [joint.id, moverOf(hinges.at(-1).on)].map((id) => pieces.filter((p) => moverOf(p.group) === id));
    const pair = pairIn(bodies.map((list) => seenFrom(list.flatMap((p) => p.meshes()), joint.at)));
    yield;
    if (!pair) continue;
    const { neck, socket, isMoved } = pair;
    const half = Math.asin(Math.min(1, neck.radius / socket.radius));
    const walls = waysTo(socket);
    const over = hinges.toReversed().flatMap(({ id, dir, min, max }) => {
      // With the socket on the piece that moves, it is as if the neck turned the other way.
      const [low, high] = swingOf(neck.dir, half, walls, isMoved ? dir : scaled(dir, -1));
      const limits = [min < low - SPARE && `"min":${Math.ceil(low) || 0}`, max > high + SPARE && `"max":${Math.floor(high)}`].filter(Boolean);
      const [down, up] = [low, high].map((v) => +v.toFixed(1) || 0);
      const way = -down === up ? `${up} degrees to each side` : `from ${down} to ${up} degrees`;
      return limits.length ? [{ id, text: `"${id}" can swing ${Number.isFinite(low) ? way : 'freely'}, so set ${limits.join(' and ')}` }] : [];
    });
    if (over.length) {
      found.push({
        id: over[0].id, level: 'warning',
        text: `the neck of the ball joint of "${joint.group}" goes through the rim of its socket: ${over.map(({ text }) => text).join('; ')}. Or make the neck thinner, it is ${formatSize(+(2 * neck.radius).toFixed(1), 'mm')} thick where it leaves the ball`,
      });
    }
  }
  return found;
}
