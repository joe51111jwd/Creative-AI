// Where the pieces of a model go when it is taken apart. Plain logic with no DOM.

import { isFixed, jointAxis } from './model.js';

const GAP = 0.06; // between two boxes, as a share of the size of the whole model
const MIDDLE = 0.01; // as near to the middle of the fixed body, as a share of its size, counts as in the middle

const diagonal = ([a, b]) => Math.hypot(...a.map((v, k) => b[k] - v));

export const boxAround = (boxes) => [Math.min, Math.max].map((most, end) => [0, 1, 2].map((k) => most(...boxes.map((b) => b[end][k]))));
export const shiftBox = (box, shift) => box.map((p) => p.map((v, k) => v + shift[k]));

// The axis of a joint as a unit vector. One from jointsOf() has it worked out with the sizes of the part, as all 0 when that failed.
const along = (joint) => joint.dir ?? jointAxis(joint.axis);

// A direction after a turn about the unit vector `u`.
function turnDir(v, u, degrees) {
  const [sin, cos] = [Math.sin(degrees * Math.PI / 180), Math.cos(degrees * Math.PI / 180)];
  const dot = v.reduce((sum, x, k) => sum + x * u[k], 0);
  const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  return v.map((x, k) => x * cos + cross[k] * sin + u[k] * dot * (1 - cos));
}

// The way a slide opens, turned along with the pieces that carry it.
function slideDir(joint, joints) {
  const opens = Math.abs(joint.min) > Math.abs(joint.max) ? -1 : 1; // it may open towards its lower end
  let dir = along(joint).map((v) => v * opens);
  const met = new Set([joint]);
  for (let j = joint; (j = joints.find((x) => x.group === j.on)) && !met.has(j);) {
    met.add(j);
    if (j.type !== 'slide' && !isFixed(j)) dir = turnDir(dir, along(j), j.now);
  }
  return dir;
}

// The direction in which a piece leaves the fixed body, and how far out it lies that way already.
function wayOut(piece, fixed, joints) {
  const off = [0, 1, 2].map((k) => (piece.box[0][k] + piece.box[1][k] - fixed.box[0][k] - fixed.box[1][k]) / 2);
  const joint = joints.find((j) => j.group === piece.name);
  const far = off.map(Math.abs);
  const most = Math.max(...far);
  const dir = joint?.type === 'slide' && along(joint).some(Boolean) ? slideDir(joint, joints)
    : most <= diagonal(fixed.box) * MIDDLE ? [0, 0, 1]
      : off.map((v, k) => (k === far.indexOf(most) ? Math.sign(v) : 0));
  return { dir, out: off.reduce((sum, v, k) => sum + v * dir[k], 0) };
}

// How far a box has to go in a direction to lie `gap` clear of another.
const toClear = (box, dir, other, gap) => Math.min(...dir.map((d, k) => {
  if (Math.abs(d) < 1e-6) return Infinity;
  return d > 0 ? (other[1][k] + gap - box[0][k]) / d : (other[0][k] - gap - box[1][k]) / d;
}));

// The group that the others are taken away from.
export const fixedOf = (groups, joints = []) => groups.find((g) => !g.name) ?? groups.find((g) => !joints.some((j) => j.group === g.name)) ?? groups[0];

// How far each group ({name, box}) moves, in the same order, so that no box touches another.
export function spreadOut(groups, joints = []) {
  const fixed = fixedOf(groups, joints);
  const gap = diagonal(boxAround(groups.map((g) => g.box))) * GAP;
  const placed = [fixed.box];
  const shifts = new Map([[fixed, [0, 0, 0]]]);
  // The innermost goes first, so that what lay over it stays over it.
  const others = groups.filter((g) => g !== fixed).map((g) => ({ g, ...wayOut(g, fixed, joints) })).sort((a, b) => a.out - b.out);
  for (const { g, dir } of others) {
    let shift = [0, 0, 0];
    const near = (other) => {
      const box = shiftBox(g.box, shift);
      return [0, 1, 2].every((i) => box[0][i] < other[1][i] + gap * 0.999 && other[0][i] < box[1][i] + gap * 0.999);
    };
    for (let other; (other = placed.find(near));) {
      const far = toClear(g.box, dir, other, gap);
      shift = dir.map((d) => d * far);
    }
    placed.push(shiftBox(g.box, shift));
    shifts.set(g, shift);
  }
  return groups.map((g) => shifts.get(g));
}
