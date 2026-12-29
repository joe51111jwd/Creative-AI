// The room that the pieces of a model need while they move. Plain logic with no DOM.
import { boxAround } from './apart.js';
import { still } from './glb.js';
import { chainOf, pointAt } from './linkage.js';

const TURN = 5; // degrees that a piece turns at most between two looks at where it is

const cornersOf = (box) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [0, 1, 2].map((k) => box[(i >> k) & 1][k]));

// The box around a group with every joint at 0, from its triangles, [first, count], in a mesh that was
// built with the joints at `values`. Turning back the box of that pose would give a larger one.
export function restBox({ joints }, values, group, { vertices, triangles }, [first, count]) {
  // The turn back is the same for every point, so it is worked out once: a large model has very many.
  const [origin, ...ends] = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]].map((p) => pointAt(joints, values, group, p));
  const rows = ends.map((end) => end.map((v, k) => v - origin[k]));
  const box = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (let i = first * 3; i < (first + count) * 3; i++) {
    const p = triangles[i] * 3;
    const [x, y, z] = [vertices[p] - origin[0], vertices[p + 1] - origin[1], vertices[p + 2] - origin[2]];
    for (let k = 0; k < 3; k++) {
      const v = rows[k][0] * x + rows[k][1] * y + rows[k][2] * z;
      if (v < box[0][k]) box[0][k] = v;
      if (v > box[1][k]) box[1][k] = v;
    }
  }
  return box;
}

// The box around every place the groups reach, also between two moments. Each group is { name, box }
// with its box where every joint is at 0; `mechanism` and `moments` are those of writeGLB().
export function sweptBox(groups, { joints }, moments) {
  const stands = moments.length ? moments : [still(joints)];
  return boxAround(groups.flatMap(({ name, box }) => {
    const chain = chainOf(joints, name);
    const hinges = chain.filter((j) => j.type !== 'slide');
    const corners = cornersOf(box);
    const placesAt = (values) => corners.map((p) => pointAt(joints, values, name, p));
    let last = placesAt(stands[0].values);
    const boxes = last.map((p) => [p, p]);
    for (let i = 1; i < stands.length; i++) {
      const [from, to] = [stands[i - 1].values, stands[i].values];
      const turn = hinges.reduce((sum, j) => sum + Math.abs(to[j.id] - from[j.id]), 0);
      const steps = Math.max(1, Math.ceil(turn / TURN));
      for (let s = 1; s <= steps; s++) {
        const next = placesAt(Object.fromEntries(chain.map(({ id }) => [id, from[id] + (to[id] - from[id]) * (s / steps)])));
        next.forEach((p, c) => {
          // On its way a turning point bulges out past the straight line between the two places.
          const bulge = (Math.hypot(...p.map((v, k) => v - last[c][k])) * (turn / steps) * Math.PI) / 180 / 4;
          for (const q of [last[c], p]) boxes.push([q.map((v) => v - bulge), q.map((v) => v + bulge)]);
        });
        last = next;
      }
    }
    return boxes;
  }));
}
