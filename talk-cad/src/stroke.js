// How far a piece goes that a tie moves, such as a piston on a crank: its stroke. The limits of its own joint are
// only wide ones, so this is measured by moving what drives it.
import { drive, idsOf, mechanismOf } from './linkage.js';
import { goesBothWays, movedBy } from './model.js';
import { driversOf, roundOf, wholeTurns } from './motion.js';

const STEP = 4; // degrees that a driver turns at a time
const MOVED = 0.05; // mm or degrees: less than this is no movement
const FINER = 20; // steps on either side of an end, to find it between two moments

const turns = (j) => j.type !== 'slide' && !j.rise;
const rangeOf = (poses, id) => poses.reduce(([low, high], { [id]: v }) => [Math.min(low, v), Math.max(high, v)], [Infinity, -Infinity]);
const spanOf = (poses, id) => rangeOf(poses, id).reduce((low, high) => high - low);

// Where the joints stand while `by` turns on from `start`, until all is as it was or else from one end of its way to the other.
// Null when that way has no real end, as for a wheel from -360 to 360 degrees.
function turnedOn(mechanism, start, by) {
  const ways = [1, -1].map((way) => {
    const poses = [start];
    for (let k = 1; ; k++) {
      const to = start[by.id] + way * k * STEP;
      const { values, stuck } = drive(mechanism, poses.at(-1), by.id, to);
      poses.push(values);
      if (stuck || to >= by.max || to <= by.min) break;
      if ((k * STEP) % 360 === 0 && wholeTurns(mechanism, start, values)) break;
    }
    return poses;
  });
  const around = ways.find((poses) => poses.length > 1 && Math.abs(poses.at(-1)[by.id] - start[by.id]) > 360 - MOVED && wholeTurns(mechanism, start, poses.at(-1)));
  if (around) return around;
  const endless = by.max - by.min === 360 || (goesBothWays(by) && by.max - by.min > 360);
  return endless ? null : [...ways[1].slice(1).reverse(), ...ways[0]];
}

// The end of the way of the joint `id` near the place `i` of `poses`, upwards for `sign` 1 and downwards for -1.
function endNear(mechanism, poses, i, by, id, sign) {
  const wide = Math.max(...[poses[i - 1], poses[i + 1]].filter(Boolean).map((pose) => Math.abs(pose[by.id] - poses[i][by.id])));
  let end = poses[i][id];
  for (const way of [1, -1]) {
    let now = poses[i];
    for (let k = 1; k <= FINER; k++) {
      const { values, stuck } = drive(mechanism, now, by.id, poses[i][by.id] + (way * wide * k) / FINER);
      now = values;
      if ((now[id] - end) * sign > 0) end = now[id];
      if (stuck) break;
    }
  }
  return end;
}

// The ties without those that only take something else along, such as a gear on the same crank, which may take many turns to be back.
function tiesFor({ joints, ties = [] }, id) {
  const spare = ties.find((tie) => tie.joints && movedBy(tie) !== id && !ties.some((other) => other !== tie && idsOf(other, joints).includes(movedBy(tie))));
  return spare ? tiesFor({ joints, ties: ties.filter((tie) => tie !== spare) }, id) : ties;
}

function measured(part, id) {
  const mechanism = mechanismOf(part);
  const joint = mechanism.joints.find((j) => j.id === id);
  const round = roundOf(part, [joint.group]);
  if (!round) return null;
  let poses = round.moments.map(({ values }) => values);
  const drivers = driversOf(part).filter((j) => j.id !== id && spanOf(poses.filter((pose, i) => i && Math.abs(pose[j.id] - poses[i - 1][j.id]) > 1e-6), id) > MOVED);
  if (drivers.length !== 1) return null; // with two that move it, its way is not that of either
  const [by] = drivers;
  const net = (of) => Math.abs(poses.at(-1)[of] - poses[0][of]);
  if (net(by.id) < MOVED) {
    // It began and ended as modelled, where a table may not hold yet.
    const start = drive(mechanism, poses[1], by.id, poses[0][by.id]).values;
    poses = [start, ...poses.slice(1, -1), start];
  }
  // A round goes back after one turn when not all is as it was by then, as with a screw or a gear in between.
  if (turns(by) && spanOf(poses, by.id) > 360 - MOVED && net(by.id) < MOVED) poses = turnedOn(mechanism, poses[0], by);
  if (!poses) return null;
  if (turns(joint) && net(by.id) > 360 - MOVED && net(id) > 360 - MOVED) return null;
  const [low, high] = rangeOf(poses, id).map((end, i) => endNear(mechanism, poses, poses.findIndex((pose) => pose[id] === end), by, id, i ? 1 : -1));
  return high - low < MOVED || (turns(joint) && high - low > 360 - MOVED) ? null : { far: high - low, by };
}

// How `far` the joint `id` goes from one end of its way to the other, in mm or degrees, and the joint `by` which it is moved.
// Null when it goes round, when nothing or more than one thing moves it, and when it cannot be worked out. An order that was
// set to play does not count, as that may show only a part of the way.
export function wayOf(part, id) {
  try {
    return measured({ ...part, ties: tiesFor(part, id), motion: undefined }, id);
  } catch {
    return null; // such as a size that is missing
  }
}
