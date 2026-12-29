// Tells when the joints of two pulleys on one belt or chain do not turn as the belt makes them: no DOM and no kernel.

import { beltsIn, pulleysOn } from './belt.js';
import { chainOf, idsOf, jointsOf } from './linkage.js';
import { evaluate, scopeOf, standsAt, workingJoints } from './model.js';

const OFF = 0.1; // mm that a hinge may be from the middle of its pulley
const RATIO_OFF = 0.01; // of the right ratio
const PARALLEL = 0.9999; // the cosine between two axes

const dot = (a, b) => a.reduce((sum, v, k) => sum + v * b[k], 0);
const short = (v) => +v.toPrecision(4);

// Whether a hinge turns about the line through `mid` along the unit vector `dir`.
function turnsAbout({ at, dir: axis }, { mid, dir }) {
  const way = mid.map((v, k) => v - at[k]);
  const along = dot(way, axis);
  return Math.abs(dot(axis, dir)) > PARALLEL && Math.hypot(...way.map((v, k) => v - along * axis[k])) <= OFF;
}

// The pulleys that a hinge turns, as lists of { hinge, r, outside }: one list for each belt that a step makes, also as copies.
// With several hinges on one axis, as for the hands of a clock, nothing tells which of them the pulley turns with, so it is left out.
function drivesOf(f, hinges, scope) {
  const num = (v) => evaluate(v, scope);
  return beltsIn(f.shape).flatMap((belt) => {
    const [x, y] = (belt.c ?? [0, 0]).map(num);
    const angle = (num(belt.angle ?? 0) * Math.PI) / 180;
    const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
    const pulleys = pulleysOn(belt, num).map(({ c: [u, v], r, outside }) => {
      const c = [x + u * cos - v * sin, y + u * sin + v * cos];
      return { r, outside, places: standsAt({ ...f, shape: { kind: 'circle', d: 2 * r, c } }, scope) ?? [] };
    });
    return pulleys[0].places.map((_, i) => pulleys.flatMap(({ r, outside, places }) => {
      const on = hinges.filter((j) => turnsAbout(j, places[i]));
      return on.length === 1 ? [{ hinge: on[0], r, outside }] : [];
    }));
  });
}

// How far the second pulley turns for each turn of the first.
const ratioOf = (a, b) => (a.r / b.r) * (a.outside === b.outside ? 1 : -1) * Math.sign(dot(a.hinge.dir, b.hinge.dir));

// What to say in the build report about pulleys on one belt that are tied with a wrong ratio, or not tied at all.
export function beltProblems(part) {
  const steps = part.features?.filter((f) => !f.off && f.type === 'extrude' && (f.op ?? 'add') === 'add' && beltsIn(f.shape).length) ?? [];
  if (!steps.length || !part.joints?.length) return [];
  const scope = scopeOf(part);
  const working = new Set(workingJoints(part).map((j) => j.id));
  const hinges = jointsOf(part).filter((j) => working.has(j.id) && j.type !== 'slide' && j.at);
  // A joint counts from what carries it, so only between two that are carried alike do the diameters give the ratio.
  const carriedBy = (j) => chainOf(part.joints, j.group).slice(1).map((c) => c.id).join();

  const ties = part.ties ?? [];
  const met = new Map(); // joint -> one that stands for all it is tied to
  const root = (id) => (met.has(id) ? root(met.get(id)) : id);
  const join = (a, b) => root(a) !== root(b) && met.set(root(a), root(b));
  for (const tie of ties) {
    if (tie.joints || tie.groups) idsOf(tie, part.joints).forEach((id, _, [first]) => join(first, id));
  }

  const told = new Set(); // ties, so that belts side by side say it once
  const found = [];
  const say = (id, text) => found.push({ id, level: 'warning', text });
  const look = (f, drive) => {
    for (const tie of ties) {
      if (tie.joints?.length !== 2 || tie.ratio === undefined || tie.follows || told.has(tie)) continue;
      const [a, b] = tie.joints.map((id) => drive.find((p) => p.hinge.id === id));
      if (!a || !b || a === b || carriedBy(a.hinge) !== carriedBy(b.hinge)) continue;
      let ratio;
      try {
        ratio = evaluate(tie.ratio, scope);
      } catch {
        continue; // linkageProblems() tells
      }
      const right = ratioOf(a, b);
      if (Math.abs(ratio - right) <= RATIO_OFF * Math.abs(right)) continue;
      told.add(tie);
      say(a.hinge.id, `"${a.hinge.id}" and "${b.hinge.id}" are tied by "${tie.id}" with a ratio of ${short(ratio)} but the belt in "${f.id}" turns their pulleys at ${short(right)}`);
    }
    for (const [first, ...others] of Map.groupBy(drive, (p) => carriedBy(p.hinge)).values()) {
      for (const other of others) {
        if (!join(first.hinge.id, other.hinge.id)) continue;
        say(first.hinge.id, `the belt in "${f.id}" does not carry the turning over from "${first.hinge.id}" to "${other.hinge.id}", as nothing ties them: add a tie with "joints":["${first.hinge.id}","${other.hinge.id}"] and "ratio":${short(ratioOf(first, other))}`);
      }
    }
  };
  for (const f of steps) {
    try {
      drivesOf(f, hinges, scope).forEach((drive) => look(f, drive));
    } catch {
      // a belt that cannot be worked out: the kernel tells
    }
  }
  return found;
}
