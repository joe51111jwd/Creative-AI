// The outline of a cam from the movement it has to make: no CAD kernel and no DOM.
// The follower has a roller and slides straight away from the axis of the cam. Seen from the cam the middle of that
// roller goes round it, and the outline runs inside that path at the roller's radius.

import { followed, mechanismOf } from './linkage.js';

const RAD = Math.PI / 180;
const STEP = 2; // degrees between two points of the outline, at most
const FEWEST = 8; // points between two places of the table, or less in a table that is long itself
const ENOUGH = 720; // points all round
const SHARPEST = 0.01; // how far the outline has to go on for each mm that the roller does, or it has a corner there
const OFF = 1e-3; // mm that the roller may seem to cut in, as the path is looked at in points
const ROUNDING = 10; // a diameter that had to grow is rounded up to a tenth of a mm
const LARGEST = 1000; // times the size asked for: a table that needs a larger cam is a mistake

const dot = (a, b) => a.reduce((sum, v, k) => sum + v * b[k], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * What moves a cam step, with the sizes worked out: { table, at, dir, out, side }. The cam turns about `dir` through `at`,
 * and the follower stands on the side `out`, a quarter turn before `side`. Throws in plain words when its tie does not fit a cam.
 */
export function camDrive(f, part) {
  if (!f.tie) throw new Error('it needs "tie", the id of the tie whose "follows" table it has to make');
  const tie = part.ties?.find((t) => t.id === f.tie);
  if (!tie) throw new Error(`there is no tie "${f.tie}" to take its movement from`);
  if (!tie.follows) throw new Error(`tie "${f.tie}" has no "follows" table to draw a cam from`);
  const pair = tie.joints.map((id) => part.joints?.find((j) => j.id === id));
  const lost = pair.findIndex((j) => !j);
  if (lost >= 0) throw new Error(`tie "${f.tie}" names joint "${tie.joints[lost]}", which is not in the part`);
  const { joints: [turn, slide], ties: [{ follows: table }] } = mechanismOf({ ...part, joints: pair, ties: [tie] });
  if (turn.type === 'slide') throw new Error(`the first joint of tie "${f.tie}" must turn the cam, but "${turn.id}" slides`);
  if (slide.type !== 'slide') throw new Error(`the follower of a cam must slide, but joint "${slide.id}" turns`);
  if ((f.group ?? '') !== turn.group) throw new Error(`it must be in group "${turn.group}", which joint "${turn.id}" turns`);
  if (Math.abs(dot(turn.dir, slide.dir)) > 1e-3) throw new Error(`joint "${slide.id}" must slide square to the axis of joint "${turn.id}"`);
  const [[start, first], [end, last]] = [table[0], table.at(-1)];
  const rounds = 360 / (end - start);
  if (Math.abs(rounds - Math.round(rounds)) > 1e-6 || Math.abs(last - first) > 1e-6) {
    throw new Error(`the table of tie "${f.tie}" must go on for a full turn of 360 degrees and end at the height it starts from`);
  }
  return { table, at: turn.at, dir: turn.dir, out: slide.dir, side: cross(turn.dir, slide.dir) };
}

// Where the follower stands all round the turn, as { angle, lift, slope }, in radians and in mm above its lowest place.
// Every place of the table is among them.
function liftsOf(table) {
  const wide = table.at(-1)[0] - table[0][0];
  const rounds = Math.round(360 / wide);
  const least = Math.min(FEWEST, Math.ceil(ENOUGH / (rounds * (table.length - 1))));
  const low = Math.min(...table.map(([, height]) => height)); // it never goes past the places of its table
  return Array.from({ length: rounds }, (_, round) => table.slice(1).flatMap(([to], i) => {
    const from = table[i][0];
    const count = Math.max(least, Math.ceil((to - from) / STEP));
    return Array.from({ length: count }, (_, k) => {
      const place = from + ((to - from) * k) / count;
      const { value, slope } = followed(table, place);
      return { angle: (place + round * wide) * RAD, lift: value - low, slope: slope / RAD };
    });
  })).flat();
}

// The outline with this smallest radius, or null when it would cross itself, as then the roller cuts into it somewhere.
function outlineAt(lifts, least, roller) {
  const spots = lifts.map(({ angle, lift, slope }) => {
    const far = least + roller + lift;
    const [x, y] = [Math.cos(angle), -Math.sin(angle)]; // as the cam turns on, the follower goes back round it
    const long = Math.hypot(far, slope);
    const [out, back] = [far / long, slope / long]; // square to the path of the roller
    return { middle: [far * x, far * y], touch: [far * x - roller * (out * x - back * y), far * y - roller * (out * y + back * x)] };
  });
  const goesOn = spots.every(({ middle, touch }, i) => {
    const next = spots[(i + 1) % spots.length];
    const way = [next.middle[0] - middle[0], next.middle[1] - middle[1]];
    return (next.touch[0] - touch[0]) * way[0] + (next.touch[1] - touch[1]) * way[1] > SHARPEST * dot(way, way);
  });
  if (!goesOn) return null;
  const near = Math.max(roller - OFF, 0) ** 2;
  const isClear = spots.every(({ touch: [x, y] }) => spots.every(({ middle }) => (middle[0] - x) ** 2 + (middle[1] - y) ** 2 >= near));
  return isClear ? spots.map(({ touch }) => touch) : null;
}

/**
 * The closed outline of a cam round [0, 0] for a table as tableOf() gives it, as { d, points }. The follower stands along
 * +X, and the second direction is a quarter turn further the way the cam turns. `d` is the smallest diameter, which
 * is larger than asked for when the table is too steep for that.
 */
export function camOutline({ table, d, roller }) {
  if (!(d > 0)) throw new Error('the smallest diameter of a cam must be more than 0');
  if (!(roller > 0)) throw new Error('the roller of a cam must be more than 0 across');
  const lifts = liftsOf(table);
  const at = (across) => outlineAt(lifts, across / 2, roller / 2);
  const asked = at(d);
  if (asked) return { d, points: asked };
  const most = LARGEST * (d + roller + Math.max(...lifts.map(({ lift }) => lift)));
  let [low, high] = [d, 2 * d];
  while (!at(high)) {
    if (high > most) throw new Error('its table is too steep for a cam of any size: spread the rise over more degrees');
    [low, high] = [high, 2 * high];
  }
  while (high - low > 0.1 / ROUNDING) {
    const middle = (low + high) / 2;
    if (at(middle)) high = middle;
    else low = middle;
  }
  for (let tenths = Math.ceil(high * ROUNDING); ; tenths++) {
    const points = at(tenths / ROUNDING);
    if (points) return { d: tenths / ROUNDING, points };
  }
}
