// How alike two outlines are: of a mesh seen along an axis, or traced as a list of points.
// Every outline is drawn filled on a square grid with its middle in the middle and its
// longest side at one fixed length. So size does not count, but proportions do.
const GRID = 400;
const LONG = 256; // cells along the longest side; the rest is room to move

// Across and up in the picture. Seen from the right, the front and above, nothing is mirrored.
const ACROSS = { X: [1, 2], Y: [0, 2], Z: [0, 1] };

// Fills one closed loop of points, given in cells. A cell is in when its middle is.
function fill(full, loop) {
  const rows = new Map();
  loop.forEach((p, i) => {
    const q = loop[(i + 1) % loop.length];
    const [a, b] = p[1] < q[1] || (p[1] === q[1] && p[0] < q[0]) ? [p, q] : [q, p]; // the same sums for an edge that two triangles share, so no gap between them
    for (let y = Math.ceil(a[1] - 0.5); y + 0.5 < b[1]; y++) {
      if (!rows.has(y)) rows.set(y, []);
      rows.get(y).push(a[0] + ((y + 0.5 - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
    }
  });
  for (const [y, xs] of rows) {
    xs.sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      for (let x = Math.ceil(xs[i] - 0.5); x + 0.5 < xs[i + 1]; x++) full[y * GRID + x] = 1;
    }
  }
}

function draw(points, loopsOf) {
  const full = new Uint8Array(GRID * GRID);
  const lo = [Infinity, Infinity];
  const hi = [-Infinity, -Infinity];
  for (const p of points) {
    for (const k of [0, 1]) {
      lo[k] = Math.min(lo[k], p[k]);
      hi[k] = Math.max(hi[k], p[k]);
    }
  }
  const long = Math.max(hi[0] - lo[0], hi[1] - lo[1]);
  if (!(long > 0)) return full;
  const cells = points.map((p) => p.map((x, k) => ((x - (lo[k] + hi[k]) / 2) / long) * LONG + GRID / 2));
  for (const loop of loopsOf(cells)) fill(full, loop);
  return full;
}

/** The filled outline of a mesh, as kernel.build() returns it, seen along 'X', 'Y' or 'Z'. */
export function meshOutline({ vertices: v, triangles: t }, axis) {
  const [across, up] = ACROSS[axis];
  const points = Array.from({ length: v.length / 3 }, (_, i) => [v[i * 3 + across], v[i * 3 + up]]);
  return draw(points, function* (cells) {
    for (let i = 0; i < t.length; i += 3) yield [cells[t[i]], cells[t[i + 1]], cells[t[i + 2]]];
  });
}

/** The filled outline of a traced loop of points [across, up], in any unit. In a picture
 *  y runs down: turn its sign round first. */
export const tracedOutline = (points) => draw(points, (cells) => [cells]);

/** The overlap of two outlines, from 0 to 1: what both cover as a share of what either
 *  covers, where they lie best on each other. */
export function outlineOverlap(a, b) {
  const cellsOf = (full) => {
    const cells = [];
    full.forEach((on, i) => on && cells.push([i % GRID, Math.floor(i / GRID)]));
    return cells;
  };
  const [inA, inB] = [cellsOf(a), cellsOf(b)];
  if (!inA.length || !inB.length) return 0;
  const at = (dx, dy) => {
    let both = 0;
    for (const [x, y] of inB) {
      const [p, q] = [x + dx, y + dy];
      if (p >= 0 && p < GRID && q >= 0 && q < GRID) both += a[q * GRID + p];
    }
    return { dx, dy, score: both / (inA.length + inB.length - both) };
  };
  const mean = (cells, k) => cells.reduce((sum, c) => sum + c[k], 0) / cells.length;
  const heavy = at(...[0, 1].map((k) => Math.round(mean(inA, k) - mean(inB, k))));
  let best = at(0, 0);
  if (heavy.score > best.score) best = heavy;
  for (let step = 16; step >= 1; step /= 2) {
    for (let moved = true; moved;) {
      moved = false;
      for (const [x, y] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
        const next = at(best.dx + x, best.dy + y);
        if (next.score > best.score) [best, moved] = [next, true];
      }
    }
  }
  return best.score;
}

/** Two meshes that stand the same way, compared from the three directions. */
export function outlineScores(truth, model) {
  const along = (axis) => outlineOverlap(meshOutline(truth, axis), meshOutline(model, axis));
  return { side: along('X'), front: along('Y'), above: along('Z') };
}
