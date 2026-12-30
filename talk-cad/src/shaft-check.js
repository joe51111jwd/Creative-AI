// Tells when the hole in a gear does not fit the shaft of the motor or the smooth rod it sits on, worked out from their sizes
// and places alone: no DOM and no kernel.

import { boughtPart } from './bought.js';
import { PARALLEL, THIN, dot, fromAxis, minus, mm } from './meshing.js';
import { evaluate, fastenedTo, isBody, isBought, scopeOf, spanOf, standsAt } from './model.js';

const ROOM = 0.2; // mm that a printed hole is made wider than its shaft
export const LOOSE = 0.5; // mm that it may be wider before the gear spins on the shaft
export const HAIR = 0.01; // mm that sizes and axes may be off
const cuts = (f) => f.type === 'hole' || f.op === 'cut';
const sameGroup = (a, b) => (a.group ?? '') === (b.group ?? '');
export const shared = (a, b) => [Math.max(a[0], b[0]), Math.min(a[1], b[1])];
export const isLong = ([from, to]) => to - from >= THIN;

export const isRod = (name) => /^rod \S+$/.test(name); // not a rod end
export const partOf = (f, scope) => boughtPart(f.part, f.len === undefined ? undefined : evaluate(f.len, scope));

// The round solids of a bought part about its own axis, each as { across, from, to } along it.
const roundsOf = ({ solids }) => solids.filter(({ d, af, along, at }) => (d ?? af) && !along && !at.some(Boolean)).map(({ d, af, from, to }) => ({ across: d ?? af, from, to }));

// The same for any step, from the middle of each of its solids. `across` is undefined when it is not worked out here.
function widthsOf(f, scope) {
  if (f.type === 'bought') {
    const gap = f.op === 'cut' ? evaluate(f.gap ?? 0, scope) : 0;
    return roundsOf(partOf(f, scope)).map((r) => ({ across: r.across + 2 * gap, from: r.from - gap, to: r.to + gap }));
  }
  if (f.type === 'hole' && (f.depth ?? 'through') === 'through') return [{ across: evaluate(f.d, scope), from: -Infinity, to: Infinity }];
  const own = 'XYZ'.indexOf((f.axis ?? 'Z').slice(-1).toUpperCase());
  const span = spanOf({ ...f, rot: undefined }, scope);
  const long = span ? span[own] : Math.abs(evaluate(f.type === 'extrude' ? f.depth : f.h, scope));
  return [{ across: span ? Math.min(...span.filter((_, k) => k !== own)) : undefined, from: -long / 2, to: long / 2 }];
}

// Where a step lies around the axis of a shaft, as { across, span }, with `span` from where to where it runs along that axis.
// `widths` gives what to look at in it: its solids, or for another check its holes.
export function around(f, shaft, scope, widths = widthsOf) {
  try {
    const places = (standsAt(f.type === 'cylinder' ? { ...f, h: f.h ?? f.depth } : f, scope) ?? [])
      .filter(({ mid, dir }) => Math.abs(dot(dir, shaft.dir)) >= PARALLEL && fromAxis(mid, shaft) <= HAIR);
    return places.flatMap(({ mid, dir }) => {
      const [middle, way] = [dot(minus(mid, shaft.at), shaft.dir), Math.sign(dot(dir, shaft.dir))];
      return widths(f, scope).map(({ across, from, to }) => ({ across, span: [middle + from * way, middle + to * way].sort((a, b) => a - b) }));
    });
  } catch {
    return []; // a size cannot be worked out: the build report tells
  }
}

// The shafts of a motor, or a smooth rod as one, each as { id, group, name, rod, d, at, dir, spans }, with `rod` true for a rod.
// None for a servo, whose shaft carries a horn. `thick` gives the diameter in a bought part for a check that looks at other
// shafts too, and nothing when it has none.
export function shaftsOf(f, scope, thick) {
  try {
    const part = partOf(f, scope);
    const rod = isRod(f.part);
    const own = rod ? part.solids[0].d : part.shaft;
    const d = thick ? thick(part) : own;
    if (!d || f.part.startsWith('servo')) return [];
    const name = rod ? `the rod "${f.id}"` : `the shaft of "${f.id}"`;
    const spans = roundsOf(part).filter(({ across }) => across === d).map(({ from, to }) => [from, to]);
    return (standsAt(f, scope) ?? []).map(({ mid, dir }) => ({ id: f.id, group: f.group, name, rod, d, at: mid, dir, spans }));
  } catch {
    return [];
  }
}

function boreOf(gear, scope) {
  try {
    return evaluate(gear.bore, scope);
  } catch {
    return 0;
  }
}

// Whether the shaft meets the hole of the gear itself in this stretch: nothing else fills it, and no later cut makes it wider.
function isBare(gear, bore, shaft, stretch, steps, scope) {
  const widened = (f) => steps.slice(steps.indexOf(f) + 1).some((c) => cuts(c) && sameGroup(c, f) && around(c, shaft, scope)
    .some(({ across = Infinity, span }) => across > bore + HAIR && span[0] <= stretch[0] + HAIR && span[1] >= stretch[1] - HAIR));
  const fills = (f) => around(f, shaft, scope).some(({ across, span }) => isLong(shared(span, stretch))
    // What is wider than the hole and in another group lies around the gear, such as a ring or a housing.
    && (across === undefined || (across > shaft.d + HAIR && (sameGroup(f, gear) || across <= bore + LOOSE))));
  const isOther = (f) => f !== gear && f.id !== shaft.id && isBody(f) && !f.inside;
  return !widened(gear) && !steps.some((f) => isOther(f) && fills(f) && !(sameGroup(f, gear) && widened(f)));
}

// What to say in the build report about gears that do not go onto their shaft or spin loose on it, once for each.
// A gear may turn freely on a rod, so there a wide hole is wrong only when both move as one.
export function shaftProblems(part) {
  const steps = part.features.filter((f) => !f.off);
  const bought = steps.filter(isBought);
  const gears = steps.filter((f) => f.type === 'gear' && isBody(f) && f.bore);
  if (!bought.length || !gears.length) return [];
  const scope = scopeOf(part);
  const shafts = bought.flatMap((f) => shaftsOf(f, scope));
  const carrier = ({ group }) => fastenedTo(part.joints ?? [], group) ?? '';
  return gears.flatMap((gear) => {
    for (const shaft of shafts) {
      const stretch = around(gear, shaft, scope).flatMap(({ span }) => shaft.spans.map((s) => shared(s, span))).find(isLong);
      if (!stretch) continue;
      const bore = boreOf(gear, scope);
      const [tight, loose] = [bore < shaft.d - HAIR, bore > shaft.d + LOOSE + HAIR && (!shaft.rod || carrier(gear) === carrier(shaft))];
      if (!(bore > 0) || !(tight || loose) || !isBare(gear, bore, shaft, stretch, steps, scope)) continue;
      const why = tight ? 'so it does not go on' : 'so it spins loose';
      return [{ id: gear.id, level: 'warning', text: `gear "${gear.id}" has a bore of ${mm(bore)} but sits on ${shaft.name}, which is ${mm(shaft.d)} across, ${why}: send "bore":${+(shaft.d + ROOM).toFixed(2)}` }];
    }
    return [];
  });
}
