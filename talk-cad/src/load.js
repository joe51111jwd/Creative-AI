// Tells when a servo is too weak to hold up what its hinge carries, worked out from weights and distances alone: no DOM and no kernel.

import { BOUGHT, boughtPart, hasLength, middleOf } from './bought.js';
import { chainOf, jointsOf, pointAt } from './linkage.js';
import { fromAxis, PARALLEL } from './meshing.js';
import { evaluate, isBought, jointAxis, movedByTie, PLA, scopeOf, spin, standsAt } from './model.js';

const MOST = 0.5; // of the stall torque: a servo that has to hold more than this all the time gets hot and gives way
export const OFF = 0.5; // mm that a shaft may be from the pivot line
const ROUNDS = 4; // to find the pose that is hardest to hold

const dot = (a, b) => a.reduce((sum, v, k) => sum + v * b[k], 0);
const minus = (a, b) => a.map((v, k) => v - b[k]);
const plus = (a, b) => a.map((v, k) => v + b[k]);
const short = (v) => +v.toPrecision(2);

// Where the steps of a group stand as modelled, also those it copies. `placesOf` gives those of one step as a list of { at, dir, centre, ... },
// or null for a step that does not count. One that a copy makes also has that step as `copy`.
export function placesIn(group, part, scope, placesOf, met = []) {
  if (met.includes(group)) return [];
  const num = (v) => evaluate(v, scope);
  return part.features.filter((f) => !f.off && (f.group ?? '') === group).flatMap((f) => {
    if (f.type !== 'copy') return placesOf(f) ?? [];
    const across = f.mirror && jointAxis(f.mirror);
    const about = (f.rot?.about ?? [0, 0, 0]).map(num);
    const by = (f.move ?? f.shift ?? [0, 0, 0]).map(num);
    const turn = (v) => {
      const flat = across ? v.map((x, k) => (across[k] ? -x : x)) : v;
      return f.rot ? spin(flat, jointAxis(f.rot.axis), num(f.rot.deg)) : flat;
    };
    const place = (p) => plus(turn(p), plus(by, f.rot ? minus(about, spin(about, jointAxis(f.rot.axis), num(f.rot.deg))) : [0, 0, 0]));
    return placesIn(f.of, part, scope, placesOf, [...met, group]).map((one) => ({ ...one, at: place(one.at), dir: turn(one.dir), centre: place(one.centre), copy: f }));
  });
}

// Every bought part as modelled: { name, group, step, nth: which place of the step, at, dir: of the shaft, centre: of the weight, copy }.
export function boughtOf(part, scope) {
  const placesOf = (f) => {
    if (!isBought(f)) return null;
    const [x, , z] = middleOf(boughtPart(f.part, hasLength(f.part) ? evaluate(f.len, scope) : 0)); // none has its weight off to the side in y
    const seen = (c, depth) => standsAt({ ...f, type: 'extrude', depth, shape: { kind: 'circle', d: 1, c } }, scope) ?? [];
    const centres = seen([x, 0], 2 * z);
    return seen([0, 0], 0).map(({ mid, dir }, nth) => ({ name: f.part, step: f, nth, at: mid, dir, centre: centres[nth].mid }));
  };
  const groups = [...new Set(part.features.filter((f) => !f.off).map((f) => f.group ?? ''))];
  return groups.filter((group) => !part.aside?.includes(group)).flatMap((group) => {
    try {
      return placesIn(group, part, scope, placesOf).map((one) => ({ ...one, group }));
    } catch {
      return []; // a part or a size that is not there: the kernel tells
    }
  });
}

export const hingesOf = (joints) => joints.filter((j) => (j.type ?? 'hinge') === 'hinge' && j.at);
export const moverOf = (joints, group) => chainOf(joints, group)[0]?.id; // groups with the same one are one body
// Whether a bought part sits on one of the two pieces that a hinge joins, with its shaft along the hinge.
export const sitsAlong = ({ group, dir }, j, joints) => [j.id, moverOf(joints, j.on)].includes(moverOf(joints, group)) && Math.abs(dot(dir, j.dir)) > PARALLEL;
export const drives = (servo, j, joints) => sitsAlong(servo, j, joints) && fromAxis(servo.at, j) <= OFF;

// The most torque in kgf cm that the weight of `items`, a list of { group, grams, centre }, puts on a hinge in any pose of `free`,
// the joints that go their way by themselves. The others stay as modelled.
function mostTorque(hinge, items, joints, free) {
  const torqueAt = (values) => {
    const [at, tip] = [hinge.at, plus(hinge.at, hinge.dir)].map((p) => pointAt(joints, values, hinge.on, p));
    const dir = minus(tip, at);
    const [x, y] = items.reduce((sum, { group, grams, centre }) => {
      const way = minus(pointAt(joints, values, group, centre), at);
      return sum.map((v, k) => v + grams * way[k]);
    }, [0, 0]);
    return (dir[1] * x - dir[0] * y) / 10000;
  };
  // As one hinge turns, the torque goes up and down as a sine, so three places tell where it is highest.
  const placesOf = (j, torque) => {
    if (j.type === 'slide') return [j.min, j.max];
    const [a, b, c] = [0, 120, 240].map(torque);
    const top = (Math.atan2(Math.sqrt(3) * (b - c), 2 * a - b - c) * 180) / Math.PI;
    const first = top + 360 * Math.ceil((j.min - top) / 360);
    return [j.min, j.max, ...(first <= j.max ? [first] : [])];
  };
  return Math.max(...[1, -1].map((sign) => {
    const values = Object.fromEntries(joints.map((j) => [j.id, free.includes(j) ? Math.min(Math.max(0, j.min), j.max) : 0]));
    let most = sign * torqueAt(values);
    for (let round = 0; round < ROUNDS; round++) {
      const before = most;
      for (const j of free) {
        const torque = (v) => sign * torqueAt({ ...values, [j.id]: v });
        for (const v of placesOf(j, torque)) {
          const found = torque(v);
          if (found > most) [most, values[j.id]] = [found, v];
        }
      }
      if (most - before <= 1e-6) break;
    }
    return most;
  }));
}

function sayWeak(hinge, servos, grams, need) {
  const has = servos.reduce((sum, { name }) => sum + boughtPart(name).stall, 0);
  if (need <= MOST * has) return [];
  const own = [...new Set(servos.map(({ name }) => `"${name}"`))].join(' and ');
  const stronger = BOUGHT.filter((name) => !hasLength(name) && MOST * boughtPart(name).stall * servos.length >= need)
    .sort((a, b) => boughtPart(a).stall - boughtPart(b).stall)[0];
  const text = `joint "${hinge.id}" needs up to ${short(need)} kg cm of torque to hold up the ${short(grams)} g it carries, but its ${servos.length > 1 ? `${servos.length} servos, ${own}, stall` : `${own} stalls`} at ${short(has)} kg cm and can hold only half of that for long: `
    + `take a stronger servo${stronger ? `, such as "${stronger}"` : ' than any in the list'}, make what it carries shorter or lighter, or add a counterweight on the other side of the hinge`;
  return [{ id: hinge.id, level: 'warning', text }];
}

// What to say in the build report about hinges whose own servo cannot hold up what they carry. `massesOf` gives what is printed
// of each group as modelled, as { group: { volume, centre } }, and is only asked when a servo sits on a hinge. A bought part
// whose weight is not known counts for nothing.
export function loadProblems(part, massesOf) {
  if (!part.joints?.length || !part.features.some((f) => isBought(f) && !f.off)) return [];
  const scope = scopeOf(part);
  const joints = jointsOf(part);
  const bought = boughtOf(part, scope).map((one) => ({ ...one, grams: boughtPart(one.name).weight ?? 0 }));
  const hinges = hingesOf(joints);
  const driven = bought.filter(({ name }) => boughtPart(name).stall).flatMap((servo) => {
    const own = hinges.filter((j) => drives(servo, j, joints));
    return own.length ? [{ servo, own }] : [];
  });
  if (!driven.length) return [];

  const printed = Object.entries(massesOf()).map(([group, { volume, centre }]) => ({ group, grams: volume * PLA, centre }));
  const items = [...printed, ...bought].filter(({ grams }) => grams > 0);
  const carriedBy = (j) => items.filter(({ group }) => chainOf(joints, group).includes(j));
  // On one line with several hinges, a servo turns the one whose own piece is nearest to its shaft.
  const servosOf = Map.groupBy(driven, ({ servo, own }) => {
    const away = (j) => Math.min(...items.filter(({ group }) => moverOf(joints, group) === j.id && group !== servo.group).map(({ centre }) => Math.hypot(...minus(centre, servo.at))));
    return own.length > 1 ? own.reduce((a, b) => (away(b) < away(a) ? b : a)) : own[0];
  });
  return hinges.filter((j) => servosOf.has(j)).flatMap((hinge) => {
    const carried = carriedBy(hinge);
    const free = joints.filter((j) => (j === hinge || !movedByTie(j, part)) && Number.isFinite(j.min) && Number.isFinite(j.max)
      && (chainOf(joints, hinge.group).includes(j) || carried.some(({ group }) => chainOf(joints, group).includes(j))));
    return sayWeak(hinge, servosOf.get(hinge).map(({ servo }) => servo), carried.reduce((sum, { grams }) => sum + grams, 0), mostTorque(hinge, carried, joints, free));
  });
}
