// Tells from meshes alone that a skin made around a piece keeps its gap to it. It answers only where that is
// plain, and otherwise leaves it to the exact shapes, which take seconds to measure between free surfaces.
//
// The skin is the piece moved out by the gap, so it comes too near in three ways only: the piece curves inwards
// tighter than the gap, another part of the piece faces the skin from the other side, or a corner of two parts was
// not trimmed, and then the corners of the mesh there are too near.

const ENOUGH = 0.96; // of the gap: a corner of the skin that seems nearer than this has to be measured
const BEND = 0.7; // of the tightest hollow that leaves room for the gap: past this it has to be measured
const REACH = 1.3; // gaps: no part of the piece that faces the skin may be this near
const STEP = 1.5; // gaps between the spots where that is looked at: what comes too near between them is in reach of one
const BULGE = 0.75; // gaps that a surface may stand off its triangle: past this the mesh is too coarse to tell
const MOST = 5e6; // looks from a spot at a triangle: past this the exact shapes tell as soon

/** The triangles of a mesh with what corrects them for how the surface curves. Null when it is too coarse for the gap. */
function curved({ vertices, triangles, normals }, gap) {
  const list = [];
  for (let i = 0; i < triangles.length; i += 3) {
    const at = [];
    const out = [];
    for (let j = 0; j < 3; j++) {
      const v = triangles[i + j] * 3;
      const long = Math.hypot(normals[v], normals[v + 1], normals[v + 2]);
      if (!(long > 0.5)) return null;
      for (let k = 0; k < 3; k++) {
        at.push(vertices[v + k]);
        out.push(normals[v + k] / long);
      }
    }
    let bulge = 0;
    for (let a = 0; a < 9; a += 3) {
      for (let b = 0; b < 9; b += 3) {
        bulge = Math.max(bulge, Math.abs((at[b] - at[a]) * out[a] + (at[b + 1] - at[a + 1]) * out[a + 1] + (at[b + 2] - at[a + 2]) * out[a + 2]) / 2);
      }
    }
    if (bulge > gap * BULGE) return null;
    const box = [0, 1, 2].map((k) => Math.min(at[k], at[k + 3], at[k + 6]) - bulge);
    for (let k = 0; k < 3; k++) box.push(Math.max(at[k], at[k + 3], at[k + 6]) + bulge);
    list.push({ at, out, box });
  }
  return list;
}

// The spot of the surface over a spot of its triangle, given by the shares of the corners: halfway to where the
// planes that touch the surface at the corners are, which is right for any surface that curves evenly.
function onSurface({ at, out }, u, v, w) {
  const p = [0, 1, 2].map((k) => u * at[k] + v * at[k + 3] + w * at[k + 6]);
  const spot = [...p];
  [u, v, w].forEach((share, i) => {
    const j = i * 3;
    const off = (share / 2) * ((at[j] - p[0]) * out[j] + (at[j + 1] - p[1]) * out[j + 1] + (at[j + 2] - p[2]) * out[j + 2]);
    for (let k = 0; k < 3; k++) spot[k] += off * out[j + k];
  });
  return spot;
}

// The shares of the corners at the spot of a triangle that is nearest to a point.
function nearestShares(p, at) {
  const sub = (i, j) => [at[i] - at[j], at[i + 1] - at[j + 1], at[i + 2] - at[j + 2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const [ab, ac] = [sub(3, 0), sub(6, 0)];
  const ap = [p[0] - at[0], p[1] - at[1], p[2] - at[2]];
  const [bb, bc, cc, pb, pc] = [dot(ab, ab), dot(ab, ac), dot(ac, ac), dot(ap, ab), dot(ap, ac)];
  const area = bb * cc - bc * bc;
  if (area > 0) {
    const v = (cc * pb - bc * pc) / area;
    const w = (bb * pc - bc * pb) / area;
    if (v >= 0 && w >= 0 && v + w <= 1) return [1 - v - w, v, w];
  }
  const part = (k) => Math.min(1, Math.max(0, k || 0));
  const [v, w, k] = [part(pb / bb), part(pc / cc), part((bb - bc - pb + pc) / (bb - 2 * bc + cc))];
  const far = ([, y, z]) => Math.hypot(...ap.map((x, i) => x - ab[i] * y - ac[i] * z));
  return [[1 - v, v, 0], [1 - w, 0, w], [0, 1 - k, k]].reduce((a, b) => (far(b) < far(a) ? b : a));
}

// How far a point is from the surface over a triangle.
function toSurface(p, triangle) {
  const shares = nearestShares(p, triangle.at);
  const spot = onSurface(triangle, ...shares);
  const way = [p[0] - spot[0], p[1] - spot[1], p[2] - spot[2]];
  const away = Math.hypot(...way);
  if (shares.some((share) => share <= 0)) return away;
  // Within the triangle the surface may lean a little, and then its nearest spot is just beside this one.
  const { out } = triangle;
  const lean = [0, 1, 2].map((k) => shares[0] * out[k] + shares[1] * out[k + 3] + shares[2] * out[k + 6]);
  return Math.min(away, Math.abs(way[0] * lean[0] + way[1] * lean[1] + way[2] * lean[2]) / Math.hypot(...lean));
}

// How tightly the surface over a triangle curves inwards along its sides, as 1 / radius. 0 where it curves outwards.
function hollowness({ at, out }) {
  let most = 0;
  for (let i = 0; i < 9; i += 3) {
    const j = (i + 3) % 9;
    const side = [0, 1, 2].map((k) => at[j + k] - at[i + k]);
    const turn = [0, 1, 2].reduce((sum, k) => sum + side[k] * (out[j + k] - out[i + k]), 0);
    const long = side[0] ** 2 + side[1] ** 2 + side[2] ** 2;
    if (long > 1e-8) most = Math.max(most, -turn / long);
  }
  return most;
}

// Whether two surfaces look away from each other somewhere: more than square to one another.
function facing({ out: a }, { out: b }) {
  for (let i = 0; i < 9; i += 3) {
    for (let j = 0; j < 9; j += 3) if (a[i] * b[j] + a[i + 1] * b[j + 1] + a[i + 2] * b[j + 2] < 0) return true;
  }
  return false;
}

const boxAround = (boxes) => boxes.reduce((all, b) => all.map((v, k) => (k < 3 ? Math.min : Math.max)(v, b[k])));
const inReach = (list, box, reach) => list.filter(({ box: b }) => box[0] - reach < b[3] && b[0] < box[3] + reach
  && box[1] - reach < b[4] && b[1] < box[4] + reach && box[2] - reach < b[5] && b[2] < box[5] + reach);

// Gives each triangle to `see` with what is in reach of it, until that gives false. It halves both lists as it goes,
// which is far quicker than to compare all with all.
function eachWith(sides, others, reach, see) {
  const box = boxAround(sides.map((side) => side.box));
  const near = inReach(others, box, reach);
  if (!near.length) return true;
  if (sides.length === 1) return see(sides[0], near);
  const long = [0, 1, 2].map((k) => box[k + 3] - box[k]);
  const k = long.indexOf(Math.max(...long));
  const sorted = sides.toSorted((a, b) => a.box[k] + a.box[k + 3] - b.box[k] - b.box[k + 3]);
  const half = sorted.length >> 1;
  return eachWith(sorted.slice(0, half), near, reach, see) && eachWith(sorted.slice(half), near, reach, see);
}

/**
 * Whether a skin surely stays at least about the gap away from the piece it was made around. Both are meshes, as
 * { vertices, triangles, normals }, with corners that lie on the shapes and normals that point out of them. False when it
 * does not, or when that is not plain.
 */
export function keepsAway(skin, piece, gap) {
  const [around, inside] = [skin, piece].map((mesh) => curved(mesh, gap));
  if (!around?.length || !inside?.length || inside.some((side) => hollowness(side) * gap > BEND)) return false;
  const reach = gap * REACH;
  let looks = 0;
  const clearAt = (p, list, least) => {
    looks += list.length;
    return looks < MOST && inReach(list, [...p, ...p], reach).every((triangle) => toSurface(p, triangle) >= least);
  };

  // Looks from spots all over the part of a triangle between these three, each given by its shares of the corners.
  const clearFrom = (side, a, b, c, list) => {
    const [p, q, o] = [a, b, c].map((shares) => ({ shares, at: onSurface(side, ...shares) }));
    const near = inReach(list, boxAround([p, q, o].map(({ at }) => [...at, ...at])), reach + gap * BULGE);
    if (!near.length) return true;
    const { long, x, y, z } = [[p, q, o], [q, o, p], [o, p, q]].map(([x, y, z]) => ({ long: Math.hypot(...x.at.map((v, k) => v - y.at[k])), x, y, z }))
      .reduce((m, s) => (s.long > m.long ? s : m));
    if (long <= gap * STEP) return clearAt(onSurface(side, ...a.map((v, k) => (v + b[k] + c[k]) / 3)), near, reach);
    const mid = x.shares.map((v, k) => (v + y.shares[k]) / 2);
    return clearFrom(side, x.shares, mid, z.shares, near) && clearFrom(side, mid, y.shares, z.shares, near);
  };

  const seen = new Set(); // triangles share their corners
  return eachWith(around, inside, reach, (side, near) => {
    for (let i = 0; i < 9; i += 3) {
      const p = side.at.slice(i, i + 3);
      const key = p.join();
      if (seen.has(key)) continue;
      seen.add(key);
      if (!clearAt(p, near, gap * ENOUGH)) return false;
    }
    const across = near.filter((triangle) => facing(side, triangle));
    return !across.length || clearFrom(side, [1, 0, 0], [0, 1, 0], [0, 0, 1], across);
  });
}
