// Tells when a hinge should turn further than the servo that drives it can, worked out from its limits and ties alone: no DOM and no kernel.

import { boughtPart } from './bought.js';
import { motorsByHinge } from './load.js';
import { mm } from './meshing.js';
import { evaluate, leadersOf, movedBy, scopeOf } from './model.js';

const ROUNDED = 0.5; // degrees that may be missing, as limits and ratios are often rounded

const degrees = (v) => `${Math.round(v)} degrees`;

// A joint and all that ties move along with it, as { joint, ratio: how far each goes for one degree of the first }.
// A table or a sum of two joints has no one ratio, so nothing is said of what those move.
function movedWith(joint, part, joints, scope, ratio = 1, met = []) {
  const ties = (part.ties ?? []).filter((t) => t.joints && t.ratio !== undefined && leadersOf(t)[0] === joint.id);
  return [{ joint, ratio }, ...ties.flatMap((t) => {
    const next = joints.find((j) => j.id === movedBy(t));
    if (!next || [...met, joint].includes(next)) return [];
    try {
      const own = Math.abs(evaluate(t.ratio, scope));
      return own ? movedWith(next, part, joints, scope, ratio * own, [...met, joint]) : [];
    } catch {
      return []; // the ratio cannot be worked out: the build report tells
    }
  })];
}

function sayShort({ joint, need }, hinge, name, travel) {
  const range = joint.max - joint.min;
  const servo = `its servo, "${name}",`;
  const only = `turns only about ${travel} in all`;
  const way = joint.type === 'slide' ? `slide ${mm(range)}` : `turn ${degrees(range)}`;
  const text = joint === hinge
    ? `joint "${joint.id}" should ${way}, from ${joint.min} to ${joint.max}, but ${servo} ${only}: set narrower limits, take a stepper or gear motor instead, or put gears between the servo and the hinge`
    : `joint "${joint.id}" should ${way}, for which joint "${hinge.id}" has to turn ${degrees(need)}, but ${servo} ${only}: set narrower limits, take a stepper or gear motor instead, or change the gears or the tie between them so that "${joint.id}" moves further for each turn of the servo`;
  return { id: joint.id, level: 'warning', text };
}

// What to say in the build report about hinges that should turn further than their servo can, once for each hinge with a servo.
// `massesOf` is as in motorsByHinge(). A motor whose travel is not known counts for nothing.
export function rangeProblems(part, massesOf) {
  const { joints, motorsOf } = motorsByHinge(part, massesOf) ?? { motorsOf: new Map() };
  const scope = scopeOf(part);
  return [...motorsOf].flatMap(([hinge, motors]) => {
    const [least] = motors.map(({ name }) => ({ name, travel: boughtPart(name).travel })).filter(({ travel }) => travel).sort((a, b) => a.travel - b.travel);
    if (!least) return [];
    const needs = movedWith(hinge, part, joints, scope).map(({ joint, ratio }) => ({ joint, need: (joint.max - joint.min) / ratio }));
    const most = needs.reduce((a, b) => (b.need > a.need + ROUNDED ? b : a)); // the hinge itself comes first
    return most.need > least.travel + ROUNDED ? [sayShort(most, hinge, least.name, least.travel)] : [];
  });
}
