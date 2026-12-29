// Moves the end of a chain of joints by a distance, as in "move the gripper 50 mm down" for an arm, a lamp or a crane.
// Plain logic with no DOM and no kernel, like reach.js: the box of the piece comes from the page.
import { chainOf, drive, idsOf, mechanismOf, pointAt, solve, wayBetween } from './linkage.js';
import { MM, WAYS, formatSize, groupMeant, inUnit, isGripper, jointsNamed, moveAsked, movedBy, quickEdits, readSizes, sideOf, stepsMoved, stepsNamed, toBase, workingJoints } from './model.js';

const REACHED = 0.05; // mm from the goal that counts as there
const NUDGE = 0.05; // degrees or mm, to see which way a joint takes the point
const PULLS = [1e-2, 1e-4, 1e-6]; // how much a joint is held to where it stands, in turn: the last one leaves the goal in charge
const ROUNDS = 25; // at most, for each of these
const ASIDE = 0.05; // of its way that a joint is set off where the first try ends short, as a straight arm cannot tell which way to bend
const SPREAD = 12; // tries from all over the ways of the joints when the goal seems out of reach
const FINER = 3; // how many of those are worked out to the end

const isHand = (name) => name === 'hand' || isGripper(name);

// The group that a name means. The gripper is the piece that carries the jaws where only their joint is called so, as opening it brings the hand nowhere.
function groupAimed(name, part) {
  const names = [...new Set([name, ...(isHand(name) ? ['gripper'] : [])])];
  const called = new Set((part.joints ?? []).map((j) => j.group));
  for (const said of names) {
    const group = groupMeant(said, part);
    const jaws = isHand(said) && !(group && isGripper(group)) ? jointsNamed(said, part) : [];
    const carriers = [...new Set(jaws.map((j) => j.on))];
    if (carriers.length === 1 && called.has(carriers[0]) && (!group || jaws.some((j) => j.group === group))) return carriers[0];
    if (group) return group;
  }
  return null;
}

// What "move the gripper 50 mm down", "raise the gripper by 50 mm" or "move the hand 30 mm to the left" asks for: { name, group, value, unit, way, by },
// with `by` in mm along X, Y and Z. Null for anything else, when fewer than two working joints carry the piece, and when it is about a size or the place of a step.
export function aimAsked(plain, part, fallbackUnit = 'mm') {
  if (!part.joints?.length) return null;
  const { sizes } = readSizes(plain);
  if (sizes.length !== 1 || !Object.hasOwn(MM, sizes[0].unit ?? '')) return null; // a bare number may be an angle
  const { name, before, after, value, unit, loose } = moveAsked(plain, fallbackUnit, 0, '') ?? {};
  if (!name || loose || (before && stepsNamed(`${name} ${before}`, part).length)) return null;
  const group = groupAimed(name, part);
  if (!group) return null;
  const working = workingJoints(part);
  if (chainOf(part.joints, group).filter((j) => working.includes(j)).length < 2) return null;
  if (stepsMoved(plain, part, fallbackUnit) || quickEdits(plain, part, fallbackUnit)) return null;
  try {
    mechanismOf(part);
  } catch {
    return null; // such as a size that is missing
  }
  const [axis, sign] = WAYS[sideOf(before ?? after)];
  return { name, group, value, unit, way: before ?? after, by: [0, 1, 2].map((k) => (k === axis ? sign * toBase(value, unit) : 0)) };
}

const apart = (a, b) => Math.hypot(...a.map((v, k) => v - b[k]));

// The joints of a chain that can be set each on its own, as far as ties leave them free. A tied one stands in for what moves it from outside the chain.
function driversOf(mechanism, chain, tied, values) {
  const drivers = [];
  const moves = (j) => [NUDGE, -NUDGE].some((by) => {
    const to = values[j.id] + by;
    if (to < j.min || to > j.max) return false;
    return !tied.has(j.id) || !drive(mechanism, values, j.id, to, drivers.map((d) => d.id)).stuck;
  });
  const follows = (j) => mechanism.ties.some((t) => t.joints && movedBy(t) === j.id);
  for (const j of [...chain.filter((x) => !follows(x)), ...chain.filter(follows)]) if (j.max > j.min && moves(j)) drivers.push(j);
  return drivers;
}

// Where the joints go to bring the point `from` of a group, as it stands now, to `goal`: { values, at, off }, with the place of each joint by id, where the
// point gets and how many mm that is from the goal. It is as near as the joints can bring it, and of the ways to get there about the one that moves them least.
export function aimAt(part, group, from, goal) {
  const mechanism = mechanismOf(part);
  const { joints, ties } = mechanism;
  const start = Object.fromEntries(joints.map((j) => [j.id, j.now ?? 0]));
  const way = wayBetween(joints, start, Object.fromEntries(joints.map((j) => [j.id, 0])), group);
  const point = way ? [0, 1, 2].map((k) => way[k] * from[0] + way[4 + k] * from[1] + way[8 + k] * from[2] + way[12 + k]) : from; // as modelled
  const tied = new Set(ties.flatMap((tie) => idsOf(tie, joints)));
  const drivers = driversOf(mechanism, chainOf(joints, group), tied, start);

  const place = (values) => {
    const at = pointAt(joints, values, group, point);
    return { values, at, off: apart(at, goal), change: Math.hypot(...drivers.map((j) => values[j.id] - start[j.id])) };
  };
  const within = (j, to) => Math.min(Math.max(to, j.min), j.max);
  // Sets the drivers one after the other. One that is held up by what is tied to it stays where it got.
  const set = (values, places, held = []) => {
    let now = values;
    const done = [...held];
    drivers.forEach((j, i) => {
      if (places[i] === undefined) return;
      const to = within(j, places[i]);
      if (!tied.has(j.id)) now = { ...now, [j.id]: to };
      else if (to !== now[j.id]) now = drive(mechanism, now, j.id, to, done).values;
      done.push(j.id);
    });
    return now;
  };
  // How far the point goes for each degree or mm of a driver, with the others where they are.
  const pullOf = ({ values, at }, j, i) => {
    const others = drivers.filter((d) => d !== j).map((d) => d.id);
    for (const by of values[j.id] + NUDGE > j.max ? [-NUDGE, NUDGE] : [NUDGE, -NUDGE]) {
      const next = set(values, drivers.map((_, k) => (k === i ? values[j.id] + by : undefined)), others);
      const went = next[j.id] - values[j.id];
      if (Math.abs(went) > NUDGE / 10) return pointAt(joints, next, group, point).map((v, k) => (v - at[k]) / went);
    }
    return [0, 0, 0];
  };
  // Goes on from a place to the best one near it (Levenberg-Marquardt, with the joints kept inside their limits).
  const improve = (first, hold) => {
    const cost = ({ off, change }) => off ** 2 + hold * change ** 2;
    let best = first;
    let damping = 1e-3;
    for (let round = 0; round < ROUNDS; round++) {
      const pulls = drivers.map((j, i) => pullOf(best, j, i));
      const slope = drivers.map((j, i) => pulls[i].reduce((sum, v, k) => sum + v * (goal[k] - best.at[k]), 0) + hold * (start[j.id] - best.values[j.id]));
      const stopped = new Set();
      let next = null;
      while (!next && damping < 1e7) {
        const free = drivers.map((_, i) => i).filter((i) => !stopped.has(i));
        if (!free.length) break;
        const square = free.map((i) => free.map((c) => pulls[i].reduce((sum, v, k) => sum + v * pulls[c][k], 0) + (i === c ? hold + damping : 0)));
        const step = solve(square, free.map((i) => slope[i]));
        const now = free.map((i) => best.values[drivers[i].id]);
        const atEnd = free.filter((i, n) => within(drivers[i], now[n] + step[n]) === now[n] && step[n]);
        if (atEnd.length) {
          atEnd.forEach((i) => stopped.add(i));
          continue;
        }
        const places = drivers.map(({ id }) => best.values[id]);
        free.forEach((i, n) => (places[i] = now[n] + step[n]));
        const found = place(set(best.values, places));
        if (cost(found) < cost(best)) next = found;
        else {
          const held = free.filter((i) => tied.has(drivers[i].id) && Math.abs(found.values[drivers[i].id] - within(drivers[i], places[i])) > 1e-9);
          if (held.length) held.forEach((i) => stopped.add(i));
          else damping *= 8;
        }
      }
      if (!next) break;
      const gained = cost(best) - cost(next);
      best = next;
      damping = Math.max(damping / 10, 1e-9);
      if (gained < 1e-6 * cost(best) + 1e-12) break;
    }
    return best;
  };
  const toTheEnd = (first) => PULLS.reduce(improve, first);
  const better = (a, b) => (Math.abs(a.off - b.off) > REACHED ? a.off - b.off : a.change - b.change);

  const now = place(start);
  if (!drivers.length) return now;
  const direct = toTheEnd(now);
  if (direct.off < REACHED) return direct;
  const offBy = (i, share) => drivers.map((j, k) => start[j.id] + (k === i ? share * (j.max - j.min) : 0));
  const near = drivers.flatMap((_, i) => [ASIDE, -ASIDE].map((share) => toTheEnd(place(set(start, offBy(i, share))))));
  const [nearest] = [now, direct, ...near].sort(better);
  if (nearest.off < REACHED) return nearest;
  // Evenly spread, and the same every time: each joint goes round its way by a share of its own.
  const spread = Array.from({ length: SPREAD }, (_, n) => improve(place(set(start, drivers.map((j, i) => j.min + (((n + 1) * Math.sqrt([2, 3, 5, 7, 11, 13, 17, 19][i % 8])) % 1) * (j.max - j.min)))), PULLS[1]));
  return [nearest, ...spread.sort(better).slice(0, FINER).map(toTheEnd)].sort(better)[0];
}

// Where the joints go for what aimAsked() found, with the joints of the part as they stand and `box` around the piece there: { values, said }.
// `values` is null when it cannot get any nearer.
export function aimed({ name, group, value, unit, way, by }, part, box) {
  const from = box[0].map((v, k) => (v + box[1][k]) / 2);
  const goal = from.map((v, k) => v + by[k]);
  const { values, at, off } = aimAt(part, group, from, goal);
  if (off < REACHED) return { values, said: `The ${name} moved ${formatSize(value, unit)} ${way}.` };
  const asked = Math.hypot(...by);
  if (off > asked - REACHED) return { values: null, said: `The ${name} can't get any further ${way} from here.` };
  const went = at.reduce((sum, v, k) => sum + ((v - from[k]) * by[k]) / asked, 0);
  const aside = Math.sqrt(Math.max(off ** 2 - (asked - went) ** 2, 0));
  const beside = aside < 1 ? '' : ` and ends ${inUnit(aside, unit)} to the side of that`;
  return { values, said: `The ${name} ${went < asked - REACHED ? 'only ' : ''}gets ${inUnit(went, unit)} ${way}${beside}.` };
}
