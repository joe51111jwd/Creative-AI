// Tells when a bought screw is too short: it ends in the first piece it goes through, so nothing holds that piece on the next one.
// Plain logic with no DOM and no kernel: it only needs the triangles of the pieces as modelled, where every joint stands at 0.
//
// Lines run beside each screw, all round and just outside its clearance hole. Where enough of them are in a piece, that piece is
// around the screw. Depths are in mm from the underside of the head towards the tip.

import { boughtPart, boxAround, kindOf } from './bought.js';
import { chainOf, jointsOf } from './linkage.js';
import { PARALLEL, fromAxis, minus, mm } from './meshing.js';
import { axisVector, evaluate, isBody, isBought, isFixed, scopeOf, spin, standsAt } from './model.js';
import { acrossOf, dot } from './pivot.js';

const LINES = 24;
const ASKEW = 0.0371; // radians: so that no line runs through the corners of a part
const NEEDED = LINES / 3; // so many lines must be in a piece: beside a screw in a slot not all are
const BESIDE = 0.5; // mm from the clearance hole to the lines
const TOUCH = 0.3; // mm: pieces that share less than this along the screw only touch it
const APART = 2; // mm that may be free between two pieces that are screwed together, or the diameter of the screw when that is more
const FLAT = 0.1; // mm: where the lines meet a piece further apart than this, its side is round, as on a shaft
const OFF_AXIS = 0.5; // mm that a nut may stand beside the line of its screw
const GRIP = 1.5; // how far a screw should go into the second piece, in diameters
const LENGTHS = [4, 5, 6, 8, 10, 12, 14, 16, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 80, 90, 100]; // as screws are sold

const isScrew = ({ part }) => /^screw M/.test(part);
const isNut = ({ part }) => ['nut', 'lock nut', 'insert'].includes(kindOf(part));
const isFastener = (f) => isBought(f) && (isScrew(f) || isNut(f) || kindOf(f.part) === 'washer');

// Where the bought parts of a group stand that are of the kind asked for, also those that came with a copy of another group: { f, at, dir }.
function placesIn(group, is, steps, scope, met = []) {
  if (met.includes(group)) return [];
  const num = (v) => evaluate(v, scope);
  return steps.filter((f) => (f.group ?? '') === group).flatMap((f) => {
    try {
      if (isBought(f)) return is(f) ? (standsAt(f, scope) ?? []).map(({ mid, dir }) => ({ f, at: mid, dir })) : [];
      if (f.type !== 'copy') return [];
      const about = (f.rot?.about ?? [0, 0, 0]).map(num);
      const move = (f.move ?? f.shift ?? [0, 0, 0]).map(num);
      const flip = (v) => (f.mirror ? v.map((x, k) => (axisVector(f.mirror)[k] ? -x : x)) : v);
      const turn = (v) => (f.rot ? spin(v, axisVector(f.rot.axis), num(f.rot.deg)) : v);
      return placesIn(f.of ?? '', is, steps, scope, [...met, group])
        .map((one) => ({ ...one, at: turn(minus(flip(one.at), about)).map((v, k) => v + about[k] + move[k]), dir: turn(flip(one.dir)) }));
    } catch {
      return []; // a size cannot be worked out: the build report tells
    }
  });
}

// The stretches of each line that lie in the piece, as [from, to] in depth.
function linesIn(meshes, { at, dir }, radius) {
  const [u, v] = acrossOf(dir);
  const lines = Array.from({ length: LINES }, (_, i) => (2 * Math.PI * i) / LINES + ASKEW)
    .map((turn) => ({ x: radius * Math.cos(turn), y: radius * Math.sin(turn), stretches: [] }));
  for (const { vertices, triangles } of meshes) {
    const points = new Float64Array(vertices.length);
    for (let i = 0; i < vertices.length; i += 3) {
      const [x, y, z] = [vertices[i] - at[0], vertices[i + 1] - at[1], vertices[i + 2] - at[2]];
      points[i] = x * u[0] + y * u[1] + z * u[2];
      points[i + 1] = x * v[0] + y * v[1] + z * v[2];
      points[i + 2] = -(x * dir[0] + y * dir[1] + z * dir[2]);
    }
    const hits = lines.map(() => []);
    for (let t = 0; t < triangles.length; t += 3) {
      const [a, b, c] = [3 * triangles[t], 3 * triangles[t + 1], 3 * triangles[t + 2]];
      const [ax, ay, bx, by, cx, cy] = [points[a], points[a + 1], points[b], points[b + 1], points[c], points[c + 1]];
      if (Math.min(ax, bx, cx) > radius || Math.max(ax, bx, cx) < -radius || Math.min(ay, by, cy) > radius || Math.max(ay, by, cy) < -radius) continue;
      const whole = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (!whole) continue; // it stands along the lines
      lines.forEach(({ x, y }, i) => {
        const p = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / whole;
        const q = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / whole;
        if (p >= 0 && q >= 0 && p + q <= 1) hits[i].push(p * points[a + 2] + q * points[b + 2] + (1 - p - q) * points[c + 2]);
      });
    }
    hits.forEach((depths, i) => {
      if (depths.length % 2) return; // it ran along an edge
      depths.sort((p, q) => p - q);
      for (let k = 0; k < depths.length; k += 2) lines[i].stretches.push([depths[k], depths[k + 1]]);
    });
  }
  return lines.map(({ stretches }) => stretches);
}

// Where enough of the lines are in the piece at once, as [from, to] in depth.
function aroundScrew(lines) {
  const ends = lines.flat().flatMap(([from, to]) => [[from, 1], [to, -1]]).sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const found = [];
  let count = 0;
  for (const [depth, step] of ends) {
    if (step > 0 && count + step >= NEEDED && count < NEEDED) found.push([depth, depth]);
    count += step;
    if (step < 0 && count < NEEDED && count - step >= NEEDED) found.at(-1)[1] = depth;
  }
  return found.filter(([from, to]) => to - from >= TOUCH);
}

// A screw that presses on a shaft: the piece that holds it goes on behind what it meets, and that is round or narrower than the lines.
function pressesOnShaft(holder, next, start) {
  if (!holder.stretches.some(([from]) => from > start)) return false;
  const met = next.lines.map((line) => Math.min(...line.map(([from]) => from).filter((from) => from > start - APART)));
  return Math.max(...met) - Math.min(...met) > FLAT;
}

const called = (group) => (group ? `"${group}"` : 'the fixed body');

// What to say in the build report about screws that end in one piece with another right behind it, once for each step.
// `pieces` are the groups that have a body, as { group, meshes }, with meshes() without the springs. Pauses after each screw.
export function* findShortScrews(part, pieces) {
  const steps = part.features.filter((f) => !f.off);
  // With a step hidden, what the screw goes into may just not be there.
  if (!steps.some((f) => isBought(f) && isScrew(f)) || part.features.some((f) => f.off && isBody(f))) return [];
  const scope = scopeOf(part);
  const joints = jointsOf(part);
  const moverOf = (group) => chainOf(joints, group)[0]?.id; // groups with the same one are one body
  const allOf = (is) => pieces.flatMap(({ group }) => placesIn(group, is, steps, scope).map((one) => ({ ...one, group })));
  const isLoose = (group) => {
    const bodies = steps.filter((f) => (f.group ?? '') === group && isBody(f));
    return bodies.every((f) => isFastener(f) || (f.type === 'copy' && isLoose(f.of ?? '')));
  };
  const loose = new Set(pieces.map(({ group }) => group).filter(isLoose)); // groups with only screws, nuts and washers
  const solid = pieces.filter(({ group }) => !loose.has(group));
  const nuts = allOf(isNut);
  const found = new Map();
  for (const { f, at, dir, group } of allOf(isScrew)) {
    yield;
    // One that moves by itself is a clamp or an adjusting screw.
    if (loose.has(group) && joints.some((j) => j.group === group && !isFixed(j))) continue;
    const len = evaluate(f.len, scope);
    const shank = boughtPart(f.part, len).solids.at(-1);
    const hasNut = nuts.some((nut) => {
      if (Math.abs(dot(nut.dir, dir)) < PARALLEL || fromAxis(nut.at, { at, dir }) > OFF_AXIS) return false;
      const [low, high] = boxAround(boughtPart(nut.f.part)).map((corner) => -dot(minus(nut.at.map((v, k) => v + corner[2] * nut.dir[k]), at), dir)).sort((a, b) => a - b);
      return Math.min(high, len) - Math.max(low, 0) >= TOUCH;
    });
    if (hasNut) continue;
    const near = solid.map((piece) => {
      const lines = linesIn(piece.meshes(), { at, dir }, shank.clear / 2 + BESIDE);
      return { group: piece.group, lines, stretches: aroundScrew(lines) };
    });
    const holders = near.filter(({ stretches }) => stretches.some(([from, to]) => Math.min(to, len) - Math.max(from, 0) >= TOUCH));
    if (holders.length !== 1) continue;
    const [holder] = holders;
    const [next] = near.filter((one) => one !== holder)
      .flatMap((one) => one.stretches.filter(([from]) => from > len - TOUCH).map(([start]) => ({ ...one, start })))
      .sort((a, b) => a.start - b.start);
    if (!next || moverOf(next.group) !== moverOf(holder.group)) continue;
    const end = Math.max(...holder.stretches.filter(([from]) => from < next.start).map(([, to]) => to));
    if (next.start - end > Math.max(APART, shank.d) || pressesOnShaft(holder, next, next.start)) continue;
    const least = next.start + GRIP * shank.d;
    if (found.get(f.id)?.least >= least) continue;
    const enough = LENGTHS.find((one) => one >= least - 0.01);
    const advice = enough ? `send "len":${enough}` : `it needs a "len" of at least ${mm(Math.ceil(least))}, or a deeper seat for its head`;
    found.set(f.id, {
      least,
      problem: {
        id: f.id, level: 'warning', kind: 'short', groups: [holder.group, next.group], short: { in: holder.group, misses: next.group, len: enough ?? null },
        text: `screw "${f.id}" is too short: it ends in ${called(holder.group)} and does not reach ${called(next.group)} behind it, so it holds nothing: ${advice}, and make its cut in both as long`,
      },
    });
  }
  return [...found.values()].map(({ problem }) => problem);
}
