// How alike two built parts are. The display meshes are searched for the best
// way to lay one part on the other, which is quick, and then exact intersections, solid
// by solid, give the score. For a solid where the CAD engine fails at that, the meshes do.
import * as r from 'replicad';

const GRID = 160;
const ALIKE = 0.02; // overlaps read off the mesh that differ less may be the same
const OFF = 0.15; // an exact overlap this far from the one of the meshes is a failed one
const ROUNDING = 1e-3; // an exact overlap this little above 1 is a perfect one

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

export const matrix = (turn) => [0, 1, 2].map((row) => turn.map(([axis, sign]) => (axis === row ? sign : 0)));
export const apply = (m, v) => m.map((row) => dot(row, v));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const minus = (a, b) => a.map((x, i) => x - b[i]);

/** A mesh turned by the `turn` that shapeScore() gives, so that it stands as the truth does. */
export function turnMesh({ vertices: v, triangles }, turn) {
  const m = matrix(turn);
  const vertices = new Float32Array(v.length);
  for (let i = 0; i < v.length; i += 3) vertices.set(apply(m, [v[i], v[i + 1], v[i + 2]]), i);
  return { vertices, triangles };
}

// The model turned, scaled about its box centre and moved onto the truth.
function lay(solid, box, { turn, k, shift }, onto) {
  const m = matrix(turn);
  const trace = m[0][0] + m[1][1] + m[2][2];
  let axis = [m[2][1] - m[1][2], m[0][2] - m[2][0], m[1][0] - m[0][1]];
  // A half turn has no such axis; any column of m + I that is not zero points along it.
  if (trace < -0.5) axis = [0, 1, 2].map((c) => m.map((row, i) => row[c] + (i === c ? 1 : 0))).find((v) => v.some(Boolean));
  let out = solid.clone().translate(box.mid.map((x) => -x));
  if (trace < 2.5) out = out.rotate((Math.acos((trace - 1) / 2) * 180) / Math.PI, [0, 0, 0], axis);
  if (k[0] !== 1) out = out.scale(k[0], [0, 0, 0]);
  return out.translate(shift.map((x, i) => x + onto.mid[i]));
}

const layAll = (list, ...how) => list.map(({ name, solid }) => ({ name, solid: lay(solid, ...how) }));

function sharedVolume(a, b) {
  const common = a.clone().intersect(b.clone());
  return common.solids.length ? r.measureVolume(common) : 0;
}

function exact(a, b) {
  const both = sharedVolume(a, b);
  return both / (r.measureVolume(a) + r.measureVolume(b) - both);
}

// The engine sometimes throws, finds next to nothing in common between two solids that overlap
// well, or finds more than there is. `solids` gives the exact overlap and `meshes` the one to hold it against.
function checked(solids, meshes) {
  let score = NaN;
  try {
    score = solids();
  } catch {
    // such as a boolean that failed: the meshes tell
  }
  const failed = !(score >= 0 && score <= 1 + ROUNDING);
  const seen = Math.min(1, meshes()); // counted in points or cells, so it can end just above 1
  return failed || Math.abs(score - seen) > OFF ? { score: seen, fromMesh: true } : { score: Math.min(1, score), fromMesh: false };
}

const grids = new WeakMap(); // body -> its voxels, for a piece is held against several others
function gridOf(body) {
  if (!grids.has(body)) {
    const { bounds: [lo, hi] } = body.boundingBox;
    grids.set(body, voxels(body.mesh({ tolerance: Math.max(...minus(hi, lo)) / 1000, angularTolerance: 0.3 })));
  }
  return grids.get(body);
}

// The overlap of two bodies where they stand, read off their meshes.
function meshOverlap(a, b) {
  const [A, B] = [gridOf(a), gridOf(b)];
  // For each cell of A along each axis, the cell of B that its middle is in.
  const [xs, ys, zs] = [0, 1, 2].map((k) => Array.from({ length: GRID }, (_, i) => {
    const n = Math.floor((A.box.lo[k] + (i + 0.5) * A.cell[k] - B.box.lo[k]) / B.cell[k]);
    return n >= 0 && n < GRID ? n : -1;
  }));
  let count = 0;
  for (let z = 0; z < GRID; z++) {
    if (zs[z] < 0) continue;
    for (let y = 0; y < GRID; y++) {
      if (ys[y] < 0) continue;
      const from = (z * GRID + y) * GRID;
      const to = (zs[z] * GRID + ys[y]) * GRID;
      for (let x = 0; x < GRID; x++) if (xs[x] >= 0 && A.full[from + x]) count += B.full[to + xs[x]];
    }
  }
  const both = count * A.cell[0] * A.cell[1] * A.cell[2];
  return both / (A.volume + B.volume - both) || 0;
}

const apart = (a, b) => a.boundingBox.isOut(b.boundingBox);

// The solids of some bodies as [{ name, solid }], without the space that one shares with those before it, such as the
// end of a spring that is sunk into an arm. So their volumes add up. A cut that fails leaves the solid as it was.
function solidsOf(bodies) {
  const all = [];
  for (const { group, body, springs = 0 } of bodies) {
    const solids = body.solids.length ? body.solids : [body];
    solids.forEach((whole, i) => {
      const name = `${group || 'fixed'}${i >= solids.length - springs ? ' spring' : ''}`;
      let own = [whole];
      for (const { solid } of [...all]) own = own.flatMap((s) => without(s, solid));
      all.push(...own.map((solid) => ({ name, solid })));
    });
  }
  return all;
}

function without(solid, other) {
  if (apart(solid, other)) return [solid];
  try {
    const volume = r.measureVolume(solid);
    const shared = sharedVolume(solid, other);
    if (shared < volume * 1e-6) return [solid];
    const { solids } = solid.clone().cut(other.clone());
    const left = solids.reduce((sum, s) => sum + r.measureVolume(s), 0);
    return Math.abs(left + shared - volume) < volume * ROUNDING ? solids : [solid];
  } catch {
    return [solid];
  }
}

// The overlap of two lists from solidsOf(). `fromMesh` names the solids of `a` for which the meshes were needed.
// `whole` gives the overlap off the mesh where that is known already, for two parts of one solid each.
function overlap(a, b, whole) {
  const volumes = [a, b].map((list) => list.map(({ solid }) => r.measureVolume(solid)));
  const fromMesh = new Set();
  let both = 0;
  a.forEach((one, i) => b.forEach((other, j) => {
    if (apart(one.solid, other.solid)) return;
    const seen = whole && a.length === 1 && b.length === 1 ? whole : () => meshOverlap(one.solid, other.solid);
    const found = checked(() => exact(one.solid, other.solid), seen);
    if (found.fromMesh) fromMesh.add(one.name);
    both += (found.score * (volumes[0][i] + volumes[1][j])) / (1 + found.score);
  }));
  const all = volumes.flat().reduce((sum, v) => sum + v, 0);
  return { score: Math.min(1, both / (all - both)), fromMesh: [...fromMesh] };
}

// truth and model are what the kernel built, each with its solid as `body`.
// Each score is the best overlap over those 24 turns, so a model in a different
// orientation is not marked wrong for that.
// size:  as modelled, box centre on box centre.
// shape: after one uniform scale and a nudge, so only proportions and features count.
// form:  with each side stretched to fit too, so mostly the features count. Read
//        off the mesh, so a few points low on thin walls.
// fromMesh: for `size` and `shape`, the solids of the truth that had to be read off the mesh, for they could not be
//        compared exactly, such as { size: [], shape: ['fixed spring'] }.
// turn:  how the model is turned for `shape`, for turnMesh().
// poses: finds how the model lies best on the truth, for pieceScore(). More than one when
//        the whole looks about the same from several sides, such as a box with its lid closed.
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
  const iou = (turn, k, shift, of = points) => {
    let inside = 0;
    for (const p of of) {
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
    const both = (inside / of.length) * A.volume;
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
  const [real, its] = [truth, model].map(({ body, bodies }) => solidsOf(Array.isArray(bodies) ? bodies : [{ body }])); // a report only counts them
  const fit = (pose) => overlap(real, layAll(its, B.box, pose, A.box), () => pose.score);
  const asIs = TURNS.map((turn) => ({ turn, k: [1, 1, 1], shift: [0, 0, 0] })).map((p) => ({ ...p, score: iou(p.turn, p.k, p.shift) })).sort((x, y) => y.score - x.score)[0];
  const size = fit(asIs);
  const scaled = search(true);
  const scaledFit = fit(scaled);
  const [best, shape] = scaledFit.score > size.score ? [scaled, scaledFit] : [asIs, size];
  const poses = () => {
    const few = points.filter((_, i) => i % 8 === 0); // enough to tell a good start from a bad one
    // A missing piece moves the box centre and spoils the scale, so each turn also starts flush with every side.
    const each = TURNS.map((turn) => {
      const starts = [1, even, long].flatMap((s) => {
        const room = [0, 1, 2].map((axis) => (A.box.size[axis] - s * B.box.size[turn.findIndex((x) => x[0] === axis)]) / 2);
        const to = room.map((x) => (Math.abs(x) > 1e-3 * long * Math.max(...B.box.size) ? [0, x, -x] : [0]));
        return to[0].flatMap((x) => to[1].flatMap((y) => to[2].map((z) => ({ turn, k: [s, s, s], shift: [x, y, z], score: iou(turn, [s, s, s], [x, y, z], few) }))));
      });
      return starts.reduce((x, y) => (y.score > x.score ? y : x));
    });
    const top = Math.max(...each.map((p) => p.score));
    const climbed = each.filter((p) => p.score > top - 0.15).map((p) => climb({ ...p, score: iou(p.turn, p.k, p.shift) }, true));
    const all = [best, ...climbed];
    const most = Math.max(...all.map((p) => p.score));
    return all.filter((p) => p.score > most - ALIKE).map(({ turn, k, shift }) => ({ turn, k, shift, from: B.box, onto: A.box }));
  };
  return {
    size: size.score,
    shape: shape.score,
    form: Math.min(1, Math.max(shape.score, search(false).score)),
    fromMesh: { size: size.fromMesh, shape: shape.fromMesh },
    turn: best.turn,
    poses,
  };
}

// How alike two joints are, as the share of what is right: the type, the axis, for a
// hinge its line, and the way it opens. Another type gets nothing, for a slide and a
// hinge along one axis do not move alike. `body` is the true piece, `long` the
// longest length of the whole. Beside the `score` stand the numbers it comes from: `off`, the
// degrees between the axes, whichever way they point, and for a hinge `line`, how far its line
// is from the true one as a share of `long`. For another type there is only `wrong`, which names it.
function moveScore(truth, model, body, long) {
  if (!model) return { score: 0 };
  if (truth.type !== model.type) return { score: 0, wrong: `${model.type}, not ${truth.type}` };
  const along = dot(truth.dir, model.dir);
  const axis = Math.abs(along) >= Math.cos((15 * Math.PI) / 180);
  const off = (Math.acos(Math.min(1, Math.abs(along))) * 180) / Math.PI;
  if (truth.type === 'slide') return { score: (1 + axis + (along > 0.5)) / 3, off };
  const { center } = body.clone().rotate(-truth.now, truth.at, truth.dir).boundingBox; // as it is when closed
  // The true hinge line is taken where it passes the piece.
  const reach = dot(minus(center, truth.at), truth.dir);
  const pin = truth.at.map((x, i) => x + truth.dir[i] * reach);
  const away = Math.hypot(...cross(minus(pin, model.at), model.dir));
  const line = away <= long / 10;
  // Which way the middle of the piece sets off. A knob turns on the spot, so there the axis tells.
  const [a, b] = [truth, model].map(({ dir, at }) => cross(dir, minus(center, at)));
  const [p, q] = [a, b].map((v) => Math.hypot(...v));
  const way = Math.min(p, q) > long / 100 ? dot(a, b) / (p * q) : along;
  return { score: (1 + axis + line + (way > 0.5)) / 4, off, line: away / long };
}

const splits = new WeakMap(); // piece -> its solids, for a piece is laid in several poses
function pieceSolids(piece) {
  if (!splits.has(piece)) splits.set(piece, solidsOf([piece]));
  return splits.get(piece);
}

function piecesAt(truth, model, pose) {
  const { turn, k, shift, from, onto } = pose;
  const m = matrix(turn);
  const laid = model.bodies.map((piece) => ({
    group: piece.group,
    own: piece.body,
    body: lay(piece.body, from, pose, onto),
    solids: layAll(pieceSolids(piece), from, pose, onto),
    joint: piece.joint && {
      ...piece.joint,
      dir: apply(m, piece.joint.dir),
      at: piece.joint.at && apply(m, minus(piece.joint.at, from.mid)).map((x, i) => x * k[0] + shift[i] + onto.mid[i]),
    },
  }));
  const pairs = truth.bodies.flatMap((t) => laid.map((l) => ({ t, l, ...(apart(t.body, l.body) ? { score: 0, fromMesh: [] } : overlap(pieceSolids(t), l.solids)) })));
  const match = new Map();
  const used = new Set();
  for (const { t, l, score, fromMesh } of pairs.filter((p) => p.score > 0).sort((x, y) => y.score - x.score)) {
    if (match.has(t) || used.has(l)) continue;
    match.set(t, { l, score, fromMesh });
    used.add(l);
  }
  const long = Math.max(...onto.size);
  return {
    moves: truth.bodies.filter((t) => t.joint).map((t) => ({ group: t.group, ...moveScore(t.joint, match.get(t)?.l.joint, t.body, long), as: match.get(t)?.l.group })),
    pieces: truth.bodies.map((t) => ({ group: t.group, score: match.get(t)?.score ?? 0, fromMesh: match.get(t)?.fromMesh ?? [] })),
    bodies: truth.bodies,
    pairs: [...match].map(([t, { l }]) => ({ truth: t, model: { group: l.group, body: l.own, joint: l.joint } })),
    pose,
  };
}

// Each piece of the truth against the piece of the model that overlaps it most, and how
// that one moves. Both parts also have `bodies` from the kernel. The whole model is laid
// on the truth once, as for `shape`, and no piece is moved on its own. Where the whole
// looks the same from several sides, the pieces tell which it is, and then the joints.
// `as` is the group of the model that was taken for a moving piece. Beside it stand the numbers of moveScore().
// `fromMesh` names the solids of a piece that were read off the meshes, for they could not be compared exactly.
// For tieScore() it also hands out the `bodies` of the truth, the `pairs` that belong together,
// and the `pose` that lays the model on the truth. In a pair the model's body is as it was built,
// and its joint is laid on the truth.
export function pieceScore(truth, model, poses) {
  if (!model.bodies.length) {
    const none = ({ group }) => ({ group, score: 0 });
    return { pieces: truth.bodies.map((t) => ({ ...none(t), fromMesh: [] })), moves: truth.bodies.filter((t) => t.joint).map(none), bodies: truth.bodies, pairs: [], pose: null };
  }
  const tries = (poses ?? shapeScore(truth, model).poses()).map((pose) => piecesAt(truth, model, pose));
  const mean = (list) => list.reduce((sum, x) => sum + x.score, 0) / (list.length || 1);
  const most = Math.max(...tries.map((t) => mean(t.pieces)));
  return tries.filter((t) => mean(t.pieces) > most - 0.005).sort((x, y) => mean(y.moves) - mean(x.moves))[0];
}

// The thing with every joint at the value that `valueOf` gives, as far as its ends allow. The thing itself stays as it is.
function standingAt(thing, valueOf, build) {
  const joints = thing.part.joints.map((j) => ({ ...j, now: Math.min(Math.max(valueOf(j), j.min), j.max) }));
  if (joints.every((j, i) => j.now === thing.part.joints[i].now)) return thing;
  const part = { ...thing.part, joints };
  return { part, out: build(part) };
}

// -1 for a joint that opens towards its lower end. The kernel turns the `dir` of such a joint around.
const wayOf = (j) => (Math.abs(j.min) > Math.abs(j.max) ? -1 : 1);

// The model with its joints in the pose of the true part. Pieces are modelled where their joints stand at 0, so both
// are laid on each other like that to see which belong together. A joint without a partner of its kind stays at 0.
function inTruePose(truth, model, build) {
  if (!truth.part.joints?.length || !model.part.joints?.length) return model;
  const zero = standingAt(model, () => 0, build);
  if (truth.part.joints.every((j) => !j.now)) return zero;
  const { pairs, pose } = pieceScore(standingAt(truth, () => 0, build).out, zero.out);
  const values = new Map(pairs.filter((p) => p.truth.joint && p.truth.joint.type === p.model.joint?.type).map(({ truth: { group, joint }, model: its }) => {
    const [real, own] = [[truth, group], [model, its.group]].map(([{ part }, name]) => part.joints.find((j) => j.group === name));
    const way = wayOf(real) * wayOf(own) * (dot(joint.dir, its.joint.dir) < 0 ? -1 : 1);
    return [its.group, (way * real.now) / (real.type === 'slide' ? pose.k[0] : 1)];
  }));
  return standingAt(model, (j) => values.get(j.group) ?? 0, build);
}

/**
 * shapeScore() of the model with its joints in the pose of the true part, so that a lid that was only left open costs
 * nothing. `truth` and `model` are { part, out }: the part as JSON, and what the kernel built of it with its `body` and
 * `bodies`. `build` makes such an `out` of a part. Beside the scores stand `asLeft`, those of the model as it was
 * left, and `posed`, the { part, out } that was scored. A true part without joints is scored as it was left.
 * A kernel hands out the bodies of what it built last, so where this built anything it ends by building `model` again.
 */
export function posedScore(truth, model, build) {
  const asLeft = shapeScore(truth.out, model.out);
  let last = model.part;
  const posed = inTruePose(truth, model, (part) => build(last = part));
  if (last !== model.part) build(model.part);
  return { ...(posed === model ? asLeft : shapeScore(truth.out, posed.out)), asLeft, posed };
}

/**
 * posedScore() of a `part`, whatever `kernel` built before. A report only counts its bodies, and the kernel hands out
 * those of its last build, so each build here takes its own along at once. `left` is the model as it was left, with its
 * bodies, and the kernel ends with that one. A model without a body scores 0.
 */
export function modelScore(truth, part, kernel) {
  const build = (one) => {
    const out = kernel.build(one, { fine: true });
    return out.empty ? { ...out, bodies: [] } : { ...out, body: kernel.body().clone(), bodies: kernel.bodies() };
  };
  const left = build(part);
  if (left.empty) return { size: 0, shape: 0, form: 0, asLeft: { shape: 0 }, posed: { part, out: left }, left };
  const scores = posedScore(truth, { part, out: left }, build);
  kernel.build(part, { fine: true });
  return { ...scores, left };
}

// How far each moving piece goes in the true part and in Claude's: degrees, or mm at the size of its own
// part. `moves` are those of pieceScore().
export function limitsText(truth, part, moves) {
  const limits = (joint) => (joint ? `${joint.type ?? 'hinge'} ${joint.min} to ${joint.max}` : 'none');
  const of = ({ joints = [] }, group) => limits(joints.find((j) => j.group === group));
  return moves.map(({ group, as }) => `${group}: ${of(truth, group)}, Claude ${of(part, as)}`).join('; ') || '-';
}

// How far the axis of each joint is from the true one, once the model is laid on the truth.
// `moves` are those of pieceScore().
export function axisText(moves) {
  const text = ({ off, line, wrong }) => {
    if (off === undefined) return wrong ?? 'none';
    return `${+off.toFixed(1)}° off${line === undefined ? '' : `, line ${+(line * 100).toFixed(1)}% off`}`;
  };
  return moves.map((move) => `${move.group}: ${text(move)}`).join('; ') || '-';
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
