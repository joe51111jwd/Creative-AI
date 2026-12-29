// Parts that are bought and not printed, at their real size. Plain data with no DOM and no kernel.
// A new kind is a new entry in PARTS, made of boxes and cylinders in mm. In all of them Z is the way "axis" points and
// [0, 0, 0] is "at"; X is the first sketch direction of that axis (X, or Y for an axis along X).
//   solids: { box: [low corner, high corner] } or { d, at: [x, y], from, to }, each touching the one before it.
//     One with `seat` lies flat against the bracket, so its opening is only wider and not deeper.
//   screws: { d, at: [[x, y], ...], from, to }, holes through the part. An opening has them from `from` to `to`.

// A servo with its shaft along Z. "at" is where the middle of the shaft crosses the top of the body, and the
// body lies towards -X, with `end` mm of it on the other side.
//   ears: { len: over both, under: from the bottom of the body to their underside, t }
//   screws: { d, apart: from one ear to the other, across: between the two in one ear, 0 for a single one }
function servo({ body: [len, wide, high], end, ears, screws, boss, shaft }) {
  const middle = end - len / 2;
  const block = (long, from, to) => [[middle - long / 2, -wide / 2, from], [middle + long / 2, wide / 2, to]];
  const beside = screws.across ? [-screws.across / 2, screws.across / 2] : [0];
  const under = ears.under - high;
  return {
    solids: [
      { box: block(len, -high, 0) },
      { box: block(ears.len, under, under + ears.t), seat: true },
      { d: boss.d, at: [0, 0], from: 0, to: boss.h },
      { d: shaft.d, at: [0, 0], from: boss.h, to: boss.h + shaft.h },
    ],
    screws: { d: screws.d, at: [-1, 1].flatMap((side) => beside.map((y) => [middle + (side * screws.apart) / 2, y])), from: -high, to: boss.h + shaft.h },
  };
}

const PARTS = {
  // TowerPro SG90. https://components101.com/sites/default/files/component_datasheet/SG90%20Servo%20Motor%20Datasheet.pdf
  // gives the body as 22.2 x 11.8, 32.2 over the ears and 16 to their underside, and
  // https://www.friendlywire.com/projects/ne555-servo-safe/SG90-datasheet.pdf 29 for the height with the shaft.
  // The other sizes have no number there: they are read off the drawing or usual for this servo, so measure yours.
  'servo micro': servo({
    body: [22.2, 11.8, 22.5], end: 5.9, ears: { len: 32.2, under: 16, t: 2.5 },
    screws: { d: 2, apart: 27.8, across: 0 }, boss: { d: 11.6, h: 4 }, shaft: { d: 4.8, h: 2.5 },
  }),
  // TowerPro MG996R. https://www.electronicoscaldas.com/datasheet/MG996R_Tower-Pro.pdf gives the body as 40.7 long (40.3 in
  // the drawing), 20 wide and 36.6 high, 53.6 over the ears, 26.6 to their underside and 42.9 for the height with the shaft.
  // The other sizes are read off the drawing or usual for this servo. The screw holes are open at the ends of the ears, as drawn.
  'servo standard': servo({
    body: [40.7, 20, 36.6], end: 10.35, ears: { len: 53.6, under: 26.6, t: 2.6 },
    screws: { d: 4.4, apart: 49.5, across: 10 }, boss: { d: 17, h: 1.7 }, shaft: { d: 5.9, h: 4.6 },
  }),
};

export const BOUGHT = Object.keys(PARTS);

/** The solids and screw holes of a part. Throws with the names there are when it is not one of them. */
export function boughtPart(name) {
  if (Object.hasOwn(PARTS, name ?? '')) return PARTS[name];
  const known = `the known ones are ${BOUGHT.map((one) => `"${one}"`).join(', ')}`;
  throw new Error(name === undefined ? `"part" is missing: ${known}` : `unknown part ${JSON.stringify(name)}: ${known}`);
}

/** The solids of the opening for a part, with `gap` mm of room around it. */
export const openingFor = ({ solids }, gap) => solids.map(({ box, seat, ...rod }) => {
  const deeper = seat ? 0 : gap;
  if (box) return { box: box.map((corner, i) => corner.map((v, k) => v + (i ? 1 : -1) * (k === 2 ? deeper : gap))) };
  return { ...rod, d: rod.d + 2 * gap, from: rod.from - deeper, to: rod.to + deeper };
});

/** The box around a part, as [low corner, high corner]. */
export function boxAround({ solids }) {
  const corners = solids.flatMap(({ box, d, at, from, to }) => box ?? [[...at.map((v) => v - d / 2), from], [...at.map((v) => v + d / 2), to]]);
  return [Math.min, Math.max].map((pick) => [0, 1, 2].map((k) => pick(...corners.map((c) => c[k]))));
}
