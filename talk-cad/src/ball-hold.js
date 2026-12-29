// Tells when the socket of a ball joint does not hold its ball, or holds it so well that the ball cannot get in.
// Plain logic with no DOM and no kernel: it only needs the triangles of the pieces as modelled, where every joint stands at 0.
//
// The ball can leave its socket one way when nothing of the socket ahead of its middle is nearer to that line than the ball is
// wide. So the opening of a socket is the widest such passage of all ways out.

import { kindOf } from './bought.js';
import { chainOf, jointsOf } from './linkage.js';
import { fromAxis, minus } from './meshing.js';
import { cutsAway, evaluate, formatSize, isBought, isFixed, onlyBought, scopeOf, standsAt } from './model.js';
import { acrossOf, dot } from './pivot.js';
import { toTriangle } from './through.js';

const SNAP = 0.9; // of the ball's diameter: a printed rim gives about this much around the ball and springs back, a narrower one cracks first
const EASY = 0.95; // of the ball's diameter: an opening that holds the ball and that it still snaps through
const SLACK = 0.02; // of a radius: a mesh may lie so far off a round face, and a lip smaller than this holds nothing
const BALL = 0.5; // the share of all directions in which a ball shows its round face
const SOCKET = 0.25; // the share of all directions in which a socket has a wall close to the ball
const ROOM = { share: 1.3, more: 2 }; // how far from the middle, in radii and mm, something still counts as at the ball
const SAME_POINT = 0.1; // mm that the axes of one ball joint may pass each other
const PULL = 5; // mm from the ball within which a magnet holds it
const FINE = 0.06; // of the room: how far apart the points are that stand for a wall
const WAYS = 400;
const SLIT_LOOKS = 360; // round the rim, so that a slit of 1 mm in a socket for a ball of 100 mm still shows

const mm = (v) => formatSize(+v.toFixed(1), 'mm');
const nameOf = (group) => (group ? `"${group}"` : 'the fixed body');

// Directions spread evenly over a ball.
const ways = Array.from({ length: WAYS }, (_, i) => {
  const z = 1 - (2 * i + 1) / WAYS;
  const turn = i * Math.PI * (3 - Math.sqrt(5));
  return [Math.sqrt(1 - z * z) * Math.cos(turn), Math.sqrt(1 - z * z) * Math.sin(turn), z];
});

// The point that two axes share, or null when they are in line, side by side or pass each other.
function crossing(a, b) {
  const between = minus(b.at, a.at);
  const k = dot(a.dir, b.dir);
  const square = 1 - k * k;
  if (square < 1e-3) return null;
  const along = (dot(between, a.dir) - k * dot(between, b.dir)) / square;
  const point = a.at.map((v, i) => v + along * a.dir[i]);
  return fromAxis(point, b) <= SAME_POINT ? point : null;
}

// Every triangle as its three corners, seen from a point.
const trianglesFrom = (meshes, centre) => meshes.flatMap(({ vertices, triangles }) => {
  const corner = (i) => [vertices[3 * i] - centre[0], vertices[3 * i + 1] - centre[1], vertices[3 * i + 2] - centre[2]];
  return Array.from({ length: triangles.length / 3 }, (_, t) => [corner(triangles[3 * t]), corner(triangles[3 * t + 1]), corner(triangles[3 * t + 2])]);
});

// How far it is from the middle to each wall in these directions: those that face away from it, or those that face it.
function wallsAlong(triangles, dirs, facesAway) {
  const found = dirs.map(() => []);
  for (const [a, b, c] of triangles) {
    const [ux, uy, uz, vx, vy, vz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const off = a[0] * nx + a[1] * ny + a[2] * nz;
    if (facesAway ? off <= 0 : off >= 0) continue;
    for (let i = 0; i < dirs.length; i++) {
      const [x, y, z] = dirs[i];
      const slope = x * nx + y * ny + z * nz;
      const far = off / slope;
      if (!(far > 0 && far < Infinity)) continue;
      const [px, py, pz] = [far * x - a[0], far * y - a[1], far * z - a[2]];
      const nn = nx * nx + ny * ny + nz * nz;
      const p = ((py * vz - pz * vy) * nx + (pz * vx - px * vz) * ny + (px * vy - py * vx) * nz) / nn;
      const q = ((uy * pz - uz * py) * nx + (uz * px - ux * pz) * ny + (ux * py - uy * px) * nz) / nn;
      if (p >= 0 && q >= 0 && p + q <= 1) found[i].push(far);
    }
  }
  return found;
}

// The radius of a round wall that was found about this far from the middle. The corners of a mesh lie right on it, and its flat faces do not.
function trueRadius(triangles, about) {
  const near = triangles.flat().map((p) => Math.hypot(...p)).filter((far) => Math.abs(far - about) <= SLACK * about).sort((a, b) => a - b);
  return near[near.length >> 1] ?? about;
}

// The radius of the ball that a piece has around the middle, or null.
function ballIn(triangles) {
  const far = wallsAlong(triangles, ways, true).flat().sort((a, b) => a - b);
  let [most, radius] = [0, null];
  for (let i = 0, j = 0; i < far.length; i++) {
    while (j < far.length && far[j] <= far[i] * (1 + SLACK)) j++;
    if (j - i > most) [most, radius] = [j - i, far[j - 1]];
  }
  return most >= BALL * WAYS ? trueRadius(triangles, radius) : null;
}

const roomFor = (radius) => ROOM.share * radius + ROOM.more;

// How much of the ball a piece goes around, as a share of all directions, and how far its nearest wall is from the middle.
function socketIn(triangles, radius) {
  const near = wallsAlong(triangles, ways, false).map((walls) => Math.min(...walls)).filter((far) => far >= SNAP * radius && far <= roomFor(radius));
  return { share: near.length / WAYS, inner: Math.max(radius, near.length ? trueRadius(triangles, Math.min(...near)) : 0) };
}

// Points all over the walls that are close to the ball.
function pointsNear(triangles, radius) {
  const room = roomFor(radius);
  const points = [];
  const left = triangles.filter((t) => toTriangle([0, 0, 0], t) <= room);
  while (left.length) {
    const [a, b, c] = left.pop();
    const [ab, bc, ca] = [[a, b], [b, c], [c, a]].map(([p, q]) => Math.hypot(...minus(p, q)));
    const longest = Math.max(ab, bc, ca);
    if (longest <= FINE * room) {
      points.push(...[a, b, c].filter((p) => Math.hypot(...p) <= room));
      continue;
    }
    const [p, q, r] = longest === ab ? [a, b, c] : longest === bc ? [b, c, a] : [c, a, b];
    const middle = p.map((v, k) => (v + q[k]) / 2);
    left.push(...[[p, middle, r], [middle, q, r]].filter((t) => toTriangle([0, 0, 0], t) <= room));
  }
  return points;
}

// The widest way out between these points, as { width, dir, rim }, with `rim` the point that is nearest to it.
function openingOf(points, radius) {
  let best = { off: -1 };
  const look = (dir) => {
    let [off, rim] = [Infinity, null];
    for (const p of points) {
      const ahead = p[0] * dir[0] + p[1] * dir[1] + p[2] * dir[2];
      if (ahead <= SLACK * radius) continue;
      const away = p[0] * p[0] + p[1] * p[1] + p[2] * p[2] - ahead * ahead;
      if (away < off) [off, rim] = [away, p];
      if (off <= best.off) return false;
    }
    best = { off, dir, rim };
    return true;
  };
  ways.forEach(look);
  for (let step = 0.1; step > 0.001;) {
    const { dir } = best;
    const [u, v] = acrossOf(dir);
    const isBetter = Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4).some((turn) => {
      const to = dir.map((x, k) => x + step * (Math.cos(turn) * u[k] + Math.sin(turn) * v[k]));
      return best.off < Infinity && look(to.map((x) => x / Math.hypot(...to)));
    });
    if (!isBetter) step /= 2;
  }
  return { ...best, width: 2 * Math.sqrt(best.off) };
}

// Whether the wall is open somewhere from near the middle of the ball up to the rim, so that the rim can give.
function hasSlit(triangles, { dir, rim }, radius) {
  const [u, v] = acrossOf(dir);
  const height = Math.asin(dot(rim, dir) / Math.hypot(...rim));
  const looks = [0.5, 0.7, 0.9].map((share) => Array.from({ length: SLIT_LOOKS }, (_, i) => {
    const turn = (2 * Math.PI * (i + 0.37)) / SLIT_LOOKS;
    return dir.map((x, k) => Math.sin(share * height) * x + Math.cos(share * height) * (Math.cos(turn) * u[k] + Math.sin(turn) * v[k]));
  }));
  const walls = looks.map((dirs) => wallsAlong(triangles, dirs, false).map((list) => list.some((far) => far <= roomFor(radius))));
  return walls[0].some((_, i) => walls.every((at) => !at[i]));
}

// Whether a magnet is at the ball. Where one is that came with a copy is not worked out: it counts.
function hasMagnet(steps, scope, centre, radius, groups) {
  const isMagnet = (f) => !cutsAway(f) && (isBought(f) ? kindOf(f.part) === 'magnet' : /magnet/i.test(`${f.id} ${f.group ?? ''}`));
  return steps.some((f) => {
    if (f.type === 'copy') return groups.includes(f.group ?? '') && steps.some((s) => (s.group ?? '') === (f.of ?? '') && isMagnet(s));
    try {
      return isMagnet(f) && (standsAt(f, scope) ?? []).some(({ mid }) => Math.hypot(...minus(mid, centre)) <= roomFor(radius) + PULL);
    } catch {
      return false; // a size cannot be worked out: the build report tells
    }
  });
}

// The ball joints, as { joint, centre, carrier }: the last of their hinges, the point they share, and the joint that moves what carries them.
function ballJoints(joints, bodyOf) {
  return joints.filter((j) => !isFixed(j) && bodyOf(j.id).length).flatMap((joint) => {
    const chain = chainOf(joints, joint.group);
    const isHinge = (j) => (j?.type ?? 'hinge') === 'hinge';
    if (chain.length < 2 || !isHinge(chain[0]) || !isHinge(chain[1]) || bodyOf(chain[1].id).length) return [];
    const centre = crossing(chain[0], chain[1]);
    if (!centre) return [];
    let count = 2;
    while (chain[count] && isHinge(chain[count]) && !bodyOf(chain[count].id).length && fromAxis(centre, chain[count]) <= SAME_POINT) count++;
    return [{ joint, centre, carrier: chain[count]?.id }];
  });
}

// What to say in the build report about balls that fall out of their socket or have no way into it.
// `pieces` are the groups that have something in them, as { group, meshes, springs } in findPivots(). Pauses after each ball joint.
export function* findBallHolds(part, pieces) {
  const steps = part.features.filter((f) => !f.off);
  // With a step hidden or a piece set aside, what holds the ball may just not be there.
  if (part.aside?.length || part.features.some((f) => f.off && !cutsAway(f))) return [];
  const joints = jointsOf(part);
  const bodyOf = (id) => pieces.filter((p) => chainOf(joints, p.group)[0]?.id === id);
  const isMade = ({ group }) => !onlyBought(steps.filter((f) => (f.group ?? '') === group), part);
  const found = [];
  for (const { joint, centre, carrier } of ballJoints(joints, bodyOf)) {
    yield;
    const seen = new Map(pieces.map((p) => [p, null]));
    const seenOf = (piece) => {
      if (!seen.get(piece)) seen.set(piece, trianglesFrom(piece.meshes().slice(0, piece.meshes().length - piece.springs().length), centre));
      return seen.get(piece);
    };
    const say = (text) => found.push({ id: joint.id, level: 'warning', text });
    const sides = [bodyOf(joint.id), bodyOf(carrier)];
    for (const [balls, sockets] of [sides, [...sides].reverse()]) {
      const ball = balls.filter(isMade).map((piece) => ({ piece, radius: ballIn(seenOf(piece)) })).find(({ radius }) => radius);
      if (!ball) continue;
      const { radius } = ball;
      const made = sockets.filter(isMade);
      const { share, inner } = socketIn(made.flatMap(seenOf), radius);
      if (share < SOCKET) continue;
      const socket = made.map((piece) => ({ piece, share: socketIn(seenOf(piece), radius).share })).sort((a, b) => b.share - a.share)[0].piece;
      const [its, there] = [nameOf(ball.piece.group), nameOf(socket.group)];
      const others = pieces.filter((p) => !balls.includes(p));
      if (openingOf(others.flatMap((p) => pointsNear(seenOf(p), radius)), radius).width >= 2 * radius * (1 - SLACK)) {
        const isSprung = pieces.some((p) => p.springs().some((s) => trianglesFrom([s], centre).some((t) => toTriangle([0, 0, 0], t) <= roomFor(radius))));
        if (isSprung || hasMagnet(steps, scopeOf(part), centre, radius, [...balls, ...sockets].map((p) => p.group))) break;
        const reach = Math.sqrt(inner ** 2 - (EASY * radius) ** 2);
        say(`the ball of ${its} falls out of its socket in ${there}, whose opening is as wide as the ball: let the socket reach ${mm(reach)} past the middle of the ball, where its opening is ${mm(2 * EASY * radius)} wide, or hold the ball with a cap, a spring or a magnet`);
        break;
      }
      for (const piece of made) {
        const opening = openingOf(pointsNear(seenOf(piece), radius), radius);
        if (opening.width >= 2 * SNAP * radius || hasSlit(seenOf(piece), opening, radius)) continue;
        say(`the ball of ${its} is ${mm(2 * radius)} wide and the opening of its socket in ${nameOf(piece.group)} only ${mm(opening.width)}, so the ball has no way in: make the socket in two halves, each a group of its own, close it with a cap that is screwed on, cut slits in its rim, or make the opening ${mm(2 * SNAP * radius)} to ${mm(2 * EASY * radius)} wide, so that the ball snaps in`);
      }
      break;
    }
  }
  return found;
}
