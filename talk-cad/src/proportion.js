// Measures how wide a part is against its length, from the pixels of a picture that looks straight at it.
// Knows nothing about what the part is, and says nothing rather than something doubtful.

const EDGE = 0.015; // of the shorter side of the picture: the strip along its border that has to show the background
const TINT = 12; // of 255; a colour further from the background's than this is not a shadow on it
const LIGHTER = 0.06; // than the background; more is not the background
const MOST_TINT = 16; // the same two for the strip itself; a background that differs more is not even
const MOST_LIGHT = 0.2;
const ROOM = 1.5; // times what the strip shows, as the background can differ a little more elsewhere
const DEEP = 0.5; // of the background's brightness; darker is taken for the part, not for a shadow
const MOSTLY = 0.2; // of the part may differ less from the background than the rest, as its darker sides do
const LEAST = 100; // pixels across; in a smaller part one pixel is over 1 percent
const SPECK = 0.05; // of the part; anything larger beside it could belong to it, or be the part
const FULL = 0.98; // of the convex outline; less has a dent all along a side, or something is joined to it
const MIDDLE = 0.6; // of a side, to stay clear of rounded corners
const STRAIGHT = 0.006; // how far the middle of a side may bulge, as a share of the shorter side
const ROUND = 0.05; // from here on it is a curve; in between it can be the bend of a box seen at a slant
const TAPER = 0.025; // difference in length of opposite sides; more is a slant that makes the part over 1 percent too short
const SKEW = 0.025; // the same for sides that should be square to each other

const at = (sorted, share) => sorted[Math.floor((sorted.length - 1) * share)];

/** The colour of the border and how much it differs along it, or null when it is not even. */
function backgroundOf(data, width, height) {
  const strip = Math.max(2, Math.round(Math.min(width, height) * EDGE));
  const found = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (y >= strip && y < height - strip && x === strip) x = Math.max(x, width - strip);
      found.push((y * width + x) * 4);
    }
  }
  const colour = [0, 1, 2].map((c) => at(Uint8Array.from(found, (i) => data[i + c]).sort(), 0.5));
  const square = colour.reduce((sum, v) => sum + v * v, 0);
  if (!square) return null;
  const compare = comparer(data, colour, square);
  const seen = found.map(compare);
  const tint = at(Float32Array.from(seen, (s) => s.tint).sort(), 0.98);
  const light = at(Float32Array.from(seen, (s) => Math.abs(s.light - 1)).sort(), 0.98);
  if (tint > MOST_TINT || light > MOST_LIGHT) return null;
  return { compare, tint: Math.max(TINT, tint * ROOM), light: Math.max(LIGHTER, light * ROOM) };
}

// How bright a pixel is against the background, and how far its colour is from the background's at that brightness.
const comparer = (data, [r, g, b], square) => (i) => {
  const light = (data[i] * r + data[i + 1] * g + data[i + 2] * b) / square;
  return { light, tint: Math.hypot(data[i] - light * r, data[i + 1] - light * g, data[i + 2] - light * b) };
};

/** Leaves out hairs and single pixels: each pixel becomes what most of the 5 by 5 around it are. */
function smooth(mask, width, height) {
  const across = new Uint8Array(mask.length);
  const out = new Uint8Array(mask.length);
  const add = (from, to, i, step) => (to[i] = from[i - 2 * step] + from[i - step] + from[i] + from[i + step] + from[i + 2 * step]);
  for (let y = 0; y < height; y++) for (let x = 2; x < width - 2; x++) add(mask, across, y * width + x, 1);
  for (let y = 2; y < height - 2; y++) for (let x = 2; x < width - 2; x++) out[y * width + x] = add(across, out, y * width + x, width) > 12 ? 1 : 0;
  return out;
}

/** The largest patch: its pixels, the size of the next one, and where it starts and ends in each row and column. */
function largest(mask, width, height) {
  const left = mask.slice();
  const queue = new Int32Array(mask.length);
  let pixels = queue.slice(0, 0);
  let next = 0;
  for (let start = 0; start < left.length; start++) {
    if (!left[start]) continue;
    let size = 0;
    const visit = (i) => { left[i] = 0; queue[size++] = i; };
    visit(start);
    for (let k = 0; k < size; k++) {
      const i = queue[k]; // never along the border, which smooth() leaves empty
      if (left[i - 1]) visit(i - 1);
      if (left[i + 1]) visit(i + 1);
      if (left[i - width]) visit(i - width);
      if (left[i + width]) visit(i + width);
    }
    next = Math.max(next, Math.min(size, pixels.length));
    if (size > pixels.length) pixels = queue.slice(0, size);
  }
  if (!pixels.length) return null;
  const [columns, rows] = [width, height].map((n) => Array.from({ length: n }, () => [Infinity, -Infinity]));
  const widen = (span, v) => { if (v < span[0]) span[0] = v; if (v > span[1]) span[1] = v; };
  for (const i of pixels) {
    const x = i % width;
    const y = (i - x) / width;
    widen(rows[y], x);
    widen(columns[x], y);
  }
  return { pixels, next, rows, columns };
}

const ends = (spans) => [spans.findIndex(([a]) => a < Infinity), spans.findLastIndex(([a]) => a < Infinity)];
const boxOf = ({ rows, columns }) => [ends(columns), ends(rows)];

/** The convex outline around the corners of the pixels, in order. */
function hullOf(rows) {
  const points = rows.flatMap(([a, b], y) => (a > b ? [] : [[a, y], [a, y + 1], [b + 1, y], [b + 1, y + 1]])).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const half = (list) => {
    const out = [];
    for (const p of list) {
      while (out.length > 1 && turn(out.at(-2), out.at(-1), p) <= 0) out.pop();
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(points), ...half(points.reverse())];
}
const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const areaOf = (hull) => hull.reduce((sum, p, i) => sum + turn([0, 0], p, hull[(i + 1) % hull.length]), 0) / 2;

/** The outline laid along the smallest rectangle around it, with the middle of that at 0, 0. */
function laidStraight(hull) {
  let best = null;
  hull.forEach((p, i) => {
    const q = hull[(i + 1) % hull.length];
    const long = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const [c, s] = [(q[0] - p[0]) / long, (q[1] - p[1]) / long];
    const turned = hull.map(([x, y]) => [x * c + y * s, y * c - x * s]);
    const [low, high] = [Math.min, Math.max].map((most) => [0, 1].map((k) => most(...turned.map((t) => t[k]))));
    const size = [high[0] - low[0], high[1] - low[1]];
    if (!best || size[0] * size[1] < best.size[0] * best.size[1]) best = { size, points: turned.map((t) => t.map((v, k) => v - (low[k] + high[k]) / 2)) };
  });
  return best;
}

/** How far out the outline is at `u` along a side. `k` is the direction the side faces, `sign` which of the two. */
function reach(points, k, sign, u) {
  let far = -Infinity;
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    const [a, b] = [p[1 - k], q[1 - k]];
    if (a !== b && u >= Math.min(a, b) && u <= Math.max(a, b)) far = Math.max(far, sign * (p[k] + ((q[k] - p[k]) * (u - a)) / (b - a)));
  });
  return far;
}

/** One side by its middle part: where its line runs, how it slopes and how far it bulges out of that line. */
function sideOf({ points, size }, k, sign) {
  const half = (size[1 - k] * MIDDLE) / 2;
  const [from, to] = [reach(points, k, sign, -half), reach(points, k, sign, half)];
  const bulge = Math.max(...Array.from({ length: 19 }, (_, i) => (i + 1) / 20).map((f) => reach(points, k, sign, (2 * f - 1) * half) - from - (to - from) * f));
  return { middle: (from + to) / 2, slope: (to - from) / (2 * half), bulge };
}

/** The distance between two opposite sides, or null when they show that the part is seen at a slant. */
function across(laid, k) {
  const [one, other] = [1, -1].map((sign) => sideOf(laid, k, sign));
  const short = Math.min(...laid.size);
  const straight = [one, other].map(({ bulge }) => bulge <= Math.max(1.5, short * STRAIGHT));
  if (Math.abs(one.slope + other.slope) * laid.size[1 - k] > TAPER * laid.size[k]) return null;
  if (straight[0] && straight[1]) return { length: one.middle + other.middle, lean: (one.slope - other.slope) / 2, straight: true };
  if ([one, other].some(({ bulge }, i) => !straight[i] && bulge < short * ROUND)) return null;
  return { length: laid.size[k], straight: false };
}

/**
 * The short side over the long side of the part's outline, from the RGBA pixels of a picture cut to the part.
 * `sure` when four straight sides show that the picture looks straight at it. With a round outline that can't be
 * told, as a disc seen at a slant is an ellipse too. Null when the outline is not safe to measure.
 */
export function proportion(data, width, height) {
  if (Math.min(width, height) < LEAST) return null;
  const background = backgroundOf(data, width, height);
  if (!background) return null;
  const loose = new Uint8Array(width * height); // all that differs, with the shadows
  const mask = new Uint8Array(width * height);
  const tint = new Float32Array(width * height);
  const light = new Float32Array(width * height);
  const mark = (least) => {
    for (let i = 0; i < mask.length; i++) mask[i] = tint[i] > least.tint || light[i] > 1 + least.light || light[i] < DEEP ? 1 : 0;
    return largest(smooth(mask, width, height), width, height);
  };
  for (let i = 0; i < mask.length; i++) ({ tint: tint[i], light: light[i] } = background.compare(i * 4));
  const first = mark(background);
  if (!first) return null;
  for (let i = 0; i < mask.length; i++) loose[i] = mask[i] || light[i] < 1 - background.light ? 1 : 0;

  // The edge is halfway between the background and the part, which also leaves out the tint of a shadow.
  const halfOf = (values, from) => (at(Float32Array.from(first.pixels, (i) => values[i]).sort(), MOSTLY) - from) / 2;
  const part = mark({ tint: Math.max(background.tint, halfOf(tint, 0)), light: Math.max(background.light, halfOf(light, 1)) });
  if (!part || part.next > part.pixels.length * SPECK) return null;
  const box = boxOf(part);
  if (box.some(([from, to], k) => from <= 2 || to >= [width, height][k] - 3)) return null; // smooth() leaves two pixels along the border empty

  // A shadow falls to one side. What still differs on two opposite sides can be the rest of the part.
  const around = boxOf(largest(smooth(loose, width, height), width, height));
  if (box.some(([from, to], k) => Math.min(from - around[k][0], around[k][1] - to) > (to - from) * 0.01)) return null;

  const hull = hullOf(part.rows);
  const filled = [part.rows, part.columns].map((spans) => spans.reduce((sum, [a, b]) => sum + Math.max(0, b - a + 1), 0));
  if (Math.min(...filled) < areaOf(hull) * FULL) return null;
  const laid = laidStraight(hull);
  if (Math.min(...laid.size) < LEAST) return null;
  const sides = [across(laid, 0), across(laid, 1)];
  if (sides.includes(null)) return null;
  const sure = sides.every((s) => s.straight);
  if (sure && Math.abs(sides[0].lean + sides[1].lean) > SKEW) return null;
  const [a, b] = sides.map((s) => s.length);
  return { ratio: Math.min(a, b) / Math.max(a, b), sure };
}
