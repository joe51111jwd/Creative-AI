// Whether pieces that are tied together move together in the model as they do in the true part:
// a crank that leaves its piston standing still gets nothing here, however right each joint is.
import * as r from 'replicad';
import { arrived, drive, mechanismOf, pointAt } from '../src/linkage.js';
import { driversIn } from '../src/motion.js';
import { apply, matrix } from './shape-score.mjs';

const PLACES = 5; // on the way of a joint, where the pieces are compared
const OFF = 0.25; // of how far the true piece has gone: a piece that is further off goes another way

const minus = (a, b) => a.map((x, i) => x - b[i]);
const plus = (a, b) => a.map((x, i) => x + b[i]);
const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);
const far = (moves) => Math.hypot(...moves.flat());
const farthest = (steps, pick) => Math.max(...steps.map((moves) => Math.max(...pick(moves).map((v) => Math.hypot(...v)))));
const AXES = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

// Points of a piece where the joints stand at `values`, taken back to where it was modelled.
function asModelled(joints, values, group, points) {
  const origin = pointAt(joints, values, group, [0, 0, 0]);
  const rows = AXES.map((axis) => minus(pointAt(joints, values, group, axis), origin));
  return points.map((p) => rows.map((row) => dot(row, minus(p, origin))));
}

// The middle of a piece, which stays the same however it is turned, and one point off it for each of
// `arms`. Those point that way at the start, so that only how far it turns from there counts.
function pointsOf({ joints }, { group, body }, start, arms) {
  const now = Object.fromEntries(joints.map((j) => [j.id, j.now]));
  const [mid] = asModelled(joints, now, group, [r.measureShapeVolumeProperties(body).centerOfMass]);
  const first = pointAt(joints, start, group, mid);
  return [mid, ...asModelled(joints, start, group, arms.map((arm) => plus(first, arm)))];
}

const goesRound = (j) => j.type !== 'slide' && j.max - j.min >= 360;

// Moves a joint to each share of its way, or the other way along with `back`: from one end to
// the other, or once around from where it was modelled when it can. Gives where all joints
// stand at first and at each place, null for a place that cannot be reached.
function walk(mechanism, id, shares, back = false) {
  const j = mechanism.joints.find((x) => x.id === id);
  const goal = (share) => {
    if (!goesRound(j)) return back ? j.max - share * (j.max - j.min) : j.min + share * (j.max - j.min);
    const to = share * (back ? -360 : 360);
    return to > j.max ? to - 360 : to < j.min ? to + 360 : to;
  };
  let { values } = drive(mechanism, Object.fromEntries(mechanism.joints.map((x) => [x.id, 0])), id, goal(0));
  const start = values;
  const places = shares.map((share) => {
    ({ values } = drive(mechanism, values, id, goal(share)));
    return arrived(values[id], goal(share)) ? values : null;
  });
  return { start, places };
}

// How far and which way each of the points has gone since the start.
const movesOf = ({ joints }, group, points, start, values) => points.map((p) => minus(pointAt(joints, values, group, p), pointAt(joints, start, group, p)));

// The true pieces that a tie moves when the joint `id` goes its way, each with its moves at every place.
function followers(mechanism, bodies, id, shares, long) {
  const { start, places } = walk(mechanism, id, shares);
  const reached = shares.filter((_, i) => places[i]);
  const there = places.filter(Boolean);
  const pieces = there.length === 0 ? [] : bodies.flatMap((piece) => {
    const { bounds: [lo, hi] } = piece.body.boundingBox;
    const reach = Math.hypot(...minus(hi, lo)) / 2;
    const arms = AXES.map((axis) => axis.map((x) => x * reach));
    const points = pointsOf(mechanism, piece, start, arms);
    const steps = there.map((values) => movesOf(mechanism, piece.group, points, start, values));
    // Without its tie a piece stays, or only rides along on what carries it.
    const loose = there.map((values) => movesOf(mechanism, piece.group, points, start, { ...start, [id]: values[id] }));
    if (steps.every((moves, i) => far(moves.map((v, k) => minus(v, loose[i][k]))) < long / 1000)) return [];
    // The middle of a gear stays where it is, so there the points around it tell how it turns.
    const spins = farthest(steps, (m) => m.slice(0, 1)) < farthest(steps, (m) => m.slice(1)) / 4;
    const kept = spins ? steps : steps.map((moves) => moves.slice(0, 1));
    return [{ piece, arms: spins ? arms : [], steps: kept, most: Math.max(...kept.map(far)) }];
  });
  return { shares: reached, pieces };
}

/**
 * The share, from 0 to 1, of the pieces moved by a tie and the places on their way where the
 * partner in the model has gone as far and the same way. `truth` and `model` are the parts as
 * JSON, `found` is what pieceScore() gives for them. Null for a true part in which no tie moves anything.
 */
export function tieScore(truth, model, found) {
  if (!truth.ties?.length) return null;
  if (!model.ties?.length || !found.pairs.length) return 0;
  const { pairs, pose, bodies } = found;
  const real = mechanismOf(truth);
  const turn = matrix(pose.turn);
  const back = [0, 1, 2].map((c) => turn.map((row) => row[c]));
  const size = pose.k[0];
  const partner = (group) => pairs.find((p) => p.truth.group === group);

  const agreeing = (id, { shares, pieces }) => {
    const none = pieces.flatMap(({ steps }) => steps.map(() => false));
    const lead = partner(real.joints.find((j) => j.id === id).group);
    if (!lead?.model.joint) return none;
    try {
      const made = mechanismOf(model);
      const leader = made.joints.find((j) => j.group === lead.model.group);
      const { start, places } = walk(made, leader.id, shares, dot(lead.truth.joint.dir, lead.model.joint.dir) < 0);
      return pieces.flatMap(({ piece, arms, steps, most }) => {
        const its = partner(piece.group)?.model;
        if (!its) return steps.map(() => false);
        const points = pointsOf(made, its, start, arms.map((arm) => apply(back, arm).map((x) => x / size)));
        return steps.map((moves, i) => {
          if (!places[i]) return false;
          const laid = movesOf(made, its.group, points, start, places[i]).map((v) => apply(turn, v).map((x) => x * size));
          return far(moves.map((v, k) => minus(v, laid[k]))) <= Math.max(OFF * far(moves), most / 20);
        });
      });
    } catch {
      return none; // such as a tie to a joint or a size that is gone
    }
  };

  const shares = (j) => Array.from({ length: PLACES }, (_, i) => (i + 1) / (goesRound(j) ? PLACES + 0.5 : PLACES)); // all the way around it would be back where it began
  const agree = driversIn(real, bodies.map((b) => b.group)).flatMap(({ id }) => {
    const way = shares(real.joints.find((j) => j.id === id));
    return agreeing(id, followers(real, bodies, id, way, Math.max(...pose.onto.size)));
  });
  return agree.length ? agree.filter(Boolean).length / agree.length : null;
}
