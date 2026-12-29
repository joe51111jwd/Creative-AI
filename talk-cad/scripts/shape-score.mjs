// How alike two built parts are. The display meshes are searched for the best
// way to lay one part on the other, which is quick, and then one exact solid
// intersection gives the score.
import * as r from 'replicad';

const GRID = 160;

function boxOf(v) {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < v.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3], v[i]);
    hi[i % 3] = Math.max(hi[i % 3], v[i]);
  }
  return { lo, hi, size: hi.map((h, k) => h - lo[k]), mid: hi.map((h, k) => (h + lo[k]) / 2) };
}

// Solid cells of a mesh, found by counting surface crossings along Z.
function voxels({ vertices: v, triangles: t }) {
  const box = boxOf(v);
  const cell = box.size.map((s) => s / GRID);
  const hits = Array.from({ length: GRID * GRID }, () => []);
  const at = (i, k) => box.lo[k] + (i + 0.5017) * cell[k]; // off-centre, so no ray runs along an edge
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [t[i] * 3, t[i + 1] * 3, t[i + 2] * 3];
    const den = (v[b + 1] - v[c + 1]) * (v[a] - v[c]) + (v[c] - v[b]) * (v[a + 1] - v[c + 1]);
    if (Math.abs(den) < 1e-12) continue;
    const span = (k) => {
      const xs = [v[a + k], v[b + k], v[c + k]].map((x) => (x - box.lo[k]) / cell[k] - 0.5017);
      return [Math.max(0, Math.ceil(Math.min(...xs))), Math.min(GRID - 1, Math.floor(Math.max(...xs)))];
    };
    const [x0, x1] = span(0);
    const [y0, y1] = span(1);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const [px, py] = [at(x, 0) - v[c], at(y, 1) - v[c + 1]];
        const l = ((v[b + 1] - v[c + 1]) * px + (v[c] - v[b]) * py) / den;
        const m = ((v[c + 1] - v[a + 1]) * px + (v[a] - v[c]) * py) / den;
        if (l < 0 || m < 0 || l + m > 1) continue;
        hits[y * GRID + x].push(l * v[a + 2] + m * v[b + 2] + (1 - l - m) * v[c + 2]);
      }
    }
  }
  const full = new Uint8Array(GRID ** 3);
  let count = 0;
  hits.forEach((zs, xy) => {
    zs.sort((p, q) => p - q);
    for (let i = 0; i + 1 < zs.length; i += 2) {
      for (let z = Math.max(0, Math.ceil((zs[i] - box.lo[2]) / cell[2] - 0.5)); z < GRID && box.lo[2] + (z + 0.5) * cell[2] < zs[i + 1]; z++) {
        full[z * GRID * GRID + xy] = 1;
        count++;
      }
    }
  });
  return { full, box, cell, volume: count * cell[0] * cell[1] * cell[2] };
}

// The 24 ways to turn a box onto itself, as [axis, sign] for each direction.
const TURNS = [];
for (const p of [[0, 1, 2], [1, 2, 0], [2, 0, 1], [0, 2, 1], [2, 1, 0], [1, 0, 2]]) {
  const odd = [[0, 2, 1], [2, 1, 0], [1, 0, 2]].some((q) => q.every((x, i) => x === p[i])) ? -1 : 1;
  for (const s of [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]]) TURNS.push(p.map((axis, i) => [axis, s[i] * odd]));
}

// The model turned, scaled about its box centre and moved onto the truth.
function lay(solid, box, { turn, k, shift }, onto) {
  const m = [0, 1, 2].map((row) => turn.map(([axis, sign]) => (axis === row ? sign : 0)));
  const trace = m[0][0] + m[1][1] + m[2][2];
  let axis = [m[2][1] - m[1][2], m[0][2] - m[2][0], m[1][0] - m[0][1]];
  // A half turn has no such axis; any column of m + I that is not zero points along it.
  if (trace < -0.5) axis = [0, 1, 2].map((c) => m.map((row, i) => row[c] + (i === c ? 1 : 0))).find((v) => v.some(Boolean));
  let out = solid.clone().translate(box.mid.map((x) => -x));
  if (trace < 2.5) out = out.rotate((Math.acos((trace - 1) / 2) * 180) / Math.PI, [0, 0, 0], axis);
  if (k[0] !== 1) out = out.scale(k[0], [0, 0, 0]);
  return out.translate(shift.map((x, i) => x + onto.mid[i]));
}

function exact(a, b) {
  const both = r.measureVolume(a.clone().intersect(b.clone()));
  return both / (r.measureVolume(a) + r.measureVolume(b) - both);
}

// truth and model are what the kernel built, each with its solid as `body`.
// Each score is the best overlap over those 24 turns, so a model in a different
// orientation is not marked wrong for that.
// size:  as modelled, box centre on box centre.
// shape: after one uniform scale and a nudge, so only proportions and features count.
// form:  with each side stretched to fit too, so mostly the features count. Read
//        off the mesh, so a few points low on thin walls.
export function shapeScore(truth, model) {
  const A = voxels(truth);
  const B = voxels(model);
  // A fixed scatter of points inside the truth, about 20,000 of them.
  const points = [];
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const share = 20000 / (A.volume / (A.cell[0] * A.cell[1] * A.cell[2]));
  A.full.forEach((on, i) => {
    if (!on || rnd() > share) return;
    points.push([i % GRID, Math.floor(i / GRID) % GRID, Math.floor(i / GRID / GRID)].map((n, k) => (n + rnd()) * A.cell[k] - A.box.size[k] / 2));
  });
  const iou = (turn, k, shift) => {
    let inside = 0;
    for (const p of points) {
      let idx = 0;
      let ok = true;
      for (let d = 2; d >= 0; d--) {
        // Direction d of the model lies along direction turn[d] of the truth.
        const [axis, sign] = turn[d];
        const n = Math.floor(((sign * (p[axis] - shift[axis])) / k[axis] + B.box.size[d] / 2) / B.cell[d]);
        if (n < 0 || n >= GRID) { ok = false; break; }
        idx = idx * GRID + n;
      }
      if (ok) inside += B.full[idx];
    }
    const both = (inside / points.length) * A.volume;
    return both / (A.volume + B.volume * k[0] * k[1] * k[2] - both);
  };
  const climb = (start, uniform) => {
    let best = start;
    for (let step = 0.08; step > 0.004; step /= 2) {
      for (let moved = true; moved;) {
        moved = false;
        const tries = [];
        for (const s of [1 + step, 1 / (1 + step)]) {
          if (uniform) tries.push({ ...best, k: best.k.map((x) => x * s) });
          else for (const d of [0, 1, 2]) tries.push({ ...best, k: best.k.map((x, i) => (i === d ? x * s : x)) });
        }
        for (const d of [0, 1, 2]) for (const s of [step, -step]) tries.push({ ...best, shift: best.shift.map((x, i) => (i === d ? x + (s * A.box.size[d]) / 2 : x)) });
        for (const t of tries) {
          t.score = iou(t.turn, t.k, t.shift);
          if (t.score > best.score + 1e-4) [best, moved] = [t, true];
        }
      }
    }
    return best;
  };
  const even = Math.cbrt(A.volume / B.volume);
  const long = Math.max(...A.box.size) / Math.max(...B.box.size);
  const search = (uniform) => {
    const starts = TURNS.flatMap((turn) => {
      const fit = [0, 1, 2].map((axis) => A.box.size[axis] / B.box.size[turn.findIndex((x) => x[0] === axis)]);
      return (uniform ? [[even, even, even], [long, long, long]] : [fit]).map((k) => ({ turn, k, shift: [0, 0, 0], score: iou(turn, k, [0, 0, 0]) }));
    });
    starts.sort((x, y) => y.score - x.score);
    return starts.slice(0, 3).map((s) => climb(s, uniform)).sort((x, y) => y.score - x.score)[0];
  };
  const fit = (pose) => exact(truth.body, lay(model.body, B.box, pose, A.box));
  const asIs = TURNS.map((turn) => ({ turn, k: [1, 1, 1], shift: [0, 0, 0] })).map((p) => ({ ...p, score: iou(p.turn, p.k, p.shift) })).sort((x, y) => y.score - x.score)[0];
  const size = fit(asIs);
  const shape = Math.max(size, fit(search(true)));
  return { size, shape, form: Math.min(1, Math.max(shape, search(false).score)) };
}

// Openings that go right through, from the mesh alone (its genus).
export function throughHoles({ vertices: v, triangles: t }) {
  const ids = new Map();
  const weld = (i) => {
    const key = [v[i * 3], v[i * 3 + 1], v[i * 3 + 2]].map((x) => Math.round(x * 500)).join();
    if (!ids.has(key)) ids.set(key, ids.size);
    return ids.get(key);
  };
  const up = [];
  const root = (x) => {
    while ((up[x] ??= x) !== x) x = up[x];
    return x;
  };
  const edges = new Set();
  let faces = 0;
  for (let i = 0; i < t.length; i += 3) {
    const p = [weld(t[i]), weld(t[i + 1]), weld(t[i + 2])];
    if (new Set(p).size < 3) continue;
    faces++;
    for (const [a, b] of [[p[0], p[1]], [p[1], p[2]], [p[2], p[0]]]) {
      edges.add(a < b ? `${a},${b}` : `${b},${a}`);
      up[root(a)] = root(b);
    }
  }
  const pieces = new Set([...ids.values()].map(root)).size;
  return Math.round(pieces - (ids.size - edges.size + faces) / 2);
}
