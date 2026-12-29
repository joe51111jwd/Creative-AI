// Draws a coil spring at any length, fast enough for every frame, where the CAD kernel takes
// seconds. Plain logic with no DOM and no kernel.
//
// A spring is { d, wire, turns, legs, angle }, as in springLine of kernel.js: `d` is measured over the
// outside of the wire, and so is its length, without the legs. The wire starts, winds and has its lines where the kernel has
// them, so that one can take the place of the other.

const AROUND = 16; // corners around the wire
const OFF = 0.02; // how far, in wires, a straight piece of the wire may be off the true curve
const PIECES = [24, 120]; // the fewest and the most pieces in a turn

// For a spring along X, Y or Z: where its wire starts, and which side of the wire has the long line.
const STARTS = [
  { side: [0, 0, 1], line: -1 },
  { side: [0, 0, 1], line: 1 },
  { side: [1, 0, 0], line: 1 },
];

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const plus = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
const unit = (a) => a.map((v) => v / Math.hypot(...a));

// The number of turns nearest to `turns` with which the two legs stand `angle` degrees apart, seen
// along the axis. Of two that are as near it is the smaller, which always fits in the same length.
export function turnsWithLegs(turns, angle) {
  // After whole turns the legs point opposite ways, and after half a turn more the same way.
  const fits = [180 - angle, 180 + angle].flatMap((deg) => {
    const least = deg / 360 + Math.floor(turns - deg / 360);
    return [least, least + 1];
  }).filter((n) => n > 1e-6);
  return fits.sort((a, b) => a - b).reduce((best, n) => (Math.abs(n - turns) < Math.abs(best - turns) - 1e-9 ? n : best));
}

// The turns a spring really has, with its legs at their angle.
export const turnsOf = ({ turns, legs, angle }) => (legs && (angle ?? null) !== null ? turnsWithLegs(turns, angle) : turns);

// The length at which the turns touch. The kernel refuses a shorter spring too.
export const shortestCoil = (spring) => spring.wire * (turnsOf(spring) + 1);

// Where the wire of a spring that points along `dir` starts, seen from its axis, and the side of its
// long line. In between X, Y and Z it follows the nearest of them, so a small tilt makes a small change.
function startOf(dir) {
  const sizes = dir.map(Math.abs);
  const k = sizes.indexOf(Math.max(...sizes));
  const { side, line } = STARTS[k];
  const sign = Math.sign(dir[k]);
  return { out: unit(plus(side, dir, -dot(side, dir)).map((v) => v * sign)), line: line * sign };
}

// The mesh of a spring from one end point to the other: { vertices, normals, triangles, lines }, as
// meshGroup of kernel.js gives it. With its ends closer together than its shortest length it stays
// that long, and sticks out past `to`. With both ends in one point it stands along Z.
// `legs` are the lengths of its two straight ends, which go on along the wire.
export function coilMesh(from, to, spring) {
  const { d, wire, legs } = spring;
  const turns = turnsOf(spring);
  const apart = plus(to, from, -1);
  const gap = Math.hypot(...apart);
  const dir = gap > 0 ? unit(apart) : [0, 0, 1];
  const long = Math.max(gap, shortestCoil(spring));
  const { out, line } = startOf(dir);
  const ahead = cross(dir, out);

  const rad = wire / 2;
  const coil = d / 2 - rad;
  const rise = (long - wire) / turns / (2 * Math.PI); // for each radian
  const slant = Math.hypot(coil, rise);
  const [flat, steep] = [coil / slant, rise / slant];

  // The kernel makes the wire in equal parts of at most a turn, with a ring where they meet.
  const parts = Math.ceil(turns);
  const fine = Math.min(PIECES[1], Math.max(PIECES[0], Math.PI * Math.sqrt(coil / wire / (2 * OFF))));
  const pieces = Math.ceil((fine * turns) / parts);
  const coiled = parts * pieces;
  const extra = legs ? 1 : 0; // each leg is one more piece
  const steps = coiled + 2 * extra;

  const tube = (steps + 1) * AROUND;
  const vertices = new Float32Array((tube + 2 * AROUND) * 3);
  const normals = new Float32Array(vertices.length);
  const triangles = new Uint32Array((steps * AROUND * 2 + 2 * (AROUND - 2)) * 3);
  const lines = new Float32Array((steps + (parts + 1 + 2 * extra) * AROUND) * 6);

  const circle = Array.from({ length: AROUND }, (_, j) => (2 * Math.PI * j) / AROUND);
  const [cos, sin] = [circle.map(Math.cos), circle.map(Math.sin)];
  const way = (angle) => [Math.cos(angle), Math.sin(angle)];
  const angleAt = (i) => (2 * Math.PI * turns * Math.min(coiled, Math.max(0, i - extra))) / coiled;
  const alongWire = ([c, s]) => [0, 1, 2].map((k) => (ahead[k] * c - out[k] * s) * flat + dir[k] * steep);

  let at = 0;
  for (let i = 0; i <= steps; i++) {
    const angle = angleAt(i);
    const [c, s] = way(angle);
    const up = rad + rise * angle;
    const past = !legs ? 0 : i === 0 ? -legs[0] : i === steps ? legs[1] : 0;
    const base = plus(from, alongWire([c, s]), past);
    for (let j = 0; j < AROUND; j++) {
      // From the middle of the wire: `cos` away from the axis, and `sin` square to that and to the wire.
      const back = -sin[j] * steep;
      const x = cos[j] * c - back * s;
      const y = cos[j] * s + back * c;
      const z = sin[j] * flat;
      for (let k = 0; k < 3; k++, at++) {
        normals[at] = out[k] * x + ahead[k] * y + dir[k] * z;
        vertices[at] = base[k] + out[k] * (coil * c + rad * x) + ahead[k] * (coil * s + rad * y) + dir[k] * (up + rad * z);
      }
    }
  }

  let corner = 0;
  const triangle = (a, b, c) => {
    triangles[corner++] = a;
    triangles[corner++] = b;
    triangles[corner++] = c;
  };
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < AROUND; j++) {
      const a = i * AROUND + j;
      const b = i * AROUND + ((j + 1) % AROUND);
      // The corners turn around the wire as it climbs: split along the longer way, the sides would be dented.
      triangle(a, a + AROUND, b + AROUND);
      triangle(a, b + AROUND, b);
    }
  }

  // Each flat end has corners of its own, which look along the wire.
  [0, steps].forEach((i, end) => {
    const look = alongWire(way(angleAt(i))).map((v) => (end ? v : -v));
    const first = tube + end * AROUND;
    vertices.copyWithin(first * 3, i * AROUND * 3, (i + 1) * AROUND * 3);
    for (let j = 0; j < AROUND; j++) normals.set(look, (first + j) * 3);
    for (let j = 1; j < AROUND - 1; j++) {
      if (end) triangle(first, first + j + 1, first + j);
      else triangle(first, first + j, first + j + 1);
    }
  });

  let point = 0;
  const drawLine = (a, b) => {
    for (const p of [a, b]) for (let k = 0; k < 3; k++) lines[point++] = vertices[p * 3 + k];
  };
  const top = (line > 0 ? 1 : 3) * (AROUND / 4);
  for (let i = 0; i < steps; i++) drawLine(i * AROUND + top, (i + 1) * AROUND + top);
  const rings = Array.from({ length: parts + 1 }, (_, i) => extra + i * pieces);
  for (const i of legs ? [0, ...rings, steps] : rings) {
    for (let j = 0; j < AROUND; j++) drawLine(i * AROUND + j, i * AROUND + ((j + 1) % AROUND));
  }
  return { vertices, normals, triangles, lines };
}

// ---------- a coil that is turned, or stretched between two pieces ----------
// A turn is given by its rows, and may mirror too.

// The turn that brings one unit vector onto another, as rows.
function turnOnto(a, b) {
  const c = dot(a, b);
  if (c < -1 + 1e-9) { // half a turn, about any line square to it
    const w = unit(cross(a, Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
    return w.map((v, i) => w.map((x, k) => 2 * v * x - (i === k ? 1 : 0)));
  }
  const w = cross(a, b);
  const skew = [[0, -w[2], w[1]], [w[2], 0, -w[0]], [-w[1], w[0], 0]];
  return skew.map((row, i) => row.map((v, k) => (i === k ? c : 0) + v + (w[i] * w[k]) / (1 + c)));
}

export const timesRows = (a, b) => a.map((row) => [0, 1, 2].map((k) => dot(row, b.map((other) => other[k]))));

export const handOf = (rows) => Math.sign(dot(rows[0], cross(rows[1], rows[2]))); // -1 when they mirror

// Writes points, or directions when there is no shift, into `to` from `at` on.
export function putTurned(from, to, at, turn, shift = [0, 0, 0]) {
  if (!turn) return to.set(from, at);
  const [[a, b, c], [d, e, f], [g, h, i]] = turn.rows;
  const [x0, y0, z0] = shift;
  for (let k = 0; k < from.length; k += 3) {
    const [x, y, z] = [from[k], from[k + 1], from[k + 2]];
    to[at + k] = a * x + b * y + c * z + x0;
    to[at + k + 1] = d * x + e * y + f * z + y0;
    to[at + k + 2] = g * x + h * y + i * z + z0;
  }
}

// How a coil modelled along `dir` stands once its ends are at these two points: { rows, long, least, close }. `rows` is
// how its near piece carries it; from there it only tilts, so that it does not twist. `close` is how much
// too near the ends are for `least`, its shortest length.
export function stretchCoil(coil, dir, rows, from, to) {
  const apart = plus(to, from, -1);
  const gap = Math.hypot(...apart);
  const way = unit(rows.map((row) => dot(row, dir)));
  const least = shortestCoil(coil);
  return {
    rows: gap > 1e-3 ? timesRows(turnOnto(way, unit(apart)), rows) : rows,
    long: Math.max(gap, least * (1 + 1e-9)), // the kernel refuses turns that are a rounding error too close
    least,
    close: least - gap,
  };
}

// The mesh of a spring as hung() of kernel.js gives it, once the pieces at its two ends have gone these ways, each as the
// 16 numbers of a matrix, column by column.
export function hungCoil({ from, to, coil, dir, rows }, near, far) {
  const rowsOf = (m) => [0, 1, 2].map((r) => [m[r], m[r + 4], m[r + 8]]);
  const [a, b] = [[near, from], [far, to]].map(([m, p]) => rowsOf(m).map((row, r) => dot(row, p) + m[12 + r]));
  const now = stretchCoil(coil, dir, timesRows(rowsOf(near), rows), a, b);
  return turnedCoil(coil, dir, now.long, now.rows, a);
}

// The mesh of a coil of this length along `dir`, turned by `rows` and with its start at `from`.
export function turnedCoil(coil, dir, long, rows, from) {
  const made = coilMesh([0, 0, 0], dir.map((v) => v * long), coil);
  for (const name of ['vertices', 'normals', 'lines']) putTurned(made[name], made[name], 0, { rows }, name === 'normals' ? undefined : from);
  if (handOf(rows) < 0) made.triangles.reverse(); // mirrored, they would look inwards
  return made;
}
