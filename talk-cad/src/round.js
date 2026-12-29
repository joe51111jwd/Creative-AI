// Works out what to show of how a part moves when nobody says it: one full round of everything
// that can be moved. Plain logic with no DOM and no kernel, like linkage.js.
import { chainOf, drive } from './linkage.js';

const RATE = 24; // moments a second
const WAY = 2; // seconds from one end to the other; once around takes twice as long
const FAR = 90; // degrees a joint may turn from one moment to the next, as a reader takes the short way

const ease = (k) => (1 - Math.cos(Math.PI * k)) / 2;
const hinged = (j) => j.type !== 'slide';

// Moves a joint to `to` in `count` steps, slow at both ends. Where the pieces are stuck it slows
// down to that place instead. Returns where every joint stands after each step.
function walk(mechanism, values, id, to, count, last = false) {
  const from = values[id];
  const list = [];
  for (let k = 1; k <= count; k++) {
    const { values: now, stuck } = drive(mechanism, list.at(-1) ?? values, id, k === count ? to : from + (to - from) * ease(k / count));
    if (stuck && !last) return { list: walk(mechanism, values, id, now[id], count, true).list, stuck };
    list.push(now);
  }
  return { list, stuck: null };
}

// The joints that a tie is there to move: those of the groups it pins, and the second of two gears.
function tiedJoints({ joints, ties }) {
  const pinned = new Set(ties.flatMap((t) => t.groups ?? []));
  const second = new Set(ties.flatMap((t) => t.joints?.slice(1) ?? []));
  return new Set(joints.filter((j) => pinned.has(j.group) || second.has(j.id)).map((j) => j.id));
}

// Finds the joints to move by hand, each with where it goes, and the pose to begin in. A joint
// that moved along with an earlier one is not moved again.
function plan(mechanism, names) {
  const { joints } = mechanism;
  const tied = tiedJoints(mechanism);
  const canGoRound = (j) => hinged(j) && j.max - j.min >= 360;
  const rank = (j) => (!tied.has(j.id) ? 0 : canGoRound(j) ? 1 : 2);
  const moved = new Set();
  const goals = new Map(); // joint id -> { to, round }
  let values = Object.fromEntries(joints.map((j) => [j.id, 0]));
  for (const j of joints.toSorted((a, b) => rank(a) - rank(b))) {
    if (moved.has(j.id)) continue;
    const before = values;
    const seen = [];
    const go = (from, to) => {
      const { list, stuck } = walk(mechanism, from, j.id, to, WAY * RATE);
      seen.push(...list);
      return { end: list.at(-1), stuck };
    };
    const lowFirst = Math.abs(j.min) <= Math.abs(j.max);
    let round = canGoRound(j);
    let [first, to] = lowFirst ? [j.min, j.max] : [j.max, j.min];
    if (round) {
      first = Math.min(Math.max(0, j.min), j.max - 360);
      to = first + 360;
    }
    values = go(values, first).end;
    let there = go(values, to);
    if (round && there.stuck) { // it goes back and forth between the two places where it locks
      round = false;
      values = go(values, Math.max(j.min, first - 360)).end;
      there = go(values, to);
    }
    const along = joints.filter(({ id }) => id !== j.id && seen.some((now) => Math.abs(now[id] - before[id]) > 1e-3));
    for (const { id } of along) moved.add(id);
    const shows = names.some((name) => chainOf(joints, name).some((x) => x === j || along.includes(x)));
    if (shows && Math.abs(there.end[j.id] - values[j.id]) > 1e-3) goals.set(j.id, { to: there.end[j.id], round });
  }
  return { goals, values };
}

// The ids of the joints that are moved by hand, as no tie moves them along with another.
export const leadersOf = (mechanism, names) => [...plan(mechanism, names).goals.keys()];

// The moments of one full round, for writeGLB(): [{ t, values }], in seconds, with where every joint
// stands. Each joint that no tie moves goes in turn from one end of its way to the other and
// back, or once around when it can, and takes along what is tied to it. `names` are the
// groups there is something to see of. When nothing moves there is one moment.
export function roundOf(mechanism, names) {
  const { goals, values: start } = plan(mechanism, names);
  const poses = [start];
  for (const { id } of mechanism.joints) {
    if (!goals.has(id)) continue;
    const { to, round } = goals.get(id);
    const from = poses.at(-1);
    const go = (count) => walk(mechanism, from, id, to, count, true).list;
    const count = WAY * RATE * (round ? 2 : 1);
    let list = go(count);
    const jump = Math.max(...list.flatMap((now, i) => mechanism.joints.filter(hinged).map((j) => Math.abs(now[j.id] - (list[i - 1] ?? from)[j.id]))));
    if (jump > FAR) list = go(count * Math.ceil(jump / FAR)); // a small gear that a large one drives
    poses.push(...list, ...(round ? [] : [...list.slice(0, -1).reverse(), from]));
  }
  return poses.map((values, i) => ({ t: i / RATE, values }));
}
