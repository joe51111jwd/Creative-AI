// Tells when a servo, a stepper or an industrial servo motor is too weak to hold up what its hinge carries, and how much more it can hold, worked out from weights and distances alone: no DOM and no kernel.

import { BOUGHT, boughtPart, hasLength, middleOf } from './bought.js';
import { chainOf, jointsOf, pointAt } from './linkage.js';
import { fromAxis, PARALLEL } from './meshing.js';
import { evaluate, fastenedTo, GRAMS_PER_OUNCE, groupMeant, isBought, JOINT_WORD, jointAxis, meansWhole, movedByTie, MOVEMENT, PLA, scopeOf, spin, standsAt, withoutAfter } from './model.js';
import { lastPieces } from './reach.js';

const MOST = 0.5; // of the stall or holding torque: a servo that has to hold more than this all the time gets hot and gives way, and a stepper slips at a jolt or with less current. A rated torque counts in full
export const OFF = 0.5; // mm that a shaft may be from the pivot line
const ROUNDS = 4; // to find the pose that is hardest to hold
const TRIES = 12; // to find the weight that a motor can just hold
const CLOSE = 0.99; // of what a motor can hold: near enough to stop

const dot = (a, b) => a.reduce((sum, v, k) => sum + v * b[k], 0);
const minus = (a, b) => a.map((v, k) => v - b[k]);
const plus = (a, b) => a.map((v, k) => v + b[k]);
const short = (v) => +v.toPrecision(2);
const torqueOf = (name) => boughtPart(name).stall ?? boughtPart(name).holds ?? boughtPart(name).rated;
const lastingOf = (name) => boughtPart(name).rated ?? MOST * torqueOf(name); // what it can hold up all the time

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

const sumOf = (motors, torque) => motors.reduce((sum, { name }) => sum + torque(name), 0);
const strengthOf = (motors) => sumOf(motors, lastingOf);
const isServo = ({ name }) => Boolean(boughtPart(name).stall);
const isRated = ({ name }) => Boolean(boughtPart(name).rated);
const isAnyServo = (motor) => isServo(motor) || isRated(motor);
const kindOf = (motors) => (motors.every(isServo) ? 'servo' : 'motor');

function sayWeak(hinge, motors, grams, need) {
  const lasting = strengthOf(motors);
  if (need <= lasting) return [];
  const has = sumOf(motors, torqueOf);
  const many = motors.length > 1;
  const own = [...new Set(motors.map(({ name }) => `"${name}"`))].join(' and ');
  const kind = kindOf(motors);
  const field = kind === 'servo' ? 'stall' : motors.every(isRated) ? 'rated' : 'holds';
  const enough = (fields) => BOUGHT.filter((name) => !hasLength(name) && fields.some((one) => boughtPart(name)[one]) && lastingOf(name) * motors.length >= need)
    .sort((a, b) => lastingOf(a) - lastingOf(b))[0];
  // One of the same kind if there is one, and otherwise the motor of a machine, which a hobby servo makes way for only then.
  const same = enough([field]);
  const other = same ? undefined : enough(['holds', 'rated']);
  const stronger = kind === 'motor' ? same ?? other : same;
  const instead = other && !stronger ? `, or a motor such as "${other}" instead` : '';
  const also = kind === 'servo' ? '' : 'put a gear or belt between the motor and the hinge, ';
  const weak = kind === 'servo' ? `${many ? 'stall' : 'stalls'} at ${short(has)} kg cm and can hold only half of that for long`
    : motors.some(isRated) ? `can hold only ${short(lasting)} kg cm for long`
    : `${many ? 'hold' : 'holds'} at most ${short(has)} kg cm and can be trusted with only half of that`;
  const text = `joint "${hinge.id}" needs up to ${short(need)} kg cm of torque to hold up the ${short(grams)} g it carries, but its ${many ? `${motors.length} ${kind}s, ${own},` : own} ${weak}: `
    + `take a stronger ${kind}${stronger ? `, such as "${stronger}"` : ' than any in the list'}${instead}, ${also}make what it carries shorter or lighter, or add a counterweight on the other side of the hinge`;
  return [{ id: hinge.id, level: 'warning', text }];
}

// The servos, stepper and industrial servo motors that sit on a hinge, as `driven`, a list of { motor, own: the hinges on its line }, with all that is `bought` and the
// `hinges` and `joints` of the part. Null when there are none.
function motorsIn(part) {
  if (!part.joints?.length || !part.features.some((f) => isBought(f) && !f.off)) return null;
  const scope = scopeOf(part);
  const joints = jointsOf(part);
  const bought = boughtOf(part, scope).map((one) => ({ ...one, grams: boughtPart(one.name).weight ?? 0 }));
  const hinges = hingesOf(joints);
  const driven = bought.filter(({ name }) => torqueOf(name)).flatMap((motor) => {
    const own = hinges.filter((j) => drives(motor, j, joints));
    return own.length ? [{ motor, own }] : [];
  });
  return driven.length ? { joints, hinges, bought, driven } : null;
}

// The motors that turn each hinge, as { joints, hinges, items: all that weighs something, motorsOf: hinge -> motors }, or null when no motor
// sits on one. `massesOf` gives what is printed of each group as modelled, as { group: { volume, centre } }, and is only asked when one does.
// A bought part whose weight is not known counts for nothing.
export function motorsByHinge(part, massesOf) {
  const found = motorsIn(part);
  if (!found) return null;
  const { joints, hinges, bought, driven } = found;
  const printed = Object.entries(massesOf()).map(([group, { volume, centre }]) => ({ group, grams: volume * PLA, centre }));
  const items = [...printed, ...bought].filter(({ grams }) => grams > 0);
  // On one line with several hinges, a motor turns the one whose own piece is nearest to its shaft.
  const byHinge = Map.groupBy(driven, ({ motor, own }) => {
    const away = (j) => Math.min(...items.filter(({ group }) => moverOf(joints, group) === j.id && group !== motor.group).map(({ centre }) => Math.hypot(...minus(centre, motor.at))));
    return own.length > 1 ? own.reduce((a, b) => (away(b) < away(a) ? b : a)) : own[0];
  });
  return { joints, hinges, items, motorsOf: new Map([...byHinge].map(([hinge, list]) => [hinge, list.map(({ motor }) => motor)])) };
}

// What each hinge with a motor carries, as { joints, items, loads: [{ hinge, motors, carried, free }] }, or null when no motor sits on one,
// with `massesOf` as in motorsByHinge().
function loadsOf(part, massesOf) {
  const found = motorsByHinge(part, massesOf);
  if (!found) return null;
  const { joints, hinges, items, motorsOf } = found;
  const carriedBy = (j) => items.filter(({ group }) => chainOf(joints, group).includes(j));
  const loads = hinges.filter((j) => motorsOf.has(j)).map((hinge) => {
    const carried = carriedBy(hinge);
    const free = joints.filter((j) => (j === hinge || !movedByTie(j, part)) && Number.isFinite(j.min) && Number.isFinite(j.max)
      && (chainOf(joints, hinge.group).includes(j) || carried.some(({ group }) => chainOf(joints, group).includes(j))));
    return { hinge, motors: motorsOf.get(hinge), carried, free };
  });
  return { joints, items, loads };
}

// What to say in the build report about hinges whose own motor cannot hold up what they carry, with `massesOf` as in motorsByHinge().
export function loadProblems(part, massesOf) {
  const { joints, loads } = loadsOf(part, massesOf) ?? { loads: [] };
  return loads.flatMap(({ hinge, motors, carried, free }) => sayWeak(hinge, motors, carried.reduce((sum, { grams }) => sum + grams, 0), mostTorque(hinge, carried, joints, free)));
}

// The end of the chain, which is what lifts: its `groups`, and as `group` the one that carries the others and gives the name. Null when it is not clear.
function endOf(part, joints) {
  const last = lastPieces(joints, [...new Set(part.features.filter((f) => f.group && !f.off).map((f) => f.group))]);
  if (!last) return null;
  const root = fastenedTo(joints, last.groups[0]);
  return { groups: last.groups, group: last.name ?? (last.groups.includes(root) ? root : last.groups[0]) };
}

// The extra weight in grams that brings the torque on a hinge to `most`, by `torqueWith`, which gives the torque with so many grams more.
// `perGram` is what one gram puts on it alone.
function gramsUntil(most, torqueWith, perGram) {
  const own = torqueWith(0);
  let [low, high] = [0, (most + own) / perGram]; // even a counterweight takes off no more than its own torque
  let grams = (most - own) / perGram; // right when the pose that is hardest for the load is so for the arm too
  for (let i = 0; i < TRIES; i++) {
    const torque = torqueWith(grams);
    if (torque <= most) low = grams;
    else high = grams;
    if (torque <= most && torque >= CLOSE * most) break;
    grams = (low + high) / 2;
  }
  return low;
}

// How much more the end of the chain can hold in the pose that is hardest for its motors, with the `masses` that the kernel gives:
// { grams, group: the end, hinge: the one that gives out first, kind: "servo" or "motor", for what drives it }. `grams` is 0 when that hinge cannot even hold up what it carries now,
// and `hinge` is null when the load pulls on none of them, as on a turntable. Null when no servo carries the end or its middle is not known.
export function liftOf(part, masses) {
  const { joints, items, loads } = loadsOf(part, () => masses) ?? {};
  const end = loads && endOf(part, joints);
  if (!end) return null;
  const { group, groups } = end;
  const carrying = loads.filter(({ hinge }) => chainOf(joints, group).includes(hinge));
  const own = items.filter((item) => groups.includes(item.group));
  if (!carrying.some(({ motors }) => motors.some(isAnyServo)) || !own.length) return null;
  const weight = own.reduce((sum, { grams }) => sum + grams, 0);
  const centre = [0, 1, 2].map((k) => own.reduce((sum, item) => sum + item.grams * item.centre[k], 0) / weight);
  const found = carrying.flatMap(({ hinge, motors, carried, free }) => {
    const most = strengthOf(motors);
    const torqueBy = (list) => mostTorque(hinge, list, joints, free);
    const used = torqueBy(carried) / most;
    if (used >= 1) return [{ hinge, motors, grams: 0, used }];
    const perGram = torqueBy([{ group, grams: 1, centre }]);
    if (perGram < 1e-7) return []; // its weight goes straight through the axis or along it
    return [{ hinge, motors, grams: gramsUntil(most, (grams) => torqueBy([...carried, { group, grams, centre }]), perGram), used }];
  });
  const [first] = found.sort((a, b) => a.grams - b.grams || b.used - a.used);
  return { grams: first?.grams ?? null, group, hinge: first?.hinge ?? null, kind: kindOf(first?.motors ?? carrying.flatMap(({ motors }) => motors)) };
}

const LIFTER = '(?:it|(?:the|this|that|my) (?<piece>.+?))';
const ASKS_LIFT = [
  `(?:how much(?: weight)?|what) (?:can|could|will|does) ${LIFTER} (?:lift|carry|hold|support|pick up)(?: up)?`,
  `how strong is ${LIFTER}`,
  '(?:is|are) (?:the|its|my) (?:servo|motor)s? (?:strong|powerful) enough',
].map((asked) => new RegExp(`^${asked}$`));

// Whether a whole sentence in plain words asks how much the end of the chain can hold: "how much can it lift", "is the servo strong enough".
// Not when no servo with a known strength carries that end, or when the name is that of another piece.
export function liftAsked(plain, part) {
  const asked = ASKS_LIFT.map((pattern) => pattern.exec(withoutAfter(plain))).find(Boolean);
  if (!asked) return false;
  try {
    const { joints, driven } = motorsIn(part) ?? {};
    const end = driven && endOf(part, joints);
    const piece = asked.groups?.piece;
    if (!end || !(meansWhole(piece, part) || groupMeant(piece, part) === end.group)) return false;
    return driven.some(({ motor, own }) => isAnyServo(motor) && own.some((j) => chainOf(joints, end.group).includes(j)));
  } catch {
    return false; // such as a size that is missing
  }
}

const spoken = (name) => name.replaceAll('_', ' ').toLowerCase();

// "Shoulder" for the joint "shoulder_turn", unless another joint would get the same name.
function placeName({ id }, joints) {
  const placeIn = (name) => {
    const words = spoken(name).split(' ');
    return words.length > 1 && [MOVEMENT, JOINT_WORD].some((kind) => kind.test(words.at(-1))) ? words.slice(0, -1).join(' ') : words.join(' ');
  };
  return joints.some((j) => j.id !== id && placeIn(j.id) === placeIn(id)) ? spoken(id) : placeIn(id);
}

// The answer to liftAsked(): "About 120 g at the gripper, stretched out. The shoulder servo is the limit." In ounces when the page shows inches.
// Null when it could not be worked out.
export function liftSaid(part, masses, unit) {
  const lift = liftOf(part, masses);
  if (!lift) return null;
  const end = spoken(lift.group);
  if (!lift.hinge) return `No ${lift.kind} has to hold up the ${end}, so none of them sets a limit.`;
  const motor = `The ${placeName(lift.hinge, part.joints)} ${lift.kind}`;
  if (!lift.grams) return `Nothing more. ${motor} cannot even hold up what it carries now, stretched out.`;
  const [amount, shown] = unit === 'in' ? [lift.grams / GRAMS_PER_OUNCE, 'oz'] : [lift.grams, 'g'];
  return `${amount < 0.1 ? 'Less than 0.1' : `About ${short(amount)}`} ${shown} at the ${end}, stretched out. ${motor} is the limit.`;
}
