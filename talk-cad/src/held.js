// Tells when a hinge has nothing that holds its piece: no pin through both, no peg in a hole, nothing round in something round on the axis.
// Plain logic with no DOM and no kernel: it only needs the triangles of the pieces as modelled, where every joint stands at 0.
//
// The pieces are cut square to the axis at many heights. In each cut rays go out from the axis, and tell for a piece how far it is
// to its first wall that faces the axis and to its first wall that faces away. What is round there lies at one distance on most rays.

import { chainOf, jointsOf } from './linkage.js';
import { acrossOf, dot, goesAround } from './pivot.js';

const RAYS = 72;
const STEP = (2 * Math.PI) / RAYS;
const ASKEW = 0.37 * STEP; // so that no ray runs through the corners of a part
const LAYER = 0.3; // mm: pieces that share less than this along the axis only touch
const CUTS = 60; // the most for two pieces
const ROUND = { share: 0.45, off: 0.05, least: 1 }; // the share of the rays on which a round wall is at one distance, give or take a share of it or some mm
const ROOM = { share: 1.3, more: 2 }; // how much wider than what is in it a hole may be, so that it still holds it
const WITHIN = 1; // mm: a piece has room for a pin where the axis runs at least this deep inside its outline
const OPEN = 200; // degrees: what is open on one side further than this does not hold

const rays = Array.from({ length: RAYS }, (_, k) => [Math.cos(k * STEP + ASKEW), Math.sin(k * STEP + ASKEW)]);

// The triangles of a piece as seen along the axis: two numbers across it and one along it for each corner.
function seenAlong(meshes, { at, dir }) {
  const ways = [...acrossOf(dir), dir];
  const from = ways.map((way) => dot(at, way));
  let [low, high] = [Infinity, -Infinity];
  const list = meshes.map(({ vertices, triangles }) => {
    const points = new Float64Array(vertices.length);
    for (let i = 0; i < vertices.length; i += 3) {
      for (let k = 0; k < 3; k++) points[i + k] = vertices[i] * ways[k][0] + vertices[i + 1] * ways[k][1] + vertices[i + 2] * ways[k][2] - from[k];
      low = Math.min(low, points[i + 2]);
      high = Math.max(high, points[i + 2]);
    }
    return { points, triangles };
  });
  return { list, low, high, cuts: new Map() };
}

// How far it is on each ray to the first wall that faces the axis, and to the first that faces away from it.
function cutAt(seen, height) {
  if (seen.cuts.has(height)) return seen.cuts.get(height);
  const [facing, away] = [0, 1].map(() => new Float64Array(RAYS).fill(Infinity));
  for (const { points, triangles } of seen.list) {
    for (let t = 0; t < triangles.length; t += 3) {
      const [a, b, c] = [3 * triangles[t], 3 * triangles[t + 1], 3 * triangles[t + 2]];
      const [ha, hb, hc] = [points[a + 2] - height, points[b + 2] - height, points[c + 2] - height];
      if ((ha > 0 && hb > 0 && hc > 0) || (ha <= 0 && hb <= 0 && hc <= 0)) continue;
      const ends = [];
      for (const [p, q, hp, hq] of [[a, b, ha, hb], [b, c, hb, hc], [c, a, hc, ha]]) {
        if (hp > 0 === hq > 0) continue;
        const k = hp / (hp - hq);
        ends.push(points[p] + k * (points[q] - points[p]), points[p + 1] + k * (points[q + 1] - points[p + 1]));
      }
      const [px, py, qx, qy] = ends;
      // Which way the triangle faces, across the axis.
      const outX = (points[b + 1] - points[a + 1]) * (points[c + 2] - points[a + 2]) - (points[b + 2] - points[a + 2]) * (points[c + 1] - points[a + 1]);
      const outY = (points[b + 2] - points[a + 2]) * (points[c] - points[a]) - (points[b] - points[a]) * (points[c + 2] - points[a + 2]);
      const start = Math.atan2(py, px);
      const end = start + Math.atan2(px * qy - py * qx, px * qx + py * qy);
      const last = Math.floor((Math.max(start, end) - ASKEW) / STEP);
      for (let i = Math.ceil((Math.min(start, end) - ASKEW) / STEP); i <= last; i++) {
        const k = (i + 2 * RAYS) % RAYS;
        const [x, y] = rays[k];
        const far = (px * (qy - py) - py * (qx - px)) / (x * (qy - py) - y * (qx - px));
        const walls = outX * x + outY * y > 0 ? away : facing;
        if (far < walls[k]) walls[k] = far;
      }
    }
  }
  const cut = { facing, away, solid: away.some((v, k) => v < facing[k]) }; // solid: the axis runs through it
  seen.cuts.set(height, cut);
  return cut;
}

// How far from the axis a wall is that goes round it, or null when it is not round.
function roundAt(walls) {
  const far = [...walls].filter(Number.isFinite).sort((a, b) => a - b);
  let [most, radius] = [0, null];
  for (let i = 0, j = 0; i < far.length; i++) {
    while (j < far.length && far[j] <= far[i] + Math.max(ROUND.least, ROUND.off * far[i])) j++;
    if (j - i > most) [most, radius] = [j - i, far[(i + j - 1) >> 1]];
  }
  return most >= ROUND.share * RAYS ? radius : null;
}

// Whether what is inside at a cut is held by what is outside there, with one of the two round. A pin that runs through solid counts too.
function isInside(inner, outer) {
  let radius = roundAt(inner.away);
  if (radius === null) {
    const hole = inner.solid ? roundAt(outer.facing) : null;
    radius = Math.max(...inner.away);
    if (hole === null || radius < hole / 2 || radius > hole * 1.1) return false;
  }
  const most = ROOM.share * radius + ROOM.more;
  let [gap, widest] = [0, 0];
  for (let k = 0; k < 2 * RAYS; k++) { // twice round, for a gap that goes on past the start
    const i = k % RAYS;
    gap = outer.away[i] < outer.facing[i] || outer.facing[i] <= most ? 0 : gap + 1;
    widest = Math.max(widest, gap);
  }
  return widest * (360 / RAYS) <= OPEN;
}

// Heights between those of the corners, as between two of them a cut looks the same.
function heightsFor(a, b) {
  const [low, high] = [Math.max(a.low, b.low), Math.min(a.high, b.high)];
  if (!(high - low >= LAYER)) return [];
  const corners = [a, b].flatMap(({ list }) => list.flatMap(({ points }) => [...points].filter((h, i) => i % 3 === 2 && h > low && h < high)));
  const levels = [low];
  for (const h of [...new Set(corners), high].sort((p, q) => p - q)) if (h - levels.at(-1) >= LAYER) levels.push(h);
  const middles = levels.slice(1).map((h, i) => (h + levels[i]) / 2);
  const every = Math.max(1, middles.length / CUTS);
  return Array.from({ length: Math.floor(middles.length / every) }, (_, i) => middles[Math.floor(i * every)]);
}

const isHeldIn = (a, b) => heightsFor(a, b).some((height) => {
  const [one, two] = [cutAt(a, height), cutAt(b, height)];
  return isInside(one, two) || isInside(two, one);
});

// Whether the axis runs through a piece, or through a hole in it. Along an edge, as between a box and its lid, there is nothing to
// put a pin through: that is a living hinge, or a sketch of one.
const runsThrough = (seen) => heightsFor(seen, seen).some((height) => cutAt(seen, height).away.every((far) => far >= WITHIN && far < Infinity));

// What to say in the build report about hinges whose piece only lies against the one that carries it.
// `pieces` are the groups that have something in them, as { group, meshes, springs } in findPivots(). near(a, b) tells whether two
// groups touch or nearly do, and `told` has the ids of the hinges that something is said of already. Pauses after each two groups it compared.
export function* findUnheld(part, pieces, near, told = new Set()) {
  const joints = jointsOf(part);
  // With a step hidden, what holds the piece may just not be there.
  if (part.features.some((f) => f.off && f.op !== 'cut' && f.type !== 'hole' && f.type !== 'pocket')) return [];
  const moverOf = (group) => chainOf(joints, group)[0]?.id; // groups with the same one are one body, as are all that nothing moves
  const pinned = new Set((part.ties ?? []).flatMap((t) => t.groups ?? []).map(moverOf));
  const hasJoint = new Set(joints.map((j) => j.group));
  const names = new Set(pieces.map((p) => p.group));
  const found = [];
  for (const joint of joints) {
    const carrier = joint.on ?? '';
    if ((joint.type ?? 'hinge') !== 'hinge' || joint.rise || told.has(joint.id) || pinned.has(joint.id)) continue;
    if (!names.has(joint.group) || !names.has(carrier)) continue;
    // A spring wound around the axis holds both, as in a clothes peg.
    if (pieces.some((p) => p.springs().some((spring) => goesAround([spring], joint)))) continue;
    const seen = new Map();
    const seenOf = (piece) => {
      if (!seen.has(piece)) seen.set(piece, seenAlong(piece.meshes().slice(0, piece.meshes().length - piece.springs().length), joint));
      return seen.get(piece);
    };
    const ends = [joint.group, carrier].map((group) => pieces.find((p) => p.group === group));
    if (!ends.every((piece) => runsThrough(seenOf(piece)))) continue;
    // Those that move as one belong together when a joint fastens one of them, or when they touch.
    const together = (a, b) => moverOf(a.group) === moverOf(b.group) && ([a, b].some((p) => hasJoint.has(p.group) && p.group !== joint.group) || near(a.group, b.group));
    // From the piece to all that holds it or is held by it, until that is the one that carries it.
    const reached = [ends[0]];
    let isHeld = false;
    for (const one of reached) {
      for (const other of pieces) {
        if (reached.includes(other)) continue;
        if (together(one, other) || isHeldIn(seenOf(one), seenOf(other))) reached.push(other);
        yield;
      }
      isHeld = reached.includes(ends[1]);
      if (isHeld) break;
    }
    if (isHeld || !near(joint.group, carrier)) continue;
    const on = carrier ? `"${carrier}"` : 'the fixed body';
    found.push({
      id: null, level: 'warning', kind: 'unheld', joint: joint.id, groups: [joint.group, carrier],
      text: `nothing holds "${joint.group}" on its pivot "${joint.id}", it only lies against ${on}: a pin through both is missing, or a peg on one with a hole for it in the other`,
    });
  }
  return found;
}
