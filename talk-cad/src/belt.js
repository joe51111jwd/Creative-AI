// Works out the line of a belt or chain that runs tight round its pulleys. Plain logic with no DOM and no kernel.
//
// A belt is a shape { around: [{ c: [u, v], d, side }, ...], t } as in drawShape() of kernel.js. `num` gives the number
// that a value or expression in it stands for.

const FULL = 2 * Math.PI;
const NEAR = 1e-6; // mm or radians that are no more than rounding

const minus = (a, b) => [a[0] - b[0], a[1] - b[1]];
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const apart = (a, b) => Math.hypot(...minus(a, b));
const around = (angle) => ((angle % FULL) + FULL) % FULL;
const mm = (v) => `${+v.toFixed(2)} mm`;
const placeOf = ({ c }) => `[${c.map((v) => +v.toFixed(2)).join(', ')}]`;

function pulleysOf({ around: list, t }, num) {
  if (!Array.isArray(list) || list.length < 2) throw new Error('a belt needs at least 2 pulleys in "around"');
  const thick = num(t);
  if (!(thick > 0)) throw new Error('belt thickness must be more than 0');
  const pulleys = list.map(({ c, d, side }, i) => {
    const name = `pulley ${i + 1}`;
    if (!Array.isArray(c) || c.length < 2) throw new Error(`${name} of the belt needs its middle as "c":[u,v]`);
    const r = num(d) / 2;
    if (!(r > 0)) throw new Error(`the diameter of ${name} must be more than 0`);
    if ((side ?? 'inside') !== 'inside' && side !== 'outside') throw new Error(`the "side" of ${name} can only be "outside", or be left out`);
    return { name, c: c.slice(0, 2).map(num), r, outside: side === 'outside' };
  });
  if (pulleys.every((p) => p.outside)) throw new Error('a belt needs a pulley inside it: leave out "side" on those it runs round');
  return { pulleys, t: thick };
}

function checkRoom(pulleys, t) {
  pulleys.forEach((b, j) => pulleys.slice(0, j).forEach((a) => {
    const far = apart(a.c, b.c);
    const both = `${a.name} at ${placeOf(a)} and ${b.name} at ${placeOf(b)}`;
    const middles = `their middles are ${mm(far)} apart and need`;
    if (far < Math.abs(a.r - b.r) + NEAR) throw new Error(`${both} lie one inside the other, so no belt can run round them: ${middles} at least ${mm(a.r + b.r)}`);
    if (far < a.r + b.r - NEAR) throw new Error(`${both} overlap, so no belt can run round them: ${middles} at least ${mm(a.r + b.r)}`);
    if (a.outside !== b.outside && far < a.r + b.r + t - NEAR) throw new Error(`the belt does not fit between ${both}: ${middles} at least ${mm(a.r + b.r + t)}`);
  }));
}

// The middle line of the belt when it goes round counterclockwise (`sense` 1) or clockwise (-1): for each pulley the
// directions in which it arrives and leaves, and how far it bends there.
function lineRound(pulleys, t, sense) {
  // Above 0 where the belt turns counterclockwise. A point on it is then c + k * (the right of its direction).
  const ks = pulleys.map(({ r, outside }) => (outside ? -sense : sense) * (r + t / 2));
  const spans = pulleys.map(({ c }, i) => {
    const j = (i + 1) % pulleys.length;
    const [x, y] = minus(pulleys[j].c, c);
    const aside = ks[i] - ks[j];
    const length = Math.sqrt(Math.max(x * x + y * y - aside * aside, 0));
    return { way: Math.atan2(y, x) + Math.atan2(aside, length), length };
  });
  const bends = ks.map((k, i) => {
    const wrap = around(Math.sign(k) * (spans[i].way - spans.at(i - 1).way));
    return { k, from: spans.at(i - 1).way, wrap: wrap > FULL - NEAR ? 0 : wrap };
  });
  const turned = bends.reduce((sum, { k, wrap }) => sum + Math.sign(k) * wrap, 0);
  // Where it would have to bend away from a pulley to reach it, it goes nearly all the way round instead.
  const tight = Math.abs(turned - sense * FULL) < 1e-3;
  return { sense, spans, bends, tight, length: spans.reduce((sum, s) => sum + s.length, 0) + bends.reduce((sum, { k, wrap }) => sum + Math.abs(k) * wrap, 0) };
}

const pointOn = ({ c }, k, way) => [c[0] + k * Math.sin(way), c[1] - k * Math.cos(way)];

// How near a point comes to the straight line from a to b, and in which direction from the point that is.
function nearest(p, [a, b]) {
  const [along, to] = [minus(b, a), minus(p, a)];
  const at = Math.min(1, Math.max(0, (along[0] * to[0] + along[1] * to[1]) / (along[0] ** 2 + along[1] ** 2 || 1)));
  const way = minus([a[0] + along[0] * at, a[1] + along[1] * at], p);
  return { far: Math.hypot(...way), way };
}

function meets([a, b], [c, d]) {
  const across = (p, q, r) => Math.sign(cross(minus(q, p), minus(r, p)));
  return across(a, b, c) * across(a, b, d) < 0 && across(c, d, a) * across(c, d, b) < 0;
}

// Throws when the belt runs through a pulley or through itself on its way.
function checkClear(pulleys, t, { spans, bends }) {
  const count = pulleys.length;
  const lines = spans.map(({ way }, i) => [pointOn(pulleys[i], bends[i].k, way), pointOn(pulleys[(i + 1) % count], bends[(i + 1) % count].k, way)]);
  const bentTo = (i, [x, y]) => {
    const { k, from, wrap } = bends[i];
    return around(Math.sign(k) * (Math.atan2(y, x) - from) + Math.PI / 2) <= wrap;
  };
  const itself = (i, j) => new Error(`the belt runs into itself between ${pulleys[i].name} and ${pulleys[j].name}: move them apart or list the pulleys in the order in which the belt meets them`);
  const through = (p) => new Error(`the belt runs through ${p.name} at ${placeOf(p)}: move it, or list the pulleys in the order in which the belt meets them`);
  pulleys.forEach((p, i) => {
    lines.forEach((line, j) => {
      if (j === i || (j + 1) % count === i) return;
      const { far, way } = nearest(p.c, line);
      if (far < p.r + t / 2 - NEAR) throw through(p);
      if (far < p.r + 1.5 * t - NEAR && bentTo(i, way)) throw itself(i, j);
    });
    pulleys.slice(0, i).forEach((q, j) => {
      const [way, far] = [minus(q.c, p.c), apart(p.c, q.c)];
      const [here, there] = [bentTo(i, way), bentTo(j, way.map((v) => -v))];
      if (here && far < p.r + q.r + t - NEAR) throw through(q);
      if (there && far < p.r + q.r + t - NEAR) throw through(p);
      if (here && there && far < p.r + q.r + 2 * t - NEAR) throw itself(j, i);
    });
  });
  lines.forEach((a, i) => lines.slice(0, i).forEach((b, j) => {
    const beside = i - j === 1 || i - j === count - 1;
    const near = !beside && (a.some((p) => nearest(p, b).far < t - NEAR) || b.some((p) => nearest(p, a).far < t - NEAR));
    if (near || meets(a, b)) throw itself(j, i);
  }));
}

// The tight belt round these pulleys as { line }, or what is in its way as { wrong }: null when it can't even be tight.
function beltRound(pulleys, t) {
  const lines = [1, -1].map((sense) => lineRound(pulleys, t, sense)).filter((line) => line.tight).sort((a, b) => a.length - b.length);
  let wrong = null;
  for (const line of lines) {
    try {
      checkClear(pulleys, t, line);
      return { line };
    } catch (err) {
      wrong ??= err;
    }
  }
  return { wrong };
}

// Why there is no belt, by the one pulley without which, or on the other side of which, there would be.
function whyNone(pulleys, t, wrong) {
  const works = (list) => list.length > 1 && list.some((p) => !p.outside) && Boolean(beltRound(list, t).line);
  const flipped = (i) => pulleys.with(i, { ...pulleys[i], outside: !pulleys[i].outside });
  const off = pulleys.map((_, i) => i).filter((i) => works(pulleys.filter((_, n) => n !== i)));
  const turned = off.find((i) => works(flipped(i)));
  if (turned === undefined && (wrong || off.length !== 1)) return wrong ?? new Error('the belt cannot run tight round these pulleys in this order: list them in the order in which the belt meets them');
  const p = pulleys[turned ?? off[0]];
  const swap = turned === undefined ? '' : `, ${p.outside ? 'leave out its "side"' : 'give it "side":"outside"'}`;
  return new Error(`the belt does not touch ${p.name} at ${placeOf(p)} when it runs tight round the others: move it${swap} or change its place in the order`);
}

function solve(shape, num) {
  const { pulleys, t } = pulleysOf(shape, num);
  checkRoom(pulleys, t);
  const { line, wrong } = beltRound(pulleys, t);
  if (!line) throw whyNone(pulleys, t, wrong);
  return { pulleys, t, line };
}

/**
 * The two edges of a belt, `outer` and `inner`, each as { start, sides } with sides { to, via }: an arc through `via`, or
 * straight without one. `length` is measured along the middle of its thickness and `inside` along its inner face.
 * Throws in plain words when no belt can run round these pulleys.
 */
export function beltOutline(shape, num) {
  const { pulleys, t, line: { sense, spans, bends, length } } = solve(shape, num);
  const edge = (more) => {
    const ks = bends.map(({ k }) => k + sense * more);
    const start = pointOn(pulleys[0], ks[0], spans[0].way);
    let here = start;
    const sides = [];
    const go = (to, via) => {
      if (apart(here, to) < 1e-5) return;
      sides.push({ to, via });
      here = to;
    };
    for (let n = 1; n <= pulleys.length; n++) {
      const i = n % pulleys.length;
      const { k, from, wrap } = bends[i];
      go(pointOn(pulleys[i], ks[i], from));
      go(i ? pointOn(pulleys[i], ks[i], spans[i].way) : start, pointOn(pulleys[i], ks[i], from + (Math.sign(k) * wrap) / 2));
    }
    return { start, sides };
  };
  return { outer: edge(t / 2), inner: edge(-t / 2), length, inside: length - Math.PI * t };
}

/** The corners [low, high] of the box around a belt, before its "c" and "angle". */
export function beltBox(shape, num) {
  const { pulleys, t } = pulleysOf(shape, num);
  const round = pulleys.filter((p) => !p.outside);
  return [-1, 1].map((sign) => [0, 1].map((k) => sign * Math.max(...round.map(({ c, r }) => sign * c[k] + r + t))));
}

/** The pulleys of a belt as { c, r, outside }, before its "c" and "angle". Throws when no belt can run round them. */
export const pulleysOn = (shape, num) => solve(shape, num).pulleys;

/** Every belt that a shape adds, also one joined to another shape. */
export const beltsIn = (s) => (!s || typeof s !== 'object' ? [] : [...(s.kind === 'belt' ? [s] : []), ...[s.also ?? []].flat().flatMap(beltsIn)]);

/** The length of every belt among these steps, for the build report: belts are bought by it. */
export function beltLengths(features, num) {
  return features.filter((f) => f.type === 'extrude' && (f.op ?? 'add') === 'add').flatMap((f) => beltsIn(f.shape).map((s) => {
    const { length, inside } = beltOutline(s, num);
    return { id: f.id, length, inside };
  }));
}
