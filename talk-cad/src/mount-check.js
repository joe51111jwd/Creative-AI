// Tells when a motor has no screw holes in the piece it is mounted on, worked out from sizes and places alone: no DOM and no kernel.

import { boughtPart, screwHoles } from './bought.js';
import { placesIn } from './load.js';
import { PARALLEL, THIN, dot, fromAxis, minus } from './meshing.js';
import { evaluate, isBody, isBought, isFixed, onlyBought, scopeOf, standsAt } from './model.js';
import { shared } from './shaft-check.js';

const MOTOR = /^(?:stepper|servo|gearmotor|flange motor) /;
const OFF = 0.5; // mm that a hole may lie beside its screw
const ENOUGH = 2; // screws that hold a motor
const GAP = 0.2; // mm, as the prompt asks for around a bought part

const groupOf = (f) => f.group ?? '';

// Where the point `c` of a step's outline stands, `depth` / 2 along its axis, once for each copy of the step.
const placesAt = (f, c, depth, scope) => standsAt({ ...f, type: 'extrude', axis: f.axis ?? (f.type === 'hole' ? '-Z' : '+Z'), depth, shape: { kind: 'circle', d: 1, c } }, scope) ?? [];

// The round holes that a step makes, each as { c, from, to, slack }: its middle in the outline, how far it goes along the axis,
// and how far from that middle a screw may go in, which is more in a slot.
function roundsOf(f, scope) {
  const num = (v) => evaluate(v, scope);
  if (f.type === 'bought') {
    if (f.op !== 'cut') return [];
    const sold = boughtPart(f.part, f.len === undefined ? undefined : num(f.len));
    const round = sold.solids.filter(({ d, along }) => d && !along).map(({ at, from, to }) => ({ c: at, from, to, slack: OFF }));
    return [...round, ...screwHoles(sold).map(({ at, from, to }) => ({ c: at, from, to, slack: OFF }))];
  }
  const cuts = f.op === 'cut';
  if (f.type !== 'hole' && f.type !== 'extrude' && !(f.type === 'cylinder' && cuts)) return [];
  const long = f.type === 'cylinder' ? f.h ?? f.depth : f.depth ?? 'through';
  const deep = long === 'through' ? Infinity : num(long);
  const reach = { from: f.both || deep === Infinity ? -deep : Math.min(deep, 0), to: Math.max(deep, 0) };
  if (f.type !== 'extrude') return [{ c: [0, 0], ...reach, slack: OFF }];
  const shapes = cuts ? [f.shape, ...(f.shape?.also ?? [])] : f.shape?.holes ?? [];
  return shapes.filter((s) => ['circle', 'slot'].includes(s?.kind))
    .map((s) => ({ c: s.c ?? [0, 0], ...reach, slack: OFF + (s.kind === 'slot' ? Math.max(num(s.len) - num(s.w), 0) / 2 : 0) }));
}

const holesOf = (f, scope) => roundsOf(f, scope).flatMap(({ c, ...hole }) => placesAt(f, c, 0, scope).map(({ mid, dir }) => ({ at: mid, dir, centre: mid, ...hole })));

// Whether a screw along `dir` from `at`, with room from `from` to `to`, goes into a hole.
function goesInto(hole, { at, dir, from, to }) {
  const way = dot(hole.dir, dir);
  if (Math.abs(way) < PARALLEL || fromAxis(at, hole) > hole.slack) return false;
  const start = dot(minus(hole.at, at), dir);
  const [low, high] = shared([from, to], [hole.from, hole.to].map((v) => start + v * Math.sign(way)).sort((a, b) => a - b));
  return high - low > THIN;
}

// The step that cuts the seat and the screw holes of a motor into the group `on`, or into the fixed body.
function seatFor({ id, type, part, label, group, op, gap, ...place }, on, features) {
  let name = `${id}_seat`;
  for (let n = 2; features.some((f) => f.id === name); n++) name = `${id}_seat_${n}`;
  return JSON.stringify({ feature: { id: name, type, op: 'cut', ...(on && { group: on }), part, ...place, gap: GAP } });
}

// What to say in the build report about motors that nothing can be screwed to, once for each step.
export function mountProblems(part) {
  const shown = part.features.filter((f) => !f.off);
  const motors = shown.filter((f) => isBought(f) && MOTOR.test(f.part ?? '') && !part.aside?.includes(groupOf(f)));
  if (!motors.length || onlyBought(shown, part)) return [];
  // A piece that is hidden as a whole still has its holes.
  const seen = new Set(shown.map(groupOf));
  const whole = { ...part, features: part.features.filter((f) => !f.off || !seen.has(groupOf(f))).map(({ off, ...f }) => f) };
  const groups = Map.groupBy(whole.features, groupOf);
  const isPrinted = (group) => Boolean(groups.get(group)?.some(isBody)) && !onlyBought(groups.get(group), whole);
  try {
    const scope = scopeOf(part);
    const holes = [...groups.keys()].filter(isPrinted).flatMap((group) => placesIn(group, whole, scope, (f) => holesOf(f, scope)));
    return motors.flatMap((motor) => {
      const { at, from, to } = boughtPart(motor.part).screws;
      const screws = at.map((c) => placesAt(motor, c, 0, scope).map(({ mid, dir }) => ({ at: mid, dir, from, to })));
      const isHeld = (_, nth) => screws.filter((copies) => holes.some((hole) => goesInto(hole, copies[nth]))).length >= ENOUGH;
      if (screws[0].every(isHeld)) return [];
      const on = part.joints?.find((j) => isFixed(j) && j.group === motor.group)?.on;
      if (on && groups.has(on) && !isPrinted(on)) return []; // it is fastened to something bought
      const where = isPrinted(on ?? '') ? '' : ', with the "group" of the piece that holds it';
      const apart = isPrinted(groupOf(motor)) ? ', and give the motor a "group" of its own' : '';
      const text = `${motor.part.startsWith('servo') ? 'servo' : 'motor'} "${motor.id}" has no screw holes in the piece it is mounted on, so it cannot be fastened: after the body of that piece send ${seatFor(motor, on, part.features)}${where}${apart}`;
      return [{ id: motor.id, level: 'warning', text }];
    });
  } catch {
    return []; // a size cannot be worked out: the build report tells
  }
}
