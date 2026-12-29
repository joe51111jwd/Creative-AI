// The surface of a ball in six patches that lie like the sides of a cube. Cutting a hole into an egg
// shape works out where the hole meets each patch it is near. That is slowest at a pole and along a
// border, so there are no poles, and the borders lie away from the middle of each side.

const SPANS = 16; // each patch is a cubic with so many spans each way, and off a true ball by a millionth of its radius
const EDGE = Math.PI / 4;

// The cubic B-splines that are not 0 at t: their values, with zeros for the others.
function basis(t, flat, count) {
  let i = 3;
  while (i < count - 1 && t >= flat[i + 1]) i++;
  let values = [1];
  for (let d = 1; d <= 3; d++) {
    const next = Array(d + 1).fill(0);
    values.forEach((v, k) => {
      const [low, high] = [flat[i - d + 1 + k], flat[i + 1 + k]];
      const part = (t - low) / (high - low);
      next[k] += (1 - part) * v;
      next[k + 1] += part * v;
    });
    values = next;
  }
  return Array.from({ length: count }, (_, k) => values[k - i + 3] ?? 0);
}

// Solves matrix * x = rows, where each row is a list. Such a matrix of B-splines needs no swapping of rows.
function solve(matrix, rows) {
  const all = matrix.map((line, i) => [...line, ...rows[i]]);
  all.forEach((line, i) => {
    const pivot = line[i];
    line.forEach((v, k) => { line[k] = v / pivot; });
    all.forEach((other, j) => {
      const by = other[i];
      if (j !== i && by) line.forEach((v, k) => { other[k] -= by * v; });
    });
  });
  return all.map((line) => line.slice(matrix.length));
}

const turned = (table) => table[0].map((_, k) => table.map((line) => line[k]));

// { knots, sides }: the different knots of the patches, the same both ways, and for each patch its poles
// as rows of [x, y, z], on a ball with a radius of 1.
export function ballSides() {
  const step = (2 * EDGE) / SPANS;
  const knots = Array.from({ length: SPANS + 1 }, (_, i) => -EDGE + i * step);
  const flat = [...Array(3).fill(-EDGE), ...knots, ...Array(3).fill(EDGE)];
  const spots = [-EDGE, -EDGE + step / 3, ...knots.slice(1, -1), EDGE - step / 3, EDGE];
  const matrix = spots.map((t) => basis(t, flat, spots.length));
  // Equal steps of a and b are nearly equal steps on the ball.
  const onBall = (a, b) => [Math.tan(a), Math.tan(b), 1].map((v) => v / Math.hypot(Math.tan(a), Math.tan(b), 1));
  const [x, y, z] = [0, 1, 2].map((k) => turned(solve(matrix, turned(solve(matrix, spots.map((a) => spots.map((b) => onBall(a, b)[k])))))));
  const sides = [0, 1, 2].flatMap((axis) => [1, -1].map((sign) => x.map((line, i) => line.map((_, j) => {
    const pole = [];
    pole[axis] = sign * z[i][j];
    pole[(axis + 1) % 3] = sign * x[i][j];
    pole[(axis + 2) % 3] = y[i][j];
    return pole;
  }))));
  return { knots, sides };
}
