// Tells from triangles alone how two bodies lie to each other. It answers only what is sure for the
// exact shapes too, whatever they look like, and otherwise leaves it open.

export const OFF = 0.05; // mm a mesh may be off its shape
const CLEAR = 4 * OFF; // narrower gaps and slivers than this may come from the meshes
const SLOPE = 0.35; // a line that meets a face flatter than this does not tell well where
const LONG = (2.1 * OFF) / SLOPE; // a line between two such faces may only seem to run shorter stretches
const STEPS = 12; // the lines start about so far apart, as a part of the size of the body they look for
const MOST = 600; // lines to try

const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const along = (a, d, k) => [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => {
  const long = Math.hypot(...a);
  return long > 1e-12 ? a.map((v) => v / long) : null;
};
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

const boxesApart = (a, b, gap) => [0, 1, 2].some((k) => a[0][k] > b[1][k] + gap || b[0][k] > a[1][k] + gap);

/** The triangles of a closed body, all facing outwards. */
export function meshed(triangles) {
  const volume = triangles.reduce((sum, [a, b, c]) => sum + dot(a, cross(b, c)), 0);
  const list = volume < 0 ? triangles.map(([a, b, c]) => [a, c, b]) : triangles;
  return { triangles: list, box: boxOf(list) };
}

// Whether a plane between two triangles keeps them `gap` apart.
function trianglesApart(s, t, gap) {
  const sides = ([a, b, c]) => [minus(b, a), minus(c, b), minus(a, c)];
  const [e, f] = [sides(s), sides(t)];
  const parts = (way) => {
    const n = unit(way);
    if (!n) return false;
    const [p, q] = [s, t].map((abc) => abc.map((v) => dot(v, n)));
    return Math.min(...p) - Math.max(...q) >= gap || Math.min(...q) - Math.max(...p) >= gap;
  };
  return parts(cross(e[0], e[1])) || parts(cross(f[0], f[1])) || e.some((a) => f.some((b) => parts(cross(a, b))));
}

// Whether all triangles of one list are `gap` away from all of the other. Halves the lists until their boxes tell.
function listsApart(as, bs, gap) {
  const [p, q] = [boxOf(as), boxOf(bs)];
  if (boxesApart(p, q, gap)) return true;
  if (as.length === 1 && bs.length === 1) return trianglesApart(as[0], bs[0], gap);
  if (as.length < bs.length) return listsApart(bs, as, gap);
  const sides = minus(p[1], p[0]);
  const k = sides.indexOf(Math.max(...sides));
  const sorted = as.toSorted((a, b) => a[0][k] + a[1][k] + a[2][k] - b[0][k] - b[1][k] - b[2][k]);
  const half = sorted.length >> 1;
  return listsApart(sorted.slice(0, half), bs, gap) && listsApart(sorted.slice(half), bs, gap);
}

/** Whether the surfaces of two bodies surely do not meet, and `a` does not go around `b`. */
export function surfacesApart(a, b) {
  const goesAround = [0, 1, 2].every((k) => a.box[0][k] < b.box[0][k] && b.box[1][k] < a.box[1][k]);
  return !goesAround && listsApart(a.triangles, b.triangles, CLEAR);
}

// Where a line runs inside a body, as [from, to] stretches, or null when the mesh does not tell well.
function stretches({ triangles, box }, from, way) {
  let [near, far] = [-Infinity, Infinity];
  for (let k = 0; k < 3; k++) {
    if (Math.abs(way[k]) < 1e-12) {
      if (from[k] < box[0][k] || from[k] > box[1][k]) return [];
    } else {
      const [p, q] = [(box[0][k] - from[k]) / way[k], (box[1][k] - from[k]) / way[k]];
      near = Math.max(near, Math.min(p, q));
      far = Math.min(far, Math.max(p, q));
    }
  }
  if (near > far + 1e-9) return [];
  const hits = [];
  const [ox, oy, oz] = from;
  const [dx, dy, dz] = way;
  for (const [a, b, c] of triangles) {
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
  hits.sort((x, y) => x[0] - y[0]);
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
function goesThrough({ solid, outer, walls, gone, only, kept }, from, way) {
  const mine = stretches(solid, from, way);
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

/**
 * Whether a body surely goes through a wall: a few lines side by side, all in its material, run from
 * the space inside through the wall to the outside. `false` only says that no such lines were found.
 * All are meshed(): `solid`, the `outer` body and its `walls`. The solid loses what is in `gone` and
 * keeps only what is in all of `only`; the walls do not count in `kept`.
 */
export function surelyThrough(look) {
  const { solid, outer } = look;
  const step = Math.max(...minus(solid.box[1], solid.box[0])) / STEPS;
  const spots = [...spotsOn(outer.triangles, solid.box, step)];
  const middle = solid.box[0].map((v, k) => (v + solid.box[1][k]) / 2);
  const every = Math.max(1, spots.length / MOST);
  for (let i = 0; i < spots.length; i += every) {
    const { at, out } = spots[Math.floor(i)];
    for (const way of [out, unit(minus(at, middle))]) {
      if (!way || !goesThrough(look, at, way)) continue;
      const side = unit(cross(way, Math.abs(way[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
      const up = cross(way, side);
      // A sliver between two meshes is long but thin.
      if ([[side, 1], [side, -1], [up, 1], [up, -1]].every(([d, k]) => goesThrough(look, along(at, d, k * CLEAR), way))) return true;
    }
  }
  return false;
}
