// Tells when two gears that a tie turns together cannot mesh, worked out from their sizes alone: no DOM and no kernel.

import { gearAcross } from './gear.js';
import { chainOf, mechanismOf } from './linkage.js';
import { evaluate, formatSize, scopeOf, standsAt } from './model.js';

const OFF = 0.1; // modules that the axes may be nearer or further than where the teeth fit
const RATIO_OFF = 0.01; // of the right ratio
const MODULE_OFF = 0.001; // of the larger module
const PARALLEL = 0.9999; // the cosine between two axes
const THIN = 0.01; // mm of shared height that is no more than touching

const dot = (a, b) => a.reduce((sum, v, k) => sum + v * b[k], 0);
const minus = (a, b) => a.map((v, k) => v - b[k]);
const mm = (v) => formatSize(v, 'mm');
const short = (v) => +v.toPrecision(4);

// How far a point is from the line through `at` along the unit vector `dir`.
function fromAxis(p, { at, dir }) {
  const way = minus(p, at);
  const along = dot(way, dir);
  return Math.hypot(...way.map((v, k) => v - along * dir[k]));
}

// The one gear that a joint turns about its middle, with its sizes worked out, or null when it turns none, several or a ring.
function gearOn(joint, part, scope) {
  const steps = part.features.filter((f) => !f.off);
  const isGear = (f) => f.type === 'gear';
  const own = steps.filter((f) => f.group === joint.group);
  const copied = own.some((f) => f.type === 'copy' && steps.some((s) => isGear(s) && s.group === f.of));
  const [gear, ...more] = own.filter(isGear);
  if (!gear || more.length || copied || gear.inside || (gear.op ?? 'add') !== 'add') return null;
  const places = standsAt(gear, scope);
  if (places?.length !== 1) return null;
  const [{ mid, dir }] = places;
  const [teeth, module, h, across] = [gear.teeth, gear.module, gear.h, gearAcross(gear)].map((v) => evaluate(v, scope));
  if (!(teeth > 0 && module > 0 && h > 0)) return null; // the build report tells
  if (Math.abs(dot(dir, joint.dir)) < PARALLEL || fromAxis(mid, joint) > across / 2) return null; // only carried along
  return { name: joint.group, teeth, module, h, mid, radius: across / 2 };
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

  const both = `gears "${a.name}" and "${b.name}"`;
  const found = [];
  const right = (module * (a.teeth + b.teeth)) / 2;
  if (Math.abs(a.module - b.module) > MODULE_OFF * module) {
    const fits = (2 * apart) / (a.teeth + b.teeth);
    found.push(`${both} have modules ${short(a.module)} and ${short(b.module)} but only mesh with the same one, which is ${short(fits)} for axes ${mm(apart)} apart`);
  } else if (Math.abs(apart - right) > OFF * module) found.push(`${both} are ${mm(apart)} apart but mesh at ${mm(right)}`);

  // A joint counts from what carries it, so between two that are carried differently the teeth alone don't give the ratio.
  const [carryA, carryB] = pair.map((j) => chainOf(part.joints, j.group).slice(1).map((c) => c.id).join());
  const turns = (-Math.sign(facing) * a.teeth) / b.teeth;
  if (carryA === carryB && Math.abs(ratio - turns) > RATIO_OFF * Math.abs(turns)) {
    found.push(`${both} are tied by "${tie.id}" with a ratio of ${short(ratio)} but ${a.teeth} and ${b.teeth} teeth turn at ${short(turns)}`);
  }

  const [low, high] = [a, b].map((g) => dot(g.mid, first.dir));
  if ((a.h + b.h) / 2 - Math.abs(high - low) < THIN) {
    const way = first.dir.map((v) => +(v * (low - high)).toFixed(2) || 0);
    found.push(`${both} lie at different heights along their axes, so their teeth miss each other: move "${b.name}" by [${way.join(', ')}] to bring them level`);
  }
  return found.map((text) => ({ id: tie.joints[0], level: 'warning', text }));
}

// What to say in the build report about tied gears whose sizes or places do not fit each other.
export function meshingProblems(part) {
  const ties = part.ties?.filter((t) => t.joints) ?? [];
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
