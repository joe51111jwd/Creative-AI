// The outlines of a spur gear, with teeth as a standard rack cuts them, of such a rack, and of the space in a ring gear
// around them, so that any two of one module and pressure angle mesh. Plain logic with no DOM and no kernel.

const FEWEST = 6;
const PRESSURE = [10, 30]; // in degrees; a rack with steeper teeth has no room for its rounded tips
const PLAY = 0.15;
// In modules: how far a tooth reaches out and in from the pitch circle, the rounding at its foot and the least half of the flat between two feet.
const [TIP, ROOT, FOOT, FLAT] = [1, 1.25, 0.38, 0.05];
// On each curve of a tooth. With few teeth the curves bend more, and there are not so many of them to build.
const pointsFor = (teeth) => (teeth < 40 ? 9 : 5);
const THIN = 0.02; // modules, half of a tooth where it is thinnest

const rad = Math.PI / 180;
const inv = (a) => Math.tan(a) - a;
const spread = (from, to, points) => Array.from({ length: points }, (_, i) => from + ((to - from) * i) / (points - 1));

// The sizes that a gear and a rack share, and half of a tooth on the pitch line. `what` is "gear" or "rack".
function toothSizes(s, num, what) {
  const m = num(s.module);
  const pressure = num(s.pressure ?? 20);
  const play = num(s.play ?? PLAY);
  if (!(m > 0)) throw new Error(`the module of a ${what} must be more than 0`);
  if (!(pressure >= PRESSURE[0] && pressure <= PRESSURE[1])) throw new Error(`the pressure angle of a ${what} must be from ${PRESSURE.join(' to ')} degrees`);
  if (!(play >= 0)) throw new Error(`the play of a ${what} must not be less than 0`);
  // Each of two that mesh gives half of the play, a quarter on each side of a tooth.
  return { m, a: pressure * rad, play, half: (Math.PI * m) / 4 - play / 4 };
}

/** The length and height of a rack over all, as expressions of its sizes. */
export const rackSize = ({ teeth, module, h }) => [`${Math.PI}*(${module})*(${teeth})`, `(${h})+(${module})*${TIP}`];

/** Where the middle of a rack is along its pitch line, in modules: an even number of teeth has one more on the +X side. */
export const rackAside = (teeth) => (Math.round(teeth) % 2 ? 0 : Math.PI / 2);

/**
 * The corners of a rack, counterclockwise. Its pitch line is the X axis with the middle of a tooth on 0, its teeth point to
 * +Y, and it ends halfway between two teeth, so that racks can be put in a row. Throws in plain words.
 */
export function rackOutline(s, num) {
  const teeth = Math.round(num(s.teeth));
  if (!(teeth >= 1)) throw new Error('a rack needs at least 1 tooth');
  const { m, a, half } = toothSizes(s, num, 'rack');
  const h = num(s.h);
  const [tip, root] = [TIP * m, ROOT * m];
  if (!(h > root + 1e-6)) throw new Error(`the roots of the teeth are ${+root.toFixed(2)} mm below the pitch line, so the "h" of a rack must be more than that`);
  const [top, foot] = [half - tip * Math.tan(a), half + root * Math.tan(a)];
  if (top < THIN * m) throw new Error('its teeth come to a point before their full height: use less play or a smaller pressure angle');

  const step = Math.PI * m;
  const middle = rackAside(teeth) * m;
  const [left, right] = [middle - (teeth * step) / 2, middle + (teeth * step) / 2];
  const tooth = (_, i) => {
    const x = right - (i + 0.5) * step;
    return [[x + foot, -root], [x + top, tip], [x - top, tip], [x - foot, -root]];
  };
  return [[left, -h], [right, -h], [right, -root], ...Array.from({ length: teeth }, tooth).flat(), [left, -root]];
}

function gearSizes(s, num) {
  const teeth = Math.round(num(s.teeth));
  if (!(teeth >= FEWEST)) throw new Error(`a gear needs at least ${FEWEST} teeth`);
  return { teeth, ...toothSizes(s, num, 'gear') };
}

/**
 * One tooth, centred on +X, as { teeth, foot, flank }: its side at +Y from the root circle to the tip circle as two
 * lists of points, where the second starts at the end of the first. `num` works out a size. Throws in plain words.
 */
export function gearTooth(s, num) {
  const sizes = gearSizes(s, num);
  const { foot, flank, thin } = sideOf(sizes);
  if (thin) throw new Error('its teeth come to a point before their full height: use less play, a smaller pressure angle or more teeth');
  const at = ({ radius, angle }) => [radius * Math.cos(angle), radius * Math.sin(angle)];
  return { teeth: sizes.teeth, foot: foot.map(at), flank: flank.map(at) };
}

// The side of a tooth as { radius, angle } from its middle, with so many points on each curve.
function sideOf({ teeth, m, a, half }, points = pointsFor(teeth)) {
  const pitch = (teeth * m) / 2;
  const base = pitch * Math.cos(a);
  const tip = pitch + TIP * m;
  // Half the angle that a tooth takes up at a radius from the base circle outwards.
  const involute = (radius) => half / pitch + inv(a) - inv(Math.acos(Math.min(1, base / radius)));

  // The foot is what the rounded tip of the rack leaves as it rolls past. It touches where the line from its middle to
  // the pitch point meets it, which stands at `way` to the pitch line: the pressure angle at the flank, square at the root.
  const round = m * Math.min(FOOT, (Math.PI / 4 - FLAT - ROOT * Math.tan(a)) / (1 / Math.cos(a) - Math.tan(a)));
  const deep = ROOT * m - round;
  const aside = half + deep * Math.tan(a) + round / Math.cos(a);
  const footAt = (way) => {
    const [x, y] = [pitch - deep - round * Math.sin(way), -deep / Math.tan(way) - round * Math.cos(way)];
    return { radius: Math.hypot(x, y), angle: Math.atan2(y, x) + (deep / Math.tan(way) + aside) / pitch };
  };
  // With few teeth the rack cuts into the flank, and the foot ends where the two cross.
  let end = a;
  if (deep + round * Math.sin(a) > pitch * Math.sin(a) ** 2) {
    let inside = Math.PI / 2;
    for (let i = 0; i < 50; i++) {
      const way = (end + inside) / 2;
      const { radius, angle } = footAt(way);
      if (radius < base || angle < involute(radius)) inside = way;
      else end = way;
    }
  }
  const top = footAt(end);
  return {
    thin: involute(tip) * tip < THIN * m,
    foot: spread(Math.PI / 2, end, points).map(footAt),
    flank: [top, ...spread(top.radius, tip, points).slice(1).map((radius) => ({ radius, angle: involute(radius) }))],
  };
}

/**
 * One space between the teeth of a ring, centred on +X, in the form of gearTooth(): from the tips of the ring's teeth
 * out to their roots. Planets that roll past a sun would run into the corners at those tips, so these are eased.
 */
export function ringSpace(s, num) {
  const sizes = gearSizes(s, num);
  const { teeth, m, a, play } = sizes;
  const pitch = (teeth * m) / 2;
  const base = pitch * Math.cos(a);
  const [tip, root] = [pitch - TIP * m, pitch + ROOT * m];
  // Between involutes a space is as wide as the tooth of a gear with as many teeth, but the play makes it wider.
  const involute = (radius) => ((Math.PI * m) / 4 + play / 4) / pitch + inv(a) - inv(Math.acos(Math.min(1, base / radius)));

  // Every planet that fits in with a sun, and how far each spot on the side of its teeth comes from the middle of the space.
  const most = Math.max(FEWEST, Math.floor((teeth - FEWEST) / 2));
  const planets = [...new Set(spread(FEWEST, most, 9).map(Math.round))].map((count) => {
    const { foot, flank } = sideOf({ ...sizes, teeth: count }, 40);
    return { count, away: ((teeth - count) * m) / 2, side: [...foot, ...flank] };
  });
  const swept = (radius) => Math.max(...planets.flatMap(({ count, away, side }) => side.map((p) => {
    const cos = (radius ** 2 - away ** 2 - p.radius ** 2) / (2 * away * p.radius);
    if (!(Math.abs(cos) <= 1)) return 0;
    const way = Math.acos(cos); // where on its round the spot is at this radius
    const seen = Math.atan2(p.radius * Math.sin(way), away + p.radius * cos);
    return Math.max(seen - ((way - p.angle) * count) / teeth, ((way + p.angle) * count) / teeth - seen);
  }))) + play / 4 / radius;

  const isEased = (radius) => swept(radius) > involute(radius) + 1e-6;
  let split = (tip + pitch) / 2;
  if (isEased(tip)) {
    let [low, high] = [tip, pitch];
    for (let i = 0; i < 30; i++) {
      const middle = (low + high) / 2;
      if (isEased(middle)) low = middle;
      else high = middle;
    }
    split = high;
  }
  const half = (radius) => Math.max(involute(radius), radius < split ? swept(radius) : 0);
  if ((Math.PI / teeth - half(tip)) * tip < THIN * m || involute(root) * root < THIN * m) throw new Error('too little is left of the teeth of this ring or of the spaces between them: use less play, a smaller pressure angle or more teeth');
  const at = (radius) => [radius * Math.cos(half(radius)), radius * Math.sin(half(radius))];
  return { teeth, foot: spread(tip, split, pointsFor(teeth)).map(at), flank: spread(split, root, pointsFor(teeth)).map(at) };
}
