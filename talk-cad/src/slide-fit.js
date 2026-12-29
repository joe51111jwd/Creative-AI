// Tells when a piece that slides has no room to move in its guide, as printed pieces of the same size do not go into each other.
// Plain logic with no DOM and no kernel: it only needs the flat and round faces of the pieces as modelled, where every joint stands at 0.

import { chainOf, jointsOf } from './linkage.js';

const ROOM = 0.1; // mm on both sides together: with less, a printed piece sticks
const SUNK = 0.2; // mm that a face may lie inside the other piece, where they run too little into each other to be told
const MEET = 0.2; // mm that two faces must lie over each other, both ways, to count as touching
const ALONG = 0.01; // how far a face or a round axis may lean from the way of the slide, in radians
const OPPOSITE = 1e-3; // and two faces that look at each other from being parallel
const TURN = 10; // degrees between the directions in which a round piece is looked at
const EDGE = 1; // degrees a round face must go on to both sides there, so that a half pipe, which is open, holds nothing
const UPRIGHT = 0.7; // the share of a direction that is up, from which it counts as height

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const plus = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
const unit = (v) => v.map((x) => x / Math.hypot(...v));
const lean = (a, b) => Math.hypot(...cross(a, b));

const near = (a, b) => [0, 1, 2].every((k) => a[0][k] < b[1][k] + SUNK && b[0][k] < a[1][k] + SUNK);

// How far two ranges lie over each other.
const shared = (p, q) => Math.min(Math.max(...p), Math.max(...q)) - Math.max(Math.min(...p), Math.min(...q));

// Whether two triangles in a plane lie over each other by more than MEET, whichever way they are seen.
function overlie(a, b) {
  return [a, b].every((t) => t.every(([x, y], i) => {
    const [u, v] = [t[(i + 1) % 3][1] - y, x - t[(i + 1) % 3][0]];
    const long = Math.hypot(u, v);
    return long > 0 && shared(...[a, b].map((s) => s.map((p) => (p[0] * u + p[1] * v) / long))) > MEET;
  }));
}

// Where a flat face of the piece lies against one of the guide: { out, gap }, or nothing.
function flatContact(mine, its) {
  const { out } = mine.flat;
  const gap = dot(plus(its.flat.at, mine.flat.at, -1), out);
  if (gap >= ROOM || gap < -SUNK || Math.hypot(...plus(out, its.flat.out)) > OPPOSITE) return [];
  const u = unit(cross(out, Math.abs(out[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
  const v = cross(out, u);
  const [p, q] = [mine, its].map((face) => face.triangles().map((t) => t.map((corner) => [dot(corner, u), dot(corner, v)])));
  return p.some((a) => q.some((b) => overlie(a, b))) ? [{ out, gap }] : [];
}

// Each triangle of a round face as the degrees it covers around `at` and the stretch it covers along `dir`.
function patches(face, { at, dir }, [u, v]) {
  return face.triangles().map((t) => {
    const from = t.map((p) => plus(p, at, -1));
    const [first, ...others] = from.map((p) => (Math.atan2(dot(p, v), dot(p, u)) * 180) / Math.PI);
    const turned = [first, ...others.map((deg) => first + ((((deg - first) % 360) + 540) % 360) - 180)];
    return { low: Math.min(...turned), high: Math.max(...turned), along: from.map((p) => dot(p, dir)) };
  });
}

const covering = (list, deg) => list.filter(({ low, high }) => (((deg - low) % 360) + 360) % 360 <= high - low + 1e-6);

// The same for round faces about one axis, in directions spread all round.
function roundContacts(mine, its, way) {
  const { at, rad, bore } = mine.round;
  const dir = dot(mine.round.dir, way) < 0 ? mine.round.dir.map((v) => -v) : mine.round.dir;
  const gap = (its.round.rad - rad) * (bore ? -1 : 1);
  const off = plus(its.round.at, at, -1);
  if (bore === its.round.bore || gap >= ROOM / 2 || gap < -SUNK || Math.hypot(...plus(off, dir, -dot(off, dir))) > ROOM) return [];
  const u = unit(cross(dir, Math.abs(dir[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
  const sides = [u, cross(dir, u)];
  const [p, q] = [mine, its].map((face) => patches(face, { at, dir }, sides));
  const meets = (deg) => {
    const others = covering(q, deg);
    return covering(p, deg).some((a) => others.some((b) => shared(a.along, b.along) > MEET));
  };
  return Array.from({ length: 360 / TURN }, (_, i) => i * TURN)
    .filter((deg) => meets(deg - EDGE) && meets(deg + EDGE))
    .map((deg) => ({ deg, gap }));
}

// How a flat side is named: height where it looks up or down, and otherwise width, with the axis when it runs along one.
function nameOf(out) {
  const k = out.findIndex((v) => Math.abs(v) > 1 - 1e-6);
  return `${Math.abs(out[2]) > UPRIGHT ? 'height' : 'width'}${k < 0 ? '' : ` (along ${'XYZ'[k]})`}`;
}

// The ways in which a piece is held from both sides, as a map from the name of each to the room there.
function heldIn(piece, guide, dir) {
  const isFlat = ({ flat }) => flat && Math.abs(dot(flat.out, dir)) < ALONG;
  const isRound = ({ round }) => round && lean(round.dir, dir) < ALONG;
  const held = new Map();
  const note = (name, room) => {
    if (room < ROOM - 1e-6) held.set(name, Math.min(room, held.get(name) ?? Infinity));
  };
  const contacts = (is, find) => {
    const others = guide.faces().filter(is);
    return piece.faces().filter(is).map((mine) => ({
      mine,
      met: others.filter((its) => near(mine.box(), its.box())).flatMap((its) => {
        const met = find(mine, its, dir);
        return met.length && !mine.bought() && !its.bought() ? met : [];
      }),
    })).filter(({ met }) => met.length);
  };

  const flats = contacts(isFlat, flatContact).flatMap(({ met }) => met);
  flats.forEach((a, i) => flats.slice(i + 1).forEach((b) => {
    if (Math.hypot(...plus(a.out, b.out)) < ALONG) note(nameOf(a.out), a.gap + b.gap);
  }));

  // A slot along a rod or a bore parts it into several faces about one axis.
  const rounds = contacts(isRound, roundContacts);
  const sameAxis = (a, b) => {
    const off = plus(b.at, a.at, -1);
    return a.bore === b.bore && Math.hypot(...plus(off, a.dir, -dot(off, a.dir))) < 1e-3;
  };
  for (const { mine, met } of rounds) {
    const all = rounds.filter((o) => sameAxis(mine.round, o.mine.round)).flatMap(({ met: list }) => list);
    for (const a of met) for (const b of all) if (Math.abs(a.deg - b.deg) === 180) note('diameter', a.gap + b.gap);
  }
  return held;
}

const called = (group) => (group ? `"${group}"` : 'the fixed body');

function sayTight(a, b, held) {
  const room = Math.max(0, +Math.min(...held.values()).toFixed(2));
  const text = `${called(a)} is wedged in its slide against ${called(b)}: there is ${room ? `only ${room} mm of` : 'no'} room between them in ${[...held.keys()].join(' and ')}, so it cannot move: leave 0.2 to 0.4 mm`;
  return { id: null, level: 'warning', kind: 'tight', groups: [a, b], tight: { groups: [a, b], room }, text };
}

// What to say in the build report about pieces that slide with no room in their guide, once for each two pieces.
// `pieces` are the groups as { group, faces }, where faces() gives { flat, round, box, triangles, bought } for each face: `flat` as { out, at },
// `round` as { at, dir, rad, bore }, either null for any other, and the rest as functions. `skip` tells of two groups that nothing
// is to be said of. A generator that pauses after each two pieces.
export function* findTightSlides(part, pieces, skip) {
  const found = [];
  const joints = jointsOf(part);
  const isMoved = (group, joint) => chainOf(joints, group).some((j) => j.id === joint.id);
  for (const joint of joints) {
    if (joint.type !== 'slide' || !joint.dir.some(Boolean)) continue;
    // What is fastened to the sliding piece goes along as one body with it.
    const movers = pieces.filter(({ group }) => chainOf(joints, group)[0]?.id === joint.id);
    const guides = pieces.filter(({ group }) => !isMoved(group, joint));
    for (const piece of movers) {
      for (const guide of guides) {
        const [a, b] = [piece.group, guide.group];
        if (skip(a, b) || found.some(({ groups }) => groups.includes(a) && groups.includes(b))) continue;
        const held = heldIn(piece, guide, joint.dir);
        if (held.size) found.push(sayTight(a, b, held));
        yield;
      }
    }
  }
  return found;
}
