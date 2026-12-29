// Works out by itself what to move to show how a part works, from its joints and ties alone,
// and gives one full round of it to play. Plain logic with no DOM and no kernel, like linkage.js.
import { chainOf, drive, mechanismOf } from './linkage.js';
import { workingJoints } from './model.js';

const RATE = 30; // moments a second
const TURN = 3; // seconds for once around
const WAY = 1.5; // seconds from one end to the other, for a hinge up to half a turn
const FAR = 90; // degrees a joint may turn from one moment to the next, as a reader takes the short way
const MOST = 20000; // moments for one way, however fast a gear turns
const STILL = 1e-3; // less than this is no movement

const hinged = (j) => j.type !== 'slide';
const clamp = (v, min, max) => Math.min(Math.max(v, min), max);
const ease = (k) => (1 - Math.cos(Math.PI * k)) / 2;
const even = (k) => k;

// Moves a joint to `to` in `count` steps, as far as it gets. `poses` is where every joint stands after each step.
function walk(mechanism, from, id, to, count, pace) {
  const poses = [];
  let end = from;
  for (let k = 1; k <= count; k++) {
    const { values, stuck } = drive(mechanism, end, id, k === count ? to : from[id] + (to - from[id]) * pace(k / count));
    poses.push((end = values));
    if (stuck) return { poses, end, stuck };
  }
  return { poses, end, stuck: null };
}

const reach = (mechanism, from, j, to) => walk(mechanism, from, j.id, to, hinged(j) ? Math.ceil(Math.abs(to - from[j.id]) / 4) : 90, even);

// Where every joint stands to begin with: as modelled, or at the nearest place it may be.
function restOf(mechanism) {
  const zero = Object.fromEntries(mechanism.joints.map((j) => [j.id, 0]));
  return mechanism.joints.reduce((values, j) => drive(mechanism, values, j.id, clamp(values[j.id], j.min, j.max)).values, zero);
}

// The pose from which a hinge gets through a full turn, and where that ends, or null when it can't.
function fullTurn(mechanism, values, j) {
  if (!hinged(j) || j.max - j.min < 360) return null;
  const begin = reach(mechanism, values, j, clamp(values[j.id], j.min, j.max - 360));
  if (begin.stuck) return null;
  const first = begin.end[j.id];
  if (!reach(mechanism, begin.end, j, first + 360).stuck) return { from: begin.end, to: first + 360 };
  if (first - 360 < j.min) return null;
  const back = reach(mechanism, begin.end, j, first - 360);
  return back.stuck ? null : { from: back.end, to: first };
}

// The ids of the joints that a tie moves, and the sets of joints that ties connect.
function tiedSets({ joints, ties }) {
  const moved = new Set();
  let sets = joints.map((j) => new Set([j.id]));
  for (const tie of ties) {
    let ids = tie.joints;
    if (ids) moved.add(ids[1]);
    else {
      for (const j of joints) if (tie.groups.includes(j.group)) moved.add(j.id);
      // What carries both groups takes the pin along and has no part in it.
      const [a, b] = tie.groups.map((g) => chainOf(joints, g).map((j) => j.id));
      ids = [...a.filter((id) => !b.includes(id)), ...b.filter((id) => !a.includes(id))];
    }
    const met = sets.filter((set) => ids.some((id) => set.has(id)));
    sets = [...sets.filter((set) => !met.includes(set)), new Set(met.flatMap((set) => [...set]))];
  }
  return { moved, sets };
}

function pickDrivers(part, mechanism, rest) {
  const { moved, sets } = tiedSets(mechanism);
  const able = workingJoints(part).filter((j) => j.max > j.min);
  const drivers = new Set(able.filter((j) => !moved.has(j.id)));
  for (const set of sets) {
    const own = able.filter((j) => set.has(j.id));
    if (!own.length || own.some((j) => drivers.has(j))) continue;
    drivers.add(own.find((j) => fullTurn(mechanism, rest, j)) ?? own.find(hinged) ?? own[0]);
  }
  return able.filter((j) => drivers.has(j));
}

// The joints to move by hand, which take all the others along: those that no tie moves, and one
// of each set of tied joints that would have none.
export function driversOf(part) {
  const mechanism = mechanismOf(part);
  return pickDrivers(part, mechanism, restOf(mechanism));
}

// One way of a joint in moments that lie close enough together, also for a small gear that a large one drives.
function way(mechanism, from, id, to, seconds, pace) {
  const turning = mechanism.joints.filter(hinged);
  for (let count = Math.ceil(seconds * RATE); ;) {
    const { poses, end, stuck } = walk(mechanism, from, id, to, count, pace);
    const jump = Math.max(...turning.map((j) => poses.reduce((most, now, i) => Math.max(most, Math.abs(now[j.id] - (poses[i - 1] ?? from)[j.id])), 0)));
    const finer = count * Math.ceil(jump / FAR);
    if (jump <= FAR || finer > MOST) return { from, poses, end, stuck, seconds };
    count = finer;
  }
}

// How far each joint is from where it was, when that is whole turns and so looks the same. Null when it isn't.
function wholeTurns({ joints }, from, to) {
  const turns = joints.map((j) => [j.id, hinged(j) ? Math.round((to[j.id] - from[j.id]) / 360) * 360 : 0]);
  return turns.every(([id, by]) => Math.abs(to[id] - from[id] - by) < 0.05) ? Object.fromEntries(turns) : null;
}

// One full round of the movement, { seconds, moments: [{ t, values }] }, with where every joint
// stands by id: what writeGLB() takes. A driver that can go round does so once. Any other, and one
// that takes something along which is not back after a turn, such as a rack, goes there and later
// back. They go one after the other, what is carried after what carries it. Null when nothing moves.
export function roundOf(part) {
  const mechanism = mechanismOf(part);
  const rest = restOf(mechanism);
  const deep = (j) => chainOf(mechanism.joints, j.group).length;
  const drivers = pickDrivers(part, mechanism, rest).toSorted((a, b) => deep(a) - deep(b));

  let now = rest;
  const goals = drivers.map((j) => {
    const turn = fullTurn(mechanism, now, j);
    now = turn ? turn.from : reach(mechanism, now, j, j.min).end;
    return { j, to: turn ? turn.to : j.max, turns: Boolean(turn) };
  });

  const moments = [{ t: 0, values: now }];
  const play = (poses, seconds) => {
    const { t } = moments.at(-1);
    poses.forEach((values, i) => moments.push({ t: t + (seconds * (i + 1)) / poses.length, values }));
  };
  const ways = []; // to go back, the last one first
  for (const { j, to, turns } of goals) {
    if (turns) {
      const once = way(mechanism, now, j.id, to, TURN, even);
      const by = !once.stuck && wholeTurns(mechanism, now, once.end);
      if (by) {
        play(once.poses, TURN);
        now = once.end;
        ways.push({ by });
        continue;
      }
    }
    const end = reach(mechanism, now, j, to).end[j.id];
    const far = Math.abs(end - now[j.id]);
    if (far < STILL) continue;
    const there = way(mechanism, now, j.id, end, hinged(j) ? WAY * Math.max(1, far / 180) : WAY, ease);
    play(there.poses, there.seconds);
    now = there.end;
    ways.push(there);
  }
  if (!ways.length) return null;

  // What went round in between stays a turn further on, so that it doesn't spin back.
  const ahead = Object.fromEntries(mechanism.joints.map((j) => [j.id, 0]));
  for (const { by, from, poses, seconds } of ways.reverse()) {
    if (by) for (const id in by) ahead[id] += by[id];
    else play([from, ...poses.slice(0, -1)].reverse().map((values) => Object.fromEntries(Object.entries(values).map(([id, v]) => [id, v + ahead[id]]))), seconds);
  }
  return { seconds: moments.at(-1).t, moments };
}

// Where every joint stands at any time, also between two moments. The round repeats for ever.
export function valuesAt({ seconds: long, moments }, seconds) {
  const t = ((seconds % long) + long) % long;
  let [low, high] = [0, moments.length - 1];
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (moments[mid].t <= t) low = mid;
    else high = mid;
  }
  const [a, b] = [moments[low], moments[high]];
  const k = (t - a.t) / (b.t - a.t);
  return Object.fromEntries(Object.entries(a.values).map(([id, v]) => [id, v + (b.values[id] - v) * k]));
}
