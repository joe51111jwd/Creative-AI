// Draws a coil spring at any length, fast enough for every frame, where the CAD kernel takes
// seconds. Plain logic with no DOM and no kernel.
//
// A spring is { d, wire, turns }, as in springSolid of kernel.js: `d` is measured over the outside
// of the wire, and so is its length. The wire starts, winds and has its lines where the kernel has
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

// The length at which the turns touch. The kernel refuses a shorter spring too.
export const shortestCoil = ({ wire, turns }) => wire * (turns + 1);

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
export function coilMesh(from, to, { d, wire, turns }) {
  const apart = plus(to, from, -1);
  const gap = Math.hypot(...apart);
  const dir = gap > 0 ? unit(apart) : [0, 0, 1];
  const long = Math.max(gap, shortestCoil({ wire, turns }));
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
  const steps = parts * pieces;

  const tube = (steps + 1) * AROUND;
  const vertices = new Float32Array((tube + 2 * AROUND) * 3);
  const normals = new Float32Array(vertices.length);
  const triangles = new Uint32Array((steps * AROUND * 2 + 2 * (AROUND - 2)) * 3);
  const lines = new Float32Array((steps + (parts + 1) * AROUND) * 6);

  const circle = Array.from({ length: AROUND }, (_, j) => (2 * Math.PI * j) / AROUND);
  const [cos, sin] = [circle.map(Math.cos), circle.map(Math.sin)];
  const way = (angle) => [Math.cos(angle), Math.sin(angle)];

  let at = 0;
  for (let i = 0; i <= steps; i++) {
    const angle = (2 * Math.PI * turns * i) / steps;
    const [c, s] = way(angle);
    const up = rad + rise * angle;
    for (let j = 0; j < AROUND; j++) {
      // From the middle of the wire: `cos` away from the axis, and `sin` square to that and to the wire.
      const back = -sin[j] * steep;
      const x = cos[j] * c - back * s;
      const y = cos[j] * s + back * c;
      const z = sin[j] * flat;
      for (let k = 0; k < 3; k++, at++) {
        normals[at] = out[k] * x + ahead[k] * y + dir[k] * z;
        vertices[at] = from[k] + out[k] * (coil * c + rad * x) + ahead[k] * (coil * s + rad * y) + dir[k] * (up + rad * z);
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
    const [c, s] = way((2 * Math.PI * turns * i) / steps);
    const sign = end ? 1 : -1;
    const look = [0, 1, 2].map((k) => sign * ((ahead[k] * c - out[k] * s) * flat + dir[k] * steep));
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
  for (let i = 0; i <= steps; i += pieces) {
    for (let j = 0; j < AROUND; j++) drawLine(i * AROUND + j, i * AROUND + ((j + 1) % AROUND));
  }
  return { vertices, normals, triangles, lines };
}
