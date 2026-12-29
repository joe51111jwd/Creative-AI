// Tells when two gears that a tie turns together cannot mesh, worked out from their sizes alone: no DOM and no kernel.

import { gearAcross, isCone } from './gear.js';
import { chainOf, mechanismOf } from './linkage.js';
import { evaluate, formatSize, scopeOf, standsAt } from './model.js';

export const OFF = 0.1; // modules that the axes may be nearer or further than where the teeth fit
const SLANT_OFF = 0.1; // degrees between the slants of two gears
export const RATIO_OFF = 0.01; // of the right ratio
export const MODULE_OFF = 0.001; // of the larger module
export const PARALLEL = 0.9999; // the cosine between two axes
export const THIN = 0.01; // mm of shared height that is no more than touching

export const dot = (a, b) => a.reduce((sum, v, k) => sum + v * b[k], 0);
export const minus = (a, b) => a.map((v, k) => v - b[k]);
export const mm = (v) => formatSize(v, 'mm');
export const short = (v) => +v.toPrecision(4);

// How far a point is from the line through `at` along the unit vector `dir`.
export function fromAxis(p, { at, dir }) {
  const way = minus(p, at);
  const along = dot(way, dir);
  return Math.hypot(...way.map((v, k) => v - along * dir[k]));
}

// Every outline of a kind, "gear" or "rack", in a step, also one that is a hole in another outline.
export const outlinesIn = (v, kind) => (v && typeof v === 'object' ? [...(v.kind === kind ? [v] : []), ...Object.values(v).flatMap((x) => outlinesIn(x, kind))] : []);
export const isToothed = (f, kind) => f.type === kind || outlinesIn(f, kind).length > 0;

// The one step of a group that makes a gear or a rack, or null when none, several or a copy do.
export function onlyStep(part, group, kind) {
  const steps = part.features.filter((f) => !f.off);
  const own = steps.filter((f) => f.group === group);
  const copied = own.some((f) => f.type === 'copy' && steps.some((s) => isToothed(s, kind) && s.group === f.of));
  const [step, ...more] = own.filter((f) => isToothed(f, kind));
  return !step || more.length || copied || (step.op ?? 'add') !== 'add' ? null : step;
}

// The sizes of a flat outer gear as { teeth, module, h }: a step of its own kind, or an outline that is extruded whole. Null for any other.
function sizesOf(f) {
  if (f.type === 'gear') return f.inside || isCone(f) ? null : f;
  const { shape } = f;
  if (f.type !== 'extrude' || shape?.kind !== 'gear' || outlinesIn(f, 'gear').length > 1 || shape.inner || shape.band || f.within || f.wrap) return null;
  return { teeth: shape.teeth, module: shape.module, h: f.depth };
}

// The one gear that a joint turns about its middle, with its sizes worked out, or null when it turns none, several or a ring.
// `drawn` is whether it is an outline: that one has to stand right on the axis to be judged.
export function gearOn(joint, part, scope) {
  const gear = onlyStep(part, joint.group, 'gear');
  const sizes = gear && sizesOf(gear);
  if (!sizes) return null;
  const places = standsAt(gear, scope);
  if (places?.length !== 1) return null;
  const [{ mid, dir }] = places;
  const drawn = gear.type !== 'gear';
  const [count, module, long, across] = [sizes.teeth, sizes.module, sizes.h, gearAcross(sizes)].map((v) => evaluate(v, scope));
  const [teeth, h] = drawn ? [Math.round(count), Math.abs(long)] : [count, long]; // as the kernel builds them
  if (!(teeth > 0 && module > 0 && h > 0)) return null; // the build report tells
  if (Math.abs(dot(dir, joint.dir)) < PARALLEL || fromAxis(mid, joint) > (drawn ? OFF * module : across / 2)) return null; // only carried along
  const helix = drawn ? 0 : evaluate(gear.helix ?? 0, scope);
  return { name: joint.group, teeth, module, h, mid, dir, radius: across / 2, drawn, helix, herringbone: Boolean(helix && gear.herringbone) };
}

// What is wrong with the slants of the teeth of two gears side by side, or null. A slant is the same seen from either
// end, but the two halves of a herringbone gear change places when it is seen from the other one.
function slantFault(a, b) {
  const both = `gears "${a.name}" and "${b.name}"`;
  if (a.herringbone !== b.herringbone && a.helix && b.helix) return `${both} cannot mesh, as only "${(a.herringbone ? a : b).name}" is a herringbone gear: make both of them one, or neither`;
  const way = (a.herringbone || b.herringbone) && dot(a.dir, b.dir) < 0 ? 1 : -1;
  if (Math.abs(a.helix - way * b.helix) <= SLANT_OFF) return null;
  const [change, keep] = b.drawn ? [a, b] : [b, a];
  const alike = keep.herringbone && !change.herringbone ? ' and "herringbone":true' : '';
  return `${both} have teeth that slant ${short(a.helix)} and ${short(b.helix)} degrees, which do not mesh: give "${change.name}" a "helix" of ${short(way * keep.helix) || 0}${alike}`;
}

function faultsOf(tie, part, scope) {
  const pair = tie.joints.map((id) => part.joints?.find((j) => j.id === id));
  if (pair.some((j) => !j || j.type === 'slide') || pair[0].group === pair[1].group) return [];
  const { joints, ties: [{ ratio }] } = mechanismOf({ ...part, joints: pair, ties: [tie] });
  const [first, second] = joints;
  const [a, b] = joints.map((j) => gearOn(j, part, scope));
  const facing = dot(first.dir, second.dir);
  if (!a || !b || Math.abs(facing) < PARALLEL) return [];

  const module = Math.max(a.module, b.module);
  const apart = fromAxis(second.at, first);
  // Further apart there is a belt or a chain between them, and on one axis they are joined by way of others.
  if (apart > a.radius + b.radius + module || apart < OFF * module) return [];

  const [low, high] = [a, b].map((g) => dot(g.mid, first.dir));
  const missed = (a.h + b.h) / 2 - Math.abs(high - low) < THIN;
  if (missed && (a.drawn || b.drawn)) return []; // they may turn each other by way of gears between them

  const both = `gears "${a.name}" and "${b.name}"`;
  const found = [];
  const right = (module * (a.teeth + b.teeth)) / 2;
  if (Math.abs(a.module - b.module) > MODULE_OFF * module) {
    const fits = (2 * apart) / (a.teeth + b.teeth);
    found.push(`${both} have modules ${short(a.module)} and ${short(b.module)} but only mesh with the same one, which is ${short(fits)} for axes ${mm(apart)} apart`);
  } else if (Math.abs(apart - right) > OFF * module) found.push(`${both} are ${mm(apart)} apart but mesh at ${mm(right)}`);

  const turns = (-Math.sign(facing) * a.teeth) / b.teeth;
  if (carriedAlike(part, pair) && Math.abs(ratio - turns) > RATIO_OFF * Math.abs(turns)) {
    found.push(`${both} are tied by "${tie.id}" with a ratio of ${short(ratio)} but ${a.teeth} and ${b.teeth} teeth turn at ${short(turns)}`);
  }

  const slant = slantFault(a, b);
  if (slant) found.push(slant);

  if (missed) {
    const way = first.dir.map((v) => +(v * (low - high)).toFixed(2) || 0);
    found.push(`${both} lie at different heights along their axes, so their teeth miss each other: move "${b.name}" by [${way.join(', ')}] to bring them level`);
  }
  return found.map((text) => ({ id: tie.joints[0], level: 'warning', text }));
}

// Whether the same joints carry two joints. Each counts from what carries it, so otherwise the teeth alone don't give the ratio.
export function carriedAlike(part, joints) {
  const [a, b] = joints.map((j) => chainOf(part.joints, j.group).slice(1).map((c) => c.id).join());
  return a === b;
}

// What to say in the build report about tied gears whose sizes or places do not fit each other. A joint that
// follows two others does so by way of gears between them, so there the teeth of a pair tell nothing.
export function meshingProblems(part) {
  const ties = part.ties?.filter((t) => t.joints?.length === 2) ?? [];
  if (!ties.length) return [];
  const scope = scopeOf(part);
  return ties.flatMap((tie) => {
    try {
      return faultsOf(tie, part, scope);
    } catch {
      return []; // a size that cannot be worked out: linkageProblems() or the kernel tells
    }
  });
}
