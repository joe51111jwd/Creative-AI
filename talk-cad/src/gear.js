// The outline of a spur gear with involute teeth, as plain points: no CAD kernel and no DOM.
// Angles are in radians, counted from the first sketch direction: X, or Y for a gear on an X axis.
// With turn 0 the middle of a tooth lies exactly on that direction.

const PRESSURE = Math.PI / 9; // 20 degrees
const TIP = 1; // modules that a tooth goes out past the pitch circle
const ROOT = 1.25; // and the space beside it goes in
const FEWEST = 6;
const MOST = 300; // each tooth has several faces, so more would take the engine too long
const STEPS = 8; // a curved piece of a flank goes through so many points and one more
const THINNEST = 0.01; // mm, half of a tooth where it is thinnest

export const PLAY = 0.1; // mm between the teeth of two gears; each gives half of it

const involute = (angle) => Math.tan(angle) - angle;

// The outside diameter of a step, as an expression of its sizes.
export const gearAcross = ({ teeth, module }) => `(${module})*((${teeth})+${2 * TIP})`;

function check({ teeth, module, bore, play }) {
  if (!(module > 0)) throw new Error('module must be more than 0');
  if (Math.abs(teeth - Math.round(teeth)) > 1e-6) throw new Error(`a gear needs a whole number of teeth, not ${+teeth.toFixed(3)}`);
  if (Math.round(teeth) < FEWEST) throw new Error(`a gear needs at least ${FEWEST} teeth, not ${Math.round(teeth)}`);
  if (Math.round(teeth) > MOST) throw new Error(`a gear can have at most ${MOST} teeth, not ${Math.round(teeth)}`);
  if (bore < 0) throw new Error('bore must not be less than 0');
  if (play < 0) throw new Error('play must not be less than 0');
  const root = module * (Math.round(teeth) - 2 * ROOT);
  if (bore >= root - 1e-6) throw new Error(`a bore of ${+bore.toFixed(2)} mm reaches the roots of the teeth, which are ${+root.toFixed(2)} mm across: make it smaller, or use more teeth or a larger module`);
}

// One flank from the root to the tip, as pieces of [radius, half the angle of the tooth there]. Each piece ends where the
// next one starts. A gear with few teeth is cut away near the roots, as far as the tips of any other gear, or of a
// straight rack, reach in there. Without that they would run into it.
function flank({ teeth, module, play }) {
  const pitch = (module * teeth) / 2;
  const base = pitch * Math.cos(PRESSURE); // the involute starts here, and the flank goes straight in below it
  const [root, reach, tip] = [pitch - ROOT * module, pitch - TIP * module, pitch + TIP * module];
  const own = Math.PI / (2 * teeth) - play / 4 / pitch + involute(PRESSURE);
  const plain = (radius) => own - (radius > base ? involute(Math.acos(base / radius)) : 0);
  // Half the width of the tip of a rack, and what its corner leaves of the tooth as it rolls past.
  const corner = (Math.PI / 4 - TIP * Math.tan(PRESSURE)) * module + play / 4;
  const swept = (radius) => {
    const along = Math.sqrt(Math.max(radius ** 2 - reach ** 2, 0));
    return Math.PI / teeth - corner / pitch - Math.atan2(along, reach) + along / pitch;
  };
  const isCut = (radius) => radius > reach && swept(radius) < plain(radius) - 1e-9;
  const kindAt = (radius) => (isCut(radius) ? 'cut' : radius < base ? 'straight' : 'involute');

  // Where the flank goes over from one kind to the next.
  const ends = [root];
  const looks = Array.from({ length: 201 }, (_, i) => root + ((tip - root) * i) / 200);
  for (let i = 1; i < looks.length; i++) {
    let [low, high] = [looks[i - 1], looks[i]];
    if (kindAt(low) === kindAt(high)) continue;
    const before = kindAt(low);
    for (let j = 0; j < 50; j++) {
      const middle = (low + high) / 2;
      if (kindAt(middle) === before) low = middle;
      else high = middle;
    }
    if (high - ends.at(-1) > 1e-4 * module) ends.push(high);
  }
  if (tip - ends.at(-1) > 1e-4 * module) ends.push(tip);
  else ends[ends.length - 1] = tip;

  const half = (radius) => Math.min(plain(radius), radius > reach ? swept(radius) : Infinity);
  return ends.slice(1).map((to, i) => {
    const from = ends[i];
    const kind = kindAt((from + to) / 2);
    if (kind === 'straight') return [from, to].map((radius) => [radius, half(radius)]);
    // Even steps along the tangent of the circle that the curve starts on, as it bends most there.
    const circle = kind === 'cut' ? reach : base;
    const [first, last] = [from, to].map((radius) => Math.sqrt(Math.max(radius ** 2 - circle ** 2, 0)));
    return Array.from({ length: STEPS + 1 }, (_, j) => {
      const radius = j === 0 ? from : j === STEPS ? to : Math.hypot(circle, first + ((last - first) * j) / STEPS);
      return [radius, half(radius)];
    });
  });
}

/**
 * The closed outline of a gear, counterclockwise around [0, 0], as a list of pieces that each start where the last
 * one ended: { line: [from, to] }, { arc: [from, middle, to] } or { curve: [points it goes through smoothly] }.
 * Sizes are in mm and `turn` in degrees, counterclockwise. Throws a plain message for a gear that can't be made.
 */
export function gearOutline({ teeth, module, bore = 0, play = PLAY, turn = 0 }) {
  check({ teeth, module, bore, play });
  const count = Math.round(teeth);
  const side = flank({ teeth: count, module, play });
  if (side.flat().some(([radius, half]) => radius * half < THINNEST)) throw new Error(`a play of ${+play.toFixed(2)} mm leaves too little of the teeth: use less play or a larger module`);
  const [root, atRoot] = side[0][0];
  const [tip] = side.at(-1).at(-1);
  const step = (2 * Math.PI) / count;
  const spot = (radius, angle) => [radius * Math.cos(angle), radius * Math.sin(angle)];
  const piece = (points) => (points.length === 2 ? { line: points } : { curve: points });
  return Array.from({ length: count }, (_, i) => {
    const middle = (turn * Math.PI) / 180 + i * step;
    const [up, down] = [-1, 1].map((way) => side.map((points) => points.map(([radius, half]) => spot(radius, middle + way * half))));
    return [
      ...up.map(piece),
      { arc: [up.at(-1).at(-1), spot(tip, middle), down.at(-1).at(-1)] },
      ...down.map((points) => piece(points.toReversed())).reverse(),
      { arc: [down[0][0], spot(root, middle + step / 2), spot(root, middle + step - atRoot)] },
    ];
  }).flat();
}
