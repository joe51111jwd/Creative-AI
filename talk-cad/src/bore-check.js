// Tells when a bought bearing, pulley or coupling does not fit the shaft that runs through it: a bought rod, lead screw or motor
// shaft, or one that is drawn as a cylinder or a straight tube. Worked out from their sizes and places alone: no DOM and no kernel.

import { BOUGHT, boughtPart } from './bought.js';
import { minus, mm } from './meshing.js';
import { cutsAway, evaluate, isBody, isBought, scopeOf, standsAt } from './model.js';
import { HAIR, LOOSE, around, isLong, partOf, shaftsOf, shared } from './shaft-check.js';

const OFF = 0.1; // mm that a hole and its shaft may differ
const KINDS = [['linear bearing', /^bearing LM/], ['tapered bearing', /^bearing 302/], ['bearing', /^bearing /], ['pulley', /^pulley /], ['coupling', /^coupling /]];
const ROD = /^(rod|lead screw) \S+$/; // not the nut of a lead screw

const fits = (hole, d) => Math.abs(hole - d) <= OFF + 1e-6;
const goesIn = (hole, { d, drawn }) => fits(hole, d) || (drawn && d < hole && hole - d <= LOOSE + HAIR); // a printed one has some room
export const kindOf = (name) => KINDS.find(([, named]) => named.test(name))?.[0];
const teethOf = (name) => name.match(/-(\d+) /)?.[1];
const thickOf = (f) => (ROD.test(f.part) ? ({ solids }) => solids[0].d : undefined);

// The holes for a shaft in a bought part, one for each end of a coupling, each as { across, from, to } along its own axis.
const holesIn = ({ hollows }) => hollows.filter(({ d, inner, at }) => d && !inner && !at.some(Boolean)).map(({ d, from, to }) => ({ across: d, from, to }));
const holesOf = (f, scope) => holesIn(partOf(f, scope));

// A straight tube as the cylinder it is, and any other step as it is.
export function straightened(f, scope) {
  if (f.type !== 'tube' || f.rot || f.path?.length !== 2) return f;
  const [from, to] = f.path.map((p) => p.map((v) => evaluate(v, scope)));
  const ways = to.map((v, k) => v - from[k]);
  const k = ways.findIndex((v) => Math.abs(v) > HAIR);
  if (k < 0 || ways.some((v, i) => i !== k && Math.abs(v) > HAIR)) return f;
  const at = f.at ?? [0, 0, 0];
  const spots = (Array.isArray(at[0]) ? at : [at]).map((spot) => spot.map((v, i) => evaluate(v, scope) + from[i]));
  return { ...f, type: 'cylinder', axis: `${ways[k] < 0 ? '-' : '+'}${'XYZ'[k]}`, at: spots, h: Math.abs(ways[k]) };
}

// The shafts that a step draws itself, like those of shaftsOf(). None for a cone.
function drawnShaftsOf(step, scope) {
  if (step.type === 'bought' || !isBody(step)) return [];
  try {
    const f = straightened(step, scope);
    if (f.type !== 'cylinder' || f.d2 !== undefined) return [];
    const [d, h] = [evaluate(f.d, scope), evaluate(f.h ?? f.depth, scope)];
    return standsAt({ ...f, h }, scope).map(({ mid, dir }) => ({ id: f.id, d, at: mid, dir, spans: [[-h / 2, h / 2]], drawn: step }));
  } catch {
    return []; // a size cannot be worked out: the build report tells
  }
}

// Whether a later cut takes a drawn shaft away in this stretch, such as the seat of a bearing in a round post.
const isCutAway = (shaft, stretch, steps, scope) => steps.slice(steps.indexOf(shaft.drawn) + 1)
  .some((c) => cutsAway(c) && (c.group ?? '') === (shaft.drawn.group ?? '') && solidsAround(c, shaft, scope)
    .some(({ across, span }) => across >= shaft.d - HAIR && span[0] <= stretch[0] + HAIR && span[1] >= stretch[1] - HAIR));

// Which of the shafts in one copy of a part count. A drawn one is a sleeve or a housing where a bought shaft is in there too or where
// it is as wide as the part, and of several around each other the widest is the one that touches.
function shaftsThatCount(inside, outside) {
  const bought = inside.filter(({ shaft }) => !shaft.drawn);
  if (bought.length) return bought;
  const slim = inside.filter(({ shaft }) => shaft.d < outside - HAIR);
  return slim.filter(({ end, shaft }) => slim.every((other) => other.end !== end || other.shaft.d <= shaft.d));
}

// Where a step lies around a shaft. What is turned, such as a sleeve with a collar, has every width of its outline.
function solidsAround(f, shaft, scope) {
  try {
    const found = around(straightened(f, scope), shaft, scope);
    if (f.type !== 'revolve') return found;
    const widths = f.profile.filter(Array.isArray).map(([r]) => 2 * evaluate(r, scope));
    return found.flatMap(({ span }) => widths.map((across) => ({ across, span })));
  } catch {
    return []; // a size cannot be worked out: the build report tells
  }
}

// Whether something between the two fills the hole in this stretch. What is wider than the hole lies around the part.
const isSleeved = (f, hole, shaft, stretch, steps, scope) => steps.some((s) => s !== f && s.id !== shaft.id && isBody(s)
  && solidsAround(s, shaft, scope).some(({ across, span }) => isLong(shared(span, stretch))
    && (across === undefined ? hole > shaft.d : across > shaft.d + HAIR && Math.abs(across - hole) <= LOOSE)));

// The holes of one copy of a part that a shaft is in, as { end, stretch }: in a coupling only the one it comes in by, since it
// may reach past the middle. A shaft that goes right through is in both, and one that ends inside at both sides in the one that fits.
function endsMet(holes, run, d) {
  const met = holes.map(({ span }, end) => ({ end, stretch: shared(span, run) })).filter(({ stretch }) => isLong(stretch));
  if (met.length < 2) return met;
  const all = holes.flatMap(({ span }) => span);
  const [low, high] = [run[0] < Math.min(...all) - HAIR, run[1] > Math.max(...all) + HAIR];
  if (low && high) return met;
  const pick = low || high
    ? met.toSorted((a, b) => (low ? 1 : -1) * (a.stretch[0] - b.stretch[0]))[0]
    : met.find(({ end }) => fits(holes[end].across, d)) ?? met[0];
  return [pick];
}

// The part of the same kind whose holes fit `needs`, with undefined for an end that nothing is in. The one most like `name` wins:
// a pulley with as many teeth, a coupling with the same hole at the free end, then the nearest outside.
function partFor(name, needs) {
  const [own, across] = [holesIn(boughtPart(name)), boughtPart(name).solids[0].d];
  const found = BOUGHT.filter((other) => kindOf(other) === kindOf(name)).flatMap((other) => {
    const part = boughtPart(other);
    const holes = holesIn(part).map((h) => h.across);
    return (holes.length > 1 ? [holes, holes.toReversed()] : [holes]).map((ends, turned) => ({
      name: other,
      turned: Boolean(turned) && holes[0] !== holes[1],
      ends,
      far: [
        teethOf(other) === teethOf(name) ? 0 : 1,
        ends.reduce((sum, hole, i) => sum + (needs[i] === undefined ? Math.abs(hole - own[i].across) : 0), 0),
        Math.abs(part.solids[0].d - across),
      ],
    }));
  }).filter(({ ends }) => needs.every((d, i) => d === undefined || fits(ends[i], d)));
  return found.sort((a, b) => a.far.map((v, i) => v - b.far[i]).find(Boolean) ?? 0)[0];
}

const rodFor = (hole) => BOUGHT.find((name) => name.startsWith('rod ') && fits(hole, boughtPart(name, 1).solids[0].d));

// What to do about a shaft that does not fit the hole at `end`.
function advice(name, holes, needs, { end, shaft }) {
  const reversed = holes.map((h) => h.across).reverse();
  if (holes.length > 1 && needs.every((d, i) => d === undefined || fits(reversed[i], d))) return 'turn it round, end for end';
  const part = partFor(name, needs) ?? partFor(name, needs.map((d, i) => (i === end ? d : undefined)));
  if (part) return `use "${part.name}"${part.turned ? ', the other way round' : ''}`;
  const rod = shaft.isRod && rodFor(holes[end].across);
  if (rod) return `use "${rod}"`;
  if (shaft.drawn) return `make "${shaft.id}" ${mm(holes[end].across)} across`;
  return `no ${kindOf(name)} on the list fits it, so ${holes[end].across > shaft.d ? 'put a printed sleeve between them' : 'change one of the two'}`;
}

// What to say in the build report about bought parts that do not go onto the shaft in them or sit loose on it, once for each pair.
export function boreProblems(part) {
  const steps = part.features.filter((f) => !f.off);
  const bought = steps.filter(isBought);
  const holed = bought.filter((f) => BOUGHT.includes(f.part) && kindOf(f.part));
  if (!holed.length) return [];
  const scope = scopeOf(part);
  const shafts = bought.filter((f) => BOUGHT.includes(f.part))
    .flatMap((f) => shaftsOf(f, scope, thickOf(f)).map((shaft) => ({ ...shaft, isRod: f.part.startsWith('rod ') })))
    .concat(steps.flatMap((f) => drawnShaftsOf(f, scope)));
  return holed.flatMap((f) => {
    const count = holesIn(boughtPart(f.part)).length;
    const outside = boughtPart(f.part).solids[0].d;
    const told = new Map();
    const copies = []; // each has shafts of its own, and is known by where its middle is
    for (const shaft of shafts) {
      const found = around(f, shaft, scope, holesOf);
      for (let i = 0; i < found.length; i += count) {
        const holes = found.slice(i, i + count);
        const middle = (Math.min(...holes.map((h) => h.span[0])) + Math.max(...holes.map((h) => h.span[1]))) / 2;
        const at = shaft.at.map((v, k) => v + middle * shaft.dir[k]);
        const met = shaft.spans.flatMap((run) => endsMet(holes, run, shaft.d))
          .filter(({ stretch }) => !shaft.drawn || !isCutAway(shaft, stretch, steps, scope));
        let copy = copies.find((one) => Math.hypot(...minus(one.at, at)) < OFF);
        if (!copy) copies.push((copy = { at, holes, inside: [] }));
        copy.inside.push(...met.map(({ end, stretch }) => ({ shaft, end, sleeved: isSleeved(f, holes[end].across, shaft, stretch, steps, scope) })));
      }
    }
    for (const { holes, inside: all } of copies) {
      const inside = shaftsThatCount(all, outside);
      const needs = holes.map(({ across }, end) => {
        const here = inside.filter((one) => one.end === end);
        return here.find((one) => !one.sleeved)?.shaft.d ?? (here.length ? across : undefined);
      });
      for (const one of inside) {
        const { shaft, end, sleeved } = one;
        const hole = holes[end].across;
        if (sleeved || goesIn(hole, shaft) || told.has(shaft.id)) continue;
        const why = hole < shaft.d ? 'so it does not go on' : 'so it sits loose';
        const where = count > 1 ? ' at that end' : '';
        told.set(shaft.id, { id: f.id, level: 'warning', text: `${kindOf(f.part)} "${f.id}" has a hole of ${mm(hole)}${where} but sits on "${shaft.id}", which is ${mm(shaft.d)} across, ${why}: ${advice(f.part, holes, needs, one)}` });
      }
    }
    return [...told.values()];
  });
}
