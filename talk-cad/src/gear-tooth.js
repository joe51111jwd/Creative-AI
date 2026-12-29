// The outlines of a spur gear, with teeth as a standard rack cuts them, and of such a rack, so that any two of one
// module and pressure angle mesh. Plain logic with no DOM and no kernel.

const FEWEST = 6;
const PRESSURE = [10, 30]; // in degrees; a rack with steeper teeth has no room for its rounded tips
const PLAY = 0.15;
// In modules: how far a tooth reaches out and in from the pitch circle, the rounding at its foot and the least half of the flat between two feet.
const [TIP, ROOT, FOOT, FLAT] = [1, 1.25, 0.38, 0.05];
const POINTS = 5; // on each curve of a tooth

const rad = Math.PI / 180;
const inv = (a) => Math.tan(a) - a;
const spread = (from, to) => Array.from({ length: POINTS }, (_, i) => from + ((to - from) * i) / (POINTS - 1));

// The sizes that a gear and a rack share, and half of a tooth on the pitch line. `what` is "gear" or "rack".
function toothSizes(s, num, what) {
  const m = num(s.module);
  const pressure = num(s.pressure ?? 20);
  const play = num(s.play ?? PLAY);
  if (!(m > 0)) throw new Error(`the module of a ${what} must be more than 0`);
  if (!(pressure >= PRESSURE[0] && pressure <= PRESSURE[1])) throw new Error(`the pressure angle of a ${what} must be from ${PRESSURE.join(' to ')} degrees`);
  if (!(play >= 0)) throw new Error(`the play of a ${what} must not be less than 0`);
  // Each of two that mesh gives half of the play, a quarter on each side of a tooth.
  return { m, a: pressure * rad, half: (Math.PI * m) / 4 - play / 4 };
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
  if (top < 0.02 * m) throw new Error('its teeth come to a point before their full height: use less play or a smaller pressure angle');

  const step = Math.PI * m;
  const middle = rackAside(teeth) * m;
  const [left, right] = [middle - (teeth * step) / 2, middle + (teeth * step) / 2];
  const tooth = (_, i) => {
    const x = right - (i + 0.5) * step;
    return [[x + foot, -root], [x + top, tip], [x - top, tip], [x - foot, -root]];
  };
  return [[left, -h], [right, -h], [right, -root], ...Array.from({ length: teeth }, tooth).flat(), [left, -root]];
}

/**
 * One tooth, centred on +X, as { teeth, foot, flank }: its side at +Y from the root circle to the tip circle as two
 * lists of points, where the second starts at the end of the first. `num` works out a size. Throws in plain words.
 */
export function gearTooth(s, num) {
  const teeth = Math.round(num(s.teeth));
  if (!(teeth >= FEWEST)) throw new Error(`a gear needs at least ${FEWEST} teeth`);
  const { m, a, half } = toothSizes(s, num, 'gear');

  const pitch = (teeth * m) / 2;
  const base = pitch * Math.cos(a);
  const tip = pitch + TIP * m;
  // Half the angle that a tooth takes up at a radius from the base circle outwards.
  const involute = (radius) => half / pitch + inv(a) - inv(Math.acos(Math.min(1, base / radius)));
  if (involute(tip) * tip < 0.02 * m) throw new Error('its teeth come to a point before their full height: use less play, a smaller pressure angle or more teeth');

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
  const at = ({ radius, angle }) => [radius * Math.cos(angle), radius * Math.sin(angle)];
  const top = footAt(end);
  return {
    teeth,
    foot: spread(Math.PI / 2, end).map((way) => at(footAt(way))),
    flank: [at(top), ...spread(top.radius, tip).slice(1).map((radius) => at({ radius, angle: involute(radius) }))],
  };
}
