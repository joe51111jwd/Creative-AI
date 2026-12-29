// Works out how joined pieces move together: a crank that pushes a rod, bars pinned into a
// loop, gears. Plain logic with no DOM and no kernel, fast enough for every frame.
//
// A joint moves one group: { id, group, on, type, dir, at, min, max }, as in the part, but
// with `dir` as a unit vector and `at` as a point, both where the pieces were modelled, which
// is where every joint stands at 0. One of the type 'fixed' has neither: its group only goes along with `on`.
// A hinge with `rise` also moves that many mm along `dir` for each full turn, as a screw does.
// Two kinds of ties make joints depend on each other:
//   { id, groups: [a, b], at, along }  a pin that holds a point of both groups together. With
//                                      `along`, a unit vector, it may slide that way in a slot of group a.
//   { id, joints: [a, b], ratio }      b moves `ratio` times as far as a, such as two gears.
//   { id, joints: [a, b, c], ratios }  c moves ratios[0] times as far as a plus ratios[1] times as far as b, as in a differential.
//   { id, joints: [a, b], follows }    b stands where a table [[place of a, place of b], ...] says, as on a cam. See followed().

import { applyLine, evaluate, fastenedTo, formatSize, isFixed, jointAxis, leadersOf, movedBy, movedByTie, paramsUsed, scopeOf, tableOf, workingJoints } from './model.js';

const RAD = Math.PI / 180;
const NEAR = 1e-6; // of the size of the mechanism: closer than this counts as together
const MET = 0.005; // mm in each direction: pieces this near in a pose count as together, and are left alone
const ROUNDS = 25;
const STEPS = 90; // how finely the whole way of a joint is walked, so that no loop flips over

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const plus = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);

function spin(v, dir, deg) {
  const [sin, cos] = [Math.sin(deg * RAD), Math.cos(deg * RAD)];
  return plus(plus(v.map((x) => x * cos), cross(dir, v), sin), dir, dot(dir, v) * (1 - cos));
}

// The joints and ties of a part with their sizes worked out, and its steps, which tell a piece from a helper of a ball joint. An error has the joint or tie it is about as `of`.
export function mechanismOf(part) {
  const scope = scopeOf(part);
  const point = (at) => at?.map((v) => evaluate(v, scope));
  const each = (list = [], sized) => list.map((of) => {
    try {
      return sized(of);
    } catch (err) {
      throw Object.assign(err, { of });
    }
  });
  const way = (t) => {
    if (t.follows) return { follows: tableOf(t.follows, scope) };
    return t.ratios ? { ratios: t.ratios.map((v) => evaluate(v, scope)) } : { ratio: evaluate(t.ratio, scope) };
  };
  return {
    features: part.features,
    joints: each(part.joints, (j) => (isFixed(j) ? j : { ...j, dir: jointAxis(j.axis, scope), at: point(j.at), ...(j.rise !== undefined && { rise: evaluate(j.rise, scope) }) })),
    ties: each(part.ties, (t) => ({ ...t, at: point(t.at), ...(t.along && { along: jointAxis(t.along, scope) }), ...(t.joints && way(t)) })),
  };
}

// The joints that move a group, its own first and then those of the groups that carry it. A fixed one
// moves nothing, so it is left out, and the group goes just where its carrier does.
export function chainOf(joints, group) {
  const chain = [];
  for (let j = joints.find((x) => x.group === group); j && !chain.includes(j); j = joints.find((x) => x.group === j.on)) chain.push(j);
  return chain.filter((j) => !isFixed(j));
}

// The joints that a hand can move with a slider, each with `piece`, the group to be seen that it moves: the working joints,
// and those of helper groups without steps that carry such a group, as in a ball joint. A helper that a tie moves is left
// out, as in a rod with ball ends.
export function jointsByHand(part) {
  const { joints = [], features } = part;
  const working = workingJoints(part);
  const chains = [...new Set(features.filter((f) => f.group && !f.off).map((f) => f.group))].map((piece) => ({ piece, chain: chainOf(joints, piece) }));
  return joints.flatMap((j) => {
    if (working.includes(j)) return [{ ...j, piece: j.group }];
    if (features.some((f) => f.group === j.group) || movedByTie(j, part)) return [];
    const [nearest] = chains.filter(({ chain }) => chain.includes(j)).sort((a, b) => a.chain.indexOf(j) - b.chain.indexOf(j));
    return nearest ? [{ ...j, piece: nearest.piece }] : [];
  });
}

// The joints of a part as modelled. One whose pivot or axis cannot be worked out moves nothing, as in the kernel.
export const jointsOf = (part) => (part.joints ?? []).map((j) => {
  try {
    return mechanismOf({ ...part, joints: [j], ties: [] }).joints[0];
  } catch {
    return { ...j, type: 'slide', dir: [0, 0, 0] };
  }
});

function movePoint(j, value, p) {
  if (j.type === 'slide') return plus(p, j.dir, value);
  const turned = plus(j.at, spin(plus(p, j.at, -1), j.dir, value));
  return j.rise ? plus(turned, j.dir, (j.rise * value) / 360) : turned;
}
const moveDir = (j, value, v) => (j.type === 'slide' ? v : spin(v, j.dir, value));

// Where a point of a group is when the joints stand at `values`, by joint id.
export const pointAt = (joints, values, group, p) => chainOf(joints, group).reduce((q, j) => movePoint(j, values[j.id], q), p);

// The way of a group from where it is with the joints at `from` to where it is with them at `to`:
// the 16 numbers of a matrix, column by column, or null when it stays.
export function wayBetween(joints, from, to, group) {
  if (chainOf(joints, group).every((j) => from[j.id] === to[j.id])) return null;
  const [[o, ...a], [p, ...b]] = [from, to].map((values) => {
    const [start, ...ends] = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]].map((v) => pointAt(joints, values, group, v));
    return [start, ...ends.map((v) => plus(v, start, -1))];
  });
  const turn = (v) => a.reduce((sum, side, k) => plus(sum, b[k], dot(side, v)), [0, 0, 0]);
  const columns = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(turn);
  return [...columns.flatMap((c) => [...c, 0]), ...plus(p, turn(o), -1), 1];
}

// The box around the groups with these names once the joints went from `from` to `to`, or null when none is there. `groups` have their boxes with the joints at `from`.
export function boxAfter(groups, joints, from, to, names) {
  const corners = groups.filter((g) => names.includes(g.name)).flatMap(({ name, box }) => {
    const way = wayBetween(joints, from, to, name);
    const all = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [0, 1, 2].map((k) => box[(i >> k) & 1][k]));
    return way ? all.map((p) => [0, 1, 2].map((k) => way[k] * p[0] + way[4 + k] * p[1] + way[8 + k] * p[2] + way[12 + k])) : all;
  });
  return corners.length ? [Math.min, Math.max].map((most) => [0, 1, 2].map((k) => most(...corners.map((p) => p[k])))) : null;
}

// The same point, and how fast it goes for each joint of the chain.
function pointAndPull(joints, values, group, p) {
  const chain = chainOf(joints, group);
  const pulls = new Map();
  let q = p;
  chain.forEach((j) => {
    q = movePoint(j, values[j.id], q);
    for (const [id, v] of pulls) pulls.set(id, moveDir(j, values[j.id], v));
    const turning = j.type !== 'slide' && cross(j.dir, plus(q, j.at, -1)).map((v) => v * RAD);
    pulls.set(j.id, !turning ? j.dir : j.rise ? plus(turning, j.dir, j.rise / 360) : turning);
  });
  return { q, pulls };
}

// How steep a table is at its point `i`. It is flat where it turns back or stands still on either side, and nowhere
// so steep that the curve would overshoot (a monotone cubic). The table goes round, so its two ends are equally steep.
function steepAt(table, i) {
  const count = table.length - 1;
  const [[before, a], [after, b]] = [(i + count - 1) % count, i % count].map((k) => {
    const wide = table[k + 1][0] - table[k][0];
    return [wide, (table[k + 1][1] - table[k][1]) / wide];
  });
  if (a * b <= 0) return 0;
  const [u, v] = [2 * after + before, after + 2 * before];
  return (u + v) / (u / a + v / b);
}

// Where a table puts the second joint when the first stands at `x`, and how far it moves there per unit of the first.
// Past its ends the table starts again from where it got to, so that a Geneva wheel moves on with every turn.
export function followed(table, x) {
  const [[start, low], [end, high]] = [table[0], table.at(-1)];
  const round = Math.floor((x - start) / (end - start));
  const place = x - round * (end - start);
  const i = Math.min(Math.max(table.findLastIndex(([at]) => at <= place), 0), table.length - 2); // a hair before the start is rounded to the very end
  const [[from, y], [to, next]] = [table[i], table[i + 1]];
  const [wide, rise, a, b] = [to - from, next - y, steepAt(table, i), steepAt(table, i + 1)];
  const t = Math.min(Math.max((place - from) / wide, 0), 1);
  return {
    value: round * (high - low) + y + rise * t * t * (3 - 2 * t) + wide * t * (1 - t) * (a * (1 - t) - b * t),
    slope: (6 * rise * t * (1 - t)) / wide + a * (1 - t) * (1 - 3 * t) + b * t * (3 * t - 2),
  };
}

// The first place on the way from `from` to `to` where a table is flat, or else `to`. Going no further in one go keeps
// a piece that is pushed from skipping to another place of the table that would fit as well.
function upToFlat(table, from, to) {
  const wide = table.at(-1)[0] - table[0][0];
  const round = Math.floor((from - table[0][0]) / wide);
  const way = Math.sign(to - from);
  const flat = table.slice(1).filter((_, i) => !steepAt(table, i + 1)).flatMap(([at]) => [-1, 0, 1].map((k) => at + (round + k) * wide));
  return flat.reduce((stop, at) => ((at - from) * way > 1e-9 && (stop - at) * way > 0 ? at : stop), to);
}

// What is still apart, one row for each direction: { gap, pulls: joint id -> change per unit }.
function gaps({ joints, ties }, values, size) {
  return ties.flatMap((tie) => {
    if (tie.joints) {
      const [moved, leaders] = [movedBy(tie), leadersOf(tie)];
      const unit = joints.find((j) => j.id === moved).type === 'slide' ? 1 : size * RAD;
      const ways = tie.follows ? [followed(tie.follows, values[leaders[0]])] : (tie.ratios ?? [tie.ratio]).map((ratio, i) => ({ value: values[leaders[i]] * ratio, slope: ratio }));
      const gap = ways.reduce((left, { value }) => left - value, values[moved]) * unit;
      return [{ gap, pulls: new Map([[moved, unit], ...ways.map(({ slope }, i) => [leaders[i], -slope * unit])]) }];
    }
    const [a, b] = tie.groups.map((g) => pointAndPull(joints, values, g, tie.at));
    const slot = tie.along && chainOf(joints, tie.groups[0]).reduce((v, j) => moveDir(j, values[j.id], v), tie.along);
    const flat = (v) => (slot ? plus(v, slot, -dot(v, slot)) : v);
    const gap = flat(plus(a.q, b.q, -1));
    // What carries both groups cannot bring them together.
    const ids = new Set([...a.pulls.keys(), ...b.pulls.keys()].filter((id) => !(a.pulls.has(id) && b.pulls.has(id))));
    const pulls = [...ids].map((id) => [id, flat(plus(a.pulls.get(id) ?? [0, 0, 0], b.pulls.get(id) ?? [0, 0, 0], -1))]);
    return [0, 1, 2].map((k) => ({ gap: gap[k], pulls: new Map(pulls.map(([id, v]) => [id, v[k]])) }));
  });
}

// Solves the square system m * x = v.
export function solve(m, v) {
  const n = v.length;
  const rows = m.map((row, i) => [...row, v[i]]);
  for (let c = 0; c < n; c++) {
    let best = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(rows[r][c]) > Math.abs(rows[best][c])) best = r;
    [rows[c], rows[best]] = [rows[best], rows[c]];
    if (!rows[c][c]) continue;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = rows[r][c] / rows[c][c];
      if (f) for (let k = c; k <= n; k++) rows[r][k] -= f * rows[c][k];
    }
  }
  return rows.map((row, i) => (row[i] ? row[n] / row[i] : 0));
}

// The size of the mechanism, for judging what is near: how far its joints and pins are apart.
function sizeOf({ joints, ties }) {
  const points = [...joints.map((j) => j.at), ...ties.map((t) => t.at)].filter(Boolean);
  const wide = [0, 1, 2].map((k) => Math.max(...points.map((p) => p[k])) - Math.min(...points.map((p) => p[k])));
  return Math.max(...wide, 1);
}

// Brings everything together with the joints named in `held` left where they are, moving the others as
// little as possible. Returns the values, or null when the pieces cannot meet there.
function settle(mechanism, values, held, size) {
  const now = { ...values };
  const { joints, ties } = mechanism;
  const tables = ties.filter((t) => t.follows);
  const weight = new Map(joints.map((j) => [j.id, j.type === 'slide' ? 1 : 1 / (size * RAD)]));
  for (let round = 0; round < ROUNDS; round++) {
    const rows = gaps(mechanism, now, size);
    if (rows.every((row) => Math.abs(row.gap) < NEAR * size)) return now;
    const pull = rows.map((row) => joints.map((j) => (held.includes(j.id) ? 0 : (row.pulls.get(j.id) ?? 0) * weight.get(j.id))));
    const square = pull.map((a, i) => pull.map((b, k) => a.reduce((sum, v, c) => sum + v * b[c], 0) + (i === k ? 1e-9 : 0)));
    const push = solve(square, rows.map((row) => row.gap));
    joints.forEach((j, c) => {
      const to = now[j.id] - weight.get(j.id) * pull.reduce((sum, row, i) => sum + row[c] * push[i], 0);
      now[j.id] = tables.reduce((stop, t) => (t.joints[0] === j.id ? upToFlat(t.follows, now[j.id], stop) : stop), to);
    });
  }
  return null;
}

// The ids of the joints that a tie makes depend on each other.
export function idsOf(tie, joints) {
  if (tie.joints) return tie.joints;
  // What carries both groups takes the pin along and has no part in it.
  const [a, b] = tie.groups.map((g) => chainOf(joints, g).map((j) => j.id));
  return [...a.filter((id) => !b.includes(id)), ...b.filter((id) => !a.includes(id))];
}

// The joints that stay when `id` is moved: where a joint follows two others, moving one of those moves the joint and not the
// other one. The two only give way when what moves the joint comes from another side, such as a hand on the joint itself.
function stayingWith({ joints, ties }, id) {
  const sums = ties.filter((t) => t.ratios);
  if (!sums.length) return [];
  const others = ties.filter((t) => !t.ratios).map((t) => idsOf(t, joints));
  const met = new Set([id]);
  const by = new Map(); // the sum that each joint was first moved by
  const spread = () => {
    const more = others.find((ids) => ids.some((x) => met.has(x)) && !ids.every((x) => met.has(x)));
    if (more) {
      more.forEach((x) => met.add(x));
      return true;
    }
    return sums.some((tie) => {
      const [moved, leaders] = [movedBy(tie), leadersOf(tie)];
      if (met.has(moved)) {
        if (by.get(moved) === tie || leaders.every((x) => met.has(x))) return false;
        leaders.forEach((x) => met.add(x));
        return true;
      }
      if (!leaders.some((x) => met.has(x))) return false;
      met.add(moved);
      by.set(moved, tie);
      return true;
    });
  };
  while (spread());
  return sums.flatMap(leadersOf).filter((x) => !met.has(x));
}

const inside = (j, value) => value >= j.min - 1e-6 && value <= j.max + 1e-6;

// Moves one joint to `to` and everything tied to it along, in small steps from where the
// joints stand. Returns { values, stuck }: when the pieces lock or one of them reaches the
// end of its way, they stay at the last place they can reach, and `stuck` names what stopped them.
// The joints named in `held` do not move along.
export function drive(mechanism, values, id, to, held = []) {
  const { joints } = mechanism;
  const mover = joints.find((j) => j.id === id);
  const size = sizeOf(mechanism);
  const still = [id, ...held, ...stayingWith(mechanism, id)];
  const goal = Math.min(Math.max(to, mover.min), mover.max);
  const stride = (mover.max - mover.min) / STEPS || 1;
  let now = { ...values };
  let step = Math.sign(goal - now[id]) * stride;
  while (Math.abs(goal - now[id]) > 1e-9) {
    const next = Math.abs(goal - now[id]) <= Math.abs(step) ? goal : now[id] + step;
    const settled = settle(mechanism, { ...now, [id]: next }, still, size);
    const past = settled && joints.find((j) => j.id !== id && !inside(j, settled[j.id]) && inside(j, now[j.id]));
    if (settled && !past) {
      now = settled;
      continue;
    }
    if (Math.abs(step) < stride / 200) return { values: now, stuck: past ? past.id : id };
    step /= 2;
  }
  return { values: now, stuck: null };
}

const standing = (part) => Object.fromEntries((part.joints ?? []).map((j) => [j.id, j.now]));

// Whether a joint stands where it was to go, as near as anyone can tell.
export const arrived = (now, to) => Math.abs(now - to) < 0.01;

// Moves one joint of a part from where its joints stand, or from `values`, with everything tied to it.
// Returns what drive() does, and `locked`: whether it is the pieces that lock, not one that is at its end.
// Where the ties cannot be worked out, only the joint itself moves.
export function moveTied(part, id, to, values = standing(part)) {
  if (part.ties?.length) {
    try {
      const mechanism = mechanismOf(part);
      const known = (joint) => mechanism.joints.some((j) => j.id === joint);
      if (mechanism.ties.every((t) => (t.joints ?? []).every(known))) {
        const moved = drive(mechanism, values, id, to);
        return { ...moved, locked: moved.stuck === id };
      }
    } catch {
      // Such as a size that is missing.
    }
  }
  const joint = part.joints.find((j) => j.id === id);
  return { values: { ...values, [id]: Math.min(Math.max(to, joint.min), joint.max) }, stuck: null, locked: false };
}

// The same for several joints, one after the other: `moves` holds [id, to] of each.
// One that an earlier one has brought to its place is left alone.
export function moveInTurn(part, moves) {
  let values = standing(part);
  let stop = null;
  for (const [id, to] of moves) {
    if (arrived(values[id], to)) continue;
    const moved = moveTied(part, id, to, values);
    values = moved.values;
    if (moved.stuck) stop = { id, at: values[id], stuck: moved.stuck, locked: moved.locked };
  }
  // A later one may have moved the pieces on from where they stopped.
  const { stuck, locked } = stop && values[stop.id] === stop.at ? stop : { stuck: null, locked: false };
  return { values, stuck, locked };
}

// ---------- what cannot move ----------

export const SLACK = 0.05; // mm or degrees past its end that a tied joint may go here, as limits are often rounded

const names = (list) => list.map((x) => `"${x.id}"`).join(', ');

// The joints and ties of a part that depend on each other, as [{ joints, ties }]. The fixed joints are in each, as they
// tell what carries what.
function linkagesOf(part) {
  const joints = part.joints ?? [];
  let found = [];
  for (const tie of part.ties) {
    const tied = tie.joints ? joints.filter((j) => tie.joints.includes(j.id)) : tie.groups.flatMap((g) => chainOf(joints, g));
    const one = { joints: new Set(tied), ties: [tie] };
    const apart = [];
    for (const other of found) {
      if (tied.some((j) => other.joints.has(j))) {
        other.joints.forEach((j) => one.joints.add(j));
        one.ties.unshift(...other.ties);
      } else apart.push(other);
    }
    found = [...apart, one];
  }
  return found.filter((one) => one.joints.size).map((one) => ({ ...one, joints: joints.filter((j) => isFixed(j) || one.joints.has(j)) }));
}

// Those of `some` joints of a linkage that a person or a motor would move: the ones that no tie moves, or else the first one.
function driversOf(linkage, some = linkage.joints) {
  const able = some.filter((j) => !isFixed(j));
  const free = able.filter((j) => !movedByTie(j, linkage));
  return free.length ? free : able.slice(0, 1);
}

// The joints and ties of one linkage of a part with their sizes worked out.
function sizedLinkage(part, { joints, ties }) {
  const lost = ties.flatMap((t) => t.joints ?? []).find((id) => !joints.some((j) => j.id === id));
  if (lost) throw new Error(`there is no joint "${lost}"`);
  return mechanismOf({ ...part, joints, ties });
}

// Where the joints of a part go so that its tied pieces meet, by joint id: after a change of a size, a joint
// or a tie they may no longer do so where they stand. The joints that lead go back to where they stand,
// or as near as the pieces can get, and the tied ones follow. A linkage that still meets, or that
// cannot be worked out, stays as it is.
export function poseOf(part) {
  const values = standing(part);
  if (!part.ties?.length) return values;
  for (const linkage of linkagesOf(part)) {
    let mechanism;
    try {
      mechanism = sizedLinkage(part, linkage);
    } catch {
      continue; // linkageProblems() tells
    }
    if (gaps(mechanism, values, sizeOf(mechanism)).every((row) => Math.abs(row.gap) < MET)) continue;
    let pose = Object.fromEntries(mechanism.joints.map((j) => [j.id, 0])); // as modelled, where all pieces meet
    const led = [];
    for (const { id } of driversOf(mechanism)) {
      pose = drive(mechanism, pose, id, values[id], led).values;
      led.push(id);
    }
    Object.assign(values, pose);
  }
  return values;
}

// How far a joint can really go, as [lowest, highest]: its own limits, or sooner where one that is tied to it stops it.
export function wayOf(part, id) {
  const joint = part.joints.find((j) => j.id === id);
  const linkage = part.ties?.length && linkagesOf(part).find((one) => one.joints.includes(joint));
  if (!linkage) return [joint.min, joint.max];
  const mechanism = sizedLinkage(part, linkage);
  const start = Object.fromEntries(mechanism.joints.map((j) => [j.id, 0])); // as modelled, where all pieces meet
  return [joint.min, joint.max].map((end) => drive(mechanism, start, id, end).values[id]);
}

// Why a linkage cannot take the joint `id` all its way, or null when it can.
function shortfall({ joints, ties }, id) {
  const own = joints.find((j) => j.id === id);
  const loose = { ties, joints: joints.map((j) => (j === own ? j : { ...j, min: j.min - SLACK, max: j.max + SLACK })) };
  const start = Object.fromEntries(joints.map((j) => [j.id, 0]));
  const stops = [own.max, own.min].filter((end, i) => (i ? end < 0 : end > 0)).flatMap((end) => {
    const { values, stuck } = drive(loose, start, id, end);
    return stuck ? [{ stuck, reach: Math.trunc(values[id] * 10) / 10 || 0 }] : []; // cut off, so that it can be used as a limit
  });
  if (!stops.length) return null;
  const pins = ties.filter((t) => t.groups);
  const told = stops.map(({ stuck, reach }) => (stuck === id
    ? `locks at ${reach}, where ${names(pins.length ? pins : ties)} cannot stay together`
    : `stops at ${reach} because "${stuck}" reaches its end`));
  const widen = stops.some((s) => s.stuck !== id) ? 'Widen that limit, correct' : 'Correct';
  return `joint "${id}" is allowed ${own.min} to ${own.max} but the linkage ${told.join(' and ')}. ${widen} the tie or a length, or set the limits of "${id}" to what it reaches`;
}

// The sizes that a joint or tie uses, as they are now.
function sizesIn(x, part) {
  const sizes = [...paramsUsed(x, part)].map((name) => `${name} = ${formatSize(part.params[name].value, part.params[name].unit)}`);
  return sizes.length ? `, with ${sizes.join(', ')}` : '';
}

// The joints that move a body, their own or one fastened to it. The others are helpers, such as for a rod with ball ends,
// which turns two ways at one point: nobody moves those by themselves.
function joinedBodies({ joints = [], features = [] }) {
  const moved = new Set(features.filter((f) => !f.off).map((f) => fastenedTo(joints, f.group)));
  return joints.filter((j) => !isFixed(j) && moved.has(j.group)).map((j) => j.id);
}

function problemsOf(part, linkage, bodied) {
  const { joints, ties } = linkage;
  try {
    const mechanism = sizedLinkage(part, linkage);
    const real = mechanism.joints.filter((j) => bodied.includes(j.id));
    return driversOf(mechanism, real.length ? real : mechanism.joints).flatMap(({ id }) => {
      const text = shortfall(mechanism, id);
      return text ? [{ id, level: 'warning', text }] : [];
    });
  } catch (err) {
    const about = ties.includes(err.of) ? [err.of] : ties;
    return [{ id: joints.find((j) => !isFixed(j)).id, level: 'warning', text: `how ${names(about)} moves the joints cannot be worked out: ${err.message}${err.of ? sizesIn(err.of, part) : ''}` }];
  }
}

let last = { key: null, problems: [] };

// What to say in the build report about linkages that cannot move as far as their joints allow.
// Where the joints stand makes no difference, so moving one gives the last answer again.
export function linkageProblems(part) {
  if (!part.ties?.length) return [];
  const joints = part.joints?.map(({ now, ...joint }) => joint);
  const sizes = [...(joints ?? []), ...part.ties].flatMap((x) => [...paramsUsed(x, part)]);
  const bodied = joinedBodies(part);
  const key = JSON.stringify([joints, part.ties, bodied, [...new Set(part.features?.map((f) => f.group))], [...new Set(sizes)].map((name) => [name, part.params[name].value, part.params[name].unit])]);
  if (key !== last.key) last = { key, problems: linkagesOf(part).flatMap((one) => problemsOf(part, one, bodied)) };
  return last.problems;
}

// The letters of a name two by two, with its ends, so that a slip leaves most of them as they were.
function pairsOf(name) {
  const text = ` ${name.toLowerCase().replaceAll(/[^\p{L}\p{N}]+/gu, ' ')} `;
  return new Set([...text].slice(1).map((letter, i) => [...text][i] + letter));
}

// How much two names look like each other, from 0 to 1.
function likeness(a, b) {
  const [one, two] = [pairsOf(a), pairsOf(b)];
  return (2 * [...one].filter((pair) => two.has(pair)).length) / (one.size + two.size);
}

// What to say in the build report about joints that are on a piece that does not exist, such as after a slip in its name.
// A helper joint counts as one, though it has no body: it carries what is on it all the same.
export function carrierProblems({ joints = [], features = [] }) {
  const pieces = new Set(features.map((f) => f.group).filter(Boolean));
  const known = new Set([...pieces, ...joints.map((j) => j.group)]);
  const carriers = (group) => { // the joints that move a group, from its own down
    const met = [];
    for (let j; (j = joints.find((x) => x.group === group)) && !met.includes(j); group = j.on) met.push(j);
    return met;
  };
  const working = new Set([...pieces].flatMap(carriers));
  return joints.filter((j) => j.on && !known.has(j.on) && working.has(j)).map((j) => {
    const others = [...known].filter((group) => !carriers(group).includes(j)) // what it carries itself cannot carry it
      .map((group) => ({ group, like: likeness(group, j.on) })).sort((a, b) => b.like - a.like).map(({ group }) => `"${group}"`);
    const choice = others.length > 1 ? `: the pieces are ${others.join(', ')}` : others.length ? `: the only other piece is ${others[0]}` : '';
    return { id: j.id, level: 'warning', text: `joint "${j.id}" is on "${j.on}", but there is no such piece, so nothing carries it${choice}` };
  });
}

// ---------- joints turned by an answer ----------

const TOGETHER = 1e-4; // of the size of the mechanism: a saved pose is rounded, so it is this near at best

const within = (j, value) => Math.min(Math.max(value, j.min), j.max);

// Applies a line of an answer. One that turns a joint with ties leaves it where it stands for now, as each `now` of an
// answer is read from a picture and they rarely fit together. `sent` keeps the joints of the answer in their order, with
// where such a joint is to go, for settleSent(). The result has `moves` when that is another place.
export function applySent(part, line, sent) {
  const { id, now } = line?.joint ?? {};
  const to = Number(now ?? 0);
  const joint = part.joints?.find((j) => j.id === id);
  const held = joint && Number.isFinite(to) && part.ties?.length && linkagesOf(part).some((one) => one.joints.includes(joint));
  const res = applyLine(part, held ? { ...line, joint: { ...line.joint, now: joint.now } } : line);
  if (res.kind !== 'joint') return res;
  sent.set(id, held ? to : null);
  const own = part.joints.find((j) => j.id === id);
  return { ...res, moves: Boolean(held) && within(own, to) !== own.now };
}

// For a design that nobody asked to see open: makes 0 the place of the joints that an answer set to another one than in
// `before`, the joints it was given. settleSent() then takes them there, or to the end of their way that is nearest.
export function closeSent(part, sent, before = []) {
  for (const [id, to] of sent) {
    const place = to ?? part.joints?.find((j) => j.id === id)?.now;
    if (place !== before.find((j) => j.id === id)?.now) sent.set(id, 0);
  }
}

// Once an answer is in: moves the joints in `sent` to their places and everything tied to them along, as far as the pieces
// can go. Joints in `kept` were moved by hand since, and win. Pieces that the answer left apart, such as by a new tie, are
// brought together from where every joint stands at 0. Changes the part, and gives whether any joint moved.
export function settleSent(part, sent, kept = new Set()) {
  const joints = part.joints ?? [];
  const goal = (j) => (kept.has(j.id) ? j.now : within(j, sent.get(j.id) ?? j.now));
  const values = Object.fromEntries(joints.map((j) => [j.id, goal(j)]));
  for (const one of part.ties?.length ? linkagesOf(part) : []) {
    try {
      Object.assign(values, settleLinkage({ ...part, ...one }, [...sent.keys()], kept, goal));
    } catch {
      // Such as a size that is missing: each joint goes to its own place.
    }
  }
  const moved = joints.filter((j) => values[j.id] !== j.now);
  for (const j of moved) j.now = values[j.id];
  return moved.length > 0;
}

function settleLinkage(one, sent, kept, goal) {
  const mechanism = mechanismOf(one);
  const size = sizeOf(mechanism);
  let values = standing(one);
  const apart = gaps(mechanism, values, size).some((row) => Math.abs(row.gap) > TOGETHER * size);
  const byHand = one.joints.filter((j) => kept.has(j.id));
  if (byHand.length && !apart) return values;
  const asked = sent.map((id) => one.joints.find((j) => j.id === id && !isFixed(j))).filter(Boolean);
  const turned = apart ? one.joints.filter((j) => j.now) : [];
  const drivers = driversOf(one, [byHand, asked, turned].find((list) => list.length) ?? []);
  if (apart) values = Object.fromEntries(one.joints.map((j) => [j.id, 0]));
  for (const j of drivers) values = drive(mechanism, values, j.id, goal(j)).values;
  return values;
}
