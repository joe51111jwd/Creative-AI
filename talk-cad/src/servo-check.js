// Tells when the shaft of a servo stands a little beside the hinge it should turn, worked out from their places alone: no DOM and no kernel.

import { boughtOf, drives, hingesOf, moverOf, OFF, placesIn, sitsAlong } from './load.js';
import { chainOf, jointsOf } from './linkage.js';
import { dot, fromAxis, isToothed, minus, mm, PARALLEL } from './meshing.js';
import { evaluate, groupsAtPin, isBody, isBought, jointAxis, scopeOf, spanOf, spin, standsAt } from './model.js';

const BESIDE = 15; // mm from the pivot line: a servo further off is there for something else
const HAIR = 0.005; // mm, less than is said
const PASSES_ON = /^(?:rod|coupling|lead screw|pulley) (?!nut|end )/; // bought parts that a shaft turns
const CALLED = /(?:^|[ _])(?:crank|rod|gear|pinion|rack|pulley|belt)s?(?:$|[ _\d])/i;

const isServo = ({ name }) => name.startsWith('servo');

// Whether a tie moves a hinge along with something else. A pin does when the hinge moves only one of the pieces it holds together.
const isTied = (hinge, part, joints) => (part.ties ?? []).some((t) => (t.joints
  ? t.joints.includes(hinge.id)
  : new Set(t.groups.map((g) => groupsAtPin(part, g).some((group) => chainOf(joints, group).includes(hinge)))).size > 1));

// Where all that a shaft may turn stands, as { at, dir, group, span }. One with a `span` is only known by its name.
function passersOf(part, scope) {
  const placesOf = (f) => {
    const real = isBought(f) ? PASSES_ON.test(f.part) : ['gear', 'rack'].some((kind) => isToothed(f, kind));
    if (!isBody(f) || !(real || (!isBought(f) && [f.id, f.group, f.label].some((name) => CALLED.test(name ?? ''))))) return null;
    const span = real ? undefined : spanOf(f, scope);
    return span === null ? null : standsAt(isBought(f) ? { ...f, type: 'extrude', depth: 0 } : f, scope)?.map(({ mid, dir }) => ({ at: mid, dir, centre: mid, span }));
  };
  return [...new Set(part.features.map((f) => f.group ?? ''))].flatMap((group) => {
    try {
      return placesIn(group, part, scope, placesOf).map((one) => ({ ...one, group }));
    } catch {
      return []; // a size cannot be worked out: the build report tells
    }
  });
}

// Whether something on the shaft of a servo may turn the hinge from there. What the hinge itself turns is only named after it, such as a crank with a handle.
const passesOn = (servo, hinge, passers, joints) => passers.some(({ at, dir, group, span }) => {
  if (!span) return Math.abs(dot(dir, servo.dir)) > PARALLEL && fromAxis(at, servo) <= OFF;
  const way = minus(servo.at, at);
  const along = dot(way, servo.dir);
  return moverOf(joints, group) !== hinge.id && way.every((v, k) => Math.abs(v - along * servo.dir[k]) <= span[k] / 2 + OFF);
});

// `written` moved by `way`. A number that stays is kept as it is written, as it may follow a size.
const moved = (written, way, scope) => JSON.stringify(written.map((v, k) => (Math.abs(way[k]) < HAIR ? v : +(evaluate(v, scope) + way[k]).toFixed(2) || 0)));

// What to send so that a servo moves by `way`.
function sendFor({ step, copy, nth }, way, scope) {
  if (copy) return `send "move":${moved(copy.move ?? copy.shift ?? [0, 0, 0], way, scope)} for "${copy.id}"`;
  if ([step.repeat ?? []].flat().length) return `move "${step.id}" by that much`;
  const own = step.rot?.about ? spin(way, jointAxis(step.rot.axis), -evaluate(step.rot.deg, scope)) : way; // it is turned about a point that stays
  const at = step.at ?? [0, 0, 0];
  if (!Array.isArray(at[0])) return `send "at":${moved(at, own, scope)} for "${step.id}"`;
  return `send "at":[${at.map((spot, i) => (i === nth ? moved(spot, own, scope) : JSON.stringify(spot))).join(',')}] for "${step.id}"`;
}

// What to say in the build report about servos that stand beside the hinge they should turn, once for each step.
export function servoProblems(part) {
  if (!part.joints?.length || !part.features.some((f) => isBought(f) && !f.off && isServo({ name: f.part ?? '' }))) return [];
  const scope = scopeOf(part);
  const joints = jointsOf(part);
  const hinges = hingesOf(joints);
  const passers = passersOf(part, scope);
  const told = new Set();
  // The copies come last, as they move along with what they copy.
  const servos = boughtOf(part, scope).filter(isServo).sort((a, b) => Boolean(a.copy) - Boolean(b.copy));
  return servos.flatMap((servo) => {
    if (told.has(servo.step) || hinges.some((j) => drives(servo, j, joints))) return [];
    const [hinge] = hinges.filter((j) => sitsAlong(servo, j, joints) && fromAxis(servo.at, j) <= BESIDE).sort((a, b) => fromAxis(servo.at, a) - fromAxis(servo.at, b));
    if (!hinge || isTied(hinge, part, joints) || passesOn(servo, hinge, passers, joints)) return [];
    told.add(servo.step);
    const from = minus(servo.at, hinge.at);
    const along = dot(from, hinge.dir);
    const off = from.map((v, k) => v - along * hinge.dir[k]);
    const sides = off.flatMap((v, k) => (Math.abs(v) < HAIR ? [] : [`${mm(Math.abs(v))} toward ${v < 0 ? '-' : '+'}${'XYZ'[k]}`]));
    const where = sides.length > 1 ? `${mm(Math.hypot(...off))} beside its pivot line, ${sides.join(' and ')}` : `${sides[0].replace(' toward', ' beside its pivot line, toward')}`;
    const { id } = servo.copy ?? servo.step;
    return [{ id, level: 'warning', text: `servo "${id}" cannot turn joint "${hinge.id}", as its shaft is ${where}: ${sendFor(servo, off.map((v) => -v), scope)}, and move the cut for its seat along with it` }];
  });
}
