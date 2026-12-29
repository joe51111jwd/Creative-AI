// The outlines of a spur gear with involute teeth, of the teeth inside a ring and of the toothed bar that a gear pushes,
// as plain points: no CAD kernel and no DOM.
// Angles are in radians, counted from the first sketch direction: X, or Y for a gear on an X axis.
// With turn 0 the middle of a tooth lies exactly on that direction.

const PRESSURE = Math.PI / 9; // 20 degrees
const TIP = 1; // modules that a tooth goes out past the pitch circle
const ROOT = 1.25; // and the space beside it goes in
const FEWEST = 6; // on a gear; a bar may have any number
const FEWER = 8; // a gear inside a ring needs at least so many teeth fewer than the ring, or their tips collide
const WALL = 1; // modules of a ring that have to be left outside its roots
const MOST = 300; // each tooth has several faces, so more would take the engine too long
const STEPS = 8; // a curved piece of a flank goes through so many points and one more
const THINNEST = 0.01; // mm, half of a tooth where it is thinnest

export const PLAY = 0.1; // mm between the teeth of two gears; each gives half of it

const involute = (angle) => Math.tan(angle) - angle;

// The outside diameter of a step or an outline, as an expression of its sizes. The "inner" outline goes out to the roots of a ring.
export const gearAcross = ({ teeth, module, inside, od, inner }) => (inside ? od : `(${module})*((${teeth})+${2 * (inner ? ROOT : TIP)})`);

// The length of a rack, and its height from the back to the tips, as expressions of its sizes.
export const rackLong = ({ teeth, module }) => `(${teeth})*(${module})*${Math.PI}`;
export const rackHigh = ({ module, back }) => `(${back})+(${module})*${ROOT + TIP}`;

function checkTeeth(name, { teeth, module, play }, fewest) {
  if (!(module > 0)) throw new Error('module must be more than 0');
  if (Math.abs(teeth - Math.round(teeth)) > 1e-6) throw new Error(`${name} needs a whole number of teeth, not ${+teeth.toFixed(3)}`);
  if (Math.round(teeth) < fewest) throw new Error(`${name} needs at least ${fewest} ${fewest > 1 ? 'teeth' : 'tooth'}, not ${Math.round(teeth)}`);
  if (Math.round(teeth) > MOST) throw new Error(`${name} can have at most ${MOST} teeth, not ${Math.round(teeth)}`);
  if (play < 0) throw new Error('play must not be less than 0');
}

const tooMuchPlay = (play) => new Error(`a play of ${+play.toFixed(2)} mm leaves too little of the teeth: use less play or a larger module`);

function check({ teeth, module, bore, play, inside, od }) {
  checkTeeth(inside ? 'a ring with teeth inside' : 'a gear', { teeth, module, play }, inside ? FEWEST + FEWER : FEWEST);
  if (bore < 0) throw new Error('bore must not be less than 0');
  if (inside) {
    const roots = module * (Math.round(teeth) + 2 * ROOT);
    const least = roots + 2 * WALL * module;
    if (od < least - 1e-6) throw new Error(`an outer diameter of ${+od.toFixed(2)} mm leaves too thin a wall around the teeth, whose roots are ${+roots.toFixed(2)} mm across: make "od" at least ${Math.ceil(least * 100 - 1e-6) / 100} mm, or use fewer teeth or a smaller module`);
    return;
  }
  const root = module * (Math.round(teeth) - 2 * ROOT);
  if (bore >= root - 1e-6) throw new Error(`a bore of ${+bore.toFixed(2)} mm reaches the roots of the teeth, which are ${+root.toFixed(2)} mm across: make it smaller, or use more teeth or a larger module`);
}

// What a gear is like at each radius: half the angle of a tooth, and which kind of line the flank is there.
// A gear with few teeth is cut away near the roots, as far as the tips of any other gear, or of a
// straight rack, reach in there. Without that they would run into it.
function toothOf({ teeth, module, play }) {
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
  const half = (radius) => Math.min(plain(radius), radius > reach ? swept(radius) : Infinity);
  return { low: root, high: tip, kindAt, half, circles: { cut: reach, involute: base } };
}

// The same for the gap between two teeth inside a ring, which has the shape of a tooth of a gear. Near the tips of the
// ring it is made wider, as far as the teeth of the smallest gear reach there when that rolls round inside.
// Gears with more teeth reach less far.
function gapOf({ teeth, module, play }) {
  const pitch = (module * teeth) / 2;
  const base = pitch * Math.cos(PRESSURE);
  const plain = (radius) => Math.PI / (2 * teeth) + play / 4 / pitch + involute(PRESSURE) - (radius > base ? involute(Math.acos(base / radius)) : 0);
  const small = toothOf({ teeth: FEWEST, module, play: 0 });
  const away = (module * (teeth - FEWEST)) / 2;
  const flankOfSmall = Array.from({ length: 201 }, (_, i) => small.low + ((small.high - small.low) * i) / 200).map((radius) => [radius, small.half(radius)]);
  // Each point of the flank of the small gear passes this radius of the ring on its way in and on its way out.
  const swept = (radius) => Math.max(...flankOfSmall.flatMap(([out, half]) => {
    const cos = (radius ** 2 - away ** 2 - out ** 2) / (2 * away * out);
    if (Math.abs(cos) > 1) return [];
    return [Math.acos(cos), -Math.acos(cos)].map((angle) => (
      Math.atan2(out * Math.sin(angle), away + out * Math.cos(angle)) - ((angle - half) * FEWEST) / teeth));
  })) + play / 4 / pitch;
  const isCut = (radius) => swept(radius) > plain(radius) + 1e-9;
  const kindAt = (radius) => (isCut(radius) ? 'cut' : radius < base ? 'straight' : 'involute');
  const half = (radius) => Math.max(plain(radius), swept(radius));
  return { low: pitch - TIP * module, high: pitch + ROOT * module, kindAt, half, circles: { cut: 0, involute: base } };
}

// One flank from the inside out, as pieces of [radius, half the angle there]. Each piece ends where the next one starts.
function flank({ low: root, high: tip, kindAt, half, circles }, module) {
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

  return ends.slice(1).map((to, i) => {
    const from = ends[i];
    const kind = kindAt((from + to) / 2);
    if (kind === 'straight') return [from, to].map((radius) => [radius, half(radius)]);
    // Even steps along the tangent of the circle that the curve starts on, as it bends most there.
    const circle = circles[kind];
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
 * With `inside` it is the outline of the opening in a ring of `od` across, whose teeth point inwards.
 */
export function gearOutline({ teeth, module, bore = 0, play = PLAY, turn = 0, inside = false, od }) {
  check({ teeth, module, bore, play, inside, od });
  const count = Math.round(teeth);
  const step = (2 * Math.PI) / count;
  const side = flank((inside ? gapOf : toothOf)({ teeth: count, module, play }), module);
  const isThin = ([radius, half]) => radius * half < THINNEST || (inside && radius * (step / 2 - half) < THINNEST);
  if (side.flat().some(isThin)) throw tooMuchPlay(play);
  const [root, atRoot] = side[0][0];
  const [tip] = side.at(-1).at(-1);
  const spot = (radius, angle) => [radius * Math.cos(angle), radius * Math.sin(angle)];
  const piece = (points) => (points.length === 2 ? { line: points } : { curve: points });
  return Array.from({ length: count }, (_, i) => {
    const middle = (turn * Math.PI) / 180 + (inside ? i + 0.5 : i) * step; // of a gap, in a ring
    const [up, down] = [-1, 1].map((way) => side.map((points) => points.map(([radius, half]) => spot(radius, middle + way * half))));
    return [
      ...up.map(piece),
      { arc: [up.at(-1).at(-1), spot(tip, middle), down.at(-1).at(-1)] },
      ...down.map((points) => piece(points.toReversed())).reverse(),
      { arc: [down[0][0], spot(root, middle + step / 2), spot(root, middle + step - atRoot)] },
    ];
  }).flat();
}

/**
 * The corners of a toothed bar, counterclockwise. It runs along the first direction with its middle at 0, and its teeth
 * point the second way, with the pitch line at 0. Each end is in the middle of a gap, so with an even number of teeth
 * there is a gap at [0, 0] and with an odd one a tooth. Sizes are in mm. Throws a plain message for a bar that can't be made.
 */
export function rackOutline({ teeth, module, back, play = PLAY }) {
  checkTeeth('a rack', { teeth, module, play }, 1);
  if (!(back > 0)) throw new Error('back must be more than 0');
  const count = Math.round(teeth);
  const step = Math.PI * module;
  const [root, tip] = [-ROOT * module, TIP * module];
  const half = (height) => step / 4 - play / 4 - height * Math.tan(PRESSURE);
  if (half(tip) < THINNEST) throw tooMuchPlay(play);
  const end = (count * step) / 2;
  const tops = Array.from({ length: count }, (_, i) => {
    const middle = end - (i + 0.5) * step;
    return [[middle + half(root), root], [middle + half(tip), tip], [middle - half(tip), tip], [middle - half(root), root]];
  });
  return [[-end, root - back], [end, root - back], [end, root], ...tops.flat(), [-end, root]];
}
