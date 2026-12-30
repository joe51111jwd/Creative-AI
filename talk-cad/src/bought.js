// Parts that are bought and not printed, at their real size. Plain data with no DOM and no kernel.
// A new kind is a new entry in PARTS, made of boxes, cylinders and balls in mm. In all of them Z is the way "axis" points and
// [0, 0, 0] is "at"; X is the first sketch direction of that axis (X, or Y for an axis along X).
//   solids: { box: [low corner, high corner] }, { d, at: [x, y], from, to } or a hexagon { af: across flats, at, from, to },
//     or a ball { ball: diameter, at, mid: the z of its centre }, with `wide` when it is cut off flat at both ends to that much along Z,
//     each touching the one before it. A cylinder with `along: 'X'` lies along X, with `at` as [y, z]. One with `seat` lies flat against the bracket, so its opening is only wider and not deeper.
//     One with `open` goes on to there in an opening, so that a screwdriver gets to it.
//   screws: { d, at: [[x, y], ...], from, to }, holes through the part, or a list of such rows. An opening has them from `from` to `to`.
//   hollows: more solids that are taken out of the part, but not out of its opening. One with `inner` is a ring around that diameter.
//   shaft: the diameter of the shaft of a motor.
//   weight: in g, where the maker gives it.    stall: the torque at which a servo stands still, in kgf cm, at the lowest voltage given.
//   travel: how many degrees a servo turns from end to end, where the maker gives it. A motor without it that is no servo turns on and on.
//   tilts: how many degrees the ball of a rod end leans to each side at most.
//   holds: the holding torque of a stepper motor, the most it can hold up at its full current, in kgf cm.
//   ratio: how many times the input of a reducer turns for one turn of its output.
//   bears: the torque that the output of a reducer can carry all the time, in kgf cm: the rated torque of its maker.
//   efficiency: the share of the torque times the ratio that comes out of a reducer, from 0 to 1. The rest is lost to friction.
//   rated: the torque that an industrial servo motor can give all the time without getting too hot, in kgf cm. All of it counts, where
//     only half of `stall` or `holds` does.    watts: the power it is sold by.
// A rod or a screw with `clear` is at least that wide in an opening. One with `hole` is pressed or melted into the plastic: its opening
// is that wide whatever the gap, and what is wider than that sits in the material around it. One with `core` has a thread, which may bite
// into the material around it down to that diameter. An entry that is a function takes the "len" of the step.

// A servo with its shaft along Z. "at" is where the middle of the shaft crosses the top of the body, and the
// body lies towards -X, with `end` mm of it on the other side.
//   ears: { len: over both, under: from the bottom of the body to their underside, t }
//   screws: { d, apart: from one ear to the other, across: between the two in one ear, 0 for a single one }
function servo({ body: [len, wide, high], end, ears, screws, boss, shaft, weight, stall, travel }) {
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
    shaft: shaft.d,
    weight,
    stall,
    travel,
  };
}

// The hole a screw goes through freely: ISO 273, medium.
const CLEAR = { 1.6: 1.8, 2: 2.4, 2.5: 2.9, 3: 3.4, 4: 4.5, 5: 5.5, 6: 6.6, 8: 9, 10: 11 };

// How far the holes of a horn or a reducer go into the piece that lies against it.
const INTO_PIECE = 10;

// The horn on the shaft of a servo, with its "axis" the way the shaft points. "at" is on the line of the shaft, in the face that
// lies against the driven piece: the plate and the hub lie behind it, and the head of the middle screw stands out of it.
//   sits: { on: the servos it fits, up: from the "at" of such a servo to this one }    plate: solids `t` thick, without their from and to
//   hub: { d, deep: from the face to its end }    head: { d, h }    screws: { d, clear, at }
function horn({ sits, plate, t, hub, head, screws }) {
  const { d, to } = PARTS[sits.on[0]].solids.at(-1);
  return {
    sits,
    solids: [
      ...plate.map(({ x, y, ...rod }) => (x ? { box: [[-x, -y, -t], [x, y, 0]], seat: true } : { ...rod, from: -t, to: 0, seat: true })),
      { d: hub.d, at: [0, 0], from: -hub.deep, to: -t },
      { d: head.d, at: [0, 0], from: 0, to: head.h, open: INTO_PIECE },
    ],
    screws: { ...screws, from: -t, to: INTO_PIECE },
    hollows: [{ d, at: [0, 0], from: -hub.deep, to: to - sits.up }],
  };
}

// A stepper motor with its shaft along Z. "at" is the middle of its front face, where the boss and the shaft come out.
//   flange: how thick the front is where nuts fit behind its corners, which are `notch` wide. Without it the body is a plain block.
//   screws: { d, apart, deep, clear: where `d` is no size of screw }    shaft: { d, h: from the front face }
function stepper({ wide, long, flange = long, notch, boss, shaft, screws, weight, holds }) {
  const block = (x, y, from, to) => ({ box: [[-x, -y, from], [x, y, to]], seat: true });
  const half = wide / 2;
  const behind = flange < long ? [[half, half - notch], [half - notch, half]].map(([x, y]) => block(x, y, -long, -flange)) : [];
  const apart = [-screws.apart / 2, screws.apart / 2];
  return {
    solids: [
      block(half, half, -flange, 0),
      ...behind,
      { d: boss.d, at: [0, 0], from: 0, to: boss.h },
      { d: shaft.d, at: [0, 0], from: boss.h, to: shaft.h },
    ],
    screws: { d: screws.d, clear: screws.clear ?? CLEAR[screws.d], at: apart.flatMap((x) => apart.map((y) => [x, y])), from: -screws.deep, to: shaft.h },
    shaft: shaft.d,
    weight,
    holds,
  };
}

// A reducer, which makes a motor slower and stronger, as plain rounds without its teeth. "at" is the middle of the face that is bolted to
// the fixed piece, and "axis" points to the output, which the driven piece is bolted to. The motor goes into the bore at the other end.
//   rounds: { d, from, to, seat }, from the motor to the output    bore: { d, from, to }, for the shaft of the motor
//   circles: the bolt circles, first that of the fixed piece and then that of the output, each { d, clear, circle, from, to } with its
//     holes at `turns`, in degrees from X
const evenly = (count) => Array.from({ length: count }, (_, i) => (360 * i) / count);
const reducer = ({ rounds, bore, circles, ...strength }) => ({
  solids: rounds.map((round) => ({ ...round, at: [0, 0] })),
  screws: circles.map(({ circle, turns, ...hole }) => ({
    ...hole, at: turns.map((deg) => (deg * Math.PI) / 180).map((a) => [(circle / 2) * Math.cos(a), (circle / 2) * Math.sin(a)]),
  })),
  hollows: [{ ...bore, at: [0, 0] }],
  ...strength,
});

// The torque in kgf cm of one in Nm, as makers of reducers give it.
const fromNm = (torque) => Math.round(torque * 10.19716);

// A Harmonic Drive CSG-2UH unit with a ratio of 100. The letters are those of table 2.1.5 in its catalogue, linked below: along the axis
// `C` is from the output to the face that is bolted on, and `D` and `G` are how far the hub and the ring around it stick out behind that.
//   mount: { screw, d, count, circle: a }    output: { screw, deep, count, circle: X }
function harmonic({ A, C, D, F, G, I, J, L, N, O, P, Q, T, U, k, y, mount, output, torque, weight }) {
  return reducer({
    rounds: [
      { d: y, from: -D, to: -G },
      { d: T, from: -G, to: 0 },
      { d: A, from: 0, to: F, seat: true },
      { d: O, from: F, to: C - I },
      { d: P, from: C - I, to: C - J },
      { d: Q, from: C - J, to: C - L },
      { d: k, from: C - L, to: C, seat: true },
    ],
    bore: { d: U, from: -D, to: N - G },
    circles: [
      { d: mount.d, clear: CLEAR[mount.screw], circle: mount.circle, turns: evenly(mount.count), from: -INTO_PIECE, to: F },
      { d: output.screw, clear: CLEAR[output.screw], circle: output.circle, turns: evenly(output.count), from: C - output.deep, to: C + INTO_PIECE },
    ],
    ratio: 100, bears: fromNm(torque), efficiency: 0.72, weight,
  });
}

// An industrial servo motor, which has the front of a stepper. The block its cables come out of stands on the -X side of the body.
//   plug: { h: from the body, y: [from, to], z: [from, to] }
function flangeMotor({ plug, rated, watts, ...sizes }) {
  const motor = stepper(sizes);
  const side = -sizes.wide / 2;
  const block = { box: [[side - plug.h, plug.y[0], plug.z[0]], [side, plug.y[1], plug.z[1]]], seat: true };
  return { ...motor, solids: motor.solids.toSpliced(-2, 0, block), rated, watts };
}

// A ball bearing. "at" is the centre of one face, and it lies from there the way "axis" points. The standard has no size for
// the rings and the groove: here each ring is 0.3 of the way from the bore to the outside, and the groove is 0.1 of the width deep.
function bearing(bore, d, wide) {
  const ring = 0.3 * (d - bore);
  const groove = { d: d - ring, inner: bore + ring, at: [0, 0] };
  return {
    solids: [{ d, at: [0, 0], from: 0, to: wide, seat: true }],
    hollows: [
      { d: bore, at: [0, 0], from: 0, to: wide },
      { ...groove, from: 0, to: 0.1 * wide },
      { ...groove, from: 0.9 * wide, to: wide },
    ],
  };
}

// A tapered roller bearing. "at" is the centre of one face, and it lies from there the way "axis" points. It is a plain ring as wide
// as the whole bearing: the cone and the cup, which is a little narrower, are not drawn, so neither is the way it faces.
const taperedBearing = (bore, d, wide) => ({
  solids: [{ d, at: [0, 0], from: 0, to: wide, seat: true }],
  hollows: [{ d: bore, at: [0, 0], from: 0, to: wide }],
});

// Holes evenly round a circle, the first of them on X.
const circleOf = ({ count, circle }) => Array.from({ length: count }, (_, i) => (2 * Math.PI * i) / count).map((a) => [Math.cos(a), Math.sin(a)].map((v) => (v * circle) / 2));

// A bearing that carries a whole turning base alone, with screw holes in both of its rings. "at" is the centre of the face that lies on
// the fixed piece, and "axis" points to the turning piece. The holes of both circles go on into the pieces on either side.
const ringScrews = (wide, rings) => rings.map(({ d, clear, ...row }) => ({ d, clear, at: circleOf(row), from: -INTO_PIECE, to: wide + INTO_PIECE }));

// A crossed-roller bearing. The heads of the screws of its outer ring sink into the face of the turning piece, so that ring goes on the base.
//   between: { inner, d }, the widest that may lie on the inner ring and the narrowest on the outer one: the groove is drawn there
//   inner: { d, clear, count, circle }, threaded    outer: { d, count, circle, head: { d, deep } }
function crossedRoller({ bore, d, wide, between, inner, outer: { head, ...outer }, weight }) {
  const groove = { ...between, at: [0, 0] };
  return {
    solids: [{ d, at: [0, 0], from: 0, to: wide, seat: true }],
    screws: ringScrews(wide, [inner, outer]),
    hollows: [
      { d: bore, at: [0, 0], from: 0, to: wide },
      { ...groove, from: 0, to: 0.1 * wide },
      { ...groove, from: 0.9 * wide, to: wide },
      ...circleOf(outer).map((at) => ({ d: head.d, at, from: wide - head.deep, to: wide })),
    ],
    weight,
  };
}

// A slewing bearing with a high inner ring, which goes on the base, and a thinner outer one that stands out halfway up and carries the
// turning piece. The step between the two is where they part, so there is no groove. An opening leaves 1 mm above the inner ring.
//   inner: { d: its outside, high, screws }    outer: { d, high, screws }
function slewing({ bore, inner, outer, weight }) {
  const under = (inner.high - outer.high) / 2;
  return {
    solids: [
      { d: outer.d, at: [0, 0], from: under, to: under + outer.high, seat: true },
      { d: inner.d, at: [0, 0], from: 0, to: inner.high, seat: true, open: inner.high + 1 },
    ],
    screws: ringScrews(inner.high, [inner.screws, outer.screws]),
    hollows: [{ d: bore, at: [0, 0], from: 0, to: inner.high }],
    weight,
  };
}

// A linear ball bearing. "at" is the centre of one face, and it lies from there the way "axis" points.
//   groove: { d: at its bottom, wide, apart: over both grooves }, for the rings that keep it in place
function linearBearing(bore, d, long, groove) {
  const end = (long - groove.apart) / 2;
  const ring = (from) => ({ d, inner: groove.d, at: [0, 0], from, to: from + groove.wide });
  return {
    solids: [{ d, at: [0, 0], from: 0, to: long, seat: true }],
    hollows: [{ d: bore, at: [0, 0], from: 0, to: long }, ring(end), ring(long - end - groove.wide)],
  };
}

// A plain round rod, `len` long. "at" is the centre of one end, and it runs from there the way "axis" points.
const rod = (d) => (len) => ({ solids: [{ d, at: [0, 0], from: 0, to: len }] });

// A coupling that joins two shafts. "at" is the middle of the end face with the first bore of its name, and it lies from there the way
// "axis" points, with the second bore at the other end. Each bore goes half way. The slits and the clamp screws are left out.
const coupling = (first, second, d, long) => ({
  solids: [{ d, at: [0, 0], from: 0, to: long }],
  hollows: [{ d: first, at: [0, 0], from: 0, to: long / 2 }, { d: second, at: [0, 0], from: long / 2, to: long }],
});

// A nut with a flange for a lead screw. "at" is the centre of the flange face that lies against the carriage: the body goes into
// the carriage the way "axis" points, and the flange and the short collar behind it lie the other way.
//   body: { d, h: from the flange }    collar: how far the body sticks out behind the flange    screws: { d, circle }
function flangedNut({ bore, body, flange, collar, screws }) {
  const back = -flange.h - collar;
  const r = screws.circle / 2;
  return {
    solids: [
      { d: body.d, at: [0, 0], from: 0, to: body.h },
      { d: flange.d, at: [0, 0], from: -flange.h, to: 0, seat: true },
      { d: body.d, at: [0, 0], from: back, to: -flange.h },
    ],
    screws: { d: screws.d, at: [[r, 0], [0, r], [-r, 0], [0, -r]], from: -flange.h, to: body.h },
    hollows: [{ d: bore, at: [0, 0], from: back, to: body.h }],
  };
}

// The pitch of the usual coarse thread: ISO 261.
const PITCH = { 2: 0.4, 2.5: 0.45, 3: 0.5, 4: 0.7, 5: 0.8, 6: 1, 8: 1.25 };

// How wide a screw is at the bottom of its thread: ISO 724 and the root of ISO 68-1.
const coreOf = (d) => d - 1.22687 * PITCH[d];

// A socket head screw. "at" is the middle of the underside of its head: the head lies the way "axis" points and the rest,
// `len` long, the other way.   head: { d, h }    key: { af, deep }
const screw = (d, head, key) => (len) => ({
  solids: [
    { d: head.d, at: [0, 0], from: 0, to: head.h, seat: true },
    { d, core: coreOf(d), clear: CLEAR[d], at: [0, 0], from: -len, to: 0 },
  ],
  hollows: [{ af: key.af, at: [0, 0], from: head.h - key.deep, to: head.h }],
});

// A hex nut. "at" is the centre of one face, and it lies from there the way "axis" points.
const nut = (d, af, h) => ({
  solids: [{ af, at: [0, 0], from: 0, to: h }],
  hollows: [{ d, at: [0, 0], from: 0, to: h }],
});

// A flat washer. "at" is the centre of one face, and it lies from there the way "axis" points.
const washer = (bore, d, t) => ({
  solids: [{ d, at: [0, 0], from: 0, to: t }],
  hollows: [{ d: bore, at: [0, 0], from: 0, to: t }],
});

// Aluminium profile of `count` squares of 20 beside each other along X, with 6 mm slots. "at" is the centre of one end, and it runs
// `len` from there the way "axis" points. The sizes are those of E2020 and E2040 in
// https://github.com/nophead/NopSCADlib/blob/master/vitamins/extrusions.scad: a slot is 6 wide between lips 2 thick and 12 wide
// behind them, and ends at a core 8 across with a bore of 4.2. The ribs from the core to the corners slant there. Here the slot is
// 12 wide for 1 mm and 6 below that, which leaves ribs of 1.4 instead of 2. The corners are square.
const profile = (count) => (len) => {
  const block = (...sides) => {
    const [x, y] = sides.map((ends) => ends.toSorted((a, b) => a - b));
    return { box: [[x[0], y[0], 0], [x[1], y[1], len]] };
  };
  const [end, side] = [10 * count, 10];
  const middles = Array.from({ length: count }, (_, i) => 20 * i + 10 - end);
  const slot = [{ half: 3, deep: [0, 6] }, { half: 6, deep: [2, 3] }];
  const slots = [-1, 1].flatMap((way) => slot.flatMap(({ half, deep }) => [
    block(deep.map((v) => way * (end - v)), [-half, half]),
    ...middles.map((x) => block([x - half, x + half], deep.map((v) => way * (side - v)))),
  ]));
  const rooms = middles.slice(1).map((x) => x - 10).flatMap((x) => [block([x - 6, x + 6], [-3, 3]), block([x - 2, x + 2], [-8, 8])]); // closed, between two cores
  return {
    solids: [block([-end, end], [-side, side])],
    hollows: [...slots, ...rooms, ...middles.map((x) => ({ d: 4.2, at: [x, 0], from: 0, to: len }))],
  };
};

// A linear rail and its carriage are two parts, because the one slides on the other. In both of them "axis" points up, away from the
// face the rail is screwed to, and "at" is the middle of the underside of the rail at one end. The rail runs from there along X, the
// first sketch direction: +X for an axis along Z or Y, +Y for one along X, and "rot" about the axis turns it. The carriage starts at
// "at" too, so with the "at" and "axis" of the rail it is on the rail, flush with that end, and slides along X by `len` less its own length.
//   rail: { wide, high, pitch, end }, with the least there is from the last hole to the end    head: { d, deep }, the room for a screw head
// A rail of any other length than the standard ones has the same distance at both ends, and never less than `end`.
const RAIL_SCREW = { d: 3.5, clear: CLEAR[3] };
const linearRail = ({ wide, high, pitch, end }, head) => (len) => {
  const count = Math.max(0, Math.floor((len - 2 * end) / pitch + 1e-6) + 1);
  const at = Array.from({ length: count }, (_, i) => [len / 2 + (i - (count - 1) / 2) * pitch, 0]);
  return {
    solids: [{ box: [[0, -wide / 2, 0], [len, wide / 2, high]], seat: true }],
    screws: { ...RAIL_SCREW, at, from: -INTO_PIECE, to: high },
    hollows: at.map((one) => ({ d: head.d, at: one, from: high - head.deep, to: high })),
  };
};

// The carriage is a plain block with a channel for the rail, which has this much room at its sides and above it. The data sheet has no
// number for that room, and the balls that fill it are left out.
const RAIL_ROOM = 0.2;

//   under: from the underside of the rail to that of the carriage    high: from the underside of the rail to the top
//   screws: { along, across, deep }, the four threaded M3 holes in the top
function railCarriage(rail, { long, wide, under, high, screws }) {
  const side = rail.wide / 2 + RAIL_ROOM;
  const at = [-1, 1].flatMap((x) => [-1, 1].map((y) => [(long + x * screws.along) / 2, (y * screws.across) / 2]));
  return {
    solids: [{ box: [[0, -wide / 2, under], [long, wide / 2, high]], seat: true }],
    screws: { d: 3, clear: CLEAR[3], at, from: high - screws.deep, to: high + INTO_PIECE },
    hollows: [{ box: [[0, -side, under], [long, side, rail.high + RAIL_ROOM]] }],
  };
}

// HIWIN's catalogue G99TE10-0607, page 59, and page 58 for the lengths that are sold, up to 1000:
// https://web.archive.org/web/2010/http://www.hiwin.com/catalogs/linear_guideway_G99TE10-0607.pdf
// The grooves for the balls are left out. Other makers copy these sizes, but some differ by a few tenths, so measure yours.
const MGN9 = { wide: 9, high: 6.5, pitch: 20, end: 7.5 };
const MGN12 = { wide: 12, high: 8, pitch: 25, end: 10 };

// A pulley for a toothed GT2 belt, which has a tooth every 2 mm. "at" is the middle of the seat on the line of the shaft, so that
// pulleys on one belt share that height, and the hub points the way "axis" does. The teeth are a smooth seat as wide as over their
// tips, where the belt runs. The set screws sit in the hub and are not modelled. An opening leaves the belt room between the rims.
//   seat: how wide it is between the rims    rim: { d, t }    hub: { d, h: from the rim }
const GT2 = { pitch: 2, tips: 0.254 }; // tips: from the pitch line, in the middle of the belt's cords, down to the tips of the teeth
function pulley({ teeth, bore, seat, rim, hub }) {
  const [inner, outer] = [seat / 2, seat / 2 + rim.t];
  const end = outer + hub.h;
  return {
    solids: [
      { d: rim.d, at: [0, 0], from: -outer, to: -inner },
      { d: (teeth * GT2.pitch) / Math.PI - 2 * GT2.tips, clear: rim.d, at: [0, 0], from: -inner, to: inner },
      { d: rim.d, at: [0, 0], from: inner, to: outer },
      { d: hub.d, at: [0, 0], from: outer, to: end },
    ],
    hollows: [{ d: bore, at: [0, 0], from: -outer, to: end }],
  };
}

// A brass insert with a thread, melted into plastic. "at" is the middle of the face that ends flush with the plastic, and "axis" points
// out of the plastic there, as for the screw that goes in: the body lies from "at" the other way, into the plastic.
//   d: over the knurls    long    hole: the diameter of the hole it is melted into
const insert = (thread, d, long, hole) => ({
  solids: [{ d, hole, at: [0, 0], from: -long, to: 0 }],
  hollows: [{ d: thread, at: [0, 0], from: -long, to: 0 }],
});

// A round magnet. "at" is the middle of the face that shows, and "axis" points out of the material there: the body lies the other way.
const magnet = (d, t) => ({ solids: [{ d, at: [0, 0], from: -t, to: 0 }] });

// A rod end: a ring around a ball with a bore, on a threaded shank. "at" is the centre of the ball and "axis" the line of the bore, so
// that it sits on the bolt it turns on. The shank lies along X, the first sketch direction, and "rot" about the axis turns it.
//   bore: also the thread    ring: { d, t }    ball: how wide it is along the bore    flat: across the flat ends of the ball
//   end: from the centre of the ball to the end of the shank    long: the thread
// The size of the ball follows from its width and its flat ends. Between the ring and the thread the drawing has a wedge without
// numbers: here it is a block half as wide as the ring. The ball and the ring are one solid, so the ball does not turn in it.
const rodEnd = ({ bore, ring, ball, flat, end, long, tilts, weight }) => ({
  solids: [
    { d: ring.d, at: [0, 0], from: -ring.t / 2, to: ring.t / 2 },
    { ball: Math.hypot(ball, flat), at: [0, 0], mid: 0, wide: ball },
    { box: [[ring.d / 4, -ring.d / 4, -ring.t / 2], [end - long, ring.d / 4, ring.t / 2]] },
    { d: bore, core: coreOf(bore), clear: CLEAR[bore], along: 'X', at: [0, 0], from: end - long, to: end },
  ],
  hollows: [{ d: bore, at: [0, 0], from: -ball / 2, to: ball / 2 }],
  tilts,
  weight,
});

// A ball on a threaded shank. "at" is the centre of the ball, which is also the point the joint turns about, and "axis" points from the
// shank to the ball. The collar lies flat on the piece that the shank goes into.
//   thread: { d, long: below the collar }    up: from the underside of the collar to the centre of the ball    af: of the collar
// The drawing has no number for the neck, half as wide as the ball, and the collar, a sixth of the ball thick: they are read off it to
// scale. Here the neck is straight, the collar a plain hexagon and the ball whole, without the small flat on its top.
const ballStud = ({ ball, thread, up, af, weight }) => ({
  solids: [
    { d: thread.d, core: coreOf(thread.d), clear: CLEAR[thread.d], at: [0, 0], from: -up - thread.long, to: -up },
    { af, at: [0, 0], from: -up, to: ball / 6 - up, seat: true },
    { d: ball / 2, at: [0, 0], from: ball / 6 - up, to: -ball / 4 }, // ends inside the ball
    { ball, at: [0, 0], mid: 0 },
  ],
  weight,
});

const PARTS = {
  // TowerPro SG90. https://components101.com/sites/default/files/component_datasheet/SG90%20Servo%20Motor%20Datasheet.pdf
  // gives the body as 22.2 x 11.8, 32.2 over the ears and 16 to their underside, and
  // https://www.friendlywire.com/projects/ne555-servo-safe/SG90-datasheet.pdf 29 for the height with the shaft.
  // The other sizes have no number there: they are read off the drawing or usual for this servo, so measure yours.
  // Both give 9 g and a stall torque of 1.8 kgf cm, at 4.8 V, and say that it turns about 180 degrees, 90 each way.
  'servo micro': servo({
    body: [22.2, 11.8, 22.5], end: 5.9, ears: { len: 32.2, under: 16, t: 2.5 },
    screws: { d: 2, apart: 27.8, across: 0 }, boss: { d: 11.6, h: 4 }, shaft: { d: 4.8, h: 2.5 },
    weight: 9, stall: 1.8, travel: 180,
  }),
  // TowerPro MG996R. https://www.electronicoscaldas.com/datasheet/MG996R_Tower-Pro.pdf gives the body as 40.7 long (40.3 in
  // the drawing), 20 wide and 36.6 high, 53.6 over the ears, 26.6 to their underside and 42.9 for the height with the shaft.
  // The other sizes are read off the drawing or usual for this servo. The screw holes are open at the ends of the ears, as drawn.
  // It gives 55 g, and a stall torque of 9.4 kgf cm at 4.8 V and 11 at 6 V. It says that it turns about 120 degrees, 60 each way.
  'servo standard': servo({
    body: [40.7, 20, 36.6], end: 10.35, ears: { len: 53.6, under: 26.6, t: 2.6 },
    screws: { d: 4.4, apart: 49.5, across: 10 }, boss: { d: 17, h: 1.7 }, shaft: { d: 5.9, h: 4.6 },
    weight: 55, stall: 9.4, travel: 120,
  }),
  // DSServo DS3218, of the 20 kg class. https://www.dsservo.com/d_file/DS3218%20datasheet.pdf gives the body as 40 x 20 and 40.4 high
  // (40.5 in the table), 54.5 over the ears, 27.7 to their underside, and the screw holes 49.5 and 10 apart.
  // Read off the drawing to scale: the middle of the shaft 10 from the end, the ears 3.2 thick, the holes 4.5 wide and the boss.
  // The holes are open at the ends of the ears there, and here a thin wall is left. The horn hides the shaft: it has the usual 25 teeth,
  // and its size here is that of the MG996R, so measure yours.
  // It gives 60 g, and a stall torque of 18 kgf cm at 5 V, the lowest it lists, and 21.5 at 6.8 V.
  // It comes in two versions, of 180 and of 270 degrees. Here it is the one of 180, so that nobody counts on more than they get.
  'servo strong': servo({
    body: [40, 20, 40.4], end: 10, ears: { len: 54.5, under: 27.7, t: 3.2 },
    screws: { d: 4.5, apart: 49.5, across: 10 }, boss: { d: 14, h: 1.2 }, shaft: { d: 5.9, h: 5.1 },
    weight: 60, stall: 18, travel: 180,
  }),
  // Stepper motors as Pololu sells them. NEMA sets the front only, and the same front comes with longer and shorter bodies.
  // The corners are square here and the flat side of the shaft is left out.
  // The weights and holding torques are those on https://www.pololu.com/product/1209, 2267 and 1476.
  // SY35ST36-1004A. https://www.pololu.com/file/0J689/SY35ST36-1004A.pdf
  'stepper nema14': stepper({
    wide: 35.2, long: 36, boss: { d: 22, h: 2 }, shaft: { d: 5, h: 21 }, screws: { d: 3, apart: 26, deep: 3.5 },
    weight: 180, holds: 1.4,
  }),
  // SY42STH38-1684A. https://www.pololu.com/file/0J714/SY42STH38-1684A.pdf has no number for the height of the boss: 2 is usual.
  'stepper nema17': stepper({
    wide: 42.3, long: 38, boss: { d: 22, h: 2 }, shaft: { d: 5, h: 24 }, screws: { d: 3, apart: 31, deep: 4.5 },
    weight: 285, holds: 3.7,
  }),
  // SY57STH41-1006A. https://www.pololu.com/file/0J627/SY57STH41-1006A.pdf rounds the shaft to 6.3: it is a quarter inch, says
  // https://www.pololu.com/product/1476. The width of the notches behind the corners is read off the drawing.
  'stepper nema23': stepper({
    wide: 56.4, long: 41, flange: 5, notch: 10, boss: { d: 38.1, h: 1.6 }, shaft: { d: 6.35, h: 20.6 }, screws: { d: 5, apart: 47.1, deep: 5 },
    weight: 450, holds: 4,
  }),
  // StepperOnline 34HS31-5504S. https://web.archive.org/web/2020/https://www.omc-stepperonline.com/download/34HS31-5504S.pdf
  // It gives 2.3 kg and 4.5 Nm. The width of the notches is read off the drawing, and the key on the shaft is left out.
  'stepper nema34': stepper({
    wide: 85.8, long: 80, flange: 10, notch: 17, boss: { d: 73, h: 1.6 }, shaft: { d: 14, h: 35 }, screws: { d: 6.5, clear: CLEAR[6], apart: 69.6, deep: 10 },
    weight: 2300, holds: 45.9,
  }),
  // 28BYJ-48, the small stepper with a gearbox. "at" is the middle of the shaft in the face it is mounted by, as for the gear motors
  // below, and the middle of the round body is 8 from there towards -X, with an ear on either side and the box for the cable at the
  // far end. Kiatronics: https://components101.com/sites/default/files/component_datasheet/28byj48-step-motor-datasheet.pdf
  // These have no number there and are read off the drawing: how deep the cable box is (15.9), and the width (18.4) and place of its
  // shoulders. The ears are not drawn from the side: their 0.85 is from
  // https://github.com/nophead/NopSCADlib/blob/master/vitamins/geared_steppers.scad. The cable is left out. The data sheet has no weight:
  // 37 g is that of the same size of motor on https://www.adafruit.com/product/858.
  'stepper 28BYJ-48': {
    solids: [
      { d: 28, at: [-8, 0], from: -19, to: 0, seat: true },
      { box: [[-11.5, -17.5, -0.85], [-4.5, 17.5, 0]], seat: true }, // the ears, and their round ends
      ...[-17.5, 17.5].map((y) => ({ d: 7, at: [-8, y], from: -0.85, to: 0, seat: true })),
      { box: [[-25, -7.3, -15.9], [-16, 7.3, 0]], seat: true }, // the cable box, and its shoulders
      { box: [[-22, -9.2, -15.9], [-18.9, 9.2, 0]], seat: true },
      { d: 9, at: [0, 0], from: 0, to: 1.5 },
      { d: 5, at: [0, 0], from: 1.5, to: 10 },
    ],
    hollows: [[-3, -1.5], [1.5, 3]].map(([a, b]) => ({ box: [[a, -3, 4], [b, 3, 10]] })),
    screws: { d: 4.2, clear: CLEAR[4], at: [[-8, -17.5], [-8, 17.5]], from: -19, to: 10 },
    shaft: 5,
    weight: 37,
  },
  // Industrial servo motors, AutomationDirect SureServo2 without a brake. Many makers have the same front, but other lengths and cables.
  // SV2L-204N. https://cdn.automationdirect.com/static/drawings/2d/SV2L-204N.pdf. The weight and the rated torque, 1.27 Nm, are on page A-13 of
  // https://cdn.automationdirect.com/static/manuals/sureservo2manual/sureservo2manual.pdf, for a motor on a metal plate that takes its heat away.
  // Read off the drawing to scale: the thickness of the flange, the notches, and where the block for the cables is. The key is left out.
  'flange motor 60mm': flangeMotor({
    wide: 60, long: 106, flange: 7, notch: 10, boss: { d: 50, h: 3 }, shaft: { d: 14, h: 30 }, screws: { d: 5.5, clear: CLEAR[5], apart: 49.5, deep: 7 },
    plug: { h: 13.3, y: [-12, 16.3], z: [-102, -52.2] }, weight: 1400, rated: 12.9, watts: 400,
  }),
  // SV2L-207N, 2.39 Nm. https://cdn.automationdirect.com/static/drawings/2d/SV2L-207N.pdf, and the same page of that manual.
  // Read off as above, but for the notches, which are not to be seen there: they leave room for an M6 nut.
  'flange motor 80mm': flangeMotor({
    wide: 80, long: 115.8, flange: 8, notch: 14, boss: { d: 70, h: 3 }, shaft: { d: 19, h: 40 }, screws: { d: 6.6, clear: CLEAR[6], apart: 63.6, deep: 8 },
    plug: { h: 13.5, y: [-12.3, 16], z: [-112.8, -64] }, weight: 2800, rated: 24.3, watts: 750,
  }),
  // DC gear motors. "at" is the middle of the shaft in the face the motor is mounted by.
  // N20 micro metal gear motor, all ratios but 1000:1, which is 3.5 longer. The size without an encoder, page 8 of
  // https://www.pololu.com/file/0J1487/pololu-micro-metal-gearmotors_rev-6-2.pdf. The depth of the screw holes, which is the front plate,
  // and the start of the flat on the shaft are read off the drawing. The gearbox is a full block here, the motor has square
  // corners, and the two terminals, which reach 0.6 further back, are left out. The weight is that on https://www.pololu.com/product/1093.
  'gearmotor N20': {
    solids: [
      { box: [[-6, -5, -9], [6, 5, 0]], seat: true },
      { box: [[-6, -5, -24], [6, 5, -9]] },
      { d: 5, at: [0, 0], from: -25.2, to: -24 },
      { d: 4, at: [0, 0], from: 0, to: 0.7 },
      { d: 3, at: [0, 0], from: 0.7, to: 10 },
    ],
    hollows: [{ box: [[-2, 1, 1], [2, 2, 10]] }],
    screws: { d: 1.6, clear: CLEAR[1.6], at: [[-4.5, 0], [4.5, 0]], from: -0.8, to: 10 },
    shaft: 3,
    weight: 9.5,
  },
  // Yellow TT motor, 1:48, as SparkFun sells it: DG01D. https://cdn.sparkfun.com/datasheets/Robotics/DG01D.pdf
  // "at" is on the face without the locating pin, and the motor lies towards -X. The clip that holds it stands out in front of that face.
  // These have no number there and are read off the drawing: where the gearbox (36.9 long) and the narrower part behind it end, the
  // width and thickness of the motor and of the tab, the pin, the ring round the rear shaft, and the clip but for its 22.5 over the hooks.
  // Corners are square here, and the holes in the ends of the shaft are left out.
  'gearmotor TT': {
    solids: [
      { box: [[-25.7, -11.25, -18.8], [11.2, 11.25, 0]], seat: true },
      { box: [[11.2, -2.5, -10.9], [16.2, 2.5, -7.9]] }, // the tab
      { box: [[-37.1, -11.25, -17.3], [-25.7, 11.25, 0]], seat: true },
      { box: [[-51.3, -9.9, -16.2], [-37.1, 9.9, -1.1]] }, // the motor
      { box: [[-39.3, -6, -18.1], [-28.8, 6, 0.8]] }, // the clip, and its hooks
      { box: [[-53, -4, -18.1], [-39.3, 4, 0.8]] },
      { box: [[-33.5, -2.7, -19.9], [-30.2, 2.7, 2.6]] },
      { d: 4, at: [-11.2, 0], from: -20.8, to: -18.8 }, // the pin
      { d: 7.2, at: [0, 0], from: -19.1, to: -18.8 },
      { d: 5.4, at: [0, 0], from: -27.8, to: 9.8 },
    ],
    hollows: [
      ...[[-27.8, -19.9], [1.9, 9.8]].flatMap(([from, to]) => [[-3, -1.8], [1.8, 3]].map(([a, b]) => ({ box: [[a, -3, from], [b, 3, to]] }))),
      { d: 2.8, at: [13.8, 0], from: -10.9, to: -7.9 },
    ],
    screws: { d: 3, clear: CLEAR[3], at: [[-20.6, -8.75], [-20.6, 8.75]], from: -27.8, to: 9.8 },
    shaft: 5.4,
  },
  // Harmonic Drive CSG-17-100-2UH and CSG-25-100-2UH, closed units with an output bearing. Pages 109 to 117 of
  // https://harmonicdrive.de/fileadmin/Downloads/Produkte/Kataloge/Harmonic_Drive_Gears_EN_1053522.pdf give all sizes, the weight and
  // the rated torque, which is for 2000 turns a minute at the input. It may be 51 and 140 Nm on average where the motor turns slower.
  // Read off drawings: the efficiency, from the curve for 2000 turns a minute at 20 degrees, and that a hole of each circle is on one line
  // through the middle, which is X here. Left out: the threaded holes between those for the screws, the keyway and the hole in the output.
  'harmonic reducer CSG-17': harmonic({
    A: 79, C: 37, D: 8, F: 8, G: 2, I: 16.5, J: 4.5, L: 0.5, N: 20.7, O: 63, P: 62, Q: 49.5, T: 48, U: 8, k: 38, y: 18,
    mount: { screw: 4, d: 4.5, count: 8, circle: 71 }, output: { screw: 5, deep: 10, count: 6, circle: 27 }, torque: 31, weight: 680,
  }),
  'harmonic reducer CSG-25': harmonic({
    A: 107, C: 46, D: 6, F: 10, G: 3, I: 18.5, J: 4.5, L: 0.5, N: 21.6, O: 86, P: 85, Q: 73, T: 67, U: 14, k: 58, y: 26,
    mount: { screw: 5, d: 5.5, count: 10, circle: 96 }, output: { screw: 8, deep: 12, count: 8, circle: 42 }, torque: 87, weight: 1500,
  }),
  // Nabtesco Neco-25 with housing B, a ratio of 81 and no motor adapter: the closed unit with the cycloidal gear of the RV-25N in it. The
  // catalogues of the bare RV gears have no bolt circles. Pages 8 to 11 of
  // https://www.nabtesco.de/fileadmin/04_Service/05_Downloads/01_Produktkataloge/Neco_catalogue_EN_web.pdf give the sizes, the weight, the
  // rated torque, at 15 turns a minute of the output, and the efficiency, which is that at the start.
  // Its face lies against the back of the fixed piece, and the output goes through that. The bore takes a shaft of 19, or of 14 or 16 with
  // a bushing, and is as deep here as the longest shaft it takes. Read off the drawing: the angles of the holes, but for the 22.5 that is
  // given. Towards the motor the housing narrows from 113 to 78 as a cone: here it is 113 all the way. The two threads that push it off
  // and the shallow hole of 24 in the output are left out.
  'cycloidal reducer Neco-25': reducer({
    rounds: [
      { d: 48, from: -105.1, to: -92 }, // the clamp for the shaft, with the room its screw needs as it turns
      { d: 60, from: -92, to: -86.5 },
      { d: 113, from: -86.5, to: -30.5 },
      { d: 133, from: -30.5, to: 0, seat: true },
      { d: 113, from: 0, to: 24.8 },
      { d: 94, from: 24.8, to: 30.5, seat: true },
    ],
    bore: { d: 19, from: -105.1, to: -69.5 },
    circles: [
      { d: 5.8, clear: CLEAR[5], circle: 123.5, turns: evenly(16), from: -30.5, to: INTO_PIECE },
      { d: 10, clear: CLEAR[10], circle: 65, turns: evenly(3).flatMap((turn) => [turn - 22.5, turn + 22.5]), from: 16, to: 30.5 + INTO_PIECE },
      { d: 6, clear: CLEAR[6], circle: 73, turns: evenly(3), from: 20.5, to: 30.5 + INTO_PIECE }, // three more in the output
      { d: 5, clear: CLEAR[5], circle: 68, turns: evenly(4), from: -86.5 - INTO_PIECE, to: -74.5 }, // for the plate of the motor
    ],
    ratio: 81, bears: fromNm(245), efficiency: 0.8, weight: 6700,
  }),
  // Bore, outside and width from ISO 15, as in https://github.com/boltsparts/BOLTS/blob/master/data/bearings.blt
  'bearing 623': bearing(3, 10, 4),
  'bearing 625': bearing(5, 16, 5),
  'bearing 626': bearing(6, 19, 6),
  'bearing 608': bearing(8, 22, 7),
  'bearing 6000': bearing(10, 26, 8),
  'bearing 6001': bearing(12, 28, 8),
  'bearing 6002': bearing(15, 32, 9),
  'bearing 6004': bearing(20, 42, 12),
  'bearing 6005': bearing(25, 47, 12),
  'bearing 6006': bearing(30, 55, 13),
  'bearing 6007': bearing(35, 62, 14),
  // 6008, 6010 and the thin ones are not in that table: https://www.ntnglobal.com/en/products/catalog/pdf/2203E.pdf.
  // Some makers call the thin ones 61800 to 61810.
  'bearing 6008': bearing(40, 68, 15),
  'bearing 6010': bearing(50, 80, 16),
  'bearing 6800': bearing(10, 19, 5),
  'bearing 6805': bearing(25, 37, 7),
  'bearing 6806': bearing(30, 42, 7),
  'bearing 6808': bearing(40, 52, 7),
  'bearing 6810': bearing(50, 65, 7),
  // Tapered roller bearings: bore, outside and the whole width T from ISO 355, as in that same catalogue.
  'bearing 30204': taperedBearing(20, 47, 15.25),
  'bearing 30205': taperedBearing(25, 52, 16.25),
  'bearing 30206': taperedBearing(30, 62, 17.25),
  'bearing 30208': taperedBearing(40, 80, 19.75),
  // https://github.com/nophead/NopSCADlib/blob/master/vitamins/linear_bearings.scad
  'bearing LM6UU': linearBearing(6, 12, 19, { d: 11.5, wide: 1.1, apart: 13.5 }),
  'bearing LM8UU': linearBearing(8, 15, 24, { d: 14.3, wide: 1.1, apart: 17.5 }),
  'bearing LM10UU': linearBearing(10, 19, 29, { d: 18, wide: 1.3, apart: 22 }),
  // THK's cross-roller rings, catalogue 501E, pages A18-20 and A18-21, with all sizes, both circles and the weight:
  // https://web.archive.org/web/2020id_/https://tech.thk.com/en/products/pdf/en_a18_020.pdf
  // How the one circle is turned against the other has no number there: here both start on X.
  // Their names don't start with "bearing", as they are held by screws and a shaft may go through them freely.
  'crossed-roller bearing RU42': crossedRoller({
    bore: 20, d: 70, wide: 12, between: { inner: 37, d: 47 }, weight: 290,
    inner: { d: 3, clear: CLEAR[3], count: 6, circle: 28 }, outer: { d: 3.4, count: 6, circle: 57, head: { d: 6.5, deep: 3.3 } },
  }),
  'crossed-roller bearing RU66': crossedRoller({
    bore: 35, d: 95, wide: 15, between: { inner: 59, d: 74 }, weight: 620,
    inner: { d: 4, clear: CLEAR[4], count: 8, circle: 45 }, outer: { d: 4.5, count: 8, circle: 83, head: { d: 8, deep: 4.4 } },
  }),
  // igus iglide PRT-01-30, a slewing ring that slides on plastic: https://www.igus.com/_Product_Files/Download/pdf/PRT.pdf, pages 17.2
  // (0.88 lb) and 17.3 (the sizes). That the outer ring is halfway up is read off the drawing.
  'slewing bearing PRT-01-30': slewing({
    bore: 30, weight: 399,
    inner: { d: 82, high: 29, screws: { d: 4, clear: CLEAR[4], count: 8, circle: 42.5 } },
    outer: { d: 100, high: 10, screws: { d: 4.5, count: 8, circle: 91 } },
  }),
  // Smooth rods, as linear bearings slide on. They are sold by their diameter and cut to any length.
  'rod 3mm': rod(3),
  'rod 4mm': rod(4),
  'rod 5mm': rod(5),
  'rod 6mm': rod(6),
  'rod 8mm': rod(8),
  'rod 10mm': rod(10),
  'rod 12mm': rod(12),
  // Rod ends with a male thread, DIN ISO 12240-4 series K, maintenance-free. mbo Osswald gives d, d2, A, B, d1, h, l1, the angle and the mass:
  // https://www.mbo-osswald.de/en/shop/rod-ends-din-iso-12240-4-din-648-k-series-maintenance-free-version-male-thread
  // Some makers have a thread a millimetre longer. The thread is not modelled.
  'rod end M5': rodEnd({ bore: 5, ring: { d: 18, t: 6 }, ball: 8, flat: 7.7, end: 33, long: 19, tilts: 13, weight: 13 }),
  'rod end M6': rodEnd({ bore: 6, ring: { d: 20, t: 6.75 }, ball: 9, flat: 8.9, end: 36, long: 21, tilts: 13, weight: 20 }),
  'rod end M8': rodEnd({ bore: 8, ring: { d: 24, t: 9 }, ball: 12, flat: 10.4, end: 42, long: 25, tilts: 14, weight: 33 }),
  // Flexible aluminium couplings with clamp hubs. ServoCity 4002-0005-0005 and 4002-0005-0008: the outside and the length are measured in
  // https://www.servocity.com/content/step_files/4002-0005-0005.zip and https://www.servocity.com/content/step_files/4002-0005-0008.zip.
  'coupling 5x5': coupling(5, 5, 20, 25),
  'coupling 5x8': coupling(5, 8, 20, 25),
  // ABP WKAK 2532 63/08 and 08/08. https://www.dold-mechatronik.de/documents/ABP/PDF/WKAK2532-WKAK3038.pdf
  // Other makers have other sizes for the same bores, so measure yours.
  'coupling 6.35x8': coupling(6.35, 8, 25, 32),
  'coupling 8x8': coupling(8, 8, 25, 32),
  // ISO 4762: the plain head at its largest, and the key with the least depth, as in
  // https://github.com/shaise/FreeCAD_FastenersWB/blob/master/FsData/iso4762def.csv. The thread is not modelled.
  'screw M2': screw(2, { d: 3.8, h: 2 }, { af: 1.5, deep: 1 }),
  'screw M2.5': screw(2.5, { d: 4.5, h: 2.5 }, { af: 2, deep: 1.1 }),
  'screw M3': screw(3, { d: 5.5, h: 3 }, { af: 2.5, deep: 1.3 }),
  'screw M4': screw(4, { d: 7, h: 4 }, { af: 3, deep: 2 }),
  'screw M5': screw(5, { d: 8.5, h: 5 }, { af: 4, deep: 2.5 }),
  'screw M6': screw(6, { d: 10, h: 6 }, { af: 5, deep: 3 }),
  'screw M8': screw(8, { d: 13, h: 8 }, { af: 6, deep: 4 }),
  // ISO 4032: across flats, and the largest height, as in
  // https://github.com/shaise/FreeCAD_FastenersWB/blob/master/FsData/iso4032def.csv. The hole is as wide as the screw, without a thread.
  'nut M2': nut(2, 4, 1.6),
  'nut M2.5': nut(2.5, 5, 2),
  'nut M3': nut(3, 5.5, 2.4),
  'nut M4': nut(4, 7, 3.2),
  'nut M5': nut(5, 8, 4.7),
  'nut M6': nut(6, 10, 5.2),
  'nut M8': nut(8, 13, 6.8),
  // DIN 985, with a nylon ring that keeps it from working loose: across flats, and the largest height. The ring is not drawn.
  'lock nut M3': nut(3, 5.5, 4),
  'lock nut M4': nut(4, 7, 5),
  'lock nut M5': nut(5, 8, 5),
  'lock nut M6': nut(6, 10, 6),
  'lock nut M8': nut(8, 13, 8),
  // ISO 7089: bore, outside and thickness.
  'washer M2': washer(2.2, 5, 0.3),
  'washer M2.5': washer(2.7, 6, 0.5),
  'washer M3': washer(3.2, 7, 0.5),
  'washer M4': washer(4.3, 9, 0.8),
  'washer M5': washer(5.3, 10, 1),
  'washer M6': washer(6.4, 12, 1.6),
  'washer M8': washer(8.4, 16, 1.6),
  // ruthex RX-M2x4, RX-M2.5x5.7, RX-M3x5.7, RX-M4x8.1 and RX-M5x9.5: the lengths are in these names, the outsides are in the drawings at
  // https://www.ruthex.de/pages/cad-daten, but for M2, and the holes are the drills the maker sells for them (3.2, 4.0, 5.6 and 6.4).
  // The outside of M2 is from https://github.com/nophead/NopSCADlib/blob/master/vitamins/inserts.scad, which has the same holes.
  // Other makers have other sizes. The hole is as wide as the screw, without a thread, and the knurls are a plain ring.
  'heat-set insert M2': insert(2, 3.6, 4, 3.2),
  'heat-set insert M2.5': insert(2.5, 4.6, 5.7, 4),
  'heat-set insert M3': insert(3, 4.6, 5.7, 4),
  'heat-set insert M4': insert(4, 6.3, 8.1, 5.6),
  'heat-set insert M5': insert(5, 7.1, 9.5, 6.4),
  // Neodymium discs, named by diameter x thickness as they are sold. Their strength is not in the name.
  'magnet 5x2': magnet(5, 2),
  'magnet 6x2': magnet(6, 2),
  'magnet 6x3': magnet(6, 3),
  'magnet 8x3': magnet(8, 3),
  'magnet 10x2': magnet(10, 2),
  'magnet 10x3': magnet(10, 3),
  'magnet 12x3': magnet(12, 3),
  'magnet 20x3': magnet(20, 3),
  // DIN 71803 form C, with a threaded shank, named by the ball. mbo Osswald gives d1, d2, l2, l3, the width across flats and the weight:
  // https://www.mbo-osswald.de/en/shop/ball-studs-din-71803-form-c-with-threaded-stud-and-spanner-surface. The thread is not modelled.
  'ball stud 8mm': ballStud({ ball: 8, thread: { d: 5, long: 10.2 }, up: 9, af: 7, weight: 5 }),
  'ball stud 10mm': ballStud({ ball: 10, thread: { d: 6, long: 12.5 }, up: 11, af: 8, weight: 8 }),
  'ball stud 13mm': ballStud({ ball: 13, thread: { d: 8, long: 16.5 }, up: 13, af: 11, weight: 18 }),
  // The usual lead screw of 8 mm. It is a plain cylinder at its outside diameter: the thread is not drawn.
  'lead screw T8': rod(8),
  // The usual brass nut for an 8 mm lead screw, LSN8x2 in https://github.com/nophead/NopSCADlib/blob/master/vitamins/leadnuts.scad.
  // No standard sets these sizes and some sellers have others, so measure yours. The thread is not modelled.
  'lead screw nut T8': flangedNut({
    bore: 8, body: { d: 10.2, h: 10 }, flange: { d: 22, h: 3.5 }, collar: 1.5, screws: { d: 3.5, circle: 16 },
  }),
  'profile 2020': profile(1),
  'profile 2040': profile(2),
  'linear rail MGN9': linearRail(MGN9, { d: 6, deep: 3.5 }),
  'linear rail MGN12': linearRail(MGN12, { d: 6, deep: 4.5 }),
  'carriage MGN9H': railCarriage(MGN9, { long: 39.9, wide: 20, under: 2, high: 10, screws: { along: 16, across: 15, deep: 3 } }),
  'carriage MGN12H': railCarriage(MGN12, { long: 45.4, wide: 27, under: 3, high: 13, screws: { along: 20, across: 20, deep: 3.5 } }),
  // GT2 pulleys for a belt 6 wide. No standard sets the rims and the hub and some sellers have others, so measure yours.
  // All sizes of the one with 16 teeth, and the 0.254, are from https://github.com/nophead/NopSCADlib/blob/master/vitamins/pulleys.scad
  // and belts.scad beside it.
  'pulley GT2-16 5mm': pulley({ teeth: 16, bore: 5, seat: 7, rim: { d: 13, t: 1 }, hub: { d: 13, h: 5 } }),
  // With 20 teeth as Adafruit sells them: https://www.adafruit.com/product/1251 gives 16 long, 16 across and 12.2 over the teeth, and
  // https://www.adafruit.com/product/1252 the same 16 across with a bore of 8. Only usual, and not given there: how the length is
  // shared out, which is as in the Ultimaker pulley of that library, a hub as wide as the rims, and 16 long also with a bore of 8.
  'pulley GT2-20 5mm': pulley({ teeth: 20, bore: 5, seat: 7.5, rim: { d: 16, t: 1 }, hub: { d: 16, h: 6.5 } }),
  'pulley GT2-20 8mm': pulley({ teeth: 20, bore: 8, seat: 7.5, rim: { d: 16, t: 1 }, hub: { d: 16, h: 6.5 } }),
};

// The round horn of the MG996R, 25 teeth. The drawing in its data sheet, linked above, shows it from the side without sizes:
// 21 wide, 2 thick, a hub of 8 that ends 6 below the face, and the face 8 above the body are read off it to scale. The 47.6 it
// gives for the height with the horn would put the face 11 above the body, where the hub hardly reaches the shaft.
// The screw holes are not drawn: a circle of 14 with holes of 1.6 is usual, close to the 13.8 and 1.6 of the Hitec R-O25, page 48 of
// https://shop.multiplex-rc.de/userdata/files/HITEC%20ALL%20SERVO%20HORN_Rev%20D_230428.pdf. Measure the width, the circle and the height.
// The DS3218 has 25 teeth too, and the face of the horn in its drawing is 7.8 above the body.
PARTS['horn standard'] = horn({
  sits: { on: ['servo standard', 'servo strong'], up: 8 }, plate: [{ d: 21, at: [0, 0] }], t: 2, hub: { d: 8, deep: 6 }, head: { d: 8, h: 0.8 },
  screws: { d: 1.6, clear: CLEAR[2], at: [[7, 0], [0, 7], [-7, 0], [0, -7]] },
});
// The straight horn of the SG90, along X. https://www.auselectronicsdirect.com.au/assets/brochures/TA0132.pdf, page 5, horn 1, gives
// 32 long, 1.5 thick, a hub of 6.9 that goes on for 2.5, and holes of 1 every 2 mm from 4 to 14. Every other hole is left out, as
// in an opening they would run into each other. The arms get narrower in steps here, at widths read off that drawing. The face is
// 31 above the bottom of the servo in the SG90 data sheet above. The head of the screw is only usual: measure it and the height.
PARTS['horn micro'] = horn({
  sits: { on: ['servo micro'], up: 8.5 }, t: 1.5, hub: { d: 6.9, deep: 4 }, head: { d: 5, h: 0.5 },
  plate: [{ d: 6.9, at: [0, 0] }, { x: 9, y: 2.6 }, { x: 14, y: 2.35 }, { d: 4, at: [-14, 0] }, { d: 4, at: [14, 0] }],
  screws: { d: 1, clear: 2, at: [-14, -10, -6, 6, 10, 14].map((x) => [x, 0]) },
});

export const BOUGHT = Object.keys(PARTS);

/** Whether a part comes in any length, so that its step needs a "len". */
export const hasLength = (name) => Object.hasOwn(PARTS, name ?? '') && typeof PARTS[name] === 'function';

/** The solids and holes of a part. Throws with the names there are when it is not one of them, and when it lacks its length. */
export function boughtPart(name, len) {
  if (hasLength(name)) {
    if (len > 0) return PARTS[name](len);
    const meant = name.startsWith('screw') ? 'its length below the head' : 'its whole length';
    throw new Error(`"${name}" needs a "len" of more than 0: ${meant}, in mm`);
  }
  if (Object.hasOwn(PARTS, name ?? '')) return PARTS[name];
  const known = `the known ones are ${BOUGHT.map((one) => `"${one}"`).join(', ')}`;
  throw new Error(name === undefined ? `"part" is missing: ${known}` : `unknown part ${JSON.stringify(name)}: ${known}`);
}

const PULLEY = /^pulley (\S+)-(\d+) (\d+)mm$/;
const MAGNET = /^magnet ([\d.]+)x([\d.]+)$/;
const STUD = /^ball stud ([\d.]+)mm$/;
const HORNS = { 'horn standard': 'round', 'horn micro': 'two-armed' };

/**
 * What to buy, from a list of { part, len, count }: "4 standard servos, 4 round horns for a standard or strong servo, 1 5 to 8 mm coupling, 8 M3 screws 12 long, 2 8 mm rods 300 long, 2 M6 rod ends, 1 10 mm ball stud with an M6 thread".
 * A reducer is sold in several ratios, so its own is said: "1 CSG-17 harmonic reducer with a ratio of 100".
 * A belt is drawn and not in PARTS, so it is { part: 'belt', len, wide, count }: "1 belt 214.2 mm long and 6 mm wide".
 * So is a spring, { part: 'spring', wide, wire, len, turns, legs, count }: "2 springs 10 mm wide, 1 mm wire, 30 mm long, 8 turns".
 */
export const toBuy = (list) => list.map(({ part, len, wide, wire, turns, legs, count }) => {
  const plural = count === 1 ? '' : 's';
  const [, belt, teeth, bore] = part.match(PULLEY) ?? [];
  if (belt) return `${count} ${belt} pulley${plural} with ${teeth} teeth and ${bore === '8' ? 'an' : 'a'} ${bore} mm bore`;
  if (part === 'belt') return `${count} belt${plural} ${len} mm long and ${wide} mm wide`;
  if (part === 'spring') return `${count} spring${plural} ${wide} mm wide, ${wire} mm wire, ${len} mm long, ${turns} ${turns === 1 ? 'turn' : 'turns'}${legs ? `, legs of ${legs.join(' and ')} mm` : ''}`;
  const [, across, thick] = part.match(MAGNET) ?? [];
  if (across) return `${count} magnet${plural} ${across} mm wide, ${thick} mm thick`;
  const [, ball] = part.match(STUD) ?? [];
  if (ball) return `${count} ${ball} mm ball stud${plural} with an M${boughtPart(part).solids[0].d} thread`;
  const [, kind, size] = part.match(/^(.+) (.+)$/);
  if (kind === 'flange motor') return `${count} ${boughtPart(part).watts} W servo motor${plural} with ${size.startsWith('8') ? 'an' : 'a'} ${size.replace('mm', ' mm')} flange`;
  if (HORNS[part]) return `${count} ${HORNS[part]} horn${plural} for a ${boughtPart(part).sits.on.map((name) => name.replace('servo ', '')).join(' or ')} servo`;
  if (kindOf(part) === 'reducer') return `${count} ${size} ${kind}${plural} with a ratio of ${boughtPart(part).ratio}`;
  const said = size.replace('nema', 'NEMA ').replace(/mm$/, ' mm').replace(/^([\d.]+)x([\d.]+)$/, '$1 to $2 mm');
  return `${count} ${said} ${kind}${plural}${len ? ` ${len} long` : ''}`;
}).join(', ');

/**
 * The kind of a part as TO_BUY in model.js has it: a lead screw is no screw to fasten with, and its nut is a nut, but a lock nut,
 * a flange motor, a rod end and a ball stud are kinds of their own. A harmonic and a cycloidal reducer are both a reducer. A belt or a spring has no size in its name.
 */
export const kindOf = (part) => (PULLEY.test(part) ? 'pulley' : part.match(/(lead screw|lock nut|flange motor|rod end|ball stud|\S+) \S+$/)?.[1] ?? part);

/** The answer to buyAsked() in model.js, from such a list: "To buy: 2 standard servos, 4 M3 screws 12 long." */
export function buySaid(list, { kinds, named }) {
  const wanted = kinds ? list.filter(({ part }) => kinds.includes(kindOf(part))) : list;
  return wanted.length ? `To buy: ${toBuy(wanted)}.` : `The model has no ${named} to buy.`;
}

/** Every screw hole of a part by itself, as { d, clear, at: [x, y], from, to }. */
export const screwHoles = ({ screws = [] }) => [screws].flat().flatMap(({ at, ...hole }) => at.map((one) => ({ ...hole, at: one })));

/** The solids of the opening for a part, with `gap` mm of room around it. */
export const openingFor = ({ solids }, gap) => solids.map(({ box, seat, open, clear = 0, hole, ...rod }) => {
  if (rod.ball) return { ...rod, ball: rod.ball + 2 * gap, ...(rod.wide && { wide: rod.wide + 2 * gap }) };
  const deeper = seat ? 0 : gap;
  if (box) return { box: box.map((corner, i) => corner.map((v, k) => v + (i ? 1 : -1) * (k === 2 ? deeper : gap))) };
  const across = rod.af ? { af: rod.af + 2 * gap } : { d: hole ?? Math.max(rod.d + 2 * gap, clear) };
  return { ...rod, ...across, from: rod.from - deeper, to: open ?? rod.to + deeper };
});

// How wide a solid is without what sits in the material around it: what is pressed in, and with `threads` also a thread that bites.
const heldAt = ({ hole, core }, threads) => hole ?? (threads ? core : undefined);

/** Whether a part is held by the material around its hole, which it is wider than. With `threads` a screw may be too. */
export const isPressedIn = ({ solids }, threads = false) => solids.some((one) => heldAt(one, threads));

/** The part as narrow as the holes it is pressed into, so without what sits in the material around them. With `threads` a screw is only its core. */
export const withoutGrip = (part, threads = false) => ({ ...part, solids: part.solids.map((one) => ({ ...one, d: heldAt(one, threads) ?? one.d })) });

/** The box around a part, as [low corner, high corner]. */
export function boxAround({ solids }) {
  const corners = solids.flatMap(({ box, ball, mid, wide = ball, d, af, along, at, from, to }) => {
    if (ball) return [-1, 1].map((way) => [...at.map((v) => v + (way * ball) / 2), mid + (way * wide) / 2]);
    if (along) return [[from, ...at.map((v) => v - d / 2)], [to, ...at.map((v) => v + d / 2)]];
    const half = af ? [af / Math.sqrt(3), af / 2] : [d / 2, d / 2]; // a hexagon has two corners on X
    return box ?? [[...at.map((v, k) => v - half[k]), from], [...at.map((v, k) => v + half[k]), to]];
  });
  return [Math.min, Math.max].map((pick) => [0, 1, 2].map((k) => pick(...corners.map((c) => c[k]))));
}

/** About where the centre of the weight of a part is, as if its boxes, cylinders and balls were all of one material. */
export function middleOf({ solids }) {
  const parts = solids.map(({ box, ball, mid, wide = ball, d, af, along, at, from, to }) => {
    if (ball) return { size: Math.PI * wide * (ball ** 2 / 4 - wide ** 2 / 12), mid: [...at, mid] };
    if (box) return { size: [0, 1, 2].reduce((all, k) => all * (box[1][k] - box[0][k]), 1), mid: box[0].map((v, k) => (v + box[1][k]) / 2) };
    return { size: (to - from) * (af ? (af * af * Math.sqrt(3)) / 2 : (Math.PI * d * d) / 4), mid: along ? [(from + to) / 2, ...at] : [...at, (from + to) / 2] };
  });
  const whole = parts.reduce((sum, { size }) => sum + size, 0);
  return [0, 1, 2].map((k) => parts.reduce((sum, { size, mid }) => sum + size * mid[k], 0) / whole);
}
