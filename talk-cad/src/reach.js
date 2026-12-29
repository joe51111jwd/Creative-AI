// Works out how far the last piece of a chain of joints gets from the axis of the first one, as in an arm, a lamp or a crane.
// Plain logic with no DOM and no kernel, like linkage.js: the boxes of the pieces come from the engine.
import { chainOf, drive, idsOf, mechanismOf } from './linkage.js';
import { fastenedTo, groupMeant, inUnit, isFixed, meansWhole, movedByTie, withoutAfter } from './model.js';

const GRID = 1000; // how many poses are looked at before the best ones are made finer
const BEST = 4;
const ROUNDS = 4; // at most, with steps of one size
const FINEST = 5e-4; // of the way of a joint
const STOPS = [0, 91, 8, 4]; // along each joint that moves others through a tie, by how many of those move the same pieces

const PIECE = '(?:it|(?:the|this|that|my) (?<piece>.+?))';
const FROM_BASE = '(?: from (?:the|its) (?:(?:middle|center|centre) of (?:the|its) )?base)?';
const ASKS_REACH = [
  `how far (?:out )?(?:can|does|will|could) ${PIECE} reach(?: out)?`,
  "what(?:'s| is) (?:its|the) (?:(?:maximum|max|full|total) )?reach(?: of (?:it|(?:the|this|that|my) (?<piece>.+?)))?",
  "what(?:'s| is) (?:the|this|that|my) (?<piece>.+)'s (?:(?:maximum|max|full|total) )?reach",
].map((asked) => new RegExp(`^${asked}${FROM_BASE}$`));
const AS_IT_STANDS = /\b(?:currently|at the moment|now)\b/; // the answer is about the furthest it can get

// Takes points, three numbers each in one list, where a joint at `value` brings them, as pointAt() does. In place and in plain numbers, as it runs for every pose.
function carry(points, j, value) {
  const [a, b, c] = j.dir;
  const slides = isSlide(j);
  const along = slides ? value : ((j.rise ?? 0) * value) / 360;
  const [ox, oy, oz] = slides ? [0, 0, 0] : j.at;
  const [sin, cos] = slides ? [0, 1] : [Math.sin((value * Math.PI) / 180), Math.cos((value * Math.PI) / 180)];
  for (let i = 0; i < points.length; i += 3) {
    const [x, y, z] = [points[i] - ox, points[i + 1] - oy, points[i + 2] - oz];
    const stays = (a * x + b * y + c * z) * (1 - cos) + along;
    points[i] = ox + x * cos + (b * z - c * y) * sin + a * stays;
    points[i + 1] = oy + y * cos + (c * x - a * z) * sin + b * stays;
    points[i + 2] = oz + z * cos + (a * y - b * x) * sin + c * stays;
  }
}

// How far the furthest of such points is from the axis of a hinge.
function fromAxis(points, { at, dir: [a, b, c] }) {
  let far = 0;
  for (let i = 0; i < points.length; i += 3) {
    const [x, y, z] = [points[i] - at[0], points[i + 1] - at[1], points[i + 2] - at[2]];
    far = Math.max(far, (b * z - c * y) ** 2 + (c * x - a * z) ** 2 + (a * y - b * x) ** 2);
  }
  return Math.sqrt(far);
}

const LONGER = 3; // see posesOf()

const isSlide = (j) => j.type === 'slide';
// The joints from the piece in to the first one that turns.
const fromFirstTurn = (joints, group) => {
  const chain = chainOf(joints, group);
  return chain.slice(0, chain.findLastIndex((j) => !isSlide(j)) + 1);
};

// The pieces that are furthest out, as { groups, name }: those with the most joints under them that move. When these are several, such
// as the fingers of a gripper, they count as one with the piece that carries them all, and that gives the name. Null when it is not clear.
export function lastPieces(joints, shown) {
  const deep = (group) => chainOf(joints, group).length;
  const root = (group) => fastenedTo(joints, group);
  const most = Math.max(0, ...shown.map(deep));
  const last = shown.filter((group) => most && deep(group) === most);
  const roots = new Set(last.map(root));
  if (roots.size < 2) return last.length ? { groups: last } : null;
  const carriers = (group) => {
    const met = [];
    for (let on = group; on && !met.includes(on); on = joints.find((j) => j.group === on)?.on) met.push(on);
    return met;
  };
  const name = carriers(last[0]).find((on) => shown.includes(on) && last.every((group) => carriers(group).includes(on)));
  // On a single joint they are arms of their own, not the end of one.
  return name && deep(name) > 1 ? { name, groups: [...new Set([...last, ...shown.filter((group) => root(group) === root(name))])] } : null;
}

// What a whole sentence in plain words such as "how far can it reach" or "how far does the gripper reach" asks about: the `mechanism`,
// the `groups` to look at, their `name` if they go by one, the `first` joint that turns and `base`, the group that carries that one.
// Null for anything else, and when no joint turns or it is not clear which piece is meant.
export function reachAsked(plain, part) {
  const asked = ASKS_REACH.map((pattern) => pattern.exec(withoutAfter(plain))).find(Boolean);
  if (!asked || AS_IT_STANDS.test(plain) || !part.joints?.length) return null;
  let mechanism;
  try {
    mechanism = mechanismOf(part);
  } catch {
    return null; // such as a size that is missing
  }
  const { joints } = mechanism;
  const shown = [...new Set(part.features.filter((f) => f.group && !f.off).map((f) => f.group))];
  const last = lastPieces(joints, shown);
  const { piece } = asked.groups;
  const group = piece && !meansWhole(piece, part) ? groupMeant(piece, part) : undefined;
  const found = group === undefined || (group && group === last?.name) ? last : group && { groups: [group], name: piece };
  if (!found) return null;
  const firsts = new Set(found.groups.map((one) => fromFirstTurn(joints, one).at(-1)));
  const [first] = firsts;
  if (!first || firsts.size > 1 || !tiedSets(mechanism).every(({ drivers }) => STOPS[drivers.length])) return null;
  return { ...found, mechanism, first, base: first.on ?? '' };
}

// The joints that ties make depend on each other, as [{ ids, ties, drivers }], with the ones that a person or a motor moves as `drivers`.
function tiedSets({ features, joints, ties }) {
  let sets = [];
  for (const tie of ties) {
    const ids = idsOf(tie, joints);
    const met = sets.filter((set) => set.ids.some((id) => ids.includes(id)));
    sets = [...sets.filter((set) => !met.includes(set)), { ids: [...new Set([...met.flatMap((set) => set.ids), ...ids])], ties: [...met.flatMap((set) => set.ties), tie] }];
  }
  return sets.map((set) => {
    const able = joints.filter((j) => set.ids.includes(j.id) && !isFixed(j));
    const free = able.filter((j) => !movedByTie(j, { features, joints, ties: set.ties }));
    return { ...set, drivers: free.length ? free : able.slice(0, 1) };
  });
}

// Where the joints stand at each stop of the drivers, in a list for each driver inside that of the one before. Past where the pieces lock they stay.
function posesOf(mechanism, [j, ...rest], stops, from, held = []) {
  if (!j) return from;
  // drive() goes in steps of a share of the whole way, so with several drivers a way that seems longer takes fewer of them.
  const more = held.length || rest.length ? (LONGER - 1) * (j.max - j.min) : 0;
  const eased = { ...mechanism, joints: mechanism.joints.map((x) => (x.id === j.id ? { ...j, max: j.max + more } : x)) };
  let { values } = drive(eased, from, j.id, j.min, held);
  const low = values[j.id];
  let stuck = null;
  return Array.from({ length: stops }, (_, i) => {
    if (!stuck) ({ values, stuck } = drive(eased, values, j.id, low + ((j.max - low) * i) / (stops - 1), held));
    return posesOf(mechanism, rest, stops, values, [...held, j.id]);
  });
}

// Where all joints stand with the drivers at these places, or null when they do not get there from where they stand now.
function exactly(mechanism, drivers, places, from) {
  let values = from;
  for (const [i, { id }] of drivers.entries()) {
    const moved = drive(mechanism, values, id, places[i], drivers.slice(0, i).map((j) => j.id));
    if (moved.stuck) return null;
    values = moved.values;
  }
  return values;
}

// The place of the joint `id` between the stops, with each driver at a share of its way.
function between(poses, shares, id, k = 0) {
  if (k === shares.length) return poses[id];
  const at = shares[k] * (poses.length - 1);
  const i = Math.min(Math.floor(at), poses.length - 2);
  const a = between(poses[i], shares, id, k + 1);
  return a + (between(poses[i + 1], shares, id, k + 1) - a) * (at - i);
}

const within = (share) => Math.min(Math.max(share, 0), 1);

// The `count` shares from 0 to 1 for which `score` gives the most: coarse steps over all of them, then ever finer ones around the best places.
function most(score, count) {
  if (!count) return [];
  const steps = Math.min(Math.max(Math.floor(GRID ** (1 / count) + 1e-9), 3), 25);
  const all = steps ** count;
  const looks = Math.min(all, GRID);
  const found = Array.from({ length: looks }, (_, i) => {
    const n = Math.floor((i * all) / looks);
    const shares = Array.from({ length: count }, (__, k) => (Math.floor(n / steps ** k) % steps) / (steps - 1));
    return { shares, far: score(shares) };
  });
  const best = found.sort((a, b) => b.far - a.far).slice(0, BEST);
  for (const place of best) {
    const take = (shares) => {
      const far = score(shares);
      if (far > place.far + 1e-6) Object.assign(place, { shares, far });
    };
    for (let step = 1 / (steps - 1); step > FINEST; step /= 2) {
      for (let round = 0; round < ROUNDS; round++) {
        const from = place.shares;
        for (let k = 0; k < count; k++) for (const way of [step, -step]) take(place.shares.with(k, within(place.shares[k] + way)));
        if (place.shares === from) break;
        take(place.shares.map((v, k) => within(2 * v - from[k]))); // on the same way with all of them, as straightening an arm takes several joints at once
      }
    }
  }
  return best.reduce((a, b) => (b.far > a.far ? b : a)).shares;
}

// How far the pieces of reachAsked() get from the axis of the first joint, as { far, group }, with `far` in mm and the group that gets there.
// `boxes` holds the box of each group as modelled, by its name. Null when none of them has a box.
export function reachOf({ mechanism, groups, first }, boxes) {
  const { joints } = mechanism;
  const standing = Object.fromEntries(joints.map((j) => [j.id, j.now ?? 0]));
  const sets = tiedSets(mechanism).map((set) => {
    let poses;
    return { ...set, poses: () => (poses ??= posesOf({ ...mechanism, ties: set.ties }, set.drivers, STOPS[set.drivers.length], standing)) };
  });
  const found = groups.filter((group) => boxes[group]).map((group) => {
    const corners = Float64Array.from({ length: 24 }, (_, i) => boxes[group][(i / 3 >> i % 3) & 1][i % 3]);
    const points = new Float64Array(24);
    const chain = fromFirstTurn(joints, group).slice(0, -1); // the turn of the first joint itself brings nothing nearer or further
    const used = sets.filter((set) => chain.some((j) => set.ids.includes(j.id)));
    const free = chain.filter((j) => !used.some((set) => set.ids.includes(j.id)));
    const valuesAt = (shares, exact) => {
      let next = free.length;
      const values = {};
      free.forEach((j, k) => (values[j.id] = j.min + shares[k] * (j.max - j.min)));
      for (const { ids, ties, drivers, poses } of used) {
        const own = shares.slice(next, (next += drivers.length));
        const pose = exact && exactly({ ...mechanism, ties }, drivers, drivers.map((j) => between(poses(), own, j.id)), standing);
        for (const j of chain) if (ids.includes(j.id)) values[j.id] = pose ? pose[j.id] : between(poses(), own, j.id);
      }
      return values;
    };
    const score = (shares, exact = false) => {
      const values = valuesAt(shares, exact);
      points.set(corners);
      for (const j of chain) carry(points, j, values[j.id]);
      return fromAxis(points, first);
    };
    const best = most(score, used.reduce((sum, { drivers }) => sum + drivers.length, free.length));
    return { group, far: score(best, true) };
  });
  return found.reduce((best, one) => (best && best.far >= one.far ? best : one), null);
}

const OFF_MIDDLE = 0.1; // of the width of the base: closer than this counts as its middle

// The answer to reachAsked(), with lengths in `unit`: "The gripper reaches 312 mm from the middle of the base." An axis that lies
// flat or stands elsewhere is named by the piece that turns on it. Null when nothing could be measured.
export function reachSaid(asked, boxes, unit) {
  const reach = reachOf(asked, boxes);
  if (!reach) return null;
  const { first, base, name = reach.group } = asked;
  const box = boxes[base] ?? boxes[first.group];
  const inMiddle = box && Math.abs(first.dir[2]) > 0.999 && [0, 1].every((k) => Math.abs(first.at[k] - (box[0][k] + box[1][k]) / 2) <= OFF_MIDDLE * (box[1][k] - box[0][k]));
  const spoken = (group) => group.replaceAll('_', ' ').toLowerCase();
  const turns = first.group === (asked.name ?? reach.group) || asked.groups.includes(first.group) ? 'it' : `the ${spoken(first.group)}`;
  return `The ${spoken(name)} reaches ${inUnit(reach.far, unit)} from ${inMiddle ? 'the middle of the base' : `where ${turns} turns`}.`;
}
