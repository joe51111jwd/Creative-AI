// Tells when two gears that a tie turns together cannot mesh, worked out from their sizes alone: no DOM and no kernel.

import { coneOf, gearAcross, isCone } from './gear.js';
import { chainOf, mechanismOf } from './linkage.js';
import { evaluate, formatSize, jointAxis, scopeOf, spin, standsAt } from './model.js';

export const OFF = 0.1; // modules that the axes may be nearer or further than where the teeth fit
const SLANT_OFF = 0.1; // degrees between the slants of two gears
export const RATIO_OFF = 0.01; // of the right ratio
export const MODULE_OFF = 0.001; // of the larger module
export const PARALLEL = 0.9999; // the cosine between two axes
export const ANGLE_OFF = 0.5; // degrees
const TURN_OFF = 0.05; // of the way from one tooth to the next that a tooth may be from the middle of its gap
export const THIN = 0.01; // mm of shared height that is no more than touching

export const dot = (a, b) => a.reduce((sum, v, k) => sum + v * b[k], 0);
export const minus = (a, b) => a.map((v, k) => v - b[k]);
const plus = (a, b, by = 1) => a.map((v, k) => v + b[k] * by);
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

// The sizes of a flat gear as { teeth, module, h }: a step of its own kind, or an outline that is extruded whole. Null for any
// other. With `inside` only a step that makes a ring with teeth inside counts, and else only an outer gear.
function sizesOf(f, inside) {
  if (f.type === 'gear') return Boolean(f.inside) !== inside || isCone(f) ? null : f;
  if (inside) return null;
  const { shape } = f;
  if (f.type !== 'extrude' || shape?.kind !== 'gear' || outlinesIn(f, 'gear').length > 1 || shape.inner || shape.band || f.within || f.wrap) return null;
  return { teeth: shape.teeth, module: shape.module, h: f.depth };
}

// The one gear that a joint turns about its middle, with its sizes worked out, or null when it turns none, several or a ring.
// With `inside` it is the one ring with teeth inside instead.
// `drawn` is whether it is an outline: that one has to stand right on the axis to be judged.
export function gearOn(joint, part, scope, inside = false) {
  const gear = onlyStep(part, joint.group, 'gear');
  const sizes = gear && sizesOf(gear, inside);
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
  return { step: gear, name: joint.group, teeth, module, h, mid, dir, radius: across / 2, drawn, helix, herringbone: Boolean(helix && gear.herringbone) };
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

// How far a gear with this "turn" has a tooth past the direction `toward`, counted in teeth around `up`, at `height` along that.
function toothPast(gear, turn, toward, up, height, scope) {
  const { step: { axis = '+Z', rot }, teeth, module, h, mid, dir, helix, herringbone } = gear;
  const drawnFrom = /x$/i.test(axis) ? [0, 1, 0] : [1, 0, 0]; // where gearOutline() has a tooth with turn 0
  const tooth = spin(rot ? spin(drawnFrom, jointAxis(rot.axis), evaluate(rot.deg, scope)) : drawnFrom, dir, turn);
  const way = Math.sign(dot(dir, up));
  const risen = way * (height - dot(mid, up)) + h / 2;
  const slanted = ((herringbone ? Math.min(risen, h - risen) : risen) * Math.tan((helix * Math.PI) / 180)) / (Math.PI * module);
  return (Math.atan2(dot(tooth, spin(toward, up, 90)), dot(tooth, toward)) * teeth) / (2 * Math.PI) + way * slanted;
}

// What is wrong with the "turn" of two gear steps that fit each other in all else, or null. `turns` holds the turn that each
// gear has or was told to take for the ties before, so that all in a row are told turns that fit together.
function turnFault(a, b, turns, scope) {
  const up = a.dir;
  const way = minus(b.mid, a.mid);
  const across = plus(way, up, -dot(way, up));
  const apart = Math.hypot(...across);
  if (Math.abs(apart - (a.module * (a.teeth + b.teeth)) / 2) > OFF * a.module) return null; // not in the middle of its own joint
  const toward = across.map((v) => v / apart);
  const [first, second] = [a, b].map((g) => turns.get(g.name) ?? evaluate(g.step.turn ?? 0, scope));

  // From the middle of a gap to the nearest tooth, in teeth. Two that roll on each other keep it.
  const offAt = (height) => {
    const off = 0.5 - toothPast(a, first, toward, up, height, scope) - toothPast(b, second, toward.map((v) => -v), up, height, scope);
    return off - Math.ceil(off - 0.5 - 1e-6);
  };
  const middles = [a, b].map((g) => dot(g.mid, up));
  const low = Math.max(...[a, b].map((g, i) => middles[i] - g.h / 2));
  const high = Math.min(...[a, b].map((g, i) => middles[i] + g.h / 2));
  const off = offAt((low + high) / 2);
  // Herringbone gears whose middles are not level fit with no turn at all.
  const isEven = [low, high, ...middles.filter((v) => v > low && v < high)].every((height) => {
    const more = offAt(height) - off;
    return Math.abs(more - Math.round(more)) <= TURN_OFF;
  });
  if (!isEven) return null;

  const isFree = !turns.has(b.name) || turns.has(a.name);
  const [change, turn, keep, kept] = isFree ? [b, second, a, first] : [a, first, b, second];
  turns.set(a.name, first).set(b.name, second);
  if (Math.abs(off) <= TURN_OFF) return null;
  const right = +(turn + (Math.sign(dot(change.dir, up)) * off * 360) / change.teeth).toFixed(3);
  turns.set(change.name, right);
  const once = kept === evaluate(keep.step.turn ?? 0, scope) ? '' : `, once "${keep.name}" has its new "turn"`;
  return `gears "${a.name}" and "${b.name}" are the right distance apart, but their teeth stand on each other instead of in the gaps${once}: do not move them, but give "${change.name}" a "turn" of ${right}`;
}

function faultsOf(tie, part, scope, turns) {
  const pair = tie.joints.map((id) => part.joints?.find((j) => j.id === id));
  if (pair.some((j) => !j || j.type === 'slide') || pair[0].group === pair[1].group) return [];
  const { joints, ties: [{ ratio }] } = mechanismOf({ ...part, joints: pair, ties: [tie] });
  const [first, second] = joints;
  const facing = dot(first.dir, second.dir);
  if (Math.abs(facing) < PARALLEL) return coneFaults(tie, joints, ratio, part, scope);
  const [a, b] = joints.map((j) => gearOn(j, part, scope));
  if (!a || !b) return [];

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

  const isSized = !found.length;

  found.push(...ratioFaults(tie, ratio, -Math.sign(facing), [a, b], part, pair));

  const slant = slantFault(a, b);
  if (slant) found.push(slant);

  if (missed) {
    const way = first.dir.map((v) => +(v * (low - high)).toFixed(2) || 0);
    found.push(`${both} lie at different heights along their axes, so their teeth miss each other: move "${b.name}" by [${way.join(', ')}] to bring them level`);
  }
  if (isSized && !slant && !missed && !a.drawn && !b.drawn) {
    const turn = turnFault(a, b, turns, scope);
    if (turn) found.push(turn);
  }
  return found.map((text) => ({ id: tie.joints[0], level: 'warning', text }));
}

// What is wrong with the ratio of a tie between two gears, where `way` is 1 or -1: the sign that the ratio should have.
export function ratioFaults(tie, ratio, way, [a, b], part, pair) {
  const turns = (way * a.teeth) / b.teeth;
  if (!carriedAlike(part, pair) || Math.abs(ratio - turns) <= RATIO_OFF * Math.abs(turns)) return [];
  return [`gears "${a.name}" and "${b.name}" are tied by "${tie.id}" with a ratio of ${short(ratio)} but ${a.teeth} and ${b.teeth} teeth turn at ${short(turns)}`];
}

// The one cone gear that a joint turns about its middle, or null. `dir` runs from the middle of its wide end, `wide`, to
// the point of its cone, and `slope` is the angle of that cone in degrees. Throws for a cone that can't be made.
function coneOn(joint, part, scope) {
  const gear = onlyStep(part, joint.group, 'gear');
  if (gear?.type !== 'gear' || !isCone(gear)) return null;
  const places = standsAt(gear, scope);
  if (places?.length !== 1) return null;
  const given = ['teeth', 'module', 'h', 'cone', 'partner', 'shafts'].filter((k) => (gear[k] ?? null) !== null);
  const sizes = Object.fromEntries(given.map((k) => [k, evaluate(gear[k], scope)]));
  const { slope } = coneOf(sizes);
  const [{ mid, dir }] = places;
  const radius = (sizes.module * sizes.teeth) / 2;
  if (!(sizes.h > 0) || Math.abs(dot(dir, joint.dir)) < PARALLEL || fromAxis(mid, joint) > radius) return null;
  return { ...sizes, teeth: Math.round(sizes.teeth), name: joint.group, slope: (slope * 180) / Math.PI, wide: plus(mid, dir, -sizes.h / 2), dir, radius, joint };
}

// The same for two cones, on shafts at an angle: they mesh when both have their point where the shafts meet.
function coneFaults(tie, joints, ratio, part, scope) {
  const [a, b] = joints.map((j) => coneOn(j, part, scope));
  if (!a || !b) return [];
  const meant = [[a, b], [b, a]].every(([one, other]) => one.cone === undefined && Math.round(one.partner) === other.teeth);
  // So far apart there are others between them, unless each says that it is made for the other.
  if (!meant && Math.hypot(...minus(a.wide, b.wide)) > a.radius + b.radius + Math.max(a.module, b.module)) return [];

  const both = `gears "${a.name}" and "${b.name}"`;
  const found = [];
  const degrees = (v) => +v.toFixed(2);
  const angle = (Math.acos(dot(a.dir, b.dir)) * 180) / Math.PI;
  // Both as they should be on these shafts, whatever their own steps say.
  const right = (module) => [[a, b], [b, a]].map(([{ teeth }, other]) => coneOf({ teeth, module, h: 0, partner: other.teeth, shafts: angle }));
  const pointsApart = (module) => {
    const [first, second] = right(module).map(({ point }, i) => plus([a, b][i].wide, [a, b][i].dir, point));
    return minus(first, second);
  };
  const fits = (module) => Math.hypot(...pointsApart(module)) <= OFF * module;
  const module = [a.module, b.module].find(fits) ?? a.module;
  if (Math.abs(a.module - b.module) > MODULE_OFF * Math.max(a.module, b.module)) {
    found.push(`${both} have modules ${short(a.module)} and ${short(b.module)} but only mesh with the same one: give both ${short(module)}`);
  }

  const cones = right(module);
  [[a, b], [b, a]].forEach(([one, other], i) => {
    const slope = (cones[i].slope * 180) / Math.PI;
    if (one.cone !== undefined) {
      if (Math.abs(one.slope - slope) > ANGLE_OFF) found.push(`${both} do not fit each other: "${one.name}" has a "cone" of ${degrees(one.cone)} degrees but needs ${degrees(slope)}`);
    } else if (Math.round(one.partner) !== other.teeth) {
      found.push(`${both} do not fit each other: "${one.name}" has a "partner" of ${short(one.partner)} teeth but "${other.name}" has ${other.teeth}`);
    }
  });
  const leaning = [a, b].filter((g) => g.cone === undefined && Math.abs((g.shafts ?? 90) - angle) > ANGLE_OFF);
  if (leaning.length) {
    found.push(`${both} have shafts at ${degrees(angle)} degrees to each other but ${leaning.map((g) => `"${g.name}" is made for ${degrees(g.shafts ?? 90)}`).join(' and ')}: set "shafts" to ${degrees(angle)}`);
  }

  if (!fits(module)) {
    const way = pointsApart(module);
    const moves = [[b, way], [a, way.map((v) => -v)]];
    // Rather the one that stays on the axis of its joint, or comes back to it.
    const alone = moves.find(([g, by]) => fromAxis(plus(g.wide, by), g.joint) <= OFF * module);
    const [gear, by] = alone ?? moves[0];
    found.push(`${both} miss each other: the points of their cones, ${cones.map(({ point }) => mm(point)).join(' and ')} along their axes from "at", are ${mm(Math.hypot(...way))} apart, so move "${gear.name}"${alone ? '' : ' and its joint'} by [${by.map((v) => +v.toFixed(2) || 0).join(', ')}]`);
  }

  const way = -Math.sign(dot(a.dir, a.joint.dir) * dot(b.dir, b.joint.dir));
  found.push(...ratioFaults(tie, ratio, way, [a, b], part, joints));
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
  const turns = new Map();
  return ties.flatMap((tie) => {
    try {
      return faultsOf(tie, part, scope, turns);
    } catch {
      return []; // a size that cannot be worked out: linkageProblems() or the kernel tells
    }
  });
}
