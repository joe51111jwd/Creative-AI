// The outline of a spur gear, with teeth as a standard rack cuts them, so that any two gears of one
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

/**
 * One tooth, centred on +X, as { teeth, foot, flank }: its side at +Y from the root circle to the tip circle as two
 * lists of points, where the second starts at the end of the first. `num` works out a size. Throws in plain words.
 */
export function gearTooth(s, num) {
  const teeth = Math.round(num(s.teeth));
  const m = num(s.module);
  const pressure = num(s.pressure ?? 20);
  const play = num(s.play ?? PLAY);
  if (!(teeth >= FEWEST)) throw new Error(`a gear needs at least ${FEWEST} teeth`);
  if (!(m > 0)) throw new Error('the module of a gear must be more than 0');
  if (!(pressure >= PRESSURE[0] && pressure <= PRESSURE[1])) throw new Error(`the pressure angle of a gear must be from ${PRESSURE.join(' to ')} degrees`);
  if (!(play >= 0)) throw new Error('the play of a gear must not be less than 0');

  const a = pressure * rad;
  const pitch = (teeth * m) / 2;
  const base = pitch * Math.cos(a);
  const tip = pitch + TIP * m;
  // Half of a tooth on the pitch circle. Each of two gears gives half of the play, a quarter on each side of a tooth.
  const half = (Math.PI * m) / 4 - play / 4;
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
