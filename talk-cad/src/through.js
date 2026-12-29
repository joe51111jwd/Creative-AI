// Tells from triangles alone how two bodies lie to each other. It answers only what is sure for the
// exact shapes too, whatever they look like, and otherwise leaves it open.

export const OFF = 0.05; // mm a mesh may be off its shape
const CLEAR = 4 * OFF; // narrower gaps and slivers than this may come from the meshes
const SLOPE = 0.35; // a line that meets a face flatter than this does not tell well where
const LONG = (2.1 * OFF) / SLOPE; // a line between two such faces may only seem to run shorter stretches
const STEPS = 12; // the lines start about so far apart, as a part of the size of the body they look for
const MOST = 600; // lines to try
const FEW = 8; // triangles that are looked at one by one
const PAD = 1e-3; // mm around a box of triangles, far more than a line that just touches one can be off
const FLAT = 1e-6; // mm that points of one plane may be off it
const LOOKS = 2e7; // points times planes: past this the exact shapes tell as soon
const PLACES = 40; // of those where two surfaces cross, so many are looked at
const AROUND = 0.4137; // mm around a place where surfaces may meet, odd so that its sides hardly lie in a face
const STRIDES = 60; // a line along the material of a body is followed for so many steps each way

const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const along = (a, d, k) => [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => {
  const long = Math.hypot(...a);
  return long > 1e-12 ? a.map((v) => v / long) : null;
};
// Lines to look along from a point, off the ways that faces often lie.
const WAYS = [[0.36, 0.48, 0.8], [0.81, -0.33, 0.48], [-0.47, 0.79, 0.39], [0.13, 0.21, -0.97], [0.97, 0.17, 0.11], [-0.19, -0.96, 0.2]].map(unit);
const normalOf = ([a, b, c]) => cross(minus(b, a), minus(c, a));

function boxOf(triangles) {
  const box = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (const abc of triangles) {
    for (const p of abc) {
      for (let k = 0; k < 3; k++) {
        if (p[k] < box[0][k]) box[0][k] = p[k];
        if (p[k] > box[1][k]) box[1][k] = p[k];
      }
    }
  }
  return box;
}

function boxesApart([low, high], [from, to], gap) {
  for (let k = 0; k < 3; k++) if (low[k] > to[k] + gap || from[k] > high[k] + gap) return true;
  return false;
}

const goesAround = (a, b) => [0, 1, 2].every((k) => a[0][k] < b[0][k] && b[1][k] < a[1][k]);
const size = ([low, high]) => Math.hypot(...minus(high, low));

/** The triangles of a closed body, all facing outwards. */
export function meshed(triangles) {
  const volume = triangles.reduce((sum, [a, b, c]) => sum + dot(a, cross(b, c)), 0);
  const list = volume < 0 ? triangles.map(([a, b, c]) => [a, c, b]) : triangles;
  return { triangles: list, box: boxOf(list) };
}

// Whether a plane square to [x, y, z] keeps two triangles `gap` apart.
function partedAlong(s, t, x, y, z, gap) {
  const long = Math.sqrt(x * x + y * y + z * z);
  if (!(long > 1e-12)) return false;
  const [[a, b, c], [d, e, f]] = [s, t];
  const [a1, b1, c1] = [a[0] * x + a[1] * y + a[2] * z, b[0] * x + b[1] * y + b[2] * z, c[0] * x + c[1] * y + c[2] * z];
  const [d1, e1, f1] = [d[0] * x + d[1] * y + d[2] * z, e[0] * x + e[1] * y + e[2] * z, f[0] * x + f[1] * y + f[2] * z];
  const least = gap * long;
  return Math.min(a1, b1, c1) - Math.max(d1, e1, f1) >= least || Math.min(d1, e1, f1) - Math.max(a1, b1, c1) >= least;
}

// Whether a plane between two triangles keeps them `gap` apart. Asked for each two that lie close, so the ways
// that mostly tell come first and the others are only worked out when those don't.
function trianglesApart(s, t, gap) {
  const parts = (way) => partedAlong(s, t, way[0], way[1], way[2], gap);
  const [n, m] = [normalOf(s), normalOf(t)];
  if (parts(n) || parts(m)) return true;
  const sides = ([a, b, c]) => [minus(b, a), minus(c, b), minus(a, c)];
  const [e, f] = [sides(s), sides(t)];
  return e.some((a) => f.some((b) => parts(cross(a, b))))
    || e.some((a) => parts(cross(a, n))) || f.some((b) => parts(cross(b, m))); // past an edge, in the plane of its own triangle
}

// The triangles on either side of the middle of a list, along its longest side.
function halves(triangles) {
  const box = boxOf(triangles);
  const sides = minus(box[1], box[0]);
  const k = sides.indexOf(Math.max(...sides));
  const sorted = triangles.toSorted((a, b) => a[0][k] + a[1][k] + a[2][k] - b[0][k] - b[1][k] - b[2][k]);
  const half = sorted.length >> 1;
  return [sorted.slice(0, half), sorted.slice(half)];
}

// Whether all triangles of one list are `gap` away from all of the other. Halves the lists until their boxes tell.
function listsApart(as, bs, gap) {
  const [p, q] = [boxOf(as), boxOf(bs)];
  if (boxesApart(p, q, gap)) return true;
  if (as.length === 1 && bs.length === 1) return trianglesApart(as[0], bs[0], gap);
  if (as.length < bs.length) return listsApart(bs, as, gap);
  return halves(as).every((half) => listsApart(half, bs, gap));
}

/** Whether the surfaces of two bodies surely do not meet, and `a` does not go around `b`. */
export function surfacesApart(a, b) {
  return !goesAround(a.box, b.box) && listsApart(a.triangles, b.triangles, CLEAR);
}

/** Whether body `a` goes around `b` with its surface surely `gap` away from that of `b`. Both are meshed(). */
export function goesAroundClear(a, b, gap) {
  return goesAround(a.box, b.box) && treesClear(treeFor(a), treeFor(b), gap);
}

function treesClear(s, t, gap) {
  if (boxesApart(s.box, t.box, gap)) return true;
  if (s.halves && (!t.halves || size(s.box) >= size(t.box))) return s.halves.every((half) => treesClear(half, t, gap));
  if (t.halves) return t.halves.every((half) => treesClear(s, half, gap));
  const [boxes, others] = [s, t].map(boxesIn);
  return s.triangles.every((one, i) => boxesApart(boxes[i], t.box, gap)
    || t.triangles.every((two, j) => boxesApart(boxes[i], others[j], gap) || trianglesClear(one, two, gap)));
}

// The same as trianglesApart(), but it also tells for two that are nearest at their corners, where no plane along
// their sides does. Two that do not cross are nearest at a corner of one of them or between two of their edges.
function trianglesClear(s, t, gap) {
  if (trianglesApart(s, t, gap)) return true;
  if (!trianglesApart(s, t, FLAT)) return false;
  return s.every((p) => toTriangle(p, t) >= gap) && t.every((p) => toTriangle(p, s) >= gap)
    && s.every((a, i) => t.every((b, j) => betweenLines(a, s[(i + 1) % 3], b, t[(j + 1) % 3]) >= gap));
}

// How far two lines cross each other, each from one point to another, or Infinity when they are nearest at an end.
function betweenLines(a, b, c, d) {
  const [u, v, w] = [minus(b, a), minus(d, c), minus(a, c)];
  const [uu, uv, vv, uw, vw] = [dot(u, u), dot(u, v), dot(v, v), dot(u, w), dot(v, w)];
  const det = uu * vv - uv * uv;
  if (!(det > 1e-12 * uu * vv)) return Infinity;
  const [i, j] = [(uv * vw - vv * uw) / det, (uu * vw - uv * uw) / det];
  if (i < 0 || i > 1 || j < 0 || j > 1) return Infinity;
  return Math.hypot(...minus(along(a, u, i), along(c, v, j)));
}

const joined = (a, b) => [a[0].map((v, k) => Math.min(v, b[0][k])), a[1].map((v, k) => Math.max(v, b[1][k]))];

// The boxes with this one added, and all that it touches made one with it.
function withBox(boxes, box) {
  const touched = boxes.find((other) => !boxesApart(other, box, 0));
  return touched ? withBox(boxes.filter((other) => other !== touched), joined(touched, box)) : [...boxes, box];
}

/**
 * Boxes outside which the surfaces of two bodies surely do not meet, none of them touching another.
 * Null as soon as one of them has more than `most` mm3.
 */
export function meetingPlaces(a, b, most) {
  let places = [];
  const left = [[treeFor(a), treeFor(b)]];
  while (left.length) {
    const [s, t] = left.pop();
    if (boxesApart(s.box, t.box, CLEAR)) continue;
    if (s.halves && (!t.halves || size(s.box) >= size(t.box))) {
      left.push(...s.halves.map((half) => [half, t]));
      continue;
    }
    if (t.halves) {
      left.push(...t.halves.map((half) => [s, half]));
      continue;
    }
    const [boxes, others] = [s, t].map(boxesIn);
    for (const [i, one] of s.triangles.entries()) {
      for (const [j, two] of t.triangles.entries()) {
        const [p, q] = [boxes[i], others[j]];
        if (boxesApart(p, q, CLEAR) || trianglesApart(one, two, CLEAR)) continue;
        const place = [p[0].map((v, k) => Math.max(v, q[0][k]) - AROUND), p[1].map((v, k) => Math.min(v, q[1][k]) + AROUND)];
        if (places.some((box) => goesAround(box, place))) continue;
        places = withBox(places, place);
        if (places.some((box) => minus(box[1], box[0]).reduce((all, v) => all * v, 1) > most)) return null;
      }
    }
  }
  return places;
}

/** Whether a point lies in a body, or null when the mesh does not tell for sure. */
export function holdsPoint(body, p) {
  for (const way of WAYS) {
    const found = stretches(body, p, way);
    if (found && found.flat().every((at) => Math.abs(at) > LONG)) return within(found, 0);
  }
  return null;
}

// The part of a triangle where dot(p, out) is at most `end`, as its corners.
function clipped(abc, { out, end }) {
  return abc.flatMap((p, i) => {
    const q = abc[(i + 1) % 3];
    const [a, b] = [dot(p, out) - end, dot(q, out) - end];
    return [...(a <= 0 ? [p] : []), ...(a * b < 0 ? [along(p, minus(q, p), a / (a - b))] : [])];
  });
}

const flipped = ({ out, end }) => ({ out: out.map((v) => -v), end: -end });
const sameWay = (a, b) => dot(a.out, b.out) > 1 - 1e-9;
const isBehind = (points, { out, end }) => points.every((p) => dot(p, out) <= end);

// Works something out once for each list of triangles.
function kept(make) {
  const known = new WeakMap();
  return ({ triangles }) => {
    if (!known.has(triangles)) known.set(triangles, make(triangles));
    return known.get(triangles);
  };
}
const pointsOf = kept((triangles) => [...new Set(triangles.flat())]);

// Of the planes that face the same way only the farthest: no other has the whole body behind it.
function farthest(planes) {
  const found = new Map();
  for (const plane of planes) {
    const key = plane.out.map((v) => Math.round(v * 1e8) + 0).join();
    if (!(found.get(key)?.end >= plane.end)) found.set(key, plane);
  }
  return [...found.values()];
}

// The planes around a tool that fills all between them, or null when it has a hollow or is too detailed to tell.
const sidesOf = kept((triangles) => {
  const points = pointsOf({ triangles });
  if (triangles.length * points.length > LOOKS) return null;
  const sides = triangles.flatMap((abc) => {
    const out = unit(normalOf(abc));
    return out ? [{ out, end: dot(abc[0], out) }] : [];
  });
  return sides.every(({ out, end }) => isBehind(points, { out, end: end + FLAT })) ? farthest(sides) : null;
});

// Whether all of a body on the inner side of a flat side of a tool lies well within the other sides. `spend` counts the looks.
function takesAll(body, flat, others, spend) {
  const edge = { ...flat, end: flat.end + OFF };
  const fits = (p) => spend(others.length) && others.every(({ out, end }) => dot(p, out) <= end - CLEAR);
  const points = pointsOf(body);
  if (!spend(points.length)) return false;
  const taken = points.filter((p) => dot(p, edge.out) <= edge.end);
  if (!taken.length || !taken.every(fits)) return false; // it takes nothing away, or not all
  return spend(body.triangles.length) && body.triangles.every((abc) => {
    const inner = abc.filter((p) => dot(p, edge.out) <= edge.end).length;
    return inner === 0 || inner === 3 || clipped(abc, edge).every(fits);
  });
}

// Tells whether there are looks left, after taking some.
function allowance() {
  let left = LOOKS;
  return (looks) => (left -= looks) >= 0;
}

/**
 * Whether a flat face of one of two bodies may have them on either side, as far as the middles of their flat faces tell.
 * It takes no mesh. `a` and `b` are the planes of those faces, each with its middle as `at`.
 */
export function mayFace(a, b) {
  const [p, q] = [a, b].map((flats) => flats.map(({ at }) => at));
  return [[a, p, q], [b, q, p]].some(([flats, own, others]) => farthest(flats).some(({ out, end }) => {
    const beyond = flipped({ out, end });
    return isBehind(others, { ...beyond, end: beyond.end + FLAT }) && isBehind(own, { out, end: end + FLAT });
  }));
}

/**
 * The planes that surely have all that is left of a body behind them, each as the way it faces and how far
 * out it lies. Every tool is a meshed() body with its own `flats`, such planes too: `gone` are cut off the body,
 * and it keeps only what is in all of `only`. Where it would take long to tell, planes are left out.
 */
export function planesAround(body, { gone = [], only = [] }) {
  const spend = allowance();
  const whole = only.flatMap((tool) => farthest(tool.flats).filter(({ out, end }) => (
    spend(pointsOf(tool).length) && isBehind(pointsOf(tool), { out, end: end + FLAT })
  )));
  const cutOff = gone.flatMap((tool) => {
    const sides = tool.flats.length ? sidesOf(tool) : null;
    if (!sides) return [];
    return farthest(tool.flats).filter((flat) => takesAll(body, flat, sides.filter((side) => !sameWay(side, flat)), spend)).map(flipped);
  });
  return [...whole, ...cutOff];
}

/**
 * Whether one of the planes around what is left of two bodies surely has them on either side. They may touch there.
 * `false` also when it would take long to tell.
 */
export function planeBetween(a, b) {
  const spend = allowance();
  return [[a, b], [b, a]].some(([one, { body, planes }]) => {
    if (!one.planes.length) return false;
    const points = pointsOf(body);
    // Only a plane that cuts through the mesh changes how far that reaches.
    const cuts = planes.map(({ out, end }) => ({ out, end: end + OFF })).filter((cut) => spend(points.length) && !isBehind(points, cut));
    return one.planes.some((plane) => {
      const { out, end } = flipped(plane);
      if (planes.some((other) => sameWay(other, { out }) && other.end <= end + FLAT)) return true;
      const far = { out, end: end + FLAT - OFF };
      if (!spend(points.length)) return false;
      if (isBehind(points, far)) return true;
      return cuts.some((cut) => spend(points.length + body.triangles.length)
        && points.every((p) => dot(p, out) <= far.end || dot(p, cut.out) > cut.end)
        && body.triangles.every((abc) => isBehind(clipped(abc, cut), far)));
    });
  });
}

// Whether a line runs through a box that is `pad` larger on every side.
function crosses([low, high], from, way, pad = 0) {
  let [near, far] = [-Infinity, Infinity];
  for (let k = 0; k < 3; k++) {
    if (Math.abs(way[k]) < 1e-12) {
      if (from[k] < low[k] - pad || from[k] > high[k] + pad) return false;
    } else {
      const [p, q] = [(low[k] - pad - from[k]) / way[k], (high[k] + pad - from[k]) / way[k]];
      near = Math.max(near, Math.min(p, q));
      far = Math.min(far, Math.max(p, q));
    }
  }
  return near <= far + 1e-9;
}

// Triangles in halves of halves, each with the box around it, so that a line meets few of them.
function treeOf(triangles) {
  const box = boxOf(triangles);
  if (triangles.length <= FEW) return { box, triangles };
  const sides = minus(box[1], box[0]);
  const k = sides.indexOf(Math.max(...sides));
  const sorted = triangles.toSorted((a, b) => a[0][k] + a[1][k] + a[2][k] - b[0][k] - b[1][k] - b[2][k]);
  const half = sorted.length >> 1;
  return { box, halves: [treeOf(sorted.slice(0, half)), treeOf(sorted.slice(half))] };
}

// The box of each triangle at an end of a tree, kept as many others are held against it.
const boxesIn = (end) => end.boxes ??= end.triangles.map((abc) => boxOf([abc]));

const trees = new WeakMap(); // body -> its tree, made when it is first needed

function treeFor(body) {
  if (!trees.has(body)) trees.set(body, treeOf(body.triangles));
  return trees.get(body);
}

// The triangles that a line may meet.
function alongLine(body, from, way) {
  const found = [];
  const left = [treeFor(body)];
  while (left.length) {
    const { box, triangles, halves } = left.pop();
    if (!crosses(box, from, way, PAD)) continue;
    if (halves) left.push(...halves);
    else found.push(...triangles);
  }
  return found;
}

// Where a line runs inside a body, as [from, to] stretches, or null when the mesh does not tell well.
function stretches(body, from, way) {
  if (!crosses(body.box, from, way)) return [];
  const hits = [];
  const [ox, oy, oz] = from;
  const [dx, dy, dz] = way;
  for (const [a, b, c] of alongLine(body, from, way)) {
    const [ex, ey, ez] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const [fx, fy, fz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const [px, py, pz] = [dy * fz - dz * fy, dz * fx - dx * fz, dx * fy - dy * fx];
    const det = ex * px + ey * py + ez * pz; // more than 0 where the line goes in
    if (Math.abs(det) < 1e-14) continue;
    const [sx, sy, sz] = [ox - a[0], oy - a[1], oz - a[2]];
    const u = (sx * px + sy * py + sz * pz) / det;
    if (u < -1e-7 || u > 1 + 1e-7) continue;
    const [qx, qy, qz] = [sy * ez - sz * ey, sz * ex - sx * ez, sx * ey - sy * ex];
    const v = (dx * qx + dy * qy + dz * qz) / det;
    if (v < -1e-7 || u + v > 1 + 1e-7) continue;
    if (u < 1e-7 || v < 1e-7 || u + v > 1 - 1e-7) return null; // on an edge, which two triangles share
    if (Math.abs(det) < SLOPE * Math.hypot(ey * fz - ez * fy, ez * fx - ex * fz, ex * fy - ey * fx)) return null;
    hits.push([(fx * qx + fy * qy + fz * qz) / det, Math.sign(det)]);
  }
  hits.sort((x, y) => x[0] - y[0] || y[1] - x[1]); // in before out
  const found = [];
  let depth = 0;
  for (const [at, turn] of hits) {
    if (depth === 0) found.push([at, at]);
    depth += turn;
    if (depth < 0) return null;
    found.at(-1)[1] = at;
  }
  return depth === 0 ? found : null;
}

const within = (list, at) => list.some(([from, to]) => from < at && at < to);

// Whether the material along a line goes from the space through the wall to the outside in one stretch.
// `mine` is where the line runs in the solid.
function goesThrough({ solid, outer, walls, gone, only, kept }, from, way, mine = stretches(solid, from, way)) {
  if (!mine?.length) return false;
  const others = [walls, outer, ...gone, ...only, ...kept].map((body) => stretches(body, from, way));
  if (others.includes(null)) return false;
  const [inWalls, inOuter, ...rest] = others;
  const cut = rest.slice(0, gone.length);
  const whole = rest.slice(gone.length, gone.length + only.length);
  const off = rest.slice(gone.length + only.length);
  const placeAt = (at) => {
    if (!within(mine, at) || cut.some((list) => within(list, at)) || !whole.every((list) => within(list, at))) return null;
    if (within(inWalls, at)) return off.some((list) => within(list, at)) ? null : 'wall';
    return within(inOuter, at) ? 'space' : 'outside';
  };
  const ends = [mine, ...others].flat(2).sort((a, b) => a - b);
  const runs = [];
  for (let i = 1; i < ends.length; i++) {
    const long = ends[i] - ends[i - 1];
    if (long < 1e-9) continue;
    const place = placeAt((ends[i] + ends[i - 1]) / 2);
    if (place && long < LONG && runs.at(-1)?.place !== place) continue; // two meshes of the same face
    if (runs.at(-1)?.place === place) runs.at(-1).long += long;
    else runs.push({ place, long });
  }
  return runs.some(({ place }, i) => {
    const three = runs.slice(i - 1, i + 2);
    return place === 'wall' && three.length === 3 && three.every(({ long }) => long >= LONG)
      && ['space', 'outside'].every((side) => three.some((run) => run.place === side));
  });
}

// Places on these triangles within a box, about `step` apart, each with the way its triangle faces.
function* spotsOn(triangles, box, step) {
  for (const whole of triangles) {
    const out = unit(normalOf(whole));
    const left = out ? [whole] : [];
    while (left.length) {
      const abc = left.pop();
      if (boxesApart(boxOf([abc]), box, 0)) continue;
      const long = abc.map((p, i) => Math.hypot(...minus(abc[(i + 1) % 3], p)));
      const i = long.indexOf(Math.max(...long));
      const [a, b, c] = [abc[i], abc[(i + 1) % 3], abc[(i + 2) % 3]];
      if (long[i] <= step) {
        yield { at: a.map((v, k) => (v + b[k] + c[k]) / 3), out };
        continue;
      }
      const mid = a.map((v, k) => (v + b[k]) / 2);
      left.push([a, mid, c], [mid, b, c]);
    }
  }
}

/** How far a point is from a triangle. */
export function toTriangle(p, [a, b, c]) {
  const [ab, ac, ap] = [minus(b, a), minus(c, a), minus(p, a)];
  const n = cross(ab, ac);
  const nn = dot(n, n);
  if (nn > 0) {
    const v = dot(cross(ap, ac), n) / nn;
    const w = dot(cross(ab, ap), n) / nn;
    if (v >= 0 && w >= 0 && v + w <= 1) return Math.abs(dot(ap, n)) / Math.sqrt(nn);
  }
  return Math.min(...[[a, b], [b, c], [c, a]].map(([from, to]) => {
    const [side, way] = [minus(to, from), minus(p, from)];
    const k = Math.min(1, Math.max(0, dot(way, side) / (dot(side, side) || 1)));
    return Math.hypot(...along(way, side, -k));
  }));
}

// How far a point is from the surface of a body.
function toSurface({ triangles }, p) {
  let least = Infinity;
  for (const abc of triangles) {
    const [a, b, c] = abc;
    let off = 0; // to the box of the triangle, squared
    for (let k = 0; k < 3; k++) {
      const d = Math.max(Math.min(a[k], b[k], c[k]) - p[k], p[k] - Math.max(a[k], b[k], c[k]), 0);
      off += d * d;
    }
    if (off < least * least) least = Math.min(least, toTriangle(p, abc));
  }
  return least;
}

// The middle of the line two triangles share, or null. It lies on no edge, unless the triangles only touch.
function crossing(s, t) {
  const ends = [];
  for (const [edges, [a, b, c]] of [[s, t], [t, s]]) {
    const n = cross(minus(b, a), minus(c, a));
    for (let i = 0; i < 3; i++) {
      const [from, to] = [edges[i], edges[(i + 1) % 3]];
      const [p, q] = [from, to].map((v) => dot(minus(v, a), n));
      if (p * q >= 0) continue;
      const at = along(from, minus(to, from), p / (p - q));
      if ([[a, b], [b, c], [c, a]].every(([u, v]) => dot(cross(minus(v, u), minus(at, u)), n) >= 0)) ends.push(at);
    }
  }
  return ends.length === 2 ? ends[0].map((v, k) => (v + ends[1][k]) / 2) : null;
}

// Where the surfaces of two lists of triangles cross: each place with the way both triangles face.
function* crossings(as, bs) {
  if (boxesApart(boxOf(as), boxOf(bs), 0)) return;
  if (as.length === 1 && bs.length === 1) {
    const [at, mine, its] = [crossing(as[0], bs[0]), unit(normalOf(as[0])), unit(normalOf(bs[0]))];
    if (at && mine && its) yield { at, mine, its };
    return;
  }
  const [list, first] = as.length < bs.length ? [bs, false] : [as, true];
  for (const half of halves(list)) yield* first ? crossings(half, bs) : crossings(as, half);
}

// The part of a line that surely runs in the material of a body, around a place that does. It keeps
// away from the surface, so it also tells for a thin body that the line leaves at a flat angle.
function inMaterial(solid, from, way) {
  const reach = (turn) => {
    let gone = 0;
    for (let i = 0; i < STRIDES; i++) {
      const free = toSurface(solid, along(from, way, turn * gone)) - 2 * CLEAR;
      if (free < OFF) break;
      gone += free;
    }
    return gone;
  };
  return [-reach(-1), reach(1)];
}

// Lines from where the surface of the solid crosses the outer one, halfway into its material and along it.
function* linesAlong({ solid, outer }) {
  const places = [...crossings(solid.triangles, outer.triangles)];
  const every = Math.max(1, places.length / PLACES);
  for (let i = 0; i < places.length; i += every) {
    const { at, mine, its } = places[Math.floor(i)];
    const way = unit(along(its, mine, -dot(its, mine)));
    const deep = way && stretches(solid, at, mine)?.find(([from, to]) => from < -CLEAR && Math.abs(to) < CLEAR);
    if (deep) yield { from: along(at, mine, (deep[0] + deep[1]) / 2), way };
  }
}

/**
 * Whether a body surely goes through a wall: a few lines side by side, all in its material, run from
 * the space inside through the wall to the outside. `false` only says that no such lines were found.
 * All are meshed(): `solid`, the `outer` body and its `walls`. The solid loses what is in `gone` and
 * keeps only what is in all of `only`; the walls do not count in `kept`.
 */
export function surelyThrough(look) {
  const { solid, outer } = look;
  // A sliver between two meshes is long but thin, so the lines next to this one have to tell the same.
  const beside = (from, way, mine) => {
    const side = unit(cross(way, Math.abs(way[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
    const up = cross(way, side);
    return [[side, 1], [side, -1], [up, 1], [up, -1]].every(([d, k]) => goesThrough(look, along(from, d, k * CLEAR), way, mine));
  };
  for (const { from, way } of linesAlong(look)) {
    const mine = [inMaterial(solid, from, way)];
    if (goesThrough(look, from, way, mine) && beside(from, way, mine)) return true;
  }
  const step = Math.max(...minus(solid.box[1], solid.box[0])) / STEPS;
  const spots = [...spotsOn(outer.triangles, solid.box, step)];
  const middle = solid.box[0].map((v, k) => (v + solid.box[1][k]) / 2);
  const every = Math.max(1, spots.length / MOST);
  for (let i = 0; i < spots.length; i += every) {
    const { at, out } = spots[Math.floor(i)];
    for (const way of [out, unit(minus(at, middle))]) {
      if (way && goesThrough(look, at, way) && beside(at, way)) return true;
    }
  }
  return false;
}
