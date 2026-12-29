// Tells whether a model stands by itself or tips over, from its weights and what it touches the table with.
// Plain logic with no DOM and no kernel: the mesh and the masses of what is printed come from the engine.

import { boughtPart } from './bought.js';
import { chainOf, idsOf, jointsByHand, jointsOf, moveTied, pointAt, wayBetween } from './linkage.js';
import { boughtOf } from './load.js';
import { inUnit, isWhole, movedByTie, PLA, scopeOf, withoutAfter } from './model.js';

const FLAT = 0.3; // mm above the lowest point that still counts as touching the table
const EDGE = 0.05; // mm: a weight this near to the edge of the base is on it
const POSES = 64; // looked at, at most

const PIECE = '(?<piece>.+?)';
const ASKS_STAND = [
  `(?:will|does|would|could|can) ${PIECE} (?:(?:tip|fall) over|topple(?: over)?)`,
  `is ${PIECE} going to (?:(?:tip|fall) over|topple(?: over)?)`,
  `(?:will|does|would|could|can) ${PIECE} stand(?: up)? (?:on its own|by itself)`,
  `is ${PIECE} stable`,
].map((asked) => new RegExp(`^${asked}$`));

// Whether a whole sentence in plain words asks if the model stands by itself. Not "is this stable", which may be about what they hold.
export function standAsked(plain, part) {
  const piece = ASKS_STAND.map((pattern) => pattern.exec(withoutAfter(plain))?.groups.piece).find(Boolean);
  return piece && piece !== 'this' && isWhole(piece, part) ? { piece } : null;
}

// The convex outline of points seen from above, counterclockwise.
function outlineOf(points) {
  const sorted = points.toSorted((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list) => {
    const line = [];
    for (const p of list) {
      while (line.length > 1 && turnAt(line.at(-2), line.at(-1), p) <= 1e-9) line.pop();
      line.push(p);
    }
    return line.slice(0, -1);
  };
  const outline = [...half(sorted), ...half(sorted.toReversed())];
  return outline.length ? outline : sorted.slice(0, 1);
}
const turnAt = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);

// How far a point is inside an outline, less than 0 when it is outside, and the way `out` to it from the nearest edge.
function insideOf(outline, p) {
  const ways = outline.map((a, i) => {
    const b = outline[(i + 1) % outline.length];
    const [x, y] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.min(Math.max(((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1), 0), 1);
    return [p[0] - a[0] - t * x, p[1] - a[1] - t * y];
  });
  const out = ways.reduce((a, b) => (Math.hypot(...b) < Math.hypot(...a) ? b : a));
  const within = outline.length > 2 && outline.every((a, i) => turnAt(a, outline[(i + 1) % outline.length], p) >= 0);
  return { inside: (within ? 1 : -1) * Math.hypot(...out), out };
}

// The points of each group of a mesh, three numbers each in one list.
const pointsOf = ({ vertices, triangles, groups }) => groups.filter(({ triangles: [, count] }) => count).map(({ name, triangles: [start, count] }) => {
  let [first, last] = [Infinity, 0];
  for (let i = start * 3; i < (start + count) * 3; i++) [first, last] = [Math.min(first, triangles[i]), Math.max(last, triangles[i])];
  return { name, points: vertices.subarray(first * 3, (last + 1) * 3) };
});

// The places to try for a joint: its two ends, and for a hinge also where it has the weight furthest out on its way between them.
// `centreAt` gives the centre of weight with the joint at an angle: that goes back and forth as a sine, so three angles tell.
function stopsOf(j, centreAt) {
  if (j.type === 'slide') return [j.min, j.max];
  const [a, b, c] = [0, 120, 240].map(centreAt);
  const [wide] = [0, 1].map((k) => [2 * a[k] - b[k] - c[k], Math.sqrt(3) * (b[k] - c[k])]).sort((p, q) => Math.hypot(...q) - Math.hypot(...p));
  if (Math.hypot(...wide) < EDGE) return [j.min, j.max];
  const top = (Math.atan2(wide[1], wide[0]) * 180) / Math.PI;
  const furthest = [top, top + 180].map((deg) => deg + 360 * Math.ceil((j.min - deg) / 360));
  return [j.min, j.max, ...furthest.filter((deg) => deg > j.min && deg < j.max)];
}

// Whether a part stands, as { now, worst }, each { inside, out } as insideOf() gives it. `worst` is the free joints' pose in which it stands
// worst, with the joint `by` that does most to that and whether it brings its weight `further` out. It is null when no pose is worse than now.
// `mesh` is as the kernel built the part, with its joints where they are now, and `masses` as it gives them. Null when nothing has a weight.
export function standing(part, mesh, masses) {
  const joints = jointsOf(part);
  const now = Object.fromEntries(joints.map((j) => [j.id, j.now ?? 0]));
  const items = [...Object.entries(masses).map(([group, { volume, centre }]) => ({ group, grams: volume * PLA, centre })), ...boughtOf(part, scopeOf(part)).map((one) => ({ ...one, grams: boughtPart(one.name).weight ?? 0 }))].filter(({ grams }) => grams > 0);
  const groups = pointsOf(mesh);
  if (!items.length || !groups.length) return null;

  const centreOf = (list, values) => {
    const total = list.reduce((sum, { grams }) => sum + grams, 0);
    return list.reduce((sum, { group, grams, centre }) => pointAt(joints, values, group, centre).map((v, k) => sum[k] + (v * grams) / total), [0, 0, 0]);
  };
  const lowestOf = (moved) => {
    let low = Infinity;
    for (const { points, way: w } of moved) for (let i = 0; i < points.length; i += 3) low = Math.min(low, heightOf(points, w, i));
    return low;
  };
  const heightOf = (points, w, i) => (w ? w[2] * points[i] + w[6] * points[i + 1] + w[10] * points[i + 2] + w[14] : points[i + 2]);
  const table = lowestOf(groups);
  const baseAt = (values) => {
    const moved = groups.map(({ name, points }) => ({ points, way: wayBetween(joints, now, values, name) }));
    const touching = (list, level) => list.flatMap(({ points, way: w }) => {
      const found = [];
      for (let i = 0; i < points.length; i += 3) {
        if (Math.abs(heightOf(points, w, i) - level) > FLAT) continue;
        const [x, y, z] = points.subarray(i, i + 3);
        found.push(w ? [w[0] * x + w[4] * y + w[8] * z + w[12], w[1] * x + w[5] * y + w[9] * z + w[13]] : [x, y]);
      }
      return found;
    });
    const low = lowestOf(moved);
    // An arm that reaches below the table hangs beside it, so what stands on the table still carries it.
    const on = low < table - FLAT ? touching(moved.filter((one) => lowestOf([one]) >= table - FLAT), table) : [];
    return outlineOf(on.length ? on : touching(moved, low));
  };
  const look = (values) => ({ values, ...insideOf(baseAt(values), centreOf(items, values)) });

  const start = look(now);
  const free = jointsByHand(part).filter((j) => Number.isFinite(j.min) && Number.isFinite(j.max) && !movedByTie(j, part));
  const tied = new Set((part.ties ?? []).flatMap((tie) => idsOf(tie, joints)));
  const move = (values, id, to) => (tied.has(id) ? moveTied(part, id, to, values).values : { ...values, [id]: to });
  // One joint after the other goes where the weight is furthest out, and again, as the best place of one hangs on the others.
  let worst = start;
  let left = POSES;
  for (let before = null; before !== worst && left > 0;) {
    before = worst;
    for (const j of free) {
      for (const to of stopsOf(j, (deg) => centreOf(items, { ...worst.values, [j.id]: deg }))) {
        if (left-- <= 0) break;
        const found = look(move(worst.values, j.id, to));
        if (found.inside < worst.inside - EDGE) worst = found;
      }
    }
  }
  if (worst === start) return { now: start, worst: null };
  const by = free.filter((j) => worst.values[j.id] !== now[j.id]).map((j) => ({ j, back: look(move(worst.values, j.id, now[j.id])).inside }))
    .reduce((a, b) => (b.back > a.back ? b : a)).j;
  const carried = items.filter(({ group }) => chainOf(joints, group).some(({ id }) => id === by.id));
  const middle = baseAt(now).reduce((sum, p, _, all) => sum.map((v, k) => v + p[k] / all.length), [0, 0]);
  const away = (values) => Math.hypot(...centreOf(carried, values).slice(0, 2).map((v, k) => v - middle[k]));
  return { now: start, worst: { ...worst, by, further: carried.length > 0 && away(worst.values) > away(now) + EDGE } };
}

const HELP = 'Make the base wider or screw it down.';
const tips = ({ inside }) => inside < EDGE;

function sideOf({ out: [x, y] }) {
  if (Math.hypot(x, y) < EDGE) return '';
  if (Math.abs(x) > Math.abs(y)) return x > 0 ? ' to the right' : ' to the left';
  return y > 0 ? ' to the back' : ' to the front';
}

function poseSaid({ by, further }) {
  const name = by.piece.replaceAll('_', ' ').toLowerCase();
  if (by.type === 'slide') return `With the ${name} ${further ? 'pulled out' : 'moved'}`;
  if (/\b(?:lid|door|cover|flap|hatch)$/.test(name)) return `With the ${name} turned`;
  return `With the ${name} ${further ? 'stretched out' : 'turned'}`;
}

// The answer to standAsked(), with lengths in `unit`: "It stands: its weight is 28 mm inside the edge of its base." Null when it could not be worked out.
export function standSaid(part, mesh, masses, unit) {
  const found = standing(part, mesh, masses);
  if (!found) return null;
  const { now, worst } = found;
  if (tips(now)) return `It tips over${sideOf(now)}: its weight is ${now.inside > -EDGE ? 'right on the edge of' : `${inUnit(-now.inside, unit)} outside`} its base. ${HELP}`;
  const stands = `It stands: its weight is ${inUnit(now.inside, unit)} inside the edge of its base.`;
  if (!worst) return stands;
  return `${stands} ${poseSaid(worst)} it ${tips(worst) ? `tips over${sideOf(worst)}. ${HELP}` : `still stands, with its weight ${inUnit(worst.inside, unit)} inside.`}`;
}
