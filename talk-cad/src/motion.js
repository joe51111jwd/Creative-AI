// One full round of how a part works, to play: in the order that was set, or else with what to
// move worked out from its joints and ties alone. Plain logic with no DOM and no kernel, like linkage.js.
import { chainOf, drive, idsOf, mechanismOf } from './linkage.js';
import { groupsAtPin, isFixed, jointsNamed, movedBy, movedByTie, workingJoints } from './model.js';

const RATE = 30; // moments a second
const TURN = 3; // seconds for once around
const WAY = 1.5; // seconds from one end to the other, for a hinge up to half a turn
const FAR = 90; // degrees a joint may turn from one moment to the next, as a reader takes the short way
const MOST = 20000; // moments for one way, however fast a gear turns
const STILL = 1e-3; // less than this is no movement

const hinged = (j) => j.type !== 'slide';
const comesRound = (j) => hinged(j) && !j.rise; // a screw is somewhere else after a full turn
const clamp = (v, min, max) => Math.min(Math.max(v, min), max);
const ease = (k) => (1 - Math.cos(Math.PI * k)) / 2;
const even = (k) => k;

// Moves joints at the same time in `count` steps, as far as they get. `goals` holds { id, to, share } of
// each, with `share` the part of the time it takes. `poses` is where every joint stands after each step.
function walk(mechanism, from, goals, count, pace) {
  const poses = [];
  let end = from;
  let stuck = null;
  for (let k = 1; k <= count; k++) {
    const stops = goals.map(({ id, to, share = 1 }) => {
      const done = k / count / share;
      const moved = drive(mechanism, end, id, done >= 1 ? to : from[id] + (to - from[id]) * pace(done));
      end = moved.values;
      return moved.stuck;
    });
    poses.push(end);
    stuck = stops.find(Boolean) ?? null;
    if (stops.every(Boolean)) break;
  }
  return { poses, end, stuck };
}

function reachAll(mechanism, from, goals) {
  const steps = goals.map(({ id, to }) => (hinged(mechanism.joints.find((j) => j.id === id)) ? Math.ceil(Math.abs(to - from[id]) / 4) : 90));
  return walk(mechanism, from, goals, Math.max(...steps), even);
}

const reach = (mechanism, from, j, to) => reachAll(mechanism, from, [{ id: j.id, to }]);

const all = () => true;

// Where every joint stands to begin with: as modelled, or at the nearest place it may be. One that does not play stays where it is now.
export function restOf(mechanism, plays = all) {
  const { joints } = mechanism;
  const first = Object.fromEntries(joints.map((j) => [j.id, plays(j) ? 0 : j.now]));
  return joints.filter(plays).reduce((values, j) => drive(mechanism, values, j.id, clamp(values[j.id], j.min, j.max)).values, first);
}

// The pose from which a hinge gets through a full turn, and where that ends, or null when it can't.
function fullTurn(mechanism, values, j) {
  if (!comesRound(j) || j.max - j.min < 360) return null;
  const begin = reach(mechanism, values, j, clamp(values[j.id], j.min, j.max - 360));
  if (begin.stuck) return null;
  const first = begin.end[j.id];
  if (!reach(mechanism, begin.end, j, first + 360).stuck) return { from: begin.end, to: first + 360 };
  if (first - 360 < j.min) return null;
  const back = reach(mechanism, begin.end, j, first - 360);
  return back.stuck ? null : { from: back.end, to: first };
}

// The ids of the joints that a tie moves, and the sets of joints that ties connect.
function tiedSets(mechanism) {
  const { joints, ties } = mechanism;
  const moved = new Set();
  let sets = joints.map((j) => new Set([j.id]));
  for (const tie of ties) {
    const ids = idsOf(tie, joints);
    if (tie.joints) moved.add(movedBy(tie));
    else for (const j of joints) if (tie.groups.some((g) => groupsAtPin(mechanism, g).includes(j.group))) moved.add(j.id);
    const met = sets.filter((set) => ids.some((id) => set.has(id)));
    sets = [...sets.filter((set) => !met.includes(set)), new Set(met.flatMap((set) => [...set]))];
  }
  return { moved, sets };
}

// What is needed to play only these groups: which joints play, their own and all that is tied to those, and the mechanism with no
// other ties, so that nothing else can be moved along.
function aloneIn(mechanism, groups) {
  const { joints, ties } = mechanism;
  const own = joints.filter((j) => groups.includes(j.group));
  const ids = new Set(tiedSets(mechanism).sets.filter((set) => own.some((j) => set.has(j.id))).flatMap((set) => [...set]));
  return {
    mechanism: { ...mechanism, ties: ties.filter((tie) => idsOf(tie, joints).some((id) => ids.has(id))) },
    plays: (j) => ids.has(j.id),
  };
}

// Out of the joints that move any of the groups in `names`, also those that only carry one.
function pickDrivers(mechanism, names, rest) {
  const { moved, sets } = tiedSets(mechanism);
  const shown = new Set(names.flatMap((name) => chainOf(mechanism.joints, name)));
  const able = mechanism.joints.filter((j) => shown.has(j) && j.max > j.min);
  const drivers = new Set(able.filter((j) => !moved.has(j.id)));
  for (const set of sets) {
    const own = able.filter((j) => set.has(j.id));
    if (!own.length || own.some((j) => drivers.has(j))) continue;
    drivers.add(own.find((j) => fullTurn(mechanism, rest, j)) ?? own.find(hinged) ?? own[0]);
  }
  return able.filter((j) => drivers.has(j));
}

// The joints to move by hand, which take all the others along: those that no tie moves, and one
// of each set of tied joints that would have none. `names` are the groups there is something to see of.
export const driversIn = (mechanism, names) => pickDrivers(mechanism, names, restOf(mechanism));

// The groups on a joint that have a step to be seen, also those that are only fastened to a moving one.
const shownGroups = (part) => (part.joints ?? []).map((j) => j.group).filter((group) => part.features.some((f) => f.group === group && !f.off));

export const driversOf = (part) => driversIn(mechanismOf(part), shownGroups(part));

// The joints that get a slider, in the order of the part, each with the group whose piece it moves: the working ones, and those on
// a helper without steps, as in a ball joint, when it carries a piece to be seen and no tie moves it. Of several pieces it is the
// nearest. No size is worked out, so that it is fast enough for every frame and a size that makes no sense takes no slider away.
export function slidersOf(part) {
  const joints = part.joints ?? [];
  const working = new Set(workingJoints(part));
  const isHelper = (j) => !isFixed(j) && j.max > j.min && !part.features.some((f) => f.group === j.group) && !movedByTie(j, part);
  const carried = (j) => shownGroups(part).map((group) => ({ group, chain: chainOf(joints, group) }))
    .filter(({ chain }) => chain.includes(j)).toSorted((a, b) => a.chain.length - b.chain.length)[0]?.group;
  return joints.map((joint) => ({ joint, piece: working.has(joint) ? joint.group : isHelper(joint) ? carried(joint) : undefined }))
    .filter(({ piece }) => piece !== undefined);
}

// One way of one or more joints in moments that lie close enough together, also for a small gear that a large one drives.
function way(mechanism, from, goals, seconds, pace) {
  const turning = mechanism.joints.filter(hinged);
  for (let count = Math.ceil(seconds * RATE); ;) {
    const { poses, end, stuck } = walk(mechanism, from, goals, count, pace);
    const jump = Math.max(...turning.map((j) => poses.reduce((most, now, i) => Math.max(most, Math.abs(now[j.id] - (poses[i - 1] ?? from)[j.id])), 0)));
    const finer = count * Math.ceil(jump / FAR);
    if (jump <= FAR || finer > MOST) return { from, poses, end, stuck, seconds };
    count = finer;
  }
}

// How far each joint is from where it was, when that is whole turns and so looks the same. Null when it isn't.
export function wholeTurns({ joints }, from, to) {
  const turns = joints.map((j) => [j.id, comesRound(j) ? Math.round((to[j.id] - from[j.id]) / 360) * 360 : 0]);
  return turns.every(([id, by]) => Math.abs(to[id] - from[id] - by) < 0.05) ? Object.fromEntries(turns) : null;
}

// Moments from `start` on, and what adds poses to them, spread evenly over `seconds`.
function reel(start) {
  const moments = [{ t: 0, values: start }];
  const play = (poses, seconds) => {
    const { t } = moments.at(-1);
    poses.forEach((values, i) => moments.push({ t: t + (seconds * (i + 1)) / poses.length, values }));
  };
  return { moments, play };
}

const backwards = ({ from, poses }) => [from, ...poses.slice(0, -1)].reverse();

// The moves of a part's motion without the time they take: a list for each entry, with { id, to } of what goes at the same time.
export const orderOf = (motion) => (motion?.moves ?? []).map((entry) => (entry.together ?? [entry]).map(({ joint, to }) => ({ id: joint, to })));

// Where every joint stands, by id, when the first entry of an order begins that moves the joint `id`, by itself or by a tie.
// Undefined, for as modelled, when nothing moves before it or none moves it.
export function poseBefore(mechanism, order, id) {
  if (!order.length) return undefined;
  let now = restOf(mechanism);
  for (const [i, entry] of order.entries()) {
    const goals = entry.filter((goal) => mechanism.joints.some((j) => j.id === goal.id));
    if (!goals.length) continue;
    const { poses, end } = reachAll(mechanism, now, goals);
    if (poses.some((pose) => Math.abs(pose[id] - now[id]) > STILL)) return i ? now : undefined;
    now = end;
  }
  return undefined;
}

// The round of an order that was set, the `moves` of a part's motion, and then the same way back.
// Left out is a move of a joint that is gone or does not play, and one that moves none of the groups in `names`,
// those there is something to see of. Null when no move is left.
function roundInOrder(mechanism, moves, names, start, plays) {
  const { joints } = mechanism;
  const { moments, play } = reel(start);
  const ways = [];
  let now = start;
  for (const entry of moves ?? []) {
    const known = (entry.together ?? [entry]).filter((m) => joints.some((j) => j.id === m.joint && plays(j)));
    if (!known.length) continue;
    const seconds = Math.max(...known.map((m) => m.s));
    const goals = known.map(({ joint, to, s }) => {
      const { min, max } = joints.find((j) => j.id === joint);
      return { id: joint, to: clamp(to, min, max), share: s / seconds };
    });
    const { end } = reachAll(mechanism, now, goals);
    const shows = names.some((name) => chainOf(joints, name).some(({ id }) => Math.abs(end[id] - now[id]) > STILL));
    if (!shows) continue;
    // To where each gets, so that it also slows down where the pieces lock.
    const there = way(mechanism, now, goals.map((goal) => ({ ...goal, to: end[goal.id] })), seconds, ease);
    play(there.poses, seconds);
    now = there.end;
    ways.push(there);
  }
  if (!ways.length) return null;
  for (const there of ways.reverse()) play(backwards(there), there.seconds);
  return { seconds: moments.at(-1).t, moments };
}

// One full round of the movement, { seconds, moments: [{ t, values }] }, with where every joint
// stands by id: what writeGLB() takes. It follows the order in part.motion when there is one.
// Otherwise a driver that can go round does so once. Any other, and one that takes something along
// which is not back after a turn, such as a rack, goes there and later back, from the end nearest to
// how it was modelled. They go one after the other, what is carried after what carries it. Null when
// nothing moves. With `groups` only the joints of those play, with what is tied to them, and all others
// stay where they are now, also one that carries them.
export function roundOf(part, groups) {
  const whole = mechanismOf(part);
  const { mechanism, plays } = groups ? aloneIn(whole, groups) : { mechanism: whole, plays: all };
  const names = shownGroups(part);
  const rest = restOf(mechanism, plays);
  const inOrder = roundInOrder(mechanism, part.motion?.moves, names, rest, plays);
  if (inOrder) return inOrder;
  const deep = (j) => chainOf(mechanism.joints, j.group).length;
  const drivers = pickDrivers(mechanism, names, rest).filter(plays).toSorted((a, b) => deep(a) - deep(b));

  let now = rest;
  const goals = drivers.map((j) => {
    const turn = fullTurn(mechanism, now, j);
    const [near, far] = Math.abs(j.min) <= Math.abs(j.max) ? [j.min, j.max] : [j.max, j.min];
    now = turn ? turn.from : reach(mechanism, now, j, near).end;
    return { j, to: turn ? turn.to : far, turns: Boolean(turn) };
  });

  const { moments, play } = reel(now);
  const ways = []; // to go back, the last one first
  for (const { j, to, turns } of goals) {
    if (turns) {
      const once = way(mechanism, now, [{ id: j.id, to }], TURN, even);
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
    const there = way(mechanism, now, [{ id: j.id, to: end }], hinged(j) ? WAY * Math.max(1, far / 180) : WAY, ease);
    play(there.poses, there.seconds);
    now = there.end;
    ways.push(there);
  }
  if (!ways.length) return null;

  // What went round in between stays a turn further on, so that it doesn't spin back.
  const ahead = Object.fromEntries(mechanism.joints.map((j) => [j.id, 0]));
  for (const { by, from, poses, seconds } of ways.reverse()) {
    if (by) for (const id in by) ahead[id] += by[id];
    else play(backwards({ from, poses }).map((values) => Object.fromEntries(Object.entries(values).map(([id, v]) => [id, v + ahead[id]]))), seconds);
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

const GOES = '(?:opens?|closes?|shuts?|moves?|works?|lifts?|slides?|pulls?|comes?|go(?:es)?|turns?|rotates?|spins?|swings?|tilts?|folds?|flips?)(?: (?:up|down|out|in|open|closed|shut|back|round|around))?';
const THE = '(?:the |(?=both\\b))';
const MOVE = '(?:open|close|shut|move|lift|raise|lower|slide|pull|push|turn|rotate|spin|swing|tilt|fold|flip|bend)';
const MOVING = '(?:opening|closing|shutting|moving|lifting|raising|lowering|sliding|pulling|pushing|turning|rotating|spinning|swinging|tilting|folding|flipping|bending)';
const WAYS = '(?: (?:back and forth|up and down|in and out|(?:from )?side to side|round and round))';
const AGAIN = '(?: (?:over and over|again and(?: again)?))'; // plain words have lost an "again" at the end
const PLAYS_ONE = [
  `show (?:me )?how ${THE}(?<name>.+?) ${GOES}(?: and ${GOES})?`,
  `play (?:(?:only|just) )?${THE}(?<name>.+?)(?: (?:only|alone|on its own|by itself))?`,
  `${MOVE}(?: and ${MOVE})? ${THE}(?<name>.+?)(?:${WAYS}${AGAIN}?|${AGAIN})`,
  `keep (?:on )?${MOVING}(?: and ${MOVING})? ${THE}(?<name>.+?)${WAYS}?${AGAIN}?`,
  `keep ${THE}(?<name>.+?) (?:${MOVING}(?: and ${MOVING})?|going)${WAYS}?${AGAIN}?`,
].map((said) => new RegExp(`^${said}$`));

// The groups to play for "show me how the lid opens", "play only the lid", "swing the shoulder back and forth" or "keep turning the crank".
// Null when the name fits no moving piece, and without words for repeating: "turn the crank" asks for one move.
export function groupsPlayed(plain, part) {
  const name = PLAYS_ONE.map((said) => said.exec(plain)).find(Boolean)?.groups.name;
  const joints = name ? jointsNamed(name, part) : [];
  return joints.length ? joints.map((j) => j.group) : null;
}
