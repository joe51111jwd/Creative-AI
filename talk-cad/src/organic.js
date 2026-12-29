// Shapes that flow: a few simple forms melted into one skin, and thin sheets that curve in two directions.
// Both become a net of four-sided cells, and each cell one smooth patch of which the kernel makes a face. So nothing
// is joined or rounded by OpenCascade, which is where such shapes fail. All of this is plain arithmetic.

const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const long3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z); // many times faster than Math.hypot
const size = (a) => long3(a[0], a[1], a[2]);
const unit = (a) => add([0, 0, 0], a, 1 / (size(a) || 1));
const mean = (list) => list.reduce((sum, p) => add(sum, p), [0, 0, 0]).map((v) => v / list.length);

// ---------- lines through points ----------

// A smooth line through all points, of any length each: the point at `t`, from 0 to points.length - 1.
export function through(points, t) {
  const last = points.length - 1;
  const i = Math.min(last - 1, Math.max(0, Math.floor(t)));
  if (last < 1) return points[0];
  const at = (k) => (k < 0 ? points[0].map((v, j) => 2 * v - points[1][j]) : k > last ? points[last].map((v, j) => 2 * v - points[last - 1][j]) : points[k]);
  const [a, b, c, d] = [i - 1, i, i + 1, i + 2].map(at);
  const s = t - i;
  return b.map((v, j) => v + (s * (c[j] - a[j] + s * (2 * a[j] - 5 * v + 4 * c[j] - d[j] + s * (3 * (v - c[j]) + d[j] - a[j])))) / 2);
}

// ---------- how far a point is from a form, less than 0 inside ----------

// These run millions of times for one body, so they make no arrays and keep none they are given.

// From an egg with the half widths a, b and c, true close to its skin.
function fromEgg(x, y, z, a, b, c) {
  const u = x / a;
  const v = y / b;
  const w = z / c;
  const near = long3(u, v, w);
  if (near < 1e-9) return -Math.min(a, b, c);
  return (near * (near - 1)) / long3(u / a, v / b, w / c);
}

const from3 = (row) => Math.max(row[3], row[4]);
const BITS = [2, 8]; // straight pieces between two points of a limb, at least and at most

function limb({ path, widths }) {
  const rows = path.map((p, i) => [...p, ...(widths[i] ?? widths.at(-1))]);
  const each = Math.min(BITS[1], Math.max(BITS[0], Math.round(60 / (rows.length - 1))));
  const line = Array.from({ length: (rows.length - 1) * each + 1 }, (_, i) => through(rows, i / each));
  const bits = line.slice(1).map((to, i) => {
    const way = [0, 1, 2].map((k) => to[k] - line[i][k]);
    const long = size(way);
    const along = way.map((v) => v / long);
    const flat = Math.hypot(along[0], along[1]);
    const u = flat > 0.05 ? [along[1] / flat, -along[0] / flat, 0] : [1, 0, 0]; // the width lies level
    const widest = Math.max(from3(line[i]), from3(to)) / 2;
    return { from: line[i], to, long, along, u, v: cross(u, along), widest };
  });
  return (p) => {
    let least = Infinity;
    for (let i = 0; i < bits.length; i++) {
      const { from, to, long, along, u, v, widest } = bits[i];
      const x = p[0] - from[0];
      const y = p[1] - from[1];
      const z = p[2] - from[2];
      const up = x * along[0] + y * along[1] + z * along[2];
      const t = Math.min(1, Math.max(0, up / long));
      const on = t * long;
      const off = long3(x - along[0] * on, y - along[1] * on, z - along[2] * on);
      if (off - widest > least) continue; // it cannot be nearer than another one
      const w = (from[3] + (to[3] - from[3]) * t) / 2;
      const h = (from[4] + (to[4] - from[4]) * t) / 2;
      least = Math.min(least, fromEgg(x * u[0] + y * u[1] + z * u[2], x * v[0] + y * v[1] + z * v[2], up - on, w, h, (w + h) / 2));
    }
    return least;
  };
}

function block({ at, half, r }) {
  return (p) => {
    const x = Math.abs(p[0] - at[0]) - half[0] + r;
    const y = Math.abs(p[1] - at[1]) - half[1] + r;
    const z = Math.abs(p[2] - at[2]) - half[2] + r;
    return long3(Math.max(x, 0), Math.max(y, 0), Math.max(z, 0)) + Math.min(Math.max(x, y, z), 0) - r;
  };
}

function drum({ at, along, rad, high, r }) {
  return (p) => {
    const a = p[0] - at[0];
    const b = p[1] - at[1];
    const c = p[2] - at[2];
    const up = a * along[0] + b * along[1] + c * along[2];
    const x = Math.sqrt(Math.max(0, a * a + b * b + c * c - up * up)) - rad + r;
    const y = Math.abs(up) - high / 2 + r;
    return Math.min(Math.max(x, y), 0) + long3(Math.max(x, 0), Math.max(y, 0), 0) - r;
  };
}

const egg = ({ at, half }) => (p) => fromEgg(p[0] - at[0], p[1] - at[1], p[2] - at[2], half[0], half[1], half[2]);

const FORMS = { limb, block, drum, egg };

// The two melted together: where they meet at a right angle, the hollow curve between them has the radius k.
function melt(a, b, k) {
  const over = k - Math.abs(a - b);
  return Math.min(a, b) - (k > 0 && over > 0 ? (over * over) / k / 4 : 0);
}

/** The skin that lies `t` inside that of a field, as skinOf() takes it. */
export function inside(field, t) {
  const look = (p) => {
    const way = slope(field, p);
    const steep = Math.max(0.2, size(way));
    return { way: way.map((v) => v / steep), off: field(p) / steep + t };
  };
  // Its own slope is nearly that of the field over its steepness, so one look at the field gives both.
  return [(p) => field(p) + t, Object.assign((p) => look(p).off, { look })];
}

/** The box around forms, melted with this radius. */
export function boxAround(forms, blend) {
  const spots = forms.filter((f) => !f.cut).flatMap((f) => {
    const list = f.kind === 'limb' ? f.path.map((p, i) => [p, Math.max(...(f.widths[i] ?? f.widths.at(-1))) * 0.75]) : [[f.at, f.half ? size(f.half) : Math.hypot(f.rad, f.high / 2)]];
    const ways = (f.mirror ?? []).reduce((all, axis) => all.flatMap(([p, r]) => [[p, r], [p.map((v, k) => ('XYZ'[k] === axis ? -v : v)), r]]), list);
    return ways;
  });
  return [-1, 1].map((sign) => [0, 1, 2].map((k) => sign * Math.max(...spots.map(([p, r]) => sign * p[k] + r + blend / 2))));
}

/** One field out of many forms: { kind, cut, blend, mirror: ['X'], ... } with plain numbers. */
export function fieldOf(forms, blend) {
  const all = forms.flatMap((f) => {
    const from = FORMS[f.kind](f);
    const ways = (f.mirror ?? []).reduce((list, axis) => list.flatMap((s) => [s, s.map((v, k) => ('XYZ'[k] === axis ? -v : v))]), [[1, 1, 1]]);
    const q = [0, 0, 0];
    return ways.map(([x, y, z]) => ({
      cut: f.cut,
      k: f.blend ?? blend,
      from: (p) => {
        q[0] = p[0] * x;
        q[1] = p[1] * y;
        q[2] = p[2] * z;
        return from(q);
      },
    }));
  });
  const [adds, cuts] = [all.filter((f) => !f.cut), all.filter((f) => f.cut)];
  return (p) => {
    let d = adds.length ? adds[0].from(p) : null;
    for (let i = 1; i < adds.length; i++) d = melt(d, adds[i].from(p), adds[i].k);
    for (let i = 0; i < cuts.length; i++) d = -melt(-d, cuts[i].from(p), cuts[i].k);
    return d;
  };
}

// ---------- a net of cells on the skin of a field ----------

function slope(field, p) {
  const h = 1e-3;
  const q = [p[0], p[1], p[2]];
  const way = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    q[k] = p[k] + h;
    const above = field(q);
    q[k] = p[k] - h;
    way[k] = (above - field(q)) / (2 * h);
    q[k] = p[k];
  }
  return way;
}

const lookAt = (field, p) => (field.look ? field.look(p) : { way: slope(field, p), off: field(p) });

function ontoSkin(field, p, times = 2) {
  for (let i = 0; i < times; i++) {
    const { way, off } = lookAt(field, p);
    const steep = dot(way, way);
    if (steep < 1e-6) return p;
    p = add(p, way, -off / Math.max(steep, 0.1));
  }
  return p;
}

// The corners of a box, the 12 lines between them as [corner, corner], and for each of its sides the four lines round it.
const CORNERS = Array.from({ length: 8 }, (_, n) => [n & 1, (n >> 1) & 1, n >> 2]);
const LINES = [0, 1, 2].flatMap((axis) => [0, 1, 2, 3].map((n) => {
  const from = ((n & 1) << ((axis + 1) % 3)) | ((n >> 1) << ((axis + 2) % 3));
  return [from, from | (1 << axis)];
}));
const lineAt = (axis, b, c) => axis * 4 + b + 2 * c; // b and c, 0 or 1, along the two axes after it
const SIDES = [0, 1, 2].flatMap((axis) => [0, 1].map((at) => {
  const [b, c] = [(axis + 1) % 3, (axis + 2) % 3];
  // b runs along lines at c = 0 and 1, and c along those at b = 0 and 1.
  return [lineAt(b, 0, at), lineAt(c, at, 1), lineAt(b, 1, at), lineAt(c, at, 0)];
}));
const CORNER_OF = (a, b) => LINES[a].find((n) => LINES[b].includes(n));

// One point in each box of a grid that the skin runs through, and a cell around each grid line that crosses it.
function netAround(field, [low, high], cell) {
  const count = low.map((v, k) => Math.ceil((high[k] - v) / cell) + 1);
  const from = low.map((v, k) => (v + high[k]) / 2 - ((count[k] - 1) * cell) / 2); // even about the middle
  const at = (i, j, k) => (i * count[1] + j) * count[2] + k;
  const place = (i, j, k) => [from[0] + i * cell, from[1] + j * cell, from[2] + k * cell];
  const values = new Float64Array(count[0] * count[1] * count[2]);
  // Far from the skin one look counts for a whole block.
  const STEP = 4;
  for (let i = 0; i < count[0]; i += STEP) for (let j = 0; j < count[1]; j += STEP) for (let k = 0; k < count[2]; k += STEP) {
    const middle = field(place(i + 1.5, j + 1.5, k + 1.5));
    const far = Math.abs(middle) > cell * STEP * 1.8;
    for (let a = i; a < Math.min(i + STEP, count[0]); a++) for (let b = j; b < Math.min(j + STEP, count[1]); b++) for (let c = k; c < Math.min(k + STEP, count[2]); c++) {
      values[at(a, b, c)] = far ? middle : field(place(a, b, c));
    }
  }
  // The skin can run through one box in several places, and has a point in each: the grid lines it crosses there
  // belong together when a side of the box links them.
  const points = [];
  const pointIn = new Map(); // box -> for each of its lines the point
  const pointsOf = (i, j, k) => {
    const key = at(i, j, k);
    if (pointIn.has(key)) return pointIn.get(key);
    const low = CORNERS.map(([a, b, c]) => values[at(i + a, j + b, k + c)] < 0);
    const met = LINES.map(([a, b]) => low[a] !== low[b]);
    const owner = LINES.map((_, n) => n);
    const top = (n) => (owner[n] === n ? n : top(owner[n]));
    for (const side of SIDES) {
      const on = side.map((n) => met[n]);
      // Where all four are crossed, the two beside each inner corner belong together.
      if (on.every(Boolean)) {
        const first = low[CORNER_OF(side[0], side[1])] ? 0 : 1;
        for (const n of [first, first + 2]) owner[top(side[n % 4])] = top(side[(n + 1) % 4]);
      } else {
        const [a, b] = side.filter((_, n) => on[n]);
        if (a !== undefined) owner[top(a)] = top(b);
      }
    }
    const made = new Map();
    const list = LINES.map(([a, b], n) => {
      if (!met[n]) return null;
      const root = top(n);
      if (!made.has(root)) made.set(root, { id: points.push(null) - 1, met: [] });
      const [p, q] = [a, b].map((c) => [i + CORNERS[c][0], j + CORNERS[c][1], k + CORNERS[c][2]]);
      const [va, vb] = [p, q].map((c) => values[at(...c)]);
      made.get(root).met.push(add(place(...p), add(place(...q), place(...p), -1), va / (va - vb)));
      return made.get(root).id;
    });
    for (const { id, met } of made.values()) points[id] = mean(met);
    pointIn.set(key, list);
    return list;
  };
  const cells = [];
  for (let i = 1; i < count[0] - 1; i++) for (let j = 1; j < count[1] - 1; j++) for (let k = 1; k < count[2] - 1; k++) {
    const inside = values[at(i, j, k)] < 0;
    [[1, 0, 0], [0, 1, 0], [0, 0, 1]].forEach((way, axis) => {
      if (inside === values[at(i + way[0], j + way[1], k + way[2])] < 0) return;
      const [b, c] = [(axis + 1) % 3, (axis + 2) % 3];
      const ring = [[0, 0], [-1, 0], [-1, -1], [0, -1]].map(([x, y]) => {
        const box = [i, j, k];
        box[b] += x;
        box[c] += y;
        return pointsOf(...box)[lineAt(axis, -x, -y)];
      });
      cells.push(inside ? ring : ring.reverse());
    });
  }
  return { points, cells };
}

const sidesOf = (cells) => {
  const sides = new Map(); // "a b" -> the cell that has the side from a to b
  cells.forEach((cell, n) => cell.forEach((a, i) => {
    const key = `${a} ${cell[(i + 1) % 4]}`;
    sides.set(key, sides.has(key) ? null : { n, i });
  }));
  return sides;
};

// The cells round each point in turn, as { n, i }: cell n has the point as its corner i. Null when the net
// is not one closed skin there.
function cornersAround({ points, cells }) {
  const sides = sidesOf(cells);
  const around = points.map(() => null);
  const total = points.map(() => 0);
  for (const cell of cells) for (const a of cell) total[a]++;
  for (const [n, cell] of cells.entries()) for (const [i, a] of cell.entries()) {
    if (around[a]) continue;
    const ring = [];
    let at = { n, i };
    do {
      ring.push(at);
      const next = cells[at.n][(at.i + 3) % 4]; // over the side that ends at the point
      at = sides.get(`${a} ${next}`);
    } while (at && at.n !== n && ring.length < 20);
    if (!at || ring.length !== total[a]) return null;
    around[a] = ring;
  }
  return around;
}

// Lets the points drift apart evenly over the skin.
function relax(net, around, field, times) {
  for (let i = 0; i < times; i++) {
    net.points = net.points.map((p, a) => {
      const middle = mean(around[a].map(({ n }) => mean(net.cells[n].map((b) => net.points[b]))));
      const way = unit(slope(field, p)); // the true one: a slant left here would add up over the rounds
      const drift = add(middle, p, -1);
      return ontoSkin(field, add(p, add(drift, way, -dot(drift, way)), 0.7), 1);
    });
  }
  net.points = net.points.map((p) => ontoSkin(field, p, 3));
}

/** The skin of a field within a box as a net: { points, cells, around }. Smaller cells are tried when it does not close. */
export function skinOf(field, box, cell, exact = field) {
  for (let i = 0; i < 4; i++, cell *= 0.8) {
    const net = netAround(field, box, cell);
    const around = net.cells.length ? cornersAround(net) : null;
    if (!around) continue;
    relax(net, around, exact, 12); // `exact` is the same skin at its true distance, slower to work out
    return { ...net, around, cell };
  }
  return null;
}

// ---------- smooth patches over a net ----------

/**
 * For each cell the 4 x 4 poles of a cubic patch. Neighbours share the poles of the side between them, so
 * there is no gap. The patches are those of a Catmull-Clark surface, and nearly so round a point where not four cells meet.
 * The surface goes through the points of the net. That of a sheet keeps its thickness, see evenThick().
 */
export function patchesOf(net) {
  if (!net.t) return evenOut(net.cells, smooth(net));
  return evenOut(net.cells, evenThick(smooth(net), smooth(net, net.inward), net), net.rim);
}

// The patches before they are evened out. A point in `inward`, a Map to the pairs of points at one, two and three steps
// from it, isn't gone through: the surface runs on there as it curves before it.
function smooth({ points, cells, around }, inward = new Map()) {
  let poles = points.map((p) => p.slice());
  const runOn = () => inward.forEach((steps, a) => {
    const [one, two, three] = steps.map((pair) => mean(pair.map((b) => poles[b])));
    poles[a] = add(add(three, one, 3), two, -3);
  });
  runOn();
  const inner = (n, i) => { // the pole within cell n nearest its corner i
    const cell = cells[n];
    const many = around[cell[i]].length;
    const [p, a, far, b] = [0, 1, 2, 3].map((k) => poles[cell[(i + k) % 4]]);
    return [0, 1, 2].map((k) => (many * p[k] + 2 * a[k] + 2 * b[k] + far[k]) / (many + 5));
  };
  const corner = (a) => mean(around[a].map(({ n, i }) => inner(n, i)));
  for (let i = 0; i < 12; i++) {
    const now = points.map((_, a) => corner(a));
    poles = poles.map((p, a) => add(p, add(points[a], now[a], -1)));
    runOn();
  }
  const within = cells.map((_, n) => [0, 1, 2, 3].map((i) => inner(n, i)));
  const tips = points.map((_, a) => mean(around[a].map(({ n, i }) => within[n][i])));
  // The poles beside a point, on each side that runs out of it, all in one plane so that the skin has no crease there.
  const beside = new Map();
  around.forEach((ring, a) => {
    const legs = ring.map(({ n, i }, k) => {
      const before = ring[(k + ring.length - 1) % ring.length];
      return { to: cells[n][(i + 1) % 4], from: ring.length, p: mean([within[n][i], within[before.n][before.i]]) };
    });
    const flat = unit(legs.reduce((sum, { p }, k) => add(sum, cross(add(p, tips[a], -1), add(legs[(k + 1) % legs.length].p, tips[a], -1))), [0, 0, 0]));
    for (const { to, p } of legs) beside.set(`${a} ${to}`, add(p, flat, -dot(add(p, tips[a], -1), flat)));
  });
  return cells.map((cell, n) => {
    const [a, b, c, d] = cell;
    const [ia, ib, ic, id] = within[n];
    const e = (x, y) => beside.get(`${x} ${y}`);
    return [
      [tips[a], e(a, b), e(b, a), tips[b]],
      [e(a, d), ia, ib, e(b, c)],
      [e(d, a), id, ic, e(c, b)],
      [tips[d], e(d, c), e(c, d), tips[c]],
    ];
  });
}

const ROUND = (4 / 3) * (Math.SQRT2 - 1); // how far the poles of a quarter circle stand from its ends, for a radius of 1

// A smooth surface swings out just before it turns round the rim of a sheet. So its two sides are taken from patches
// that run on past the rim, each pole of the upper one and that below it `t` apart. Only the line round the rim, from
// patch `rim` on, is that of the patches that do turn, with half a circle between it and the two sides.
function evenThick(turning, patches, { t, rim }) {
  const made = turning.map((rows) => rows.map((row) => row.slice()));
  const pair = (a, b) => [mean([a, b]), add([0, 0, 0], unit(add(a, b, -1)), t / 2)];
  for (let n = 0; n < patches.length; n += 2) {
    const [top, under] = [patches[n], patches[n + 1]];
    const put = (x, y, i, j, middle, half) => {
      made[n][x][y] = add(middle, half);
      made[n + 1][i][j] = add(middle, half, -1);
    };
    for (let y = 0; y < 4; y++) {
      if (n < rim) {
        for (let x = 0; x < 4; x++) put(x, y, y, x, ...pair(top[x][y], under[y][x]));
        continue;
      }
      const [middle, half] = pair(top[0][y], under[0][3 - y]);
      const out = add(turning[n][3][y], middle, -1);
      put(0, y, 0, 3 - y, middle, half);
      put(1, y, 1, 3 - y, add(middle, out, ROUND), half);
      put(2, y, 2, 3 - y, add(middle, out), half.map((v) => v * ROUND));
    }
  }
  return made;
}

// For each side of a patch, from its corner i on: the places of its own poles and of those next to them within the patch.
const ALONG = [
  { edge: [[0, 0], [0, 1], [0, 2], [0, 3]], next: [[1, 1], [1, 2]] },
  { edge: [[0, 3], [1, 3], [2, 3], [3, 3]], next: [[1, 2], [2, 2]] },
  { edge: [[3, 3], [3, 2], [3, 1], [3, 0]], next: [[2, 2], [2, 1]] },
  { edge: [[3, 0], [2, 0], [1, 0], [0, 0]], next: [[2, 1], [1, 1]] },
];

// Near a point where not four cells meet, two patches come to their common side at slightly different slants. This
// shifts the poles within them until both lie in one plane halfway along it. The first `still` patches stay as they are,
// and those beside them follow.
function evenOut(cells, patches, still = 0) {
  const sides = sidesOf(cells);
  const pairs = [...sides].flatMap(([key, one]) => {
    const [a, b] = key.split(' ');
    const other = sides.get(`${b} ${a}`);
    return +a < +b && Math.max(one.n, other.n) >= still ? [[one, other]] : [];
  });
  for (let round = 0; round < 10; round++) {
    for (const pair of pairs) {
      const [p, q] = pair.map(({ n, i }) => ({ patch: patches[n], ...ALONG[i] }));
      const [e0, e1, e2, e3] = p.edge.map(([x, y]) => p.patch[x][y]);
      const middle = add(add([0, 0, 0], add(e0, e3), 1 / 8), add(e1, e2), 3 / 8);
      const way = add(add(e3, e0, -1), add(e2, e1, -1));
      const slants = [p, q].map(({ patch, edge, next }) => {
        const [c0, c1] = [edge[0], edge[3]].map(([x, y], k) => { // the poles beside the corners, on the sides that cross this one
          const [u, v] = next[k];
          return x === edge[1][0] && x === edge[2][0] ? patch[u][y] : patch[x][v];
        });
        const [n0, n1] = next.map(([x, y]) => patch[x][y]);
        return add(add(add([0, 0, 0], add(c0, c1), 1 / 8), add(n0, n1), 3 / 8), middle, -1);
      });
      const [one, two] = slants.map((slant, k) => (pair[1 - k].n < still ? [0, 0, 0] : unit(cross(way, slant))));
      const up = unit(add(one, two, -1));
      [p, q].forEach(({ patch, next }, k) => {
        if (pair[k].n < still) return;
        const by = dot(slants[k], up) / 0.75;
        for (const [x, y] of next) patch[x][y] = add(patch[x][y], up, -by * 0.6);
      });
    }
  }
  return patches;
}

/** The point of a patch at u, v from 0 to 1. */
export function pointOf(patch, u, v) {
  const mix = (t) => [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3];
  const [a, b] = [mix(u), mix(v)];
  return [0, 1, 2].map((k) => patch.reduce((sum, row, i) => sum + a[i] * row.reduce((s, p, j) => s + b[j] * p[k], 0), 0));
}

// ---------- a thin sheet ----------

/**
 * The net of a sheet of thickness `t` through rows of points, with a rim that is round all the way.
 * `corners` from 0 to 1 rounds its outline off, from the four corners as given to an ellipse.
 */
export function sheetNet(rows, t, corners = 0, across = 12, along = 12) {
  const spot = (u, v) => { // from -1 to 1 both ways
    const [x, y] = [u * Math.sqrt(1 - (corners * v * v) / 2), v * Math.sqrt(1 - (corners * u * u) / 2)];
    const lines = rows.map((row) => through(row, ((x + 1) / 2) * (row.length - 1)));
    return through(lines, ((y + 1) / 2) * (rows.length - 1));
  };
  const facing = (u, v) => {
    const h = 1e-3;
    const [a, b] = [Math.min(u, 1 - h), Math.min(v, 1 - h)].map((x) => Math.max(x, h - 1));
    return unit(cross(add(spot(a + h, b), spot(a - h, b), -1), add(spot(a, b + h), spot(a, b - h), -1)));
  };
  const points = [];
  const tops = [];
  const unders = [];
  for (let j = 0; j <= along; j++) for (let i = 0; i <= across; i++) {
    const [u, v] = [(2 * i) / across - 1, (2 * j) / along - 1];
    const [p, n] = [spot(u, v), facing(u, v)];
    tops.push(points.push(add(p, n, t / 2)) - 1);
    unders.push(points.push(add(p, n, -t / 2)) - 1);
  }
  const at = (list, i, j) => list[j * (across + 1) + i];
  const cells = [];
  for (let j = 0; j < along; j++) for (let i = 0; i < across; i++) {
    cells.push([at(tops, i, j), at(tops, i + 1, j), at(tops, i + 1, j + 1), at(tops, i, j + 1)]);
    cells.push([at(unders, i, j), at(unders, i, j + 1), at(unders, i + 1, j + 1), at(unders, i + 1, j)]);
  }
  const inner = cells.length;
  // Round the rim, one more point halfway down stands out by half the thickness.
  const rim = [
    ...Array.from({ length: across }, (_, i) => [i, 0]), ...Array.from({ length: along }, (_, j) => [across, j]),
    ...Array.from({ length: across }, (_, i) => [across - i, along]), ...Array.from({ length: along }, (_, j) => [0, along - j]),
  ];
  const middles = rim.map(([i, j]) => mean([points[at(tops, i, j)], points[at(unders, i, j)]]));
  const outer = rim.map(([i, j], k) => {
    const n = unit(add(points[at(tops, i, j)], points[at(unders, i, j)], -1));
    const way = add(middles[(k + 1) % rim.length], middles[(k + rim.length - 1) % rim.length], -1);
    return points.push(add(middles[k], unit(cross(way, n)), t / 2)) - 1;
  });
  const inward = new Map(rim.map(([i, j], k) => {
    const [x, y] = [[i, across], [j, along]].map(([n, last]) => (n === 0 ? 1 : n === last ? -1 : 0));
    return [outer[k], [0, 1, 2].map((far) => [tops, unders].map((list) => at(list, i + x * far, j + y * far)))];
  }));
  rim.forEach(([i, j], k) => {
    const [x, y] = rim[(k + 1) % rim.length];
    const next = outer[(k + 1) % rim.length];
    cells.push([at(tops, x, y), at(tops, i, j), outer[k], next]);
    cells.push([at(unders, i, j), at(unders, x, y), next, outer[k]]);
  });
  const net = { points, cells };
  return { ...net, around: cornersAround(net), t, rim: inner, inward };
}
