// Tells when a round pin has no room to turn in the round hole of another piece, though a hinge turns the one in the other.
// Plain logic with no DOM and no kernel: it only needs the round walls of the pieces as modelled, where every joint stands at 0.

import { chainOf, jointsOf } from './linkage.js';
import { evaluate, formatSize, onlyBought, scopeOf, standsAt } from './model.js';

const ROOM = 0.1; // mm that a hole must be wider than its pin, at least
const SUNK = 0.2; // mm that a pin may be wider than its hole: with more, the pieces run through each other, which is told by itself
const LONG = 0.05; // mm along the axis that a pin must be in a hole, at least
const OFF = 0.01; // mm between two axes that are the same
const PARALLEL = 1 - 1e-8;
const HAIR = 1e-6; // sizes are not exact: 8.1 - 8 is a little less than 0.1

const minus = (a, b) => a.map((v, k) => v - b[k]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const isLong = ([from, to]) => to - from > LONG;
const shared = (a, b) => [Math.max(a[0], b[0]), Math.min(a[1], b[1])];
const mm = (v) => formatSize(+v.toFixed(2), 'mm');

function isOnAxis({ at, dir }, joint) {
  const off = minus(at, joint.at);
  const along = dot(off, joint.dir);
  return Math.abs(dot(dir, joint.dir)) > PARALLEL && Math.hypot(...off.map((v, k) => v - along * joint.dir[k])) < OFF;
}

// The round walls around the axis of a hinge, each with `span`: from where to where it runs along that axis.
const wallsAround = (piece, joint) => piece.walls().filter((wall) => isOnAxis(wall, joint)).map((wall) => {
  const [start, way] = [dot(minus(wall.at, joint.at), joint.dir), Math.sign(dot(wall.dir, joint.dir))];
  return { ...wall, span: [wall.low, wall.high].map((v) => start + v * way).sort((a, b) => a - b) };
});

// Where along the axis of a hinge a group has a screw thread, as a thread is meant to fit closely.
function threadsAround(part, group, joint) {
  const scope = scopeOf(part);
  return part.features.filter((f) => (f.group ?? '') === group && !f.off && (f.type === 'thread' || (f.type === 'hole' && f.thread))).flatMap((f) => {
    try {
      const long = f.type === 'thread' ? f.h : f.depth;
      const half = long === 'through' ? Infinity : evaluate(long, scope) / 2;
      return (standsAt(f, scope) ?? []).filter(({ mid, dir }) => isOnAxis({ at: mid, dir }, joint)).map(({ mid }) => {
        const middle = dot(minus(mid, joint.at), joint.dir);
        return [middle - half, middle + half];
      });
    } catch {
      return []; // a size cannot be worked out: the build report tells
    }
  });
}

// Whether walls as wide as this one go more than halfway round, on average over a stretch of the axis.
// A wall can be in several faces, and one that is less than half round holds nothing.
function goesRound(walls, { rad }, stretch) {
  const turned = walls.filter((w) => Math.abs(w.rad - rad) < OFF)
    .reduce((sum, w) => sum + w.turn * Math.max(0, shared(w.span, stretch).reduce((from, to) => to - from)), 0);
  return turned / (stretch[1] - stretch[0]) > Math.PI + HAIR;
}

// The tightest fit of a pin in a hole around the axis of a hinge, as { pin, hole, room }, or null when all have room.
function tightest(part, pin, hole, joint) {
  const pins = wallsAround(pin, joint).filter((w) => !w.bore);
  const holes = pins.length ? wallsAround(hole, joint).filter((w) => w.bore) : [];
  let threads;
  let least = null;
  for (const p of pins) {
    for (const h of holes) {
      const room = 2 * (h.rad - p.rad);
      const both = shared(p.span, h.span);
      if (room > ROOM - HAIR || room < -SUNK || room >= (least?.room ?? Infinity) || !isLong(both)) continue;
      threads ??= [pin, hole].flatMap(({ group }) => threadsAround(part, group, joint));
      const plain = threads.reduce((list, [from, to]) => list.flatMap(([a, b]) => [[a, Math.min(b, from)], [Math.max(a, to), b]].filter(isLong)), [both]);
      if (plain.some((stretch) => goesRound(pins, p, stretch) && goesRound(holes, h, stretch))) least = { pin: 2 * p.rad, hole: 2 * h.rad, room };
    }
  }
  return least;
}

// Whether a tie turns two joints on the same axis equally far, so that neither turns in the other.
const turnAlike = (part, [a, b, more]) => Boolean(b) && !more && (part.ties ?? []).some((t) => {
  try {
    return t.joints?.length === 2 && [a, b].every((j) => t.joints.includes(j.id)) && t.ratio !== undefined
      && Math.abs(evaluate(t.ratio, scopeOf(part)) * dot(a.dir, b.dir) - 1) < HAIR;
  } catch {
    return false; // the tie cannot be worked out: the build report tells
  }
});

// What to say in the build report about pins that are too tight in their holes, once for each two pieces.
// `pieces` are the groups with a body, as { group, walls }, where walls() gives its round walls as { at, dir, rad, low, high,
// turn, bore }: `low` and `high` along `dir` from `at`, and `turn` how far round it goes. `isTold` tells whether two groups
// already have a warning. In `groups` the piece with the pin comes first. A generator that pauses after each hinge.
export function* findTight(part, pieces, isTold) {
  const joints = jointsOf(part);
  const printed = pieces.filter(({ group }) => !onlyBought(part.features.filter((f) => (f.group ?? '') === group && !f.off), part));
  const chains = new Map(printed.map(({ group }) => [group, chainOf(joints, group)]));
  const found = new Map(); // by the two groups, as they can turn in each other on more than one hinge
  for (const joint of joints) {
    if ((joint.type ?? 'hinge') !== 'hinge' || joint.rise) continue; // one that rises as it turns is a screw
    const [moved, still] = [true, false].map((goes) => printed.filter(({ group }) => chains.get(group).includes(joint) === goes));
    for (const a of moved) {
      for (const b of still) {
        const [mine, other] = [chains.get(a.group), chains.get(b.group)];
        const between = [...mine.filter((j) => !other.includes(j)), ...other.filter((j) => !mine.includes(j))];
        if (isTold(a.group, b.group) || turnAlike(part, between)) continue;
        for (const [pin, hole] of [[a, b], [b, a]]) {
          const fit = tightest(part, pin, hole, joint);
          const key = JSON.stringify([a.group, b.group].sort());
          if (fit && !(found.get(key)?.fit.room <= fit.room)) found.set(key, { fit, groups: [pin.group, hole.group] });
        }
      }
    }
    yield;
  }
  return [...found.values()].map(({ fit, groups }) => {
    const [pin, hole] = groups.map((group) => (group ? `"${group}"` : 'the fixed body'));
    const text = `the round pin of ${pin}, ${mm(fit.pin)} across, has no room to turn in the hole of ${hole}, ${mm(fit.hole)} across: make the hole 0.2 to 0.4 mm wider than the pin`;
    return { id: null, level: 'warning', kind: 'tight', groups, tight: { groups, room: +fit.room.toFixed(2) || 0 }, text };
  });
}
