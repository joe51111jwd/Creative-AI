// Tells when a bought ball bearing or linear bearing sits loose in the hole that holds it, worked out from their sizes and
// places alone: no DOM and no kernel. A hole that is too narrow is told as an overlap.

import { kindOf, straightened } from './bore-check.js';
import { BOUGHT } from './bought.js';
import { PARALLEL, dot, minus, mm } from './meshing.js';
import { cutsAway, evaluate, isBody, isBought, scopeOf, spanOf, standsAt } from './model.js';
import { HAIR, LOOSE, around, isLong, partOf, shared } from './shaft-check.js';

const ROOM = 0.4; // mm that a seat is made wider than its bearing, at most
const holds = (across, d) => across <= d + LOOSE + HAIR;

// The round stretches of a cut from the middle of each of its solids, as { across, from, to }. `across` is undefined for what is not round.
function cutWidths(f, scope) {
  const num = (v) => evaluate(v, scope);
  if (f.type === 'bought') {
    const gap = num(f.gap ?? 0);
    return partOf(f, scope).solids.filter(({ d, along, at }) => d && !along && !at.some(Boolean)).map(({ d, from, to }) => ({ across: d + 2 * gap, from: from - gap, to: to + gap }));
  }
  const depth = f.type === 'cylinder' ? f.h : f.depth ?? (f.type === 'hole' ? 'through' : undefined);
  const half = depth === undefined || depth === 'through' ? Infinity : num(depth) / 2;
  const all = (across) => [{ across, from: -half, to: half }];
  if (f.type === 'hole') {
    if (!f.cbore) return all(num(f.d));
    const start = half === Infinity ? 0 : -half;
    return [{ across: num(f.d), from: start, to: half }, { across: num(f.cbore.d), from: start, to: start + num(f.cbore.depth) }];
  }
  if (f.type === 'cylinder' && f.d2 === undefined && f.wall === undefined) return all(num(f.d));
  if (f.type === 'extrude' && f.shape?.kind === 'circle' && Object.keys(f.shape).every((key) => ['kind', 'd', 'c'].includes(key)) && !f.within) return all(num(f.shape.d));
  if (f.type === 'revolve' && f.profile.every(Array.isArray) && num(f.angle ?? 360) === 360) {
    const points = f.profile.map(([r, along]) => [num(r), num(along)]);
    const ends = points.map(([, along]) => along);
    const middle = (Math.min(...ends) + Math.max(...ends)) / 2;
    return points.map((p, i) => [p, points[(i + 1) % points.length]]).filter(([a, b]) => a[0] > 0 && a[0] === b[0])
      .map(([a, b]) => ({ across: 2 * a[0], from: Math.min(a[1], b[1]) - middle, to: Math.max(a[1], b[1]) - middle }));
  }
  return all(undefined);
}

// Where a body has material around a bearing, as { span, centred }. One that is `centred` may hold it by a hole of its own outline.
function materialOf(f, bearing, scope) {
  const { d, at, dir } = bearing;
  try {
    const t = f.hollow || f.wall !== undefined ? evaluate(f.hollow?.t ?? f.wall, scope) : 0;
    // Of a hollow body with room to spare only the walls at its two ends count. A tube has none there.
    const walls = (span) => (f.hollow ? [[span[0], span[0] + t], [span[1] - t, span[1]]].map((wall) => ({ span: wall, centred: false })) : []);
    const centred = around(straightened(f, scope), bearing, scope);
    if (centred.length) {
      return centred.filter(({ across }) => !(across <= d + HAIR))
        .flatMap(({ across, span }) => (t && !holds(across - 2 * t, d) && across !== undefined ? walls(span) : [{ span, centred: true }]));
    }
    const k = dir.findIndex((v) => Math.abs(v) >= PARALLEL);
    const size = k < 0 ? null : spanOf(f, scope);
    if (!size) return [];
    return (standsAt(f.type === 'cylinder' ? { ...f, h: f.h ?? f.depth } : f, scope) ?? []).map(({ mid }) => minus(mid, at))
      .filter((off) => off.every((v, i) => i === k || size[i] / 2 - Math.abs(v) >= d / 2 - HAIR))
      .flatMap((off) => {
        const middle = dot(off, dir);
        const span = [middle - size[k] / 2, middle + size[k] / 2];
        return t ? walls(span) : [{ span, centred: false }];
      });
  } catch {
    return []; // a size cannot be worked out: the build report tells
  }
}

const cutsOf = (f, bearing, scope) => around(straightened(f, scope), bearing, scope, (step) => {
  try {
    return cutWidths(step, scope);
  } catch {
    return [{ across: undefined, from: -Infinity, to: Infinity }];
  }
});

// What one piece leaves open around the bearing in a stretch, as { across, step }, once all its steps are done: 0 where it is
// solid, undefined where that is not known, and null where the piece is not there.
function openingIn(steps, stretch, d) {
  const isHere = ({ span }) => isLong(shared(span, stretch));
  let open = null;
  for (const { step, cuts, material } of steps) {
    const solid = material.filter(isHere);
    if (solid.some(({ centred }) => centred)) open = { across: 0, centred: true };
    else if (solid.length) open ??= { across: 0 };
    for (const { across } of cuts.filter(isHere)) {
      if (!open || open.across === undefined) continue;
      // A later cut that is narrower does nothing, unless the wide hole was filled before it: then it is the seat.
      const isSeat = across > d - LOOSE && holds(across, d);
      if (across === undefined || across >= open.across || isSeat) open = { across, step };
    }
  }
  return open;
}

// The narrowest hole around one copy of a bearing, or null when something holds it or nothing is around it.
function looseSeat(bearing, groups, scope) {
  const { d, run } = bearing;
  const pieces = groups.map((steps) => steps.map((step) => ({
    step,
    cuts: cutsAway(step) ? cutsOf(step, bearing, scope) : [],
    material: isBody(step) ? materialOf(step, bearing, scope) : [],
  })));
  const ends = pieces.flat().flatMap(({ cuts, material }) => [...cuts, ...material]).flatMap(({ span }) => span);
  const marks = [...run, ...ends.filter((v) => v > run[0] && v < run[1])].sort((a, b) => a - b);
  const stretches = marks.slice(1).map((to, i) => [marks[i], to]).filter(isLong);
  const found = stretches.flatMap((stretch) => pieces.map((steps) => openingIn(steps, stretch, d)))
    .filter((open) => open && (open.across !== 0 || open.centred));
  if (found.some(({ across }) => across === undefined || holds(across, d))) return null;
  return found.sort((a, b) => a.across - b.across)[0] ?? null;
}

// How to send the hole so that it fits.
function advice({ across, step }, f, d, scope) {
  const wide = +(d + ROOM).toFixed(2);
  if (step.type === 'bought') return step.part === f.part ? `send "gap":${ROOM / 2}` : `cut a seat of ${mm(wide)} instead`;
  if (step.type === 'revolve') return `send a radius of ${+(wide / 2).toFixed(2)} there`;
  if (step.cbore && Math.abs(evaluate(step.cbore.d, scope) - across) < HAIR) return `send "d":${wide} in its "cbore"`;
  return `send "d":${wide}`;
}

// What to say in the build report about bought bearings that are loose in their seat, once for each bearing and hole.
export function seatProblems(part) {
  const steps = part.features.filter((f) => !f.off);
  const bearings = steps.filter((f) => isBought(f) && BOUGHT.includes(f.part) && kindOf(f.part)?.endsWith('bearing'));
  if (!bearings.length) return [];
  const scope = scopeOf(part);
  return bearings.flatMap((f) => {
    if (f.group && steps.some((s) => s.type === 'pocket' && s.for === f.group)) return []; // follows its shape
    const groups = [...Map.groupBy(steps.filter((s) => s !== f), (s) => s.group ?? '').values()];
    const told = new Map();
    try {
      const { d, from, to } = partOf(f, scope).solids[0];
      for (const { mid, dir } of standsAt(f, scope) ?? []) {
        const seat = looseSeat({ d, at: mid, dir, run: [from, to] }, groups, scope);
        if (!seat || told.has(seat.step.id)) continue;
        told.set(seat.step.id, { id: f.id, level: 'warning', text: `${kindOf(f.part)} "${f.id}" is ${mm(d)} across but sits in "${seat.step.id}", which is ${mm(seat.across)} wide, so it is loose in its seat: ${advice(seat, f, d, scope)}, or put a printed ring between them` });
      }
    } catch {
      return []; // a size cannot be worked out: the build report tells
    }
    return [...told.values()];
  });
}
