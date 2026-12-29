// Tells from coarse meshes how near two curved surfaces come. Each triangle is bent to follow the surface that its
// corners lie on, as their normals show how that curves. This is far closer than the flat triangle.

const MOST = 8; // a long triangle gets places in at most so many rows
const FEW = 4; // triangles that are looked at one by one

const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The triangles of a mesh, each as its three corners `p` with the normals `n` there. */
export function bentTriangles({ vertices, normals, triangles }) {
  const threes = (list) => Array.from({ length: list.length / 3 }, (_, i) => [list[i * 3], list[i * 3 + 1], list[i * 3 + 2]]);
  const [points, ways] = [vertices, normals].map(threes);
  return threes(triangles).map((abc) => ({ p: abc.map((i) => points[i]), n: abc.map((i) => ways[i]) }));
}

// The place on a bent triangle at these shares of its corners. The surface lies halfway between
// the flat triangle and the planes that touch it at the corners.
function bentAt({ p: [a, b, c], n }, [u, v, w]) {
  const x = u * a[0] + v * b[0] + w * c[0];
  const y = u * a[1] + v * b[1] + w * c[1];
  const z = u * a[2] + v * b[2] + w * c[2];
  const rise = (share, p, way) => (share * ((p[0] - x) * way[0] + (p[1] - y) * way[1] + (p[2] - z) * way[2])) / 2;
  const [i, j, k] = [rise(u, a, n[0]), rise(v, b, n[1]), rise(w, c, n[2])];
  return [
    x + i * n[0][0] + j * n[1][0] + k * n[2][0],
    y + i * n[0][1] + j * n[1][1] + k * n[2][1],
    z + i * n[0][2] + j * n[1][2] + k * n[2][2],
  ];
}

// The shares of the corners at the place on a flat triangle that is nearest to a point.
function nearestShares(x, [a, b, c]) {
  const [ab, ac, ax, bx, cx] = [minus(b, a), minus(c, a), minus(x, a), minus(x, b), minus(x, c)];
  const [ab1, ac1, ab2, ac2, ab3, ac3] = [dot(ab, ax), dot(ac, ax), dot(ab, bx), dot(ac, bx), dot(ab, cx), dot(ac, cx)];
  if (ab1 <= 0 && ac1 <= 0) return [1, 0, 0];
  if (ab2 >= 0 && ac2 <= ab2) return [0, 1, 0];
  if (ac3 >= 0 && ab3 <= ac3) return [0, 0, 1];
  const [toA, toB, toC] = [ab2 * ac3 - ab3 * ac2, ab3 * ac1 - ab1 * ac3, ab1 * ac2 - ab2 * ac1];
  if (toC <= 0 && ab1 >= 0 && ab2 <= 0) return [-ab2 / (ab1 - ab2), ab1 / (ab1 - ab2), 0];
  if (toB <= 0 && ac1 >= 0 && ac3 <= 0) return [-ac3 / (ac1 - ac3), 0, ac1 / (ac1 - ac3)];
  const [fromB, fromC] = [ac2 - ab2, ab3 - ac3];
  if (toA <= 0 && fromB >= 0 && fromC >= 0) return [0, fromC / (fromB + fromC), fromB / (fromB + fromC)];
  const all = toA + toB + toC;
  return [toA / all, toB / all, toC / all];
}

// Triangles in halves of halves, each with the box around it, so that few are looked at for a point.
function treeOf(list) {
  const [low, high] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (const { p } of list) {
    for (const corner of p) {
      for (let k = 0; k < 3; k++) {
        if (corner[k] < low[k]) low[k] = corner[k];
        if (corner[k] > high[k]) high[k] = corner[k];
      }
    }
  }
  if (list.length <= FEW) return { low, high, list };
  const sides = minus(high, low);
  const k = sides.indexOf(Math.max(...sides));
  const sorted = list.toSorted(({ p: a }, { p: b }) => a[0][k] + a[1][k] + a[2][k] - b[0][k] - b[1][k] - b[2][k]);
  const half = sorted.length >> 1;
  return { low, high, halves: [treeOf(sorted.slice(0, half)), treeOf(sorted.slice(half))] };
}

// Whether a point is further than `reach` from the box around a triangle.
function beyond(x, [a, b, c], reach) {
  for (let k = 0; k < 3; k++) {
    if (x[k] < Math.min(a[k], b[k], c[k]) - reach || x[k] > Math.max(a[k], b[k], c[k]) + reach) return true;
  }
  return false;
}

// Whether a point comes nearer than `gap` to the triangles in a tree, which bend out of their boxes by at most `off`.
function comesNear(x, tree, gap, off) {
  const reach = gap + off;
  for (let k = 0; k < 3; k++) if (x[k] < tree.low[k] - reach || x[k] > tree.high[k] + reach) return false;
  if (tree.halves) return tree.halves.some((half) => comesNear(x, half, gap, off));
  return tree.list.some((triangle) => !beyond(x, triangle.p, reach) && far(x, bentAt(triangle, nearestShares(x, triangle.p))) < gap);
}

// Places all over the triangles: their corners, each once, and more inside, at most about `step` apart.
function* placesOn(list, step) {
  const seen = new Set();
  for (const triangle of list) {
    const [a, b, c] = triangle.p;
    for (const corner of triangle.p) {
      if (seen.has(corner)) continue;
      seen.add(corner);
      yield corner;
    }
    const rows = Math.min(MOST, Math.ceil(Math.max(far(a, b), far(b, c), far(c, a)) / step));
    for (let i = 0; i < rows; i++) {
      for (let j = 0; i + j < rows; j++) {
        const [v, w] = [(i + 1 / 3) / rows, (j + 1 / 3) / rows];
        yield bentAt(triangle, [1 - v - w, v, w]);
      }
    }
  }
}

/** Whether two surfaces stay `gap` apart, looked at from places on each about `step` apart. `off` is how far their meshes may be off. */
export function staysApart(a, b, { gap, off, step }) {
  return [[a, b], [b, a]].every(([from, to]) => {
    const tree = treeOf(to);
    for (const place of placesOn(from, step)) if (comesNear(place, tree, gap, off)) return false;
    return true;
  });
}
