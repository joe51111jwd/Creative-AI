// Turns the part data into a real B-rep solid with replicad / OpenCascade.
// Runs in the worker (and in Node for the tests); `r` is the replicad module.

import { findBallLimits } from './ball-check.js';
import { beltLengths, beltOutline } from './belt.js';
import { findBallHolds } from './ball-hold.js';
import { keepsAway } from './clear.js';
import { boughtPart, boxAround as boxOfBought, hasLength, isPressedIn, openingFor, screwHoles, withoutGrip } from './bought.js';
import { camDrive, camOutline } from './cam.js';
import { handOf, putTurned, shortestCoil, stretchCoil, timesRows, turnedCoil, turnsOf, turnsWithLegs } from './coil.js';
import { ballSides } from './egg.js';
import { unknownFields, wrongFields } from './fields.js';
import { coneOf, gearOutline, PLAY as GEAR_PLAY, rackOutline as barOutline } from './gear.js';
import { gearTooth, rackOutline, ringSpace } from './gear-tooth.js';
import { findTight } from './fit.js';
import { writeGLB } from './glb.js';
import { bentTriangles, staysApart } from './gap.js';
import { findUnheld } from './held.js';
import { isWithin, layOut, unknownChars } from './letters.js';
import { chainOf, mechanismOf } from './linkage.js';
import { loadProblems } from './load.js';
import { rangeProblems } from './servo-range.js';
import { evaluate, isBought, isFixed, isPlural, isSpring, jointAxis, limitFault, onlyBought, paramsUsed, scopeOf } from './model.js';
import { driversIn, orderOf, poseBefore, restOf, roundOf } from './motion.js';
import { boxAround as boxOfForms, fieldOf, inside, patchesOf, sheetNet, skinOf } from './organic.js';
import { findPivots } from './pivot.js';
import { inRows, PIECE_GAP } from './rows.js';
import { findShortScrews } from './screw-reach.js';
import { refusedAfter, refusedField } from './sculpted.js';
import { shadesOf } from './shades.js';
import { findTightSlides } from './slide-fit.js';
import { goesAroundClear, holdsPoint, mayFace, meetingPlaces, meshed, OFF, planeBetween, planesAround, surelyThrough, surfacesApart, toTriangle } from './through.js';
import { writeThreeMF } from './three-mf.js';
import { findInPose, findTouch, SLIVER } from './touch.js';

const AXES = { X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1] };
// Sketch axes per normal: always X,Y / X,Z / Y,Z whichever way the step points.
const SKETCH = {
  X: { u: [0, 1, 0], n: [1, 0, 0], sign: 1 },
  Y: { u: [1, 0, 0], n: [0, -1, 0], sign: -1 },
  Z: { u: [1, 0, 0], n: [0, 0, 1], sign: 1 },
};
const TOL = 1e-3;
const MOST_HELIX = 45; // degrees that the teeth of a gear may slant
const HELIX_STEP = 15; // degrees that a gear with slanted teeth turns at most from one outline to the next
const SLICES = 8; // a leg of a spring is looked at in so many bits, to find what it touches nearest its tip
const MESH = 0.02; // how far the mesh that walls are checked with may be off the faces, as a part of the wall
const CHECKS = 48; // a free curve of an outline that was moved inwards is measured at so many steps
const PLAIN = new Set(['PLANE', 'CYLINDRE', 'CONE']); // cutting through faces of these kinds is quick
const FEW_FACES = 20; // so few plain faces take no time to cut through
const MANY = 20; // of more copies than this only the boxes are compared with the body
const OWN = ['extrude', 'cylinder', 'revolve', 'loft', 'sweep']; // steps that take "round"
const HOLLOWS = [...OWN, 'sphere']; // steps that take "hollow"
const BLENDS = [...OWN, 'sphere', 'tube']; // steps that take "blend" and "outside"
const NOTHING = 'it removes nothing: it does not touch the solid';
const DOME = [16.6, 33.2, 49.8, 66.4, 83]; // where along the quarter turn of a dome its sections lie, in degrees; uneven steps make it bulge
const BROKEN = 'the part would vanish with it, so it was left out: move it or change its sizes a little, or leave out its "round", "blend" or "repeat"';
const LOST = 'it was left out, because joining it to the part went wrong and a piece would have gone missing: move it or change its sizes or its path a little';
const FUZZ = 1e-3; // mm that faces may lie apart and still count as one, for a join that goes wrong without it
const HIDDEN = 'it adds nothing: it lies wholly inside the body, so remove it or move it to where it shows';
const NO_BLEND = 'there was nothing to blend into: it does not meet the body of its group';
const SPOTS = 60; // on so many points of a copy it is looked at whether it lies on another one
const MANY_PATCHES = 100; // a body with more smooth patches than this is a sheet or a flow, and is meshed for a file with a larger angle
const MOST_FACES = 200; // a copy with more faces than this is compared with another one by cutting them
// The lines two copies are weighed about: together they tell every way a weight can be spread, up to its second moments.
const TURNS = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [1, 0, 1], [0, 1, 1]];
const FEW = 4; // edges to round that do not meet are tried at least so many at once, as long as that goes
const EDGES_TRIED = 11000; // tries of a blend that does not go on in one piece, times the edges of the body
const BUNCH = 48; // a body with more than two times so many edges to round is taken apart into pieces with about so many each
const LEAST_TRIES = 12; // however many edges the body has
const RING = 8; // from so many copies all the way round, a cut in a round body is made in one sector and repeated
const SMALL_CUT = 0.03; // cuts that take no more than this share of a piece leave its pocket as it is
const ROWS = 20; // and from so many copies in all when they are rings of fewer, one above the other
const SHALLOW = 1; // mm, a groove or an engraved shape no deeper than this does not shape the pocket for a piece
const DENT = 1 / 6; // a blind cut that opens this part of a piece, as seen from there, or more makes a tray or cup of it
const LOOKS = 12; // on so many edges of a step a point is looked at, before the step is cut with the body
const NEARLY = 0.05; // an edge of a joint shorter than this, in mm, is where corners that nearly meet were joined apart
const INTO_WALL = 0.05; // what is cut off at the inner face of a wall ends this far inside it, in mm
const HAIR = 0.01; // mm, a rod that meets another one just as thick gets this much less in diameter when its blend fails
// Directions spread evenly all round, about 10 degrees apart.
const ALL_ROUND = Array.from({ length: 400 }, (_, i) => {
  const z = 1 - (2 * i + 1) / 400;
  const turn = i * Math.PI * (3 - Math.sqrt(5));
  return [Math.sqrt(1 - z * z) * Math.cos(turn), Math.sqrt(1 - z * z) * Math.sin(turn), z];
});
const EARLY = 0.01; // a hole's tool starts this far before its point, to cut the face cleanly
const PAST = 6; // so many sections a closed sweep runs on past its start, to be smooth there
const SECTION_TURN = Math.PI / 9; // a sweep turns at most about this far between two sections
const SMOOTH = Math.cos(Math.PI / 60); // faces that look the same way within 3 degrees meet without a crease
const FAINT = Math.cos(Math.PI / 30); // a crease of less than 6 degrees: 2 mm of rounding takes under 0.003 mm off it, and often fails
// The ridge of a thread, across: how far its foot goes into the body, as a part of its height; how much each side leans
// out for each mm of height; and as a part of the pitch, how wide its top is at least and at most, and its foot at most.
const RIDGE = { sunk: 0.15, slant: Math.tan(Math.PI / 6), top: [0.125, 0.25], widest: 0.95 };
// How a groove for it looks for the walls around it: along so many lines spread around the axis, at so many depths. Less
// wall than "least" mm behind it counts as none.
const GROOVE = { around: 24, depths: 6, least: 0.05 };
const RIDGE_TURNS = 3.02; // so many turns of a long ridge at least are joined with its wall, and the others repeat one of them
const mm = (v) => `${+v.toFixed(2)} mm`;
const FLIP = Symbol('flip'); // on a shape whose texts are drawn mirrored, see readable()
const ONLY = Symbol('only'); // on a text of which just the letter at this place is drawn, see alone()
const BLOCK = Symbol('block'); // on a text around a wall that is drawn as one block larger by this much, see blocksAround()
const DRIVE = Symbol('drive'); // on a cam: { wrong, drive }, the movement it has to make or why there is none
const UNGRIPPED = Symbol('ungripped'); // on a bought part: made without what it presses into the material around its hole: { threads }, see ungripped()
const HALF_ON = Symbol('halfOn'); // on a hollow sweep of which just the half away from this side is made, see thinHalf()
const isGiven = (v) => (v ?? null) !== null;
/** Whether a "hollow" leaves its walls closed all round. */
const isClosed = ({ open }) => [open ?? '+Z'].flat().length === 0;
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const size = (a) => Math.hypot(...a);
const unit = (a) => a.map((v) => v / size(a));
const dist = (a, b) => size(add(a, b, -1));
const between = (a, b) => a.map((v, k) => (v + b[k]) / 2);

// How far a point is from a straight line between two others.
function toLine(p, a, b) {
  const [ab, ap] = [add(b, a, -1), add(p, a, -1)];
  const k = Math.min(1, Math.max(0, dot(ap, ab) / (dot(ab, ab) || 1)));
  return size(add(ap, ab, -k));
}

function axisOf(name, fallback = '+Z') {
  const m = /^([+-]?)([XYZ])$/i.exec(String(name ?? fallback).trim());
  if (!m) throw new Error(`unknown axis "${name}"`);
  const letter = m[2].toUpperCase();
  const sign = m[1] === '-' ? -1 : 1;
  return { letter, sign, dir: AXES[letter].map((v) => v * sign) };
}

const once = (make) => {
  let made;
  return () => (made ??= make());
};

// Runs a generator to its end, and gives what it returns.
export function finish(steps) {
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
  }
}

const isCut = (f) => f.type === 'hole' || f.type === 'pocket';
/** Whether a step is a text that follows a round wall. */
const wraps = (f) => f.type === 'extrude' && isGiven(f.wrap) && f.shape?.kind === 'text';
const isGroove = (f) => f.type === 'thread' && f.op === 'cut';
// The group that a step is made from.
const sourceOf = (f) => (f.type === 'copy' ? f.of : f.type === 'pocket' ? f.for : undefined);

// The groups in the order to build them: what a group is copied from, or has a pocket for, comes before it, wherever its steps stand.
export function groupOrder(features) {
  const groups = Map.groupBy(features, (f) => f.group ?? '');
  const order = new Set();
  const met = new Set(); // so a circle does no harm
  const visit = (group) => {
    if (met.has(group) || !groups.has(group)) return;
    met.add(group);
    for (const f of groups.get(group)) if (sourceOf(f)) visit(sourceOf(f));
    order.add(group);
  };
  for (const group of groups.keys()) visit(group);
  return [...order];
}

// The part without the solids that are bought, for printing. The openings they cut stay. A pocket keeps the shape of all that sits
// in it: a group with bought solids is then built a second time, whole, as one of the groups in `aside`.
export function withoutBought(part) {
  const steps = part.features.filter((f) => !f.off);
  if (!steps.some(isBought)) return part;
  const holding = new Set(steps.filter(isBought).map((f) => f.group)); // this and `whole` grow while they are walked
  for (const group of holding) for (const f of steps) if (f.type === 'copy' && group && f.of === group) holding.add(f.group);
  const whole = new Set(steps.filter((f) => f.type === 'pocket' && f.for !== f.group && f.for && holding.has(f.for)).map((f) => f.for));
  for (const group of whole) for (const f of steps) if (f.group === group && f.type === 'copy' && holding.has(f.of)) whole.add(f.of);
  const twin = (group) => `${group} whole`; // no name has a space in it
  const inPocket = (f) => (f.type === 'pocket' && f.for !== f.group && whole.has(f.for) ? { ...f, for: twin(f.for) } : f);
  const twins = steps.filter((f) => whole.has(f.group)).map((f) => ({ ...inPocket(f), group: twin(f.group), ...(f.type === 'copy' && whole.has(f.of) && { of: twin(f.of) }) }));
  return {
    ...part,
    features: [...part.features.map((f) => (isBought(f) ? { ...f, off: true } : inPocket(f))), ...twins],
    aside: [...(part.aside ?? []), ...[...whole].map(twin)],
  };
}

// Why a step cannot copy the group it names, or null when it can. Hidden steps count only as a group that is there.
function copyRefused(f, features) {
  if (!f.of) return 'a copy needs "of", the name of the group to copy';
  if (f.of === f.group) return `group "${f.of}" cannot copy itself: "of" names another group`;
  if (!features.some((x) => x.group === f.of)) return `there is no group "${f.of}" to copy`;
  const sources = new Set([f.of]); // grows while it is walked
  for (const group of sources) for (const x of features) if (!x.off && x.type === 'copy' && x.group === group) sources.add(x.of);
  return f.group && sources.has(f.group) ? `it cannot copy "${f.of}": that group is itself a copy of this one, so they would copy each other in a circle` : null;
}

// With the step, and the field of it that was being made if not all of it, a size that is missing gets its name.
const reason = (err, f, only) => {
  const named = f && (err instanceof TypeError || (err instanceof Error && 'got' in err)) && wrongFields(f, err.got, only);
  if (named) return named;
  if (err instanceof Error && err.message) return err.message;
  return 'the shape is not possible with these sizes';
};

// Where two straight lines [a, b] in the plane cross or touch, or null.
function meet([a, b], [c, d]) {
  const on = (p, [q, e]) => {
    const [x, y] = [e[0] - q[0], e[1] - q[1]];
    const k = Math.max(0, Math.min(1, ((p[0] - q[0]) * x + (p[1] - q[1]) * y) / (x * x + y * y || 1)));
    return Math.hypot(q[0] + x * k - p[0], q[1] + y * k - p[1]) < 1e-6;
  };
  const touch = [a, b].find((p) => on(p, [c, d])) ?? [c, d].find((p) => on(p, [a, b]));
  if (touch) return touch;
  const [ux, uy, vx, vy] = [b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]];
  const turn = ux * vy - uy * vx;
  if (!turn) return null;
  const t = ((c[0] - a[0]) * vy - (c[1] - a[1]) * vx) / turn;
  const k = ((c[0] - a[0]) * uy - (c[1] - a[1]) * ux) / turn;
  return t >= 0 && t <= 1 && k >= 0 && k <= 1 ? [a[0] + ux * t, a[1] + uy * t] : null;
}

// A row of points along the arc from a over via to b.
function alongArc(a, via, b) {
  const [px, py, qx, qy] = [via[0] - a[0], via[1] - a[1], b[0] - a[0], b[1] - a[1]];
  const turn = 2 * (px * qy - py * qx);
  if (Math.abs(turn) < 1e-9) return [a, via, b];
  const [p2, q2] = [px * px + py * py, qx * qx + qy * qy];
  const [x, y] = [(qy * p2 - py * q2) / turn, (px * q2 - qx * p2) / turn]; // the centre, seen from a
  const from = Math.atan2(-y, -x);
  const full = Math.sign(turn) * 2 * Math.PI;
  const sweep = (Math.atan2(qy - y, qx - x) - from + full) % full;
  const steps = 90; // fine enough that a thin wall between two arcs is not taken for a touch
  return Array.from({ length: steps + 1 }, (_, i) => {
    if (i === 0 || i === steps) return i ? b : a;
    const angle = from + (sweep * i) / steps;
    return [a[0] + x + Math.hypot(x, y) * Math.cos(angle), a[1] + y + Math.hypot(x, y) * Math.sin(angle)];
  });
}

// Whether an arc from a over `via` to b leaves the straight line between its ends.
function bends(a, via, b) {
  const [x, y] = [b[0] - a[0], b[1] - a[1]];
  return Math.abs((via[0] - a[0]) * y - (via[1] - a[1]) * x) / Math.hypot(x, y) > 1e-4;
}

// A point on the arc that leaves a in the direction `way` and ends at b: its middle.
function arcMiddle(a, way, b) {
  const [x, y] = [b[0] - a[0], b[1] - a[1]];
  const half = Math.atan2(way[0] * y - way[1] * x, way[0] * x + way[1] * y) / 2;
  const [cos, sin] = [Math.cos(half), Math.sin(half)];
  const k = Math.hypot(x, y) / (2 * cos * Math.hypot(...way));
  return [a[0] + (way[0] * cos - way[1] * sin) * k, a[1] + (way[0] * sin + way[1] * cos) * k];
}

// A row of points along a curve that goes through `spans` + 1 points.
function alongCurve(curve, spans) {
  const steps = spans * 30;
  const [from, to] = [curve.firstParameter, curve.lastParameter];
  return Array.from({ length: steps + 1 }, (_, i) => curve.value(from + ((to - from) * i) / steps));
}

// Refuses an outline whose sides, [{ n, pts }] in order, meet anywhere but at the corner two neighbours share.
function checkCrossing(sides) {
  const boxes = sides.map(({ pts }) => [0, 1].map((k) => [Math.min(...pts.map((p) => p[k])), Math.max(...pts.map((p) => p[k]))]));
  const apart = (a, b) => [0, 1].some((k) => a[k][0] > b[k][1] + 1e-6 || b[k][0] > a[k][1] + 1e-6);
  for (let i = 0; i < sides.length; i++) {
    for (let j = i + 2; j < sides.length; j++) {
      if ((i === 0 && j === sides.length - 1) || apart(boxes[i], boxes[j])) continue;
      const [a, b] = [sides[i].pts, sides[j].pts];
      for (let m = 1; m < a.length; m++) {
        for (let n = 1; n < b.length; n++) {
          const p = meet([a[m - 1], a[m]], [b[n - 1], b[n]]);
          if (p) throw new Error(`its outline crosses itself near [${p.map((v) => +v.toFixed(2)).join(', ')}], between side ${sides[i].n} and side ${sides[j].n}`);
        }
      }
    }
  }
}

// Walks from the middle, 0 in each of one or two directions, to the least value near it. Each round looks
// `h` to all sides and then where a parabola through those values is lowest, until `h` is down to `end`.
function lowest(value, ways, h, end) {
  const start = Array(ways).fill(0);
  let best = { x: start, v: value(start) };
  for (let round = 0; round < 20 && h > end; round++) {
    const from = best;
    const look = (step) => {
      const x = from.x.map((v, k) => v + step[k]);
      const v = value(x);
      if (v < best.v) best = { x, v };
      return v;
    };
    const sides = start.map((_, k) => [-h, h].map((by) => look(start.map((zero, i) => (i === k ? by : zero)))));
    const slope = sides.map(([a, b]) => (b - a) / (2 * h));
    const bend = sides.map(([a, b]) => (a + b - 2 * from.v) / h ** 2);
    const twist = ways > 1 ? (look([h, h]) - sides[0][1] - sides[1][1] + from.v) / h ** 2 : 0;
    const det = ways > 1 ? bend[0] * bend[1] - twist ** 2 : bend[0];
    if (bend[0] > 0 && det > 0 && Number.isFinite(det)) {
      const step = ways > 1 ? [(twist * slope[1] - bend[1] * slope[0]) / det, (twist * slope[0] - bend[0] * slope[1]) / det] : [-slope[0] / det];
      const far = Math.hypot(...step);
      look(step.map((v) => v * Math.min(1, (2 * h) / (far || 1))));
    }
    if (Math.hypot(...best.x.map((v, k) => v - from.x[k])) < h * 0.99) h /= 5;
  }
  return best;
}

// The direction v after the shortest turn that takes the direction a to b.
const turnAlong = (v, a, b) => add(add(v, add(a, b), -dot(add(a, b), v) / (1 + dot(a, b))), b, 2 * dot(a, v));

// Whether a curve in a plane ends where it starts without a corner there: it turns no more
// sharply at that point than at another one, which it goes through smoothly.
function closesSmoothly(points) {
  const m = points.length - 1;
  if (m < 3 || points[0].length !== 2 || Math.hypot(...points[m].map((v, k) => v - points[0][k])) > 1e-6) return false;
  const way = (i) => points[i + 1].map((v, k) => v - points[i][k]);
  const turn = (a, b) => Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]));
  const others = Array.from({ length: m - 1 }, (_, i) => turn(way(i), way(i + 1)));
  return turn(way(m - 1), way(0)) < Math.max(...others) * 1.1;
}

// The shape part of the way, k from 0 to 1, from one to the other, with its sizes worked out.
// Where the two are not alike, it is the nearer one.
function shapeBetween(a, b, k, num) {
  const unlike = new Error('unlike');
  const mix = (x, y, key) => {
    if (Array.isArray(x) && Array.isArray(y)) {
      if (x.length !== y.length) throw unlike;
      return x.map((v, i) => mix(v, y[i]));
    }
    if (x && y && typeof x === 'object' && typeof y === 'object') {
      const none = (name) => (name === 'c' ? [0, 0] : ['r', 'angle', 'inset'].includes(name) ? 0 : undefined);
      return Object.fromEntries([...new Set([...Object.keys(x), ...Object.keys(y)])].map((name) => [name, mix(x[name] ?? none(name), y[name] ?? none(name), name)]));
    }
    if (x === y) return x;
    if (['kind', 'sides', 'teeth'].includes(key) || ![x, y].every((v) => ['number', 'string'].includes(typeof v))) throw unlike;
    return num(x) * (1 - k) + num(y) * k;
  };
  try {
    return mix(a, b);
  } catch (err) {
    if (err !== unlike) throw err;
    return k < 0.5 ? a : b;
  }
}

// How many different chains of steps are kept for each group, so that undo and redo build
// nothing. Few, because every body in them stays in the memory of the CAD engine.
const KEPT = 3;
// What counts as a shallow mark on a piece: it stands out or goes in by at most this part of the piece's size. Its block may
// be at most so many times as large, and a mark with more spots to measure than that is not looked at.
const MARK = { deep: 0.02, block: 3, spots: 400 };
// For how many builds the outcome of the checks is kept. It is only text, and one undo may
// change another group than the next, so this covers more builds than a single group keeps.
const KEPT_CHECKS = 10;

// Puts what the checks of a build found before that of earlier builds, and drops the oldest.
function remember(builds, now) {
  if (!now.size) return builds;
  return [now, ...builds.filter((old) => [...old.keys()].some((key) => !now.has(key)))].slice(0, KEPT_CHECKS);
}

export function createKernel(r) {
  // group -> { chains, idle }: its last few different chains, the newest first, and how many builds
  // made something new since the group last had a step. A chain is [{ key, f, made, problems, tools, solid, misses, letters }]
  // after each step. Chains that start with the same steps share those entries, and `origin` is the same in those that
  // differ only in their springs, see besideOthers().
  // `made` is the group's body, see held(), and springs with what was measured of them, `tools` the step's own shapes to light up,
  // `solid` what the step itself is, to find parts that stick out and springs without room,
  // `misses` looks for copies of a cut that do not touch the part, and keeps what it found, and `letters` the same for letters of a text.
  const cache = new Map();
  // step key -> { made, said, box }: what a step makes by itself, apart from the body it goes into, see ownOf().
  // Kept for as long as a chain in the cache has the step.
  const owns = new Map();
  // For each of the last builds looked over; the first also takes what a look that was cut short found.
  let compared = []; // whether one step's solids stick out through another's wall, by pair
  let sunk = []; // the step whose solid each spring lies in, or null
  const shares = new WeakMap(); // body -> body -> what the two have in common, or null; a changed body is a new one
  // Gives every body of the last build, moved on its joint: all together, with the springs
  // apart, and one entry for each group: [{ group, solids, springs, joint }].
  let shown = () => ({ bodies: [], body: null, solid: null, springs: [] });
  const nothing = function* () { return []; };
  let check = nothing; // looks the last built part over, see build()
  let touch = nothing; // looks for pieces of it that run into each other on their way
  let pose = nothing; // looks for pieces of it that are in each other where its joints stand
  let lastTouch = null; // the last such look, see touchLook()
  let sizeOf = () => null; // the box around a group before its joint moves it
  let pick = () => null; // tells which step made a spot of it, see stepAt()
  let masses = () => ({}); // the material of each group, see massesOf()

  // The volume of a body, measured once: slow, and each step asks for what the one before it left.
  // Only for shapes that are never changed in place.
  const volumes = new WeakMap();
  function volumeOf(shape) {
    if (!volumes.has(shape)) volumes.set(shape, r.measureVolume(shape));
    return volumes.get(shape);
  }

  // The same with the centre of the material.
  const centred = new WeakMap();
  function centredOf(shape) {
    if (!centred.has(shape)) {
      const mass = r.measureShapeVolumeProperties(shape);
      centred.set(shape, { volume: mass.volume, centre: mass.centerOfMass });
      mass.delete();
    }
    return centred.get(shape);
  }

  // The exact box around a body, measured once for the same reason.
  // A solid hands out a new object for the same face each time, and rounding one or cutting into it
  // leaves most faces as they were, so those are looked up by what they are. Only during one build.
  const boxes = new WeakMap();
  const faceBoxes = new Map(); // hash code -> [{ face, box }]
  const boxFrom = new WeakMap(); // shifted or mirrored copy -> gives its box from that of its original, which is far quicker
  function boxOf(shape) {
    if (shape instanceof r.Face) {
      const { hashCode } = shape;
      const same = faceBoxes.get(hashCode) ?? faceBoxes.set(hashCode, []).get(hashCode);
      let known = same.find(({ face }) => face.isSame(shape));
      if (!known) same.push(known = { face: shape, box: reachKnots(shape.boundingBox.bounds, shape) });
      return known.box;
    }
    if (!boxes.has(shape)) boxes.set(shape, boxFrom.get(shape)?.() ?? shape.faces.reduce(reachKnots, shape.boundingBox.bounds));
    return boxes.get(shape);
  }

  // The free surface under a face, with its knots. Joining bodies can leave a face on a trimmed surface, and
  // BRep_Tool gives that one without them; the adaptor looks through to what was trimmed. Null for any other face.
  function splineOf(face) {
    if (face.geomType !== 'BSPLINE_SURFACE') return null;
    const adaptor = new (r.getOC().BRepAdaptor_Surface)(face.wrapped, false);
    try {
      return adaptor.BSpline();
    } catch {
      return null;
    } finally {
      adaptor.delete();
    }
  }

  // The box with the furthest points of a free surface in it. OpenCascade's search for them can stop a hair too soon,
  // by a few thousandths on a large egg. The tips of an egg lie at knots, so those are looked at too.
  function reachKnots(box, face) {
    const surface = splineOf(face);
    if (!surface) return box;
    const { uMin, uMax, vMin, vMax } = face.UVBounds;
    const within = (count, knot, low, high) => Array.from({ length: count }, (_, i) => knot(i + 1)).filter((v) => v > low && v < high);
    const vs = within(surface.NbVKnots(), (i) => surface.VKnot(i), vMin, vMax);
    let out = box;
    for (const u of within(surface.NbUKnots(), (i) => surface.UKnot(i), uMin, uMax)) {
      for (const v of vs) {
        const at = surface.Value(u, v);
        const p = [at.X(), at.Y(), at.Z()];
        at.delete();
        const further = p.some((x, k) => x < out[0][k] || x > out[1][k]);
        if (further && r.measureDistanceBetween(r.makeVertex(p), face) < 1e-6) out = join(out, [p, p]);
      }
    }
    surface.delete();
    return out;
  }

  // Whether a body can be measured. OpenCascade can give one without a volume or with nothing in it, and not say so.
  // The loose box is quick. The volume is not, so unless `measure` is set it only counts when it is known already.
  function isReal(body, measure = false) {
    try {
      return (!(measure || volumes.has(body)) || Number.isFinite(volumeOf(body))) && looseBox(body).flat().every(Number.isFinite);
    } catch {
      return false; // there is no box around nothing
    }
  }

  const ridges = new WeakMap(); // solid of a thread -> { ridge, frame }, see joinRidges()
  const ringWith = new WeakMap(); // copy -> { dir, center, turned } it was turned around, one and the same for all copies of one solid. `turned` has the degrees for each
  const cutClear = new WeakMap(); // solid -> the hollow bodies, each by its outer solid, whose space inside was cut off it, see nearSide()
  const springMeshes = new WeakMap(); // spring -> { mesh, tolerance, fine } as it was last meshed
  const sleeveOf = new WeakMap(); // spring -> gives the sleeve around it, where the spring is
  const links = new WeakMap(); // spring with "to" or "legs" -> { id, to, dir, h, spring, frame }, see linkSprings()
  const reached = new WeakMap(); // spring with legs -> { legs, bodies }, see legsOn()
  const touching = new WeakMap(); // spring -> body or other spring -> whether it touches each solid of that, as far as asked

  // ---------- 2D profiles ----------

  // The points a curve goes through, from where the pen stands, without repeats.
  const curvePoints = (from, points) => points.reduce((kept, p) => {
    const last = kept.at(-1);
    return Math.hypot(p[0] - last[0], p[1] - last[1]) > 1e-6 ? [...kept, p] : kept;
  }, [from]);

  function knotsOf(points) {
    const t = [0];
    for (let i = 1; i < points.length; i++) t.push(t[i - 1] + Math.sqrt(Math.hypot(...points[i].map((v, k) => v - points[i - 1][k]))));
    return t;
  }

  // One smooth curve through all points: a cubic spline that ends straight, and
  // starts straight too unless it has to leave in the direction `way`. Its
  // knots are spaced by the root of the distance, because replicad's own
  // drawPointsInterpolation bulges far out between points at uneven distances.
  // The points are in the plane or in space, and so is the curve. One that closes
  // without a corner runs on smoothly there too, and so does every `loop`. `t` are other knots for it.
  function smoothCurve(points, way, loop = !way && closesSmoothly(points), t = knotsOf(points)) {
    const m = points.length - 1;
    const flat = points[0].length === 2;
    const chord = (i) => Math.hypot(...points[i + 1].map((v, k) => v - points[i][k]));
    const step = (i) => t[i + 1] - t[i];
    const bend = points[0].map((_, k) => { // the second derivative at each point
      const slope = (i) => (points[i + 1][k] - points[i][k]) / step(i);
      const speed = way && (way[k] / Math.hypot(...way)) * chord(0) / step(0);
      const solve = (end) => { // `end` is what it is at an end without a direction
        const up = [way ? 0.5 : 0];
        const rest = [way ? (3 * (slope(0) - speed)) / step(0) : end];
        for (let i = 1; i < m; i++) {
          const pivot = 2 * (step(i - 1) + step(i)) - step(i - 1) * up[i - 1];
          up[i] = step(i) / pivot;
          rest[i] = (6 * (slope(i) - slope(i - 1)) - step(i - 1) * rest[i - 1]) / pivot;
        }
        const out = Array(m + 1).fill(end);
        for (let i = m - 1; i >= 0; i--) out[i] = rest[i] - up[i] * out[i + 1];
        return out;
      };
      if (!loop) return solve(0);
      // How far the slopes at the two ends differ goes evenly with the bend there.
      const kink = (end) => {
        const out = solve(end);
        return slope(0) - slope(m - 1) - (step(0) * (2 * end + out[1]) + step(m - 1) * (out[m - 1] + 2 * end)) / 6;
      };
      return solve(kink(0) / (kink(0) - kink(1)));
    });
    const within = (i, top) => Math.min(Math.max(i, 0), top);
    // Each pole is the blossom of the cubic next to it, at three knots in a row.
    const pole = (i, k) => {
      const j = within(i - 1, m - 1);
      const h = step(j);
      const [x, y, z] = [i - 2, i - 1, i].map((n) => t[within(n, m)] - t[j]);
      const [from, to] = [bend[k][j], bend[k][j + 1]];
      const slope = (points[j + 1][k] - points[j][k]) / h - (h * (2 * from + to)) / 6;
      return points[j][k] + (slope * (x + y + z)) / 3 + (from / 2) * ((x * y + y * z + z * x) / 3) + ((to - from) / (6 * h)) * x * y * z;
    };
    const oc = r.getOC();
    const poles = new oc[flat ? 'NCollection_Array1_gp_Pnt2d' : 'NCollection_Array1_gp_Pnt'](1, m + 3);
    for (let i = 0; i < m + 3; i++) {
      const p = new oc[flat ? 'gp_Pnt2d' : 'gp_Pnt'](...points[0].map((_, k) => pole(i, k)));
      poles.SetValue(i + 1, p);
      p.delete();
    }
    const knots = new oc.NCollection_Array1_double(1, m + 1);
    const times = new oc.NCollection_Array1_int(1, m + 1);
    t.forEach((v, i) => {
      knots.SetValue(i + 1, v);
      times.SetValue(i + 1, i === 0 || i === m ? 4 : 1);
    });
    const curve = flat ? new r.Curve2D(new oc.Geom2d_BSplineCurve(poles, knots, times, 3, false)) : edgeAlong(new oc.Geom_BSplineCurve(poles, knots, times, 3, false));
    for (const list of [poles, knots, times]) list.delete();
    return curve;
  }

  function edgeAlong(curve, ...range) {
    const maker = new (r.getOC().BRepBuilderAPI_MakeEdge)(curve, ...range);
    const edge = new r.Edge(maker.Edge());
    maker.delete();
    curve.delete();
    return edge;
  }

  // Where an arc with this radius touches the two lines, arcs or curves of a corner: `uses`, the part
  // of the end of the first and of the start of the second that it takes, and its centre `c`.
  // Null when no arc touches both, and no `uses` when they run on without a corner.
  function touchCorner(first, second, radius) {
    const [a, b] = [first.tangentAt(1), second.tangentAt(0)];
    const turn = Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]);
    const straight = first.geomType === 'LINE' && second.geomType === 'LINE';
    if (Math.abs(turn) < (straight ? 1e-10 : 1e-3)) return {};
    const param = (curve, x) => curve.firstParameter + (curve.lastParameter - curve.firstParameter) * x;
    // Where the centre is when the arc touches the curve at x, from 0 to 1.
    const centre = (curve, x) => {
      const p = curve.value(param(curve, x));
      const [du, dv] = curve.tangentAt(x);
      const k = (radius * Math.sign(turn)) / Math.hypot(du, dv);
      return [p[0] - dv * k, p[1] + du * k];
    };
    const share = (curve, way) => (radius * Math.tan(Math.abs(turn) / 2)) / (Math.hypot(...way) * (curve.lastParameter - curve.firstParameter));
    const guess = [share(first, a), share(second, b)];
    if (straight) return { uses: guess, c: centre(first, 1 - guess[0]) };
    // From a guess to where both centres are one. The way they part tells the arc in this corner from one in another.
    const settle = ([u, v]) => {
      let [x, y] = [1 - u, v];
      const off = (i, j) => {
        const [p, q] = [centre(first, i), centre(second, j)];
        return [p[0] - q[0], p[1] - q[1]];
      };
      for (let i = 0; i < 30; i++) {
        if (!(x > -0.5 && x < 1 && y > 0 && y < 1.5)) return null;
        const e = 1e-6;
        const at = off(x, y);
        const [dx, dy] = [off(x - e, y), off(x, y - e)].map((o) => [(at[0] - o[0]) / e, (at[1] - o[1]) / e]);
        const det = dx[0] * dy[1] - dx[1] * dy[0];
        if (Math.hypot(...at) < 1e-9) return det * turn < 0 ? [1 - x, y] : null;
        x -= (at[0] * dy[1] - at[1] * dy[0]) / det;
        y -= (dx[0] * at[1] - dx[1] * at[0]) / det;
      }
      return null;
    };
    let uses = settle(guess);
    if (!uses) {
      // A large arc can lie too far from the guess, so it is followed there from a small one.
      const asked = radius;
      const steps = 16;
      uses = guess.map((v) => v / steps);
      for (let i = 1; i <= steps; i++) {
        radius = (asked * i) / steps;
        uses = settle(uses.map((v) => (v * i) / Math.max(i - 1, 1)));
        if (!uses) return null;
      }
    }
    return { uses, c: centre(first, 1 - uses[0]) };
  }

  // The radii that fit the corners of a closed outline, where radii[i] is asked for between curve i and the next.
  // Corners that need more than a side has all shrink by the same part, until they just fill it.
  function fitRadii(curves, radii) {
    const n = curves.length;
    const touch = (i, k) => (radii[i] > 0 ? touchCorner(curves[i], curves[(i + 1) % n], radii[i] * k) : {});
    const part = Array(n).fill(null); // of its radius that a corner keeps, once that is known
    const whole = radii.map((_, i) => touch(i, 1));
    const used = (i, k, end) => {
      const found = (part[i] ?? k) === 1 ? whole[i] : touch(i, part[i] ?? k);
      return found ? (found.uses?.[end] ?? 0) : Infinity;
    };
    // The largest part that the corners at both ends of a side can keep.
    const limit = (i) => {
      const before = (i + n - 1) % n;
      if (part[i] !== null && part[before] !== null) return Infinity;
      const fits = (k) => used(before, k, 1) + used(i, k, 0) <= 1 + 1e-9;
      if (fits(1)) return 1;
      let [low, high] = [0, 1];
      for (let step = 0; step < 40; step++) {
        const k = (low + high) / 2;
        if (fits(k)) low = k;
        else high = k;
      }
      return low;
    };
    const limits = curves.map((_, i) => limit(i));
    for (;;) {
      const least = Math.min(...limits);
      if (least >= 1) return radii.map((rad, i) => rad * (part[i] ?? 1));
      const side = limits.indexOf(least);
      const ends = [(side + n - 1) % n, side].filter((i) => part[i] === null);
      for (const i of ends) part[i] = least;
      for (const i of ends.flatMap((end) => [end, (end + 1) % n])) limits[i] = limit(i);
    }
  }

  const corners = new WeakMap(); // drawing -> what roundCorners() made it of

  // Rounds the corners of a closed outline, radii[i] between curve i and the next. Not with replicad's own
  // rounding: that fails next to a curve, and where nothing is left of a side. Says which radii did not fit.
  function roundCorners(curves, radii, warn) {
    const n = curves.length;
    const fitted = fitRadii(curves, radii);
    const mm = (v) => +v.toFixed(3);
    const less = new Set(radii.flatMap((rad, i) => (rad - fitted[i] > TOL ? [`by ${mm(fitted[i])} mm, because ${mm(rad)} mm does not fit`] : [])));
    if (less.size) warn(`rounded ${[...less].join(', and ')}`);
    const arcs = fitted.map((rad, i) => {
      const { uses, c } = (rad > 1e-6 && touchCorner(curves[i], curves[(i + 1) % n], rad)) || {};
      return uses ? { uses, c, rad } : null;
    });
    // What is left of each side, or only the point where the arcs at its ends meet.
    const left = curves.map((curve, i) => {
      const [from, to] = [arcs.at(i - 1)?.uses[1] ?? 0, 1 - (arcs[i]?.uses[0] ?? 0)];
      const at = (x) => curve.value(curve.firstParameter + (curve.lastParameter - curve.firstParameter) * x);
      const [p, q] = [at(from), at(to)];
      const shrunk = [i, (i + n - 1) % n].some((k) => fitted[k] < radii[k]);
      if (to <= from || (to - from < 0.01 && Math.hypot(p[0] - q[0], p[1] - q[1]) < (shrunk ? TOL : 1e-6))) {
        const point = from <= 0 ? p : to >= 1 ? q : at((from + to) / 2);
        return { from: point, to: point, curves: [] };
      }
      const cut = (c, x) => c.splitAt([c.firstParameter + (c.lastParameter - c.firstParameter) * x]);
      const rest = from > 0 ? cut(curve, from).at(-1) : curve;
      const piece = to < 1 ? cut(rest, (to - from) / (1 - from))[0] : rest;
      return { from: piece.firstPoint, to: piece.lastPoint, curves: [piece] };
    });
    const out = left.flatMap(({ to: p, curves: piece }, i) => {
      if (!arcs[i]) return piece;
      const { c, rad } = arcs[i];
      const q = left[(i + 1) % n].from;
      const way = [p[0] + q[0] - 2 * c[0], p[1] + q[1] - 2 * c[1]];
      const k = rad / Math.hypot(...way);
      return [...piece, ...r.draw(p).threePointsArcTo(q, [c[0] + way[0] * k, c[1] + way[1] * k]).pendingCurves];
    });
    // The outline starts after the corner it closes with, when that is round.
    if (arcs[n - 1] && left[0].curves.length) out.push(out.shift());
    const d = new r.Drawing(new r.Blueprint(out));
    corners.set(d, { curves, radii: fitted });
    return d;
  }

  // The curves with the last end of one and the first of the next brought together at
  // the points given: [from, to] for each. They are a hair apart at most. Lines and arcs
  // are drawn anew, any other curve gets a tiny line up to the point.
  function withEnds(curves, ends) {
    const apart = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-9;
    return curves.flatMap((curve, i) => {
      const [from, to] = ends[i];
      const [a, b] = [curve.firstPoint, curve.lastPoint];
      if (!apart(a, from) && !apart(b, to)) return [curve];
      const line = (p, q) => r.draw(p).lineTo(q).pendingCurves;
      if (curve.geomType === 'LINE') return line(from, to);
      if (curve.geomType === 'CIRCLE') return r.draw(from).threePointsArcTo(to, curve.value((curve.firstParameter + curve.lastParameter) / 2)).pendingCurves;
      return [...(apart(a, from) ? line(from, a) : []), curve, ...(apart(b, to) ? line(b, to) : [])];
    });
  }

  // An arc given in rounded numbers meets its neighbours not quite smoothly, and there
  // replicad's offset fails or leaves a gap. This draws such arcs anew, to meet them
  // exactly, and gives the drawing with how far that moved it at most.
  function smoothed(d) {
    let moved = 0;
    const smooth = (shape) => {
      if (shape?.blueprints) return new shape.constructor(shape.blueprints.map(smooth));
      if (!shape || shape.curves.length < 2) return shape;
      const { curves } = shape;
      let rough = false;
      const isArc = (curve) => curve.geomType === 'CIRCLE';
      // The direction in which each curve goes over into the next, or null at a real corner.
      const ways = curves.map((curve, i) => {
        const next = curves[(i + 1) % curves.length];
        const [a, b] = [unit(curve.tangentAt(1)), unit(next.tangentAt(0))];
        const turn = Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]));
        if (turn > 0.01 || !(isArc(curve) || isArc(next))) return null;
        rough ||= turn > 1e-9;
        if (isArc(curve) && isArc(next)) return unit([a[0] + b[0], a[1] + b[1]]);
        return isArc(next) ? a : b;
      });
      if (!rough) return shape;
      return new r.Blueprint(curves.flatMap((curve, i) => {
        const [from, to] = [ways.at(i - 1), ways[i]];
        if (!isArc(curve) || !(from || to)) return [curve];
        const anew = arcsBetween(curve.firstPoint, from, curve.lastPoint, to);
        const off = Math.max(...anew.flatMap((arc) => [0.25, 0.5, 0.75, 1].map((x) => curve.distanceFrom(arc.value(arc.firstParameter + (arc.lastParameter - arc.firstParameter) * x)))));
        if (!(off < 0.01)) return [curve];
        moved = Math.max(moved, off);
        return anew;
      }));
    };
    return { d: new r.Drawing(smooth(d.innerShape)), moved };
  }

  // One arc from a to b that leaves in the direction `from` or arrives in the direction
  // `to`, or for both a pair of arcs that go over into each other smoothly.
  function arcsBetween(a, from, b, to) {
    const arc = (p, way, q) => r.draw(p).threePointsArcTo(q, arcMiddle(p, way, q)).pendingCurves;
    const arriving = (p, q, way) => r.draw(p).threePointsArcTo(q, arcMiddle(q, way.map((v) => -v), p)).pendingCurves;
    if (!to) return arc(a, from, b);
    if (!from) return arriving(a, b, to);
    const [x, y] = [b[0] - a[0], b[1] - a[1]];
    const along = x * (from[0] + to[0]) + y * (from[1] + to[1]);
    const bend = 2 * (1 - from[0] * to[0] - from[1] * to[1]);
    const far = (x * x + y * y) / (along + Math.sqrt(along ** 2 + bend * (x * x + y * y)));
    const middle = [0, 1].map((k) => (a[k] + b[k] + far * (from[k] - to[k])) / 2);
    return [...arc(a, from, middle), ...arriving(middle, b, to)];
  }

  // The outer loop of an outline and those of its holes, or nothing when it is in pieces.
  function loops({ innerShape }) {
    const whole = innerShape instanceof r.Blueprints && innerShape.blueprints.length === 1 ? innerShape.blueprints[0] : innerShape;
    if (whole instanceof r.CompoundBlueprint) return whole.blueprints;
    return whole instanceof r.Blueprint ? [whole] : [];
  }

  // Whether a closed outline lies inside another without touching it.
  function liesWithin(hole, outer) {
    if (hole.intersects(outer)) return false;
    const near = (a, b) => !a.boundingBox.isOut(b.boundingBox) && a.distanceFromCurve(b) < TOL;
    if (hole.curves.some((a) => outer.curves.some((b) => near(a, b)))) return false;
    // It does not cross, so one point would do, but isInside() can miscount when its ray meets a corner.
    const [curve] = hole.curves;
    return [0.5, 0.2].every((k) => outer.isInside(curve.value(curve.firstParameter + (curve.lastParameter - curve.firstParameter) * k)));
  }

  // Cuts the holes out of an outline. Each cut() compares all outlines again, so holes that are
  // surely apart from each other and inside the outline become its inner loops in one go.
  // Either way they stay in the order they are listed, as a loft pairs them by it.
  function cutHoles(d, holes) {
    if (!holes.length) return d;
    const [outer, ...inner] = loops(d);
    const cuts = holes.map(loops);
    const all = [...inner, ...cuts.flat()];
    if (outer && cuts.every((found) => found.length === 1)) {
      const boxes = all.map((hole) => hole.boundingBox.bounds);
      const apart = ([a, b], [c, e]) => a[0] > e[0] || c[0] > b[0] || a[1] > e[1] || c[1] > b[1];
      if (boxes.every((box, i) => boxes.slice(0, i).every((other) => apart(box, other)))
        && cuts.every(([hole]) => liesWithin(hole, outer))) return withHoles(outer.curves, all);
    }
    const left = holes.reduce((rest, hole) => rest.cut(hole), d);
    const [around, ...found] = loops(left);
    if (found.length < 2) return left;
    // What is left of a hole, or of several that ran together, still runs along the first of them.
    const place = ({ curves }) => {
      const spots = curves.map((curve) => curve.value((curve.firstParameter + curve.lastParameter) / 2));
      return all.findIndex((hole) => spots.some((p) => hole.curves.some((curve) => curve.distanceFromPoint(p) < TOL)));
    };
    const places = new Map(found.map((hole) => [hole, place(hole)]));
    return withHoles(around.curves, found.sort((a, b) => places.get(a) - places.get(b)));
  }

  // Whether outlines come nearer to another one than `limit`. Two free curves are slow to measure exactly,
  // so points on the one are measured instead, and the way between them where they come nearest.
  function comesNearer(inner, outline, limit) {
    const plain = ({ geomType }) => geomType === 'LINE' || geomType === 'CIRCLE';
    return inner.flatMap(({ curves }) => curves).some((curve) => {
      const free = outline.curves.filter((other) => !plain(curve) || !plain(other));
      if (outline.curves.some((other) => !free.includes(other) && curve.distanceFrom(other) < limit)) return true;
      if (!free.length) return false;
      const [from, to] = [curve.firstParameter, curve.lastParameter];
      const away = ([k]) => (k < 0 || k > 1 ? Infinity : Math.min(...free.map((other) => other.distanceFrom(curve.value(from + (to - from) * k)))));
      const spots = Array.from({ length: CHECKS + 1 }, (_, i) => ({ k: i / CHECKS, v: away([i / CHECKS]) }));
      if (spots.some(({ v }) => v < limit)) return true;
      const dips = spots.filter(({ v }, i) => v <= (spots[i - 1]?.v ?? Infinity) && v <= (spots[i + 1]?.v ?? Infinity));
      return dips.sort((a, b) => a.v - b.v).slice(0, 3).some(({ k }) => lowest(([x]) => away([k + x]), 1, 0.5 / CHECKS, 0.01 / CHECKS).v < limit);
    });
  }

  // An outline made ready to be moved. Replicad fails on a loop of a single curve,
  // so that is moved in three parts: two would meet at both ends, and there it leaves out the arc around
  // a corner. It also guesses which way round a loop runs from a point that can lie next to the start of
  // a curve, and then moves it the wrong way, so that is worked out here.
  function readyToMove(shape) {
    if (shape?.blueprints) return new shape.constructor(shape.blueprints.map(readyToMove));
    if (!shape) return shape;
    const [first] = shape.curves;
    const curves = shape.curves.length > 1 ? shape.curves : first.splitAt([1, 2].map((i) => first.firstParameter + ((first.lastParameter - first.firstParameter) * i) / 3));
    const spots = curves.flatMap((curve) => alongCurve(curve, 1).slice(0, -1));
    const area = spots.reduce((sum, p, i) => sum + p[0] * spots[(i + 1) % spots.length][1] - p[1] * spots[(i + 1) % spots.length][0], 0);
    return Object.defineProperty(new r.Blueprint(curves), 'orientation', { value: area < 0 ? 'clockwise' : 'counterClockwise' });
  }

  // The outline moved outwards, or inwards by less than 0.
  function offsetBy(d, by) {
    try {
      return new r.Drawing(readyToMove(d.innerShape)).offset(by);
    } catch {
      throw new Error(`this outline cannot be moved ${by < 0 ? 'inwards' : 'outwards'} by ${+Math.abs(by).toFixed(2)} mm`);
    }
  }

  // A closed outline moved by `by`, inwards where that is less than 0, or null when it does not come out closed.
  // For free curves, where replicad's offset is lost: it measures finer than it moves such a curve, and so drops
  // sides that are right, and it can take two curves that meet at both ends for joined at the wrong one.
  function movedOutline({ curves, orientation }, by) {
    const right = orientation === 'clockwise' ? -by : by; // how far to the right of the way each curve runs
    const at = (curve, x) => curve.value(curve.firstParameter + (curve.lastParameter - curve.firstParameter) * x);
    const beside = (curve, x) => {
      const [p, [u, v]] = [at(curve, x), unit(curve.tangentAt(x))];
      return [p[0] + v * right, p[1] - u * right];
    };
    const arc = (a, middle, b) => r.draw(a).threePointsArcTo(b, middle).pendingCurves;
    const turnAt = (a, b) => Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]);
    const moved = (curve) => {
      const [a, middle, b] = [0, 0.5, 1].map((x) => beside(curve, x));
      if (curve.geomType === 'LINE') return r.draw(a).lineTo(b).pendingCurves;
      if (curve.geomType === 'CIRCLE') {
        const adaptor = curve.adaptor();
        const circle = adaptor.Circle();
        const left = circle.Radius() + (circle.IsDirect() ? right : -right);
        for (const one of [circle, adaptor]) one.delete();
        return left > TOL / 4 ? arc(a, middle, b) : []; // the curves next to it then meet in a corner
      }
      const oc = r.getOC();
      const offset = new oc.Geom2d_OffsetCurve(curve.wrapped, right, true);
      const adaptor = new oc.Geom2dAdaptor_Curve(offset);
      const maker = new oc.Geom2dConvert_ApproxCurve(adaptor.ShallowCopy(), TOL / 10, oc.GeomAbs_Shape.GeomAbs_C0, 200, 3);
      const out = new r.Curve2D(maker.Curve());
      for (const one of [maker, adaptor, offset]) one.delete();
      return [out];
    };
    // Around a corner that opens as its sides move away from it goes an arc.
    const around = (curve, next) => {
      const [a, b] = [unit(curve.tangentAt(1)), unit(next.tangentAt(0))];
      const turn = turnAt(a, b);
      if (Math.abs(turn) < 1e-3 || turn * right < 0) return [];
      const p = curve.lastPoint;
      const [x, y] = [Math.cos(turn / 2), Math.sin(turn / 2)];
      const way = [a[0] * x - a[1] * y, a[1] * x + a[0] * y];
      return arc(beside(curve, 1), [p[0] + way[1] * right, p[1] - way[0] * right], beside(next, 0));
    };
    const tooNear = (p) => curves.some((curve) => curve.distanceFrom(p) < Math.abs(by) - TOL);
    const sides = curves
      .flatMap((curve, i) => [...moved(curve), ...around(curve, curves[(i + 1) % curves.length])])
      .filter((side) => ![0, 0.25, 0.5, 0.75, 1].every((x) => tooNear(at(side, x)))); // the others have shrunk to nothing
    if (sides.length < 2) return null;
    const apart = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    // From where to where each side is kept: up to where it crosses the next one.
    const kept = sides.map((side) => [side.firstParameter, side.lastParameter]);
    for (const [i, side] of sides.entries()) {
      const k = (i + 1) % sides.length;
      const next = sides[k];
      if (apart(side.lastPoint, next.firstPoint) < TOL) continue;
      const share = (curve, v) => (v - curve.firstParameter) / (curve.lastParameter - curve.firstParameter);
      const found = crossings(side, next).map((p) => [side, next].map((curve) => curve.parameter(p, TOL / 10)));
      if (!found.length) return null;
      const past = ([u, v]) => share(side, u) - share(next, v);
      [kept[i][1], kept[k][0]] = found.reduce((best, one) => (past(one) > past(best) ? one : best));
    }
    if (kept.some(([from, to]) => to - from < 1e-6)) return null;
    const ends = kept.map((range, i) => range.map((v) => sides[i].value(v)));
    const joints = ends.map(([, p], i) => p.map((v, k) => (v + ends[(i + 1) % ends.length][0][k]) / 2));
    return new r.Blueprint(sides.flatMap((side, i) => {
      const [from, to] = [joints.at(i - 1), joints[i]];
      const cuts = kept[i].filter((v) => v !== side.firstParameter && v !== side.lastParameter);
      const parts = cuts.length ? side.splitAt(cuts) : [side];
      const piece = parts[kept[i][0] !== side.firstParameter && parts.length > 1 ? 1 : 0];
      if (piece.geomType !== 'BSPLINE_CURVE') return withEnds([piece], [[from, to]]);
      for (const [pole, p] of [[1, from], [piece.wrapped.NbPoles(), to]]) {
        const point = new (r.getOC().gp_Pnt2d)(...p);
        piece.wrapped.SetPole(pole, point);
        point.delete();
      }
      return [piece];
    }));
  }

  // The points where two curves in the plane cross.
  function crossings(a, b) {
    const finder = new (r.getOC().Geom2dAPI_InterCurveCurve)();
    finder.Init(a.wrapped, b.wrapped, 1e-9);
    const found = Array.from({ length: finder.NbPoints() }, (_, i) => {
      const p = finder.Point(i + 1);
      const at = [p.X(), p.Y()];
      p.delete();
      return at;
    });
    finder.delete();
    return found;
  }

  // The ways to move an outline without holes by `by`, best first, each made when it is asked for.
  // What does not close or comes nearer to the outline than that is left out.
  function* offsets(d, by) {
    const [outline] = loops(d);
    const { d: smooth, moved } = smoothed(d);
    const far = by + Math.sign(by) * moved;
    const free = loops(smooth)[0]?.curves.some(({ geomType }) => geomType !== 'LINE' && geomType !== 'CIRCLE');
    const ways = [() => offsetBy(smooth, far), ...(free ? [() => new r.Drawing(movedOutline(readyToMove(loops(smooth)[0]), far))] : [])];
    if (free && isRound(smooth)) ways.reverse(); // on one smooth curve all round, such as an ellipse, that is as good and far quicker
    for (const way of ways) {
      try {
        const made = way();
        const inner = loops(made);
        if (made.innerShape && inner.every((loop) => loop.isClosed()) && !comesNearer(inner, outline, Math.abs(by) - TOL)) yield made;
      } catch {
        // the next way may still do it
      }
    }
  }

  // The outline moved inwards, or null when nothing is left of it. Past the middle
  // the offset may come back flat or inside out, too near the outline it came from.
  function inwards(d, by) {
    const [outer, ...holes] = loops(d);
    if (holes.length) { // offset() would make them smaller, but the material around them moves away
      const inner = inwards(new r.Drawing(outer), by);
      const left = inner && cutHoles(inner, holes.map((hole) => {
        const [wider] = offsets(new r.Drawing(hole), by);
        if (wider) return wider;
        const { d: smooth, moved } = smoothed(new r.Drawing(hole));
        return offsetBy(smooth, by + moved);
      }));
      return left?.innerShape ? left : null;
    }
    for (const inner of offsets(d, -by)) {
      try {
        if (r.measureVolume(inner.sketchOnPlane('XY').extrude(1)) > 1e-6) return inner;
      } catch {
        // the next way may still do it
      }
    }
    return null;
  }

  // The strip of width "w" along an outline, starting "inset" inside it.
  function bandOf(d, band, num) {
    const w = num(band.w);
    const inset = num(band.inset ?? 0);
    if (!(w > 0)) throw new Error('band width must be more than 0');
    if (!(inset >= 0)) throw new Error('band inset must not be less than 0');
    const outer = inset > 0 ? inwards(d, inset) : d;
    const inner = outer && inwards(d, inset + w);
    if (!inner) throw new Error(`a band of ${+w.toFixed(2)} mm${inset > 0 ? `, ${+inset.toFixed(2)} mm in,` : ''} does not fit inside this outline`);
    return outer.cut(inner);
  }

  // Letters side by side never overlap, so their loops go into one drawing as they are.
  const drawLetters = (letters) => new r.Drawing(new r.Blueprints(letters.flatMap(({ outer, inner }) => outer.map((loop) => {
    const [around, ...holes] = [loop, ...inner.filter(([corner]) => isWithin(corner, loop))].map((l) => polyline(l).innerShape);
    return holes.length ? new r.CompoundBlueprint([around, ...holes]) : around;
  }))));

  function laidOut(s, num) {
    if (!isGiven(s.text)) throw new TypeError('text needs "text"');
    const h = num(s.h);
    if (!(h > 0)) throw new Error('text height must be more than 0');
    const laid = layOut(s.text, h, s.case);
    if (!laid.letters.length) throw new Error('its "text" has no letters or numbers that can be drawn');
    return { ...laid, h };
  }

  // The text shapes in a shape, also in what is added to it or cut out of it.
  const textsIn = (s) => (!s || typeof s !== 'object' ? [] : [...(s.kind === 'text' ? [s] : []), ...[s.also ?? [], s.holes ?? []].flat().flatMap(textsIn)]);

  function checkTexts(f, warn) {
    if (['loft', 'sweep'].includes(f.type)) {
      if ([f.sections ?? []].flat().some((s) => textsIn(s?.shape).length)) throw new Error(`text only works in an extrude, not in a ${f.type}`);
      return;
    }
    if (f.type !== 'extrude') return;
    if (isGiven(f.wrap) && !wraps(f)) warn('"wrap" was left out: it only works on a shape of kind "text"');
    if (wraps(f) && f.both) warn('"both" was left out: it does not work with "wrap"');
    const unknown = [...new Set([f.shape, f.within?.shape].flatMap(textsIn).flatMap((s) => unknownChars(s.text ?? '', s.case)))];
    if (unknown.length) warn(`${unknown.map((char) => `"${char}"`).join(', ')} cannot be drawn, so ${unknown.length > 1 ? 'they were' : 'it was'} left out of the text`);
  }

  // Whether text on an extrude from `o` must be mirrored in its sketch to read the right way round from outside.
  // `bounds` is the box of the body so far, if there is one.
  function readsBackwards(f, ax, o, depth, bounds) {
    const k = 'XYZ'.indexOf(ax.letter);
    const way = ax.sign * Math.sign(depth);
    const { sign } = SKETCH[ax.letter]; // the side from which the sketch reads the right way round
    const isOut = (v, side) => Boolean(bounds) && !f.rot && (side > 0 ? v >= bounds[1][k] - TOL : v <= bounds[0][k] + TOL);
    const [starts, ends] = [isOut(o[k], -way), isOut(o[k] + ax.sign * depth, way)];
    if (starts !== ends) return (ends ? way : -way) !== sign;
    if (f.op !== 'cut') return way !== sign;
    return !starts && -way !== sign; // cut right through, it reads from the front, the top or the right
  }

  // An extrude as it is drawn from `at`, with its texts turned the way they read from outside. All that draws
  // its shape has to start from this. `box` gives the box of the body so far, if there is one.
  function readable(f, at, num, box) {
    if (f.type !== 'extrude' || !textsIn(f.shape).length) return f;
    const ax = axisOf(f.axis);
    const depth = num(f.depth);
    const o = f.both ? add(at, ax.dir, -depth / 2) : at;
    return { ...f, shape: { ...f.shape, [FLIP]: readsBackwards(f, ax, o, depth, box?.()) } };
  }

  // What of a body tells where its round walls stand: its box, and as { letter, center, rad } the circles around it that
  // lie square to X, Y or Z, each once for all heights.
  function roundsOf(body) {
    const rounds = new Map();
    for (const edge of body.edges) {
      if (edge.geomType !== 'CIRCLE') continue;
      const [a, b, c] = [0, 0.3, 0.6].map((t) => edge.pointAt(t).toTuple());
      const [ab, ac] = [add(b, a, -1), add(c, a, -1)];
      const normal = cross(ab, ac);
      const k = normal.findIndex((v) => Math.abs(v) > size(normal) * (1 - 1e-9));
      if (k < 0 || size(normal) < 1e-6) continue;
      const to = add(cross(normal, ab).map((v) => v * dot(ac, ac)), cross(ac, normal), dot(ab, ab)).map((v) => v / (2 * dot(normal, normal)));
      const center = add(a, to).map((v, i) => (i === k ? 0 : +v.toFixed(5)));
      const one = { letter: 'XYZ'[k], center, rad: +size(to).toFixed(5) };
      rounds.set(JSON.stringify(one), one);
    }
    return { box: boxOf(body), rounds: [...rounds.values()] };
  }

  // Where the axis of the round wall that a text goes around lies along the axis of its extrude, and the side of it
  // that the text is on. "at" is near the wall and not always exactly on it, so the body so far, if there is one, tells
  // where the wall is: best by a circle as wide as the wall, or else by another one around the same axis, as on a cone.
  // Its box tells only when it is just as wide: otherwise a handle or a foot is in it too, and "at" is taken as it is.
  function wallBehind(at, ax, up, rad, slack, body) {
    const k = 'XYZ'.indexOf(ax.letter);
    const level = at[k];
    const off = (middle) => Math.abs(Math.abs(level - middle) - rad);
    const behind = (middle) => ({ middle, side: Math.abs(level - middle) < rad / 2 ? ax.sign : Math.sign(level - middle) }); // "at" may be on the axis
    if (!body) return { middle: level - ax.sign * rad, side: ax.sign };
    const across = [0, 1, 2].find((i) => i !== k && !up[i]);
    const facing = body.rounds.filter(({ letter, center }) => up['XYZ'.indexOf(letter)] && Math.abs(center[across] - at[across]) <= slack);
    const miss = ({ center }) => Math.min(off(center[k]), Math.abs(level - center[k]));
    const [wall] = facing.filter((one) => Math.abs(one.rad - rad) < TOL && miss(one) < rad / 2).sort((a, b) => miss(a) - miss(b));
    const [other] = facing.filter((one) => miss(one) <= slack).sort((a, b) => b.rad - a.rad);
    if (wall ?? other) return behind((wall ?? other).center[k]);
    const [low, high] = body.box.map((p) => p[k]);
    const center = (low + high) / 2;
    if (Math.abs(level - center) < rad / 2 || (Math.abs(high - low - 2 * rad) < TOL && off(center) <= slack)) return behind(center);
    const side = Math.sign(level - center);
    return { middle: level - side * rad, side };
  }

  const wallOf = new WeakMap(); // wrapped text -> the axis of its wall, the radii its letters reach between, and which of those is not seen

  // The letters of a text around a round wall "wrap" across, each facing straight out from the axis that the text
  // stands up along. They are cut to a ring, so that their feet and tops follow the wall.
  // `around` gives what roundsOf() tells of the body so far, if there is one.
  function wrappedText(f, at, num, around) {
    const { shape } = f;
    if (['also', 'holes', 'band'].some((name) => isGiven(shape[name]))) throw new Error('a text with "wrap" takes no "also", "holes" or "band": give each line of text a step of its own');
    const rad = num(f.wrap) / 2;
    if (!(rad > 0)) throw new Error('"wrap" must be more than 0');
    const quarters = num(shape.angle ?? 0) / 90;
    if (Math.abs(quarters - Math.round(quarters)) > 1e-6) throw new Error('the "angle" of a text with "wrap" must be 0, 90, 180 or -90');
    const { letters, width, h } = laidOut(shape, num);
    const wall = `a round wall ${mm(2 * rad)} across`;
    const length = 2 * Math.PI * rad;
    if (width > length) throw new Error(`the text is ${mm(width)} long and does not fit around ${wall}, which is ${mm(length)} around: make its "h" at most ${mm(Math.floor(h * length / width * 10) / 10)} or the text shorter`);

    const depth = Math.abs(num(f.depth));
    const sunk = Math.min(0.4, rad / 10);
    const [low, high] = f.op === 'cut' ? [rad - depth, rad + sunk] : [rad - sunk, rad + depth];
    if (!(low > 0)) throw new Error(`its depth of ${mm(depth)} goes past the middle of ${wall}`);

    const ax = axisOf(f.axis);
    const { u, n } = SKETCH[ax.letter];
    const v = cross(n, u);
    const k = 'XYZ'.indexOf(ax.letter);
    const turn = Math.round(quarters) * Math.PI / 2;
    const up = add(v.map((x) => x * Math.round(Math.cos(turn))), u, -Math.round(Math.sin(turn)));
    const { middle, side } = wallBehind(at, ax, up, rad, depth + 1, f.rot ? null : around?.()); // "rot" takes the text elsewhere
    const out = AXES[ax.letter].map((x) => x * side);
    const right = cross(up, out);
    const [cu, cv] = (shape.c ?? [0, 0]).map(num);
    const moved = add(u.map((x) => x * cu), v, cv);
    const center = add(at.map((x, i) => (i === k ? middle : x)), up, dot(moved, up));

    const spots = letters.map(({ outer, inner }) => {
      const xs = outer.flat().map(([x]) => x);
      const mid = (Math.min(...xs) + Math.max(...xs)) / 2;
      const half = Math.max(...xs) - mid;
      const placed = (loops) => loops.map((loop) => loop.map(([x, y]) => [x - mid, y]));
      return { letter: { outer: placed(outer), inner: placed(inner) }, half, angle: (mid + dot(moved, right)) / rad, reach: Math.asin(Math.min(1, half / low)) };
    });
    const meets = (a, b, more = 0) => a.angle + a.reach > b.angle + more - b.reach;
    if (spots.some(({ half }) => half > low * 0.9) || spots.some((s, i) => (i ? meets(spots[i - 1], s) : meets(spots.at(-1), s, 2 * Math.PI)))) {
      throw new Error(`its letters are too large for ${wall}: make its "h" smaller${f.op === 'cut' ? ' or cut less deep' : ''}`);
    }

    const ys = letters.flatMap(({ outer }) => outer.flat().map(([, y]) => y));
    if (shape[BLOCK] !== undefined) {
      const more = shape[BLOCK];
      const [bottom, top] = [Math.min(...ys) - more, Math.max(...ys) + more];
      const [from, to] = [spots[0].angle - spots[0].reach - more / low, spots.at(-1).angle + spots.at(-1).reach + more / low];
      const start = radial(up);
      const turned = Math.atan2(dot(cross(up, start), out), dot(start, out)) + from;
      const profile = polyline([[low, bottom], [high + more, bottom], [high + more, top], [low, top]]);
      return spin(profile, center, up, Math.min(360, (to - from) * 180 / Math.PI)).rotate(turned * 180 / Math.PI, center, up);
    }
    const [foot, tall] = [Math.min(...ys) - 1, Math.max(...ys) - Math.min(...ys) + 2];
    // The bit of the ring that a letter is cut to.
    const ringAt = (way, reach) => {
      const side = cross(up, way);
      const spot = (radius, angle) => add(add(add(center, up, foot), way, radius * Math.cos(angle)), side, radius * Math.sin(angle));
      const arc = (radius, angle) => r.makeThreePointArc(spot(radius, -angle), spot(radius, 0), spot(radius, angle));
      const end = (angle) => r.makeLine(spot(low, angle), spot(high, angle));
      return r.basicFaceExtrusion(r.makeFace(r.assembleWire([arc(low, reach), end(reach), arc(high, -reach), end(-reach)])), new r.Vector(up.map((x) => x * tall)));
    };
    const wrapped = r.makeCompound(spots.filter((_, i) => shape[ONLY] === undefined || i === shape[ONLY]).map(({ letter, half, angle, reach }) => {
      const way = add(out.map((x) => x * Math.cos(angle)), right, Math.sin(angle));
      const from = Math.sqrt(low ** 2 - half ** 2) * 0.99; // just below where its sides meet the ring
      const block = drawLetters([letter]).sketchOnPlane(new r.Plane(add(center, way, from), cross(up, way), way)).extrude(high + 1 - from);
      return alongFaces('BRepAlgoAPI_Common', block, ringAt(way, reach + 0.05), false, false); // replicad's own works everything out twice
    }));
    wallOf.set(wrapped, { center, up, low, high, hidden: f.op === 'cut' ? high : low });
    return wrapped;
  }

  function drawGear({ teeth, foot, flank }) {
    const turned = (points, angle) => points.map(([x, y]) => [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)]);
    const mirrored = (points) => points.map(([x, y]) => [x, -y]);
    const step = (2 * Math.PI) / teeth;
    const [root, tip] = [foot[0], flank.at(-1)].map((p) => Math.hypot(...p));
    const pen = r.draw(mirrored(foot)[0]);
    const along = (points) => {
      pen.saveCurve(smoothCurve(points));
      pen.pointer = points.at(-1);
    };
    for (let i = 0; i < teeth; i++) {
      const place = (points) => turned(points, i * step);
      along(place(mirrored(foot)));
      along(place(mirrored(flank)));
      pen.threePointsArcTo(...place([flank.at(-1), [tip, 0]]));
      along(place([...flank].reverse()));
      along(place([...foot].reverse()));
      const next = i === teeth - 1 ? mirrored(foot)[0] : turned(mirrored(foot), (i + 1) * step)[0];
      pen.threePointsArcTo(next, turned([[root, 0]], (i + 0.5) * step)[0]);
    }
    return pen.close();
  }

  // With `flip`, texts are mirrored in place and all else stays as it is.
  function drawShape(s, num, warn = () => {}, flip = s?.[FLIP] ?? false) {
    if (!s || typeof s !== 'object') throw new Error('has no "shape"');
    const pos = (v, what) => {
      const n = num(v);
      if (!(n > 0)) throw new Error(`${what} must be more than 0`);
      return n;
    };
    const c = (s.c ?? [0, 0]).map(num);
    let d;
    switch (s.kind) {
      case 'rect': {
        const w = pos(s.w, 'width');
        const h = pos(s.h, 'height');
        const rad = Math.min(s.r === undefined ? 0 : num(s.r), Math.min(w, h) / 2 - 1e-4);
        d = r.drawRoundedRectangle(w, h, rad > 0 ? rad : 0);
        break;
      }
      case 'circle':
        d = r.drawCircle(pos(s.d, 'diameter') / 2);
        break;
      case 'ellipse': {
        const w = pos(s.w, 'width');
        const h = pos(s.h, 'height');
        d = Math.abs(w - h) < 1e-6 ? r.drawCircle(w / 2) : w > h ? r.drawEllipse(w / 2, h / 2) : r.drawEllipse(h / 2, w / 2).rotate(90);
        break;
      }
      case 'slot': {
        const len = pos(s.len, 'slot length');
        const w = pos(s.w, 'slot width');
        if (len <= w + 1e-6) {
          d = r.drawCircle(w / 2);
          break;
        }
        const x = (len - w) / 2;
        d = r.draw([-x, -w / 2]).lineTo([x, -w / 2]).threePointsArcTo([x, w / 2], [x + w / 2, 0])
          .lineTo([-x, w / 2]).threePointsArcTo([-x, -w / 2], [-x - w / 2, 0]).close();
        break;
      }
      case 'polygon': {
        const sides = Math.round(num(s.sides ?? 6));
        if (sides < 3) throw new Error('a polygon needs at least 3 sides');
        const rad = s.af !== undefined ? pos(s.af, 'across flats') / 2 / Math.cos(Math.PI / sides) : pos(s.d, 'across corners') / 2;
        d = r.drawPolysides(rad, sides);
        break;
      }
      case 'belt': {
        const { outer, inner } = beltOutline(s, num);
        const [around, inside] = [outer, inner].map(({ start, sides }) => {
          const pen = r.draw(start);
          for (const { to, via } of sides) {
            if (via) pen.threePointsArcTo(to, via);
            else pen.lineTo(to);
          }
          return pen.close().innerShape;
        });
        d = withHoles(around.curves, [inside]);
        break;
      }
      case 'gear':
        d = drawGear((s.inner ? ringSpace : gearTooth)(s, num));
        break;
      case 'rack':
        d = polyline(rackOutline(s, num));
        break;
      case 'path': {
        const pts = s.to ?? s.points;
        const isCurve = (list) => Array.isArray(list) && list.length > 0 && list.every(Array.isArray);
        if (Array.isArray(pts) && pts.some((seg) => seg.curve && !isCurve(seg.curve))) throw new Error('a curve needs a list of points');
        const listed = Array.isArray(pts) ? pts.reduce((sum, seg) => sum + (seg.curve ? seg.curve.length : 1), 0) : 0;
        const tooFew = 'a path needs a start and at least 2 more points, or one arc that bends away from the straight line between its ends';
        if (listed < 2 && !(s.start && pts?.[0]?.arc)) throw new Error(tooFew);
        // Without a "start", a curve that comes first begins at its own first point.
        const list = s.start || pts[0].curve ? pts : pts.slice(1);
        const start = (s.start ?? (Array.isArray(pts[0]) ? pts[0] : (pts[0].line ?? pts[0].curve[0]))).slice(0, 2).map(num);
        const endOf = (seg) => (Array.isArray(seg) ? seg : (seg.line ?? seg.arc ?? seg.curve.at(-1))).slice(0, 2).map(num);
        const last = list.at(-1);
        const repeats = list.length === 2 && !last.arc && !last.curve && Math.hypot(...endOf(last).map((v, k) => v - start[k])) < 1e-6;
        if (list.length === 1 || repeats) {
          // One side and the straight line back enclose something only when that side is bent.
          const [{ arc, via, curve }] = list;
          if (arc && !Array.isArray(via)) throw new Error('side 1 is an arc and needs a "via" point');
          if (arc ? !bends(start, via.map(num), endOf(list[0])) : !(curve?.length > 1)) throw new Error(tooFew);
        }
        const pen = r.draw(start);
        let here = start;
        let closing = list.length + 1;
        const sides = []; // numbered as in the list: side 1 runs from the start to the first point
        const moved = (p) => Math.hypot(p[0] - here[0], p[1] - here[1]) > 1e-6;
        const curved = list.some((seg) => seg.curve || seg.smooth);
        const radii = []; // the one on the corner after each curve
        const roundNext = (rad) => {
          radii[pen.pendingCurves.length - 1] = rad;
        };
        const all = curved && s.r !== undefined ? num(s.r) : 0; // the radius on every corner that has none of its own
        let first = s.start?.[2] ? num(s.start[2]) : all; // the radius on the corner it starts and ends at
        list.forEach((seg, i) => {
          const to = Array.isArray(seg) ? seg : (seg.line ?? seg.arc ?? seg.curve.at(-1));
          const end = to.slice(0, 2).map(num);
          const rad = seg.r ?? (seg.arc ? undefined : to[2]);
          const round = rad === undefined ? all : num(rad);
          const through = seg.curve ? curvePoints(here, seg.curve.map((p) => p.slice(0, 2).map(num))) : [];
          // The direction to carry on in; the first segment has none.
          const way = seg.smooth ? pen.pendingCurves.at(-1)?.tangentAt(1) : undefined;
          const next = through[1] ?? end;
          const [du, dv] = [next[0] - here[0], next[1] - here[1]];
          const aside = way && Math.atan2(way[0] * dv - way[1] * du, way[0] * du + way[1] * dv);
          if (way && moved(next) && Math.PI - Math.abs(aside) < 1e-3) throw new Error(`side ${i + 1} cannot be smooth, because it goes straight back along the side before it`);
          if (through.length > (way ? 1 : 2)) {
            // Added as one curve, so that it becomes one face.
            const curve = smoothCurve(through, way);
            sides.push({ n: i + 1, pts: alongCurve(curve, through.length - 1) });
            // OpenCascade cannot cut through a face that closes on itself smoothly, so that becomes two.
            const halves = !way && closesSmoothly(through) ? curve.splitAt([(curve.firstParameter + curve.lastParameter) / 2]) : [curve];
            halves.forEach((half) => pen.saveCurve(half));
            pen.pointer = here = through.at(-1);
            if (!moved(start)) first ||= round;
            else if (round > 0) roundNext(round);
            return;
          }
          // The path closes itself, so a repeated first point is dropped.
          if (i === list.length - 1 && !seg.arc && Math.hypot(end[0] - start[0], end[1] - start[1]) < 1e-6) {
            first ||= round;
            closing = i + 1;
            return;
          }
          if (!moved(end)) return;
          if (seg.arc && !way && !Array.isArray(seg.via)) throw new Error(`side ${i + 1} is an arc and needs a "via" point, or "smooth":true with a side before it`);
          const straight = !seg.arc || (way && Math.abs(aside) < 1e-4);
          const via = straight ? undefined : way ? arcMiddle(here, way, end) : seg.via.map(num);
          if (via) pen.threePointsArcTo(end, via);
          else pen.lineTo(end);
          sides.push({ n: i + 1, pts: via ? alongArc(here, via, end) : [here, end] });
          here = end;
          if (i === list.length - 1 && !moved(start)) first ||= round;
          else if (round > 0) roundNext(round);
        });
        const open = moved(start);
        if (open) sides.push({ n: closing, pts: [here, start] });
        else pen.pointer = start;
        checkCrossing(sides);
        d = pen.close();
        const { curves } = d.innerShape;
        // An outline that is one closed curve has no second edge to round against.
        if (curves.length < 2) break;
        radii[curves.length - 1] = first;
        const rest = !curved && s.r !== undefined ? num(s.r) : 0;
        const asked = curves.map((_, i) => (radii[i] > 0 ? radii[i] : Math.max(rest, 0)));
        if (asked.some((rad) => rad > 0)) d = roundCorners(curves, asked, warn);
        break;
      }
      case 'text':
        d = drawLetters(laidOut(s, num).letters.filter((_, i) => s[ONLY] === undefined || i === s[ONLY]));
        if (flip) d = d.mirror([0, 1], [0, 0], 'plane');
        break;
      default:
        throw new Error(`unknown shape kind "${s.kind}"`);
    }
    if (s.band) d = bandOf(d, s.band, num);
    if (s.angle !== undefined) d = d.rotate(num(s.angle));
    if (c[0] || c[1]) d = d.translate(c[0], c[1]);
    for (const x of s.also ?? []) d = d.fuse(drawShape(x, num, warn, flip));
    return cutHoles(d, (s.holes ?? []).map((x) => drawShape(x, num, warn, flip)));
  }

  // A step that is made again with other corners has its profile drawn already, see carveRim().
  const drawProfile = ({ profile }, num, warn) => (profile instanceof r.Drawing ? profile : drawShape(Array.isArray(profile) ? { kind: 'path', points: profile } : { kind: 'path', ...profile }, num, warn));

  // Which way the radius of a turned outline points.
  const radial = (dir) => (Math.abs(dir[0]) > 0.5 ? [0, 1, 0] : [1, 0, 0]);

  // The profile that turns into a revolve, a cylinder or a cone.
  function turnedProfile(f, num, warn) {
    if (f.type === 'revolve') return drawProfile(f, num, warn);
    const [a, h] = [num(f.d) / 2, num(f.h ?? f.depth)];
    const b = f.d2 === undefined ? a : Math.max(num(f.d2) / 2, 0);
    return polyline(b > 1e-6 ? [[0, 0], [a, 0], [b, h], [0, h]] : [[0, 0], [a, 0], [0, h]]);
  }

  // Solid of revolution from [radius, along] points, starting at `at`.
  function spin(profile, at, dir, angle = 360) {
    const u = radial(dir);
    const plane = new r.Plane(at, u, cross(u, dir));
    const solid = profile.sketchOnPlane(plane).revolve(dir, { origin: at, angle });
    return solid;
  }

  function polyline(points) {
    const pen = r.draw(points[0]);
    for (const p of points.slice(1)) pen.lineTo(p);
    return pen.close();
  }

  // ---------- solids for each step ----------

  function points(at, num) {
    const one = (p) => {
      if (!Array.isArray(p) || p.length < 3) throw new Error('"at" must be [x, y, z]');
      return p.slice(0, 3).map(num);
    };
    if (at === undefined) return [[0, 0, 0]];
    return Array.isArray(at[0]) ? at.map(one) : [one(at)];
  }

  function halfWidths(widths, num) {
    if (!Array.isArray(widths) || widths.length !== 3 || widths.some((v) => v == null)) throw new Error('"size" must be [x, y, z]');
    const all = widths.map(num);
    if (!all.every((v) => v > 0)) throw new Error('every entry of "size" must be more than 0');
    return all.map((v) => v / 2);
  }

  const ballHalves = (f, num) => (f.size === undefined ? Array(3).fill(num(f.d) / 2) : halfWidths(f.size, num));

  // An egg shape around the origin. replicad's has a pole at the top and three seams that run to it, where
  // people drill, and its surface is slow to meet with a cut.
  const unitSides = once(ballSides);
  function eggSolid(half) {
    const oc = r.getOC();
    const { knots: at, sides } = unitSides();
    const knots = new oc.NCollection_Array1_double(1, at.length);
    const times = new oc.NCollection_Array1_int(1, at.length);
    at.forEach((v, i) => {
      knots.SetValue(i + 1, v);
      times.SetValue(i + 1, i === 0 || i === at.length - 1 ? 4 : 1);
    });
    const faces = sides.map((rows) => {
      const poles = new oc.NCollection_Array2_gp_Pnt(1, rows.length, 1, rows.length);
      rows.forEach((row, i) => row.forEach((way, j) => {
        const pole = new oc.gp_Pnt(...way.map((v, k) => v * half[k]));
        poles.SetValue(i + 1, j + 1, pole);
        pole.delete();
      }));
      const surface = new oc.Geom_BSplineSurface(poles, knots, knots, times, times, 3, 3, false, false);
      const maker = new oc.BRepBuilderAPI_MakeFace(surface, 1e-6);
      const face = r.cast(maker.Face());
      for (const x of [poles, surface, maker]) x.delete();
      return face;
    });
    for (const list of [knots, times]) list.delete();
    return r.makeSolid(faces);
  }

  function holeTool(f, at, dir, num, reach, early) {
    const rad = num(f.d) / 2;
    if (!(rad > 0)) throw new Error('hole diameter must be more than 0');
    const through = f.depth === undefined || f.depth === 'through';
    const deep = through ? reach() : num(f.depth);
    if (!(deep > 0)) throw new Error('hole depth must be more than 0');
    const stepped = f.cbore || f.csink;
    // A plain through hole runs both ways, so it works from either face.
    let s = through && !stepped ? -deep : -early;
    const p = [[0, s]];
    if (f.cbore) {
      const br = num(f.cbore.d) / 2;
      const bd = num(f.cbore.depth);
      if (!(br > rad)) throw new Error('counterbore must be wider than its hole');
      p.push([br, s], [br, bd], [rad, bd]);
      s = bd;
    } else if (f.csink) {
      const cr = num(f.csink.d) / 2;
      if (!(cr > rad)) throw new Error('countersink must be wider than its hole');
      const slope = Math.tan((num(f.csink.angle ?? 90) * Math.PI) / 360);
      if (early) p.push([cr, s]);
      p.push([cr, 0], [rad, (cr - rad) / slope]);
    } else p.push([rad, s]);
    p.push([rad, deep]);
    p.push([0, f.tip && !through ? deep + rad / Math.tan((59 * Math.PI) / 180) : deep]);
    return spin(polyline(p), at, dir);
  }

  // Gives each corner its bend radius. `takes` tells how much of both its legs a
  // corner uses per mm of radius, and legs[i] and legs[i + 1] are the legs of corner i.
  // The tightest leg goes first: what its bends leave over is for the bends next to them.
  function fitBends(legs, takes, asked) {
    const fitted = takes.map(() => null);
    for (;;) {
      let tight = { limit: asked - 1e-6 };
      legs.forEach((length, i) => {
        const ends = [i - 1, i].filter((c) => c in takes);
        const open = ends.filter((c) => fitted[c] === null);
        if (!open.length) return;
        const left = ends.reduce((sum, c) => sum - (fitted[c] ?? 0) * takes[c], length);
        const limit = left / open.reduce((sum, c) => sum + takes[c], 0);
        if (limit < tight.limit) tight = { limit, open };
      });
      if (!tight.open) return fitted.map((rad) => rad ?? asked);
      for (const c of tight.open) fitted[c] = tight.limit;
    }
  }

  function reportBends(used, asked, warn) {
    const mm = (v) => `${+v.toFixed(3)}`;
    const less = used.filter((rad) => mm(rad) !== mm(asked));
    if (!less.length) return;
    const which = less.length === used.length ? 'its bends were' : `${less.length} of its ${used.length} bends ${less.length === 1 ? 'was' : 'were'}`;
    const sizes = [...new Set(less.map(mm))].join(' and ');
    warn(`${used.length === 1 ? 'its bend was' : which} made ${sizes} mm instead of ${mm(asked)} mm, because the legs are too short`);
  }

  function tubeSolid(f, num, warn) {
    const pts = (f.path ?? []).map((p) => p.map(num));
    if (pts.length < 2) throw new Error('a tube needs at least 2 path points');
    const od = num(f.d) / 2;
    const id = f.wall === undefined ? 0 : od - num(f.wall);
    if (f.wall !== undefined && !(id > 0)) throw new Error('tube wall is thicker than its radius');
    if (f.smooth) {
      const through = pts.filter((p, i) => !i || dist(p, pts[i - 1]) > 1e-6);
      if (through.length > 2) return smoothTube(through, od, id);
    }
    const corners = [];
    for (let i = 1; i < pts.length - 1; i++) {
      const a = unit(add(pts[i - 1], pts[i], -1));
      const b = unit(add(pts[i + 1], pts[i], -1));
      const half = Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) / 2;
      if (half > Math.PI / 2 - 1e-4) continue; // straight on
      corners.push({ at: pts[i], a, b, half });
    }
    const bend = Math.max(f.bend === undefined ? 0 : num(f.bend), 0.01);
    // Bent tighter than its own radius, a pipe folds into itself: cutting the
    // inside out of that quietly gives a solid without end.
    const widen = id > 0 && bend < od;
    const asked = widen ? od * 1.1 : bend;
    const stops = [pts[0], ...corners.map((c) => c.at), pts.at(-1)];
    const legs = stops.slice(1).map((p, i) => dist(stops[i], p));
    const radii = fitBends(legs, corners.map((c) => 1 / Math.tan(c.half)), asked);
    let solid;
    if (id && radii.some((rad) => rad < od)) {
      solid = mitred(stops, od).cut(mitred(stops, id));
      warn('its corners were left sharp, because its legs are too short to bend a pipe this thick');
    } else {
      const spine = bentWire(pts, corners, radii);
      const start = unit(add(pts[1], pts[0], -1));
      const sweep = (rad) => r.genericSweep(r.assembleWire([r.makeCircle(rad, pts[0], start)]), spine, { forceProfileSpineOthogonality: true });
      solid = sweep(od);
      if (id) solid = solid.cut(sweep(id));
      if (!widen) reportBends(radii, asked, warn);
      else if (radii.length) {
        const sizes = [...new Set(radii.map((rad) => +rad.toFixed(2)))].join(' and ');
        warn(`its bends were widened to ${sizes} mm, because a pipe this thick cannot bend tighter`);
      }
    }
    const reach = 2 * (od + legs.reduce((sum, length) => sum + length, 0));
    if (!solid.boundingBox.bounds.every((p) => p.every((v, k) => Math.abs(v - pts[0][k]) < reach))) {
      throw new Error('the tube came out with impossible sizes: give it a wider bend or longer legs');
    }
    return solid;
  }

  // One smooth curve through all points. A bad curve is refused before the inside
  // is cut out, because OpenCascade can hang on a pipe that folds or meets itself.
  // A path that ends where it starts makes a closed ring, without end faces.
  function smoothTube(pts, od, id) {
    const ring = pts.length > 3 && dist(pts[0], pts.at(-1)) < 1e-6;
    const curve = smoothCurve(pts, undefined, ring);
    if (meetsItself(curve, od, ring)) throw new Error('the tube runs into itself: move the points of its path apart or make it thinner');
    // Swept in one go, a ring that leaves its plane does not close.
    const stretches = ring ? halvesOf(curve, pts) : [curve];
    const sweep = (rad) => stretches
      .map((edge) => r.genericSweep(r.assembleWire([r.makeCircle(rad, edge.startPoint, edge.tangentAt(0))]), r.assembleWire([edge]), { forceProfileSpineOthogonality: true }))
      .reduce((a, b) => a.fuse(b));
    const tooTight = () => new Error('the tube bends too tightly for its thickness: move the points of its path apart or make it thinner');
    // Joining two halves that fold over takes OpenCascade very long, so that is refused first.
    if (ring && foldsOver(curve, od)) throw tooTight();
    const outer = sweep(od);
    const reach = 2 * (od + curve.length);
    if (!outer.boundingBox.bounds.every((p) => p.every((v, k) => Math.abs(v - pts[0][k]) < reach))) {
      throw new Error('the tube came out with impossible sizes: move the points of its path apart');
    }
    // Where it folds, its volume is no longer its length times its section.
    const full = Math.PI * od ** 2 * curve.length;
    if (!sound(outer) || Math.abs(r.measureVolume(outer) - full) > full * 0.01) throw tooTight();
    if (!id) return outer;
    const pipe = outer.cut(sweep(id));
    if (!sound(pipe)) throw tooTight();
    return pipe;
  }

  // A closed curve through these points as two edges. OpenCascade cannot close a tube whose two ends
  // lie in one plane, as those of half a circle do. So of the places halfway between two points, they
  // meet at the one where the curve runs most across the way it starts.
  function halvesOf(edge, pts) {
    const knots = knotsOf(pts);
    const end = knots.at(-1);
    const wayAt = (v) => unit(edge.tangentAt(v / end).toTuple());
    const start = wayAt(0);
    const along = (v) => Math.abs(dot(wayAt(v), start));
    const cut = knots.slice(1).map((v, i) => (knots[i] + v) / 2).reduce((a, b) => (along(b) < along(a) ? b : a));
    return [[0, cut], [cut, end]].map((range) => edgeAlong(r.getOC().BRep_Tool.Curve(edge.wrapped, 0, 0).returnValue, ...range));
  }

  // Whether the curve bends somewhere tighter than a tube of this radius can.
  function foldsOver(curve, rad) {
    const count = 400;
    const ways = Array.from({ length: count + 1 }, (_, i) => unit(curve.tangentAt(i / count).toTuple()));
    const spots = ways.map((_, i) => curve.pointAt(i / count).toTuple());
    return ways.some((way, i) => i > 0 && dist(way, ways[i - 1]) * rad >= dist(spots[i], spots[i - 1]));
  }

  // Whether a tube of this radius along the curve overlaps a later stretch of itself.
  // The two ends of a `ring` lie next to each other.
  function meetsItself(curve, rad, ring = false) {
    const count = Math.min(600, Math.max(100, Math.ceil((4 * curve.length) / rad)));
    const spots = [];
    let along = 0;
    for (let i = 0; i <= count; i++) {
      const at = curve.pointAt(i / count).toTuple();
      if (i) along += dist(at, spots[i - 1].at);
      spots.push({ at, along, way: unit(curve.tangentAt(i / count).toTuple()) });
    }
    const apart = (a, b) => (ring ? Math.min(b.along - a.along, along - b.along + a.along) : b.along - a.along);
    const turnsBack = (i) => !(dot(spots[i].way, spots[i - 1].way) > 0);
    return spots.some((a, i) => (i && turnsBack(i)) || spots.slice(i + 1).some((b) => {
      const gap = dist(a.at, b.at);
      if (gap >= 2 * rad || apart(a, b) < Math.PI * rad) return false;
      if (gap < 1e-6 || (gap < rad && dot(a.way, b.way) < 0)) return true;
      // Side by side they touch within two radii, an end against a side within one.
      // Two ends that face each other, as in an open ring, do not touch.
      const beside = [a, b].filter(({ way }) => Math.abs(dot(way, add(b.at, a.at, -1))) < gap * 0.5).length;
      return beside === 2 || (beside === 1 && gap < rad);
    }));
  }

  function bentWire(pts, corners, radii) {
    const edges = [];
    let from = pts[0];
    corners.forEach(({ at, a, b, half }, i) => {
      const rad = radii[i];
      const back = rad / Math.tan(half);
      const mid = unit(add(a, b));
      const p1 = add(at, a, back);
      const p2 = add(at, b, back);
      const pm = add(at, mid, rad / Math.sin(half) - rad);
      if (dist(from, p1) > 1e-6) edges.push(r.makeLine(from, p1));
      edges.push(r.makeThreePointArc(p1, pm, p2));
      from = p2;
    });
    if (dist(from, pts.at(-1)) > 1e-6) edges.push(r.makeLine(from, pts.at(-1)));
    return r.assembleWire(edges);
  }

  // Straight rods with a ball at each corner.
  function mitred(stops, rad) {
    if (dist(stops[0], stops[1]) < rad || dist(stops.at(-2), stops.at(-1)) < rad) {
      throw new Error(`its first and last legs must be longer than ${+rad.toFixed(2)} mm, half its diameter`);
    }
    const rods = stops.slice(1).map((p, i) => r.makeCylinder(rad, dist(p, stops[i]), stops[i], unit(add(p, stops[i], -1))));
    const balls = stops.slice(1, -1).map((p) => r.makeSphere(rad).translate(p));
    return [...rods, ...balls].reduce((a, s) => a.fuse(s));
  }

  // One edge per turn: swept along a single long edge, OpenCascade quietly gives
  // a wrong solid from about 35 turns, and is far slower before that.
  // With -1 for `way` it winds left-handed, from the same start.
  function helixEdges(pitch, turns, rad, start, dir, way = 1) {
    const count = Math.ceil(turns);
    const part = turns / count;
    return Array.from({ length: count }, (_, i) => (
      r.makeHelix(pitch, pitch * part, rad, add(start, dir, pitch * part * i), dir, way < 0).rotate(360 * part * i * way, start, dir).edges
    )).flat();
  }

  // "d" and "h" are outside sizes, so the wire's centre line is one wire smaller.
  // Gives the edges of that line and, for a spring with legs, each leg as { from, way, long }.
  function springLine(f, at, dir, num) {
    const [d, wire, h, asked] = [f.d, f.wire, f.h, f.turns].map(num);
    if (!(d > 0) || !(wire > 0) || !(h > 0) || !(asked > 0)) throw new Error('spring diameter, wire, length and turns must be more than 0');
    if (asked > 60) throw new Error('a spring can have at most 60 turns');
    const lengths = isGiven(f.legs) ? [f.legs].flat().map(num) : [];
    if (isGiven(f.legs) && (lengths.length !== 2 || !lengths.every((long) => long > 0))) throw new Error('spring legs must be two lengths, both more than 0');
    const turns = lengths.length && isGiven(f.angle) ? turnsWithLegs(asked, num(f.angle)) : asked;
    const coil = (d - wire) / 2;
    if (wire > coil) throw new Error(`spring wire of ${+wire.toFixed(2)} mm is thicker than the coil radius of ${+Math.max(coil, 0).toFixed(2)} mm`);
    const pitch = (h - wire) / turns;
    if (wire > pitch) throw new Error(`spring wire of ${+wire.toFixed(2)} mm is thicker than the pitch of ${+Math.max(pitch, 0).toFixed(2)} mm: use fewer turns, thinner wire or a longer spring`);
    const edges = helixEdges(pitch, turns, coil, add(at, dir, wire / 2), dir);
    if (!lengths.length) return { wire, edges, legs: [] };
    const helix = r.assembleWire(edges);
    const legs = [helix.startPoint, helix.endPoint].map((from, end) => ({
      from: from.toTuple(),
      way: unit(helix.tangentAt(end).toTuple()).map((v) => (end ? v : -v)),
      long: lengths[end],
    }));
    return { wire, edges, legs };
  }

  function springSolid(f, at, dir, num) {
    const { wire, edges, legs } = springLine(f, at, dir, num);
    const [first, last] = legs.map(({ from, way, long }) => [from, add(from, way, long)]);
    const line = r.assembleWire(first ? [r.makeLine(first[1], first[0]), ...edges, r.makeLine(...last)] : edges);
    const profile = r.assembleWire([r.makeCircle(wire / 2, line.startPoint, line.tangentAt(0))]);
    return r.genericSweep(profile, line, { frenet: true });
  }

  // The sizes of the ridge of a screw thread: "d" is measured over it, and all of it lies within "h". Its foot goes a
  // little deeper than "depth", into the body it winds around. "way" is 1 for a right-handed one and -1 for a left-handed one.
  function ridgeOf(f, num) {
    if (isGiven(f.hand) && !['left', 'right'].includes(f.hand)) throw new Error(`"hand" must be "left" or "right", not ${JSON.stringify(f.hand)}`);
    const [d, pitch, h, depth] = [f.d, f.pitch, f.h, f.depth].map(num);
    if (![d, pitch, h, depth].every((v) => v > 0)) throw new Error('thread diameter, pitch, length and depth must be more than 0');
    const high = depth * (1 + RIDGE.sunk);
    const foot = d / 2 - high;
    if (!(foot > 0)) throw new Error(`a ridge ${mm(depth)} high does not fit in a diameter of ${mm(d)}: use a lower ridge or a larger diameter`);
    const sides = 2 * high * RIDGE.slant;
    const [least, most] = RIDGE.top.map((share) => share * pitch);
    const top = Math.min(most, RIDGE.widest * pitch - sides);
    if (top < least) {
      throw new Error(`a ridge ${mm(depth)} high would touch the next turn with a pitch of ${mm(pitch)}: make it at most ${mm(Math.floor((100 * depth * (RIDGE.widest * pitch - least)) / sides) / 100)} high, or use a larger pitch`);
    }
    const wide = top + sides;
    const turns = (h - wide) / pitch;
    if (!(turns > 0.01)) throw new Error(`a thread of ${mm(h)} long has no room for its ridge, which is ${mm(wide)} wide: make it longer or use a smaller pitch`);
    if (turns > 60) throw new Error('a thread can have at most 60 turns');
    return { d, pitch, h, depth, high, foot, top, wide, turns, way: f.hand === 'left' ? -1 : 1 };
  }

  // Winds an outline of [away from the foot, along the axis] points around the axis, from `start` on.
  // With `whole`, so many full turns come first, each made like the others.
  function wind(corners, { pitch, foot, way }, turns, start, dir, whole = 0) {
    const line = r.assembleWire([
      ...(whole ? helixEdges(pitch, whole, foot, start, dir, way) : []),
      ...helixEdges(pitch, turns - whole, foot, add(start, dir, pitch * whole), dir, way),
    ]);
    const out = unit(add(line.startPoint.toTuple(), start, -1));
    const spots = corners.map(([away, along]) => add(add(start, out, foot + away), dir, along));
    const profile = r.assembleWire(spots.map((p, i) => r.makeLine(p, spots[(i + 1) % spots.length])));
    return r.genericSweep(profile, line, { frenet: true });
  }

  function windRidge(ridge, turns, at, dir, whole) {
    const { high, top, wide } = ridge;
    return wind([[0, -wide / 2], [high, -top / 2], [high, top / 2], [0, wide / 2]], ridge, turns, add(at, dir, wide / 2), dir, whole);
  }

  function threadSolid(f, at, dir, num) {
    const ridge = ridgeOf(f, num);
    return windRidge(ridge, ridge.turns, at, dir);
  }

  // One outline with all the teeth, extruded once: around the gear, or with "inside" around the opening in a ring.
  // A cone is a loft from there to the same outline, scaled towards its point.
  // Positive "turn" goes round the axis as "rot" does. With "helix" the outline turns evenly on its way up.
  function gearSolid(f, at, ax, num) {
    const inside = Boolean(f.inside);
    const [teeth, module, h, across, play, turn] = [f.teeth, f.module, f.h, inside ? f.od : f.bore, f.play ?? GEAR_PLAY, f.turn ?? 0].map(num);
    if (inside && (f.bore ?? null) !== null) throw new Error('a ring with teeth inside takes no "bore": its teeth leave the opening');
    if (!(h > 0)) throw new Error('gear height must be more than 0');
    if (f.herringbone && !isGiven(f.helix)) throw new Error('a herringbone gear needs a "helix", the slant of its teeth in degrees');
    const helix = num(f.helix ?? 0);
    if (Math.abs(helix) > MOST_HELIX) throw new Error(`helix must be from -${MOST_HELIX} to ${MOST_HELIX} degrees, not ${+helix.toFixed(2)}`);
    const { u, n, sign } = SKETCH[ax.letter];
    const v = cross(n, u);
    const [cone, partner, shafts] = [f.cone, f.partner, f.shafts].map((x) => (isGiven(x) ? num(x) : undefined));
    const bevel = coneOf({ teeth, module, h, inside, cone, partner, shafts });
    if (bevel && helix) throw new Error('a gear that is a cone cannot have a "helix": leave it out, or leave out "partner", "shafts" and "cone"');
    // The outline so far up the axis, turned by `more` degrees or scaled towards the point of a cone.
    const lineAt = (up, more = 0, scale = 1) => {
      const spot = ([x, y]) => add(add(add(at, ax.dir, up), u, x * scale), v, y * scale);
      return r.assembleWire(gearOutline({ teeth, module, play, inside, bevel, [inside ? 'od' : 'bore']: across, turn: (turn + more) * ax.sign * sign }).map(({ line, arc, curve }) => {
        if (line) return r.makeLine(...line.map(spot));
        return arc ? r.makeThreePointArc(...arc.map(spot)) : smoothCurve(curve.map(spot));
      }));
    };
    if (bevel) {
      const ends = [lineAt(0), lineAt(h, 0, bevel.end)];
      const whole = loftPieces(ends.map((wire) => ({ wire, delete: () => wire.delete() })), true);
      return across > 0 ? whole.cut(r.makeCylinder(across / 2, h, at, ax.dir)) : whole;
    }
    const faceAt = (up, more) => {
      // A hole has to run the other way round than the outline, or the solid is not sound.
      const circle = across > 0 ? [r.assembleWire([r.makeCircle(across / 2, add(at, ax.dir, up), n.map((x) => -x))])] : [];
      return inside ? r.makeFace(circle[0], [lineAt(up, more)]) : r.makeFace(lineAt(up, more), circle);
    };
    if (!helix) return r.basicFaceExtrusion(faceAt(0, 0), new r.Vector(ax.dir.map((x) => x * h)));

    const long = f.herringbone ? h / 2 : h;
    const turned = ((long * Math.tan((helix * Math.PI) / 180)) / ((module * Math.round(teeth)) / 2)) * (180 / Math.PI);
    const steps = Math.max(2, Math.ceil(Math.abs(turned) / HELIX_STEP));
    // Each from [height, turn] to [height, turn]. The last outline has to lie exactly on the face that closes the end.
    const flanks = (from, to) => smoothLoft(Array.from({ length: steps + 1 }, (_, i) => {
      const wire = lineAt(...(i === steps ? to : from.map((v, k) => v + ((to[k] - v) * i) / steps)));
      return { wire, delete: () => wire.delete() };
    }), false, true);
    const round = across > 0 ? r.makeCylinder(across / 2, h, at, ax.dir).faces.filter((face) => face.geomType === 'CYLINDRE') : [];
    const ends = [[0, 0], [long, turned], ...(f.herringbone ? [[h, 0]] : [])];
    return r.makeSolid([...ends.slice(1).map((end, i) => flanks(ends[i], end)), faceAt(...ends[0]), faceAt(...ends.at(-1)), ...round]);
  }

  // The outline comes from the table of its tie, laid out for the pose with every joint at 0.
  function camSolid(f, at, ax, num, warn) {
    const { wrong, drive } = f[DRIVE];
    if (wrong) throw new Error(wrong);
    const [asked, h, roller] = [f.d, f.h, f.roller].map(num);
    if (!(h > 0)) throw new Error('cam thickness must be more than 0');
    if (isGiven(f.rot)) throw new Error('a cam cannot have "rot": its joint and its tie decide how it lies');
    if (size(cross(ax.dir, drive.dir)) > TOL) throw new Error('its "axis" must run along the axis of the joint that turns it');
    if (size(cross(add(at, drive.at, -1), drive.dir)) > TOL) throw new Error('its "at" must lie on the axis of the joint that turns it');
    const { d, points: outline } = camOutline({ table: drive.table, d: asked, roller });
    if (d > asked) {
      warn(`its table is too steep for a smallest diameter of ${mm(asked)}, where the outline would cross itself, so it was made with ${mm(d)}: `
        + `set "d" to that and the follower ${mm((d - asked) / 2)} further out, or use a smaller roller or a table that rises over more degrees`);
    }
    const { u, n } = SKETCH[ax.letter];
    const v = cross(n, u);
    const flat = outline.map(([x, y]) => add(drive.out.map((k) => k * x), drive.side, y)).map((p) => [dot(p, u), dot(p, v)]);
    const curve = smoothCurve([...flat, flat[0]], undefined, true);
    const pen = r.draw(flat[0]);
    // In two halves, as OpenCascade cannot cut through a face that closes on itself smoothly.
    for (const half of curve.splitAt([(curve.firstParameter + curve.lastParameter) / 2])) pen.saveCurve(half);
    pen.pointer = flat[0];
    return prism(pen.close(), ax, at, h);
  }

  // The bar runs along its axis with the teeth to its face, and "at" is its middle on the pitch line.
  function rackSolid(f, at, ax, num) {
    if (!isGiven(f.face)) throw new TypeError('"face" is missing');
    const face = axisOf(f.face);
    if (face.letter === ax.letter) throw new Error(`the teeth of a rack cannot point along the bar: its "face" ${f.face} has to be square to its "axis" ${f.axis ?? '+Z'}`);
    const [teeth, module, w, back, play] = [f.teeth, f.module, f.w, f.back, f.play ?? GEAR_PLAY].map(num);
    if (!(w > 0)) throw new Error('rack width must be more than 0');
    const across = cross(ax.dir, face.dir);
    const from = add(at, across, -w / 2);
    const corners = barOutline({ teeth, module, back, play }).map(([x, y]) => add(add(from, ax.dir, x), face.dir, y));
    const edges = corners.map((p, i) => r.makeLine(p, corners[(i + 1) % corners.length]));
    return r.basicFaceExtrusion(r.makeFace(r.assembleWire(edges)), new r.Vector(across.map((x) => x * w)));
  }

  // A bought part, or with "op":"cut" the opening for it: larger by the gap, with a rod for each of its screws.
  function boughtSolid(f, at, ax, num) {
    const sold = boughtPart(f.part, num(f.len ?? 0));
    const part = f[UNGRIPPED] ? withoutGrip(sold, f[UNGRIPPED].threads) : sold;
    const cuts = f.op === 'cut';
    const gap = cuts ? num(f.gap ?? 0) : 0;
    if (!(gap >= 0)) throw new Error('"gap" must not be less than 0');
    const { u } = SKETCH[ax.letter];
    const v = cross(ax.dir, u);
    const spot = ([x, y, z]) => add(add(add(at, u, x), v, y), ax.dir, z);
    const rod = ({ d, inner, along, at: [a, b], from, to }) => {
      const [start, way] = along ? [[from, a, b], u] : [[a, b, from], ax.dir];
      const [whole, core] = [d, inner].map((across) => across && r.makeCylinder(across / 2, to - from, spot(start), way));
      return core ? whole.cut(core) : whole;
    };
    const hexagon = ({ af, at: [x, y], from, to }) => {
      const corners = [0, 1, 2, 3, 4, 5].map((i) => (i * Math.PI) / 3).map((a) => spot([x + (af / Math.sqrt(3)) * Math.cos(a), y + (af / Math.sqrt(3)) * Math.sin(a), from]));
      const edges = corners.map((p, i) => r.makeLine(p, corners[(i + 1) % 6]));
      return r.basicFaceExtrusion(r.makeFace(r.assembleWire(edges)), new r.Vector(ax.dir.map((c) => c * (to - from))));
    };
    const sphere = ({ ball, at: [x, y], mid, wide }) => {
      const upright = r.makeSphere(ball / 2);
      // Its poles go on the axis: with the seam across the bore OpenCascade joins and cuts it wrongly.
      const whole = (ax.letter === 'Z' ? upright : upright.rotate(90, [0, 0, 0], cross([0, 0, 1], ax.dir))).translate(spot([x, y, mid]));
      return wide ? whole.intersect(r.makeCylinder(ball, wide, spot([x, y, mid - wide / 2]), ax.dir)) : whole;
    };
    const block = (corners) => {
      const [a, b] = corners.map(spot);
      return r.makeBox(a.map((p, k) => Math.min(p, b[k])), a.map((p, k) => Math.max(p, b[k])));
    };
    const solid = (one) => (one.box ? block(one.box) : one.ball ? sphere(one) : one.af ? hexagon(one) : rod(one));
    const whole = (cuts ? openingFor(part, gap) : part.solids).map(solid).reduce((a, b) => a.fuse(b));
    const holes = screwHoles(part).map(({ clear, ...hole }) => ({ ...hole, d: cuts ? clear ?? hole.d : hole.d }));
    // Those that lie apart go in at once: one by one, the holes of a long rail or the slots of a profile take ten times as long.
    const layers = [];
    for (const one of cuts ? holes : [...holes, ...(part.hollows ?? [])]) {
      const [low, high] = boxOfBought({ solids: [one] });
      const isApart = ({ box: [from, to] }) => low.some((v, k) => v > to[k] + TOL || high[k] < from[k] - TOL);
      const layer = layers.find((list) => list.every(isApart)) ?? layers[layers.push([]) - 1];
      layer.push({ box: [low, high], one });
    }
    const tools = layers.map((list) => (list.length > 1 ? r.makeCompound(list.map(({ one }) => solid(one))) : solid(list[0].one)));
    return tools.reduce((a, b) => (cuts ? a.fuse(b) : a.cut(b)), whole);
  }

  // Tells joinRidges() how each placed ridge of a thread was made and where it went.
  function noteRidges(list, f, num) {
    const frames = framesOf(f, num).flatMap((one) => one.frames);
    if (frames.length !== list.length) return;
    const ridge = ridgeOf(f, num);
    list.forEach((solid, i) => ridges.set(solid, { ridge, frame: frames[i] }));
  }

  // Joins ridges with the plain round walls they wind around, or gives null when that is not what they do.
  function joinRidges(body, list) {
    const wound = list.map((s) => ridges.get(s));
    const isMirrored = ({ ridge: { way }, frame: { ways: [dir, u, v] } }) => dot(cross(dir, u), v) * way < 0;
    if (!wound.every((one) => one && one.ridge.turns >= RIDGE_TURNS + 1 && !isMirrored(one))) return null;
    try {
      let { solids } = body;
      for (const { ridge, frame } of wound) {
        const under = () => solids.map((solid) => ({ solid, wall: wallUnder(solid, ridge, frame) })).filter(({ wall }) => wall);
        let found = under();
        if (!found.length) {
          solids = solids.map((solid) => solid.simplify()); // an extruded circle has its wall in two halves
          found = under();
        }
        if (found.length !== 1) return null;
        const [{ solid: rod, wall }] = found;
        if (!solids.every((solid) => leavesRoom(solid, wall, ridge, frame))) return null;
        const joined = joinRidge(rod, wall, ridge, frame);
        if (!joined) return null;
        solids = solids.map((solid) => (solid === rod ? joined : solid));
      }
      return solids.length === 1 ? solids[0] : r.makeCompound(solids.map((solid) => solid.clone())); // it deletes what it is given
    } catch {
      return null;
    }
  }

  // The round outer wall of a solid that a ridge winds around along its whole length, with nothing cut into it.
  function wallUnder(solid, { foot, d, h }, { at, ways: [dir] }) {
    for (const face of solid.faces) {
      if (face.geomType !== 'CYLINDRE') continue;
      const { edges } = face;
      const rims = edges.filter((e) => e.geomType === 'CIRCLE' && e.isClosed);
      const seam = edges.find((e) => e.geomType === 'LINE');
      if (rims.length !== 2 || !seam || edges.length > 4) continue;
      const spots = [[0.1, 0.2], [0.4, 0.8], [0.8, 0.5]].map(([u, v]) => face.pointOnSurface(u, v));
      const aside = spots.map((p) => {
        const off = add(p.toTuple(), at, -1);
        return add(off, dir, -dot(off, dir));
      });
      const rad = size(aside[0]);
      if (!(rad > foot + TOL && rad < d / 2 - TOL) || aside.some((v) => Math.abs(size(v) - rad) > 1e-5)) continue;
      if (dot(face.normalAt(spots[0]).toTuple(), aside[0]) < 0) continue;
      const [low, high] = rims.map((e) => dot(add(e.startPoint.toTuple(), at, -1), dir)).sort((a, b) => a - b);
      if (low < 1e-5 && high > h - 1e-5) return { face, rad, low, high, seam: seam.startPoint.toTuple() };
    }
    return null;
  }

  // Whether nothing of a solid but this wall comes where the ridge goes, on either side of the wall.
  function leavesRoom(solid, wall, { foot, d, h }, { at, ways: [dir] }) {
    const inset = h * 1e-4; // what stands at the end of the ridge may touch it
    const [outer, inner] = [d / 2, foot].map((rad) => r.makeCylinder(rad, h - 2 * inset, add(at, dir, inset), dir));
    const box = looseBox(outer);
    const sleeve = once(() => outer.cut(inner));
    const isPast = (face) => {
      if (face.geomType !== 'PLANE' || size(cross(face.normalAt().toTuple(), dir)) > 1e-9) return false;
      const along = dot(add(face.center.toTuple(), at, -1), dir);
      return along < inset / 2 || along > h - inset / 2;
    };
    const isFar = ([low, high]) => size(cross(dir, add(between(low, high), at, -1))) - dist(low, high) / 2 > d / 2;
    return solid.faces.every((face) => {
      const around = looseBox(face);
      return face.isSame(wall.face) || !overlap(around, box) || isFar(around) || isPast(face) || r.measureDistanceBetween(sleeve(), face) > inset / 2;
    });
  }

  // Winding a long ridge into its wall is slow, as each turn is cut anew. But all turns are alike: a rod with few of them is
  // joined, one turn of its skin repeated, and that skin put in the place of the wall. Null when it gives no good solid.
  function joinRidge(solid, wall, ridge, { at, ways: [dir, u, v] }) {
    const { pitch, turns, top, d, way } = ridge;
    const along = (p) => dot(add(p, at, -1), dir);
    const angleOf = (p) => Math.atan2(dot(add(p, at, -1), v), dot(add(p, at, -1), u)) * (180 / Math.PI);
    // The wall falls apart where the ridge crosses its seam, and only between the inner crossings are its pieces alike.
    const more = Math.floor(turns - RIDGE_TURNS - (((angleOf(wall.seam) + 360 + 1e-6) % 360) / 360));
    if (more < 1) return null;
    const few = turns - more;
    const turnedTo = (shape, from, angle) => shape.rotate((angle - angleOf(from)) * way, at, dir);
    const plain = r.makeCylinder(wall.rad, wall.high - wall.low - more * pitch, add(at, dir, wall.low), dir);
    const rod = turnedTo(plain, plain.edges.find((e) => e.geomType === 'LINE').startPoint.toTuple(), angleOf(wall.seam));
    const start = r.assembleWire(helixEdges(1, 1, 1, at, dir)).startPoint.toTuple();
    const short = rod.fuse(turnedTo(windRidge(ridge, few, at, dir, Math.floor(few - 0.5)), start, 0));
    if (short.solids.length !== 1) return null;

    const isEnd = (face) => face.geomType === 'PLANE' && face.edges.length === 1;
    const skin = short.faces.filter((face) => !isEnd(face)).map((face) => ({ face, kind: face.geomType, mid: face.center.toTuple() }));
    // Faces that are the same but for a turn make a chain. Of each chain one is repeated, and what lies past it moves on.
    const next = new Map(skin.map((a) => [a, skin.find((b) => b.kind === a.kind && dist(add(a.mid, dir, pitch), b.mid) < pitch * 1e-3)]));
    const later = new Set(next.values());
    const middle = (few * pitch) / 2;
    const [below, again, above] = [[], [], []];
    for (const first of skin.filter((one) => !later.has(one))) {
      const chain = [first];
      while (next.get(chain.at(-1))) chain.push(next.get(chain.at(-1)));
      if (chain.length === 1) {
        (along(first.mid) < middle ? below : above).push(first);
        continue;
      }
      const off = chain.map(({ mid }) => Math.abs(along(mid) - middle));
      const pick = off.indexOf(Math.min(...off));
      below.push(...chain.slice(0, pick));
      again.push(chain[pick]);
      above.push(...chain.slice(pick + 1));
    }
    const moved = (list, by) => list.map(({ face }) => face.clone().translate(dir.map((x) => x * pitch * by)));
    const repeated = Array.from({ length: more + 1 }, (_, i) => moved(again, i)).flat();
    const others = solid.faces.filter((face) => !face.isSame(wall.face));
    const out = solidFrom(sew([...others, ...moved(below, 0), ...repeated, ...moved(above, more)], 1e-4));

    // What a turn adds is its section outside the wall, carried around the axis.
    const proud = d / 2 - wall.rad;
    const turn = 2 * Math.PI * (top * (d / 2 - proud / 2) * proud + RIDGE.slant * proud ** 2 * (d / 2 - (2 * proud) / 3));
    const added = volumeOf(short) - volumeOf(rod) + turn * more;
    const off = Math.abs(volumeOf(out) - volumeOf(solid) - added);
    return out.solids.length === 1 && off < added * 1e-3 && sound(out) ? out.solids[0] : null;
  }

  // The grooves that let the ridge of the same "d", "pitch", "h" and "depth" screw into `body`, one for each "at".
  // Each follows the ridge, larger by the gap, and runs on out of every end of the body that is open to it.
  function grooves(f, num, body, warn) {
    const ridge = ridgeOf(f, num);
    const { d, pitch, h, depth, high, top, wide, turns, way } = ridge;
    const gap = num(f.gap ?? 0);
    if (!(gap >= 0)) throw new Error('"gap" must not be less than 0');
    // Moved out by the gap, each slanted side is wider by this at the same height.
    const wider = gap * (1 / Math.cos(Math.atan(RIDGE.slant)) - RIDGE.slant);
    const crest = top / 2 + wider;
    // Inside the hole its sides are straight, so that the turns stay apart there. They bend a little before the wall of a
    // hole that is as wide as the neck, or wider by the gap: OpenCascade fails when that corner lies in the wall.
    const bend = [depth * 1.02, 0.4 * gap];
    const side = crest + (bend[0] + bend[1]) * RIDGE.slant;
    const room = RIDGE.widest * pitch - top - 2 * bend[0] * RIDGE.slant;
    const more = 2 * (wider + bend[1] * RIDGE.slant);
    if (more > room) {
      throw new Error(`with a gap of ${mm(gap)} the groove would run into its next turn: make the gap at most ${mm(Math.floor((100 * gap * room) / more) / 100)}, or use a larger pitch or a lower ridge`);
    }
    const rise = high + gap - bend[0] - bend[1];
    const corners = [[0, -side], [rise, -side], [high + gap, -crest], [high + gap, crest], [rise, side], [0, side]];
    const neck = d / 2 - depth;
    const { dir } = axisOf(f.axis);
    const [low, high1] = [wide / 2, wide / 2 + pitch * turns];
    // The end of the ridge needs the gap too.
    const spare = (pitch * gap) / (2 * Math.PI * neck);
    let thin = false;
    const list = framesOf(f, num).map(({ at, frames }) => {
      let walls = null;
      for (const frame of frames) {
        walls = wallsAlong(body, frame, neck, d / 2 + gap);
        if (walls.around.length) break;
      }
      const middle = h / 2;
      const shut = [walls.within.some(([from]) => from < middle), walls.within.some(([, to]) => to > middle)];
      if (shut[0] && shut[1]) throw new Error(`what screws into it cannot get in: first make a hole or a hollow at least ${mm(2 * (neck + gap))} wide around its axis, open at one end`);
      const ends = [Math.min(...walls.around.map(([from]) => from)), Math.max(...walls.around.map(([, to]) => to))];
      const past = side + pitch * 0.05;
      const from = shut[0] || !walls.around.length ? low - spare : Math.min(low - spare, ends[0] - past);
      const to = shut[1] || !walls.around.length ? high1 + spare : Math.max(high1 + spare, ends[1] + past);
      const count = (to - from) / pitch;
      if (count > 60) throw new Error('its groove would need more than 60 turns to come out at the open end: use a larger pitch, or a wider hole between the thread and that end');
      // At an open end the groove is open to that side anyway.
      const [first, last] = [shut[0] ? from : ends[0] + side, shut[1] ? to : ends[1] - side];
      thin ||= walls.lines.some(({ turn, wall, behind }) => {
        const holds = (parts, z) => parts.some(([a, b]) => z > a && z < b);
        for (let z = low + pitch * (turn + Math.ceil((from - low) / pitch - turn)); z <= to; z += pitch) {
          if ([-crest, 0, crest].map((v) => z + v * 0.98).some((v) => v > first && v < last && holds(wall, v) && !holds(behind, v))) return true;
        }
        return false;
      });
      const back = (from - low) / pitch;
      return wind(corners, ridge, count, add(at, dir, from), dir).rotate(360 * back * way, at, dir);
    });
    if (thin) warn(`its groove goes right through the wall, which is too thin for it: make the outside there wider than ${mm(d + 2 * gap)}, or use a lower ridge or a smaller gap`);
    return list;
  }

  // For each "at" of a thread, where its copies go: the start, the way along it and two ways across, the first
  // to where its helix starts and the second to where it goes from there.
  function framesOf(f, num) {
    const { way: hand } = ridgeOf(f, num);
    const { dir } = axisOf(f.axis);
    const u = unit(r.assembleWire(helixEdges(1, 1, 1, [0, 0, 0], dir)).startPoint.toTuple());
    const spots = points(f.at, num);
    const [from, ...ways] = [[0, 0, 0], dir, u, cross(dir, u).map((x) => x * hand)]
      .map((way) => copies(spots.map((at) => r.makeVertex(add(at, way))), f, num).map((v) => v.asTuple()));
    const frames = from.map((at, i) => ({ at, ways: ways.map((list) => add(list[i], at, -1)) }));
    const each = frames.length / spots.length;
    return spots.map((at, i) => ({ at, frames: frames.slice(i * each, (i + 1) * each) }));
  }

  // Where `body` lies along the axis of a groove, as stretches [from, to]: `within` the way of the neck that screws in,
  // and `around` it as deep as the groove goes. `lines` has for each direction the walls it cuts into and what is `behind` it.
  function wallsAlong(body, { at, ways: [dir, u, v] }, neck, deep) {
    const box = looseBox(body);
    const long = dist(at, between(...box)) + dist(...box) + 1;
    const { around, depths, least } = GROOVE;
    const inner = Math.max(neck - 0.02, neck / 2);
    const rads = [inner, ...Array.from({ length: depths }, (_, i) => neck + ((deep - neck) * (i + 0.9)) / depths), deep + least];
    // A little off the planes that a part is often even about.
    const turnOf = (i) => (i + 0.03) / around;
    const spots = Array.from({ length: around }, (_, i) => {
      const angle = 2 * Math.PI * turnOf(i);
      return rads.map((rad) => add(add(at, u, rad * Math.cos(angle)), v, rad * Math.sin(angle)));
    });
    const lines = r.makeCompound(spots.flat().map((p) => r.makeLine(add(p, dir, -long), add(p, dir, long))));
    const found = spots.map(() => rads.map(() => []));
    for (const edge of lines.intersect(body, { simplify: false }).edges) {
      const [a, b] = [edge.startPoint, edge.endPoint].map((p) => add(p.toTuple(), at, -1));
      const [x, y] = [dot(a, u), dot(a, v)];
      const i = Math.round((Math.atan2(y, x) / (2 * Math.PI)) * around - 0.03 + around) % around;
      const rad = Math.hypot(x, y);
      const k = rads.reduce((best, one, j) => (Math.abs(one - rad) < Math.abs(rads[best] - rad) ? j : best), 0);
      found[i][k].push([dot(a, dir), dot(b, dir)].sort((p, q) => p - q));
    }
    return {
      within: found.flatMap((one) => one[0]),
      around: found.flatMap((one) => one.slice(1, -1).flat()),
      lines: found.map((one, i) => ({ turn: turnOf(i), wall: one.slice(1, -1).flat(), behind: one.at(-1) })),
    };
  }

  // The heights of the rounded caps of a loft, 0 for an end that stays flat.
  function domesOf(f, num, warn = () => {}) {
    return ['start', 'end'].map((end) => {
      if (f.dome?.[end] === undefined || f.dome[end] === null) return 0;
      const height = num(f.dome[end]);
      if (height > 0) return height;
      warn(`its ${end} was left flat: the height of a dome must be more than 0`);
      return 0;
    });
  }

  // Copies of an end section that shrink along a quarter ellipse, the last one at the full height.
  // With `more`, each is moved out by that, square to the dome.
  function domeOver({ d, h }, height, way, more = 0) {
    const rad = (deg) => (deg * Math.PI) / 180;
    const { center, width, height: depth } = d.boundingBox;
    const top = height / Math.sin(rad(DOME.at(-1)));
    return DOME.map((deg) => {
      const [cos, sin] = [Math.cos(rad(deg)), Math.sin(rad(deg))];
      const [out, up] = unit([top * cos, ((width + depth) / 4) * sin]);
      const level = d.scale(cos, center);
      return { d: more ? offsetBy(level, more * out) : level, h: h + way * (top * sin + more * up) };
    });
  }

  // The same for an end that stays flat: its edge moved out by `more` is a quarter circle.
  function rimOver({ d, h }, way, more) {
    return [30, 60, 90].map((deg) => {
      const turn = (deg * Math.PI) / 180;
      return { d: deg < 90 ? offsetBy(d, more * Math.cos(turn)) : d, h: h + way * more * Math.sin(turn) };
    });
  }

  // Whether each hole of a section has its counterpart in all others, and no section is in pieces.
  const sameLoops = (sections) => new Set(sections.map(({ d }) => loops(d).length)).size === 1 && loops(sections[0].d).length > 0;

  // The holes of the sections are matched in the order they are listed. A dome closes them too.
  // With `more`, which is for sections without holes, the loft is larger all round by about that.
  function loftThrough(sections, f, at, domes, more) {
    const all = sections.map(({ d }) => loops(d));
    if (!sameLoops(sections)) {
      const broken = all.findIndex((list) => !list.length);
      if (broken >= 0) throw new Error(`section ${broken + 1} of the loft is not one connected outline: give each separate outline a loft of its own`);
      const counts = all.map((list) => list.length - 1);
      throw new Error(`all sections of a loft need the same number of holes, but these have ${counts.slice(0, -1).join(', ')} and ${counts.at(-1)}: make one loft of the outlines without holes and one of the space inside, and cut the second from the first`);
    }
    const [body, ...holes] = all[0].map((_, k) => loftOutlines(sections.map(({ h, poses }, i) => ({ d: new r.Drawing(all[i][k]), h, pose: poses?.[k] })), f, at, k ? undefined : domes, more));
    return holes.reduce((rest, hole) => rest.cut(hole), body);
  }

  // How far each outline of a section is turned, in degrees, and around which point: its own one and those of its holes.
  // Null for a circle, which can be turned any way. Only the points of a `free` one may tell that it is turned.
  const posesOf = (shape, num) => [shape, ...(shape.band ? [shape] : []), ...(shape.holes ?? [])]
    .map(({ kind, angle, c }) => (kind === 'circle' ? null : { turn: num(angle ?? 0), c: (c ?? [0, 0]).map(num), free: kind === 'path' }));

  // The outlines all the same way round, with their lengths, and for each a ring of points at even distances around its middle.
  function traced(sections) {
    const outlines = sections.map(({ d }) => {
      const trace = (curves) => {
        let far = 0;
        const sides = curves.map((curve) => {
          const pts = alongCurve(curve, 4);
          return { curve, spots: pts.map((p, i) => ({ p, far: (far += i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0) })) };
        });
        return { sides, whole: far };
      };
      const { curves } = loops(d)[0];
      const whole = trace(curves);
      const pts = whole.sides.flatMap(({ spots }) => spots.map(({ p }) => p));
      const area = pts.reduce((sum, [x, y], i) => sum + pts.at(i - 1)[0] * y - x * pts.at(i - 1)[1], 0);
      if (area > 0) return whole;
      return trace(curves.toReversed().map((curve) => {
        const back = curve.clone();
        back.reverse();
        return back;
      }));
    });
    // The curve at a place from 0 to 1 along an outline, and its parameter there.
    const spotAt = ({ sides, whole }, place) => {
      const far = place * whole;
      const { curve, spots } = sides.find((side) => far <= side.spots.at(-1).far) ?? sides.at(-1);
      const i = Math.max(1, spots.findIndex((spot) => far <= spot.far));
      const [a, b] = [spots.at(i - 1), spots.at(i)];
      const k = (i - 1 + (far - a.far) / (b.far - a.far)) / (spots.length - 1);
      return { curve, at: curve.firstParameter + (curve.lastParameter - curve.firstParameter) * k };
    };
    const count = 120;
    const rings = outlines.map((outline, i) => {
      const [x, y] = sections[i].d.boundingBox.center;
      return Array.from({ length: count }, (_, j) => {
        const { curve, at } = spotAt(outline, j / count);
        const p = curve.value(at);
        return [p[0] - x, p[1] - y];
      });
    });
    return { outlines, spotAt, rings };
  }

  // The outlines cut into equally many pieces that belong together, in order and all the same way round. Places
  // belong together that are equally far along their outlines, from where these lie best on one another.
  function matched(sections) {
    const { outlines, spotAt, rings } = traced(sections);
    const count = rings[0].length;
    const starts = [0];
    rings.slice(1).forEach((ring, i) => {
      const before = Math.round(starts[i] * count);
      const fit = ring.map((_, by) => ring.reduce((sum, __, j) => {
        const [a, b] = [rings[i][(j + before) % count], ring[(j + by) % count]];
        return sum + a[0] * b[0] + a[1] * b[1];
      }, 0));
      const best = fit.indexOf(Math.max(...fit));
      const [low, top, high] = [-1, 0, 1].map((k) => fit.at((best + k) % count));
      const bend = low - 2 * top + high;
      starts.push((best + (bend ? (low - high) / (2 * bend) : 0)) / count + starts[i] - before / count);
    });
    // Corners that nearly belong together do, so that no slivers come between them.
    const near = 0.01;
    const wrap = (v) => v - Math.floor(v);
    const corners = outlines.flatMap(({ sides, whole }, i) => sides.map(({ spots }) => {
      const own = spots[0].far / whole;
      const place = wrap(own - starts[i]);
      return { i, own, place: place > 1 - near / 2 ? place - 1 : place };
    })).sort((a, b) => a.place - b.place);
    const groups = [];
    for (const corner of corners) {
      const last = groups.at(-1);
      if (last && corner.place - last[0].place < near && last.every(({ i }) => i !== corner.i)) last.push(corner);
      else groups.push([corner]);
    }
    return sections.map(({ h }, i) => {
      const { sides, whole } = outlines[i];
      const cuts = groups.map((group) => group.find((corner) => corner.i === i)?.own
        ?? wrap(starts[i] + group.reduce((sum, { place }) => sum + place, 0) / group.length));
      const pieces = sides.flatMap(({ curve, spots }) => {
        const [from, to] = [spots[0].far / whole, spots.at(-1).far / whole];
        const inside = cuts.filter((cut) => cut > from && cut < to).sort((a, b) => a - b);
        const parts = inside.length ? curve.splitAt(inside.map((cut) => spotAt(outlines[i], cut).at)) : [curve];
        return parts.map((part, k) => ({ part, from: k ? inside[k - 1] : from }));
      });
      const first = pieces.findIndex(({ from }) => from === cuts[0]);
      return { h, d: new r.Drawing(new r.Blueprint([...pieces.slice(first), ...pieces.slice(0, first)].map(({ part }) => part))) };
    });
  }

  // A loft through outlines from matched(), piece to piece.
  function loftPieces(sketches, ruled) {
    const maker = new (r.getOC().BRepOffsetAPI_ThruSections)(true, ruled, 1e-6);
    try {
      maker.CheckCompatibility(false);
      for (const { wire } of sketches) maker.AddWire(wire.wrapped);
      maker.Build();
      return r.cast(maker.Shape());
    } finally {
      maker.delete();
      for (const sketch of sketches) sketch.delete();
    }
  }

  // How far each section is turned and around which point, counted on from one to the next, or null where they do not
  // twist or have corners to go by. OpenCascade cuts smooth outlines without regard to that, and squeezes the loft flat.
  function twistOf(sections, ruled) {
    const all = sections.map(({ d }) => loops(d)[0].curves);
    const flows = (curves) => curves.length < 3 || curves.some(({ geomType }) => geomType !== 'LINE' && geomType !== 'CIRCLE');
    const known = sections.map(({ pose }) => pose).filter(Boolean);
    if (!known.length || sections.some(({ pose }) => pose === undefined) || !all.some(flows) || !all.every(runsOn)) return null;
    const given = known.some(({ turn }) => Math.abs(turn - known[0].turn) > 1e-6);
    if (!given && !known.every(({ free }) => free)) return null;
    const middles = sections.map(({ d }) => d.boundingBox.center);
    const twist = [];
    if (given) {
      sections.forEach(({ pose }, i) => {
        const before = twist.at(-1)?.turn;
        const turn = pose?.turn ?? before ?? known[0].turn;
        const by = (turn - (before ?? turn)) % 360;
        twist.push({ turn: (before ?? turn) + (Math.abs(by) > 180 ? by - 360 * Math.sign(by) : by), c: pose?.c ?? middles[i] });
      });
    } else {
      const rings = traced(sections).rings.map((ring, i) => {
        const c = [0, 1].map((k) => ring.reduce((sum, p) => sum + p[k], 0) / ring.length);
        return { c: c.map((v, k) => v + middles[i][k]), ring: ring.map(([x, y]) => [x - c[0], y - c[1]]) };
      });
      rings.forEach(({ c, ring }, i) => {
        if (!i) return twist.push({ turn: 0, c });
        const from = rings[i - 1].ring;
        // The turn that lays the points best on those before, for each point to begin at.
        const fits = ring.map((_, by) => {
          const [x, y] = from.reduce(([p, q], a, j) => {
            const b = ring[(j + by) % ring.length];
            return [p + a[0] * b[0] + a[1] * b[1], q + a[0] * b[1] - a[1] * b[0]];
          }, [0, 0]);
          return { fit: Math.hypot(x, y), turn: Math.atan2(y, x) * (180 / Math.PI) };
        });
        const best = Math.max(...fits.map(({ fit }) => fit));
        const { turn } = fits.filter(({ fit }) => fit > best * 0.999).reduce((a, b) => (Math.abs(b.turn) < Math.abs(a.turn) ? b : a));
        const alike = best / Math.sqrt([from, ring].map((list) => list.reduce((sum, [x, y]) => sum + x * x + y * y, 0)).reduce((a, b) => a * b));
        return twist.push({ turn: twist[i - 1].turn + (alike > 0.98 ? turn : 0), c });
      });
    }
    const steps = twist.slice(1).map(({ turn }, i) => Math.abs(turn - twist[i].turn));
    // Straight from point to point there is nothing left in the middle of half a turn.
    return Math.max(...steps) > (given ? 1e-6 : 1) && !(ruled && Math.max(...steps) > 90 + 1e-6) ? twist : null;
  }

  // The sections of a loft that twists as twistOf() tells, cut into pieces that belong together: matched as they are
  // before they are turned. `caps` tells how many at the start and end are for its domes. Smooth sides get sections in
  // between, as from one to the next they run nearly straight and so too close to the middle.
  function twisted(sections, twist, caps, ruled) {
    const level = matched(sections.map(({ d, h }, i) => ({ h, d: d.rotate(-twist[i].turn, twist[i].c) })));
    const [from, to] = [caps[0], sections.length - 1 - caps[1]];
    const stops = level.flatMap(({ h }, i) => {
      if (ruled || i < from || i >= to) return [{ h, i }];
      const by = Math.abs(twist[i + 1].turn - twist[i].turn);
      const parts = Math.max(Math.ceil(by / 30 - 1e-6), to - from === 1 && by > 1e-6 ? 2 : 1);
      return Array.from({ length: parts }, (_, k) => (k ? { h: h + ((level[i + 1].h - h) * k) / parts, i, v: k / parts } : { h, i }));
    });
    const lists = (all) => [all.slice(0, caps[0]), all.slice(caps[0], all.length - caps[1]), all.slice(all.length - caps[1])];
    if (stops.length === level.length) return lists(level.map(({ d, h }, i) => ({ h, d: d.rotate(twist[i].turn, twist[i].c) })));
    // All go through equally many points then, at the same places along their curves.
    const outlines = level.map(({ d }) => loops(d)[0].curves);
    const heights = level.map(({ h }) => h).slice(from, to + 1);
    // How much of each section is in one at `h` after section i: it follows the curve through those next to it.
    const sharesAt = ({ h, i, v }) => {
      const near = (k) => {
        const first = Math.max(0, k - 1);
        const shares = mixAt(heights.slice(first, k + 2), h);
        return heights.map((_, j) => shares[j - first] ?? 0);
      };
      const [a, b] = [near(i - from), near(i - from + 1)];
      return a.map((share, j) => share * (1 - v) + b[j] * v);
    };
    const drawn = (steps) => {
      const rings = outlines.map((curves) => curves.flatMap((curve) => {
        const [start, end] = [curve.firstParameter, curve.lastParameter];
        return Array.from({ length: steps }, (_, k) => curve.value(start + ((end - start) * k) / steps));
      }));
      const all = rings.map((ring) => knotsOf([...ring, ring[0]]));
      const knots = all[0].map((_, k) => all.reduce((sum, t) => sum + t[k] / t.at(-1), 0));
      const through = (ring) => smoothCurve([...ring, ring[0]], undefined, true, knots);
      const off = Math.max(...rings.map((ring, i) => {
        const curve = through(ring);
        return Math.max(...ring.map((_, k) => {
          const side = outlines[i][Math.floor(k / steps)];
          const p = side.value(side.firstParameter + ((side.lastParameter - side.firstParameter) * ((k % steps) + 0.5)) / steps);
          const [a, b] = [0.45, 0.55].map((x) => curve.value(knots[k] + (knots[k + 1] - knots[k]) * x));
          return Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / Math.hypot(b[0] - a[0], b[1] - a[1]);
        }));
      }));
      return { rings, knots, through, off };
    };
    let made = drawn(16);
    for (let steps = 32; made.off > 2e-3 && steps <= 128; steps *= 2) made = drawn(steps);
    const { rings, knots, through } = made;
    const half = knots[rings[0].length / 2];
    return lists(stops.map((stop) => {
      const shares = stop.v ? [...Array(from).fill(0), ...sharesAt(stop)] : level.map((_, j) => (j === stop.i ? 1 : 0));
      const mix = (of) => shares.reduce((sum, share, j) => (share ? sum + share * of(j) : sum), 0);
      const turn = mix((j) => twist[j].turn);
      const c = [0, 1].map((k) => mix((j) => twist[j].c[k]));
      const curve = through(rings[0].map((_, n) => [0, 1].map((k) => mix((j) => rings[j][n][k]))));
      // In two halves, as OpenCascade cannot cut through a face that closes on itself smoothly.
      return { h: stop.h, d: new r.Drawing(new r.Blueprint(curve.splitAt([half]))).rotate(turn, c) };
    }));
  }

  // About the volume of a loft, from its sections and the way from each to the next.
  function loftedVolume(sections) {
    const areas = sections.map(({ d }) => {
      const pts = loops(d)[0].curves.flatMap((curve) => alongCurve(curve, 1).slice(1));
      const turned = pts.reduce((sum, [x, y], i) => sum + pts.at(i - 1)[0] * y - x * pts.at(i - 1)[1], 0);
      return Math.abs(turned) / 2;
    });
    return areas.slice(1).reduce((sum, area, i) => sum + ((area + areas[i]) / 2) * Math.abs(sections[i + 1].h - sections[i].h), 0);
  }

  function loftOutlines(sections, f, at, [start, end] = [0, 0], more = 0) {
    const ax = axisOf(f.axis);
    const { u, n } = SKETCH[ax.letter];
    const sketched = (list) => list.map(({ d, h }) => d.sketchOnPlane(new r.Plane(add(at, ax.dir, h), u, n)));
    const direct = (list, ruled) => {
      const [first, ...rest] = sketched(list);
      return first.loftWith(rest, { ruled });
    };
    const capOn = (section, next, height) => {
      const way = Math.sign(section.h - next.h);
      if (height) return domeOver(section, height, way, more);
      return more ? rimOver(section, way, more) : [];
    };
    const before = capOn(sections[0], sections[1], start).reverse();
    const after = capOn(sections.at(-1), sections.at(-2), end);
    const sides = more ? sections.map(({ d, h }) => ({ d: offsetBy(d, more), h })) : sections;
    const without = (solid, ...levels) => solid.faces.filter((face) => face.geomType !== 'PLANE' || Math.abs(dot(unit(face.normalAt().toTuple()), ax.dir)) < 0.999
      || !levels.some((h) => Math.abs(dot(add(face.center.toTuple(), at, -1), ax.dir) - h) < TOL));
    const build = (loft, below, middle, above) => {
      const [first, last] = [middle[0], middle.at(-1)];
      // Each cap is a surface of its own: one smooth surface through body and caps swings far outside its sections.
      const body = loft(middle, f.ruled !== false);
      if (!below.length && !above.length) return body;
      // The caps meet the body in the very same outline, so sewing the faces does, and is far quicker than a fuse.
      return r.makeSolid([
        ...without(body, ...(below.length ? [first.h] : []), ...(above.length ? [last.h] : [])),
        ...(below.length ? without(loft([...below, first], false), first.h) : []),
        ...(above.length ? without(loft([last, ...above], false), last.h) : []),
      ]);
    };
    const least = loftedVolume(sections) * 0.1;
    const filled = (solid) => {
      if (!(volumeOf(solid) > least)) throw new Error('the loft comes out squeezed flat, with next to no volume: let the heights of its sections go on one way, and turn them less from one to the next or give it more in between');
      return solid;
    };
    const twist = twistOf(sections, f.ruled !== false);
    if (twist) {
      const lists = twisted([...before, ...sides, ...after], [...before.map(() => twist[0]), ...twist, ...after.map(() => twist.at(-1))], [before.length, after.length], f.ruled !== false);
      const solid = filled(build((list, ruled) => (ruled ? loftPieces(sketched(list), true) : smoothLoft(sketched(list), true, true)), ...lists));
      if (sound(solid)) return solid;
    }
    try {
      return filled(build(direct, before, sides, after));
    } catch (err) {
      // OpenCascade cuts outlines with different corners to match, and often fails at it, more so on flat ones.
      const all = matched([...before, ...sides, ...after]);
      const from = before.length;
      const to = from + sides.length;
      const solid = build((list, ruled) => loftPieces(sketched(list), ruled), all.slice(0, from), all.slice(from, to), all.slice(to));
      if (!sound(solid) || !(volumeOf(solid) > least)) throw err;
      return solid;
    }
  }

  // An outline drawn at `o`, extruded along an axis.
  function prism(d, ax, o, depth) {
    const { u, n, sign } = SKETCH[ax.letter];
    return d.sketchOnPlane(new r.Plane(o, u, n)).extrude(depth * ax.sign * sign);
  }

  // A row of spots along a curve: { at, way, u, t, turned }. "u" is the first sketch direction, carried along
  // without twisting, "t" the place along the length from 0 to 1, and "turned" the bends so far in radians.
  // Round a closed curve it can come back turned: that much is shared out over the length.
  function spotsAlong(curve, first, spans, closed) {
    const count = Math.min(600, Math.max(200, spans * 40));
    const letter = ['Z', 'Y', 'X'].reduce((a, b) => (Math.abs(dot(first, AXES[b])) > Math.abs(dot(first, AXES[a])) + 1e-6 ? b : a));
    const axis = AXES[letter].map((v) => (dot(first, AXES[letter]) < 0 ? -v : v));
    let u = turnAlong(SKETCH[letter].u, axis, first);
    let way = first;
    const spots = [];
    for (let i = 0; i <= count; i++) {
      const at = curve.pointAt(i / count).toTuple();
      const next = unit(curve.tangentAt(i / count).toTuple());
      u = turnAlong(u, way, next);
      const last = spots.at(-1);
      const turn = last ? Math.acos(Math.min(1, Math.max(-1, dot(way, next)))) : 0;
      if (turn > Math.PI / 4) throw new Error(`the path bends too tightly near [${at.map((x) => +x.toFixed(1)).join(', ')}]: move its points apart`);
      spots.push({ at, way: next, u, t: last ? last.t + dist(at, last.at) : 0, turned: last ? last.turned + turn : 0 });
      way = next;
    }
    const length = spots.at(-1).t;
    for (const s of spots) s.t /= length;
    if (closed) {
      const [start, end] = [spots[0], spots.at(-1)];
      const twist = Math.atan2(dot(cross(end.u, start.u), end.way), dot(end.u, start.u));
      for (const s of spots) s.u = add(s.u.map((v) => v * Math.cos(twist * s.t)), cross(s.way, s.u), Math.sin(twist * s.t));
      Object.assign(end, { at: start.at, way: start.way, u: start.u });
    }
    return { spots, sign: Math.sign(dot(axis, SKETCH[letter].n)) };
  }

  // Which spots get a section: those nearest to the given places, both ends, and
  // enough in between that the path never turns far from one to the next.
  function sectionSpots(spots, places, closed) {
    const nearest = (value, of) => spots.reduce((best, s, i) => (Math.abs(of(s) - value) < Math.abs(of(spots[best]) - value) ? i : best), 0);
    const given = [...new Set([0, ...places.map((t) => nearest(t, (s) => s.t)), spots.length - 1])].sort((a, b) => a - b);
    const all = new Set(given);
    given.slice(1).forEach((to, i) => {
      const [a, b] = [spots[given[i]], spots[to]];
      const n = Math.ceil((b.turned - a.turned) / SECTION_TURN);
      for (let j = 1; j < n; j++) all.add(nearest(a.turned + ((b.turned - a.turned) * j) / n, (s) => s.turned));
    });
    const chosen = [...all].sort((a, b) => a - b);
    // Beside a much shorter step the smooth surface swings out along a long one, so a long one is halved.
    const long = (i) => {
      const steps = chosen.length - 1;
      if (!closed && (i < 0 || i >= steps)) return Infinity;
      const k = (i + steps) % steps;
      return spots[chosen[k + 1]].t - spots[chosen[k]].t;
    };
    for (let i = 0; spots.at(-1).turned > SECTION_TURN && i < chosen.length - 1;) {
      const beside = Math.min(long(i - 1), long(i + 1));
      if (chosen[i + 1] - chosen[i] > 3 && long(i) > 2.5 * beside) {
        chosen.splice(i + 1, 0, nearest((spots[chosen[i]].t + spots[chosen[i + 1]].t) / 2, (s) => s.t));
        i = closed ? 0 : Math.max(i - 1, 0);
      } else i++;
    }
    return chosen;
  }

  // The points of a sweep's path, without repeats.
  const sweepPath = (f, num) => (f.path ?? []).map((p) => p.map(num)).filter((p, i, all) => !i || dist(p, all[i - 1]) > 1e-6);

  // Whether that path comes back to its start and goes round something on its way.
  const comesBack = (pts) => pts.length > 3 && dist(pts[0], pts.at(-1)) < 1e-6;
  const sweepCurve = (pts) => smoothCurve(pts, undefined, comesBack(pts));

  // Whether two shapes come to the same kind and sizes.
  function sameShape(a, b, num) {
    const [x, y] = [0, 1].map((k) => JSON.stringify(shapeBetween(a, b, k, num), (_, v) => (typeof v === 'number' ? +v.toFixed(6) : v)));
    return x === y;
  }

  // Where a sweep has its sections, square to one smooth curve: each place with its outline `d`, drawn at `at` along `u` and `v`.
  function sweepLayout(f, num, warn) {
    if (f[HALF_ON]?.layout) return f[HALF_ON].layout;
    const pts = sweepPath(f, num);
    if (pts.length < 2) throw new Error('a sweep needs at least 2 different path points');
    const given = f.sections ?? [];
    if (!given.length) throw new Error('a sweep needs at least 1 section');
    const secs = given.map((s) => ({ shape: s.shape, t: given.length === 1 ? 0 : num(s.t) })).sort((a, b) => a.t - b.t);
    if (secs.some(({ t }, i) => !(t >= 0 && t <= 1) || (i && t - secs[i - 1].t < 1e-6))) throw new Error('each section of a sweep needs its own "t" from 0 to 1');
    const closed = comesBack(pts);
    if (closed && !sameShape(secs[0].shape, secs.at(-1).shape, num)) throw new Error('the path of the sweep closes, so its first and last sections must be the same');
    const shapeAt = (t) => {
      const i = secs.findIndex((s) => s.t >= t - 1e-9);
      if (i <= 0) return (secs[i] ?? secs.at(-1)).shape;
      const [a, b] = [secs[i - 1], secs[i]];
      return shapeBetween(a.shape, b.shape, (t - a.t) / (b.t - a.t), num);
    };
    const curve = sweepCurve(pts);
    const { spots, sign } = spotsAlong(curve, unit(add(pts[1], pts[0], -1)), pts.length - 1, closed);
    const chosen = sectionSpots(spots, secs.map((s) => s.t), closed);
    const places = chosen.map((i) => {
      const { at, way, u, t } = spots[i];
      const given = secs.find((s) => Math.abs(s.t - t) < 0.5 / spots.length);
      const n = way.map((v) => v * sign);
      return { at, way, u, n, v: cross(n, u), d: given ? drawShape(given.shape, num, warn) : drawShape(shapeAt(t), num) };
    });
    if (f[HALF_ON]) {
      const side = wayInSections(places, f[HALF_ON].side);
      for (const place of places) Object.assign(place, inHalves(place.d, side));
      f[HALF_ON].layout = { curve, closed, spots, sign, chosen, places, beyond: side };
      return f[HALF_ON].layout;
    }
    return { curve, closed, spots, sign, chosen, places };
  }

  // One closed skin out of the patches over a net, see organic.js. Neighbours share their poles, so sewing only has to find the pairs.
  function skinShell(net) {
    const oc = r.getOC();
    const [knots, times] = [new oc.NCollection_Array1_double(1, 2), new oc.NCollection_Array1_int(1, 2)];
    [0, 1].forEach((v) => {
      knots.SetValue(v + 1, v);
      times.SetValue(v + 1, 4);
    });
    const poles = new oc.NCollection_Array2_gp_Pnt(1, 4, 1, 4);
    const faces = patchesOf(net).map((rows) => {
      rows.forEach((row, i) => row.forEach((p, j) => {
        const pole = new oc.gp_Pnt(...p);
        poles.SetValue(i + 1, j + 1, pole);
        pole.delete();
      }));
      const surface = new oc.Geom_BSplineSurface(poles, knots, knots, times, times, 3, 3, false, false);
      const maker = new oc.BRepBuilderAPI_MakeFace(surface, 1e-6);
      const face = r.cast(maker.Face());
      for (const x of [surface, maker]) x.delete();
      return face;
    });
    for (const x of [knots, times, poles]) x.delete();
    const shell = sew(faces, 1e-5);
    for (const face of faces) face.delete();
    return shell;
  }

  // The forms of a "flow" step as plain numbers. A size that is missing throws in num(), and fields.js names it.
  function formsOf(f, num) {
    const above0 = (v, name, kind) => {
      const got = num(v);
      if (!(got > 0)) throw new Error(`"${name}" of ${kind === 'egg' ? 'an' : 'a'} ${kind} in "forms" must be more than 0`);
      return got;
    };
    const three = (v, name, kind, read = num) => {
      if (isGiven(v) && !(Array.isArray(v) && v.length === 3)) throw new Error(`"${name}" of ${kind === 'egg' ? 'an' : 'a'} ${kind} in "forms" must be [x, y, z]`);
      return isGiven(v) ? v.map((x) => read(x, name, kind)) : num(v);
    };
    return f.forms.map(({ kind, op, mirror, blend, at, r: edge, path, size: widths, d, h, axis }) => {
      if (!['limb', 'egg', 'block', 'drum'].includes(kind)) throw new Error(`${isGiven(kind) ? `"${kind}" is not a kind of form` : 'a form in "forms" has no "kind"'}: use "limb", "egg", "block" or "drum"`);
      const mirrors = [mirror ?? []].flat();
      if (mirrors.some((name) => !Object.hasOwn(AXES, name))) throw new Error('"mirror" of a form must be "X", "Y" or "Z", or a list of them');
      const more = { kind, cut: op === 'cut', mirror: mirrors, ...(isGiven(blend) && { blend: num(blend) }) };
      if (kind === 'limb') {
        const line = path.map((p) => three(p, 'path', kind));
        if (line.length < 2 || line.some((p, i) => i && dist(p, line[i - 1]) < TOL)) throw new Error('the "path" of a limb needs at least 2 points, each in another place than the one before');
        const across = [d].flat().map((one) => (Array.isArray(one) ? one : [one, one]).map((v) => above0(v, 'd', kind)));
        if (!across.length || across.some((pair) => pair.length !== 2)) throw new Error('"d" of a limb must have a diameter or [width, height] for each point');
        return { ...more, path: line, widths: across };
      }
      const middle = three(at ?? [0, 0, 0], 'at', kind);
      const rounded = (least) => (isGiven(edge) ? Math.min(Math.max(num(edge), 0), least) : least / 2);
      if (kind === 'drum') {
        const [rad, high] = [above0(d, 'd', kind) / 2, above0(h, 'h', kind)];
        return { ...more, at: middle, along: axisOf(axis).dir, rad, high, r: rounded(Math.min(rad, high / 2)) };
      }
      const half = three(widths, 'size', kind, above0).map((v) => v / 2);
      return { ...more, at: middle, half, ...(kind === 'block' && { r: rounded(Math.min(...half)) }) };
    });
  }

  // One soft skin over forms that melt into each other, with "wall" hollow and closed all round.
  function flowSolid(f, num) {
    const forms = formsOf(f, num);
    if (forms.every(({ cut }) => cut)) throw new Error('a flow needs at least one form that is not a cut');
    const melted = num(f.melt ?? 0);
    if ([melted, ...forms.map(({ blend }) => blend ?? 0)].some((v) => v < 0)) throw new Error('"melt" and "blend" must not be less than 0');
    const t = isGiven(f.wall) ? num(f.wall) : null;
    if (t !== null && !(t > 0)) throw new Error('"wall" must be more than 0');
    const field = fieldOf(forms, melted);
    const box = boxOfForms(forms, Math.max(melted, ...forms.map(({ blend }) => blend ?? 0)));
    const across = dist(...box);
    const cell = Math.max(isGiven(f.cell) ? num(f.cell) : across / 32, across / 70); // smaller ones make thousands of faces, and each later cut looks at all of them
    const solidsOf = (net) => [...r.iterTopo(skinShell(net).wrapped, 'shell')].map((shell) => solidFrom(r.cast(shell)));
    const skin = skinOf(field, box, cell);
    if (!skin) throw new Error('the forms do not make one closed skin: make the thin ones thicker or let them overlap more');
    const [outer, ...others] = solidsOf(skin);
    if (others.length) throw new Error('the forms do not make one body: let each one overlap the others well');
    if (t === null) return outer;
    const [near, exact] = inside(field, t);
    const space = skinOf(near, box, cell * 0.9, exact);
    if (!space) throw tooThick(t);
    return around(outer, ...solidsOf(space));
  }

  // A thin shell of thickness "t" through rows of points.
  function sheetSolid(f, num) {
    const rows = f.rows.map((row) => row.map((p) => p.map(num)));
    if (rows.length < 2 || rows.some((row) => row.length < 2)) throw new Error('a sheet needs at least 2 rows of at least 2 points');
    const t = num(f.t);
    if (!(t > 0)) throw new Error('sheet thickness must be more than 0');
    const corners = num(f.corners ?? 0);
    if (!(corners >= 0 && corners <= 1)) throw new Error('"corners" must be from 0 to 1');
    const net = sheetNet(rows, t, corners);
    if (!net.around) throw new Error('the sheet runs into itself');
    return solidFrom(skinShell(net));
  }

  // A solid along one smooth curve, with sections that change on the way: those of the layout, or `drawings` in their place.
  function sweepSolid({ curve, closed, spots, sign, chosen, places }, drawings = places.map(({ d }) => d)) {
    const draw = (i) => drawings[i].sketchOnPlane(new r.Plane(places[i].at, places[i].u, places[i].n));
    const sections = places.map(({ at }, i) => {
      const sketch = draw(i);
      if (!sketch.wire) throw new Error('each section of a sweep must be one outline without holes');
      const outline = loops(drawings[i])[0].curves.flatMap((curve) => Array.from({ length: 24 }, (_, j) => curve.value(curve.firstParameter + ((curve.lastParameter - curve.firstParameter) * j) / 24)));
      const face = sketch.face();
      const { area, centerOfMass } = r.measureShapeSurfaceProperties(face);
      const middle = add(centerOfMass, at, -1);
      face.delete();
      return { sketch, outline, area, middle };
    });
    checkBends(spots, chosen, sections, sign);
    const thinnest = Math.min(...sections.map(({ outline }) => Math.min(...[0, 1].map((k) => Math.max(...outline.map((p) => p[k])) - Math.min(...outline.map((p) => p[k])))))) / 2;
    if (meetsItself(curve, thinnest, closed)) throw new Error('the sweep runs into itself: move the points of its path apart or make its sections smaller');
    const solid = closed ? smoothRing(draw, places) : smoothLoft(sections.map((s) => s.sketch));
    if (closed) for (const { sketch } of sections) sketch.delete();
    const full = sweptVolume(spots, chosen, sections);
    if (!sound(solid) || Math.abs(r.measureVolume(solid) - full) > full * 0.25) throw new Error('the sweep is not possible with these sections: make them more alike or move the points of its path apart');
    return solid;
  }

  // One smooth surface through all sketches. With more than cubic curves, which are the
  // default, it can swing far out between two sections and still count as valid.
  // With `matched`, each piece of an outline goes to the same one of the next, however far that has turned.
  function smoothLoft(sketches, solid = true, matched = false) {
    const maker = new (r.getOC().BRepOffsetAPI_ThruSections)(solid, false, 1e-6);
    try {
      maker.SetMaxDegree(3);
      if (matched) maker.CheckCompatibility(false);
      for (const { wire } of sketches) maker.AddWire(wire.wrapped);
      maker.Build();
      return r.cast(maker.Shape());
    } finally {
      maker.delete();
      for (const sketch of sketches) sketch.delete();
    }
  }

  // The same through sketches at places that go round, the last one where the first is. `sketch` draws one
  // anew each time, because OpenCascade fails on a round one that comes twice. It also leaves a kink where
  // a surface closes, so this one runs on past both ends, and one round is cut out of it.
  function smoothRing(sketch, places) {
    const oc = r.getOC();
    const n = places.length - 1;
    const order = Array.from({ length: n + 1 + 2 * PAST }, (_, i) => (i - PAST + n) % n);
    const shell = smoothLoft(order.map(sketch), false);
    const sides = shell.faces.map((face) => ({ surface: oc.BRep_Tool.Surface(face.wrapped), ...face.UVBounds }));
    const along = [0];
    order.slice(1).forEach((to, i) => along.push(along[i] + dist(places[to].at, places[order[i]].at)));
    const [{ surface, uMin, vMin, vMax }] = sides;
    const ahead = (v) => {
      const p = surface.EvalD0(uMin, v);
      const height = dot(add([p.X(), p.Y(), p.Z()], places[0].at, -1), places[0].way);
      p.delete();
      return height;
    };
    // Where the surface goes through the first sketch: somewhere between those beside it.
    const [from, to] = [PAST, PAST + n].map((i) => {
      let [low, high] = [-1, 1].map((k) => vMin + ((vMax - vMin) * (along[i] + along[i + k])) / 2 / along.at(-1));
      for (let j = 0; j < 50; j++) {
        const middle = (low + high) / 2;
        if (ahead(middle) < 0) low = middle;
        else high = middle;
      }
      return low;
    });
    return r.makeSolid(sides.map((side) => {
      side.surface.Segment(side.uMin, side.uMax, from, to, 1e-9, 1e-9);
      joinEnds(side.surface);
      const maker = new oc.BRepBuilderAPI_MakeFace(side.surface, 1e-6);
      const face = r.cast(maker.Face());
      maker.delete();
      return face;
    }));
  }

  // Lets a surface that nearly closes in its second direction do so exactly, both ends running on in the mean of their ways.
  function joinEnds(surface) {
    const end = surface.NbVPoles();
    const degree = surface.VDegree();
    const reach = [surface.VKnot(2) - surface.VKnot(1), surface.VKnot(surface.NbVKnots()) - surface.VKnot(surface.NbVKnots() - 1)].map((h) => h / degree);
    for (let i = 1; i <= surface.NbUPoles(); i++) {
      const [seam, next, before, last] = [1, 2, end - 1, end].map((j) => {
        const p = surface.Pole(i, j);
        return [p.X(), p.Y(), p.Z()];
      });
      const way = between(add(next, seam, -1).map((v) => v / reach[0]), add(last, before, -1).map((v) => v / reach[1]));
      [[2, add(seam, way, reach[0])], [end - 1, add(seam, way, -reach[1])], [end, seam]].forEach(([j, p]) => {
        const pole = new (r.getOC().gp_Pnt)(...p);
        surface.SetPole(i, j, pole);
        pole.delete();
      });
    }
  }

  // About the volume that sections sweep out along a path. One whose middle lies off the path goes a shorter or longer way round a bend.
  function sweptVolume(spots, chosen, sections) {
    return chosen.slice(1).reduce((sum, to, i) => {
      const [a, b] = [spots[chosen[i]], spots[to]];
      const [p, q] = [sections[i], sections[i + 1]];
      let way = 0;
      for (let j = chosen[i] + 1; j <= to; j++) way += dist(spots[j].at, spots[j - 1].at);
      const aside = dot(between(p.middle, q.middle), add(b.way, a.way, -1));
      return sum + ((p.area + q.area + Math.sqrt(p.area * q.area)) / 3) * (way - aside);
    }, 0);
  }

  // Refuses a bend whose centre lies within the section there, where the solid would fold over itself.
  function checkBends(spots, chosen, sections, sign) {
    let next = 0;
    for (let i = 1; i < spots.length; i++) {
      while (next < chosen.length - 1 && chosen[next] < i) next++;
      const [a, b] = [spots[i - 1], spots[i]];
      const turn = add(b.way, a.way, -1);
      const v = cross(b.way.map((x) => x * sign), b.u);
      const inwards = [dot(turn, b.u), dot(turn, v)];
      const step = dist(a.at, b.at);
      const near = i - chosen[next - 1] < chosen[next] - i ? next - 1 : next;
      if (sections[near].outline.some((p) => p[0] * inwards[0] + p[1] * inwards[1] >= step)) {
        throw new Error(`the path bends too tightly for its section near [${b.at.map((x) => +x.toFixed(1)).join(', ')}]: move the points of its path apart or make the section smaller there`);
      }
    }
  }

  // Whether a step's own solid is cut down to a second outline too.
  const trimmedWithin = (f) => Boolean(f.within) && f.type === 'extrude' && (f.op ?? 'add') === 'add';

  function drawWithin(within, num, warn) {
    try {
      const ax = axisOf(within.axis);
      return drawShape(within.shape, num, warn, ax.sign !== SKETCH[ax.letter].sign);
    } catch (err) {
      throw new Error(`its "within" outline cannot be drawn: ${reason(err, { type: 'extrude', within }, 'within')}`);
    }
  }

  // A second outline, extruded so far that it runs right through a solid.
  function rightThrough(solid, outline, { axis, at }, num) {
    const ax = axisOf(axis);
    const { u, n, sign } = SKETCH[ax.letter];
    const k = 'XYZ'.indexOf(ax.letter);
    const [low, high] = solid.boundingBox.bounds;
    const from = points(at, num)[0].map((v, i) => (i === k ? low[k] - 1 : v));
    return outline.sketchOnPlane(new r.Plane(from, u, n)).extrude((high[k] - low[k] + 2) * sign);
  }

  // What of a solid also lies inside a second outline.
  const cutTo = (solid, outline, within, num) => solid.intersect(rightThrough(solid, outline, within, num));

  function keepWithin(solid, within, num, warn) {
    const shared = cutTo(solid, drawWithin(within, num, warn), within, num);
    if (volumeOf(shared) < 1e-6) throw new Error('it leaves nothing: its "within" outline does not overlap its own outline');
    return shared;
  }

  // One solid per position. `box` gives the outer box of the body so far, or for a text with "wrap" what roundsOf() does.
  function tools(f, num, box, warn, early = EARLY) {
    checkTexts(f, warn);
    const said = new Set();
    const warnOnce = (text) => { // an outline is drawn again at each position
      if (!said.has(text)) warn?.(text);
      said.add(text);
    };
    if (f.type === 'tube') {
      const spots = points(f.at, num);
      const solid = tubeSolid(f, num, warn); // made once, so its warnings come once
      return f.at === undefined ? [solid] : spots.map((at) => solid.clone().translate(at));
    }
    if (f.type === 'sweep') {
      const layout = sweepLayout(f, num, warnOnce);
      const solid = f[HALF_ON] ? sweptHalf(layout) : sweepSolid(layout);
      return points(f.at, num).map((at) => solid.clone().translate(at));
    }
    if (f.type === 'flow') {
      const solid = flowSolid(f, num);
      return points(f.at, num).map((at) => solid.clone().translate(at));
    }
    if (f.type === 'spring' && isGiven(f.angle) && !isGiven(f.legs)) warn('"angle" was left out: it only works on a spring with "legs"');
    if (f.type === 'thread' && isGiven(f.gap)) warn('"gap" was left out: it only works on a thread with "op":"cut"');
    if (f.type === 'bought' && isGiven(f.gap) && f.op !== 'cut') warn('"gap" was left out: it only works on a bought part with "op":"cut"');
    if (f.type === 'bought' && isGiven(f.len) && !hasLength(f.part)) warn('"len" was left out: it only works on a bought screw, rod, profile or linear rail');
    const ax = axisOf(f.axis, f.type === 'hole' ? '-Z' : '+Z');
    const domes = f.type === 'loft' ? domesOf(f, num, warn) : null;
    return points(f.at, num).map((at) => {
      switch (f.type) {
        case 'extrude': {
          const depth = num(f.depth);
          if (!(Math.abs(depth) > 1e-6)) throw new Error('depth must not be 0');
          const o = f.both ? add(at, ax.dir, -depth / 2) : at;
          const solid = wraps(f) ? wrappedText(f, at, num, box) : prism(drawShape(readable(f, at, num, box).shape, num, warnOnce), ax, o, depth);
          return trimmedWithin(f) ? keepWithin(solid, f.within, num, warnOnce) : solid;
        }
        case 'loft': {
          const secs = f.sections ?? [];
          if (secs.length < 2) throw new Error('a loft needs at least 2 sections');
          return loftThrough(secs.map((s) => ({ d: drawShape(s.shape, num, warnOnce), h: num(s.h), poses: posesOf(s.shape, num) })), f, at, domes);
        }
        case 'revolve':
          return spin(turnedProfile(f, num, warnOnce), at, ax.dir, f.angle === undefined ? 360 : num(f.angle));
        case 'cylinder': {
          const a = num(f.d) / 2;
          const h = num(f.h ?? f.depth);
          if (!(a > 0) || !(h > 0)) throw new Error('diameter and height must be more than 0');
          if (f.d2 === undefined) return r.makeCylinder(a, h, at, ax.dir);
          return spin(turnedProfile(f, num), at, ax.dir);
        }
        case 'spring':
          return springSolid(f, at, ax.dir, num);
        case 'thread':
          return threadSolid(f, at, ax.dir, num);
        case 'gear':
          return gearSolid(f, at, ax, num);
        case 'cam':
          return camSolid(f, at, ax, num, warnOnce);
        case 'rack':
          return rackSolid(f, at, ax, num);
        case 'bought':
          return boughtSolid(f, at, ax, num);
        case 'sphere':
          return (f.size === undefined ? r.makeSphere(num(f.d) / 2) : eggSolid(halfWidths(f.size, num))).translate(at);
        case 'sheet':
          return sheetSolid(f, num).translate(at);
        case 'hole':
          return holeTool(f, at, ax.dir, num, () => dist(...box()) + size(at) + 10, early);
        default:
          throw new Error(`unknown type "${f.type}"`);
      }
    });
  }

  function place(list, f, num) {
    const all = copies(list, f, num);
    if (f.type !== 'spring') return distinct(all, f);
    // Two coils are slow to compare, and no two fit in one sleeve.
    const around = once(() => copies(sleeves(f, num), f, num));
    // As a solid: to a compound, a face enclosed in it seems to be away from it.
    all.forEach((s, i) => sleeveOf.set(s, once(() => around()[i].solids[0])));
    if (isGiven(f.to) || isGiven(f.legs)) linkSprings(all, f, num);
    return distinct(all, f, around);
  }

  // A twin across the plane where the axis of that name is `at`.
  function mirrored(s, axis, at = 0) {
    const { letter } = axisOf(axis);
    return s.clone().mirror({ X: 'YZ', Y: 'XZ', Z: 'XY' }[letter], AXES[letter].map((v) => v * at));
  }

  // Whether copies over this angle are spread all the way round. Over any other, -360 too, the last one lies at its end.
  const fullCircle = (sweep) => Math.abs(sweep - 360) < 1e-6;

  function copies(list, f, num) {
    let out = list;
    if (f.rot) {
      const ax = axisOf(f.rot.axis);
      const about = f.rot.about?.map(num);
      const own = about ? [] : points(f.at, num); // the solids come in the order of "at"
      out = out.map((s, i) => s.clone().rotate(num(f.rot.deg), about ?? own[i], ax.dir));
    }
    for (const rep of [f.repeat ?? []].flat()) {
      const next = [];
      if (rep.linear) {
        const n = Math.round(num(rep.linear.count));
        const step = rep.linear.step.map(num);
        const from = rep.linear.centered ? -(n - 1) / 2 : 0;
        if (n > 200) throw new Error('too many copies');
        for (const s of out) {
          for (let i = 0; i < n; i++) {
            const by = step.map((v) => v * (from + i));
            const copy = s.clone().translate(by);
            boxFrom.set(copy, () => boxOf(s).map((p) => add(p, by)));
            next.push(copy);
          }
        }
      } else if (rep.circle) {
        const n = Math.round(num(rep.circle.count));
        const ax = axisOf(rep.circle.axis);
        const center = (rep.circle.center ?? [0, 0, 0]).map(num);
        const sweep = num(rep.circle.angle ?? 360);
        const step = fullCircle(sweep) ? sweep / n : sweep / Math.max(n - 1, 1);
        if (n > 200) throw new Error('too many copies');
        for (const s of out) {
          const ring = { dir: ax.dir, center, turned: new WeakMap() };
          for (let i = 0; i < n; i++) {
            const copy = s.clone().rotate(step * i, center, ax.dir);
            ringWith.set(copy, ring);
            ring.turned.set(copy, step * i);
            next.push(copy);
          }
        }
      } else if (rep.mirror) {
        const at = num(rep.at ?? 0);
        const across = AXES[axisOf(rep.mirror).letter];
        for (const s of out) {
          const copy = mirrored(s, rep.mirror, at);
          boxFrom.set(copy, () => {
            const [p, q] = boxOf(s).map((c) => c.map((v, k) => (across[k] ? 2 * at - v : v)));
            return [Math.min, Math.max].map((pick) => p.map((v, k) => pick(v, q[k])));
          });
          next.push(s, copy);
        }
      } else throw new Error('unknown repeat');
      out = next;
    }
    return out;
  }

  // Mirroring something that sits on the mirror plane gives a twin: drop it.
  // `fills` gives the solids to compare when the boxes of two copies match.
  function distinct(list, f, fills = () => list) {
    if (!f.repeat) return list;
    const boxes = list.map((s) => boxOf(s).flat());
    const kept = [];
    list.forEach((_, i) => {
      const twin = (j) => boxes[i].every((v, k) => Math.abs(v - boxes[j][k]) < TOL) && sameSpace(fills()[i], fills()[j]);
      if (!kept.some(twin)) kept.push(i);
    });
    return kept.map((i) => list[i]);
  }

  // Whether two solids with the same box fill the same space, but for a thousandth of it. Cutting them with
  // each other can take tens of seconds, so that is only for what their weight and their skins leave open.
  function sameSpace(a, b) {
    const box = boxOf(a);
    const [ma, mb] = [a, b].map((s) => massOf(s, box));
    const slack = ma.volume * 1e-3;
    if (Math.abs(ma.volume - mb.volume) >= slack) return false;
    if (leastApart(ma, mb, box) > slack * 2) return false;
    return sameSkin(a, b, slack) ?? r.measureVolume(a.intersect(b)) > ma.volume - slack;
  }

  // The volume of a solid, its middle, and how hard it is to turn about lines through the middle of the box.
  function massOf(solid, [low, high]) {
    const oc = r.getOC();
    const mass = r.measureShapeVolumeProperties(solid);
    const middle = new oc.gp_Pnt(...between(low, high));
    const turning = TURNS.map((way) => {
      const dir = new oc.gp_Dir(...way);
      const line = new oc.gp_Ax1(middle, dir);
      const found = mass.wrapped.MomentOfInertia(line);
      for (const used of [line, dir]) used.delete();
      return found;
    });
    const found = { volume: mass.volume, center: mass.centerOfMass, turning };
    for (const used of [middle, mass]) used.delete();
    return found;
  }

  // How much of one solid at least lies outside the other, when both are as large and lie in the box: moving a bit
  // of it from end to end shifts the middle by no more than the box is long, and the turning likewise.
  function leastApart(a, b, [low, high]) {
    const shifts = a.center.map((v, k) => (a.volume * Math.abs(v - b.center[k])) / (high[k] - low[k]));
    const turns = a.turning.map((v, i) => Math.abs(v - b.turning[i]) / (dist(low, high) / 2) ** 2);
    return Math.max(...shifts, ...turns);
  }

  // Whether the skin of one solid lies on that of another as large, looked at in points spread over its area and one
  // or more on every face. A distance counts by the area it stands for, as that makes the volume between the skins: two
  // roundings of a tiny corner differ by a little. Null when that does not tell. Skins and not solids, as a point
  // inside is no distance away.
  function sameSkin(a, b, slack) {
    const [low, high] = boxOf(a);
    const faces = a.faces;
    if (faces.length > MOST_FACES) return null;
    const skin = b.faces.map((face) => ({ face, box: looseBox(face) }));
    const meshes = faces.map((face) => trianglesOf(face, dist(low, high) / 200));
    if (meshes.some((m) => !m.length)) return null;
    const areaOf = ([p, q, s]) => size(cross(add(q, p, -1), add(s, p, -1))) / 2;
    const area = meshes.flat().reduce((sum, t) => sum + areaOf(t), 0);
    const enough = slack / area / 10;
    // Measured to the faces whose boxes are nearest first, until no other can be nearer or it hardly matters.
    const away = (p) => {
      const near = skin.map(({ face, box: [from, to] }) => ({ face, least: size(p.map((v, k) => Math.max(from[k] - v, v - to[k], 0))) })).sort((x, y) => x.least - y.least);
      const spot = r.makeVertex(p);
      let found = Infinity;
      for (const { face, least } of near) {
        if (found <= enough || least >= found) break;
        found = Math.min(found, r.measureDistanceBetween(spot, face));
      }
      spot.delete();
      return found;
    };
    try {
      let [passed, taken, sum] = [0, 0, 0];
      for (const t of meshes.flat()) {
        passed += areaOf(t);
        for (; taken < SPOTS && passed >= ((taken + 0.5) * area) / SPOTS; taken++) {
          sum += away(t[taken % 3]); // a corner, as only those lie on the face itself
        }
        // What lies between the skins is on both sides, so about twice what one solid has outside the other.
        if ((sum * area) / SPOTS > slack * 20) return false;
      }
      if ((sum * area) / SPOTS > slack) return null;
      const gaps = meshes.reduce((all, m) => all + m.reduce((n, t) => n + areaOf(t), 0) * Math.max(...m[Math.floor(m.length / 2)].map(away)), 0);
      return gaps <= slack || null;
    } catch {
      return null; // it cannot be measured
    }
  }

  // Tells whether a point lies on one of these faces, or `off` from it. Boxes are compared first, as measuring takes longer.
  function onFaces(faces, off = 0.01) {
    const side = faces.map((face) => ({ face, box: looseBox(face) }));
    return (p) => {
      const around = [p.map((v) => v - off), p.map((v) => v + off)];
      const vertex = once(() => r.makeVertex(p));
      return side.some(({ face, box }) => overlap(box, around) && r.measureDistanceBetween(vertex(), face) < off);
    };
  }

  const overlap = (a, b) => [0, 1, 2].every((k) => a[0][k] < b[1][k] + TOL && b[0][k] < a[1][k] + TOL);

  function apart(list) {
    const boxes = list.map(boxOf);
    return boxes.every((a, i) => boxes.slice(i + 1).every((b) => !overlap(a, b)));
  }

  const allTouch = new WeakSet(); // the lists of copies that each cut the same out of a round body, see cutRing()

  // Says how many copies of a cut do not touch the body. Boxes are compared first;
  // only a short row is also measured, as that takes longer. `box` gives the exact box
  // of the body, which is slow to find when its edges are rounded. Gives null when all touch.
  function findMisses(body, box, list, f) {
    if (allTouch.has(list)) return null;
    const loose = looseBox(body);
    const solids = once(() => body.solids);
    const misses = list.filter((s) => {
      const own = boxOf(s);
      if (!overlap(loose, own)) return true;
      if (list.length > MANY) return !overlap(box(), own);
      try {
        // Solid by solid: measured to a compound, a copy enclosed in it seems to be away from it.
        return !solids().some((b) => s.solids.some((t) => r.measureDistanceBetween(b, t) < TOL));
      } catch {
        return !overlap(box(), own); // it cannot be measured, and the cut itself is fine
      }
    });
    if (!misses.length) return null;
    const whole = box();
    const [low, high] = misses[0].boundingBox.bounds;
    const center = between(low, high).map((v, k) => {
      // A stepped through hole is far longer than the part: take the middle of what lies beside the part.
      const [a, b] = [Math.max(low[k], whole[0][k]), Math.min(high[k], whole[1][k])];
      return +(f.type === 'hole' && (f.cbore || f.csink) && a < b ? (a + b) / 2 : v).toFixed(2);
    });
    return `${misses.length} of ${list.length} copies do not touch the part, the first one with its centre at [${center.join(', ')}]`;
  }

  // Around what the solids of a step are spread evenly, all the way round, or null: then what they
  // cover looks the same after each turn of 360 / n degrees.
  function ringOf(f, num) {
    const reps = [f.repeat ?? []].flat();
    const last = reps.findLastIndex((rep) => rep.circle);
    if (last < 0) return null;
    const { count, axis, center = [0, 0, 0], angle = 360 } = reps[last].circle;
    const n = Math.round(num(count));
    const all = reps.reduce((sum, { linear, circle }) => sum * Math.round(num((linear ?? circle)?.count ?? 1)), 1);
    if (!(n >= RING || (n >= 3 && all >= ROWS)) || !fullCircle(num(angle))) return null;
    const { dir } = axisOf(axis);
    // Whole rings in a row along their axis are as even all the way round as one.
    const along = ({ linear }) => linear && size(cross(linear.step.map(num), dir)) < 1e-9;
    return reps.slice(last + 1).every(along) ? { n, dir, center: center.map(num) } : null;
  }

  // Whether a body is round and has faces that are slow to cut: a cut through flat and straight ones is quick anyway.
  const slowAndRound = (body, ring) => body.faces.some((face) => !['PLANE', 'CYLINDRE'].includes(face.geomType)) && sameAllRound(body, ring);

  const FEW_SPOTS = [[0.13, 0.21], [0.38, 0.83], [0.59, 0.47], [0.91, 0.66]];
  const MANY_SPOTS = Array.from({ length: 96 }, (_, i) => [((i % 16) + 0.37) / 16, (Math.floor(i / 16) + 0.41) / 6]);

  // Whether a body is the same all round an axis: nowhere does a face look sideways, seen from there.
  // A few points tell for these kinds of face, taken unevenly so that they don't all lie on a mirror plane.
  // With `splines` a free surface may be round too, as a rounded rim is, and is looked at in many more places.
  function sameAllRound(body, { dir, center }, splines = false) {
    if (body.solids.length !== 1) return false;
    if (!body.faces.every((face) => ['PLANE', 'CYLINDRE', 'CONE', 'SPHERE', 'TORUS', 'REVOLUTION_SURFACE'].includes(face.geomType) || (splines && face.geomType === 'BSPLINE_SURFACE'))) return false;
    try {
      return body.faces.every((face) => (face.geomType === 'BSPLINE_SURFACE' ? MANY_SPOTS : FEW_SPOTS).every(([u, v]) => {
        const on = face.pointOnSurface(u, v);
        const aside = cross(dir, add(on.toTuple(), center, -1));
        return Math.abs(dot(unit(face.normalAt(on).toTuple()), aside)) < 1e-5 * Math.max(1, size(aside));
      }));
    } catch {
      return false; // it cannot be read, and the usual way needs none of this
    }
  }

  // The wedge between two half planes that go out from an axis these ways, `reach` far from its center.
  function wedgeOf(ends, { dir, center }, reach) {
    const base = add(center, dir, -reach);
    const far = reach / Math.sqrt((1 + dot(...ends)) / 2);
    return r.basicFaceExtrusion(r.makePolygon([base, ...ends.map((way) => add(base, way, far))]), new r.Vector(dir.map((x) => x * reach * 2)));
  }

  // Cuts a ring of copies out of a round body: one sector is cut, and its skin repeated all the way round.
  // Each cut face is slow to find on a rounded one, so this is far quicker. Null when it does not give one good solid.
  function cutRing(body, list, ring) {
    if (!slowAndRound(body, ring)) return null;
    const { n, dir, center } = ring;
    const before = volumeOf(body);
    const off = (a, b) => Math.abs(a - b) > before * 1e-5;
    const [low, high] = looseBox(body);
    const reach = dist(low, high) + dist(between(low, high), center) + 1;
    const [low1, high1] = list[0].boundingBox.bounds;
    const out = add(between(low1, high1), center, -1);
    const flat = add(out, dir, -dot(out, dir));
    const u = size(flat) > TOL ? unit(flat) : unit(cross(dir, Math.abs(dir[0]) < 0.9 ? AXES.X : AXES.Y));
    const w = cross(dir, u);
    const half = Math.PI / n;
    // Between two copies first. Where copies run into each other that is a corner, so elsewhere next.
    const sector = (shift) => () => {
      const ends = [shift - half, shift + half].map((a) => add(u.map((x) => x * Math.cos(a)), w, Math.sin(a)));
      const part = body.intersect(wedgeOf(ends, { dir, center }, reach));
      if (off(volumeOf(part) * n, before)) return null;
      const box = looseBox(part);
      const near = list.filter((s) => overlap(box, looseBox(s)));
      const { out: cut } = allAtOnce(part, near, 'cut');
      if (cut.solids.length !== 1 || volumeOf(part) - volumeOf(cut) < before * 1e-7 || !cutsWell(part, near, cut)) return null;
      const sides = ends.map((way) => cross(dir, way));
      const isSide = (face) => face.geomType === 'PLANE' && sides.some((side) => face.edges.every((e) => (
        [0, 0.5, 1].every((t) => Math.abs(dot(add(e.pointAt(t).toTuple(), center, -1), side)) < 1e-5))));
      const skin = cut.faces.filter((face) => !isSide(face));
      const turned = (shapes, count, by) => Array.from({ length: count }, (_, i) => shapes.map((s) => s.clone().rotate(by * i, center, dir))).flat();
      // A few sectors are joined first and those pieces then, as far fewer edges have to be matched that way.
      const some = Array.from({ length: Math.floor(Math.sqrt(n)) }, (_, i) => i + 1).findLast((k) => n % k === 0);
      const piece = some > 1 ? [sew(turned(skin, some, 360 / n)).simplify()] : skin;
      const sewn = solidFrom(sew(turned(piece, n / some, (360 / n) * some)));
      if (sewn.solids.length !== 1 || off(volumeOf(sewn), volumeOf(cut) * n)) return null;
      const whole = withHolesInPlace(sewn.simplify());
      // Large faces with many holes are measured less exactly, and firstGood() sees to it that none is open.
      return whole.solids.length === 1 && Math.abs(volumeOf(whole) - volumeOf(sewn)) < before * 1e-4 ? whole : null;
    };
    const whole = firstGood([sector(0), sector(half * 0.6)], (out) => out && staysWithin(body, out) && sound(out));
    if (whole && list.length === n) allTouch.add(list); // one of them cut, so each did
    return whole;
  }

  // A round face made whole from its sectors can have the outline of a hole a full turn away from the others on its
  // surface. It is in the same place, but the face does not count as sound until all are in the same turn.
  function withHolesInPlace(solid) {
    const tooWide = (face) => {
      if (face.geomType === 'PLANE') return false;
      const { uMin, uMax } = face.UVBounds;
      return uMax - uMin > 2 * Math.PI + 1e-6;
    };
    const faces = solid.faces;
    const wide = faces.map(tooWide);
    if (!wide.includes(true)) return solid;
    return solidFrom(sew(faces.map((face, i) => (wide[i] ? withWiresInOrder(face) : face))));
  }

  // A face with its outline and those of its holes each going the right way round.
  function withWiresInOrder(face) {
    const fixer = new (r.getOC().ShapeFix_Face)(face.wrapped);
    try {
      fixer.FixOrientation();
      return r.cast(fixer.Face());
    } finally {
      fixer.delete();
    }
  }

  // How the copies of a step are turned around an axis, or null. Before that come any copies, and after it only ones that
  // are moved along the axis, `after` for each: then the first copies, turned, give all the others too. `count` is how many there are.
  function copyTurnsOf(f, num) {
    const reps = [f.repeat ?? []].flat();
    const at = reps.findIndex((rep) => rep.circle);
    if (at < 0) return null;
    const { circle } = reps[at];
    const { dir } = axisOf(circle.axis);
    const rest = reps.slice(at + 1);
    const along = ({ linear }) => linear && size(cross(linear.step.map(num), dir)) < 1e-9;
    if (!rest.every(along)) return null;
    const countOf = (rep) => Math.round(num((rep.circle ?? rep.linear)?.count ?? 2)); // a mirror gives two
    const n = countOf(reps[at]);
    const sweep = num(circle.angle ?? 360);
    const total = reps.reduce((all, rep) => all * countOf(rep), 1);
    if (n < 2 || total <= MANY) return null;
    return {
      n, dir, center: (circle.center ?? [0, 0, 0]).map(num), step: fullCircle(sweep) ? sweep / n : sweep / (n - 1),
      after: rest.reduce((all, rep) => all * countOf(rep), 1), count: total * points(f.at, num).length,
    };
  }

  // Cuts rows of holes through the straight walls and flat ends of a round body: the holes that are turned into all the others
  // are cut, and then their walls repeated, with their outlines drawn on the faces they go through. So no face gets a seam.
  // Null when holes meet each other, a rim or anything else, or it does not give one good solid.
  function cutTurned(body, list, { n, dir, center, step, after, count }) {
    if (list.length !== count) return null; // twins were left out, so it is not known which is which
    if (!sameAllRound(body, { dir, center })) return null;
    const first = list.filter((_, i) => Math.floor(i / after) % n === 0);
    // The line where a round wall closes must not run through a hole. As the body is round, that line can be turned to
    // the middle of the widest gap between the holes.
    const u = cross(dir, AXES[dir[0] ? 'Y' : 'X']);
    const angleOf = (p) => (Math.atan2(dot(add(p, center, -1), cross(dir, u)), dot(add(p, center, -1), u)) * 180) / Math.PI;
    const spots = first.map((s) => ((angleOf(between(...looseBox(s))) % step) + step) % step).sort((a, b) => a - b);
    const gaps = spots.map((spot, i) => ({ spot, wide: (spots[i + 1] ?? spots[0] + step) - spot }));
    const { spot, wide } = gaps.reduce((a, b) => (b.wide > a.wide + TOL ? b : a));
    const seam = body.edges.find((e) => e.geomType === 'LINE' && size(cross(e.tangentAt(0.5).toTuple(), dir)) < 1e-6);
    const blank = body.clone().rotate(spot + wide / 2 - (seam ? angleOf(seam.pointAt(0.5).toTuple()) : 0), center, dir);
    const { out: cut } = allAtOnce(blank, first, 'cut');
    const before = volumeOf(body);
    const taken = before - volumeOf(cut);
    const whole = taken > before * 1e-7 && repeatHoles(blank, cut, { n, dir, center, step });
    // The volume of a few small holes in a large wall is only measured to a few percent.
    const isGood = whole && Math.abs(before - volumeOf(whole) - taken * n) < taken * n * 0.05 && staysWithin(body, whole) && sound(whole);
    return isGood ? whole : null;
  }

  // The solid `cut`, made from `blank`, with its new holes also at each further turn, or null.
  function repeatHoles(blank, cut, { n, dir, center, step }) {
    const oc = r.getOC();
    const old = sameIn(blank.edges);
    const isOld = (shape) => shape.edges.some(old);
    const kept = sameIn(cut.edges);
    if (cut.solids.length !== 1 || !blank.edges.every(kept)) return null; // a hole crosses a rim
    const { true: faces = [], false: walls = [] } = Object.groupBy(cut.faces, isOld);
    const outlines = new Map(faces.map((face) => [face, face.wires.filter((wire) => !isOld(wire))]));
    const holed = faces.filter((face) => outlines.get(face).length);
    if (!holed.length || !holed.every((face) => ['PLANE', 'CYLINDRE'].includes(face.geomType))) return null;
    if (!turnsApart(walls, { n, dir, center, step })) return null;

    const builder = new oc.TopoDS_Builder();
    const places = Array.from({ length: n - 1 }, (_, i) => turnTo(step * (i + 1), center, dir));
    try {
      const drawn = holed.map((face) => {
        const copy = r.cast(face.wrapped.EmptyCopied());
        for (const wire of face.wires) builder.Add(copy.wrapped, wire.wrapped);
        for (const place of places) {
          for (const wire of outlines.get(face)) {
            const moved = r.cast(wire.wrapped.Moved(place)).wrapped;
            const fixer = new oc.ShapeFix_Wire(moved, face.wrapped, 1e-6);
            fixer.FixEdgeCurves(); // finds where its edges run on this face
            fixer.delete();
            builder.Add(copy.wrapped, moved);
          }
        }
        return copy;
      });
      const shell = new oc.TopoDS_Shell();
      builder.MakeShell(shell);
      for (const face of [...faces.filter((x) => !holed.includes(x)), ...drawn, ...walls]) builder.Add(shell, face.wrapped);
      for (const place of places) for (const wall of walls) builder.Add(shell, wall.wrapped.Moved(place));
      shell.Closed(true);
      const solid = new oc.TopoDS_Solid();
      builder.MakeSolid(solid);
      builder.Add(solid, shell);
      return r.cast(solid);
    } finally {
      for (const x of [builder, ...places]) x.delete();
    }
  }

  function turnTo(deg, center, dir) {
    const oc = r.getOC();
    const [at, way] = [new oc.gp_Pnt(...center), new oc.gp_Dir(...dir)];
    const axis = new oc.gp_Ax1(at, way);
    const turn = new oc.gp_Trsf();
    turn.SetRotation(axis, (deg * Math.PI) / 180);
    const place = new oc.TopLoc_Location(turn);
    for (const x of [at, way, axis, turn]) x.delete();
    return place;
  }

  // Whether the walls of holes stay clear of those of each further turn. Each hole is held to lie between two angles and
  // two heights, which its box gives once it is turned to where that fits it best.
  function turnsApart(walls, { n, dir, center, step }) {
    const holes = [];
    for (const wall of walls) {
      const meets = sameIn(wall.edges);
      const mine = holes.filter((hole) => hole.some((other) => other.edges.some(meets)));
      for (const hole of mine) holes.splice(holes.indexOf(hole), 1);
      holes.push([wall, ...mine.flat()]);
    }
    const k = dir.findIndex((v) => Math.abs(v) > 0.5);
    const [i, j] = [(k + 1) % 3, (k + 2) % 3];
    const spans = holes.map((hole) => {
      const ends = hole.flatMap((wall) => wall.edges.flatMap((e) => [0, 0.5].map((t) => add(e.pointAt(t).toTuple(), center, -1))));
      const angleOf = (p) => (Math.atan2(p[j], p[i]) * 180) / Math.PI;
      const about = angleOf(ends.reduce((sum, p) => add(sum, p)));
      const sides = ends.map((p) => angleOf(p) - about).map((deg) => deg - 360 * Math.round(deg / 360));
      const angle = about + (Math.min(...sides) + Math.max(...sides)) / 2;
      const [low, high] = hole.map((wall) => wall.clone().rotate(-angle * Math.sign(dir[k]), center, dir).boundingBox.bounds).reduce(join);
      const near = low[i] - center[i];
      const half = near > 0 ? (Math.atan2(Math.max(high[j] - center[j], center[j] - low[j]), near) * 180) / Math.PI : 180;
      return { angle: angle * Math.sign(dir[k]), half, low: low[k], high: high[k] };
    });
    const apartBy = (deg) => Math.abs(deg - 360 * Math.round(deg / 360));
    return spans.every((a) => spans.every((b) => a.low > b.high || b.low > a.high
      || Array.from({ length: n - 1 }, (_, t) => a.angle + step * (t + 1) - b.angle).every((deg) => apartBy(deg) > a.half + b.half)));
  }

  // Joins faces and shells whose edges match from end to end, so that no edge has to be split first as replicad does.
  function sew(shapes, slack = 1e-6) {
    const oc = r.getOC();
    const sewing = new oc.BRepBuilderAPI_Sewing(slack, true, true, false, false);
    try {
      for (const s of shapes) sewing.Add(s.wrapped);
      sewing.Perform();
      return r.cast(sewing.SewedShape());
    } finally {
      sewing.delete();
    }
  }

  function solidFrom(shell) {
    const fixer = new (r.getOC().ShapeFix_Solid)();
    try {
      return r.cast(fixer.SolidFromShell(shell.wrapped));
    } finally {
      fixer.delete();
    }
  }

  // Cuts or fuses copies. Each time works through the whole body, so copies that lie apart go in at once.
  // `ring` tells that the copies are spread all the way round, see ringOf(), and `turns` how they are turned, see copyTurnsOf().
  const combine = (body, list, how, ring = null, turns = null) => {
    const lettered = list.length === 1 && wallOf.has(list[0]) && firstGood([() => onWall(body, list[0], how), () => onTurnedWall(body, list[0], how)], Boolean);
    if (lettered) return lettered;
    const flat = firstGood([() => onFlat(body, list, how)], Boolean);
    if (flat) return flat;
    const round = how === 'cut'
      ? (turns && firstGood([() => cutTurned(body, list, turns)], Boolean)) || (ring && cutRing(body, list, ring))
      : joinRidges(body, list);
    if (round) return round;
    const lieApart = list.length > 1 && apart(list);
    const oneByOne = () => list.reduce((acc, t) => acc[how](t), body);
    // makeCompound deletes the solids it is given, and the highlight still needs them.
    const plain = lieApart ? () => body[how](r.makeCompound(list.map((s) => s.clone()))) : oneByOne;
    const atOnce = () => allAtOnce(body, list, how).out;
    // replicad's own fuse and cut work everything out twice, which counts for a text with all its letters.
    if (how !== 'cut' && list.length === 1 && list[0].solids.length > 1) return firstGood([atOnce], isReal) ?? plain();
    if (how !== 'cut' && list.length === 1 && isRod(list[0])) return firstGood([atOnce], (out) => joinsWell(body, list, out)) ?? plain();
    if (how !== 'cut' && (list.length < 2 || lieApart)) return plain();
    if (how !== 'cut') return firstGood([atOnce], (out) => fusesWell(body, list, out)) ?? plain();
    // replicad's own cut works everything out twice, which takes seconds on a freely curved face.
    const isCurved = (shape) => shape.faces.some((face) => !PLAIN.has(face.geomType));
    const curved = isCurved(body);
    if (list.length < 2) return ((curved || isCurved(list[0])) && firstGood([atOnce], (out) => staysWithin(body, out))) || plain();
    if (lieApart) return firstGood(curved ? [atOnce, plain, oneByOne] : [plain, atOnce, oneByOne], (out) => staysWithin(body, out)) ?? plain();
    // One after another, copies that run into each other can leave a stray piece or take
    // too much, without a word from OpenCascade. At once it goes well far more often, and is quicker.
    const fusedFirst = () => body.cut(list.slice(1).reduce((a, t) => a.fuse(t), list[0]));
    return firstGood([atOnce, oneByOne, fusedFirst], (out) => cutsWell(body, list, out)) ?? plain();
  };

  const TURNED = new Set(['CYLINDRE', 'CONE', 'SPHERE', 'TORUS', 'REVOLUTION_SURFACE']); // surfaces that can go round an axis
  const straightTexts = new WeakSet(); // the solids of steps that extrude a text without "wrap"
  // text -> { body, face }: the only face of the body it meets. One with "wrap" also has `sunk`, what of each letter is inside,
  // and one on a flat face `even`, whether all its letters go equally deep.
  const lettering = new WeakMap();

  // Joins the letters of a text with "wrap" to the round wall they stand on, or cuts them into it. Crossing each side of
  // a letter with a curved face all round the body is what takes long, so each letter is only crossed with a small patch
  // of it. Null when they meet anything but the inside of one face, or it does not give one good solid.
  function onWall(body, text, how) {
    if (body.solids.length !== 1) return null;
    const wall = wallOf.get(text);
    const letters = text.solids.map((solid) => ({ solid, box: looseBox(solid) }));
    const met = new Map();
    for (const face of body.faces) {
      const own = looseBox(face);
      const near = letters.filter(({ box }) => overlap(own, box));
      const line = near.length ? lineAround(face, wall) : null;
      if (near.length && !line) return null;
      if (near.some(({ box }) => line.within(box))) met.set(face, line);
    }
    if (met.size !== 1) return null;
    const [[face, line]] = met;
    const rims = face.edges.map(looseBox);
    if (letters.some(({ box }) => rims.some((rim) => overlap(rim, box)))) return null;

    const parts = letters.map(({ solid, box }) => splitAt(line.patch(box), face, solid, wall));
    if (parts.includes(null)) return null;
    const { out, change } = withLetters(body, face, parts, how);
    const want = volumeOf(body) + change;
    if (Math.abs(volumeOf(out) - want) > Math.max(Math.abs(change) * 0.01, volumeOf(body) * 1e-6) || !sound(out)) return null;
    lettering.set(text, { body, face, sunk: parts.map(({ sunk }) => sunk) });
    return out;
  }

  // The body with letters on one of its faces, or cut into it, while all other faces stay as they are. `parts` has what
  // splitAt() or splitFlat() gives. Also tells by how much the volume should `change`, and gives that face as it is `drawn`
  // anew and a shell of all that is `fresh`.
  function withLetters(body, face, parts, how) {
    const oc = r.getOC();
    const builder = new oc.TopoDS_Builder();
    try {
      const drawn = r.cast(face.wrapped.EmptyCopied());
      for (const wire of face.wires) builder.Add(drawn.wrapped, wire.wrapped);
      const added = parts.flatMap(({ outside, sunk, holes, islands, caps = [] }) => {
        for (const hole of holes) builder.Add(drawn.wrapped, hole.wrapped);
        const kept = how === 'cut' ? sunk : outside;
        const other = sameIn([...(how === 'cut' ? outside : sunk).flatMap((piece) => piece.faces), ...caps]);
        const walls = kept.flatMap((piece) => piece.faces).filter((x) => !other(x));
        return [...islands.map((x) => x.wrapped), ...walls.map((x) => (how === 'cut' ? x.wrapped.Reversed() : x.wrapped))];
      });
      const whole = new oc.TopoDS_Solid();
      builder.MakeSolid(whole);
      for (const old of shellsOf(body)) {
        const shell = new oc.TopoDS_Shell();
        builder.MakeShell(shell);
        const faces = old.faces;
        const here = faces.some((x) => x.isSame(face));
        for (const x of faces) builder.Add(shell, x.isSame(face) ? drawn.wrapped : x.wrapped);
        if (here) for (const x of added) builder.Add(shell, x);
        shell.Closed(true);
        builder.Add(whole, shell);
      }
      const fresh = new oc.TopoDS_Shell();
      builder.MakeShell(fresh);
      for (const x of [drawn.wrapped, ...added]) builder.Add(fresh, x);
      const moved = parts.flatMap((part) => (how === 'cut' ? part.sunk : part.outside)).reduce((sum, s) => sum + r.measureVolume(s), 0);
      return { out: r.cast(whole), change: how === 'cut' ? -moved : moved, drawn, fresh: r.cast(fresh) };
    } finally {
      builder.delete();
    }
  }

  // The same for texts without "wrap" of which all letters lie on one flat face, inside its edges. Null when they
  // touch any other face, such as one that a letter reaches over the edge of, or the space inside a thin wall.
  function onFlat(body, list, how) {
    if (!list.length || !list.every((s) => straightTexts.has(s)) || body.solids.length !== 1) return null;
    const faces = eachOf(body, 'face');
    if (faces.length < FEW_FACES && faces.every((face) => PLAIN.has(face.geomType))) return null; // joining the whole is as quick
    const around = list.map(looseBox);
    if (around.some((a, i) => around.slice(i + 1).some((b) => overlap(a, b)))) return null;
    const letters = list.flatMap((text) => text.solids).map((solid) => ({ solid, box: looseBox(solid) }));
    const near = faces.map((face) => {
      const own = looseBox(face);
      return { face, by: letters.filter(({ box }) => overlap(own, box)) };
    }).filter(({ by }) => by.length);
    // Triangles tell far sooner than a distance that a face is clear, above all of a curved one. That one is never measured.
    // The box around a letter will do for that. They are the triangles of a copy, as the face itself is on screen with its own.
    const meshOfCopy = (face) => {
      const copy = r.cast(face.wrapped.EmptyCopied());
      const builder = new (r.getOC().TopoDS_Builder)();
      for (const wire of face.wires) builder.Add(copy.wrapped, wire.wrapped);
      builder.delete();
      return meshed(trianglesOf(copy, OFF));
    };
    const close = near.filter(({ face, by }) => {
      const mesh = once(() => meshOfCopy(face));
      return !by.every((letter) => surfacesApart(letter.block ??= meshed(blockOf(letter.box)), mesh()));
    });
    if (close.some(({ face }) => face.geomType !== 'PLANE')) return null;
    const met = close.length < 2 ? close : close.filter(({ face, by }) => by.some(({ solid }) => r.measureDistanceBetween(solid, face) < TOL));
    if (met.length !== 1) return null;
    const [{ face }] = met;
    const part = splitFlat(face, letters, how);
    if (!part) return null;
    const { out, change, drawn, fresh } = withLetters(body, face, [part], how);
    // The rest of the body is as it was. What is left of the face and what the letters take of it make up the whole face,
    // and each letter is a closed solid but for that, so nothing is open and the volume is known.
    const areaOf = (faces) => faces.reduce((sum, x) => sum + r.measureArea(x), 0);
    const taken = areaOf(part.caps);
    if (Math.abs(areaOf([drawn, ...part.islands]) + taken - areaOf([face])) > taken * 1e-3 || !sound(fresh)) return null;
    volumes.set(out, volumeOf(body) + change);
    for (const text of list) lettering.set(text, { body, face, even: part.even });
    return out;
  }

  // The triangles of a box.
  const blockOf = (box) => [0, 1, 2].flatMap((k) => [0, 1].flatMap((side) => {
    const corner = (i, j) => [0, 1, 2].map((n) => box[n === k ? side : n === (k + 1) % 3 ? i : j][n]);
    const [a, b, c, d] = [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)];
    return side ? [[a, b, c], [a, c, d]] : [[a, c, b], [a, d, c]];
  }));

  // What splitAt() gives, for all letters on a flat face together, and as `caps` the bits of that face under them. They
  // may also end right at the face. `even` tells whether they all go equally far to either side of it.
  function splitFlat(face, letters, how) {
    const oc = r.getOC();
    const surface = oc.BRep_Tool.Surface(face.wrapped);
    const [o, x, y] = [[0, 0], [1, 0], [0, 1]].map(([u, v]) => {
      const p = surface.Value(u, v);
      const at = [p.X(), p.Y(), p.Z()];
      p.delete();
      return at;
    });
    const out = unit(face.normalAt().toTuple());
    const spanOf = (solid) => {
      const heights = eachOf(solid, 'edge').flatMap((edge) => [0, 0.5].map((t) => dot(add(edge.pointAt(t).toTuple(), o, -1), out)));
      return [Math.min(...heights), Math.max(...heights)];
    };
    // One that floats in front of the face, or only touches it from the wrong side, adds or takes nothing. The way for any
    // other step tells of that.
    const counts = ([from, to]) => (how === 'cut' ? from < -TOL : to > TOL);
    if (!letters.every(({ solid }) => counts(spanOf(solid)))) return null;
    const [low, high] = letters.map(({ box }) => box).reduce(join);
    const corners = [low, high].flatMap(([a]) => [low, high].flatMap(([, b]) => [low, high].map(([, , c]) => add([a, b, c], o, -1))));
    const [us, vs] = [x, y].map((to) => corners.map((p) => dot(p, add(to, o, -1))));
    const isReversed = face.wrapped.Orientation() === oc.TopAbs_Orientation.TopAbs_REVERSED;
    const made = new oc.BRepBuilderAPI_MakeFace(surface, Math.min(...us) - 1, Math.max(...us) + 1, Math.min(...vs) - 1, Math.max(...vs) + 1, 1e-6);
    const list = new oc.NCollection_List_TopoDS_Shape();
    const maker = new oc.BRepAlgoAPI_BuilderAlgo();
    try {
      const patch = r.cast(isReversed ? made.Face().Reversed() : made.Face());
      for (const s of [patch, ...letters.map(({ solid }) => solid)]) list.Append(s.wrapped);
      maker.SetNonDestructive(true);
      maker.SetArguments(list);
      maker.SetCheckInverted(false);
      maker.Build();
      if (maker.HasErrors() || !maker.IsDone()) return null;
      const pieces = r.cast(maker.Shape()).solids.map((piece) => {
        const [from, to] = spanOf(piece);
        return { piece, reach: Math.max(to, -from), side: to > TOL === from < -TOL ? null : to > TOL ? 'outside' : 'sunk' };
      });
      const { outside = [], sunk = [], null: unsure } = Object.groupBy(pieces, ({ side }) => side);
      const kept = how === 'cut' ? sunk : outside;
      if (unsure || !kept.length) return null;
      const bits = facesLeft(maker, patch);
      const covered = sameIn(pieces.flatMap(({ piece }) => piece.faces));
      const { true: caps = [], false: rest = [] } = Object.groupBy(bits, covered);
      // Each letter has to stand on the face, and none may only be on the side that does not count.
      if (!kept.every(({ piece }) => piece.faces.some(sameIn(caps))) || !caps.every(sameIn(kept.flatMap(({ piece }) => piece.faces)))) return null;
      const border = rest.filter((bit) => reachesRim(bit, patch));
      if (border.length !== 1) return null;
      const [around] = border;
      const holes = around.clone().innerWires(); // deletes the face it is asked of
      // As the letters touch no other face, each is on this one as a whole or lies in an opening of it.
      if (!holes.length || holes.some((wire) => r.measureDistanceBetween(r.makeVertex(wire.edges[0].startPoint.toTuple()), face) > TOL)) return null;
      const alike = (side) => side.every(({ reach }) => Math.abs(reach - side[0].reach) < TOL);
      return {
        outside: outside.map(({ piece }) => piece),
        sunk: sunk.map(({ piece }) => piece),
        holes,
        islands: rest.filter((bit) => bit !== around),
        caps,
        even: alike(outside) && alike(sunk),
      };
    } finally {
      for (const s of [maker, list, made]) s.delete();
    }
  }

  // The same where a letter lies over the line at which the wall closes: a body that is the same all round is turned
  // first, so that this line comes to lie elsewhere.
  function onTurnedWall(body, text, how) {
    const { center, up } = wallOf.get(text);
        const seams = body.edges.filter((e) => Math.abs(dot(e.tangentAt(0.5).toTuple(), up)) > TOL).map(looseBox);
    if (!text.solids.map(looseBox).some((box) => seams.some((seam) => overlap(seam, box)))) return null;
    if (!sameAllRound(body, { dir: up, center }, true)) return null;
    for (const deg of [180, 90]) {
      const turned = body.clone().rotate(deg, center, up);
      const out = onWall(turned, text, how);
      if (!out) continue;
      const known = lettering.get(text);
      lettering.set(text, { ...known, body, face: body.faces[turned.faces.findIndex((face) => face.isSame(known.face))] });
      return out;
    }
    return null;
  }

  // The line that gives a face when it is turned around the axis of a wall, or null when it is no such face. `within` tells
  // whether that line may come into the ring that a letter with this box is in, and `patch` gives the face around that letter.
  function lineAround(face, { center, up, low, high }) {
    if (!TURNED.has(face.geomType)) return null;
    const oc = r.getOC();
    const surface = oc.BRep_Tool.Surface(face.wrapped);
    const { uMin, uMax, vMin, vMax } = face.UVBounds;
    const [x, y] = [AXES[up[2] ? 'X' : 'Z'], cross(up, AXES[up[2] ? 'X' : 'Z'])];
    const spot = (p) => {
      const out = add(p, center, -1);
      return { far: Math.hypot(dot(out, x), dot(out, y)), angle: Math.atan2(dot(out, y), dot(out, x)), h: dot(out, up) };
    };
    const at = (u, v) => {
      const p = surface.Value(u, v);
      const found = spot([p.X(), p.Y(), p.Z()]);
      p.delete();
      return found;
    };
    const turn = (angle) => angle - 2 * Math.PI * Math.floor(angle / (2 * Math.PI));
    const STEPS = 200;
    const vs = Array.from({ length: STEPS + 1 }, (_, i) => vMin + ((vMax - vMin) * i) / STEPS);
    const line = vs.map((v) => at(uMin, v));
    const first = line.find(({ far }) => far > TOL);
    if (!first) return null;
    const way = Math.sign(Math.sin(at(uMin + 0.1, vs[line.indexOf(first)]).angle - first.angle));
    const isTurned = [0, 71, 133, STEPS].every((i) => [0.7, 2.9].every((u) => {
      const p = at(uMin + u, vs[i]);
      return Math.abs(p.far - line[i].far) < 1e-6 && Math.abs(p.h - line[i].h) < 1e-6
        && (p.far < TOL || Math.abs(Math.sin((p.angle - line[i].angle - way * u) / 2)) < 1e-6);
    }));
    if (!isTurned) return null;
    const heights = (box) => box.map((p) => dot(add(p, center, -1), up)).sort((a, b) => a - b);
    // The bits of the line in reach. Between two of its points it may bend by less than they are apart.
    const bits = (box) => {
      const [bottom, top] = heights(box);
      return line.slice(1).flatMap((b, i) => {
        const a = line[i];
        const slack = Math.hypot(b.far - a.far, b.h - a.h) / 2 + TOL;
        const meets = (one, two, from, to) => Math.min(one, two) - slack < to && Math.max(one, two) + slack > from;
        return meets(a.far, b.far, low, high) && meets(a.h, b.h, bottom, top) ? [i] : [];
      });
    };
    const patch = (box) => {
      const found = bits(box);
      const corners = [0, 1].flatMap((i) => [0, 1].flatMap((j) => [0, 1].map((k) => spot([box[i][0], box[j][1], box[k][2]]))));
      const { angle: middle } = spot(between(...box));
      const half = Math.max(...corners.map(({ angle }) => Math.abs(Math.atan2(Math.sin(angle - middle), Math.cos(angle - middle))))) * 1.1;
      const u = uMin + turn(way * (middle - first.angle));
      if (!found.length || half > 1.5 || u - half < uMin || u + half > uMax) return null;
      const maker = new oc.BRepBuilderAPI_MakeFace(surface, u - half, u + half, vs[Math.max(0, found[0] - 1)], vs[Math.min(STEPS, found.at(-1) + 2)], 1e-6);
      try {
        return r.cast(maker.Face());
      } finally {
        maker.delete();
      }
    };
    return { within: (box) => bits(box).length > 0, patch };
  }

  // A letter split where a patch of a round wall runs through it: what is `outside` the wall and what is `sunk` in it, the
  // `holes` that it makes in the wall, and the `islands` of the wall within the letter, as in an "O". Or null.
  function splitAt(patch, face, letter, { center, up, low, high }) {
    if (!patch) return null;
    const oc = r.getOC();
    const { TopAbs_REVERSED } = oc.TopAbs_Orientation;
    const list = new oc.NCollection_List_TopoDS_Shape();
    const maker = new oc.BRepAlgoAPI_BuilderAlgo();
    try {
      const cover = face.wrapped.Orientation() === TopAbs_REVERSED ? r.cast(patch.wrapped.Reversed()) : patch;
      for (const s of [cover, letter]) list.Append(s.wrapped);
      maker.SetNonDestructive(true);
      maker.SetArguments(list);
      maker.SetCheckInverted(false);
      maker.SetUseOBB(true); // the ends of a letter lie close to the wall and never meet it
      maker.Build();
      if (maker.HasErrors() || !maker.IsDone()) return null;
      const farOf = (p) => size(cross(add(p, center, -1), up));
      const pieces = r.cast(maker.Shape()).solids.map((piece) => {
        const ends = piece.edges.map((edge) => farOf(edge.startPoint.toTuple()));
        const [isOut, isIn] = [high, low].map((far) => ends.some((x) => Math.abs(x - far) < TOL));
        return { piece, side: isOut === isIn ? null : isOut ? 'outside' : 'sunk' };
      });
      const { outside = [], sunk = [], null: unsure } = Object.groupBy(pieces, ({ side }) => side);
      if (unsure || !outside.length || !sunk.length) return null;
      const covered = sameIn(pieces.flatMap(({ piece }) => piece.faces));
      const rest = facesLeft(maker, cover).filter((x) => !covered(x));
      const border = rest.filter((x) => reachesRim(x, cover));
      if (border.length !== 1) return null;
      const [around] = border;
      const holes = around.clone().innerWires(); // deletes the face it is asked of
      if (!holes.length) return null;
      // The letter has to be on the face itself, and not in a hole of it. One that goes all round without a hole has it for sure.
      const { uMin, uMax } = face.UVBounds;
      const isWhole = face.wires.length === 1 && uMax - uMin > 2 * Math.PI - 1e-6;
      if (!isWhole && holes.some((wire) => r.measureDistanceBetween(r.makeVertex(wire.edges[0].startPoint.toTuple()), face) > TOL)) return null;
      // And it has to come out of the body there.
      const out = add(cover.pointOnSurface(0.5, 0.5).toTuple(), center, -1);
      if (!(dot(cover.normalAt().toTuple(), add(out, up, -dot(out, up))) > 0)) return null;
      return {
        outside: outside.map(({ piece }) => piece),
        sunk: sunk.map(({ piece }) => piece),
        holes,
        islands: rest.filter((x) => x !== around),
      };
    } finally {
      for (const x of [maker, list]) x.delete();
    }
  }

  // Whether a bit of a patch has an edge on the outline of that patch.
  const reachesRim = (bit, patch) => bit.edges.some(sameIn(patch.edges));

  // What the first of these ways gives that is good, or null.
  function firstGood(ways, isGood) {
    for (const way of ways) {
      try {
        const out = way();
        if (isGood(out)) return out;
      } catch {
        // the next way may do
      }
    }
    return null;
  }

  // Whether a join lost nothing of the body, added no more than its copies hold, and left a sound body.
  function fusesWell(body, list, out) {
    const before = volumeOf(body);
    const least = Math.max(before * 1e-7, 1e-6);
    const added = volumeOf(out) - before;
    return added > -least && added < list.reduce((sum, s) => sum + volumeOf(s), 0) + least && sound(out);
  }

  // The body with these solids joined to it. OpenCascade can lose a piece of either, or leave two solids lying in each
  // other, and not say so. Then other ways are tried, and when none goes well the step is refused.
  function joinTo(body, list, plain = () => combine(body, list, 'fuse')) {
    let first = null;
    let failure = null;
    try {
      first = plain();
      if (joinsWell(body, list, first)) return first;
    } catch (err) {
      failure = err;
    }
    const [front, ...rest] = list;
    const swapped = (fuzz) => () => allAtOnce(front, [body, ...rest], 'fuse', fuzz).out;
    const out = firstGood([() => allAtOnce(body, list, 'fuse', FUZZ).out, swapped(0), swapped(FUZZ)], (made) => joinsWell(body, list, made) && sound(made));
    if (out) return out;
    throw failure ?? new Error(isReal(first) ? LOST : BROKEN);
  }

  // The solids of a step that has no body to go into yet, as one.
  function joinEach(list) {
    const [first, ...rest] = list;
    return rest.length ? joinTo(first, rest, () => rest.reduce((a, t) => a.fuse(t), first)) : first;
  }

  // Whether a join has all of what went into it, and nothing twice.
  function joinsWell(body, list, out) {
    if (!isReal(out)) return false;
    const all = [body, ...list];
    const covers = (boxFor) => {
      const [low, high] = boxFor(out);
      return all.every((s) => boxFor(s).every((corner, i) => corner.every((v, k) => (i ? v < high[k] + 0.01 : v > low[k] - 0.01))));
    };
    if (!covers(looseBox) && !covers(boxOf)) return false;
    const volume = volumeOf(out);
    const sizes = all.map(volumeOf);
    const most = sizes.reduce((sum, v) => sum + v, 0);
    const off = most * 1e-4; // the volume of a smooth body is not measured more exactly
    if (!(volume > Math.max(...sizes) - off && volume < most + off)) return false;
    // With next to nothing gained, the solids have to lie inside the body. And of a curved one a part can be lost.
    const hidden = volume - sizes[0] < (most - sizes[0]) * 1e-3;
    const isCurved = (s) => eachOf(s, 'face').some((face) => !PLAIN.has(face.geomType));
    const faces = once(() => eachOf(out, 'face').map((face) => ({ face, box: looseBox(face) })));
    const few = Math.ceil((2 * LOOKS) / all.length);
    const kept = sameIn(eachOf(out, 'edge')); // an edge that the join still has needs no look
    if (!all.every((s) => !((hidden && s !== body) || isCurved(s)) || liesIn(s, out, faces, few, kept))) return false;
    const { solids } = out;
    return solids.length <= body.solids.length || !solids.some((a, i) => solids.slice(i + 1).some((b) => runInto(a, b)));
  }

  // Whether the first few edges of a solid lie on or in a body. Its distance to the whole body is slow to measure and
  // can be wrong for a spot inside it, so that is only measured to the faces close by, and the nearest face or the mesh tells the rest.
  const liesIn = (solid, body, faces, few, kept) => eachOf(solid, 'edge').slice(0, few).every((edge) => kept(edge) || [0.2, 0.5, 0.8].every((t) => {
    const p = edge.pointAt(t).toTuple();
    const spot = r.makeVertex(p);
    return faces().some(({ face, box }) => overlap(box, [p, p]) && r.measureDistanceBetween(spot, face) < 0.01)
      || isBehind(p, faces()) || holdsPoint(meshOf(body), p) !== false;
  }));

  // Whether a spot is surely inside a body: then it lies behind each of its faces that meet at the nearest place, and
  // from outside it never lies behind all of them. That is far quicker than a mesh of a whole curved body.
  function isBehind(p, faces) {
    const away = ([low, high]) => size(p.map((v, k) => Math.max(low[k] - v, 0, v - high[k])));
    const spot = r.makeVertex(p);
    const found = [];
    let least = Infinity;
    for (const { face, far } of faces.map((x) => ({ face: x.face, far: away(x.box) })).sort((a, b) => a.far - b.far)) {
      if (far > least + TOL) break;
      const tool = new (r.getOC().BRepExtrema_DistShapeShape)(spot.wrapped, face.wrapped);
      try {
        if (!tool.IsDone()) return false;
        const on = tool.PointOnShape2(1);
        found.push({ face, gap: tool.Value(), on: [on.X(), on.Y(), on.Z()] });
        on.delete();
      } finally {
        tool.delete();
      }
      least = Math.min(least, found.at(-1).gap);
    }
    return least > TOL && found.length > 0 && found.filter(({ gap }) => gap < least + TOL)
      .every(({ face, on }) => dot(unit(face.normalAt(on).toTuple()), unit(add(on, p, -1))) > -1e-4); // 0 in line with a side that starts there
  }

  // Whether two solids lie partly or wholly in each other, and do not just touch.
  function runInto(a, b) {
    const boxes = [a, b].map(looseBox);
    if (!overlap(...boxes)) return false;
    return [[a, b, boxes[1]], [b, a, boxes[0]]].some(([one, other, box]) => {
      const spots = meshOf(one).triangles.map((corners) => [0, 1, 2].map((k) => corners.reduce((sum, p) => sum + p[k], 0) / 3))
        .filter((p) => overlap(box, [p, p]));
      const skin = once(() => r.makeCompound(other.faces));
      const every = Math.ceil(spots.length / SPOTS);
      return spots.some((p, i) => i % every === 0 && holdsPoint(meshOf(other), p) && r.measureDistanceBetween(r.makeVertex(p), skin()) > 2 * OFF);
    });
  }

  // Whether a cut took no more than its tools can, and left a sound body.
  function cutsWell(body, list, out) {
    const before = volumeOf(body);
    const least = Math.max(before * 1e-7, 1e-6);
    const removed = before - volumeOf(out);
    return removed > -least && removed < list.reduce((sum, s) => sum + r.measureVolume(s), 0) + least
      && staysWithin(body, out) && (sound(out) || !sound(body));
  }

  // Whether nothing that a cut left lies outside the body it was made from. The quick boxes come first,
  // and of the pieces it gained only the middles of some edges are measured: a stray one has edges off the body.
  function staysWithin(body, out) {
    const inBox = (a, b) => [0, 1, 2].every((k) => a[0][k] > b[0][k] - TOL && a[1][k] < b[1][k] + TOL);
    if (!inBox(looseBox(out), looseBox(body)) && !inBox(boxOfFaces(out.faces, [0, 1, 2]), boxOf(body))) return false;
    const [was, now] = [body.solids, out.solids];
    if (now.length <= was.length) return true;
    const isOn = spotsOn(was);
    return now.every((piece) => eachOf(piece, 'edge').slice(0, LOOKS).every((edge) => isOn(edge, was)));
  }

  // Gives what tells whether the middle of an edge lies on or in any of `some`, which are among these solids. Measuring to
  // a whole solid is slow, so their own edges, their boxes and the faces close by tell it for most.
  function spotsOn(solids) {
    const known = new Map(solids.map((solid) => [solid, {
      box: looseBox(solid),
      has: sameIn(eachOf(solid, 'edge')),
      sides: once(() => eachOf(solid, 'face').map((face) => ({ face, box: looseBox(face) }))),
    }]));
    return (edge, some) => {
      if (some.some((solid) => known.get(solid).has(edge))) return true;
      const p = edge.pointAt(0.5).toTuple();
      const spot = r.makeVertex(p);
      const isAt = (shape) => r.measureDistanceBetween(spot, shape) < TOL;
      const around = some.filter((solid) => overlap(known.get(solid).box, [p, p]));
      return around.some((solid) => known.get(solid).sides().some(({ face, box }) => overlap(box, [p, p]) && isAt(face))) || around.some(isAt);
    };
  }

  // ---------- rows of steps ----------

  // How a step changes the body when it needs nothing but its own solids for that, or null.
  // Such steps in a row can go in at once, and that costs little more than a single one.
  function howJoined(f) {
    if (isCut(f)) return 'cut';
    // A thread looks for the wall it winds around or is cut into, and what goes around has to know the body too.
    if (f.type === 'thread' || wraps(f)) return null;
    if (['fillet', 'chamfer', 'shell', 'copy', 'spring'].includes(f.type) || (f.blend ?? null) !== null) return null;
    return { add: 'fuse', cut: 'cut' }[f.op ?? 'add'] ?? null;
  }

  // The body after a step is held as { body, row }. While it waits to be made, `body` is null
  // and `row` is { from, how, parts }: the last held body that was made, and what each step since then
  // adds or cuts, as { list, probes, sure, pocket }. `probes` gives the solids that must reach into the
  // body for the cut to count, and `sure` whether each of them is known to, once looked at.
  const held = (body, row = null) => ({ body, row });
  const madeOf = (place, springs) => ({ held: place, springs, get body() { return place.body; } });

  // A spring is kept beside the body of its group and never changes it.
  const isBeside = (f) => f.type === 'spring' && (f.op ?? 'add') === 'add';

  // The steps that make the body. What works on a body may only look at these, as it is kept when the springs change.
  const bodySteps = (chain) => chain.filter((e) => !isBeside(e.f));

  // The entry of a step that was made on this very body when the group had other springs, or null. Only the springs
  // are put right, and `origin` still tells that it is the same step on the same body.
  function besideOthers(key, chain, kept) {
    const before = bodySteps(chain);
    for (const old of kept) {
      const steps = bodySteps(old);
      const entry = steps[before.length];
      if (entry?.key !== key || before.at(-1)?.origin !== steps[before.length - 1]?.origin) continue;
      const had = old[old.indexOf(entry) - 1]?.made.springs.length ?? 0;
      return { ...entry, made: madeOf(entry.made.held, [...(chain.at(-1)?.made.springs ?? []), ...entry.made.springs.slice(had)]) };
    }
    return null;
  }

  // A held body that only a check still asks for. Its steps are known to be good by then.
  function bodyOf(place) {
    if (!place.body) {
      const { from, how, parts } = place.row;
      place.body = rowBody(place.row) ?? parts.reduce((body, { list, pocket }) => {
        const out = combine(body, list, how);
        return pocket ? withoutCores(body, out, list) : out;
      }, from.body);
      place.row = null;
    }
    return place.body;
  }

  // The body with all steps of a row in it, or null when they have to go in one at a time:
  // when that fails, or it is not certain that this gives the same without a word about any step.
  function rowBody({ from, how, parts }) {
    try {
      const all = parts.flatMap(({ list }) => list);
      const lettered = (how === 'cut' || parts.length > 1) && firstGood([() => onFlat(from.body, all, how)], Boolean);
      if (lettered) return lettered;
      if (how === 'fuse') {
        if (parts.length === 1) return joinTo(from.body, all);
        return firstGood([0, FUZZ].map((fuzz) => () => allAtOnce(from.body, all, how, fuzz).out), (out) => joinsWell(from.body, all, out) && sound(out));
      }
      const before = volumeOf(from.body);
      const least = Math.max(before * 1e-7, 1e-6);
      const { out, left } = allAtOnce(from.body, all, how);
      const volume = volumeOf(out);
      const most = all.reduce((sum, s) => sum + r.measureVolume(s), 0) + least;
      const change = before - volume;
      if (!(volume > 1e-6 && change > -least && change < most) || !sound(out)) return null;
      if (!staysWithin(from.body, out)) return null;
      // Only right after a pocket is cut can one tell what that has set loose.
      if (parts.some((part) => part.pocket) && out.solids.length > 1) return null;
      return allReach(from.body, parts, left, least) ? out : null;
    } catch {
      return null;
    }
  }

  // One operation with several tools, which may overlap. `left` has the faces that each tool of a cut leaves on the result.
  // Corners and edges no further than `fuzz` from each other are made one.
  function allAtOnce(body, list, how, fuzz = 0) {
    const oc = r.getOC();
    const [mine, others] = [[body], list].map((shapes) => {
      const out = new oc.NCollection_List_TopoDS_Shape();
      for (const s of shapes) out.Append(s.wrapped);
      return out;
    });
    const maker = new oc[how === 'cut' ? 'BRepAlgoAPI_Cut' : 'BRepAlgoAPI_Fuse']();
    try {
      maker.SetNonDestructive(true); // the solids are lit up later, and may go into another row
      maker.SetArguments(mine);
      maker.SetTools(others);
      if (fuzz) maker.SetFuzzyValue(fuzz);
      // Upright boxes around slanted or bent faces reach far past them, so many pairs that never meet would be crossed.
      maker.SetUseOBB(true);
      maker.Build();
      if (maker.HasErrors() || !maker.IsDone()) throw new Error('the steps cannot be joined at once');
      const left = how === 'cut' ? new Map(list.map((s) => [s, s.faces.flatMap((face) => facesLeft(maker, face))])) : null;
      maker.SimplifyResult(true, true, 1e-3); // as replicad does
      return { out: r.cast(maker.Shape()), left };
    } finally {
      for (const x of [maker, mine, others]) x.delete();
    }
  }

  function facesLeft(maker, face) {
    if (maker.IsDeleted(face.wrapped)) return [];
    const changed = maker.Modified(face.wrapped);
    const out = [];
    for (; changed.Size(); changed.RemoveFirst()) out.push(r.cast(changed.First()));
    changed.delete();
    return out.length ? out : [face];
  }

  // Whether each cut of a row surely takes something from what the ones before it leave. It does when a
  // ball of the volume `least` fits in the cut and in the body, clear of the earlier cuts. Next to
  // a face that the cut leaves on the result is the place to look. A cut of which no copy is found to do so
  // that way is measured. Notes for each part which copies do.
  function allReach(body, parts, left, least) {
    const rad = Math.cbrt((3 * least) / (4 * Math.PI)) * 1.01;
    const skinned = (shape) => shape.solids.map((solid) => ({ solid, box: looseBox(solid), skin: once(() => r.makeCompound(solid.faces)) }));
    const holds = (list, p, vertex) => list.some(({ solid, box, skin }) => overlap(box, [p, p])
      && r.measureDistanceBetween(vertex, solid) < 1e-7 && r.measureDistanceBetween(vertex, skin()) > rad);
    const whole = skinned(body);
    const earlier = [];
    const clear = (p, vertex) => earlier.every(({ solid, box }) => !overlap(box, [p, p].map((q, i) => q.map((v) => v + (i ? rad : -rad))))
      || r.measureDistanceBetween(vertex, solid) > rad);
    const beside = (p, face, probe) => {
      const way = unit(face.normalAt(p).toTuple());
      return [1.5, -1.5].some((k) => {
        const q = add(p, way, k * rad);
        const vertex = r.makeVertex(q);
        return holds(probe, q, vertex) && holds(whole, q, vertex) && clear(q, vertex);
      });
    };
    const reaches = (faces, probe) => faces.some((face) => [[0.5, 0.5], [0.25, 0.5], [0.75, 0.5], [0.5, 0.25], [0.5, 0.75]]
      .some(([u, v]) => beside(face.pointOnSurface(u, v).toTuple(), face, probe)));
    // Those five spots can all lie off a narrow or bent face. The middles of its largest triangles are on it.
    const reachesCloser = (faces, probe) => faces.some((face) => trianglesOf(face, rad / 4)
      .map(([a, b, c]) => ({ area: size(cross(add(b, a, -1), add(c, a, -1))), p: [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3) }))
      .sort((a, b) => b.area - a.area).slice(0, LOOKS).some(({ p }) => beside(p, face, probe)));
    return parts.every((part) => {
      if (!part.sure) {
        const probes = part.probes();
        if (probes.length !== part.list.length) return false;
        // For a long row of copies only the boxes are compared later, so one that reaches is enough.
        const lookAt = (reach) => {
          const found = [];
          for (const [i, s] of part.list.entries()) {
            found.push(reach(left.get(s), probes[i]));
            if (part.list.length > MANY && found[i]) break;
          }
          return found;
        };
        let sure = lookAt((faces, probe) => reaches(faces, skinned(probe)));
        if (!sure.includes(true)) {
          sure = lookAt((faces, probe) => reachesCloser(faces, skinned(probe)) || takesMore(body, probe, earlier, least));
        }
        if (!sure.includes(true)) return false;
        part.sure = sure.length === part.list.length && sure.every(Boolean) ? 'all' : 'some';
      }
      earlier.push(...part.list.flatMap(skinned));
      return true;
    });
  }

  // Whether a cut takes more than the volume `least` from what the `earlier` ones leave of the body. They come off
  // the cut and not off the body, which has far more faces.
  function takesMore(body, probe, earlier, least) {
    const box = looseBox(probe);
    if (!overlap(box, looseBox(body))) return false;
    const near = earlier.filter((e) => overlap(box, e.box)).map(({ solid }) => solid);
    const rest = near.length ? combine(probe, near, 'cut') : probe;
    return r.measureVolume(rest) > least && r.measureVolume(rest.intersect(body)) > least;
  }

  // ---------- edges ----------

  // The faces or edges of a shape, each once. replicad's own lists compare each with all before it, which takes
  // seconds on a body with thousands.
  function eachOf(shape, what) {
    const oc = r.getOC();
    const { TopAbs_SHAPE, [`TopAbs_${what.toUpperCase()}`]: kind } = oc.TopAbs_ShapeEnum;
    const explorer = new oc.TopExp_Explorer(shape.wrapped, kind, TopAbs_SHAPE);
    const met = new Map();
    const out = [];
    for (; explorer.More(); explorer.Next()) {
      const piece = explorer.Current();
      const id = oc.ReplicadShapeHasher.HashCode(piece, r.HASH_CODE_MAX);
      const same = met.get(id) ?? met.set(id, []).get(id);
      if (same.some((x) => x.wrapped.IsSame(piece))) {
        piece.delete();
        continue;
      }
      same.push(r.cast(piece));
      out.push(same.at(-1));
    }
    explorer.delete();
    return out;
  }

  // Which way a face looks at a point on it. A flat one looks the same way everywhere, so it is asked once.
  const flatWays = new WeakMap();
  function wayAt(face, p) {
    if (!flatWays.has(face)) flatWays.set(face, face.geomType === 'PLANE' ? unit(face.normalAt(p).toTuple()) : null);
    return flatWays.get(face) ?? unit(face.normalAt(p).toTuple());
  }

  // Tells whether an edge or face is one of these.
  function sameIn(pieces) {
    const byHash = Map.groupBy(pieces, (piece) => piece.hashCode);
    return (piece) => (byHash.get(piece.hashCode) ?? []).some((x) => x.isSame(piece));
  }

  const leftOut = (pieces, others) => {
    const among = sameIn(others);
    return pieces.filter((piece) => !among(piece));
  };

  // The edges of these faces, each with those of the faces it is on.
  function ownersOf(faces) {
    const owners = [];
    const byHash = new Map();
    const find = (e) => (byHash.get(e.hashCode) ?? []).find((o) => o.edge.isSame(e));
    for (const face of faces) {
      for (const e of face.edges) {
        let o = find(e);
        if (!o) {
          o = { edge: e, faces: [] };
          owners.push(o);
          if (!byHash.has(e.hashCode)) byHash.set(e.hashCode, []);
          byHash.get(e.hashCode).push(o);
        }
        o.faces.push(face);
      }
    }
    return { owners, find };
  }

  // Kept for the body it was asked of last, as a joint is tried at one radius after another on the same body.
  let lastInfo = { body: null, list: null };
  function edgeInfo(body) {
    if (lastInfo.body !== body) lastInfo = { body, list: describe(ownersOf(eachOf(body, 'face')).owners) };
    return [...lastInfo.list];
  }

  // What edgeInfo() gives for a body made from one with these `faces` and `listed` edges. Only what changed is
  // looked at, as a face that is still the same has the same edges.
  function edgeInfoAfter(faces, listed, now) {
    const stays = sameIn(now);
    const { owners, find } = ownersOf(leftOut(now, faces));
    const known = sameIn(leftOut(faces, now).flatMap((face) => face.edges));
    const kept = listed.map((e) => ({ ...e, faces: [...e.faces.filter(stays), ...(find(e.edge)?.faces ?? [])] }));
    return [...kept.filter((e) => e.faces.length), ...describe(owners.filter((o) => !known(o.edge)))];
  }

  function describe(owners) {
    const out = [];
    for (const o of owners) {
      const pts = [0, 0.25, 0.5, 0.75, 1].map((t) => o.edge.pointAt(t).toTuple());
      const mid = pts[2];
      const two = o.faces.filter((f, i) => o.faces.findIndex((g) => g.isSame(f)) === i);
      if (two.length < 2) continue; // seam of a round face
      let smooth = false;
      try {
        const [a, b] = two.map((f) => wayAt(f, mid));
        smooth = dot(a, b) > 0.9998;
      } catch {
        // keep the edge when the normals cannot be read
      }
      if (smooth) continue;
      out.push({ edge: o.edge, faces: two, pts, mid, type: o.edge.geomType });
    }
    return out;
  }

  function circleDiameter(e) {
    if (e.type !== 'CIRCLE') return null;
    const [a, b, c] = [e.pts[0], e.pts[1], e.pts[2]];
    const [ab, bc, ca] = [dist(a, b), dist(b, c), dist(c, a)];
    const area = size(cross(add(b, a, -1), add(c, a, -1))) / 2;
    return area > 1e-9 ? (ab * bc * ca) / (2 * area) : null;
  }

  // How much a face looks along `dir`, from 1 to -1, on average over the whole of it.
  function facing(face, dir) {
    const steps = [0.125, 0.375, 0.625, 0.875];
    const oc = r.getOC();
    const surface = oc.BRep_Tool.Surface(face.wrapped);
    const tools = [new oc.gp_Pnt(), new oc.gp_Vec(), new oc.gp_Vec()];
    const { uMin, uMax, vMin, vMax } = face.UVBounds;
    try {
      // Its normal at a point is slow, as that is looked for on the face first, so it only tells which side is out.
      let out = 0;
      const all = steps.flatMap((u) => steps.map((v) => {
        surface.D1(uMin + (uMax - uMin) * u, vMin + (vMax - vMin) * v, ...tools);
        const [at, along, up] = tools.map((x) => [x.X(), x.Y(), x.Z()]);
        const way = cross(along, up);
        if (!(size(way) > 1e-9)) return dot(unit(face.normalAt(at).toTuple()), dir);
        out ||= Math.sign(dot(way, face.normalAt(at).toTuple()));
        return (out * dot(way, dir)) / size(way);
      }));
      return all.reduce((sum, v) => sum + v, 0) / all.length;
    } finally {
      [surface, ...tools].forEach((x) => x.delete());
    }
  }

  // The edges around the faces that reach `level` and mostly face that way. For a
  // side with a curved top, where no edge lies at the level itself.
  function aroundCurved(all, ax, k, level) {
    const seen = [];
    const top = (face) => {
      let known = seen.find((o) => o.face.isSame(face));
      if (!known) {
        const reach = face.boundingBox.bounds[ax.sign > 0 ? 1 : 0][k];
        known = { face, is: Math.abs(reach - level) < 0.01 && facing(face, ax.dir) > 0.5 };
        seen.push(known);
      }
      return known.is;
    };
    return all.filter((e) => e.faces.some(top));
  }

  function pickEdges(body, all, sel, num) {
    if (sel === undefined || sel === 'all') return all;
    const box = once(() => body.boundingBox.bounds); // slow on a curved body, and only "face" needs it
    const picked = new Set();
    for (const s of [sel].flat()) {
      if (s === 'all' || s.all) {
        all.forEach((e) => picked.add(e));
        continue;
      }
      let hits = all;
      if (s.dir) {
        const d = axisOf(s.dir).dir;
        hits = hits.filter((e) => e.type === 'LINE' && Math.abs(dot(unit(add(e.pts[4], e.pts[0], -1)), d)) > 0.999);
      }
      if (s.face) {
        const ax = axisOf(s.face);
        const k = 'XYZ'.indexOf(ax.letter);
        const level = box()[ax.sign > 0 ? 1 : 0][k];
        const flat = all.filter((e) => e.pts.every((p) => Math.abs(p[k] - level) < 0.01));
        const around = flat.length ? flat : aroundCurved(all, ax, k, level);
        hits = hits.filter((e) => around.includes(e));
      }
      ['x', 'y', 'z'].forEach((name, k) => {
        if (s[name] === undefined) return;
        const level = num(s[name]);
        hits = hits.filter((e) => e.pts.every((p) => Math.abs(p[k] - level) < 0.02));
      });
      if (s.kind) hits = hits.filter((e) => e.type === String(s.kind).toUpperCase());
      if (s.d !== undefined) {
        const d = num(s.d);
        hits = hits.filter((e) => Math.abs((circleDiameter(e) ?? -1e9) - d) < 0.02);
      }
      if (s.near) {
        const p = s.near.map(num);
        const away = (e) => Math.min(...e.pts.map((q) => dist(p, q)));
        hits = [...hits].sort((a, b) => dist(a.mid, p) - dist(b.mid, p) || away(a) - away(b)).slice(0, 1);
      }
      hits.forEach((e) => picked.add(e));
    }
    return [...picked];
  }

  // Just past the largest radius that fits, the fillet comes back inside out or
  // in pieces instead of failing.
  // Looked at once for each solid, like its volume.
  const valid = new WeakMap();
  function sound(solid) {
    if (!valid.has(solid)) {
      const check = new (r.getOC().BRepCheck_Analyzer)(solid.wrapped, true);
      valid.set(solid, check.IsValid());
      check.delete();
    }
    return valid.get(solid);
  }

  // Fillets or chamfers these edges in one go. `made` is what comes of it, or null, and `long` how long all of
  // it is. For each edge, `lines` tells which of the smooth lines it is on, as those go in as one, and whether
  // that is where it went `wrong`. OpenCascade tells that only of fillets, and not always. `hopeless` is told how
  // long the line of each edge is, and nothing is made when it says so.
  function blendOnce(body, how, rad, edges, hopeless = () => false) {
    const oc = r.getOC();
    const maker = how === 'fillet'
      ? new oc.BRepFilletAPI_MakeFillet(body.wrapped, oc.ChFi3d_FilletShape.ChFi3d_Rational)
      : new oc.BRepFilletAPI_MakeChamfer(body.wrapped);
    try {
      let made = null;
      let long = 0;
      try {
        for (const e of edges) maker.Add(rad, e.wrapped);
        for (let i = 1; i <= maker.NbContours(); i++) long += maker.Length(i);
        const quit = hopeless(edges.map((e) => maker.Contour(e.wrapped)).map((at) => (at ? maker.Length(at) : 0)));
        if (!quit) maker.Build();
        if (!quit && maker.IsDone()) made = r.cast(maker.Shape());
      } catch {
        // `made` stays null
      }
      const count = (name) => (made || how !== 'fillet' ? [] : Array.from({ length: maker[name]() }, (_, i) => i + 1));
      const bad = count('NbFaultyContours').map((i) => maker.FaultyContour(i));
      const corners = count('NbFaultyVertices').map((i) => new r.Vertex(maker.FaultyVertex(i)).asTuple());
      const lines = edges.map((e) => {
        const at = maker.Contour(e.wrapped);
        return { at, wrong: bad.includes(at) || corners.some((p) => [e.startPoint, e.endPoint].some((q) => dist(q.toTuple(), p) < TOL)) };
      });
      return { made, lines, long };
    } finally {
      maker.delete();
    }
  }

  // Does what blendOnce() does where the edges go round an axis in many equal parts, as on the rim of a knob with
  // grooves: three of those parts are done, and what is new in the middle one is repeated all the way round. All at once
  // OpenCascade takes far longer for each part the more there are. Only the rim has to repeat, not the rest of the body.
  // Null when no edges do, or when it does not give one good solid.
  function blendRings(body, how, rad, edges) {
    if (edges.length < RING || body.solids.length !== 1) return null;
    const rest = [];
    let out = body;
    try {
      const find = (list) => {
        const all = edgeInfo(out);
        return list.map((e) => all.find((x) => x.type === e.type && dist(x.mid, e.mid) < 1e-4));
      };
      for (const line of linesOf(edges)) {
        const made = line.length < RING ? null : blendRing(out, how, rad, out === body ? line : find(line));
        if (made) out = made;
        else rest.push(...line);
      }
      if (out === body || !rest.length) return out === body ? null : out;
      return blendOnce(out, how, rad, find(rest).map(({ edge }) => edge)).made;
    } catch {
      return null; // the usual way does without
    }
  }

  // One line of edges that meet, for blendRings().
  function blendRing(body, how, rad, line) {
    const { faces } = body;
    const picked = sameIn(line.map(({ edge }) => edge));
    const ends = line.flatMap(({ pts }) => [pts[0], pts[4]]);
    const touches = (edge) => picked(edge) || [edge.startPoint, edge.endPoint].some((p) => ends.some((q) => dist(p.toTuple(), q) < TOL));
    const met = faces.filter((face) => face.edges.some(touches));
    // The flat faces that the line goes round get a new outline. All others along it are made anew.
    const { true: flats = [], false: small = [] } = Object.groupBy(met, (face) => face.edges.filter(picked).length >= RING);
    if (!flats.length || flats.some((face) => face.geomType !== 'PLANE')) return null;
    const dir = unit(flats[0].normalAt().toTuple());
    const isLevel = (face) => face.geomType === 'PLANE' && Math.abs(dot(unit(face.normalAt().toTuple()), dir)) > 1 - 1e-9;
    if (!flats.every(isLevel)) return null;
    const outlines = new Map(flats.map((face) => [face, Object.groupBy(face.wires, (wire) => wire.edges.some(picked))]));
    if ([...outlines.values()].some((wires) => !wires.true.every((wire) => wire.edges.every(picked)))) return null;

    const center = line.reduce((sum, { mid }) => add(sum, mid, 1 / line.length), [0, 0, 0]);
    const turned = (p, angle) => {
      const v = add(p, center, -1);
      const up = dir.map((x) => x * dot(v, dir));
      return add(add(add(center, up), add(v, up, -1), Math.cos(angle)), cross(dir, v), Math.sin(angle));
    };
    const spots = [...line, ...small.flatMap((face) => face.edges).map((edge) => ({ type: edge.geomType, mid: edge.pointAt(0.5).toTuple() }))];
    const repeats = (n) => spots.every(({ type, mid }) => {
      const next = turned(mid, (2 * Math.PI) / n);
      return spots.some((x) => x.type === type && dist(x.mid, next) < 1e-4);
    });
    const n = Array.from({ length: line.length - RING + 1 }, (_, i) => line.length - i).find((k) => line.length % k === 0 && repeats(k));
    if (!n) return null;
    const step = (2 * Math.PI) / n;

    // Cut through the middle of a long edge, which is far from the corners.
    const outTo = (p) => unit(add(add(p, center, -1), dir, -dot(add(p, center, -1), dir)));
    const long = line.filter(({ pts, mid }) => Math.abs(dot(unit(add(pts[3], pts[1], -1)), cross(dir, outTo(mid)))) > 0.5)
      .map((e) => ({ ...e, length: e.edge.length })).sort((a, b) => b.length - a.length);
    const starts = long.filter((e, i) => i === 0 || long[i - 1].length - e.length > 1e-4).slice(0, 2);
    const [low, high] = looseBox(body);
    const from = (start) => () => {
      const ways = [0, 3 * step].map((angle) => outTo(turned(start.mid, angle)));
      const part = body.intersect(wedgeOf(ways, { dir, center }, dist(low, high) + dist(between(low, high), center) + 1));
      const rooms = line.map(({ edge }) => ({ edge, room: looseBox(edge) }));
      const isOnLine = (p) => rooms.some(({ edge, room }) => overlap(room, [p, p]) && r.measureDistanceBetween(r.makeVertex(p), edge) < 1e-5);
      const { made } = blendOnce(part, how, rad, edgeInfo(part).filter(({ mid }) => isOnLine(mid)).map(({ edge }) => edge));
      if (!made) return null;

      const sides = ways.map((way) => cross(dir, way));
      const isCut = (edge) => sides.some((side) => [0, 0.5, 1].every((t) => Math.abs(dot(add(edge.pointAt(t).toTuple(), center, -1), side)) < 1e-5));
      const levelOf = (face) => dot(face.edges[0].startPoint.toTuple(), dir);
      const isOn = (face, flat) => isLevel(face) && Math.abs(levelOf(face) - levelOf(flat)) < 1e-5;
      const fresh = leftOut(made.faces, part.faces);
      const [x, y] = [outTo(start.mid), cross(dir, outTo(start.mid))];
      const whole = fresh.filter((face) => !flats.some((flat) => isOn(face, flat)) && !face.edges.some(isCut)).map((face) => {
        const spot = add(face.edges.reduce((sum, edge) => add(sum, edge.pointAt(0.5).toTuple(), 1 / face.edges.length), [0, 0, 0]), center, -1);
        return { face, at: (((Math.atan2(dot(spot, y), dot(spot, x)) / (2 * Math.PI)) * n) + n) % n }; // in parts from the start
      });
      // OpenCascade does the outermost corners in another way, so one part from the middle is kept. It begins where most
      // room lies between two faces, as none may count twice.
      const spread = whole.map(({ at }) => at % 1).sort((a, b) => a - b);
      const gaps = spread.map((at, i) => ({ at, wide: (spread[i + 1] ?? spread[0] + 1) - at }));
      const { at, wide } = gaps.reduce((a, b) => (b.wide > a.wide ? b : a));
      const begin = 0.5 + ((at + wide / 2 + 0.5) % 1);
      const kept = whole.filter((face) => face.at > begin && face.at < begin + 1);
      const allRound = (shapes) => Array.from({ length: n }, (_, i) => shapes.map((s) => s.clone().rotate((360 / n) * i, center, dir))).flat();
      const ofKept = sameIn(kept.flatMap(({ face }) => face.edges));
      const builder = new (r.getOC().TopoDS_Builder)();
      try {
        const drawn = flats.map((flat) => {
          const { true: old, false: others = [] } = outlines.get(flat);
          const rim = allRound(fresh.filter((face) => isOn(face, flat)).flatMap((face) => face.edges).filter(ofKept));
          const wires = linesOf(rim.map((edge) => ({ edge, pts: [0, 0.25, 0.5, 0.75, 1].map((t) => edge.pointAt(t).toTuple()) })))
            .map((some) => r.assembleWire(some.map(({ edge }) => edge)));
          if (wires.length !== old.length) return null;
          const copy = r.cast(flat.wrapped.EmptyCopied());
          for (const wire of [...others, ...wires]) builder.Add(copy.wrapped, wire.wrapped);
          return withWiresInOrder(copy);
        });
        if (drawn.includes(null)) return null;
        const solid = solidFrom(sew([...leftOut(faces, met), ...allRound(kept.map(({ face }) => face)), ...drawn]));
        const [taken, want] = [volumeOf(body) - volumeOf(solid), ((volumeOf(part) - volumeOf(made)) * n) / 3];
        const isGood = solid.solids.length === 1 && Math.abs(taken - want) < Math.abs(want) * 0.03 + volumeOf(body) * 1e-7 && sound(solid);
        return isGood ? solid : null;
      } finally {
        builder.delete();
      }
    };
    return firstGood(starts.map(from), Boolean);
  }

  // The smooth lines that these edges are on, each with those `edges` of it and its whole `length`: OpenCascade
  // rounds such a line as one, whichever of its edges it is given.
  function smoothLines(body, list) {
    const oc = r.getOC();
    const alone = (e) => ({ edges: [e], length: r.measureLength(e.edge) });
    const maker = new oc.BRepFilletAPI_MakeFillet(body.wrapped, oc.ChFi3d_FilletShape.ChFi3d_Rational);
    try {
      for (const { edge } of list) maker.Add(1, edge.wrapped);
      // An edge that cannot be rounded is on line 0, and asking OpenCascade for the length of that breaks it.
      const { 0: none = [], ...found } = Object.groupBy(list, (e) => maker.Contour(e.edge.wrapped));
      return [...Object.entries(found).map(([at, edges]) => ({ edges, length: maker.Length(Number(at)) })), ...none.map(alone)];
    } catch {
      return list.map(alone);
    } finally {
      maker.delete();
    }
  }

  // Describes edges so that two with the same words take a rounding of `rad` alike: the edge, how its faces stand
  // on it, and what else of those faces is near enough to be in the way. Where on the body it is and which way it
  // is turned make no difference. `near` gives the edges that are in the way.
  function edgeKinds(rad) {
    const around = new Map(); // face -> its edges with their boxes
    const known = new Map(); // edge as listed -> its words
    const bordersOf = (face) => {
      if (!around.has(face)) around.set(face, face.edges.map((edge) => ({ edge, room: looseBox(edge) })));
      return around.get(face);
    };
    const short = (v) => Math.round(v * 1e4) || 0;
    const read = (e) => {
      const faces = e.faces.toSorted((a, b) => (a.geomType < b.geomType ? -1 : a.geomType > b.geomType ? 1 : 0));
      const own = bordersOf(faces[0]).find(({ edge }) => edge.isSame(e.edge)).edge;
      // Along the edge with the first face on the left, so that a rim and the foot of a pin differ.
      const back = own.orientation === 'backward';
      const pts = back ? e.pts.toReversed() : e.pts;
      const along = unit(e.edge.tangentAt(back ? 1 : 0).toTuple()).map((v) => (back ? -v : v));
      const normals = faces.map((face) => pts.map((p) => unit(face.normalAt(p).toTuple())));
      const out = normals[0][0];
      const seen = (v) => [along, out, cross(out, along)].map((way) => short(dot(v, way)));
      // On faces at a sharp angle a rounding reaches further.
      const flattest = Math.min(...pts.map((_, i) => dot(normals[0][i], normals[1][i])));
      const reach = 2 * rad * Math.max(1, Math.sqrt((1 - flattest) / Math.max(1 + flattest, 1e-4)));
      // Measured from points, as between two circles it takes hundreds of times as long. The edge is nowhere further
      // than an eighth of its length from one.
      const spots = pts.map((p) => r.makeVertex(p));
      const wide = reach + e.edge.length / 8;
      const room = looseBox(e.edge).map((p, i) => p.map((v) => v + (i ? wide : -wide)));
      const near = faces.map((face) => bordersOf(face)
        .filter((x) => !x.edge.isSame(e.edge) && overlap(room, x.room))
        .map(({ edge }) => ({ edge, away: spots.map((p) => r.measureDistanceBetween(p, edge)) }))
        .filter(({ away }) => Math.min(...away) < wide));
      const words = [
        e.type, pts.map((p) => seen(add(p, pts[0], -1))), normals.map((list) => list.map(seen)),
        faces.map((face) => [face.geomType, face.geomType === 'PLANE' ? 0 : short(r.measureArea(face))]),
        near.map((list) => list.map(({ edge, away }) => [edge.geomType, away.map(short)].join()).sort()),
      ];
      return { words: JSON.stringify(words), near: near.flat().map(({ edge }) => edge) };
    };
    return (e) => {
      if (!known.has(e)) {
        let made;
        try {
          made = read(e);
        } catch {
          made = { words: `unlike any other ${known.size}`, near: [] };
        }
        known.set(e, made);
      }
      return known.get(e);
    };
  }

  // Which of these edges of a body have no room for a blend of a given size: on a flat face, the strip that
  // it takes up beside the edge runs into the strip of another edge, which it does not meet. `never` tells that
  // two of those are on different rims, so it can't go on all of them. On one rim it still may: past a corner with
  // a small radius the strips of the two sides cross, and the blend just closes over the corner.
  function crowding(edges, how) {
    const rimOf = new Map(linesOf(edges).flatMap((rim) => rim.map((e) => [e, rim])));
    const flats = [];
    for (const e of edges) {
      for (const face of e.faces) {
        if (face.geomType !== 'PLANE') continue;
        const known = flats.find((x) => x.face.isSame(face));
        if (known) known.on.push(e);
        else flats.push({ face, on: [e] });
      }
    }
    const rims = flats.filter(({ on }) => on.length > 1).map(({ face, on }) => {
      const up = unit(face.normalAt().toTuple());
      const u = unit(cross(up, Math.abs(up[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
      const v = cross(up, u);
      const flat = (p) => [dot(p, u), dot(p, v)];
      const own = face.edges;
      const list = on.map((e) => {
        // The face lies to the left of its edges, each in the direction that it has in this face.
        const edge = own.find((x) => x.isSame(e.edge));
        const side = edge.orientation === 'forward' ? 1 : -1;
        const spots = e.type === 'LINE' ? [0, 1] : Array.from({ length: 25 }, (_, i) => i / 24);
        const turn = Math.acos(Math.max(-1, Math.min(1, dot(...e.faces.map((x) => wayAt(x, e.mid))))));
        return {
          e,
          pts: spots.map((t) => flat(edge.pointAt(t).toTuple())),
          ways: spots.map((t) => flat(cross(up, unit(edge.tangentAt(t).toTuple())).map((x) => x * side))),
          reach: how === 'fillet' ? Math.tan(turn / 2) : 1,
        };
      });
      const apart = ([a, b], [c, d]) => Math.hypot(a - c, b - d);
      const ends = list.map(({ pts, ways }) => [0, pts.length - 1].map((i) => ({ p: pts[i], way: ways[i] })));
      const meets = list.map((_, i) => list.map((__, j) => ends[i].some((a) => ends[j].some((b) => apart(a.p, b.p) < 0.01))));
      // Where two edges meet, their strips end on the line halfway between them.
      list.forEach((x, i) => {
        x.ways = x.ways.map((way, k) => {
          const end = k === 0 || k === x.ways.length - 1;
          const next = end && ends.flatMap((two, j) => (j === i ? [] : two)).find((o) => apart(o.p, x.pts[k]) < 0.01)?.way;
          const share = next ? 1 + way[0] * next[0] + way[1] * next[1] : 0;
          return share > 0.05 ? [(way[0] + next[0]) / share, (way[1] + next[1]) / share] : way;
        });
      });
      return { list, meets };
    });
    const overlaps = (one, two) => [one, two].every((q) => q.every(([x, y], i) => {
      const [x2, y2] = q[(i + 1) % q.length];
      const long = Math.hypot(x2 - x, y2 - y);
      if (long < 1e-9) return true;
      const [a, b] = [one, two].map((c) => c.map((p) => ((p[1] - y) * (x2 - x) - (p[0] - x) * (y2 - y)) / long));
      return Math.max(...a) > Math.min(...b) + TOL && Math.max(...b) > Math.min(...a) + TOL;
    }));
    return (rad) => {
      const tight = new Set();
      let never = false;
      for (const { list, meets } of rims) {
        const strips = list.map(({ pts, ways, reach }) => {
          const far = pts.map((p, i) => p.map((x, k) => x + ways[i][k] * reach * rad));
          const quads = pts.slice(1).map((p, i) => [pts[i], p, far[i + 1], far[i]]);
          const all = [...pts, ...far];
          return { quads, low: [0, 1].map((k) => Math.min(...all.map((p) => p[k]))), high: [0, 1].map((k) => Math.max(...all.map((p) => p[k]))) };
        });
        strips.forEach((a, i) => strips.slice(0, i).forEach((b, j) => {
          const [one, two] = [list[i].e, list[j].e];
          const parted = rimOf.get(one) !== rimOf.get(two);
          if (meets[i][j] || (tight.has(one) && tight.has(two) && (never || !parted))) return;
          if ([0, 1].some((k) => a.low[k] > b.high[k] || b.low[k] > a.high[k])) return;
          if (!a.quads.some((q) => b.quads.some((o) => overlaps(q, o)))) return;
          tight.add(one).add(two);
          never ||= parted;
        }));
      }
      return { tight, never };
    };
  }

  // Where a body can be cut into pieces with about BUNCH edges each, so that every edge that is cut is cut squarely
  // and no end of one is within `clear` of a cut: between the fins of a heat sink, the teeth of a gear or the rows of
  // a grille. Tried across each axis, and all round the axis that most of its arcs have. Gives solids, one for each
  // piece, and `isCut` telling which faces of a piece are only there because of the cut. Null when there is no such place.
  function cutsBetween(body, listed, clear) {
    const box = looseBox(body);
    const reach = dist(...box) + 1;
    const middle = between(...box);
    const straight = (dir) => ({
      dir,
      spanOf: (e) => {
        const at = e.pts.map((p) => dot(add(p, middle, -1), dir));
        const wide = clear + (e.type === 'LINE' ? 0 : e.edge.length / 8);
        const [low, high] = [Math.min(...at), Math.max(...at)];
        if (e.type === 'LINE' && high - low > e.edge.length * (1 - 1e-9)) return [[low - clear, low + clear], [high - clear, high + clear]];
        return [[low - wide, high + wide]];
      },
    });
    const around = ({ dir, center }) => {
      const u = unit(cross(dir, Math.abs(dir[0]) < 0.9 ? AXES.X : AXES.Y));
      const w = cross(dir, u);
      const flat = (p) => [u, w].map((way) => dot(add(p, center, -1), way));
      return {
        dir, center, u, w,
        spanOf: (e) => {
          const spots = e.pts.map(flat);
          const away = spots.map((p) => Math.hypot(...p));
          const round = e.type === 'CIRCLE' && Math.max(...away) - Math.min(...away) < 1e-5
            && Math.max(...e.pts.map((p) => Math.abs(dot(add(p, e.pts[0], -1), dir)))) < 1e-5;
          if (round && dist(e.pts[0], e.pts[4]) < TOL) return [];
          const wide = clear + (round || e.type === 'LINE' ? 0 : e.edge.length / 8);
          const near = Math.min(...away);
          if (near <= wide * 2) return null;
          const at = spots.reduce((all, [x, y]) => {
            const a = Math.atan2(y, x);
            return [...all, all.length ? a + 2 * Math.PI * Math.round((all.at(-1) - a) / (2 * Math.PI)) : a];
          }, []);
          const [low, high, more] = [Math.min(...at), Math.max(...at), wide / near * 1.05];
          return round ? [[low - more, low + more], [high - more, high + more]] : [[low - more, high + more]];
        },
      };
    };
    const arcs = Map.groupBy(listed.filter((e) => e.type === 'CIRCLE'), (e) => {
      const [a, b, c] = [e.pts[0], e.pts[1], e.pts[2]];
      const [p, q] = [add(b, a, -1), add(c, a, -1)];
      const up = cross(p, q);
      const by = 2 * dot(up, up);
      if (!(by > 1e-12)) return '';
      const center = add(a, cross(add(q.map((v) => v * dot(p, p)), p, -dot(q, q)), up).map((v) => v / by));
      const dir = unit(up).map((v) => v * (up.find((x) => Math.abs(x) > size(up) * 1e-6) > 0 ? 1 : -1));
      return JSON.stringify([dir, add(center, dir, -dot(center, dir))].map((v) => v.map((x) => +x.toFixed(4) || 0)));
    });
    arcs.delete('');
    const [axis] = [...arcs].toSorted((a, b) => b[1].length - a[1].length)[0] ?? [];
    const ways = Object.values(AXES).map(straight);
    if (axis) ways.push(around({ dir: unit(JSON.parse(axis)[0]), center: JSON.parse(axis)[1] }));
    const found = ways.map((way) => ({ way, cuts: placesFor(listed, way) })).filter(({ cuts }) => cuts);
    if (!found.length) return null;
    const { way, cuts } = found.reduce((a, b) => (b.cuts.length > a.cuts.length ? b : a));
    const { dir, center, u, w } = way;
    if (!center) {
      const side = unit(cross(dir, Math.abs(dir[0]) < 0.9 ? AXES.X : AXES.Y));
      const other = cross(dir, side);
      const levels = [-reach, ...cuts, reach];
      return {
        tools: levels.slice(1).map((to, i) => () => {
          const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => add(add(add(middle, dir, levels[i]), side, a * reach), other, b * reach));
          return r.basicFaceExtrusion(r.makePolygon(corners), new r.Vector(dir.map((x) => x * (to - levels[i]))));
        }),
        isCut: (p) => cuts.some((at) => Math.abs(dot(add(p, middle, -1), dir) - at) < 1e-5),
      };
    }
    const far = reach + dist(middle, center);
    const outTo = (a) => add(u.map((x) => x * Math.cos(a)), w, Math.sin(a));
    const sides = cuts.map((a) => cross(dir, outTo(a)));
    return {
      tools: cuts.map((from, i) => () => {
        const turn = (cuts[i + 1] ?? cuts[0] + 2 * Math.PI) - from;
        const base = add(center, dir, -far);
        const steps = Math.ceil(turn / 1.5);
        const rim = Array.from({ length: steps + 1 }, (_, j) => add(base, outTo(from + (turn * j) / steps), far / Math.cos(turn / steps / 2)));
        return r.basicFaceExtrusion(r.makePolygon([base, ...rim]), new r.Vector(dir.map((x) => x * far * 2)));
      }),
      isCut: (p) => sides.some((side) => Math.abs(dot(add(p, center, -1), side)) < 1e-5),
    };
  }

  // The places for cutsBetween() along one way, in order, or null when there are too few.
  function placesFor(listed, { spanOf, center }) {
    const full = 2 * Math.PI;
    const spans = [];
    for (const e of listed) {
      const taken = spanOf(e);
      if (!taken) return null;
      for (const [low, high] of taken) {
        const turns = center ? Math.floor(low / full) * full : 0;
        spans.push([low - turns, high - turns]);
      }
    }
    if (!spans.length) return null;
    spans.sort((a, b) => a[0] - b[0]);
    const start = spans[0][0];
    if (center) spans.push(...spans.filter(([, high]) => high > start + full).map(([, high]) => [start, high - full]), [start + full, start + full]);
    spans.sort((a, b) => a[0] - b[0]);
    const most = (BUNCH * spans.length) / listed.length;
    const cuts = [];
    let [end, since] = [start, 0];
    spans.forEach(([low, high], i) => {
      if (low - end > 1e-3 && (since >= most || (center && !cuts.length))) {
        cuts.push((low + end) / 2);
        since = 0;
      }
      end = Math.max(end, high);
      since += 1;
    });
    return cuts.length > (center ? 1 : 0) ? cuts : null;
  }

  // Blends all these edges of a detailed body piece by piece. OpenCascade looks at whole faces again for every edge
  // that it is given, so the time grows with the square of how many there are: with 40 teeth on a gear, most of it goes by before it
  // starts to build. Null when there is no place to cut it, or when not every piece takes all of its edges.
  function blendInPieces(body, how, rad, edges, listed) {
    if (edges.length <= BUNCH * 2 || body.solids.length !== 1) return null;
    try {
      const apart = cutsBetween(body, listed, rad * 1.5);
      if (!apart) return null;
      const asked = sameIn(edges.map((e) => e.edge));
      const known = sameIn(body.edges);
      const rooms = edges.map((e) => ({ e, room: looseBox(e.edge) }));
      const isAsked = (edge) => {
        if (known(edge)) return asked(edge);
        const mid = edge.pointAt(0.5).toTuple();
        if (apart.isCut(mid)) return false;
        return rooms.some(({ e, room }) => overlap(room, [mid, mid]) && r.measureDistanceBetween(r.makeVertex(mid), e.edge) < 1e-4);
      };
      const isCut = (face) => face.geomType === 'PLANE' && face.edges.every((e) => [0, 0.5, 1].every((t) => apart.isCut(e.pointAt(t).toTuple())));
      let whole = 0;
      const skins = [];
      for (const tool of apart.tools) {
        const piece = alongFaces('BRepAlgoAPI_Common', body, tool(), false, false);
        whole += volumeOf(piece);
        for (const solid of piece.solids) {
          const own = solid.edges.filter(isAsked);
          const made = own.length ? blendOnce(solid, how, rad, own).made : solid;
          if (made?.solids.length !== 1 || !sound(made)) return null;
          skins.push(...made.faces.filter((face) => !isCut(face)));
        }
      }
      if (Math.abs(whole - volumeOf(body)) > volumeOf(body) * 1e-5) return null;
      const out = withHolesInPlace(solidFrom(sew(skins)).simplify());
      return out.solids.length === 1 ? out.solids[0] : null;
    } catch {
      return null;
    }
  }

  // `whole` takes every edge or none, instead of as many as will go. OpenCascade
  // can return a lump outside the part, which taking off edges never makes.
  function blend(body, f, num, warn, whole = false) {
    const rad = num(f.r ?? f.d ?? f.size);
    if (!(rad > 0)) throw new Error('radius must be more than 0');
    const how = f.type;
    const before = body.faces;
    let listed = edgeInfo(body);
    const picked = pickEdges(body, listed, f.edges, num);
    if (!picked.length) throw new Error('no edge matches its "edges" selection');
    const edges = picked.filter((e) => !f.skip?.(e.edge));
    if (!edges.length) return body; // a sleeve open at both ends has only rims
    const volume = volumeOf(body);
    // The exact box of a small curved face can take seconds. The loose one is quick and holds the
    // whole surface, so only what sticks out by its loose box is measured. The edges count too: on
    // a lump they can stray from their surface. Points on the edges of the body often show already
    // that it reaches far enough.
    const within = ([a, b], [low, high]) => [0, 1, 2].every((k) => a[k] > low[k] - 0.01 && b[k] < high[k] + 0.01);
    const known = listed.flatMap((e) => e.pts).reduce((all, p) => join(all, [p, p]), NONE);
    const box = once(() => boxOfFaces(body.faces, [0, 1, 2]));
    const inside = (pieces) => pieces.every((piece) => {
      if (within(looseBox(piece), known)) return true;
      const quick = quickBox(piece);
      return within(quick, known) || within(quick, box()) || within(boxOf(piece), box());
    });
    // Whether rounding these edges took off or added more than it can: a few times what it does along straight ones
    // that meet as squarely, and some for each corner. A smooth line is rounded all along, also past the edges picked.
    const corners = 10 * rad ** 3 * edges.length;
    const along = once(() => {
      const turn = Math.max(...edges.flatMap(({ faces, pts }) => pts.map((p) => (
        Math.acos(Math.max(-1, Math.min(1, dot(...faces.map((face) => unit(face.normalAt(p).toTuple())))))
      )))));
      const long = smoothLines(body, edges).reduce((sum, { length }) => sum + length, 0);
      return 4 * rad ** 2 * (Math.tan(turn / 2) - turn / 2) * long;
    });
    const eats = (v) => {
      const gone = Math.abs(v - volume);
      if (gone <= corners) return false; // each normal takes memory that is not free again until the build is over
      try {
        return gone > along() + corners;
      } catch {
        return false; // the normals cannot be read everywhere
      }
    };
    const ok = (s) => {
      const v = volumeOf(s);
      if (!(v > 0 && Math.abs(v - volume) < volume * 0.9)) return false;
      if (whole && how === 'fillet' && eats(v)) return false;
      if (whole && !sound(s)) return false; // far quicker to tell than the exact box of a broken face
      const { faces } = s;
      // A face that the body had already needs no look, nor do its edges. On a detailed body those are nearly all.
      const fresh = leftOut(faces, before);
      if (!faces.length || !inside(ownersOf(fresh).owners.map(({ edge }) => edge))) return false;
      return inside(fresh);
    };
    if (whole) {
      try {
        const out = body[how]((e) => (edges.some((x) => x.edge.isSame(e)) ? rad : null));
        if (ok(out)) return out;
      } catch {
        // it is reported below
      }
    }
    let out = body;
    let last = { body, faces: before }; // whose edges are `listed`
    // What is left of this edge on `out`, or null when it is rounded. It can be shorter by now, or be
    // gone without a try of its own when a smooth line next to it ran on into it.
    const now = (e) => {
      if (last.body !== out) {
        const { faces } = out;
        listed = edgeInfoAfter(last.faces, listed, faces);
        last = { body: out, faces };
      }
      const same = listed.find((x) => dist(x.mid, e.mid) < 1e-4);
      if (same) return same;
      const room = looseBox(e.edge);
      // Two points, as a short edge at a corner can cross it with its middle.
      return listed.find((x) => x.type === e.type && overlap(room, [x.mid, x.mid])
        && [x.mid, x.pts[1]].every((p) => r.measureDistanceBetween(r.makeVertex(p), e.edge) < 1e-4)) ?? null;
    };
    // OpenCascade can also lose a piece of the part without a word. The most that goes at an edge, or is
    // added there, is this much even where its faces meet at only 12 degrees.
    const wasSound = once(() => sound(body));
    const lengthOf = (list) => list.reduce((sum, { edge }) => sum + edge.length, 0);
    const keeps = (made, long, by = rad) => Math.abs(volumeOf(made) - volumeOf(out)) < 10 * by * by * long
      && made.solids.length === out.solids.length;
    const failedOn = new Map(); // edge -> the body on which its line did not go by itself
    const kindOf = edgeKinds(rad);
    const refused = new Set(); // the kinds of edges, alone or meeting, that OpenCascade could not do on any body so far
    const wordsOf = (some) => some.map((x) => kindOf(x.is).words).sort().join();
    // Edges of one kind that are not in each other's way, for each kind with more than a few, and the rest.
    const alike = (meeting) => {
      const kinds = [];
      for (const some of meeting) {
        const words = wordsOf(some);
        const inWay = sameIn(some.flatMap((x) => kindOf(x.is).near));
        let kind = kinds.find((x) => x.words === words && !x.all.flat().some(({ is }) => inWay(is.edge)));
        if (!kind) kinds.push(kind = { words, all: [] });
        kind.all.push(some);
      }
      const many = kinds.filter(({ all }) => all.length > FEW).map(({ all }) => all);
      return { many, rest: meeting.filter((some) => !many.some((all) => all.includes(some))) };
    };
    // One try takes longer the more edges the body has, so a body with many gets fewer. Counted and not timed, so
    // that every computer makes the same part.
    let triesLeft = Math.max(LEAST_TRIES, Math.round(EDGES_TRIED / listed.length));
    // Does these edges in one go. When that fails, those that few others are like go first, such as the outline of
    // the body. Then one of each kind that is there often goes, and the others like it follow at once, or are left
    // when it did not go. With few alike, those that OpenCascade names as wrong go apart, so one try often settles
    // many edges. Each smooth line is tried by itself last. A damaged body is not taken: a later step can lose
    // most of it.
    const take = (list) => {
      if (triesLeft <= 0) return;
      const there = list.map((e) => ({ e, is: now(e) })).filter(({ is }) => is);
      if (!there.length) return;
      const edgesOf = (some) => some.map(({ e }) => e);
      const meeting = once(() => {
        const byEdge = new Map(there.map((x) => [x.e, x]));
        return linesOf(edgesOf(there)).map((some) => some.map((e) => byEdge.get(e)));
      });
      let long = null; // of the line that each edge is on
      const words = (some) => some.map((x) => `${kindOf(x.is).words} ${long.get(x).toFixed(3)}`).sort().join();
      let lost = [];
      const tried = blendOnce(out, how, rad, there.map(({ is }) => is.edge), (lengths) => {
        long = new Map(there.map((x, i) => [x, lengths[i]]));
        if (refused.size) lost = meeting().filter((some) => refused.has(words(some)));
        return lost.length > 0;
      });
      const { made, lines } = tried;
      const linesIn = (some) => [...Map.groupBy(some, (x) => lines[there.indexOf(x)].at).values()];
      if (lost.length) {
        const rest = meeting().filter((some) => !lost.includes(some)).flat();
        for (const some of lost) {
          const apart = linesIn(some);
          if (apart.length < 2) some.forEach(({ e }) => failedOn.set(e, out));
          else apart.forEach((line) => take(edgesOf(line)));
        }
        if (rest.length) take(edgesOf(rest));
        return;
      }
      // A line that goes wrong takes about as long as a try of its own. No more than a few count, so that one bad
      // try does not end it before the outline has had its turn.
      triesLeft -= Math.max(1, Math.min(FEW, new Set(lines.filter((x) => x.wrong).map((x) => x.at)).size));
      if (made && ok(made) && (list === edges || (keeps(made, tried.long) && (sound(made) || !wasSound())))) {
        out = made;
        return;
      }
      if (!made && long && meeting().length < 2) refused.add(words(there));
      const groups = linesIn(there);
      if (groups.length < 2) {
        there.forEach(({ e }) => failedOn.set(e, out));
        return;
      }
      const { many, rest } = meeting().length > FEW ? alike(meeting()) : { many: [], rest: [] };
      if (many.length) {
        if (rest.length) take(edgesOf(rest.flat()));
        for (const all of many) {
          take(edgesOf(all[0]));
          if (all[0].some(({ e }) => now(e))) {
            // The others can differ from it by now, as some have a rounded edge near them. A try of many that all
            // go wrong takes very long, so again one of each kind goes first.
            const left = all.slice(1).map((some) => some.map(({ e }) => ({ e, is: now(e) })).filter(({ is }) => is));
            for (const [one, ...others] of Map.groupBy(left.filter((some) => some.length), wordsOf).values()) {
              take(edgesOf(one));
              if (others.length) take(edgesOf(others.flat()));
            }
            continue;
          }
          const half = all.length === meeting().length ? Math.ceil(all.length / 2) : all.length;
          for (const some of [all.slice(1, half), all.slice(half)]) if (some.length) take(edgesOf(some.flat()));
        }
        return;
      }
      const wrong = new Set(there.filter((_, i) => lines[i].wrong));
      const [bad, good] = [true, false].map((is) => groups.filter((some) => some.some((x) => wrong.has(x)) === is));
      // With only a few named, OpenCascade most likely stopped there and more would follow. Edges that meet stay
      // together then: at a corner where two of three are round, the third often no longer fits.
      const bundles = meeting().reduce((all, some) => {
        if (all.length && all.at(-1).length < FEW) all.at(-1).push(...some);
        else all.push([...some]);
        return all;
      }, []);
      let next = groups;
      if (how === 'fillet' && good.length) {
        if (bad.length * 4 >= groups.length) next = [good.flat(), bad.flat()];
        else if (bundles.length > 1) next = bundles;
        else if (meeting().length > 1) next = meeting();
      }
      next.forEach((some) => take(edgesOf(some)));
    };
    // A size that would leave many rims patchy goes on smaller, but all round. Rule: more than a third of the picked
    // edges have no room beside other edges. Edges that meet no other don't count, as each is whole by itself.
    const fitted = () => {
      const crowded = crowding(edges, how);
      const { tight } = crowded(rad * 1.01); // strips that only just touch do not go on either
      const onRims = linesOf(edges).filter((rim) => rim.length > 1 || dist(rim[0].pts[0], rim[0].pts[4]) < 0.01).flat();
      if (onRims.filter((e) => tight.has(e)).length * 3 <= edges.length) return null;
      for (const used of [rad, rad / 2, rad / 4, rad / 8]) {
        if (crowded(used).never) continue;
        const ring = blendRings(body, how, used, edges);
        const { made, long } = ring ? { made: ring, long: lengthOf(edges) } : blendOnce(body, how, used, edges.map(({ edge }) => edge));
        if (!made || !ok(made) || !keeps(made, long, used) || !(sound(made) || !wasSound())) continue;
        if (used < rad) warn(`${how === 'fillet' ? 'rounded' : 'chamfered'} by ${+used.toFixed(3)} mm, because ${+rad.toFixed(3)} mm does not fit`);
        return made;
      }
      return null;
    };
    if (!whole) {
      const all = fitted();
      if (all) return all;
      const ring = blendRings(body, how, rad, edges);
      if (ring && ok(ring) && keeps(ring, lengthOf(edges)) && sound(ring)) return ring;
      const joined = blendInPieces(body, how, rad, edges, listed);
      if (joined && ok(joined) && sound(joined)) {
        out = joined;
        if (!edges.some(now)) return out;
        out = body;
      }
      take(edges);
      // Some fit only once the ones next to them are done.
      for (let was = null; was !== out && out !== body && triesLeft > 0;) {
        was = out;
        for (const e of edges) if (failedOn.get(e) !== out) take([e]);
      }
    }
    const done = out === body ? 0 : edges.filter((e) => !now(e)).length;
    if (done === edges.length) return out;
    if (!done) throw new Error(`${how} of ${+rad.toFixed(2)} mm does not fit on those edges`);
    const hint = how === 'fillet' ? '; to round a whole body, put "round" on the step that makes it instead of a later fillet' : '';
    warn(`only ${done} of ${edges.length} edges could take the ${how}${hint}`);
    return out;
  }

  // "round" and "hollow" change a step's own solids, not the part. A cut and a text with "wrap" can only be rounded.
  function takes(f, what, warn) {
    if (f[what] === undefined || f[what] === null) return false;
    if (wraps(f) && what === 'hollow') {
      warn('"hollow" was left out: it does not work with "wrap"');
      return false;
    }
    const op = f.op ?? 'add';
    const types = what === 'round' ? OWN : HOLLOWS;
    if (types.includes(f.type) && (op === 'add' || (op === 'cut' && what === 'round'))) return true;
    warn(refusedField(f, what) ?? `"${what}" was left out: it only works when adding ${what === 'round' ? 'or cutting ' : ''}${types.join(', ')}`);
    return false;
  }

  // Tells which flat faces of a cutting solid lie where the cut starts, or at both
  // ends with "both". Rounding their edges would narrow the opening of the pocket.
  // A sweep starts square to its path, and one that comes back to that level ends there too.
  function mouth(f, at, num) {
    const path = f.type === 'sweep' ? sweepPath(f, num) : null;
    const dir = path ? unit(sweepCurve(path).tangentAt(0).toTuple()) : axisOf(f.axis).dir;
    const start = path ? add(at, path[0]) : at;
    const half = f.type === 'extrude' && f.both ? num(f.depth) / 2 : 0;
    return (face) => {
      if (face.geomType !== 'PLANE' || Math.abs(dot(unit(face.normalAt().toTuple()), dir)) < 0.999) return false;
      const level = dot(add(face.center.toTuple(), start, -1), dir);
      return Math.abs(Math.abs(level) - Math.abs(half)) < TOL;
    };
  }

  // The points where a body thins out to nothing: two edges of a face leave a corner the same way,
  // and the faces past them close in on it. No rounding fits there. For each, the way out of that
  // face and how deep a cut square to it has to be to leave room for a radius of 1.
  function tips(body) {
    const found = [];
    const sharp = edgeInfo(body);
    const ends = sharp.flatMap((e) => [
      { e, p: e.edge.startPoint.toTuple(), way: unit(e.edge.tangentAt(0).toTuple()) },
      { e, p: e.edge.endPoint.toTuple(), way: unit(e.edge.tangentAt(1).toTuple()).map((v) => -v) },
    ]);
    ends.forEach((a, i) => ends.slice(i + 1).forEach((b) => {
      if (a.e === b.e || dist(a.p, b.p) > TOL || dot(a.way, b.way) < 0.9998 || found.some(({ at }) => dist(at, a.p) < TOL)) return;
      const face = a.e.faces.find((x) => b.e.faces.some((y) => y.isSame(x)));
      if (!face) return;
      const out = unit(face.normalAt(a.p).toTuple());
      const [s, t] = [a, b].map(({ e }) => Math.acos(dot(unit(e.faces.find((x) => !x.isSame(face)).normalAt(a.p).toTuple()), out)));
      const narrows = 1 / Math.tan(s) + 1 / Math.tan(t);
      if (narrows > 0.05) found.push({ at: a.p, out, along: a.way, deep: (Math.tan(s / 2) + Math.tan(t / 2)) / narrows });
    }));
    return found;
  }

  // Cuts the tips off a body, square and `times` as deep as a rounding of `rad` needs on flat faces.
  // Gives null when more than a tip would go.
  function blunted(body, list, rad, times) {
    const size = dist(...looseBox(body)) + 1;
    const beyond = ({ at, out }, by) => r.drawRectangle(4 * size, 4 * size).sketchOnPlane(new r.Plane(add(at, out, by), null, out)).extrude(size);
    if (list.some((tip) => r.measureDistanceBetween(body, beyond(tip, 1)) < 1 - TOL)) return null; // the body goes on past it
    const deep = (tip) => rad * tip.deep * times;
    const cut = list.reduce((left, tip) => left.cut(beyond(tip, -deep(tip))), body);
    if (!(volumeOf(cut) > volumeOf(body) * 0.9) || cut.solids.length !== 1) return null;
    // A cut meets the face it goes through at a slight corner, which stops the rounding along it.
    const corners = edgeInfo(cut).filter(({ pts }) => list.some((tip) => (
      pts.every((p) => Math.abs(dot(add(p, tip.at, -1), tip.out) + deep(tip)) < TOL) && Math.abs(dot(unit(add(pts[4], pts[0], -1)), tip.along)) < 0.5
    )));
    try {
      const soft = cut.fillet((e) => (corners.some((x) => x.edge.isSame(e)) ? rad * 3 : null));
      if (sound(soft) && volumeOf(soft) > volumeOf(body) * 0.9) return soft;
    } catch {
      // they stay as they are
    }
    return cut;
  }

  const smaller = (used, asked) => `rounded by ${+used.toFixed(3)} mm, because ${+asked.toFixed(3)} mm does not fit`;

  // Fillets like blend() with `whole`, but leaves the rim of a flat side for a second go. All at once, the edges
  // where two outlines cross often come out as a faulty solid.
  function filletRimLast(body, f, num) {
    const picked = pickEdges(body, edgeInfo(body), f.edges, num).filter((e) => !f.skip(e.edge)).map(({ edge }) => edge);
    const flats = body.faces.filter((face) => face.geomType === 'PLANE').map((face) => ({ face, rim: face.edges, area: r.measureArea(face) }))
      .filter(({ rim }) => rim.length < picked.length && rim.every(sameIn(picked)));
    for (const { face, rim } of flats.sort((a, b) => b.area - a.area).slice(0, 2)) {
      try {
        const onRim = sameIn(rim);
        const rest = blend(body, { ...f, skip: (e) => f.skip(e) || onRim(e) }, num, () => {}, true);
        const [middle, up] = [face.center.toTuple(), unit(face.normalAt().toTuple())];
        const left = rest.faces.filter((x) => x.geomType === 'PLANE' && dot(unit(x.normalAt().toTuple()), up) > 0.9999
          && Math.abs(dot(add(x.center.toTuple(), middle, -1), up)) < TOL);
        if (left.length !== 1) continue;
        const isLeft = sameIn(left[0].edges);
        return blend(rest, { type: 'fillet', r: f.r, skip: (e) => !isLeft(e) }, num, () => {}, true);
      } catch {
        // another side may do
      }
    }
    return null;
  }

  // Fillets with the radius asked for, or else a half, a quarter or an eighth of it.
  // Gives the radius used, and in `less` what to report when it is a smaller one.
  // `skip` tells for a solid which of its edges to leave. With `tipsOf`, which gives the tips that
  // may go, a body that thins out to nothing is cut off there first, and `from` is what was filleted.
  // Radii above `most` are known not to fit. `crossed` tells that the body lies within two outlines.
  function filletToFit(body, asked, { edges, skip, tipsOf = () => [], most = asked, crossed = false }, num, warn) {
    let first = null;
    const list = once(() => tipsOf(body));
    for (const used of [asked, asked / 2, asked / 4, asked / 8].filter((v) => !(v > most))) {
      const less = used < asked ? smaller(used, asked) : null;
      for (const times of [0, 1.5, 2.5, 4.5, 7]) {
        try {
          if (times && !list().length) break;
          const from = times ? blunted(body, list(), used, times) : body;
          if (!from) break;
          const step = { type: 'fillet', r: used, edges, skip: skip(from) };
          let solid;
          try {
            solid = blend(from, step, num, warn, true);
          } catch (err) {
            solid = crossed ? filletRimLast(from, step, num) : null;
            if (!solid) throw err;
          }
          return { solid, used, less, from };
        } catch (err) {
          first ??= err;
        }
      }
    }
    throw first;
  }

  // Tells which edges are creases too faint to see, as where a rounded corner goes over into a circle.
  function faint(body) {
    const list = edgeInfo(body).filter(({ faces: [a, b], pts }) => {
      try {
        return pts.slice(1, -1).every((p) => dot(unit(a.normalAt(p).toTuple()), unit(b.normalAt(p).toTuple())) > FAINT);
      } catch {
        return false; // it counts as sharp when the normals cannot be read
      }
    });
    return (e) => list.some((x) => x.edge.isSame(e));
  }

  // Fillets the edges that take it on their own, all at once, by the largest of the same radii
  // for which those are at least half of the edges. Gives null when there is none. All of them
  // together did not go, so neither does a single smooth line.
  function filletSome(body, asked, { edges, skip }, num) {
    const spared = skip(body);
    const all = pickEdges(body, edgeInfo(body), edges, num).filter((e) => !spared(e.edge));
    const lines = smoothLines(body, all);
    if (lines.length < 2) return null;
    for (const used of [asked, asked / 2, asked / 4, asked / 8]) {
      const only = (list) => blend(body, { type: 'fillet', r: used, skip: (e) => !list.some((x) => x.edge.isSame(e)) }, num, () => {}, true);
      const takers = lines.filter((line) => {
        try {
          return only(line.edges);
        } catch {
          return false;
        }
      }).flatMap((line) => line.edges);
      if (!takers.length || takers.length * 2 < all.length) continue;
      try {
        return { solid: only(takers), used, from: body, some: true, less: `only ${takers.length} of ${all.length} edges could be rounded, by ${+used.toFixed(3)} mm` };
      } catch {
        // they do not go together
      }
    }
    return null;
  }

  // The largest radius up to `asked`, in steps of 0.01 mm, for which no two strips that a fillet takes up overlap.
  function roomFor(edges, asked) {
    const crowded = crowding(edges, 'fillet');
    const fits = (rad) => !crowded(rad * 1.01).tight.size;
    if (fits(asked)) return asked;
    let [low, high] = [0, Math.ceil(asked * 100)];
    while (high - low > 1) {
      const mid = Math.floor((low + high) / 2);
      if (fits(mid / 100)) low = mid;
      else high = mid;
    }
    return low / 100;
  }

  // How to bring one letter to the place of another: from a point of each, straight there, or around the wall
  // of a "wrap". `from` gives a point as it is seen from another, the same for letters that are alike.
  function movesOf(wall) {
    if (!wall) return { from: (p, q) => add(q, p, -1), move: (s, p, q) => s.clone().translate(add(q, p, -1)) };
    const { center, up } = wall;
    const flat = (p) => add(add(p, center, -1), up, -dot(add(p, center, -1), up));
    const angle = (p, q) => Math.atan2(dot(cross(flat(p), flat(q)), up), dot(flat(p), flat(q)));
    const rise = (p, q) => dot(add(q, p, -1), up);
    return {
      from: (p, q) => [size(flat(q)), angle(p, q), rise(p, q)],
      move: (s, p, q) => s.clone().rotate(angle(p, q) * 180 / Math.PI, center, up).translate(up.map((v) => v * rise(p, q))),
    };
  }

  // The outline of a letter with straight sides along `up` that are all `picked`, and flat ends that are picked whole or
  // not at all, or null for any other. The loops are corners as [x, y] from `o` over `u` and `v`, with the letter on
  // their left, and `ends` has for each end how far along `up` it lies and whether it is picked.
  function straightLetter(solid, all, picked, up) {
    const along = (p) => dot(p, up);
    const levels = all.flatMap((e) => [along(e.pts[0]), along(e.pts[4])]);
    const [low, high] = [Math.min(...levels), Math.max(...levels)];
    const at = (level) => all.filter((e) => [0, 4].every((i) => Math.abs(along(e.pts[i]) - level) < 1e-6));
    const flat = [at(low), at(high)];
    const sides = all.filter((e) => Math.abs(dist(e.pts[0], e.pts[4]) - (high - low)) < 1e-6 && Math.abs(Math.abs(along(e.pts[0]) - along(e.pts[4])) - (high - low)) < 1e-6);
    if (all.some((e) => e.type !== 'LINE') || sides.length * 3 !== all.length || solid.faces.length !== sides.length + 2) return null;
    if (flat.some((end) => end.length !== sides.length || new Set(end.map((e) => picked.has(e))).size > 1) || !sides.every((e) => picked.has(e))) return null;
    const u = unit(cross(up, Math.abs(up[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const v = cross(up, u);
    const o = flat[0][0].pts[0];
    const left = flat[0].map((e) => [0, 4].map((i) => [dot(add(e.pts[i], o, -1), u), dot(add(e.pts[i], o, -1), v)]));
    const meet = ([a, b], [c, d]) => Math.hypot(a - c, b - d) < 1e-5;
    const loops = [];
    while (left.length) {
      const loop = [...left.pop()];
      while (!meet(loop[0], loop.at(-1))) {
        const i = left.findIndex((ends) => ends.some((p) => meet(p, loop.at(-1))));
        if (i < 0) return null;
        const [[a, b]] = left.splice(i, 1);
        loop.push(meet(a, loop.at(-1)) ? b : a);
      }
      loops.push(loop.slice(1));
    }
    const area = (loop) => loop.reduce((sum, [x, y], i) => sum + x * loop.at(i - 1)[1] - loop.at(i - 1)[0] * y, 0) / -2;
    loops.sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)));
    return {
      o, u, v, up,
      loops: loops.map((loop, i) => ((area(loop) > 0) === !i ? loop : loop.toReversed())),
      ends: flat.map((end, i) => ({ level: i * (high - low), round: picked.has(end[0]) })),
    };
  }

  // Such a letter with its edges rounded by `rad`, or null when that fails. A fillet gives the same faces, but takes ten
  // times as long to find them. Here the outline of the rounding from end to end is moved along each side and
  // turned around each corner, and those strips are sewn to the ends.
  function roundedLetter({ o, u, v, up, loops, ends }, rad, volume) {
    const oc = r.getOC();
    const [low, high] = ends.map(({ level, round }, i) => (round ? level + (i ? -rad : rad) : level));
    if (!(high - low > TOL)) return null;
    const place = ([x, y], z) => add(add(add(o, u, x), v, y), up, z);
    const go = ([x, y], [a, b], way) => [x + a * way, y + b * way];
    const swept = (Maker, wire, ...how) => {
      const maker = new oc[Maker](wire.wrapped, ...how);
      const strip = r.cast(maker.Shape());
      for (const x of [maker, ...how]) x.delete?.();
      return strip;
    };
    const profile = (p, inward) => {
      const spot = (deep, z) => place(go(p, inward, deep * rad), z);
      const arcs = ends.map(({ level, round }, i) => (round ? [r.makeThreePointArc(spot(0, [low, high][i]), spot(1 - Math.SQRT1_2, [low, high][i] + (i ? 1 : -1) * rad * Math.SQRT1_2), spot(1, level))] : []));
      return r.assembleWire([...arcs[0], r.makeLine(spot(0, low), spot(0, high)), ...arcs[1]]);
    };
    // What a round end takes off along 1 mm of a side, and around a corner by 1 radian, which is less far out.
    const corner = (1 - Math.PI / 4) * rad ** 2;
    const rounds = ends.filter(({ round }) => round).length;
    let want = volume;
    const strips = [];
    const rims = ends.map(() => []);
    for (const loop of loops) {
      const next = (i) => (i + 1) % loop.length;
      const ways = loop.map((p, i) => {
        const q = loop[next(i)];
        const long = Math.hypot(q[0] - p[0], q[1] - p[1]);
        return [(q[0] - p[0]) / long, (q[1] - p[1]) / long];
      });
      const inwards = ways.map(([x, y]) => [-y, x]);
      const turns = ways.map(([x, y], i) => {
        const [a, b] = ways.at(i - 1);
        return Math.atan2(a * y - b * x, a * x + b * y);
      });
      const back = turns.map((turn) => rad * Math.tan(Math.abs(turn) / 2));
      const lines = ends.map(() => []);
      loop.forEach((p, i) => {
        const j = next(i);
        const [from, to] = [go(p, ways[i], back[i]), go(loop[j], ways[i], -back[j])];
        const turn = Math.abs(turns[j]);
        const side = Math.sign(turns[j]); // 1 where the letter sticks out, and -1 in a nook
        const middle = go(to, inwards[i], side * rad);
        const half = go([0, 0], go(inwards[i], inwards[j], 1), 1 / (2 * Math.cos(turn / 2)));
        const line = add(place(to, 0), place(from, 0), -1);
        strips.push(swept('BRepPrimAPI_MakePrism', profile(from, inwards[i]), new oc.gp_Vec(...line), false, true));
        strips.push(swept('BRepPrimAPI_MakeRevol', profile(to, inwards[i]), new oc.gp_Ax1(new oc.gp_Pnt(...place(middle, 0)), new oc.gp_Dir(...up.map((x) => x * side))), turn, false));
        want -= side * (rad * back[j] - rad ** 2 * turn / 2) * (ends[1].level - ends[0].level);
        want -= rounds * (corner * size(line) + turn * (side > 0 ? rad ** 3 / 6 : 2 * rad * corner - rad ** 3 / 6));
        ends.forEach(({ level, round }, k) => {
          const deep = round ? rad : 0;
          lines[k].push(r.makeLine(place(go(from, inwards[i], deep), level), place(go(to, inwards[i], deep), level)));
          const wide = side * (rad - side * deep);
          if (Math.abs(wide) > 1e-9) lines[k].push(r.makeThreePointArc(...[inwards[i], half, inwards[j]].map((way) => place(go(middle, way, -wide), level))));
        });
      });
      lines.forEach((list, k) => rims[k].push(r.assembleWire(list)));
    }
    return sewn(() => [...strips, ...rims.map(([outer, ...holes]) => r.makeFace(outer, holes))], want);
  }

  // Fillets a text letter by letter, all with one radius: the one asked for, or else the largest that all have room
  // for. Letters that are alike are made once. Gives null when that does not work out.
  function filletLetters(text, asked, up, { edges, skip }, num) {
    const spared = skip(text);
    const all = edgeInfo(text);
    const picked = new Set(pickEdges(text, all, edges, num).filter((e) => !spared(e.edge)));
    const { from, move } = movesOf(wallOf.get(text));
    const kinds = new Map();
    const letters = text.solids.map((solid) => {
      const own = sameIn(eachOf(solid, 'edge'));
      const list = all.filter((e) => own(e.edge));
      const start = list[0].pts[0];
      const key = JSON.stringify(list.map((e) => [e.type, picked.has(e), e.pts.map((p) => from(start, p).map((v) => Math.round(v * 1e4)))]));
      if (!kinds.has(key)) kinds.set(key, { solid, start, edges: list.filter((e) => picked.has(e)), straight: once(() => straightLetter(solid, list, picked, up)) });
      return { kind: kinds.get(key), start };
    });
    const room = Math.min(...[...kinds.values()].map((kind) => roomFor(kind.edges, asked)));
    for (const used of [room, asked / 2, asked / 4, asked / 8].filter((v, i) => v > 0 && (!i || v < room))) {
      try {
        for (const kind of kinds.values()) {
          const takes = sameIn(kind.edges.map(({ edge }) => edge));
          kind.made = !kind.edges.length ? kind.solid : (kind.straight() && roundedLetter(kind.straight(), used, volumeOf(kind.solid)))
            || blend(kind.solid, { type: 'fillet', r: used, skip: (e) => !takes(e) }, num, () => {}, true);
        }
        const solid = r.makeCompound(letters.map(({ kind, start }) => (start === kind.start ? kind.made : move(kind.made, kind.start, start))));
        if (wallOf.has(text)) wallOf.set(solid, wallOf.get(text));
        return { solid, used, less: used < asked ? smaller(used, asked) : null, from: text };
      } catch {
        // smaller
      }
    }
    return null;
  }

  // Rounds a step's own solids before they are placed and joined, while their
  // edges are still simple. One that cannot take the radius gets a half, a quarter
  // or an eighth of it, or only on some edges, or else stays sharp. Gives each solid
  // with the radius used, and as `from` the sharp one it was made of. With `whole` the solids stay without their
  // hollow, else a radius that its wall is known not to take is not tried, and `tight` has what to report then.
  function soften(list, f, num, warn, whole = false) {
    if (!takes(f, 'round', warn)) return list.map((solid) => ({ solid, used: 0 }));
    const { r: rad, edges } = typeof f.round === 'object' ? f.round : { r: f.round };
    let failed = null;
    let less = null;
    const out = withoutSlopes(loftLetters([f]), () => list.map((s, i) => {
      try {
        const wanted = num(rad);
        if (wanted === 0) return { solid: s, used: 0 };
        const t = f.hollow && !whole && (edges ?? 'all') === 'all' ? num(f.hollow.t) : 0;
        const asked = t > 0 && wanted > t && roundsOverRim(s, f, points(f.at, num)[i], num) ? t : wanted;
        // A rounded rim cannot be opened, so rounding every edge spares it.
        const isOpen = (solid) => {
          if ((edges ?? 'all') !== 'all') return () => false;
          const wall = wallOf.get(solid);
          if (wall) return (face) => face.geomType === 'CYLINDRE' && Math.abs(size(cross(add(face.pointOnSurface(0.5, 0.5).toTuple(), wall.center, -1), wall.up)) - wall.hidden) < TOL;
          if (f.op === 'cut') return mouth(f, points(f.at, num)[i], num);
          if (!f.hollow) return () => false;
          const half = halved(f, num, solid, points(f.at, num)[i]);
          return half ? opening(solid, half.ends) : openingOf(solid, f, points(f.at, num)[i], num);
        };
        const skip = (solid) => {
          const rim = solid.faces.filter(isOpen(solid)).flatMap((face) => face.edges);
          return (e) => rim.some((x) => x.isSame(e));
        };
        // Cutting off a tip on an open side would change which face is opened.
        const sides = f.hollow ? [f.hollow.open ?? '+Z'].flat().map((o) => axisOf(o).dir) : [];
        const tipsOf = (solid) => (f.op === 'cut' ? [] : tips(solid).filter(({ out }) => sides.every((dir) => dot(dir, out) < 0.6)));
        const fit = (skip) => filletToFit(s, asked, { edges, skip, tipsOf, crossed: trimmedWithin(f) }, num, warn);
        const lettered = f.type === 'extrude' && !f.hollow && !trimmedWithin(f) && textsIn(f.shape).length ? filletLetters(s, asked, axisOf(f.axis).dir, { edges, skip }, num) : null;
        if (lettered) {
          less = lettered.less ?? less;
          return lettered;
        }
        // Faint creases may not keep the other edges from being rounded, unless they were picked.
        const withoutFaint = () => {
          if ((edges ?? 'all') !== 'all' || !s.edges.some(faint(s))) return null;
          try {
            return fit((solid) => {
              const [spared, unseen] = [skip(solid), faint(solid)];
              return (e) => spared(e) || unseen(e);
            });
          } catch {
            return null;
          }
        };
        let made;
        try {
          made = fit(skip);
          if (made.less) {
            const other = withoutFaint();
            if (other && other.used > made.used) made = other;
          }
        } catch (err) {
          made = withoutFaint() ?? filletSome(s, asked, { edges, skip }, num);
          if (!made) throw err;
        }
        if (asked < wanted && !made.some) return { ...made, less: null, tight: lessRound(made.used, wanted, t) };
        less = made.less ?? less;
        return made;
      } catch (err) {
        failed = `its edges were left sharp: ${reason(err, f, 'round')}`;
        return { solid: s, used: 0 };
      }
    }));
    if (failed || less) warn(failed ?? less);
    return out;
  }

  // Whether the rounding of a loft that is open along its length runs over the rim of a closed end. It goes on along
  // a smooth outline, so round corners lead it from the other edges of the end onto the one at the open side. There a
  // radius larger than the wall takes the whole end of the wall away. Not where the end reaches as far out as the open
  // side does anywhere: opening() takes the rounding there for a part of that side.
  function roundsOverRim(body, f, at, num) {
    if (f.type !== 'loft' || (f.op ?? 'add') !== 'add' || halved(f, num, body, at)) return false;
    const { dir } = axisOf(f.axis);
    const isOpen = opening(body, f.hollow.open);
    const rims = body.faces.filter((face) => face.geomType !== 'PLANE' && isOpen(face)).map((face) => ({ face, edges: face.edges }));
    const sides = [f.hollow.open ?? '+Z'].flat().map((side) => axisOf(side));
    const lids = rims.length ? body.faces.filter((face) => face.geomType === 'PLANE' && !isOpen(face) && Math.abs(dot(unit(face.normalAt().toTuple()), dir)) > 0.999) : [];
    return lids.some((lid) => {
      const edges = lid.edges.map((edge) => ({ edge, ends: [0, 1].map((k) => ({ p: edge.pointAt(k).toTuple(), way: unit(edge.tangentAt(k).toTuple()) })) }));
      const runsOn = ({ edge, ends }) => edges.some((o) => !o.edge.isSame(edge)
        && ends.some((a) => o.ends.some((b) => dist(a.p, b.p) < TOL && Math.abs(dot(a.way, b.way)) > 1 - 1e-6)));
      const shared = edges.flatMap((e) => rims.filter(({ edges: own }) => own.some((x) => x.isSame(e.edge))).map(({ face }) => {
        const p = e.edge.pointAt(0.5).toTuple();
        const out = unit(face.normalAt(p).toTuple());
        const side = sides.reduce((a, b) => (dot(b.dir, out) > dot(a.dir, out) ? b : a));
        // The rounding reaches in by its radius times 1 - cos of the angle between the two, and 15 % of the wall may go.
        return { side, face, level: dot(p, side.dir), eats: dot(out, unit(lid.normalAt().toTuple())) < 0.85 && runsOn(e) };
      }));
      return sides.some((side) => {
        const own = shared.filter((e) => e.side === side);
        if (!own.some(({ eats }) => eats)) return false;
        const reach = Math.max(...own.map(({ face }) => boxOf(face)[side.sign > 0 ? 1 : 0]['XYZ'.indexOf(side.letter)] * side.sign));
        return Math.max(...own.map(({ level }) => level)) < reach - 0.01;
      });
    });
  }

  const SLOPE_SHARE = 0.15;
  const openings = new WeakMap(); // body -> sides -> what opening() gave, as looking for them is slow

  let flatOnly = []; // the letters of the sides whose slopes stay closed for now
  let tookSlope = false; // whether an opening with a slope in it was asked for

  // Tells which faces to open for the named sides: the flat ones at the very
  // outside, or on a side without one its slanted flat faces, and the slopes that go
  // on from either, or else the curved ones that mostly face that way and reach furthest.
  function opening(body, sides) {
    const known = openings.get(body) ?? openings.set(body, new Map()).get(body);
    const key = [sides ?? '+Z'].flat().join();
    if (!known.has(key)) known.set(key, findOpening(body, sides));
    tookSlope ||= known.get(key).slopes === true;
    return known.get(key);
  }

  // Does `make` with the slopes on these sides closed. A body whose opening is looked up in there keeps that one.
  function withoutSlopes(letters, make) {
    const before = flatOnly;
    flatOnly = [...before, ...letters];
    try {
      return make();
    } finally {
      flatOnly = before;
    }
  }

  // At the ends of a loft a slanted face is one of its walls, and not a slope of the open side.
  const loftLetters = (steps) => steps.filter(({ type }) => type === 'loft').map(({ axis }) => axisOf(axis).letter);

  // Does `make`, which hollows these bodies, and once more with the slopes closed where it fails with them open.
  function openSlopes(bodies, f, warn, make) {
    const before = tookSlope;
    tookSlope = false;
    try {
      return make();
    } catch (err) {
      if (!tookSlope) throw err;
      bodies.forEach((body) => openings.delete(body));
      let made;
      try {
        made = withoutSlopes(['X', 'Y', 'Z'], make);
      } catch {
        throw err;
      }
      warn(`the slanted part of its open side stayed closed: ${reason(err, f, 'hollow')}`);
      return made;
    } finally {
      tookSlope = before;
    }
  }

  function keepOpening(body, sides, faces) {
    const known = openings.get(body) ?? openings.set(body, new Map()).get(body);
    known.set([sides ?? '+Z'].flat().join(), (face) => faces.some((x) => x.isSame(face)));
  }

  function findOpening(body, sides) {
    const flat = body.faces.filter((face) => face.geomType === 'PLANE');
    let slopes = false;
    const withSlopes = (faces, ax) => {
      const more = flatOnly.includes(ax.letter) ? [] : slopesFrom(body, flat, faces, ax.dir);
      slopes ||= more.length > 0;
      return [...faces, ...more];
    };
    const open = [sides ?? '+Z'].flat().map((o) => axisOf(o)).flatMap((ax) => {
      const k = 'XYZ'.indexOf(ax.letter);
      const end = ax.sign > 0 ? 1 : 0;
      const slope = (face) => dot(unit(face.normalAt().toTuple()), ax.dir);
      const square = flat.filter((face) => Math.abs(slope(face)) > 0.999).map((face) => ({ face, level: face.center.toTuple()[k] * ax.sign }));
      const top = Math.max(...square.map(({ level }) => level));
      // The exact box of a curved face is slow, so only one that may reach past the flat ones is measured.
      const past = (box) => box[end][k] * ax.sign > top + 0.01;
      if (square.length && !body.faces.some((face) => past(looseBox(face)) && past(quickBox(face)) && past(boxOf(face)))) {
        return withSlopes(square.filter(({ level }) => level > top - 0.01).map(({ face }) => face), ax);
      }
      const slanted = flat.filter((face) => slope(face) > 0.7);
      if (slanted.length) return withSlopes(slanted, ax);
      // Which way a curved face looks and how far it reaches are slow to tell, so not where even its quick box ends short of another.
      const curved = [];
      let furthest = -Infinity;
      const list = body.faces.filter((face) => face.geomType !== 'PLANE').map((face) => ({ face, most: looseBox(face)[end][k] * ax.sign }));
      for (const { face, most } of list.sort((a, b) => b.most - a.most)) {
        if (most < furthest - 0.01) break;
        if (!(facing(face, ax.dir) > 0.6)) continue;
        const reach = boxOf(face)[end][k] * ax.sign;
        curved.push({ face, reach });
        furthest = Math.max(furthest, reach);
      }
      return curved.filter(({ reach }) => reach > furthest - 0.01).map(({ face }) => face);
    });
    return Object.assign((face) => open.some((x) => x.isSame(face)), { slopes });
  }

  // The flat faces that go on from these open ones, from face to face or over a bend, and mostly face along `dir`
  // too, with those bends. A slope has to run across more than SLOPE_SHARE of the body, or else it is a chamfer.
  // One that is drawn in several short stretches counts as a whole.
  function slopesFrom(body, flat, open, dir) {
    const isOpen = (face) => open.some((x) => x.isSame(face));
    const about = (face) => ({ face, out: unit(face.normalAt().toTuple()), edges: face.edges });
    const rest = flat.map(about).filter(({ face, out }) => dot(out, dir) > 0.7 && !isOpen(face));
    const from = open.map(about);
    if (!rest.length && from.every(({ out }) => dot(out, dir) > 0.999)) return [];
    // A bend meets them along its straight sides. The rounding of a rim only ends at one, in an arc.
    const bends = body.faces.filter((face) => face.geomType === 'CYLINDRE' && facing(face, dir) > 0.6)
      .map((face) => ({ face, edges: face.edges.filter((e) => e.geomType === 'LINE') }));
    const meets = (a, b) => a.edges.some((e) => b.edges.some((x) => x.isSame(e)));
    const joins = (a, b) => meets(a, b) || bends.some((bend) => meets(a, bend) && meets(bend, b));
    const spread = (list, start) => {
      const found = [...start];
      for (const one of found) found.push(...list.filter((x) => !found.includes(x) && joins(one, x)));
      return found;
    };
    const box = once(() => body.boundingBox.bounds); // slow on a rounded body
    const isWide = (one) => {
      const across = add(one.out, dir, -dot(one.out, dir));
      if (size(across) < 0.05) return true; // it lies square to the side, further in
      const lean = unit(across);
      const alike = rest.filter(({ out }) => dot(out, one.out) > 0.9 && Math.abs(dot(cross(out, one.out), dir)) < 1e-3);
      const reach = spread(alike, [one]).flatMap(({ edges }) => edges.flatMap((e) => [0, 0.25, 0.5, 0.75, 1].map((k) => dot(e.pointAt(k).toTuple(), lean))));
      const [low, high] = box();
      const whole = lean.reduce((sum, v, k) => sum + Math.abs(v) * (high[k] - low[k]), 0);
      return Math.max(...reach) - Math.min(...reach) > SLOPE_SHARE * whole + TOL;
    };
    const all = spread(rest.filter(isWide), from);
    const over = all.some(({ out }) => dot(out, dir) <= 0.999) ? bends.filter((bend) => all.filter((one) => meets(one, bend)).length > 1) : [];
    return [...all.slice(from.length), ...over].map(({ face }) => face);
  }

  // Tells which edges lie around the faces to open.
  function onRim(body, sides) {
    const rim = body.faces.filter(opening(body, sides)).flatMap((face) => face.edges);
    return (e) => rim.some((x) => x.isSame(e));
  }

  function hollow(body, f, num, isOpen = opening(body, f.open)) {
    const t = num(f.t);
    if (!(t > 0)) throw new Error('wall must be more than 0');
    if (!body.faces.some(isOpen)) throw new Error('no flat face to open on that side');
    return body.shell(t, (ff) => ff.when(({ element }) => isOpen(element)));
  }

  const tangent = (f, g, p) => dot(unit(f.normalAt(p).toTuple()), unit(g.normalAt(p).toTuple())) > 0.9998;

  // The rounded corners of an extruded outline that run smoothly into an open
  // face. OpenCascade cannot open a face up to such a corner. For each: `fill`
  // makes the corner sharp again, and `wall` is what must stay behind the rounding
  // (nothing where it lies between two open faces).
  function roundedCorners(body, isOpen, t) {
    const faces = body.faces.map((face) => ({ face, edges: face.edges }));
    return faces.flatMap(({ face, edges }) => {
      if (face.geomType !== 'CYLINDRE' || edges.length !== 4) return [];
      const next = edges.map((e) => faces.find((o) => o.face !== face && o.edges.some((x) => x.isSame(e))));
      const smooth = edges.map((e, i) => next[i] && tangent(face, next[i].face, e.pointAt(0.5)));
      if (!next.some((o, i) => smooth[i] && isOpen(o.face))) return [];
      const [arc, end] = edges.filter((e) => e.geomType === 'CIRCLE');
      if (!end) return [];
      const [a, mid, b] = [0, 0.5, 1].map((v) => arc.pointAt(v).toTuple());
      const out = unit(face.normalAt(mid).toTuple());
      const half = between(a, b);
      const rise = dot(add(mid, half, -1), out);
      if (!(rise > 1e-6)) return []; // bends inwards
      const rad = (rise ** 2 + dist(a, half) ** 2) / (2 * rise);
      if (rise > rad - 1e-6) return []; // half a turn or more: its sides never meet
      const center = add(mid, out, -rad);
      const tip = add(center, out, rad ** 2 / (rad - rise));
      const along = new r.Vector(add(between(end.startPoint.toTuple(), end.endPoint.toTuple()), half, -1));
      const prism = (lines) => r.basicFaceExtrusion(r.makeFace(r.assembleWire([r.makeThreePointArc(a, mid, b), ...lines])), along);
      const fill = prism([r.makeLine(b, tip), r.makeLine(tip, a)]);
      if (next.every((o, i) => !smooth[i] || isOpen(o.face))) return [{ fill }];
      const inward = (p) => add(p, add(center, p, -1), t / rad);
      const wall = t < rad - 1e-6
        ? prism([r.makeLine(b, inward(b)), r.makeThreePointArc(inward(b), inward(mid), inward(a)), r.makeLine(inward(a), a)])
        : prism([r.makeLine(b, center), r.makeLine(center, a)]);
      return [{ fill, wall }];
    });
  }

  const tooThick = (t) => new Error(`a wall of ${+t.toFixed(2)} mm does not fit`);

  // Points along the edges of a face, about `step` apart. Each has the way to points next to it on its edge.
  const alongEdges = (face, step) => face.edges.flatMap((e) => {
    const [least, most] = e.geomType === 'LINE' ? [2, 8] : [12, 24];
    const long = e.length;
    const n = Math.min(most, Math.max(least, Math.ceil(long / step)));
    const on = (k) => (k < 0 || k > 1 ? null : e.pointAt(k).toTuple());
    return Array.from({ length: n + 1 }, (_, i) => ({ at: on(i / n), beside: ([x]) => on(i / n + x / long) }));
  });

  // The triangles of a face or a body, each as its three corners, at most `off` from it.
  function trianglesOf(face, off) {
    const { vertices, triangles } = face.mesh({ tolerance: off, angularTolerance: 0.5 });
    r.getOC().BRepTools.Clean(face.wrapped, false); // a coarse mesh would make the boxes of the body inexact
    const corners = Array.from({ length: vertices.length / 3 }, (_, i) => vertices.slice(i * 3, i * 3 + 3));
    return Array.from({ length: triangles.length / 3 }, (_, i) => [0, 1, 2].map((k) => corners[triangles[i * 3 + k]]));
  }

  // Tells whether a point is at least `away` from all of these triangles, which lie within `box`.
  function clearOf(triangles, [low, high], away) {
    const boxes = new Float64Array(triangles.length * 6); // in one row, as this is asked thousands of times
    triangles.forEach(([a, b, c], i) => [0, 1, 2].forEach((k) => {
      boxes[i * 6 + k] = Math.min(a[k], b[k], c[k]) - away;
      boxes[i * 6 + k + 3] = Math.max(a[k], b[k], c[k]) + away;
    }));
    return (p) => {
      const [x, y, z] = p;
      if (p.some((v, k) => v < low[k] - away || v > high[k] + away)) return true;
      for (let i = 0; i < boxes.length; i += 6) {
        if (x >= boxes[i] && x <= boxes[i + 3] && y >= boxes[i + 1] && y <= boxes[i + 4] && z >= boxes[i + 2] && z <= boxes[i + 5]
          && toTriangle(p, triangles[i / 6]) < away) return false;
      }
      return true;
    };
  }

  // Points spread over a face, one for each cube of `step`: from its triangles and between the far corners of those.
  function across(triangles, foot, step) {
    const found = new Map();
    const keep = (p, exact) => {
      const cube = p.map((v) => Math.floor(v / step)).join();
      if (!found.has(cube)) found.set(cube, exact ? p : foot(p)?.at ?? p);
    };
    const split = (a, b, c) => {
      const [far, p, q, o] = [[a, b, c], [b, c, a], [c, a, b]].map(([x, y, z]) => [dist(x, y), x, y, z]).sort((x, y) => y[0] - x[0])[0];
      if (far <= step) return;
      const mid = between(p, q);
      keep(mid, false);
      split(p, mid, o);
      split(mid, q, o);
    };
    triangles.flat().forEach((p) => keep(p, true));
    triangles.forEach((abc) => split(...abc));
    return [...found.values()];
  }

  // Finds the nearest point on the surface of a face, or null where that lies past its ends.
  // Remembers its answers, because faces next to each other share the points on their edges.
  function footOn(face) {
    const oc = r.getOC();
    const used = [];
    const ready = once(() => { // slow, and not every face needs it
      const surface = oc.BRep_Tool.Surface(face.wrapped);
      const { UMin, UMax, VMin, VMax } = oc.BRepTools.UVBounds(face.wrapped, 0, 0, 0, 0);
      const tool = new oc.GeomAPI_ProjectPointOnSurf();
      used.push(tool, surface);
      tool.Init(surface, UMin, UMax, VMin, VMax, oc.Extrema_ExtAlgo.Extrema_ExtAlgo_Tree);
      return { tool, surface, box: [[UMin, UMax], [VMin, VMax]] };
    });
    const known = new Map();
    const foot = (p) => {
      const key = p.map((v) => v.toFixed(6)).join();
      if (!known.has(key)) known.set(key, project(p));
      return known.get(key);
    };
    const project = (p) => {
      const { tool } = ready();
      const from = new oc.gp_Pnt(...p);
      try {
        tool.Perform(from);
        if (!tool.IsDone() || !tool.NbPoints()) return null;
        const near = tool.NearestPoint();
        const at = [near.X(), near.Y(), near.Z()];
        near.delete();
        return { at, away: dist(p, at) };
      } finally {
        from.delete();
      }
    };
    // The way to the points around one on the face, about so many mm along its two directions. Null past its ends.
    const around = (p) => {
      if (!foot(p)) return null;
      const { tool, surface, box } = ready();
      const from = new oc.gp_Pnt(...p);
      tool.Perform(from);
      from.delete();
      const { U, V } = tool.LowerDistanceParameters();
      const value = (uv) => {
        const at = surface.Value(...uv);
        const out = [at.X(), at.Y(), at.Z()];
        at.delete();
        return out;
      };
      const middle = value([U, V]);
      const scale = box.map(([low, high], k) => {
        const by = (high - low) * ([U, V][k] > (low + high) / 2 ? -1e-3 : 1e-3);
        return Math.abs(by) / dist(middle, value([U, V].map((v, i) => (i === k ? v + by : v))));
      });
      if (!scale.every(Number.isFinite)) return null; // the tip of a face, where one direction has no length
      return (step) => {
        const uv = [U, V].map((v, k) => v + step[k] * scale[k]);
        return uv.every((v, k) => v >= box[k][0] && v <= box[k][1]) ? value(uv) : null;
      };
    };
    const done = () => used.forEach((x) => x.delete());
    return { foot, around, done };
  }

  // A face made ready for gapBetween, with points along its edges and, with `inside`, all over it.
  // `few` are some of them that are quick to get. A point `clear` of its mesh needs no look at the face itself.
  function gauged(face, enough, inside) {
    const off = MESH * enough;
    const { foot: find, around, done } = footOn(face);
    const feet = new Map(); // faces that meet share the points along their edge
    const foot = (p) => {
      const key = p.map((v) => v.toFixed(6)).join();
      if (!feet.has(key)) feet.set(key, find(p));
      return feet.get(key);
    };
    const triangles = trianglesOf(face, off);
    const corners = triangles.flat();
    const box = corners.length
      ? [Math.min, Math.max].map((end) => [0, 1, 2].map((k) => corners.reduce((v, p) => end(v, p[k]), corners[0][k])))
      : face.boundingBox.bounds;
    const step = Math.max(enough, dist(...box) / 8);
    const spots = alongEdges(face, step);
    const edges = spots.map(({ at }) => at);
    const few = [...edges, ...(inside ? triangles.map(([p]) => p) : [])].filter((_, i) => i % 16 === 0);
    const all = once(() => (inside ? [...edges, ...across(triangles, foot, step)] : edges));
    const clear = triangles.length ? clearOf(triangles, box, enough + 2 * off) : () => false;
    // The points to look closer from.
    const starts = once(() => [...spots, ...all().slice(edges.length).map((at) => ({ at }))]);
    return { face, foot, around, done, few: () => few, all, clear, starts, step };
  }

  // The distance between two gauged faces, from their points where these come nearest and on from there
  // over the faces themselves. That is as exact as measuring the faces, which is slow on free ones.
  // The nearest spot lies at most `slack` closer than the points beside it.
  function nearest(a, b, slack) {
    const ELEMENTARY = ['PLANE', 'CYLINDRE', 'CONE', 'SPHERE', 'TORUS'];
    const exact = () => r.measureDistanceBetween(a.face, b.face);
    if ([a, b].every(({ face }) => ELEMENTARY.includes(face.geomType))) return exact();
    const spots = [[a, b], [b, a]].flatMap(([from, to]) => from.starts().filter(({ at }) => !to.clear(at))
      .map((spot) => ({ ...spot, from, to, away: to.foot(spot.at)?.away ?? Infinity })))
      .filter(({ away }) => away < Infinity).sort((x, y) => x.away - y.away);
    const starts = [];
    for (const spot of spots) {
      if (starts.length === 3 || spot.away > spots[0].away + slack) break;
      if (starts.every(({ at }) => dist(at, spot.at) > Math.max(a.step, b.step))) starts.push(spot);
    }
    if (!starts.length) return exact();
    const found = starts.map(({ at, beside, from, to }) => {
      const place = beside ?? from.around(at) ?? (() => null);
      const spot = (step) => (step.some(Boolean) ? place(step) : at);
      const { x, v: away } = lowest((step) => { const p = spot(step); return (p && to.foot(p)?.away) ?? Infinity; }, beside ? 1 : 2, from.step / 4, TOL * 50);
      const p = spot(x);
      return { away, ends: [[from, p], [to, to.foot(p).at]] };
    }).sort((x, y) => x.away - y.away)[0];
    // A foot may lie on the surface of a face but past its edges.
    return found.ends.every(([{ face }, p]) => r.measureDistanceBetween(r.makeVertex(p), face) < TOL) ? found.away : exact();
  }

  // The least distance between two lists of gauged faces, or `enough` when it is no less than that.
  // Points on both tell which two faces may be closer, and only those are looked at closely.
  // `slack` more than 0 measures near misses as well: the nearest spot may lie between two points.
  function gapBetween(as, bs, enough, { which = 'all', slack = -TOL } = {}) {
    const least = (a, b) => a[which]().reduce((min, p) => {
      if (b.clear(p)) return min;
      return Math.min(min, b.foot(p)?.away ?? b[which]().reduce((v, q) => Math.min(v, dist(p, q)), Infinity));
    }, Infinity);
    const close = as.flatMap((a) => bs.map((b) => ({ a, b, away: Math.min(least(a, b), least(b, a)) })))
      .filter(({ away }) => away < enough + slack).sort((x, y) => x.away - y.away);
    let gap = enough;
    for (const { a, b, away } of close) {
      if (away > gap + slack) break;
      gap = Math.min(gap, nearest(a, b, Math.max(slack, enough * 0.01)));
    }
    return gap;
  }

  // Measures the wall between the faces outside and one space inside after another, up to `enough`.
  // With `quick`, a few points come first: a wall they find too thin needs no closer look.
  // `slack` is for gapBetween.
  function wallGauge(outside, enough, slack) {
    const outer = outside.map((face) => gauged(face, enough, false));
    const free = (list) => list.forEach(({ done }) => done());
    const gap = (inside, quick) => {
      const inner = inside.map((face) => gauged(face, enough, true));
      const first = quick ? gapBetween(outer, inner, enough, { which: 'few', slack }) : enough;
      const least = first < enough ? first : gapBetween(outer, inner, enough, { slack });
      free(inner);
      return least;
    };
    return { gap, done: () => free(outer) };
  }

  // The faces around the space inside. The rest of a hollow body is its outside and its `rims`,
  // which lie in the open faces.
  function insideOf(body, solid, open) {
    const flat = open.map((face) => ({ at: face.center.toTuple(), out: unit(face.normalAt().toTuple()) }));
    const rims = [];
    const inner = [];
    for (const face of solid.faces) {
      const lies = ({ at, out }) => Math.abs(dot(add(face.center.toTuple(), at, -1), out)) < TOL && Math.abs(dot(unit(face.normalAt().toTuple()), out)) > 0.9999;
      if (face.geomType === 'PLANE' && flat.some(lies)) rims.push(face);
      else if (!body.faces.some((x) => x.isSame(face))) inner.push(face);
    }
    // Past an open face the space inside would be outside the body. A curved one does not tell.
    const within = open.every((face) => face.geomType === 'PLANE') && inner.every((face) => face.edges.every((e) => [0, 0.5, 1].every((v) => {
      const p = e.pointAt(v).toTuple();
      return flat.every(({ at, out }) => dot(add(p, at, -1), out) < TOL);
    })));
    return { inner, rims, within };
  }

  // Sews faces to a solid, far quicker than a cut, or takes the solid that `make` gives.
  // Null unless it is sound and has the volume.
  // `volume` is measured on other faces, and on flat ones with a curved outline that is only right
  // to a few parts in 100,000 of all the space they are around, which is `around`.
  function sewn(make, volume, around = volume) {
    try {
      const made = make();
      const solid = Array.isArray(made) ? r.makeSolid(made) : made;
      return Math.abs(volumeOf(solid) - volume) < around * 1e-4 && sound(solid) ? solid : null;
    } catch {
      return null;
    }
  }

  // Whether two faces lie in the same place, though each belongs to another body.
  const isAlike = (a, b) => a.geomType === b.geomType && dist(a.center.toTuple(), b.center.toTuple()) < TOL;

  // The outlines of the openings in the rims of a hollow body.
  function mouths({ inner, rims }) {
    const edges = inner.flatMap((face) => face.edges);
    return rims.flatMap((rim) => rim.wires).filter((w) => w.edges.every((e) => edges.some((x) => x.isSame(e))));
  }

  // Takes the space inside `plain` out of a solid with rounded edges. With `shut` no side is open.
  // The `rims` of parts that come from the space itself, and not from walls, are its `lids`: these may go on from one
  // open side to the next. Where `plain` is `smooth`, no two of its faces run on in one another, and looking for such is slow.
  // `pieces` are what the space was made of, see roundedSpace(). Where its ways out cross more than the open faces,
  // only those are cut out, and the rest of the space is sewn on: far quicker than cutting out all of it.
  function without(solid, plain, isOpen, shut = false) {
    const { parts, pieces } = plain;
    // Sewing makes one shell only, and around a space closed all round there are two.
    if (shut || (parts && !solid.faces.some(isOpen))) {
      const space = plain.space();
      const made = space.solids.length === 1 ? sewn(() => around(solid, space), volumeOf(solid) - volumeOf(space), volumeOf(solid)) : null;
      if (made) return made;
    }
    return (parts && sewn(() => {
      if (parts.lids && solid.faces.filter(isOpen).every((face) => face.geomType === 'PLANE')) {
        const open = solid.faces.filter(isOpen);
        const left = open.flatMap((face) => alongFaces('BRepAlgoAPI_Cut', face, parts.rims, false, false).faces);
        const area = (faces) => faces.reduce((sum, face) => sum + r.measureArea(face), 0);
        if (area(open) - area(parts.rims) - area(left) < -TOL) throw new Error('its opening goes on past the open faces');
        return [...solid.faces.filter((face) => !isOpen(face)), ...left, ...parts.inner];
      }
      const holes = mouths(parts);
      if (!holes.length) throw new Error('its opening goes on from one side to the next');
      const rims = solid.faces.filter(isOpen).flatMap((face) => {
        const [at, out] = [face.center.toTuple(), unit(face.normalAt().toTuple())];
        const own = holes.filter((w) => (face.geomType === 'PLANE' ? Math.abs(dot(add(w.startPoint.toTuple(), at, -1), out)) < TOL
          : r.measureDistanceBetween(r.makeVertex(w.startPoint.toTuple()), face) < TOL));
        if (!own.length) return face;
        const holed = r.addHolesInFace(face, own);
        // A hole that reaches the edge of the face leaves pieces of it.
        if (face.geomType === 'PLANE' && !sound(holed)) return own.reduce((left, w) => alongFaces('BRepAlgoAPI_Cut', left, r.makeFace(w), false, false), face).faces;
        // On a curved face a hole that runs the wrong way round adds to it.
        return r.measureArea(holed) < r.measureArea(face) ? holed : r.addHolesInFace(face, own.map((w) => r.cast(w.wrapped.Reversed())));
      });
      return [...solid.faces.filter((face) => !isOpen(face)), ...rims, ...parts.inner];
    }, volumeOf(solid) - parts.volume, volumeOf(solid))) ?? (pieces && sewn(() => {
      const left = takeOut(solid, pieces.mouths, false).faces.filter((face) => !pieces.floors.some((floor) => isAlike(face, floor)));
      return [...left, ...pieces.core];
    }, volumeOf(solid) - volumeOf(plain.space()), volumeOf(solid))) ?? takeOut(solid, plain.space(), !plain.smooth);
  }

  // Cuts the space inside, or a list of solids at once, out of a body, or one body out of another close to it. Hollow walls run close
  // to each other all over, so the boxes along the axes of most faces meet. Boxes that lie along the
  // faces rule out far more pairs. For a small simple tool they cost more than they save: then `boxes` is false.
  const takeOut = (body, space, simplify) => alongFaces('BRepAlgoAPI_Cut', body, space, simplify);

  // What two such bodies share.
  const sharedPart = (a, b) => alongFaces('BRepAlgoAPI_Common', a, b, false);

  function alongFaces(how, body, space, simplify = true, boxes = true) {
    const oc = r.getOC();
    const [from, tools, cutter] = [new oc.NCollection_List_TopoDS_Shape(), new oc.NCollection_List_TopoDS_Shape(), new oc[how]()];
    try {
      from.Append(body.wrapped);
      for (const { wrapped } of [space].flat()) tools.Append(wrapped);
      cutter.SetArguments(from);
      cutter.SetTools(tools);
      cutter.SetUseOBB(boxes);
      cutter.Build();
      if (simplify) cutter.SimplifyResult(true, true, 1e-3);
      return r.cast(cutter.Shape());
    } finally {
      [cutter, from, tools].forEach((x) => x.delete());
    }
  }

  // Whether all these faces of a body are still whole once the space inside is taken out. One that comes out through
  // a wall leaves a hole in it. This also tells where the space goes on out of a curved open side.
  function leavesWhole(faces, out) {
    const left = out.faces;
    return faces.every((face) => left.some((x) => x.isSame(face)));
  }

  // The same as insideOf() and the volume taken, for without(), where the open sides may be curved: `closed` are the
  // faces of the body that are still whole in `out`, and only a rim shares an edge with them.
  function partsOf(body, out, closed) {
    const edges = closed.flatMap((face) => face.edges);
    const isRim = (face) => face.edges.some((e) => edges.some((x) => x.isSame(e)));
    const { true: rims = [], false: inner = [] } = Object.groupBy(out.faces.filter((face) => !closed.some((x) => x.isSame(face))), isRim);
    return { inner, rims, volume: volumeOf(body) - volumeOf(out) };
  }

  // Whether two lists of shapes stay at least `limit` apart. Two points at just that distance,
  // far beyond `size` from the origin, go along: OpenCascade then skips every face and edge
  // whose quick boxes are not nearer than that, instead of measuring all of them exactly.
  function staysClear(some, others, limit, size) {
    if (!(limit > 0)) return true;
    const withPoint = (list, x) => r.makeCompound([...list, r.makeVertex([x, 0, 0])]);
    const far = 3 * (size + limit);
    return r.measureDistanceBetween(withPoint(some, far), withPoint(others, far + limit)) > limit - 1e-6;
  }

  // Whether the space inside keeps its distance from every closed face. `parts` comes from insideOf.
  // Points on the faces tell it quickly; where they don't, the space itself is measured. `gap` is what
  // a wallGauge up to t - TOL found between just these faces, if that was done already.
  function keepsWall(body, out, parts, space, isOpen, t, gap) {
    const closed = body.faces.filter((face) => !isOpen(face));
    const taken = volumeOf(body) - volumeOf(out);
    const measured = () => {
      const gauge = wallGauge(closed, t - TOL);
      const found = gauge.gap(parts.inner);
      gauge.done();
      return found;
    };
    if (parts.inner.length && parts.within && volumeOf(out) > 0 && taken > 1e-6 && (gap ?? measured()) >= t - TOL) return true;
    if (!(volumeOf(space()) > 1e-6)) return false;
    const size = Math.max(...boxOf(body).flat().map(Math.abs));
    return staysClear(closed, [space().clone()], t - TOL, size);
  }

  // A wall that is too thick can come back solid, broken or inside out instead
  // of failing, so check the result. `space` is made only when it is asked for.
  function hollowed(body, f, num) {
    const t = num(f.t);
    const out = hollow(body, f, num);
    const isOpen = opening(body, f.open);
    const cut = once(() => body.cut(out));
    const parts = insideOf(body, out, body.faces.filter(isOpen));
    if (!sound(out) || !keepsWall(body, out, parts, cut, isOpen, t)) throw tooThick(t);
    const volume = volumeOf(body) - volumeOf(out);
    const space = once(() => sewnSpace(parts, volume) ?? cut());
    return { out, space, parts: { ...parts, volume } };
  }

  // The space inside a hollow body, sewn from the faces around it. `parts` comes from insideOf.
  const sewnSpace = (parts, volume) => sewn(() => [...parts.inner, ...mouths(parts).map((w) => r.makeFace(w))], volume);

  // What hollowing took out of `whole` to leave `made`. Cutting those from each other is slow, as their
  // faces lie on each other all over. The `space` that the hollowing used is only the same when
  // none of it is outside the body, and then it has the volume that was taken.
  function takenOut({ whole, made, space }, open) {
    const volume = volumeOf(whole) - volumeOf(made);
    try {
      const known = space?.();
      if (known && Math.abs(volumeOf(known) - volume) < volume * 1e-5) return known;
      if (isClosed({ open })) return enclosed(made);
      const sewed = sewnSpace(insideOf(whole, made, whole.faces.filter(opening(whole, open))), volume);
      if (sewed) return sewed;
    } catch {
      // the walls alone tell it
    }
    return spaceIn(whole, made);
  }

  // Straight cones on one axis: how far each section moves in and along the axis
  // so that the slanted walls on both sides of it are `t` thick.
  function coneMoves(secs, t) {
    const out = secs.slice(1).map((b, i) => { // the way out of the side after each section, as [across, along]
      const [rise, grow] = [b.h - secs[i].h, b.rad - secs[i].rad];
      return unit([Math.abs(rise), -grow * Math.sign(rise)]);
    });
    return secs.map((_, i) => {
      const [a, b] = [out[i - 1], out[i]];
      if (!a || !b) return { by: t / (a ?? b)[0], up: 0 };
      const k = t / (1 + dot([...a, 0], [...b, 0]));
      return { by: k * (a[0] + b[0]), up: -k * (a[1] + b[1]) };
    });
  }

  // The rounded corners of an outline that get smaller when it is moved in: the way each points,
  // its radius, and half of its turn. Around a hole those are the corners that point into it.
  function shrinkingCorners(d) {
    return loops(d).flatMap(({ curves }, k) => {
      const spots = curves.flatMap((curve) => alongCurve(curve, 1));
      const area = spots.reduce((sum, [x, y], i) => sum + spots.at(i - 1)[0] * y - x * spots.at(i - 1)[1], 0);
      return curves.filter((curve) => curve.geomType === 'CIRCLE').flatMap((curve) => {
        const [a, b] = [curve.tangentAt(0), curve.tangentAt(1)];
        const turn = Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]) * Math.sign(area) * (k ? -1 : 1);
        if (turn < 0.01) return []; // bends the other way, or is a whole circle
        const [from, to] = [curve.firstPoint, curve.lastPoint];
        const rad = Math.hypot(to[0] - from[0], to[1] - from[1]) / (2 * Math.sin(turn / 2));
        const middle = curve.value((curve.firstParameter + curve.lastParameter) / 2);
        const [x, y] = unit([middle[0] - (from[0] + to[0]) / 2, middle[1] - (from[1] + to[1]) / 2, 0]);
        return [{ way: [x, y], rad, half: turn / 2 }];
      });
    });
  }

  // Whether a wall of `t` takes up a rounded corner of a loft anywhere along the space inside. That starts
  // `t` past a closed end, where a corner that grows from there on may be large enough already.
  function losesCorners(secs, isOpen, t) {
    const all = secs.map(({ d }) => shrinkingCorners(d));
    return all.some((corners, i) => corners.some(({ way, rad }) => {
      const k = i ? i - 1 : 1;
      const next = (i === 0 || i === secs.length - 1) && !isOpen(i) && all[k].find((c) => c.way[0] * way[0] + c.way[1] * way[1] > 0.999);
      return rad + (next ? (next.rad - rad) * Math.min(1, t / Math.abs(secs[k].h - secs[i].h)) : 0) < t + TOL;
    }));
  }

  // About how far the sections of a loft must move in so that its walls are `t` thick:
  // a wall that slants gets thinner than the move, and so does a dome that is lowered as far as it is narrowed.
  // `bent` looks at the slopes of a smooth loft itself, not only at those from section to section.
  function levelMove(secs, domes, t, bent) {
    const outlines = secs.map(({ d }) => loops(d)[0].curves);
    const lost = secs.map(({ d }) => shrinkingCorners(new r.Drawing(loops(d)[0])).filter(({ rad }) => rad < t + TOL));
    const flats = outlines.flat().filter((curve) => curve.geomType === 'LINE').flatMap((curve) => {
      const [x, y] = unit([...curve.tangentAt(0), 0]);
      return [[y, -x], [-y, x]];
    });
    const ways = [...Array.from({ length: 32 }, (_, i) => [Math.cos((i * Math.PI) / 16), Math.sin((i * Math.PI) / 16)]), ...flats, ...lost.flat().map(({ way }) => way)];
    // How far each outline comes in each direction, or NaN where only a sharp corner does: no wall faces that way.
    const reach = outlines.map((curves) => {
      const spots = curves.flatMap((curve) => alongCurve(curve, 16).map((at, i, all) => {
        const end = i === 0 ? 0 : i === all.length - 1 ? 1 : null;
        return { at, along: end === null ? null : unit([...curve.tangentAt(end), 0]) };
      }));
      return ways.map(([x, y]) => {
        const far = Math.max(...spots.map(({ at }) => at[0] * x + at[1] * y));
        const faces = spots.some(({ at, along }) => at[0] * x + at[1] * y > far - 1e-6 && (!along || Math.abs(along[0] * x + along[1] * y) < 0.01));
        return faces ? far : NaN;
      });
    });
    const heights = secs.map(({ h }) => h);
    // A smooth side is steeper at a section than straight on to the next one.
    const steps = !bent ? [] : secs.slice(1).map(({ h }, i) => [0, 0.5, 1].map((k) => {
      const [at, by] = [secs[i].h + (h - secs[i].h) * k, (h - secs[i].h) * 1e-4];
      const [a, b] = [at - by, at + by].map((v) => mixAt(heights, v));
      return b.map((v, j) => (v - a[j]) / (2 * by));
    }));
    const slope = (i, k) => {
      const straight = Math.abs((reach[i + 1][k] - reach[i][k]) / (secs[i + 1].h - secs[i].h));
      const own = (steps[i] ?? []).map((step) => Math.abs(step.reduce((sum, v, j) => sum + v * reach[j][k], 0)));
      return Math.max(straight, ...own.filter((v) => !Number.isNaN(v)));
    };
    const moves = secs.slice(1).flatMap((_, i) => ways.map((way, k) => {
      const move = t * Math.hypot(1, slope(i, k));
      const corners = [lost[i], lost[i + 1]].map((list) => list.find((c) => c.way[0] * way[0] + c.way[1] * way[1] > Math.cos(c.half) + 1e-6));
      if (!corners.every(Boolean)) return move;
      // The space has a sharp corner there, which goes back further than the sides do, and is nearest halfway round.
      const halfway = corners.some((c) => c.way[0] * way[0] + c.way[1] * way[1] > 1 - 1e-9);
      return halfway ? Math.max(...corners.map(({ rad, half }) => rad + (move - rad) * Math.cos(half))) : t;
    }));
    const arc = (wide, high) => Array.from({ length: 61 }, (_, i) => {
      const turn = (i / 60) * DOME.at(-1) * (Math.PI / 180);
      return [wide * Math.cos(turn), (high * Math.sin(turn)) / Math.sin(DOME.at(-1) * (Math.PI / 180))];
    });
    const toLine = (p, a, b) => {
      const [x, y] = [b[0] - a[0], b[1] - a[1]];
      const k = Math.min(1, Math.max(0, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y)));
      return Math.hypot(a[0] + k * x - p[0], a[1] + k * y - p[1]);
    };
    const needs = domes.flatMap((high, i) => {
      if (!high) return [];
      const [x, y] = secs.at(-i).d.boundingBox.center;
      const wide = reach.at(-i).map((v, k) => v - ways[k][0] * x - ways[k][1] * y).filter((v) => !Number.isNaN(v));
      if (!wide.length) return [];
      return [Math.min(...wide), Math.max(...wide)].map((half) => {
        const outer = arc(half, high);
        let by = t;
        for (let n = 0; n < 8 && by < Math.min(half, high); n++) {
          const gap = Math.min(...arc(half - by, high - by).map((p) => Math.min(...outer.slice(1).map((q, j) => toLine(p, outer[j], q)))));
          if (gap > t - TOL / 10) break;
          by *= t / gap;
        }
        return by;
      });
    });
    return Math.max(t, ...moves.filter((v) => !Number.isNaN(v)), ...needs);
  }

  // Whether the sections of a loft are turned against each other and their sides run smoothly into one another.
  // OpenCascade's shell seldom fits such a loft: it takes long to fail, or even breaks the engine.
  function twistsSoftly(secs) {
    const outlines = secs.map(({ d }) => loops(d)[0]?.curves ?? []);
    if (new Set(outlines.map((curves) => curves.length)).size > 1) return false;
    const turns = outlines.slice(1).map((curves, i) => curves.map((curve, k) => {
      const [a, b] = [outlines[i][k].tangentAt(0.5), curve.tangentAt(0.5)];
      return Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]);
    }));
    return turns.some((list) => [1, -1].some((way) => list.every((turn) => turn * way > 0.01)))
      && outlines.some((curves) => curves.some((curve, k) => turnAt(curves.at(k - 1), curve) < 1e-3));
  }

  // How much of each section is in the surface of a loft at `v`, with the sections at `places`:
  // it is one polynomial through them all, which for two sections is a straight line.
  const mixAt = (places, v) => places.map((p, i) => places.reduce((k, q, j) => (j === i ? k : (k * (v - q)) / (p - q)), 1));

  // How far the sections of a twisted loft must move in so that its walls are `t` thick. Between two sections
  // the walls slant and the space comes nearer to them. The `sides` of the body tell which points of the
  // sections belong together, so where the space will run is known without making it, which would be slow.
  // `heights` are those of the sections, `ends` those the space runs between, and `heightOf` gives that of a point.
  // Null when the sides do not tell.
  function twistMove(sides, dir, heightOf, heights, ends, t) {
    const oc = r.getOC();
    const [low, high] = [Math.min(...ends) - TOL, Math.max(...ends) + TOL];
    const used = [];
    try {
      const spots = sides.flatMap((face) => {
        const surface = oc.BRep_Tool.Surface(face.wrapped);
        const tools = [new oc.gp_Pnt(), new oc.gp_Vec(), new oc.gp_Vec()];
        used.push(surface, ...tools);
        const { uMin, uMax, vMin, vMax } = face.UVBounds;
        const look = (u, v) => {
          surface.D1(u, v, ...tools);
          return tools.map((x) => [x.X(), x.Y(), x.Z()]);
        };
        const level = (v) => heightOf(look((uMin + uMax) / 2, v)[0]);
        const [first, last] = [level(vMin), level(vMax)];
        const levels = (list) => list.filter((h) => h > Math.min(first, last) - TOL && h < Math.max(first, last) + TOL).map((h) => {
          let [a, b] = [vMin, vMax];
          for (let i = 0; i < 40; i++) {
            const middle = (a + b) / 2;
            if ((level(middle) < h) === (first < last)) a = middle;
            else b = middle;
          }
          return (a + b) / 2;
        }).sort((a, b) => a - b);
        const places = levels(heights);
        const middle = look((uMin + uMax) / 2, (vMin + vMax) / 2);
        const out = Math.sign(dot(cross(middle[1], middle[2]), face.normalAt(middle[0]).toTuple()));
        // A smooth side is often steepest right where the space ends.
        const vs = [...levels(ends), ...places.slice(1).flatMap((v, i) => Array.from({ length: 9 }, (_, j) => places[i] + ((v - places[i]) * j) / 8).slice(i ? 1 : 0))];
        return Array.from({ length: 9 }, (_, i) => uMin + ((uMax - uMin) * i) / 8).flatMap((u) => {
          const ins = places.map((v) => unit(cross(look(u, v)[1], dir)).map((x) => -x * out));
          return vs.map((v) => {
            const [at, along, up] = look(u, v);
            const way = mixAt(places, v).reduce((sum, k, i) => add(sum, ins[i], k), [0, 0, 0]);
            const on = (step) => look(u + step[0] / size(along), Math.min(vMax, Math.max(vMin, v + step[1] / size(up))))[0];
            return { at, way, on, h: heightOf(at), keeps: -out * dot(way, unit(cross(along, up))) };
          });
        });
      }).filter(({ at, keeps }) => keeps > 0.1 && heightOf(at) > low && heightOf(at) < high).sort((a, b) => a.keeps - b.keeps)
        // Not all at one height: at an open end the walls slant most, but nothing comes near from beyond it.
        .filter(({ h }, i, all) => i < 8 || all.slice(0, i).filter((o) => Math.abs(o.h - h) < TOL).length < 6).slice(0, 24);
      if (!spots.length) return null;
      const aim = t * 1.002; // less than what counts as too thick
      let by = aim / spots[0].keeps;
      for (let i = 0; i < 2; i++) {
        const gap = Math.min(...spots.map(({ at, way, on }) => {
          const p = add(at, way, by);
          return lowest((step) => dist(p, on(step)), 2, t / 4, TOL).v;
        }));
        if (!(gap > TOL)) return null;
        by *= aim / gap;
      }
      return by;
    } catch {
      return null;
    } finally {
      used.forEach((x) => x.delete());
    }
  }

  // The part of a smooth loft between two heights, made of its own sides, which is far quicker than cutting it.
  // `heightOf` gives the height of a point. Null where a side does not run all along or its lines are not level.
  function loftBetween(solid, dir, heightOf, ends) {
    const oc = r.getOC();
    const used = [];
    try {
      const isEnd = (face) => face.geomType === 'PLANE' && Math.abs(dot(unit(face.normalAt().toTuple()), dir)) > 0.999;
      const [low, high] = [Math.min(...ends), Math.max(...ends)];
      const sides = solid.faces.filter((face) => !isEnd(face)).map((face) => {
        const surface = oc.BRep_Tool.Surface(face.wrapped);
        const p = new oc.gp_Pnt();
        used.push(surface, p);
        const { uMin, uMax, vMin, vMax } = face.UVBounds;
        const height = (v, k = 0.5) => {
          surface.D0(uMin + (uMax - uMin) * k, v, p);
          return heightOf([p.X(), p.Y(), p.Z()]);
        };
        const rises = height(vMin) < height(vMax);
        const [first, last] = [low, high].map((h) => {
          const end = [vMin, vMax].find((v) => Math.abs(height(v) - h) < 1e-7);
          if (end !== undefined) return end;
          let [a, b] = [vMin, vMax];
          for (let i = 0; i < 50; i++) {
            const middle = (a + b) / 2;
            if ((height(middle) < h) === rises) a = middle;
            else b = middle;
          }
          return (a + b) / 2;
        });
        if ([[first, low], [last, high]].some(([v, h]) => [0, 0.2, 0.5, 0.7, 1].some((k) => Math.abs(height(v, k) - h) > 1e-6))) throw new Error('its lines are not level');
        const maker = new oc.BRepBuilderAPI_MakeFace(surface, uMin, uMax, Math.min(first, last), Math.max(first, last), 1e-6);
        used.push(maker);
        return r.cast(maker.Face());
      });
      const caps = [low, high].map((h) => r.makeFace(chain(sides.flatMap((face) => face.edges.filter((e) => [0, 0.5, 1].every((k) => Math.abs(heightOf(e.pointAt(k).toTuple()) - h) < 1e-5))))));
      const out = r.makeSolid([...sides, ...caps]);
      return volumeOf(out) > 0 && volumeOf(out) < volumeOf(solid) && sound(out) ? out : null;
    } catch {
      return null;
    } finally {
      used.forEach((x) => x.delete());
    }
  }

  // Whether a loft has both round sections and others. OpenCascade's shell takes long on one, or breaks the engine.
  // One with a rounded rim is left out: the rounding fits the space inside that the shell or an even move gives.
  const mixesRound = (step, secs) => new Set(secs.map(({ d }) => isRound(d))).size > 1
    && (!isGiven(step.round) || new Set([step.hollow.open ?? '+Z'].flat().map((side) => axisOf(side)).filter(({ letter }) => letter === axisOf(step.axis).letter).map(nameOf)).size === 2);

  // The space inside a loft whose sides lean differently all round, as they do from a round section to another one.
  // Each point of each section moves by what the side needs there, and the space runs between the same points as the
  // body, so its walls are as thick everywhere. Gives what makes the space for a wall, or null when the sides don't tell.
  function leaningSpace(sides, secs, at, dir, ruled) {
    const heightOf = (p) => dot(add(p, at, -1), dir);
    const flat = (v) => add(v, dir, -dot(v, dir));
    const COUNT = 16;
    const strips = sides.map((face) => {
      const surface = r.getOC().BRep_Tool.Surface(face.wrapped);
      const tools = [new (r.getOC().gp_Pnt)(), new (r.getOC().gp_Vec)(), new (r.getOC().gp_Vec)()];
      try {
        const { uMin, uMax, vMin, vMax } = face.UVBounds;
        const look = (u, v) => {
          surface.D1(u, v, ...tools);
          return tools.map((x) => [x.X(), x.Y(), x.Z()]);
        };
        const middle = look((uMin + uMax) / 2, (vMin + vMax) / 2);
        const out = Math.sign(dot(cross(middle[1], middle[2]), face.normalAt(middle[0]).toTuple()));
        const level = (v) => heightOf(look(uMin, v)[0]);
        const [from, to] = level(vMin) < level(vMax) ? [vMin, vMax] : [vMax, vMin];
        const row = (v) => Array.from({ length: COUNT + 1 }, (_, i) => {
          const [p, along, up] = look(uMin + ((uMax - uMin) * i) / COUNT, v);
          return { p, along: unit(along), out: unit(cross(along, up)).map((x) => x * out) };
        });
        const places = secs.map(({ h }) => {
          if (h < level(from) - TOL || h > level(to) + TOL) return null;
          let [a, b] = [from, to];
          for (let i = 0; i < 40; i++) [a, b] = level((a + b) / 2) < h ? [(a + b) / 2, b] : [a, (a + b) / 2];
          return (a + b) / 2;
        });
        const rows = places.map((v) => v !== null && row(v));
        // Which way the side faces between its sections, and how much of each section is in it there.
        const own = places.flatMap((v, i) => (v === null ? [] : [i]));
        const between = own.slice(1).flatMap((i, k) => Array.from({ length: 15 }, (_, j) => {
          const v = places[own[k]] + ((places[i] - places[own[k]]) * (j + 1)) / 16;
          return { row: row(v), mix: mixAt(own.map((one) => places[one]), v).map((share, n) => [own[n], share]) };
        }));
        return { rows, between, first: own[0], own, places: own.map((i) => places[i]) };
      } finally {
        [surface, ...tools].forEach((x) => x.delete());
      }
    });
    const back = (row) => row && row.toReversed().map((x) => ({ ...x, along: x.along.map((v) => -v) }));
    const flipped = ({ rows, between, ...rest }) => ({ ...rest, rows: rows.map(back), between: between.map(({ row, mix }) => ({ mix, row: back(row) })) });
    // Finds the strip with a row that starts, and maybe ends, at these points, whichever way it runs.
    const starting = (list, i, from, to) => list.flatMap((strip) => [strip, flipped(strip)].map((way) => ({ strip, way })))
      .find(({ way }) => dist(way.rows[i][0].p, from) < TOL && (!to || dist(way.rows[i].at(-1).p, to) < TOL));
    const layers = Map.groupBy(strips, ({ first }) => first);
    const [low] = [...layers.keys()].sort((a, b) => a - b);
    if (low !== 0) return null;
    const left = [...layers.get(low)];
    const ring = [left.shift()];
    while (left.length) {
      const next = starting(left, low, ring.at(-1).rows[low].at(-1).p);
      if (!next) return null;
      left.splice(left.indexOf(next.strip), 1);
      ring.push(next.way);
    }
    // For each section its strips in order, with the rows of the sides before and after it.
    const all = secs.map(() => ring.map(() => []));
    const checks = ring.map(() => []);
    let top;
    for (let now = ring; now;) {
      now.forEach(({ rows, between }, k) => {
        rows.forEach((row, i) => row && all[i][k].push(row));
        checks[k].push(...between);
      });
      const last = now[0].rows.findLastIndex(Boolean);
      if (last === secs.length - 1) {
        top = now;
        break;
      }
      now = now.map(({ rows }) => starting(layers.get(last) ?? [], last, rows[last][0].p, rows[last].at(-1).p)?.way);
      if (now.includes(undefined)) return null;
    }
    // How far each point goes for a wall of 1. In the middle of the loft it also goes up or down, as far from both sides.
    const first = all.map((section) => section.map((rows) => rows[0].map(({ out: a }, k) => {
      const b = rows[1]?.[k].out;
      const way = b ? add(a, b) : flat(a);
      return way.map((v) => -v / (b ? 1 + dot(a, b) : dot(way, way)));
    })));
    // A side that turns on its way from one section to the next comes nearer in between, so there both go further.
    ring.forEach((_, k) => {
      for (let j = 0; j <= COUNT; j++) {
        const limits = checks[k].map(({ row, mix }) => mix.map(([i, share]) => [i, -share * dot(first[i][k][j], row[j].out)]));
        const by = secs.map(() => 1);
        for (let n = 0; n < 50; n++) {
          const lacks = limits.map((limit) => 1 - limit.reduce((sum, [i, v]) => sum + v * by[i], 0));
          const worst = lacks.indexOf(Math.max(...lacks));
          if (!(lacks[worst] > 1e-3)) break;
          const whole = limits[worst].reduce((sum, [, v]) => sum + v * v, 0);
          for (const [i, v] of limits[worst]) by[i] += (lacks[worst] * v) / whole;
        }
        by.forEach((v, i) => { first[i][k][j] = first[i][k][j].map((x) => x * v); });
      }
    });
    const moves = all.map((section, i) => {
      const own = first[i];
      // Where two strips meet at a corner, both end where their moved lines cross.
      const corners = own.map((list, k) => {
        const [a, b] = [own.at(k - 1).at(-1), list[0]];
        const [u, v] = [section.at(k - 1)[0].at(-1).along, section[k][0][0].along].map((x) => unit(flat(x)));
        const turn = dot(cross(u, v), dir);
        if (Math.abs(turn) < 0.01) return between(a, b);
        return add(add(flat(a), u, dot(cross(flat(add(b, a, -1)), v), dir) / turn), dir, dot(between(a, b), dir));
      });
      return own.map((list, k) => {
        const [start, end] = [add(corners[k], list[0], -1), add(corners[(k + 1) % corners.length], list.at(-1), -1)];
        return list.map((move, i) => add(add(move, start, 1 - i / COUNT), end, i / COUNT));
      });
    });
    if (moves.flat(3).some((v) => !Number.isFinite(v))) return null;
    // Where an end is closed the space stops at the level of its floor, on the way to the next sections.
    const floorAt = (lines, [strip], i, level) => lines[i].map((line, k) => line.map((_, j) => {
      const { own, places } = strip;
      const spot = (v) => mixAt(places, v).reduce((sum, share, n) => add(sum, lines[own[n]][k][j], share), [0, 0, 0]);
      let [a, b] = i ? [places.at(-1), places.at(-2)] : places;
      const way = Math.sign(level - heightOf(spot(a)));
      if ((heightOf(spot(b)) - level) * way < TOL) return [NaN, NaN, NaN];
      for (let n = 0; n < 50; n++) [a, b] = (heightOf(spot((a + b) / 2)) - level) * way < 0 ? [(a + b) / 2, b] : [a, (a + b) / 2];
      return spot((a + b) / 2);
    }));
    return (by, floors) => {
      const moved = all.map((section, i) => section.map(([row], k) => row.map(({ p }, j) => add(p, moves[i][k][j], by))));
      const lines = moved.map((section, i) => (floors[i] === undefined ? section : floorAt(moved, i ? top : ring, i, floors[i])));
      if (lines.flat(3).some((v) => !Number.isFinite(v))) return null;
      // A corner that the wall takes up turns inside out.
      const step = (list, j) => add(list[j + 1], list[j], -1);
      if (lines.some((section, i) => section.some((line, k) => {
        const before = all[i][k][0].map(({ p }) => p);
        return line.slice(1).some((_, j) => dot(step(line, j), step(before, j)) <= 0);
      }))) return null;
      const maker = new (r.getOC().BRepOffsetAPI_ThruSections)(true, ruled, 1e-6);
      try {
        maker.CheckCompatibility(false); // the strips are in the same order already
        for (const section of lines) {
          maker.AddWire(r.assembleWire(section.map((line) => {
            const way = unit(add(line.at(-1), line[0], -1));
            const straight = line.every((p) => size(cross(add(p, line[0], -1), way)) < 1e-6);
            return straight ? r.makeLine(line[0], line.at(-1)) : r.makeBSplineApproximation(line, { tolerance: 1e-4 });
          })).wrapped);
        }
        maker.Build();
        return r.cast(maker.Shape());
      } catch {
        return null;
      } finally {
        maker.delete();
      }
    };
  }

  // OpenCascade's shell breaks on a loft between circles and fails on many with
  // more sections, so this lofts the space inside through sections moved inwards.
  // With `even` it gives null for a twisted loft whose walls would be thicker in some places than they have to be.
  function carveLoft(body, step, at, t, num, even = false) {
    const ax = axisOf(step.axis);
    const secs = step.sections.map(({ h, shape }) => ({ h: num(h), shape, d: drawShape(shape, num), poses: posesOf(shape, num) }));
    const sides = [step.hollow.open ?? '+Z'].flat().map((side) => axisOf(side));
    const isOpenEnd = opening(body, sides.filter(({ letter }) => letter === ax.letter).map(nameOf));
    const long = sides.filter(({ letter }) => letter !== ax.letter);
    const domes = domesOf(step, num);
    const domed = domes.some(Boolean); // the shell is far slower on a dome
    const ends = [[secs[0], secs[1]], [secs.at(-1), secs.at(-2)]].map(([end, next], i) => {
      const level = dot(add(at, ax.dir, end.h - Math.sign(next.h - end.h) * domes[i]), ax.dir);
      const cap = body.faces.find((face) => face.geomType === 'PLANE' && Math.abs(dot(unit(face.normalAt().toTuple()), ax.dir)) > 0.999
        && Math.abs(dot(face.center.toTuple(), ax.dir) - level) < 0.01);
      return { h: end.h, way: Math.sign(next.h - end.h), cap, domed: domes[i] > 0 };
    });
    const isCap = (face) => ends.some(({ cap }) => cap?.isSame(face));
    if (ends.some(({ cap, domed }) => domed && cap && isOpenEnd(cap))) throw new Error('no flat face to open on that side');
    if (ends.some(({ cap }) => !cap)) return null;
    const runs = long.length ? secs.map(({ d, h }) => runThrough(d, long, ax, add(at, ax.dir, h))) : [];
    if (runs.includes(null)) return null;
    const spots = runs.flatMap((run) => run.spots.map((p) => r.makeVertex(p)));
    // A dome meets the open side in an edge, but stays closed itself.
    const onDome = (face) => domed && ends.some((end) => end.domed && (dot(add(face.center.toTuple(), at, -1), ax.dir) - end.h) * end.way < 0);
    const opened = body.faces.filter((face) => (isCap(face) ? isOpenEnd(face) : !onDome(face) && spots.some((p) => r.measureDistanceBetween(p, face) < TOL)));
    const isOpen = (face) => opened.some((x) => x.isSame(face));
    const [low, high] = looseBox(body);
    const { u, n, sign } = SKETCH[ax.letter];
    const lidsAt = (list) => list.map(({ h, way }) => {
      // It starts outside the end: a cut is slow where two faces lie in one plane.
      const middle = add(between(low, high), ax.dir, dot(add(at, between(low, high), -1), ax.dir) + h - way * t);
      return r.drawCircle(dist(low, high)).sketchOnPlane(new r.Plane(middle, u, n)).extrude(2 * t * way * ax.sign * sign);
    });
    const lids = lidsAt(ends.filter(({ cap, domed }) => !domed && !isOpen(cap)));
    const stops = long.length ? lidsAt(ends.filter((end) => end.domed)) : [];
    const heightOf = (p) => dot(add(p, at, -1), ax.dir);
    const spaceFor = (moves) => {
      const inner = secs.map(({ d, h, poses }, i) => ({ d: inwards((!domed && runs[i]?.out(2 * moves[i].by)) || d, moves[i].by), h: h + moves[i].up, poses }));
      const upright = inner.every(({ h }, i) => !i || (h - inner[i - 1].h) * (secs[i].h - secs[i - 1].h) > 0);
      if (!upright || inner.some(({ d }) => !d) || !sameLoops(inner)) return null;
      const within = domes.map((height, i) => height && height - moves.at(-i).by);
      if (within.some((height) => height < 0)) return null;
      const space = loftThrough(inner, step, at, within);
      if (!lids.length) return space;
      const trimmed = step.ruled === false && !domed && loops(inner[0].d).length === 1
        && loftBetween(space, ax.dir, heightOf, ends.map(({ h, way, cap }) => h + (isOpen(cap) ? 0 : way * t)));
      return trimmed || takeOut(space, lids, step.ruled !== false);
    };
    // The space between domes is closed all round, and a second one opens it. That one is a little
    // narrower, so that no two faces nearly lie in one another, and stops a wall before a dome.
    const openedBy = (space, by) => {
      const way = secs.map(({ d, h, poses }, i) => ({ d: inwards(runs[i].out(2 * by), by * 1.05), h, poses }));
      if (way.some(({ d }) => !d) || !sameLoops(way)) return null;
      return space.fuse([...stops, ...lids].reduce((rest, lid) => rest.cut(lid), loftThrough(way, step, at)));
    };
    const throughDomes = long.length > 0 && domed;
    // The loft through an outline for each section, given as `slots` of runThrough does, from one end of the space to
    // the other. The outlines there are mixed from the given ones, as the loft itself does it, which spares a cut.
    const slotThrough = (outlines) => {
      if (outlines.some((list) => list.length !== outlines[0].length || list.some((points, i) => points.length !== outlines[0][i].length))) throw new Error('its sections are too different');
      const heights = secs.map(({ h }) => h);
      const [from, to] = ends.map(({ h, way, cap }) => h + (isOpen(cap) ? 0 : way * t));
      const smooth = step.ruled === false;
      const inside = heights.slice(1, -1);
      const levels = smooth ? heights.map((h) => from + ((to - from) * (h - heights[0])) / (heights.at(-1) - heights[0])) : [from, ...inside.filter((h) => (h - from) * (to - h) > 0), to];
      return loftThrough(levels.map((h) => {
        const i = Math.max(0, inside.findLastIndex((x) => (h - x) * (to - from) >= 0) + 1);
        const shares = smooth ? mixAt(heights, h) : heights.map((_, k) => (k === i || k === i + 1 ? mixAt(heights.slice(i, i + 2), h)[k - i] : 0));
        const mixed = outlines[0].map((points, j) => points.map((_, n) => [0, 1].map((k) => shares.reduce((sum, share, m) => sum + share * outlines[m][j][n][k], 0))));
        const [[first], ...rest] = mixed;
        return { h, d: rest.reduce((pen, [p, via]) => (via ? pen.threePointsArcTo(p, via) : pen.lineTo(p)), r.draw(first)).close() };
      }), step, at);
    };
    // Far quicker than to join and cut those two: the space goes into the body as a hole that is closed all round,
    // and only slots through its floor are cut. Null where that does not work, as at two open sides that meet
    // or in sections with holes.
    const slotted = (space, by, parts, gauge) => {
      try {
        if (secs.some(({ d }) => loops(d).length > 1) || long.some((a) => long.some((b) => a !== b && Math.abs(dot(a.dir, b.dir)) < 0.5))) return null;
        const cuts = runs.map((run) => run.slots(by * 1.05, by * 2, by * 1.6));
        if (cuts.includes(null)) return null;
        const slots = long.map((_, k) => slotThrough(cuts.map((list) => list[k])));
        const shut = ends.some(({ cap }) => isOpen(cap)) ? without(body, { parts: { ...parts, volume: volumeOf(space) }, space: () => space }, isOpen) : around(body, space);
        // A slot ends a wall before each closed end, so only the walls around it are left to measure.
        if (gauge.gap(slots.flatMap((slot) => slot.faces)) < t - TOL) return null;
        const out = takeOut(shut, slots, false);
        if (!sound(out) || out.solids?.length > 1) return null;
        return { out, space: once(() => openedBy(space, by) ?? body.cut(out)) };
      } catch {
        return null;
      }
    };
    const result = (space, gap) => {
      // Merging faces is slow, and a smooth side is one face already, unless a second space opened it.
      const out = space && takeOut(body, space, step.ruled !== false || throughDomes);
      if (!out || !sound(out)) return null;
      const parts = insideOf(body, space, body.faces.filter(isOpen));
      // A space that comes out through a wall takes away less than its volume.
      parts.within &&= Math.abs(volumeOf(body) - volumeOf(out) - volumeOf(space)) < volumeOf(space) * 1e-5;
      // Through an open long side it reaches out of the body, but then the closed faces tell.
      const closed = body.faces.filter((face) => !isOpen(face));
      const passes = long.length > 0 && !domed && leavesWhole(closed, out);
      parts.within ||= passes;
      return keepsWall(body, out, parts, () => space, isOpen, t, gap) ? { out, space: () => space, parts: passes ? partsOf(body, out, closed) : undefined, smooth: step.ruled === false && !throughDomes } : null;
    };
    if (coaxial(step)) return result(spaceFor(coneMoves(secs.map(({ h, shape }) => ({ h, rad: num(shape.d) / 2 })), t)));
    const level = (by) => spaceFor(secs.map(() => ({ by, up: 0 })));
    const soft = twistsSoftly(secs);
    // A smooth side is steeper in some places than straight ones between its sections. Where a corner gets lost, no
    // point of the space belongs to it.
    const swings = step.ruled === false && !secs.some(({ d }) => shrinkingCorners(d).some(({ rad }) => rad < t + TOL));
    const twist = (soft || swings) && !domed && twistMove(
      body.faces.filter((face) => !isCap(face) && !isOpen(face) && face.geomType !== 'PLANE'), ax.dir, heightOf, secs.map(({ h }) => h),
      ends.map(({ h, way, cap }) => h + (isOpen(cap) ? 0 : way * t)), t,
    );
    // Where a wall is still thinner than asked, move the sections further to make up for it, and back where
    // all of them are thicker. A closed flat end is left out of that: its lid is `t` thick whatever the move.
    const flat = ends.filter(({ cap, domed }) => !domed && !isOpen(cap)).map(({ cap }) => cap);
    const walls = body.faces.filter((face) => !isOpen(face) && !flat.some((cap) => cap.isSame(face)));
    const fit = (level, by, space) => {
      const gauge = wallGauge(walls, Math.max(by, t * 1.02), t * 0.01);
      let gap;
      let quick = null;
      try {
        for (let i = 0; i < 4 && space && volumeOf(space) > 1e-6; i++) {
          const parts = insideOf(body, space, opened);
          // The ends of the space come nearest to the walls along their edges, which its sides have as well.
          const beside = parts.inner.filter((face) => face.geomType !== 'PLANE' || Math.abs(dot(unit(face.normalAt().toTuple()), ax.dir)) < 0.999);
          gap = gauge.gap(domed ? parts.inner : beside);
          const thick = by > t && gap > t * 1.005;
          if (gap > t - TOL && (!thick || i === 3)) {
            if (flat.length) {
              const lidGauge = wallGauge(flat, t, t * 0.01);
              gap = Math.min(gap, lidGauge.gap(parts.inner));
              if (throughDomes && gap > t - TOL) quick = slotted(space, by, parts, gauge);
              lidGauge.done();
            } else if (throughDomes) quick = slotted(space, by, parts, gauge);
            // Through an open long side the space reaches out of the body, so there it has to be cut.
            if (long.length || !parts.within || gap < t - TOL) break;
            // The space touches no wall, so its faces and those of the body are the hollow body.
            const made = { parts: { ...parts, volume: volumeOf(space) }, space: () => space };
            const out = without(body, made, isOpen, isClosed(step.hollow));
            return sound(out) ? { ...made, out } : null;
          }
          if (!(gap > TOL)) break;
          by = Math.max(t, by * (t / gap));
          space = level(by);
          gap = undefined;
        }
      } finally {
        gauge.done();
      }
      // The gap was measured before the space was opened, so then it is measured again.
      return space && throughDomes ? quick ?? result(openedBy(space, by)) : result(space, gap);
    };
    const mixed = !domed && !long.length && mixesRound(step, secs);
    const inside = mixed && leaningSpace(body.faces.filter((face) => !isCap(face)), secs, at, ax.dir, step.ruled !== false);
    const floors = secs.map(({ h }, i) => {
      const end = ends[i === 0 ? 0 : i === secs.length - 1 ? 1 : -1];
      return end && !isOpen(end.cap) ? h + end.way * t : undefined;
    });
    const leaning = (by) => inside(by, floors);
    const made = inside && fit(leaning, t * 1.002, leaning(t * 1.002));
    if (made) return made;
    let by = twist || levelMove(secs, domes, t, throughDomes && step.ruled === false);
    let space = level(by);
    if (!space) {
      by = t;
      space = level(by);
    }
    if (!space) return null;
    // Moved in, the sections of an oval may be joined at other points than those of the body, which narrows the space.
    if (even && soft) {
      const most = body.faces.reduce((sum, face) => sum + r.measureArea(face) * (!isCap(face) ? by : isOpen(face) ? 0 : t), 0);
      if (volumeOf(body) - volumeOf(space) > most * 1.02) return null;
    }
    // Sides in one plane, joined into one face, often let the shell work after all, but not where corners get lost.
    if (!mixed && !domed && !long.length && !soft && !losesCorners(secs, (i) => isOpen(ends[i ? 1 : 0].cap), t)) {
      try {
        const joined = body.simplify();
        // Where nothing was joined, carve() has tried the shell on this very body.
        if (joined.faces.length < body.faces.length || joined.edges.length < body.edges.length) return hollowed(joined, step.hollow, num);
      } catch {
        // move the sections instead
      }
    }
    return fit(level, by, space);
  }

  // The outline of a full turn, or null for a step that is none.
  function turnedOutline(step, num) {
    if (step.type === 'revolve' ? Math.abs(num(step.angle ?? 360)) < 360 : step.type !== 'cylinder' || step.d2 === undefined) return null;
    const d = turnedProfile(step, num);
    return d.innerShape instanceof r.Blueprint ? d : null;
  }

  const onAxis = (p) => Math.abs(p[0]) < 1e-6;
  const isLevel = (curve) => curve.geomType === 'LINE' && Math.abs(curve.firstPoint[1] - curve.lastPoint[1]) < 1e-6;

  // Whether a side that is not flat ends on the axis, as in a dome or a cone.
  const pointed = (d) => d.blueprint.curves.some((c) => !isLevel(c) && onAxis(c.firstPoint) !== onAxis(c.lastPoint));

  // Carries a side of an outline on past its end `p`, up to the level `y`: a line or a
  // curve straight on, an arc round its circle. Gives the points to draw through.
  function carryOn(curve, p, atEnd, y) {
    const [du, dv] = unit(curve.tangentAt(atEnd ? 1 : 0)).map((v) => (atEnd ? v : -v));
    const rise = y - p[1];
    if (dv * Math.sign(rise) < 0.05) return [[p[0], y]];
    if (curve.geomType === 'CIRCLE') {
      const q = curve.value((curve.firstParameter + curve.lastParameter) / 2);
      const [x, z] = [q[0] - p[0], q[1] - p[1]];
      const k = (x * x + z * z) / (2 * (du * z - dv * x)); // the radius, with the side the centre is on
      const c = [p[0] - dv * k, p[1] + du * k];
      const reach = Math.abs(k);
      const on = (v) => [c[0] + Math.sign(p[0] - c[0]) * Math.sqrt(reach ** 2 - (v - c[1]) ** 2), v];
      if (Math.abs(y - c[1]) < reach * 0.99) return [on(p[1] + rise / 2), on(y)];
    }
    return [[p[0] + (du / dv) * rise, y]];
  }

  // The [radius, along] outline of the space inside a full turn, or null without room.
  // The axis is no wall and an open side neither, so the outline is first drawn past
  // both; moved inwards, that keeps `t` from the other sides only. `open` has the levels.
  function insideOutline(d, open, t) {
    const [[left, low], [right, high]] = d.boundingBox.bounds;
    if (left < -TOL && right > TOL) return null;
    if (open.some((y) => Math.min(Math.abs(y - low), Math.abs(y - high)) > 0.01)) return null;
    const side = right > TOL ? 1 : -1;
    const past = -side * 2 * t;
    const runs = [];
    for (const curve of d.blueprint.curves) {
      const [from, to] = [curve.firstPoint, curve.lastPoint];
      const kind = onAxis(from) && onAxis(to) && curve.geomType === 'LINE' ? 'axis'
        : isLevel(curve) && open.some((y) => Math.abs(y - from[1]) < 0.01) ? 'open' : 'wall';
      if (kind !== 'wall' && runs.at(-1)?.kind === kind) Object.assign(runs.at(-1), { to });
      else runs.push({ kind, curve, from, to });
    }
    const first = runs.findIndex(({ kind }) => kind === 'wall');
    if (first < 0) return null;
    runs.push(...runs.splice(0, first));
    if (runs.filter(({ kind }) => kind === 'axis').length > 1) return null; // it has a hole in it that touches the axis
    const pen = r.draw(runs[0].from);
    const draw = (list, end) => {
      if (list.length > 1) pen.threePointsArcTo(end, list[0]);
      else pen.lineTo(end);
    };
    runs.forEach(({ kind, curve, from, to }, i) => {
      const [before, after] = [runs.at(i - 1), runs[(i + 1) % runs.length]];
      if (kind === 'wall') {
        pen.saveCurve(curve.clone());
        pen.pointer = to;
      } else if (kind === 'axis') {
        // At a slant: a corner that is all but smooth, as on top of a dome, breaks the offset.
        const slant = 2 * t * Math.sign(to[1] - from[1]);
        if (before.kind !== 'open') pen.lineTo([past, from[1] - slant]);
        if (after.kind !== 'open') pen.lineTo([past, to[1] + slant]).lineTo(to);
      } else {
        const out = Math.abs(from[1] - low) < 0.01 ? -1 : 1;
        const ends = (reach) => {
          const y = from[1] + out * reach * t;
          return [before.kind === 'axis' ? [[past, y]] : carryOn(before.curve, from, true, y), after.kind === 'axis' ? [[past, y]] : carryOn(after.curve, to, false, y)];
        };
        // Sides that lean towards each other must not cross.
        const apart = ([a, b]) => (b.at(-1)[0] - a.at(-1)[0]) * (to[0] - from[0]) > 0;
        const y = from[1] + out * 2 * t;
        const [a, b] = [1.5, 1.2, 1.05].map(ends).find(apart) ?? [[[before.kind === 'axis' ? past : from[0], y]], [[after.kind === 'axis' ? past : to[0], y]]];
        draw(a, a.at(-1));
        pen.lineTo(b.at(-1));
        if (after.kind !== 'axis') draw(b, to);
      }
    });
    const inner = inwards(pen.close(), t)?.innerShape;
    const outlines = (inner?.blueprints ?? (inner ? [inner] : [])).flatMap((b) => besideAxis(b, side));
    return outlines.length ? new r.Drawing(outlines.length > 1 ? new r.Blueprints(outlines) : outlines[0]) : null;
  }

  // The parts of an outline on one side of the axis, each closed along it. Not done with
  // intersect(), which fails when a corner lies on the axis.
  function besideAxis(outline, side) {
    const parts = outline.curves.flatMap((curve) => {
      const [from, to] = [curve.firstParameter, curve.lastParameter];
      const at = (i) => from + ((to - from) * i) / 60;
      const x = (v) => curve.value(v)[0];
      const cuts = [];
      for (let i = 1; i <= 60; i++) {
        let [a, b] = [at(i - 1), at(i)];
        if (x(a) * x(b) > 0) continue;
        for (let n = 0; n < 50; n++) {
          const half = (a + b) / 2;
          if (x(a) * x(half) > 0) a = half;
          else b = half;
        }
        if ([from, to, ...cuts].every((v) => Math.abs(v - b) > 1e-9 * (to - from))) cuts.push(b);
      }
      return cuts.length ? curve.splitAt(cuts) : [curve];
    }).map((curve) => {
      const middle = curve.value((curve.firstParameter + curve.lastParameter) / 2);
      // What stays within a hair of the axis is left out.
      return { curve, kept: middle[0] * side > 0 && [curve.firstPoint, middle, curve.lastPoint].some((p) => Math.abs(p[0]) > TOL) };
    });
    const gap = parts.findIndex(({ kept }) => !kept);
    if (gap < 0) return [outline];
    const chains = [];
    [...parts.slice(gap), ...parts.slice(0, gap)].forEach(({ curve, kept }, i, all) => {
      if (kept && !all[i - 1].kept) chains.push([]);
      if (kept) chains.at(-1).push(curve);
    });
    // Each ends right on the axis: OpenCascade does not turn a side that all but lies on it.
    return chains.map((chain) => {
      const ends = chain.map((curve) => [curve.firstPoint, curve.lastPoint]);
      const [from, to] = [[0, ends[0][0][1]], [0, ends.at(-1)[1][1]]];
      ends[0][0] = from;
      ends.at(-1)[1] = to;
      return new r.Blueprint([...withEnds(chain, ends), ...r.draw(to).lineTo(from).pendingCurves]);
    });
  }

  // OpenCascade's shell fails on a body that closes in a point on its axis, so this
  // turns the outline of the space inside.
  function carveSpun(body, d, step, at, t) {
    const { dir } = axisOf(step.axis);
    const isOpen = opening(body, step.hollow.open);
    const open = body.faces.filter(isOpen).map((face) => dot(add(face.center.toTuple(), at, -1), dir));
    const inner = insideOutline(d, open, t);
    if (!inner) return null;
    const space = spin(inner, at, dir); // runs on out of the open side
    const out = body.cut(space);
    if (!sound(out) || !(volumeOf(body) - volumeOf(out) > 1e-6)) return null;
    const parts = insideOf(body, out, body.faces.filter(isOpen));
    return keepsWall(body, out, parts, () => space, isOpen, t) ? { out, space: () => space, turned: { inner, at, dir } } : null;
  }

  // Hollows a rounded full turn: the corners of the outline inside that come too near a
  // rounding, or end up outside it, get what the wall leaves of its radius. Rounded in 2D,
  // because OpenCascade's fillet goes wrong at a sharp corner that is turned.
  function carveRounded(body, { inner, at, dir }, open, t, rad) {
    const isOpen = opening(body, open);
    const rims = body.faces.filter(isOpen);
    const walls = r.makeCompound(body.faces.filter((face) => !isOpen(face)).map((face) => face.clone()));
    const ends = rims.map((face) => [face.center.toTuple(), unit(face.normalAt().toTuple())]);
    const { solids } = body; // to a compound, a point inside it is as far as its surface
    const tight = (p) => {
      if (onAxis(p)) return false;
      const spot = add(add(at, radial(dir), p[0]), dir, p[1]);
      if (ends.some(([middle, out]) => dot(add(spot, middle, -1), out) > -TOL)) return false; // past the open side
      const point = r.makeVertex(spot);
      return r.measureDistanceBetween(point, walls) < t - TOL || solids.every((solid) => r.measureDistanceBetween(point, solid) > TOL);
    };
    const outlines = inner.innerShape.blueprints ?? [inner.innerShape];
    const corners = rad <= t ? [] : outlines.flatMap(({ curves }) => curves.filter((curve, i) => turnAt(curves.at(i - 1), curve) > 1e-3).map((curve) => curve.firstPoint)).filter(tight);
    const space = spin(corners.length ? inner.fillet(rad - t, (c) => c.inList(corners)) : inner, at, dir);
    const out = body.cut(space);
    if (!sound(out) || !keepsWall(body, out, insideOf(body, out, rims), () => space, isOpen, t)) throw new Error('the wall does not fit its rounded edges');
    return out;
  }

  // The outline of the space inside a turned body: its profile moved inwards by the
  // wall, or null when that leaves nothing in one piece that reaches every open end.
  // `levels` are the heights of the open ends.
  function insideProfile(profile, levels, t) {
    const sides = profile.innerShape.curves;
    if (!sides) return null; // several outlines, or one with holes
    const line = (a, b) => r.draw(a).lineTo(b).pendingCurves[0];
    const isOpen = (side) => side.geomType === 'LINE' && levels.some((h) => [side.firstPoint, side.lastPoint].every((p) => Math.abs(p[1] - h) < TOL));
    // An open end moves out of the way, with the walls beside it carried straight on.
    const longer = sides.flatMap((side, i) => {
      if (!isOpen(side)) return [side];
      const [a, b] = [side.firstPoint, side.lastPoint];
      const [before, after] = [sides.at(i - 1).tangentAt(1), sides[(i + 1) % sides.length].tangentAt(0).map((v) => -v)];
      const up = Math.sign(before[1]);
      if (Math.min(before[1] * up / Math.hypot(...before), after[1] * up / Math.hypot(...after)) < 0.05) return null;
      const [c, d] = [[a, before], [b, after]].map(([p, way]) => [p[0] + (way[0] / Math.abs(way[1])) * 2 * t, p[1] + up * 2 * t]);
      if (!((d[0] - c[0]) * (b[0] - a[0]) > 0)) return null; // the walls meet before that
      return [line(a, c), line(c, d), line(d, b)];
    });
    if (longer.includes(null)) return null;
    // The axis is no wall: there the outline goes on into its mirror image.
    const inner = longer.map((side) => side.geomType === 'LINE' && onAxis(side.firstPoint) && onAxis(side.lastPoint));
    let whole = longer;
    if (inner.includes(true)) {
      const from = inner.findIndex((on, i) => on && !inner[(i + 1) % inner.length]) + 1;
      const half = [...longer.slice(from), ...longer.slice(0, from)].slice(0, inner.filter((on) => !on).length);
      if (half.some((side) => side.geomType === 'LINE' && onAxis(side.firstPoint) && onAxis(side.lastPoint))) return null;
      const other = new r.Blueprint(half).mirror([0, 1], [0, 0], 'plane').curves.toReversed();
      other.forEach((side) => side.reverse());
      whole = [...half, ...other];
    }
    const outline = new r.Drawing(new r.Blueprint(whole));
    const [[left, low], [right, high]] = outline.boundingBox.bounds;
    // Which way is in depends on which way round it was drawn.
    const space = [-t, t].map((by) => offsetBy(outline, by)).find(({ innerShape, boundingBox }) => {
      if (!innerShape) return false;
      const [[x, y], [x2, y2]] = boundingBox.bounds;
      return x > left && y > low && x2 < right && y2 < high;
    });
    if (!space) return null;
    // Only one side of the axis is turned, up to the open ends.
    const [[a], [b]] = profile.boundingBox.bounds;
    const [x, x2] = whole === longer ? [left, right] : b > -a ? [0, right] : [left, 0];
    const middle = (profile.boundingBox.bounds[0][1] + profile.boundingBox.bounds[1][1]) / 2;
    const y = Math.max(low - 1, ...levels.filter((h) => h < middle));
    const y2 = Math.min(high + 1, ...levels.filter((h) => h > middle));
    const cut = space.intersect(polyline([[x, y], [x2, y], [x2, y2], [x, y2]]));
    if (!cut.innerShape?.curves) return null;
    const reach = cut.boundingBox.bounds.map((p) => p[1]);
    return levels.every((h) => reach.some((v) => Math.abs(v - h) < TOL)) ? cut : null;
  }

  // How far an outline turns where one side of it goes on into the next, in radians.
  function turnAt(side, next) {
    const [a, b] = [side.tangentAt(1), next.tangentAt(0)];
    return Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]));
  }

  // Whether two sides of a profile meet at a corner so slight that it is easily taken for none.
  const slightCorner = ({ innerShape }) => (innerShape?.curves ?? []).some((side, i, sides) => {
    const turn = turnAt(side, sides[(i + 1) % sides.length]);
    return turn > 1e-3 && turn < 0.3;
  });

  // Whether a profile has a side that is neither straight nor an arc.
  const isFree = ({ geomType }) => geomType !== 'LINE' && geomType !== 'CIRCLE';
  const isCurved = ({ innerShape }) => (innerShape?.curves ?? []).some(isFree);

  // replicad's offset gives a smooth curve in many short stretches, and each would become a face of its own when it
  // is turned. This draws such curves of the space inside a `profile` anew, each in one go, along with the straight
  // bit that carries one on to an open end: no side of the profile runs that way.
  function inOneGo(space, profile) {
    const { curves } = space.innerShape;
    const wayOf = (line) => unit(line.tangentAt(0));
    const ways = profile.innerShape.curves.filter(({ geomType }) => geomType === 'LINE').map(wayOf);
    const goesOn = (line, side, next) => line.geomType === 'LINE' && turnAt(side, next) < 1e-3
      && ways.every(([x, y]) => Math.abs(x * wayOf(line)[1] - y * wayOf(line)[0]) > 1e-6);
    const next = (list, i) => list[(i + 1) % list.length];
    const before = curves.map((curve, i) => isFree(curve) && goesOn(curves.at(i - 1), curves.at(i - 1), curve));
    const after = curves.map((curve, i) => isFree(curve) && goesOn(next(curves, i), curve, next(curves, i)));
    return new r.Drawing(new r.Blueprint(curves.flatMap((curve, i) => {
      if (next(before, i) || after.at(i - 1)) return [];
      if (!isFree(curve)) return [curve];
      const points = [
        ...(before[i] ? [curves.at(i - 1).firstPoint] : []),
        curve.firstPoint, ...alongCurve(curve, 4).slice(1, -1), curve.lastPoint,
        ...(after[i] ? [next(curves, i).lastPoint] : []),
      ];
      return r.drawPointsInterpolation(points, { tolerance: 1e-4 }).innerShape.curves;
    })));
  }

  // Whether a step makes a body that is turned all the way round its axis.
  const fullTurn = (step, num) => step.type === 'cylinder' || (step.type === 'revolve' && (step.angle === undefined || Math.abs(num(step.angle)) === 360));

  // OpenCascade's shell runs on straight past a slight corner in the profile, which
  // makes the wall there too thin, and it cannot leave a body closed all round.
  // Gives null when the profile does not give the space.
  function carveTurned(body, step, at, t, num) {
    if (!fullTurn(step, num)) return null;
    if (opensCurved(body, step.hollow.open)) return null; // the space would end inside, with no opening
    const { dir } = axisOf(step.axis);
    const isOpen = opening(body, step.hollow.open);
    const levels = body.faces.filter(isOpen).map((face) => dot(add(face.center.toTuple(), at, -1), dir));
    if (!levels.length && !isClosed(step.hollow)) return null;
    try {
      const inside = insideProfile(turnedProfile(step, num), levels, t);
      if (!inside) return null;
      const space = spin(inOneGo(inside, turnedProfile(step, num)), at, dir);
      const out = body.cut(space);
      if (!sound(out)) return null;
      const parts = insideOf(body, out, body.faces.filter(isOpen));
      return keepsWall(body, out, parts, () => space, isOpen, t) ? { out, space: () => space } : null;
    } catch {
      return null;
    }
  }

  // The open sides across the axis of a body turned all the way round. It has no face of its own there.
  function sidesAcross(step, num) {
    if (!fullTurn(step, num)) return [];
    const { letter } = axisOf(step.axis);
    return [step.hollow.open ?? '+Z'].flat().filter((side) => axisOf(side).letter !== letter);
  }

  // What is left of a turned body without the half on each of these sides of its axis, which goes through `at`.
  function withoutHalves(solid, sides, at) {
    const box = boxOf(solid);
    const [low, high] = [box[0].map((v) => v - 1), box[1].map((v) => v + 1)];
    for (const { letter, sign } of sides.map((side) => axisOf(side))) {
      const k = 'XYZ'.indexOf(letter);
      (sign > 0 ? high : low)[k] = at[k];
    }
    const out = solid.intersect(r.makeBox(low, high));
    const want = volumeOf(solid) / 2 ** new Set(sides.map((side) => axisOf(side).letter)).size;
    if (!sound(out) || Math.abs(volumeOf(out) - want) > want * 1e-3) throw new Error('the half on the open side could not be taken away');
    return out;
  }

  // The flat side of an outline that faces most nearly along `way`: which of its curves are on it, its own
  // way out and how far out it lies. Null where the outline has none, or reaches past it.
  function flatSide(curves, way) {
    const along = (p, m) => p[0] * m[0] + p[1] * m[1];
    const spots = curves.flatMap((curve) => alongCurve(curve, 16));
    const flat = curves.filter((curve) => curve.geomType === 'LINE');
    const [best] = flat.flatMap((curve) => {
      const [x, y] = unit([...curve.tangentAt(0), 0]);
      return [[y, -x], [-y, x]].map((out) => ({ out, level: along(curve.firstPoint, out) }));
    }).filter(({ out, level }) => along(out, way) > 0.7 && spots.every((p) => along(p, out) < level + TOL))
      .sort((a, b) => along(b.out, way) - along(a.out, way));
    if (!best) return null;
    const onOpen = curves.map((curve) => flat.includes(curve) && [curve.firstPoint, curve.lastPoint].every((p) => along(p, best.out) > best.level - TOL));
    return { ...best, onOpen };
  }

  // Where a named side lies in the sections of a sweep, as it faces at the start of the path.
  function wayInSections([{ u, v }], side) {
    const start = [dot(u, side.dir), dot(v, side.dir)];
    const long = Math.hypot(...start);
    if (long < 0.5) throw new Error(`${nameOf(side)} lies along the start of its path, and no flat end faces that side: name a side as it faces at the start of the path`);
    return start.map((x) => x / long);
  }

  // The flat sides of a sweep that face the named ways at the start of its path, followed from section to
  // section as they turn: for each place a list with one flatSide for each name.
  function longSides(places, sides) {
    const outlines = places.map(({ d }) => loops(d)[0]?.curves ?? []);
    if (places.some(({ d }) => isRound(d))) throw new Error('a sweep of both round and other sections cannot open on a long side; open an end, or cut the body open with a later step');
    const found = sides.map((side) => {
      let way = wayInSections(places, side);
      return outlines.map((curves) => {
        const flat = flatSide(curves, way);
        if (!flat) throw new Error(`a sweep only opens at its flat ends or along a flat side, and its sections are not flat all along on ${nameOf(side)}`);
        way = flat.out;
        return flat;
      });
    });
    const [a, ...others] = found.map(([first]) => first.out);
    if (others.some((b) => a[0] * b[0] + a[1] * b[1] > -0.7 && a[0] * b[0] + a[1] * b[1] < 0.999)) throw new Error('a sweep opens along two sides only when they lie opposite each other');
    return places.map((_, i) => found.map((list) => list[i]));
  }

  const withMiddles = (line) => line.flatMap((p, i) => (i ? [between(line[i - 1], p), p] : [p]));

  // The open sides of a sweep: the `faces` at its flat ends, and in `long` the sides without an end that faces them.
  function sweepSides(body, step, at, num) {
    const ends = sweepEnds(body, step, at, num);
    const isEnd = (face) => ends.some((end) => end.isSame(face));
    const faces = [];
    const long = [];
    for (const side of new Set([step.hollow.open ?? '+Z'].flat().map((o) => nameOf(axisOf(o))))) {
      // Looking for the opening is slow, and an end that faces another way is never it.
      const { dir } = axisOf(side);
      const own = ends.some((end) => Math.abs(dot(unit(end.normalAt().toTuple()), dir)) > 0.7) ? body.faces.filter(opening(body, side)) : [];
      if (own.length && own.every(isEnd)) faces.push(...own);
      else long.push(axisOf(side));
    }
    return { faces, long, isEnd };
  }

  // What of a sweep's own solid is open: `faces`, and in `runs` the open long sides at each place, if there are any.
  function sweepOpening(body, step, at, num, layout) {
    const { faces, long, isEnd } = sweepSides(body, step, at, num);
    if (!long.length) return { faces, runs: null };
    const { places } = layout();
    const runs = longSides(places, long);
    const lines = long.map((_, k) => places.map(({ at: o, u, v, d }, i) => {
      const curve = loops(d)[0].curves[runs[i][k].onOpen.indexOf(true)];
      const [x, y] = curve.value((curve.firstParameter + curve.lastParameter) / 2);
      return add(at, add(add(o, u, x), v, y));
    }));
    // Each side is one face from end to end. The ends may be rounded off, so it is looked up halfway.
    const spots = lines.map((line) => r.makeVertex(line.length > 2 ? line[line.length >> 1] : between(...line)));
    faces.push(...body.faces.filter((face) => !isEnd(face) && spots.some((p) => r.measureDistanceBetween(p, face) < TOL)));
    return { faces, runs };
  }

  // opening() for a step's own solid, sharp or rounded. The long side of a sweep may turn away from the way
  // it is named after, so it is looked up along the path, and kept for whoever asks opening() later.
  function openingOf(body, step, at, num) {
    const { open } = step.hollow;
    if (step.type !== 'sweep') return opening(body, open);
    try {
      const { faces, runs } = sweepOpening(body, step, at, num, () => sweepLayout(step, num));
      if (runs) keepOpening(body, open, faces);
    } catch {
      // carve() tells why it cannot be opened
    }
    return opening(body, open);
  }

  // Sweeps the space inside through sections moved inwards, for where OpenCascade's shell fails
  // and for `runs`, the long sides it runs out through.
  function carveSweep(body, step, at, t, num, layout, runs) {
    const isOpen = opening(body, step.hollow.open);
    const { places } = layout;
    const outer = (by) => places.map(({ d, round }, i) => (round ?? (runs ? withHoles(runs[i].reduce((curves, { out, level }) => (
      runOut(curves, flatSide(curves, out).onOpen, out, level + 2 * by)), loops(d)[0].curves), []) : d)));
    const spaceFor = (by) => sweepSolid(layout, outer(by).map((d, i) => {
      const inner = inwards(d, by);
      if (!inner) throw tooThick(t);
      const spots = runs ? loops(inner).flatMap(({ curves }) => curves.flatMap((curve) => alongCurve(curve, 1))) : [];
      if (runs?.[i].some(({ out, level }) => loops(inner).length !== 1 || !spots.some((p) => p[0] * out[0] + p[1] * out[1] > level + TOL))) {
        throw new Error(`its flat side is too narrow to open with a wall of ${+t.toFixed(2)} mm`);
      }
      return inner;
    })).translate(at);
    // Reaching past the end on both sides, so that no two faces lie in one plane.
    const ends = sweepEnds(body, step, at, num);
    const openEnds = ends.filter(isOpen);
    const lidsFor = (by) => (layout.closed ? [] : [0, places.length - 1]).flatMap((i) => {
      const { at: o, way, u, n, v, d } = places[i];
      const [x, y] = loops(d)[0].curves[0].firstPoint;
      const p = r.makeVertex(add(at, add(add(o, u, x), v, y)));
      if (openEnds.some((face) => r.measureDistanceBetween(p, face) < TOL)) return [];
      return [outer(by)[i].sketchOnPlane(new r.Plane(add(add(at, o), way, -t), u, n)).extrude(2 * t * Math.sign(dot(way, n)))];
    });
    const closed = body.faces.filter((face) => !isOpen(face));
    const open = body.faces.filter(isOpen);
    const sides = closed.filter((face) => !ends.some((end) => end.isSame(face)));
    // Where the body widens, its walls slant and come out thinner than asked: move the sections further.
    // The lids are as thick as the wall whatever the sections do, so they are cut off only once the sides fit, and not measured.
    const gauge = wallGauge(sides, t - TOL);
    try {
      let by = t;
      for (let i = 0; i < 5; i++) {
        const whole = spaceFor(by);
        const caps = sweepEnds(whole, step, at, num); // their edges are those of the other faces
        const beside = gauge.gap(whole.faces.filter((face) => !caps.some((cap) => cap.isSame(face)) && !(step[HALF_ON] && isBeyond(face, layout, at))), true);
        if (!(beside > TOL)) return null;
        if (beside < t - TOL) {
          by *= t / beside;
          continue;
        }
        const lids = lidsFor(by);
        const space = lids.length ? takeOut(whole, lids) : whole;
        const parts = insideOf(body, space, open);
        const out = takeOut(body, space);
        if (!sound(out)) return null;
        if (runs) parts.within = leavesWhole(closed, out);
        // A space that comes out through a wall takes away less than its volume.
        else parts.within &&= Math.abs(volumeOf(body) - volumeOf(out) - volumeOf(space)) < volumeOf(space) * 1e-5;
        if (!keepsWall(body, out, parts, () => space, isOpen, t, beside)) return null;
        return { out, space: () => space, parts: parts.within ? partsOf(body, out, closed) : undefined };
      }
      return null;
    } finally {
      gauge.done();
    }
  }

  // Leaves a space inside a sweep that goes round, which has no ends to keep closed: its sections moved
  // inwards, swept round the same path. Null when the wall does not fit.
  function carveRing(body, at, t, layout) {
    const gauge = wallGauge(body.faces, t - TOL);
    try {
      // Where the ring widens, its walls slant and come out thinner than asked: move the sections further.
      // Between two sections both surfaces may stray a little, which is no slant.
      const least = t * 0.98;
      let by = t;
      for (let i = 0; i < 5; i++) {
        const inner = layout.places.map(({ d }) => inwards(d, by));
        if (inner.includes(null)) return null;
        const space = sweepSolid(layout, inner).translate(at);
        const gap = gauge.gap(space.faces, true);
        if (!(gap > TOL)) return null;
        if (gap >= least) {
          const out = around(body, space);
          return sound(out) ? { out, space: () => space } : null;
        }
        by *= t / gap;
      }
      return null;
    } finally {
      gauge.done();
    }
  }

  // The flat faces at the two ends of a sweep. A closed one has none.
  function sweepEnds(body, step, at, num) {
    const pts = sweepPath(step, num);
    if (comesBack(pts)) return [];
    const curve = sweepCurve(pts);
    const ends = [[pts[0], 0], [pts.at(-1), 1]].map(([p, k]) => ({ p: add(at, p), way: unit(curve.tangentAt(k).toTuple()) }));
    return body.faces.filter((face) => face.geomType === 'PLANE' && ends.some(({ p, way }) => (
      Math.abs(dot(unit(face.normalAt().toTuple()), way)) > 0.999 && Math.abs(dot(add(face.center.toTuple(), p, -1), way)) < 0.01
    )));
  }

  const coaxial = ({ type, ruled, sections, dome }) => type === 'loft' && ruled !== false && !dome?.start && !dome?.end
    && sections.every(({ shape }) => shape.kind === 'circle' && !shape.band && !shape.also && !shape.holes)
    && new Set(sections.map(({ shape }) => JSON.stringify([shape.c ?? [0, 0], shape.angle ?? 0]))).size === 1;

  // The least wall between an egg and the one inside it whose half widths are all smaller by `by`.
  // It lies between the longest and the shortest direction, and a flat egg has the thinnest.
  function eggWall(half, by) {
    const [a, c] = [Math.max(...half), Math.min(...half)];
    return by * Math.sqrt((4 * a * c - 2 * by * (a + c)) / ((a + c) * (a + c - 2 * by)));
  }

  // An eighth of the surface of a ball or egg around `at`, on the side of each axis that `signs`
  // gives. Cutting one from a whole egg is slow, and fails along the seam of its surface.
  function eighth(half, signs, at) {
    const oc = r.getOC();
    const ball = Math.max(...half) - Math.min(...half) < 1e-9;
    const quarter = Math.PI / 2;
    const whole = ball ? r.makeSphere(half[0]).translate(at) : r.makeEllipsoid(1, 1, 1);
    const surface = oc.BRep_Tool.Surface(whole.faces[0].wrapped);
    let maker;
    if (ball) {
      const from = (signs[1] > 0 ? (signs[0] > 0 ? 0 : 1) : (signs[0] > 0 ? 3 : 2)) * quarter;
      const low = signs[2] > 0 ? 0 : -quarter;
      maker = new oc.BRepBuilderAPI_MakeFace(surface, from, from + quarter, low, low + quarter, 1e-6);
    } else {
      // One stretch of the surface has 3 x 3 poles, and with these it is exactly an eighth.
      surface.Segment(0, (2 * Math.PI) / 3, -quarter, 0, 1e-9, 1e-9);
      const [falls, rises, weight] = [[1, 1, 0], [0, 1, 1], [1, Math.SQRT1_2, 1]];
      for (const u of [0, 1, 2]) {
        for (const v of [0, 1, 2]) {
          const way = [falls[u] * falls[v], rises[u] * falls[v], rises[v]];
          const pole = new oc.gp_Pnt(...at.map((c, k) => c + way[k] * signs[k] * half[k]));
          surface.SetPole(u + 1, v + 1, pole);
          surface.SetWeight(u + 1, v + 1, weight[u] * weight[v]);
          pole.delete();
        }
      }
      maker = new oc.BRepBuilderAPI_MakeFace(surface, 1e-6);
    }
    const face = r.cast(maker.Face());
    [maker, surface].forEach((x) => x.delete());
    return face;
  }

  // One wire through edges in any order. An edge that does not meet the ones before it would be lost.
  function chain(edges) {
    const [first, ...left] = edges;
    const done = [first];
    let end = first.endPoint.toTuple();
    while (left.length) {
      const ends = (e) => [e.startPoint, e.endPoint].map((p) => p.toTuple());
      const i = left.findIndex((e) => ends(e).some((p) => dist(p, end) < 1e-6));
      if (i < 0) throw new Error('the edges of its rim do not meet');
      const [next] = left.splice(i, 1);
      const [a, b] = ends(next);
      end = dist(a, end) < 1e-6 ? b : a;
      done.push(next);
    }
    return r.assembleWire(done);
  }

  // A ball or egg without the half on each open side. `open` has the sign of the open side for
  // each axis, or 0. With `inner`, the half widths of the space inside, only the wall is left.
  function openBall(half, inner, open, at) {
    const signs = open.map((s) => (s ? [-s] : [1, -1]));
    const all = signs[0].flatMap((x) => signs[1].flatMap((y) => signs[2].map((z) => [x, y, z])));
    const [outside, inside] = [half, inner].map((widths) => (widths ? all.map((s) => eighth(widths, s, at)) : []));
    const rims = [0, 1, 2].filter((k) => open[k]).map((k) => {
      const [outer, hole] = [outside, inside].map((faces) => faces.flatMap((face) => face.edges)
        .filter((e) => e.length > 1e-6 && [0, 0.5, 1].every((v) => Math.abs(e.pointAt(v).toTuple()[k] - at[k]) < 1e-6)));
      const others = [0, 1, 2].filter((i) => i !== k && open[i]);
      if (!others.length) {
        const disc = r.makeFace(chain(outer));
        return inner ? r.addHolesInFace(disc, [chain(hole)]) : disc;
      }
      // Another open side ends the rim, at these two places.
      const ends = others.length === 2 ? others.map((i) => [i, -open[i]]) : [1, -1].map((s) => [3 - k - others[0], s]);
      const tip = (widths, [i, s]) => at.map((c, j) => (j === i ? c + s * widths[i] : c));
      return r.makeFace(chain([...outer, ...hole, ...ends.map((end) => r.makeLine(tip(half, end), inner ? tip(inner, end) : at))]));
    });
    return r.makeSolid([...outside, ...inside, ...rims]);
  }

  // A solid with closed spaces in it, each as large as another solid.
  function around(solid, ...spaces) {
    const [outer, ...inner] = [solid, ...spaces].map((s) => r.cast([...r.iterTopo(s.wrapped, 'shell')][0]).wrapped);
    const maker = new (r.getOC().BRepBuilderAPI_MakeSolid)(outer);
    for (const shell of inner) {
      shell.Reverse();
      maker.Add(shell);
    }
    const out = r.cast(maker.Solid());
    maker.delete();
    return out;
  }

  // The space inside a ball or egg is a smaller one, so it needs no shell. Every open side takes
  // away the half on that side of the middle. `whole` is the solid that is left of it.
  function carveBall(body, step, at, t, num) {
    const half = ballHalves(step, num);
    const least = Math.min(...half);
    if (!(t < least - TOL)) throw tooThick(t);
    let by = t;
    // Smaller by the wall alone, a very flat egg would be too thin on its slopes.
    if (eggWall(half, t) < 0.85 * t) {
      let most = least - TOL;
      if (eggWall(half, most) < 0.85 * t) throw tooThick(t);
      while (most - by > TOL / 10) {
        const mid = (by + most) / 2;
        if (eggWall(half, mid) < 0.85 * t) by = mid;
        else most = mid;
      }
      by = most;
    }
    const smaller = half.map((v) => v - by);
    const open = [0, 0, 0];
    for (const { letter, sign } of [step.hollow.open ?? '+Z'].flat().map((side) => axisOf(side))) {
      const k = 'XYZ'.indexOf(letter);
      if (open[k] === -sign) throw new Error('a ball or egg cannot be open on two opposite sides');
      open[k] = sign;
    }
    const cut = open.some(Boolean);
    const whole = cut ? openBall(half, null, open, at) : body;
    const out = cut ? openBall(half, smaller, open, at) : around(...[half, smaller].map((widths) => openBall(widths, null, open, at)));
    const volume = (widths) => (4 / 3) * Math.PI * widths.reduce((a, b) => a * b) / 2 ** open.filter(Boolean).length;
    const want = volume(half) - volume(smaller);
    if (!sound(out) || Math.abs(volumeOf(out) - want) > want * 0.01) throw tooThick(t);
    return { whole, out, space: once(() => openBall(smaller, null, open, at)) };
  }

  // Leaves a space inside that no side opens, which OpenCascade's shell cannot do. The step's own
  // outlines give it, or else the faces of the body moved inwards. Null when neither fits.
  function carveClosed(body, step, at, t, num) {
    const alongPath = (...args) => carveSweep(...args, sweepLayout(step, num), null);
    const own = { extrude: carveOutline, loft: carveLoft, sweep: alongPath }[step.type] ?? carveTurned;
    try {
      const made = own(body, step, at, t, num);
      if (made) return made;
    } catch {
      // move the faces instead
    }
    const space = offsetSolid(body, -t);
    if (!space) return null;
    const out = body.cut(space);
    const inside = volumeOf(space);
    // A space that comes out through a wall takes away less than its volume.
    if (!sound(out) || Math.abs(volumeOf(body) - volumeOf(out) - inside) > inside * 1e-5) return null;
    const parts = insideOf(body, out, []);
    return keepsWall(body, out, parts, () => space, () => false, t) ? { out, space: () => space } : null;
  }

  // Hollows a step's own solid. `at` is where the step puts this body.
  function carve(body, step, at, num) {
    const f = step.hollow;
    const t = num(f.t);
    if (!(t > 0)) throw new Error('wall must be more than 0');
    if (step.type === 'sphere') return carveBall(body, step, at, t, num);
    const outline = turnedOutline(step, num);
    if (outline && !isClosed(f) && !body.faces.some(opening(body, f.open))) throw new Error('no flat face to open on that side');
    // An open side that is not flat has no level to run the space out through: that is for the shell.
    const spun = outline && pointed(outline) && !opensCurved(body, f.open);
    const closed = isClosed(f) && !(step.type === 'sweep' && comesBack(sweepPath(step, num)));
    if (spun || closed) {
      const made = (spun && carveSpun(body, outline, step, at, t)) || (closed ? carveClosed : carveTurned)(body, step, at, t, num);
      if (!made) throw tooThick(t);
      return made;
    }
    if (step.type === 'loft') {
      if (!body.faces.some(opening(body, f.open))) throw new Error('no flat face to open on that side');
      const domed = domesOf(step, num).some(Boolean);
      // The shell takes long to fail on a long side, so it only gets what the sections cannot do.
      const long = [f.open ?? '+Z'].flat().some((side) => axisOf(side).letter !== axisOf(step.axis).letter);
      if (long) {
        const made = carveLoft(body, step, at, t, num);
        if (made) return { ...made, moved: true };
      }
      if (!coaxial(step) && !domed) {
        const secs = step.sections.map(({ h, shape }) => ({ h: num(h), d: drawShape(shape, num) }));
        const ax = axisOf(step.axis);
        const opens = [f.open ?? '+Z'].flat().map((side) => axisOf(side).sign * ax.sign);
        const isOpen = (i) => opens.includes(Math.sign(secs[i].h - secs[i ? 0 : secs.length - 1].h));
        // Where the wall takes up a rounded corner the shell is slow to fail, or gives a wrong body.
        // Between round and other sections it can even break the engine, so there it is never tried.
        const mixed = mixesRound(step, secs);
        if (!long && (mixed || losesCorners(secs, isOpen, t) || twistsSoftly(secs))) {
          const made = carveLoft(body, step, at, t, num, true);
          if (made) return made;
          if (mixed) throw tooThick(t);
        }
        try {
          return carveShell(body, f, t, num);
        } catch {
          // the space inside is lofted instead
        }
      }
      const made = !long && carveLoft(body, step, at, t, num);
      if (!made) throw tooThick(t);
      return { ...made, moved: true, unshelled: !coaxial(step) && !domed };
    }
    if (step.type === 'sweep') {
      const layout = once(() => sweepLayout(step, num));
      if (isClosed(f) && layout().closed) {
        const made = carveRing(body, at, t, layout());
        if (!made) throw tooThick(t);
        return made;
      }
      const { faces, runs } = sweepOpening(body, step, at, num, layout);
      if (!faces.length && !isClosed(f)) throw new Error('a sweep needs a side to open: a flat end, or a flat side along its length');
      if (runs) keepOpening(body, f.open, faces);
      else if (faces.length) { // the shell cannot leave a space that no side opens
        try {
          return carveShell(body, f, t, num);
        } catch {
          // the space inside is swept instead
        }
      }
      const made = carveSweep(body, step, at, t, num, layout(), runs);
      if (!made) throw tooThick(t);
      return made;
    }
    if (step.type === 'revolve') {
      // The shell is known to go wrong at a slight corner, so don't wait for it there. A smooth curve it leaves on
      // a surface that OpenCascade cannot cut or join later, such as with a spout.
      const profile = drawProfile(step, num);
      const curved = isCurved(profile);
      const slight = curved || slightCorner(profile);
      const made = slight && carveTurned(body, step, at, t, num);
      if (made && curved) return { ...made, moved: true };
      if (made) return made;
      try {
        return carveShell(body, f, t, num);
      } catch (err) {
        const other = !slight && carveTurned(body, step, at, t, num);
        if (!other) throw err;
        return other;
      }
    }
    const quick = step.type === 'extrude' && (carveEnds(body, step, at, t, num) ?? carveSides(body, step, at, t, num));
    if (quick) return quick;
    try {
      return carveShell(body, f, t, num);
    } catch (err) {
      const made = step.type === 'extrude' && carveOutline(body, step, at, t, num);
      if (!made) throw err;
      return made;
    }
  }

  // Hollows a revolve whose profile has a radius on a corner at an open end, which neither the shell nor the
  // profile moved inwards can open: hollows it with that corner sharp, and turns it again with the radius there, as
  // far as the rim has room for it. Gives that body as `whole` and its step as `again`, or null where it does not work out.
  function carveRim(body, step, at, num) {
    const { dir } = axisOf(step.axis);
    const along = (p) => dot(add(p, at, -1), dir);
    const levels = body.faces.filter(opening(body, step.hollow.open))
      .filter((face) => face.geomType === 'PLANE' && Math.abs(dot(unit(face.normalAt().toTuple()), dir)) > 0.999).map((face) => along(face.center.toTuple()));
    const { curves, radii } = corners.get(drawProfile(step, num)) ?? {};
    if (!curves || !levels.length) return null;
    const isOpen = (curve) => isLevel(curve) && levels.some((h) => Math.abs(curve.firstPoint[1] - h) < 0.01);
    const next = (i) => curves[(i + 1) % curves.length];
    const atRim = radii.map((rad, i) => rad > 0 && isOpen(curves[i]) !== isOpen(next(i)));
    if (!atRim.includes(true)) return null;
    const turned = (rads) => {
      const again = { ...step, profile: roundCorners(curves, rads, () => {}) };
      return { again, whole: spin(again.profile, at, dir, step.angle === undefined ? 360 : num(step.angle)) };
    };
    try {
      const sharp = turned(radii.map((rad, i) => (atRim[i] ? 0 : rad)));
      const made = carve(sharp.whole, sharp.again, at, num);
      const across = (p) => size(add(add(p, at, -1), dir, -along(p)));
      const spots = made.out.edges.flatMap((e) => [e.startPoint.toTuple(), e.endPoint.toTuple()]);
      const fitted = radii.map((rad, i) => {
        if (!atRim[i]) return rad;
        const [x, h] = curves[i].lastPoint;
        const widths = spots.filter((p) => Math.abs(along(p) - h) < TOL).map((p) => Math.abs(across(p) - Math.abs(x))).filter((w) => w > TOL);
        const room = 0.9 * Math.min(...widths); // a rim with nothing flat left would end in a point
        const end = isOpen(curves[i]) ? 0 : 1;
        const flat = end ? next(i) : curves[i];
        const long = Math.abs(flat.firstPoint[0] - flat.lastPoint[0]);
        const fits = (k) => (touchCorner(curves[i], next(i), k)?.uses[end] ?? Infinity) * long <= room;
        if (fits(rad)) return rad;
        let [low, high] = [0, rad];
        for (let n = 0; n < 30; n++) {
          const k = (low + high) / 2;
          if (fits(k)) low = k;
          else high = k;
        }
        return low;
      });
      const { again, whole } = turned(fitted);
      const out = takeOut(whole, made.space());
      // The rounding may not reach the space inside, so that takes away as much as it did without it.
      const [taken, want] = [volumeOf(whole) - volumeOf(out), volumeOf(sharp.whole) - volumeOf(made.out)];
      if (!sound(out) || Math.abs(taken - want) > want * 1e-4) return null;
      const less = new Set(radii.flatMap((rad, i) => (rad - fitted[i] > TOL ? [lessRound(fitted[i], rad, num(step.hollow.t))] : [])));
      return { out, whole, space: made.space, again, less: less.size ? `its rim was ${[...less].join(', and ')}` : null };
    } catch {
      return null;
    }
  }

  function opensCurved(body, sides) {
    const isOpen = opening(body, sides);
    return body.faces.some((face) => face.geomType !== 'PLANE' && isOpen(face));
  }

  // Whether every flat side to open has a real opening in `out`, and not just a slit or none at all.
  const opensAll = (body, out, sides, t) => sides.every((side) => {
    const flat = body.faces.filter(opening(body, nameOf(side))).filter((face) => face.geomType === 'PLANE');
    const area = (faces) => faces.reduce((sum, face) => sum + r.measureArea(face), 0);
    return !flat.length || area(flat) - area(insideOf(body, out, flat).rims) > t * t;
  });

  const nameOf = ({ letter, sign }) => `${sign < 0 ? '-' : '+'}${letter}`;

  // Whether an outline is one smooth curve all round, like a circle or an ellipse, which is drawn as two halves.
  function isRound(d) {
    const curves = loops(d)[0]?.curves ?? [];
    return curves.length > 0 && curves.length < 3 && runsOn(curves);
  }

  // Whether the sides of a closed outline run into one another without a corner.
  const runsOn = (curves) => curves.every((curve, i) => turnAt(curve, curves[(i + 1) % curves.length]) < 0.01);

  // How far along `way` a round outline is widest: halfway between the tips of its two sides.
  function widestAt(d, way) {
    const { curves } = loops(d)[0];
    const [a, b] = [1, -1].map((side) => {
      const reach = ([x, y]) => side * (x * way[1] - y * way[0]);
      const tips = curves.map((curve) => {
        const [from, to] = [curve.firstParameter, curve.lastParameter];
        const better = (k, other) => (reach(curve.value(other)) > reach(curve.value(k)) ? other : k);
        let k = Array.from({ length: 65 }, (_, i) => from + ((to - from) * i) / 64).reduce(better);
        for (let by = (to - from) / 64; by > (to - from) * 1e-9; by /= 2) k = [Math.max(from, k - by), Math.min(to, k + by)].reduce(better, k);
        return curve.value(k);
      });
      return tips.reduce((p, q) => (reach(q) > reach(p) ? q : p));
    });
    return ((a[0] + b[0]) * way[0] + (a[1] + b[1]) * way[1]) / 2;
  }

  // What lies beyond the widest line of a round outline along `way`, with a little room around it. Drawn close to
  // the outline, in lines that touch it all round, because it has to go through the same bends.
  function halfBeyond(d, way) {
    const spots = loops(d)[0].curves.flatMap((curve) => alongCurve(curve, 32));
    const turned = ([x, y], deg) => {
      const [c, s] = [Math.cos, Math.sin].map((f) => f((deg * Math.PI) / 180));
      return [x * c - y * s, y * c + x * s];
    };
    const room = 0.05 * Math.min(d.boundingBox.width, d.boundingBox.height);
    const sides = [-90, -45, 0, 45, 90].map((deg) => {
      const out = turned(way, deg);
      return { out, level: Math.max(...spots.map((p) => p[0] * out[0] + p[1] * out[1])) + room };
    });
    const line = { out: way.map((v) => -v), level: -widestAt(d, way) };
    const meet = (a, b) => {
      const k = a.out[0] * b.out[1] - a.out[1] * b.out[0];
      return [(a.level * b.out[1] - b.level * a.out[1]) / k, (b.level * a.out[0] - a.level * b.out[0]) / k];
    };
    const corners = [line, ...sides].map((side, i, all) => meet(side, all[(i + 1) % all.length]));
    return { d: polyline(corners), middle: between(corners[0], corners.at(-1)) };
  }

  // The half `d` of a round outline that stays when what lies beyond its widest line along `way` goes, and all of it as
  // `round`, drawn so that one curve goes over into the next where that line meets it.
  function inHalves(outline, way) {
    const { d: beyond } = halfBeyond(outline, way);
    const d = outline.cut(beyond);
    const arcs = [d, outline.intersect(beyond)].flatMap((part) => {
      const { curves } = loops(part)[0];
      const line = curves.findIndex(({ geomType }) => geomType === 'LINE');
      return [...curves.slice(line + 1), ...curves.slice(0, line)];
    });
    return { d, round: new r.Drawing(new r.Blueprint(arcs)) };
  }

  // Whether a side of such a sweep, whole and drawn with those seams, lies on the half that goes. `at` is where the sweep is.
  function isBeyond(face, { places, beyond }, at = [0, 0, 0]) {
    const p = add(face.pointOnSurface(0.5, 0.5).toTuple(), at, -1);
    const near = places.reduce((a, b) => (dist(p, b.at) < dist(p, a.at) ? b : a));
    const off = add(p, near.at, -1);
    return dot(off, near.u) * beyond[0] + dot(off, near.v) * beyond[1] > widestAt(near.round, beyond);
  }

  // The half of a sweep of round sections that stays when it opens along its length. Its rim goes straight across between
  // the seams of the whole one, which run along its widest line, so nothing has to be cut.
  function sweptHalf(layout) {
    const whole = sweepSolid(layout, layout.places.map(({ round }) => round));
    const sides = whole.faces.filter((face) => face.geomType !== 'PLANE');
    const kept = sides.filter((face) => !isBeyond(face, layout));
    const others = sides.filter((face) => !kept.includes(face)).flatMap((face) => face.edges);
    const ends = whole.faces.filter((face) => face.geomType === 'PLANE').map((face) => face.edges);
    const edges = kept.flatMap((face) => face.edges);
    const seams = edges.filter((e) => others.some((x) => x.isSame(e)));
    if (seams.length !== 2) throw new Error('the rim is not between two seams');
    const maker = new (r.getOC().BRepOffsetAPI_ThruSections)(false, true, 1e-6);
    for (const seam of seams) maker.AddWire(r.assembleWire([seam]).wrapped);
    maker.Build();
    const [rim] = r.cast(maker.Shape()).faces;
    maker.delete();
    const lids = ends.map((own) => {
      const arc = edges.filter((e) => own.some((x) => x.isSame(e)));
      const line = rim.edges.find((e) => [0, 1].every((k) => arc.some((a) => [0, 1].some((j) => dist(a.pointAt(j).toTuple(), e.pointAt(k).toTuple()) < TOL))));
      return r.makeFace(r.assembleWire([...arc, line]));
    });
    const half = r.makeSolid([...kept, rim, ...lids]);
    if (!sound(half) || !(volumeOf(half) > 0)) throw new Error('the half is not possible');
    return half;
  }

  // halved() for a sweep. Its rim turns along with the path, so opening() is told where it is.
  function halvedSweep(step, num, body, at) {
    if (step[HALF_ON] || !step.sections.every(({ shape }) => isRound(drawShape(shape, num)))) return null;
    const { long } = sweepSides(body, step, at, num);
    if (!long.length) return null;
    const names = long.map(nameOf);
    const ends = [step.hollow.open ?? '+Z'].flat().filter((side) => !names.includes(nameOf(axisOf(side))));
    const halves = once(() => {
      const layout = sweepLayout(step, num);
      const along = (a, b) => a[0] * b[0] + a[1] * b[1];
      const ways = long.map((side) => wayInSections(layout.places, side)).filter((way, i, all) => all.findIndex((other) => along(way, other) > 0.999) === i);
      if (ways.some((a) => ways.some((b) => along(a, b) < -0.7))) throw new Error('a sweep of round sections cannot be open on two opposite sides');
      return ways.map((way) => {
        const drawn = layout.places.map(({ d }) => halfBeyond(d, way));
        const rim = layout.places.map(({ at: o, u, v }, i) => add(at, add(add(o, u, drawn[i].middle[0]), v, drawn[i].middle[1])));
        return { rim, tool: sweepSolid(layout, drawn.map(({ d }) => d)).translate(at) };
      });
    });
    const keep = (whole) => {
      const spots = halves().flatMap(({ rim }) => withMiddles(rim)).map((p) => r.makeVertex(p));
      const flat = sweepEnds(whole, step, at, num);
      const isOpen = opening(whole, ends);
      keepOpening(whole, step.hollow.open, whole.faces.filter((face) => (
        flat.some((end) => end.isSame(face)) ? isOpen(face) : spots.some((p) => r.measureDistanceBetween(p, face) < TOL))));
    };
    return { ends, away: () => ({ beyond: halves().map(({ tool }) => tool), through: [] }), keep };
  }

  // A round section of a loft has no side of its own to open along its length, so a loft with one is hollowed with
  // only its open `ends`. Then `away` gives what lies beyond the widest line of its round sections, and in
  // `through` what opens the space inside along the flat sides of the others. Null for any other step.
  // halvedSweep() does the same for a sweep. `body` is the step's own solid at `at`.
  function halved(step, num, body, at) {
    if (step.type === 'sweep') return halvedSweep(step, num, body, at);
    if (step.type !== 'loft') return null;
    const ax = axisOf(step.axis);
    const sides = [step.hollow.open ?? '+Z'].flat().map((side) => axisOf(side));
    const [ends, long] = [true, false].map((along) => sides.filter(({ letter }) => (letter === ax.letter) === along));
    if (!long.length) return null;
    const secs = step.sections.map(({ h, shape }) => ({ h: num(h), d: drawShape(shape, num) }));
    const round = secs.map(({ d }) => isRound(d));
    if (!round.includes(true)) return null;
    const mixed = round.includes(false);
    const away = (body, at) => {
      if (long.some((a) => long.some((b) => a.letter === b.letter && a.sign !== b.sign))) throw new Error('a loft with round sections cannot be open on two opposite sides');
      const { u, n } = SKETCH[ax.letter];
      const v = cross(n, u);
      const domes = domesOf(step, num);
      const far = 4 * Math.max(...secs.flatMap(({ d }) => d.boundingBox.bounds.flat().map(Math.abs)));
      const flats = long.map((side) => secs.map(({ d }, i) => (round[i] ? null : flatRim(d, side, ax, i))));
      const through = mixed ? long.map((side, k) => slotThrough(body, step, at, { secs, side, long, flats: flats[k], ends, far }, num)) : [];
      const beyondAll = long.flatMap(({ dir }, k) => {
        const way = [dot(u, dir), dot(v, dir)];
        const levels = secs.map(({ d }, i) => flats[k][i]?.level ?? widestAt(d, way));
        const beyond = (level) => polyline([[level, -far], [level + far, -far], [level + far, far], [level, far]].map(([k, w]) => [way[0] * k - way[1] * w, way[1] * k + way[0] * w]));
        const from = (h, level, length) => prism(beyond(level), ax, add(at, ax.dir, h), length);
        if (!mixed && Math.max(...levels) - Math.min(...levels) < TOL) {
          const heights = secs.map(({ h }) => h);
          const [low, more] = [Math.min(...heights), Math.max(...domes) + 1];
          return [from(low - more, levels[0], Math.max(...heights) - low + 2 * more)];
        }
        const caps = domes.flatMap((height, i) => {
          const [end, next] = i ? [secs.at(-1), secs.at(-2)] : secs;
          return height && round.at(-i) ? [from(end.h, levels.at(-i), Math.sign(end.h - next.h) * (height + 1))] : [];
        });
        const all = secs.map(({ h }, i) => ({ h, d: beyond(levels[i]) }));
        if (!mixed) return [loftThrough(all, step, at), ...caps];
        // Between two flat sides the body ends at its own side, so nothing lies beyond it.
        const steps = all.slice(1).flatMap((next, i) => (round[i] || round[i + 1] ? [loftThrough([all[i], next], { ...step, ruled: true }, at)] : []));
        return [...steps, ...caps];
      });
      return { beyond: beyondAll, through };
    };
    return { ends: ends.map(nameOf), away };
  }

  // The open side of a section that is not round, in a loft where others are: how far out it lies, and its two ends.
  function flatRim(d, side, ax, i) {
    const run = runThrough(d, [side], ax, [0, 0, 0]);
    const { u, n } = SKETCH[ax.letter];
    const way = [dot(u, side.dir), dot(cross(n, u), side.dir)];
    const along = (p) => p[0] * way[0] + p[1] * way[1];
    const spots = run?.rims[0].flatMap((curve) => [curve.firstPoint, curve.lastPoint]) ?? [];
    const tips = spots.filter((p) => spots.filter((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < TOL).length === 1);
    if (tips.length !== 2 || loops(d).length > 1 || Math.abs(along(tips[0]) - along(tips[1])) > TOL) {
      throw new Error(`section ${i + 1} of the loft has no single level side to open next to the round ones; open an end, or cut the body open with a later step`);
    }
    return { level: along(tips[0]), tips, out: run.out };
  }

  // From where to where an outline, given as points, reaches at a level along `way`: the stretch around or nearest to `middle`.
  function spanAt(pts, way, level, middle) {
    const flat = pts.map(([x, y]) => [x * way[0] + y * way[1] - level, y * way[0] - x * way[1]]);
    const cuts = flat.flatMap(([a, p], i) => {
      const [b, q] = flat[(i + 1) % flat.length];
      return (a > 0) === (b > 0) ? [] : [p + ((q - p) * a) / (a - b)];
    }).sort((a, b) => a - b);
    const off = ([a, b]) => Math.max(a - middle, middle - b, 0);
    const spans = cuts.flatMap((from, i) => (i % 2 ? [] : [[from, cuts[i + 1]]]));
    return spans.length ? spans.reduce((a, b) => (off(b) < off(a) ? b : a)) : null;
  }

  // What to take out of a loft of round and other sections, hollow but closed underneath, to open it on one side: from
  // amid the space inside, past the flat sides, and no nearer to the ends of those than the wall is thick.
  function slotThrough(body, step, at, { secs, side, long, flats, ends, far }, num) {
    const ax = axisOf(step.axis);
    const t = num(step.hollow.t);
    const { u, n } = SKETCH[ax.letter];
    const v = cross(n, u);
    const way = [dot(u, side.dir), dot(v, side.dir)];
    const level = (p) => p[0] * way[0] + p[1] * way[1];
    const across = (p) => p[1] * way[0] - p[0] * way[1];
    const inset = levelMove(secs, [0, 0], t) * 1.05;
    const edges = once(() => body.edges);
    const high = (p) => dot(add(p, at, -1), ax.dir);
    // Where the edge of the body that starts at a point of one section comes through the next one.
    const follow = (p, i, j) => {
      const from = r.makeVertex(add(add(add(at, ax.dir, secs[i].h), u, p[0]), v, p[1]));
      for (const e of edges()) {
        const over = (k) => high(e.pointAt(k).toTuple()) - secs[j].h;
        let [a, b] = [0, 1];
        if (Math.abs(over(0) - over(1)) < TOL || Math.min(over(0), over(1)) > TOL || Math.max(over(0), over(1)) < -TOL) continue;
        if (r.measureDistanceBetween(from, e) > TOL) continue;
        const up = over(1) > over(0);
        for (let k = 0; k < 40; k++) {
          const half = (a + b) / 2;
          if (over(half) > 0 === up) b = half;
          else a = half;
        }
        const q = add(e.pointAt((a + b) / 2).toTuple(), at, -1);
        return [dot(q, u), dot(q, v)];
      }
      return null;
    };
    // At a round section, where the edges from the ends of the nearest flat side come through it.
    const tipsAt = secs.map((_, i) => {
      const nearest = secs.map((_, j) => j).filter((j) => flats[j]).reduce((a, b) => (Math.abs(b - i) < Math.abs(a - i) ? b : a));
      let { tips } = flats[nearest];
      for (let j = nearest; j !== i && tips; j += Math.sign(i - j)) {
        const met = tips.map((p) => follow(p, j, j + Math.sign(i - j)));
        tips = met.includes(null) ? null : met;
      }
      return tips;
    });
    // Next to a second open side it goes on through the corner between the two.
    const beside = long.map(({ dir }) => across([dot(u, dir), dot(v, dir)]));
    const past = [beside.some((k) => k < -0.5), beside.some((k) => k > 0.5)];
    const outlines = secs.map(({ d }, i) => {
      const room = inwards(flats[i]?.out(2 * inset) ?? d, inset);
      const curves = room && loops(room)[0]?.curves;
      if (!curves) throw tooThick(t);
      const pts = curves.flatMap((curve) => alongCurve(curve, 1).slice(0, -1));
      const middle = across(d.boundingBox.center);
      const widest = flats[i] ? null : widestAt(d, way);
      const back = Math.min(...pts.map(level));
      let foot;
      if (flats[i]) foot = { level: flats[i].level, span: spanAt(pts, way, flats[i].level, across(between(...flats[i].tips))) };
      else {
        const [a, b] = tipsAt[i]?.map(across).sort((x, y) => x - y) ?? [middle, middle];
        const least = Math.min(inset, (Math.max(...pts.map(across)) - Math.min(...pts.map(across))) / 4) / 2;
        const half = Math.max((b - a) / 2 - inset, least);
        foot = { level: tipsAt[i] ? Math.max(...tipsAt[i].map(level)) : widest, span: [(a + b) / 2 - half, (a + b) / 2 + half] };
      }
      if (!foot.span) throw tooThick(t);
      const [left, right] = foot.span;
      // As deep as the section stays wide enough on the way there.
      const tops = widest === null ? [2, 3, 4, 6, 8].map((k) => foot.level - (foot.level - back) / k).filter((k) => foot.level - k > 1.5 * inset) : [widest];
      const top = tops.map((k) => {
        const span = spanAt(pts, way, k, (left + right) / 2);
        return span && { level: k, span: [Math.max(left, span[0]), Math.min(right, span[1])] };
      }).find((one) => one && one.span[1] - one.span[0] > TOL && (widest !== null || [0.2, 0.4, 0.6, 0.8].every((k) => {
        const mix = (a, b) => a + (b - a) * k;
        const span = spanAt(pts, way, mix(one.level, foot.level), (left + right) / 2);
        return span && span[0] < mix(one.span[0], left) + TOL && span[1] > mix(one.span[1], right) - TOL;
      })));
      if (!top) throw tooThick(t);
      const corner = (k, w) => [way[0] * k - way[1] * w, way[1] * k + way[0] * w];
      const sides = ([a, b]) => [past[0] ? -far : a, past[1] ? far : b];
      const rows = [[top.level, sides(top.span)], [Math.max(foot.level, top.level + TOL), sides(foot.span)], [top.level + far, sides(foot.span)]];
      return polyline([...rows.map(([k, [a]]) => corner(k, a)), ...rows.reverse().map(([k, [, b]]) => corner(k, b))]);
    });
    const slot = loftThrough(secs.map(({ h }, i) => ({ h, d: outlines[i] })), step, at);
    // It stops at the wall of an end that stays closed.
    const [first, last] = [secs[0].h, secs.at(-1).h];
    const up = Math.sign(last - first);
    const lid = (sign) => (ends.some((end) => end.sign === sign * ax.sign) ? -1 : t);
    const length = Math.abs(last - first) - lid(-up) - lid(up);
    if (!(length > TOL)) throw tooThick(t);
    return slot.intersect(prism(r.drawCircle(4 * far), ax, add(at, ax.dir, first + up * lid(-up)), up * length));
  }

  // The curves of an outline that lie on open faces, one true or false for each. `place` puts
  // a point of the outline where those faces are.
  const liesOn = (curves, faces, place) => curves.map((curve) => {
    const p = r.makeVertex(place(curve.value((curve.firstParameter + curve.lastParameter) / 2)));
    return faces.some((face) => r.measureDistanceBetween(p, face) < TOL);
  });

  // Runs an outline straight out through its open sides, as far as `end` along `way`.
  // `onOpen` tells which of its curves are open, and at least one is not.
  function runOut(curves, onOpen, way, end) {
    const first = onOpen.findIndex((open, i) => open && !onOpen.at(i - 1));
    const out = (p) => way.map((w, k) => p[k] + w * (end - (p[0] * way[0] + p[1] * way[1])));
    let from = null;
    return curves.flatMap((_, k) => {
      const i = (first + k) % curves.length;
      if (!onOpen[i]) return [curves[i]];
      from ??= curves[i].firstPoint;
      if (onOpen[(i + 1) % curves.length]) return [];
      const to = curves[i].lastPoint;
      const { pendingCurves } = r.draw(from).lineTo(out(from)).lineTo(out(to)).lineTo(to);
      from = null;
      return pendingCurves;
    });
  }

  // How far an outline reaches along `way`.
  const reachOf = (d, way) => {
    const [[x, y], [x2, y2]] = d.boundingBox.bounds;
    return Math.max(x * way[0], x2 * way[0]) + Math.max(y * way[1], y2 * way[1]);
  };

  // An outline with others as its holes.
  const withHoles = (curves, holes) => {
    const around = new r.Blueprint(curves);
    return new r.Drawing(holes.length ? new r.CompoundBlueprint([around, ...holes]) : around);
  };

  // Finds the open sides of one section of a loft as on an extrude of it, or null where it has none.
  // `spots` are points in space on those sides, `rims` the curves of the outline on each, and `out` gives
  // the outline run out through them.
  function runThrough(d, sides, ax, o) {
    const { u, n } = SKETCH[ax.letter];
    const v = cross(n, u);
    const [outer, ...holes] = loops(d);
    if (!outer) return null;
    const slab = prism(d, ax, o, 1);
    const place = ([x, y]) => add(add(o, u, x), v, y);
    const found = sides.map((side) => ({
      way: [dot(u, side.dir), dot(v, side.dir)],
      onOpen: liesOn(outer.curves, slab.faces.filter(opening(slab, nameOf(side))), place),
    }));
    if (found.some(({ onOpen }) => !onOpen.includes(true) || !onOpen.includes(false))) return null;
    const spots = outer.curves.filter((_, i) => found.some(({ onOpen }) => onOpen[i]))
      .map((curve) => place(curve.value((curve.firstParameter + curve.lastParameter) / 2)));
    const out = (by) => withHoles(found.reduce((curves, { way, onOpen }) => {
      const still = curves.map((curve) => outer.curves.some((c, i) => c === curve && onOpen[i]));
      return runOut(curves, still, way, reachOf(d, way) + by);
    }, outer.curves), holes);
    // The part of that outline, moved inwards by `inset`, that leads through each open side: from `far` outside it to
    // `inset` deep, and on to `tip`, getting narrower. Each is a list of the points
    // it goes round, with a second one where an arc leads there. Null where a side is not straight.
    const slots = (inset, far, tip) => {
      const list = found.map(({ way, onOpen }) => {
        const first = onOpen.findIndex((open, i) => open && !onOpen.at(i - 1));
        const count = onOpen.filter(Boolean).length;
        const curves = Array.from({ length: count }, (_, k) => outer.curves[(first + k) % onOpen.length]);
        const [from, to] = [curves[0].firstPoint, curves.at(-1).lastPoint];
        const level = (p) => p[0] * way[0] + p[1] * way[1];
        const straight = curves.every((c, i) => c.geomType === 'LINE' && onOpen[(first + i) % onOpen.length] && Math.abs(level(c.lastPoint) - level(from)) < TOL);
        if (!straight || Math.abs(level(from) - level(to)) > TOL) return null;
        const wide = Math.hypot(to[0] - from[0], to[1] - from[1]);
        const along = [0, 1].map((k) => (to[k] - from[k]) / wide);
        // One end of the slot, as points [towards the middle, inwards] from the corner there. The wall next to it leaves along `wall`.
        const end = (wall, across) => {
          let turn = Math.atan2(-dot([...wall, 0], [...across, 0]), -level(wall)); // more than 0 where the body widens inwards
          for (const exact of [0, Math.PI / 2]) if (Math.abs(turn - exact) < 1e-3) turn = exact;
          if (turn < -0.7 || turn > Math.PI / 2) return null;
          const on = (angle) => [inset * Math.cos(angle), inset * Math.sin(angle)];
          const [x, y] = turn < 0 ? [inset, -inset * Math.tan(-turn / 2)] : on(turn);
          const deep = [x - (inset - y) * (turn < Math.PI / 2 ? Math.tan(turn) : 0), inset];
          return { bend: turn > 0 ? { start: on(0), via: on(turn / 2) } : null, line: [[x, y], ...(inset - y > TOL ? [deep] : []), [deep[0] + tip - inset, tip]] };
        };
        const before = outer.curves.at(first - 1);
        const after = outer.curves[(first + count) % onOpen.length];
        const [a, b] = [end(before.tangentAt(1).map((v) => -v), along), end(after.tangentAt(0), along.map((v) => -v))];
        if (!a || !b || wide - inset * 2 < inset / 10 || wide - a.line.at(-1)[0] - b.line.at(-1)[0] < inset / 10) return null;
        const place = (corner, sign) => ([x, y]) => corner.map((v, k) => v + sign * along[k] * x - way[k] * y);
        const [atA, atB] = [place(from, 1), place(to, -1)];
        return [
          [atA([inset, -far])], [atB([inset, -far])],
          ...(b.bend ? [[atB(b.bend.start)], [atB(b.line[0]), atB(b.bend.via)]] : [[atB(b.line[0])]]), ...b.line.slice(1).map((p) => [atB(p)]),
          ...a.line.toReversed().map((p) => [atA(p)]), ...(a.bend ? [[atA(a.bend.start), atA(a.bend.via)]] : []),
        ];
      });
      return list.includes(null) ? null : list;
    };
    const rims = found.map(({ onOpen }) => outer.curves.filter((_, i) => onOpen[i]));
    return { spots, out, rims, slots };
  }

  // An outline run straight out through the open sides it reaches, and then moved inwards.
  // `o` is where it is drawn and `ends` how far the body goes from there along its axis.
  // Adds each side it opens to `opened`. Null when no space is left.
  function spaceOutline(d, { body, ax, o, ends, sides, t, opened }) {
    const [outer, ...holes] = loops(d);
    if (!outer) return null;
    const { u, n } = SKETCH[ax.letter];
    const v = cross(n, u);
    const dir = 'XYZ'.split('').map((letter) => (letter === ax.letter ? 1 : 0));
    let { curves } = outer;
    for (const side of sides.filter(({ letter }) => letter !== ax.letter)) {
      const faces = body.faces.filter(opening(body, nameOf(side)));
      const way = [dot(u, side.dir), dot(v, side.dir)];
      const along = (p) => p[0] * way[0] + p[1] * way[1];
      // The other outline may end the body before this one does, so past a square face counts as open.
      // On a slope the faces themselves tell it.
      const isSquare = (face) => face.geomType === 'PLANE' && Math.abs(dot(unit(face.normalAt().toTuple()), side.dir)) > 0.999;
      const levelOf = (face) => dot(add(face.center.toTuple(), o, -1), side.dir);
      const square = faces.filter(isSquare).map(levelOf);
      const level = square.length ? Math.max(...square) : Infinity;
      const others = faces.filter((face) => !isSquare(face) || levelOf(face) < level - 0.01);
      const onOpen = curves.map((curve) => {
        const [first, middle, last] = [0, 0.5, 1].map((k) => curve.value(curve.firstParameter + (curve.lastParameter - curve.firstParameter) * k));
        if ([first, middle, last].every((p) => along(p) > level - TOL)) return true;
        return others.length > 0 && [0.5, 0.25, 0.75, 0.1, 0.9].some((k) => {
          const p = r.makeVertex(add(add(add(o, u, middle[0]), v, middle[1]), dir, ends[0] + (ends[1] - ends[0]) * k));
          return others.some((face) => r.measureDistanceBetween(p, face) < TOL);
        });
      });
      if (!onOpen.includes(true) || !onOpen.includes(false)) continue;
      opened.add(side);
      curves = runOut(curves, onOpen, way, reachOf(d, way) + 2 * t);
    }
    return inwards(withHoles(curves, holes), t);
  }

  // Extrudes the space inside of an extrude with a free curve in its outline that is open at an end.
  // It is the one that OpenCascade's shell makes, but moving the outline takes far less time than
  // moving the walls. Null where it does not work out: the shell can still do it then.
  function carveEnds(body, step, at, t, num) {
    const ax = axisOf(step.axis);
    const sides = [step.hollow.open ?? '+Z'].flat().map((side) => axisOf(side));
    if (trimmedWithin(step) || sides.some(({ letter }) => letter !== ax.letter)) return null;
    const isOpen = opening(body, step.hollow.open);
    const ends = body.faces.filter((face) => face.geomType === 'PLANE' && Math.abs(dot(unit(face.normalAt().toTuple()), ax.dir)) > 0.999);
    const [open, lids] = [body.faces.filter(isOpen), ends.filter((face) => !isOpen(face))];
    if (ends.length !== 2 || !open.length || open.length + lids.length !== 2 || open[0].wires.length !== 1) return null;
    if (open[0].edges.every((e) => ['LINE', 'CIRCLE'].includes(e.geomType))) return null;
    try {
      const way = unit(open[0].normalAt().toTuple()).map((v) => -v);
      const length = Math.abs(dot(add(ends[0].center.toTuple(), ends[1].center.toTuple(), -1), way)) - t * lids.length;
      if (!(length > TOL)) return null;
      const inner = inwards(drawShape(step.shape, num), t);
      const level = dot(add(open[0].center.toTuple(), at, -1), ax.dir);
      const space = prism(inner, ax, add(at, ax.dir, level), length * Math.sign(dot(way, ax.dir)));
      const volume = volumeOf(space);
      const parts = { ...insideOf(body, space, open), volume };
      const out = without(body, { parts, space: () => space }, isOpen);
      const taken = volumeOf(body) - volumeOf(out);
      if (space.solids.length !== 1 || !(volume > 1e-6) || Math.abs(taken - volume) > volumeOf(body) * 1e-4 || !sound(out)) return null;
      return keepsWall(body, out, parts, () => space, isOpen, t) ? { out, space: () => space, parts, moved: true } : null;
    } catch {
      return null;
    }
  }

  // The same for flat sides along the length: the outline moved inwards, run on to those sides. Next to a rounded
  // corner that runs into such a side it goes straight out, as in carveShell(), so that the wall ends in a point there,
  // but no nearer than `t` to where the side before that corner would go on.
  function carveSides(body, step, at, t, num) {
    const sides = [step.hollow.open ?? '+Z'].flat().map((side) => axisOf(side));
    if (trimmedWithin(step) || sides.some(({ letter }) => letter === axisOf(step.axis).letter)) return null;
    try {
      const d = drawShape(step.shape, num);
      const [outer, ...holes] = loops(d);
      if (holes.length || !outer.curves.some(isFree)) return null;
      const { ax, o, fill } = betweenLids(step, at, sides, t, num);
      const isOpen = opening(body, step.hollow.open);
      const open = body.faces.filter(isOpen);
      const { u, n } = SKETCH[ax.letter];
      const v = cross(n, u);
      if (open.some((face) => face.geomType !== 'PLANE')) return null;
      const planes = open.map((face) => ({ on: face.center.toTuple(), out: unit(face.normalAt().toTuple()) }));
      const onOpen = outer.curves.map((curve) => curve.geomType === 'LINE' && planes.some(({ on, out }) => (
        [curve.firstPoint, curve.lastPoint].every(([x, y]) => Math.abs(dot(add(add(add(o, u, x), v, y), on, -1), out)) < TOL))));
      // Moving an outline whose corners the wall takes up is slow, and next to the open side it is of no use here.
      const besideOpen = outer.curves.filter((_, i) => !onOpen[i] && (onOpen.at(i - 1) || onOpen[(i + 1) % onOpen.length]));
      if (!besideOpen.length || !besideOpen.every((curve) => curve.geomType === 'LINE' || (curve.geomType === 'CIRCLE' && radiusOf(curve) > t + TOL))) return null;
      const inner = inwards(d, t);
      const outline = inner && loops(inner).length === 1 && runToSides(outer.curves, onOpen, loops(inner)[0].curves, t);
      const space = outline && fill(outline);
      if (!space || space.solids.length !== 1) return null;
      const parts = { ...insideOf(body, space, open), volume: volumeOf(space), lids: true };
      const out = without(body, { parts, space: () => space }, isOpen);
      // inwards() has measured the wall. The way out is only nearer to it where it ends in a point.
      return sound(out) && parts.within && open.reduce((sum, face) => sum + r.measureArea(face), 0) > t * t ? { out, space: () => space, parts, moved: true, inner } : null;
    } catch {
      return null;
    }
  }

  function radiusOf(curve) {
    const adaptor = curve.adaptor();
    const circle = adaptor.Circle();
    const out = circle.Radius();
    for (const one of [circle, adaptor]) one.delete();
    return out;
  }

  // The outline `inner`, which is `outer` moved inwards by `t`, run on to the open curves of `outer`. Null unless those
  // are straight and follow each other, each with a side of `inner` beside it, and end at a straight side or a rounded corner.
  function runToSides(outer, onOpen, inner, t) {
    const flat = ([x, y]) => [x, y, 0];
    const runOf = (open) => {
      const first = open.findIndex((x, i) => x && !open.at(i - 1));
      const count = open.filter(Boolean).length;
      return first >= 0 && open.every((_, i) => open[(first + i) % open.length] === i < count) ? { first, count } : null;
    };
    const run = runOf(onOpen);
    const lines = run ? Array.from({ length: run.count }, (_, i) => outer[(run.first + i) % outer.length]) : [];
    if (!lines.length || lines.some(({ geomType }) => geomType !== 'LINE')) return null;
    // How far a point is to the right of a straight line.
    const level = (line, p) => dot(add(flat(p), flat(line.firstPoint), -1), cross(unit(flat(line.tangentAt(0))), [0, 0, 1]));
    const lies = (line, p) => Math.abs(Math.abs(level(line, p)) - t) < TOL;
    const beside = inner.map((curve) => (curve.geomType === 'LINE' && lines.find((line) => (
      lies(line, curve.firstPoint) && lies(line, curve.lastPoint) && level(line, curve.firstPoint) * level(line, curve.lastPoint) > 0))) || null);
    const own = runOf(beside.map(Boolean));
    if (own?.count !== lines.length || new Set(beside.filter(Boolean)).size !== lines.length) return null;

    // The way from an end of `inner` on to the open side, seen from the first or the last open line:
    // `step` is the way round `outer` from there to the closed curves.
    const wayOut = (line, step) => {
      const end = flat(step > 0 ? line.lastPoint : line.firstPoint);
      const moved = inner[beside.indexOf(line)];
      const p = [moved.firstPoint, moved.lastPoint].map(flat).reduce((x, y) => (dist(y, end) < dist(x, end) ? y : x));
      const along = unit(flat(line.tangentAt(0)));
      const out = cross(along, [0, 0, 1]).map((v) => -v * Math.sign(level(line, p)));
      const [next, past] = [1, 2].map((k) => outer.at((outer.indexOf(line) + step * k) % outer.length));
      // The way a curve runs towards the open side, where it is nearest to it or furthest from it.
      const towards = (curve, near) => unit(flat(curve.tangentAt((step > 0) === near ? 0 : 1))).map((v) => -v * step);
      const way = towards(next, true);
      let points;
      if (Math.abs(dot(way, along)) < 0.9998) {
        if (next.geomType !== 'LINE' || !lies(next, p) || dot(way, out) < 0.1) return null;
        points = [add(p, way, t / dot(way, out))];
      } else {
        if (next.geomType !== 'CIRCLE' || dist(add(p, out, t), end) > TOL) return null;
        const side = towards(next, false);
        if (dot(side, towards(past, true)) < 0.9998) return null;
        points = [end];
        const far = flat(step > 0 ? next.lastPoint : next.firstPoint);
        const rise = dot(side, out);
        if (rise > 1e-3 && Math.abs(dot(side, along)) > 1e-3) { // the side would go on to where the opening is
          const aside = cross(side, [0, 0, 1]);
          const from = add(far, aside, t * Math.sign(dot(aside, add(p, far, -1))));
          const meets = add(from, side, dot(add(p, from, -1), along) / dot(side, along));
          const up = dot(add(meets, p, -1), out);
          if (up < 0) return null;
          if (up < t - TOL) points = [meets, add(meets, side, (t - up) / rise)];
        }
      }
      const on = points.at(-1);
      const [a, b] = [line.firstPoint, line.lastPoint].map(flat);
      return Math.max(dist(on, a), dist(on, b)) < dist(a, b) + TOL ? [p, ...points] : null;
    };
    const [from, to] = [wayOut(lines[0], -1), wayOut(lines.at(-1), 1)];
    if (!from || !to || (lines.length === 1 && dot(add(to.at(-1), from.at(-1), -1), flat(lines[0].tangentAt(0))) < TOL)) return null;
    const path = [...from, ...lines.slice(1).map((line) => flat(line.firstPoint)), ...to.toReversed()];
    if (dist(path[0], flat(inner[own.first].firstPoint)) > TOL) path.reverse();
    const { pendingCurves } = path.slice(1).reduce((pen, [x, y]) => pen.lineTo([x, y]), r.draw(path[0].slice(0, 2)));
    const kept = Array.from({ length: inner.length - own.count }, (_, i) => inner[(own.first + own.count + i) % inner.length]);
    return new r.Drawing(new r.Blueprint([...kept, ...pendingCurves]));
  }

  // Where an extrude is drawn, and `fill`, which extrudes the outline of the space inside from one
  // closed end to the other. It goes on to an open end, and gives null when there is no room.
  function betweenLids(step, at, sides, t, num) {
    const ax = axisOf(step.axis);
    const depth = num(step.depth);
    const o = step.both ? add(at, ax.dir, -depth / 2) : at;
    const lid = (sign) => (sides.some(({ letter, sign: s }) => letter === ax.letter && s === sign * ax.sign) ? 0 : t);
    const up = Math.sign(depth);
    const length = Math.abs(depth) - lid(-up) - lid(up);
    const fill = (outline) => (length > TOL ? prism(outline, ax, add(o, ax.dir, up * lid(-up)), up * length) : null);
    return { ax, o, fill };
  }

  // Extrudes the space inside, where OpenCascade's shell fails: to open a side that is a smooth
  // curve or runs smoothly into one, where the faces of two outlines meet at a slant, in a point
  // or in one plane, and where a rounded corner is no larger than the wall, so it shrinks to nothing.
  function carveOutline(body, step, at, t, num) {
    const sides = [step.hollow.open ?? '+Z'].flat().map((side) => axisOf(side));
    const { ax, o, fill } = betweenLids(step, at, sides, t, num);
    const box = body.boundingBox.bounds;
    const opened = new Set(sides.filter(({ letter }) => letter === ax.letter));
    const inside = (d, axis, from) => {
      const k = 'XYZ'.indexOf(axis.letter);
      return spaceOutline(d, { body, ax: axis, o: from, ends: box.map((p) => p[k] - from[k]), sides, t, opened });
    };
    const inner = inside(drawShape(step.shape, num), ax, o);
    const { within } = trimmedWithin(step) ? step : {};
    const second = within && inside(drawWithin(within, num), axisOf(within.axis), points(within.at, num)[0]);
    if (opened.size < sides.length || (within && !second)) return null;
    const full = inner && fill(inner);
    if (!full) return null;
    const space = body.intersect(second ? cutTo(full, second, within, num) : full);
    if (!(volumeOf(space) > 1e-6)) return null;
    const out = body.cut(space);
    // The space always comes out whole through an end that nothing trims, however narrow it is.
    const unsure = within ? sides : sides.filter(({ letter }) => letter !== ax.letter);
    if (!sound(out) || !opensAll(body, out, unsure, t)) return null;
    const isOpen = opening(body, step.hollow.open);
    const parts = insideOf(body, out, body.faces.filter(isOpen));
    return keepsWall(body, out, parts, () => space, isOpen, t) ? { out, space: () => space } : null;
  }

  // Also works where rounded corners run into the open side.
  function carveShell(body, f, t, num) {
    const corners = roundedCorners(body, opening(body, f.open), t);
    const full = corners.reduce((acc, { fill }) => acc.fuse(fill), body);
    // Without its rounded corners a chamfer can be wide enough for a slope, but the same faces have to open.
    const made = withoutSlopes(opening(body, f.open).slopes ? [] : ['X', 'Y', 'Z'], () => hollowed(full, f, num));
    if (!corners.length) return made;
    const space = corners.reduce((acc, { wall }) => (wall ? acc.cut(wall) : acc), made.space());
    const out = body.cut(space);
    // Large corners can leave only a slit between them, which opens nothing.
    const gap = body.faces.filter(opening(body, f.open)).reduce((sum, face) => sum + r.measureArea(face), 0);
    if (!(sound(out) && r.measureVolume(space) > 1e-6 && gap > t * t)) throw tooThick(t);
    return { out, space: () => space };
  }

  // Hollows a step's own solids before they are placed and joined. `soft` comes
  // from soften, `sharp` has them unrounded. One that cannot take the wall stays solid.
  // Gives each solid as `made`, and as `whole` what it was before it was hollow. `space` gives
  // what was taken out, where that is known, but it may run on out of an open side.
  function thin(soft, sharp, f, num, warn, box) {
    if (!takes(f, 'hollow', warn)) return soft.map(({ solid }) => ({ whole: solid, made: solid }));
    let failed = null;
    let less = null;
    const out = soft.map((one, i) => {
      try {
        const at = points(f.at, num)[i];
        const made = thinOpen(one, one.from ?? sharp[i], at, readable(f, at, num, box), num, warn);
        less ??= made.less ?? one.tight;
        return made;
      } catch (err) {
        failed = reason(err, f, 'hollow');
        const { solid } = one.tight ? soften([sharp[i]], { ...f, at: points(f.at, num)[i] }, num, warn, true)[0] : one;
        return { whole: solid, made: solid };
      }
    });
    if (less) warn(less);
    if (failed) warn(`it was left solid: ${failed}`);
    return out;
  }

  // The space inside an extrude whose rounding goes on around an open upright side, because rounded
  // corners run into it: the outline moved in by the wall, with its edges rounded by `rad`, and from
  // there straight out through what is left flat of that side. Its `pieces` are the faces of the `core`, the `mouths`
  // that lead out, and the `floors` where those two meet. Null where that does not work.
  function roundedSpace(body, sharp, at, plain, rad, f, num) {
    if (f.type !== 'extrude' || trimmedWithin(f)) return null;
    const t = num(f.hollow.t);
    const sides = [f.hollow.open ?? '+Z'].flat().map((side) => axisOf(side));
    const { ax, fill } = betweenLids(f, at, sides, t, num);
    const upright = sides.filter(({ letter }) => letter !== ax.letter);
    // What is between two open sides next to each other has to go as well.
    if (!upright.length || upright.some(({ letter }) => letter !== upright[0].letter)) return null;
    const inner = plain.inner ?? inwards(drawShape(f.shape, num), t);
    const core = inner && fill(inner);
    if (!core) return null;
    // An edge around the opening stays sharp where it did so outside.
    const middle = (e) => e.pointAt(0.5).toTuple();
    const spared = onRim(sharp, f.hollow.open);
    const rims = sharp.edges.filter(spared).map((e) => ({ at: middle(e), sharp: r.measureDistanceBetween(r.makeVertex(middle(e)), body) < TOL }));
    const onCore = onRim(core, f.hollow.open);
    const skip = (e) => onCore(e) && rims.reduce((a, b) => (dist(b.at, middle(e)) < dist(a.at, middle(e)) ? b : a)).sharp;
    const soft = blend(core, { type: 'fillet', r: rad, skip }, num, () => {}, true);
    const ways = upright.flatMap((side) => {
      const isOpen = opening(soft, nameOf(side));
      return soft.faces.filter(isOpen).map((face) => ({ face, dir: side.dir, bend: isOpen.slopes && face.geomType === 'CYLINDRE' }));
    });
    if (!ways.every(({ face, bend }) => bend || (face.geomType === 'PLANE' && r.measureArea(face) > t * t))) return null;
    const mouths = ways.map(({ face, dir, bend }) => {
      const normal = unit(face.normalAt().toTuple());
      // Straight out, so that nothing stays between two faces that meet at a bend.
      const out = dir.map((v) => (v * t) / (bend ? 0.7 : dot(normal, dir)));
      const solid = sharedPart(r.basicFaceExtrusion(face.clone(), new r.Vector(out)), plain.space());
      const onFace = (x) => (bend ? isAlike(x, face)
        : x.geomType === 'PLANE' && Math.abs(dot(add(x.center.toTuple(), face.center.toTuple(), -1), normal)) < TOL && Math.abs(dot(unit(x.normalAt().toTuple()), normal)) > 0.9999);
      return { solid, faces: solid.faces.filter((x) => !onFace(x)) };
    });
    // Two ways out next to each other have a face in common, which is not on the outside of the space.
    const isInside = (x, own) => mouths.some(({ faces }) => faces !== own && faces.some((other) => isAlike(x, other)));
    const kept = soft.faces.filter((x) => !ways.some(({ face }) => face.isSame(x)));
    const whole = sewn(
      () => [...kept, ...mouths.flatMap(({ faces }) => faces.filter((x) => !isInside(x, faces)))],
      mouths.reduce((sum, { solid }) => sum + volumeOf(solid), volumeOf(soft)),
    ) ?? mouths.reduce((all, { solid }) => all.fuse(solid), soft);
    return { space: whole, pieces: { core: kept, floors: ways.map(({ face }) => face), mouths: mouths.map(({ solid }) => solid) } };
  }

  // For a wall thinner than the rounding, where OpenCascade's shell fails: rounds
  // the space inside the unrounded solid along with it, or else rounds the solid
  // by no more than its wall.
  function thinRounded(body, sharp, at, plain, used, f, num) {
    const t = num(f.hollow.t);
    const space = plain.space();
    const sides = f.hollow.open;
    // Where a rounded corner runs into the open side the wall ends in a point, and
    // the rounding goes on around the opening: measure from one wall further in.
    const lip = roundedCorners(sharp, opening(sharp, sides), t).length ? once(() => rims(sharp, f.hollow, num)) : null;
    const cutOut = (whole, inner, pieces) => {
      const isOpen = openingOf(whole, f, at, num);
      const openings = whole.faces.filter(isOpen);
      const parts = insideOf(whole, inner, openings);
      const deep = once(() => (lip ? takeOut(inner, lip(), false) : inner));
      const walls = lip ? insideOf(whole, deep(), openings) : parts;
      const closed = whole.faces.filter((face) => !isOpen(face));
      const misfit = () => new Error('the wall does not fit its rounded edges');
      // Looks a little further than the limit, because the nearest spot may lie between two points.
      const gauge = wallGauge(closed, t * 0.95);
      const gap = walls.inner.length ? gauge.gap(walls.inner) : 0;
      gauge.done();
      // Two points too close to each other settle it, before anything is cut or measured exactly.
      if (walls.inner.length && gap < t * 0.85 - TOL) throw misfit();
      const volume = volumeOf(inner);
      const made = without(whole, { parts: parts.within ? { ...parts, volume, lids: Boolean(lip) } : null, space: () => inner, pieces }, isOpen, isClosed(f.hollow));
      // Points don't tell inside from outside: a space that comes out through a wall takes away less than its volume.
      if (openings.every((face) => face.geomType === 'PLANE')) walls.within &&= Math.abs(volumeOf(whole) - volumeOf(made) - volume) < volume * 1e-4;
      else walls.within = leavesWhole(closed, made);
      if (!sound(made) || !keepsWall(whole, made, walls, deep, isOpen, t * 0.85 + TOL, gap)) throw misfit();
      return { whole, made, space: () => inner };
    };
    const round = (solid, rad, edges, skip) => blend(solid, { type: 'fillet', r: rad, edges, skip }, num, () => {}, true);
    if (lip) {
      try {
        const made = roundedSpace(body, sharp, at, plain, used - t, f, num);
        if (made) return { ...cutOut(body, made.space, made.pieces), used };
      } catch {
        // the space inside the unrounded solid is rounded instead
      }
    }
    try {
      // The space can stick out at such a corner or an open end, and then takes away less than its volume.
      const taken = volumeOf(sharp) - volumeOf(plain.out);
      const own = Math.abs(taken - volumeOf(space)) < taken * 1e-5 ? space : space.intersect(sharp);
      const open = onRim(own, sides);
      // Rounding the ends of the wall at such a corner would make them thinner.
      const skip = (e) => open(e) || (lip && r.measureDistanceBetween(r.makeVertex(e.pointAt(0.5).toTuple()), r.makeCompound(lip())) < TOL);
      return { ...cutOut(body, round(own, used - t, 'all', skip)), used };
    } catch {
      const edges = f.round.edges ?? 'all';
      return { ...cutOut(round(sharp, t, edges, edges === 'all' ? onRim(sharp, sides) : undefined), space), used: t };
    }
  }

  const lessRound = (used, asked, t) => `rounded by ${+used.toFixed(3)} mm, because ${+asked.toFixed(3)} mm does not fit with a wall of ${+t.toFixed(3)} mm`;

  // thinOne() with the slopes of its open sides, or without them and a warning where that fails.
  function thinOpen(soft, sharp, at, f, num, warn) {
    return withoutSlopes(loftLetters([f]), () => openSlopes([soft.solid, sharp], f, warn, () => {
      const made = thinOne(soft, sharp, at, f, num);
      if (f.type !== 'sphere') opening(made.whole, f.hollow.open); // looked up here, so that it is this one later too
      return made;
    }));
  }

  // Gives the hollow solid as `made`, what it was before as `whole`, and in `less`
  // what to report when the wall made its rounding smaller or left its edges sharp.
  function thinOne(soft, sharp, at, f, num) {
    const half = halved(f, num, sharp, at);
    if (half) {
      const { beyond, through } = half.away(sharp, at);
      const all = thinOne(soft, sharp, at, { ...f, hollow: { ...f.hollow, open: half.ends } }, num);
      const [whole, made] = [[all.whole, beyond], [all.made, [...through, ...beyond]]].map(([solid, tools]) => tools.reduce((rest, tool) => takeOut(rest, tool), solid));
      if (!sound(made) || !(volumeOf(made) > 1e-6) || (through.length && made.solids.length !== 1)) throw tooThick(num(f.hollow.t));
      half.keep?.(whole);
      return { less: all.less, whole, made };
    }
    const across = sidesAcross(f, num);
    const ways = across.map((side) => nameOf(axisOf(side)));
    if (ways.some((way) => ways.includes(`${way[0] === '+' ? '-' : '+'}${way[1]}`))) throw new Error('a turned body cannot be open on two opposite sides of its axis');
    const ends = [f.hollow.open ?? '+Z'].flat().filter((side) => !across.includes(side));
    const step = across.length ? { ...f, hollow: { ...f.hollow, open: ends } } : f;
    const opened = (one) => (across.length ? { ...one, space: null, whole: withoutHalves(one.whole, across, at), made: withoutHalves(one.made, across, at) } : one);
    // Whether the wall fits is far quicker to tell without the rounding.
    let plain;
    try {
      plain = carve(sharp, step, at, num);
    } catch (err) {
      plain = step.type === 'revolve' ? carveRim(sharp, step, at, num) : null;
      if (!plain) throw err;
      const rounded = { ...f, at, profile: plain.again.profile };
      const [again] = soft.solid === sharp ? [{ solid: plain.whole }] : soften([plain.whole], rounded, num, () => {});
      const made = thinCarved(again, plain.whole, at, plain, rounded, { ...plain.again, at }, opened, num);
      return { ...made, less: [plain.less, made.less].filter(Boolean).join('; ') || undefined };
    }
    return thinCarved(soft, sharp, at, plain, f, step, opened, num);
  }

  // The rest of thinOne(), once the unrounded solid is hollow: `plain` is what carve() made of it for `step`,
  // which is `f` without the open sides across its axis, and `opened` opens those.
  function thinCarved(soft, sharp, at, plain, f, step, opened, num) {
    const bare = () => opened({ whole: plain.whole ?? sharp, made: plain.out, space: plain.space });
    if (soft.solid === sharp) return bare();
    try {
      return opened(thinSoft(soft, sharp, at, plain, step, num));
    } catch (err) {
      const t = num(f.hollow.t);
      if (!soft.some && soft.used > t) {
        try {
          const [again] = soften([sharp], { ...f, at, round: { ...(typeof f.round === 'object' && f.round), r: t } }, num, () => {});
          if (again.used) {
            const from = again.from ?? sharp;
            const made = opened(thinSoft(again, from, at, from === sharp ? plain : carve(from, step, at, num), step, num));
            return { ...made, less: again.some ? again.less : lessRound(again.used, soft.used, t) };
          }
        } catch {
          // it is worth more hollow than rounded
        }
      }
      return { ...bare(), less: `its edges were left sharp: ${reason(err)}` };
    }
  }

  // Hollows a rounded solid. `plain` is what carve() made of the unrounded one: `moved` when its outlines
  // were moved inwards, and `unshelled` when that was because OpenCascade's shell had failed on it.
  function thinSoft({ solid: s, used }, sharp, at, plain, f, num) {
    const t = num(f.hollow.t);
    const fits = (made) => sound(made) && volumeOf(made) < volumeOf(s) - 1e-6;
    // Rounded edges cannot shrink by their radius or more, but then the space
    // inside the unrounded solid leaves walls that are thick enough.
    if (t >= used) {
      const made = plain.turned ? carveRounded(s, plain.turned, f.hollow.open, t, used) : without(s, plain, openingOf(s, f, at, num), isClosed(f.hollow));
      if (!fits(made)) throw new Error('the wall does not fit its rounded edges');
      return { whole: s, made, space: plain.turned ? null : plain.space };
    }
    const roundSpace = once(() => thinRounded(s, sharp, at, plain, used, f, num));
    if (plain.moved) { // the shell rarely works on the rounding of such a body, and is slow to fail
      try {
        if (roundSpace().used === used) return roundSpace();
      } catch {
        // the shell may still do it
      }
    }
    try {
      if (plain.turned) return { whole: s, made: carveRounded(s, plain.turned, f.hollow.open, t, used) };
      if (plain.unshelled) throw new Error('the shell fails without the rounding already');
      // A shell that fails can damage the solid it is given, so it gets a copy.
      const copy = s.clone().translate([0, 0, 0]);
      const open = s.faces.map(openingOf(s, f, at, num)); // the copy has its faces in the same order
      const isOpen = (face) => copy.faces.some((x, i) => open[i] && x.isSame(face));
      const made = hollow(copy, f.hollow, num, isOpen);
      if (fits(made)) {
        const space = () => sewnSpace(insideOf(copy, made, copy.faces.filter(isOpen)), volumeOf(copy) - volumeOf(made));
        return { whole: s, made, space };
      }
    } catch {
      // the space inside is rounded instead
    }
    const rounded = roundSpace();
    if (rounded.used === used) return rounded;
    return { ...rounded, less: lessRound(rounded.used, used, t) };
  }

  // The sides that "rot" turns into the named ones, or null when it turns them askew.
  function beforeRot(sides, rot, num) {
    const dirs = [sides ?? '+Z'].flat().map((o) => axisOf(o).dir);
    const about = axisOf(rot.axis).dir;
    const back = -num(rot.deg) * Math.PI / 180;
    const out = dirs.map((v) => {
      const turned = add(add(v.map((x) => x * Math.cos(back)), cross(about, v), Math.sin(back)), about, dot(about, v) * (1 - Math.cos(back)));
      const k = turned.findIndex((x) => Math.abs(x) > 1 - 1e-6);
      return k < 0 ? null : (turned[k] < 0 ? '-' : '+') + 'XYZ'[k];
    });
    return out.includes(null) ? null : out;
  }

  // Whether a step rounds its solid and is not hollow yet.
  function onlyRounded(f, num) {
    if (f.round === undefined || f.round === null || f.hollow || wraps(f) || !takes(f, 'round', () => {})) return false;
    try {
      return num(typeof f.round === 'object' ? f.round.r : f.round) > 0;
    } catch {
      return false; // the step itself reports it
    }
  }

  // Makes a body that is one step again with "hollow" on it, or gives null when
  // that is not the same as a shell.
  function madeHollow(first, f, num, warn) {
    if ([first.f.repeat ?? []].flat().length) return null;
    const open = first.f.rot ? beforeRot(f.open, first.f.rot, num) : f.open;
    if (open === null) return null;
    const again = { ...first.f, hollow: { t: f.t, open } };
    const sharp = tools(again, num, null, () => {});
    if (sharp.length !== 1) return null;
    const [soft] = soften(sharp, again, num, (text) => {
      if (!first.problems.some((p) => p.text === text)) warn(text);
    });
    const [at] = points(again.at, num);
    const { made, less } = thinOpen(soft, soft.from ?? sharp[0], at, readable(again, at, num), num, warn);
    if (less) warn(less);
    return place([made], again, num)[0];
  }

  const softens = ({ f }) => f.type === 'fillet' || f.type === 'chamfer';

  // Hollows a body with fillets and chamfers that OpenCascade's shell fails on. It cannot open a side with softened
  // edges around it: the body is made again with those sharp, and they are softened once it is hollow.
  // Null when that does not work either.
  function hollowSoftened(body, f, num, warn, earlier) {
    const t = num(f.t);
    if (!(t > 0) || !earlier.some(softens) || earlier.some((e) => e.f.type === 'shell')) return null;
    const sharp = madeAgain(earlier, false, num, () => spacesIn(earlier));
    const open = sharp.faces.filter(opening(sharp, f.open));
    const touches = (e, shapes) => [0.25, 0.5, 0.75].some((k) => {
      const spot = r.makeVertex(e.pointAt(k).toTuple());
      return shapes.some((x) => r.measureDistanceBetween(spot, x) < TOL);
    });
    const rims = new Map(); // fillet or chamfer -> the edges of the rim that it took
    const whole = madeAgain(earlier, true, num, () => spacesIn(earlier), (step) => {
      rims.set(step, []);
      return (e) => touches(e, open) && rims.get(step).push(e) > 0;
    });
    // A step can take other edges when the rim is sharp, and then it is not the same body.
    if (volumeOf(body.cut(whole)) > volumeOf(body) * 1e-5) return null;
    const out = carveSoftened(whole, sharp, f, earlier.filter(softens).map((e) => e.f), num);
    if (!out) return null;
    const isOpen = opening(whole, f.open);
    const around = whole.faces.filter(isOpen).flatMap((face) => face.edges);
    const old = open.flatMap((face) => face.edges);
    const ends = (e) => [0, 1].map((k) => e.pointAt(k).toTuple());
    return [...rims].reduce((all, [step, edges]) => {
      const taken = around.filter((e) => touches(e, edges));
      // Softening the upright edges put a short edge across each corner of the rim, which goes along with the ones beside it.
      const corners = around.filter((e) => !touches(e, old) && ends(e).every((p) => taken.some((x) => ends(x).some((q) => dist(p, q) < TOL))));
      const rim = [...taken, ...corners];
      return rim.length ? softenRim(all, step, (e) => touches(e, rim), t, num, warn) : all;
    }, out);
  }

  // Hollows a body with softened edges, but none around the open side. `sharp` is the same body without
  // these `steps`. Null when no wall fits.
  function carveSoftened(whole, sharp, f, steps, num) {
    const t = num(f.t);
    try {
      // A shell that fails can damage the solid it is given, so it gets a copy.
      return carveShell(whole.clone().translate([0, 0, 0]), f, t, num).out;
    } catch {
      // the space inside the sharp body is used instead
    }
    let space;
    try {
      space = carveShell(sharp, f, t, num).space();
    } catch {
      return null;
    }
    const isOpen = opening(whole, f.open);
    const openings = whole.faces.filter(isOpen);
    const amount = (step) => num(step.r ?? step.d ?? step.size);
    // A fillet of no more than the wall always leaves it thick enough, so that needs no measuring.
    const small = steps.every((step) => step.type === 'fillet' && amount(step) <= t);
    const hollowBy = (inner) => {
      const made = whole.cut(inner);
      return sound(made) && (small || keepsWall(whole, made, insideOf(whole, made, openings), () => inner, isOpen, t)) ? made : null;
    };
    // Where the wall gets too thin at softened edges, the space is softened along with them: a fillet by what is left of it
    // past the wall, and a chamfer by what keeps its slanted wall as thick as the others at a square edge. `full` is for others.
    const softened = (full, own) => steps.reduce((all, step) => {
      const by = amount(step) - (full ? 0 : t * (step.type === 'fillet' ? 1 : 2 - Math.SQRT2));
      return by > TOL ? blend(all, { type: step.type, r: by, edges: own ? step.edges : 'all', skip: onRim(all, f.open) }, num, () => {}, true) : all;
    }, space);
    for (const inner of [() => space, ...[false, true].flatMap((full) => [true, false].map((own) => () => softened(full, own)))]) {
      try {
        const made = hollowBy(inner());
        if (made) return made;
      } catch {
        // the next one may fit
      }
    }
    return null;
  }

  // Does a fillet or chamfer on the outer rim of a hollow body, by less than its wall.
  function softenRim(body, step, isRim, t, num, warn) {
    const asked = num(step.r ?? step.d ?? step.size);
    const how = step.type === 'fillet' ? 'rounded' : 'chamfered';
    for (const used of new Set([asked, t * 0.9, t / 2, t / 4].filter((v) => v <= asked && v < t))) {
      try {
        const out = blend(body, { type: step.type, r: used, skip: (e) => !isRim(e) }, num, () => {}, true);
        if (used < asked) warn(`the rim of the open side was ${lessRound(used, asked, t).replace('rounded', how)}`);
        return out;
      } catch {
        // a smaller one may fit
      }
    }
    warn(`the rim of the open side was left sharp: it cannot be ${how} with a wall of ${mm(t)}`);
    return body;
  }

  // Hollows a body of joined steps where one shell for all of it fails: every step is made again with "hollow", which
  // also spares a rounded rim, and the spaces inside are joined and cut out at once. Null when no even wall comes of it.
  function hollowJoined(body, f, num, earlier) {
    const t = num(f.t);
    const steps = earlier.filter((e) => softens(e) || (e.solid && e.tools?.length));
    if (!(t > 0) || steps.reduce((sum, e) => sum + (e.tools?.length ?? 0), 0) < 2) return null;
    if (steps.some(({ f: own, solid }) => own.type === 'spring' || own.outside || solid?.bodies || solid?.op === 'intersect') || earlier.some((e) => e.f.type === 'shell')) return null;
    const ends = [f.open ?? '+Z'].flat().map((side) => ({ side, ax: axisOf(side) }));
    const reach = (shape, { letter, sign }) => boxOf(shape)[sign > 0 ? 1 : 0]['XYZ'.indexOf(letter)] * sign;
    const levels = ends.map(({ ax }) => reach(body, ax));
    const made = steps.map((entry) => {
      if (entry.solid?.op !== 'add') return { entry, rooms: [] };
      const open = ends.filter(({ ax }, i) => entry.tools.some((s) => reach(s, ax) > levels[i] - TOL)).map(({ side }) => side);
      const rooms = roomsOf(entry, open, t, num, body);
      return { entry: { ...entry, tools: rooms.map(({ outer }) => outer) }, rooms };
    });
    const whole = madeAgain(made.map(({ entry }) => entry), true, num);
    const isOpen = opening(whole, f.open);
    const openings = whole.faces.filter(isOpen);
    if (!openings.length && !isClosed(f)) return null;
    const space = made.reduce((all, { entry: { tools: list, solid }, rooms }) => {
      if (solid?.op === 'cut') return all && combine(all, list.map((tool) => largerSolid(tool, t)), 'cut');
      return rooms.flatMap(({ outer, room }) => (room ? [room, ...waysOn(outer, room, whole, t)] : [])).reduce((a, s) => (a ? joinTo(a, [s]) : s), all);
    }, null);
    if (!space) return null;
    const parts = pieces(space);
    const isReached = (s) => openings.some((face) => r.measureDistanceBetween(s, face) < TOL);
    if (!parts.length || (isClosed(f) ? parts.length > 1 : !parts.every(isReached))) return null;
    const out = takeOut(whole, space, false);
    if (out.solids.length !== 1 || !sound(out) || !(volumeOf(out) < volumeOf(whole) - 1e-6)) return null;
    const around = insideOf(whole, space, openings);
    return keepsWall(whole, out, around, () => space, isOpen, t) && wallIsEven(whole.faces.filter((face) => !isOpen(face)), around.inner, t) ? out : null;
  }

  // The solids of a step as they are when it is hollow and open on these sides, each with the `room` inside, or
  // null for one with no room for the wall. Where the step cannot be hollow, its faces are moved in instead.
  function roomsOf({ f, tools: list }, open, t, num, body) {
    const sides = f.rot ? beforeRot(open, f.rot, num) : open;
    if (sides && HOLLOWS.includes(f.type)) {
      try {
        const amiss = () => { throw new Error('its faces are moved in instead'); };
        const { more } = placedSolids({ ...f, hollow: { t, open: sides } }, num, once(() => boxOf(body)), amiss, null, body, null);
        const bodies = more.bodies?.() ?? [];
        if (bodies.length === list.length) return bodies.map(({ outer, space }) => ({ outer, room: space() }));
      } catch {
        // see below
      }
    }
    return list.map((outer) => {
      const room = offsetSolid(outer, -t);
      if (!room && volumeOf(outer) / r.measureArea(outer) > t) throw new Error('its inside could not be made');
      const mouths = room ? open.flatMap((side) => outer.faces.filter(opening(outer, side))) : [];
      return { outer, room: mouths.reduce((all, mouth) => onwards(mouth, room, t, t).reduce((a, s) => joinTo(a, [s]), all), room) };
    });
  }

  // The space inside a solid pushed on by `far` from where it lies one wall behind this flat face.
  function onwards(face, room, t, far) {
    if (face.geomType !== 'PLANE') return [];
    const [at, way] = [face.center.toTuple(), unit(face.normalAt().toTuple())];
    return room.faces.filter((x) => x.geomType === 'PLANE' && dot(unit(x.normalAt().toTuple()), way) > 0.9999 && Math.abs(dot(add(x.center.toTuple(), at, -1), way) + t) < TOL)
      .map((x) => goingOn(x, 0, far));
  }

  // How the space inside a solid goes on through its flat faces, where the rest of the body is all behind them: that
  // leads it into the space of the solid it stands on.
  function waysOn(outer, room, body, t) {
    return outer.faces.flatMap((face) => {
      const ways = onwards(face, room, t, 2 * t);
      if (!ways.length) return [];
      // A point past each edge quickly tells most faces that lie free. Solid by solid: measured to a compound, a
      // point enclosed in it seems to be away from it.
      const way = unit(face.normalAt().toTuple());
      const isIn = (e) => body.solids.some((solid) => r.measureDistanceBetween(r.makeVertex(add(e.pointAt(0.5).toTuple(), way, t)), solid) < TOL);
      return face.edges.every(isIn) && !pieces(goingOn(face, 0, 2 * t).cut(body)).length ? ways : [];
    });
  }

  // Whether most of the space inside lies about the wall away from the outside, by the middle of each of its faces.
  function wallIsEven(outside, inner, t) {
    const skin = r.makeCompound(outside.map((face) => face.clone()));
    const faces = inner.map((face) => ({ area: r.measureArea(face), away: r.measureDistanceBetween(r.makeVertex(face.pointOnSurface(0.5, 0.5).toTuple()), skin) }));
    const sum = (list) => list.reduce((all, { area }) => all + area, 0);
    return sum(faces.filter(({ away }) => away < t * 1.5)) > sum(faces) / 2;
  }

  // `before` has the steps of the group so far. A rounded rim cannot be opened, so
  // a body that is one rounded step is made again with "hollow", which spares the rim. So is a curved
  // revolve, as nothing can be joined to what OpenCascade's shell makes of it.
  function shell(body, f, num, warn, before) {
    const earlier = bodySteps(before);
    const make = () => shellOnce(body, f, num, warn, earlier);
    return withoutSlopes(loftLetters(earlier.map((e) => e.f)), () => openSlopes([body], f, warn, make));
  }

  function shellOnce(body, f, num, warn, earlier) {
    const [first] = earlier;
    const curved = first?.f.type === 'revolve' && !first.f.hollow && isCurved(drawProfile(first.f, num));
    const made = earlier.length === 1 && (curved || onlyRounded(first.f, num)) && madeHollow(first, f, num, warn);
    if (made) return made;
    try {
      return hollowed(body, f, num).out;
    } catch (err) {
      // The outlines of a single extrude help where the shell fails.
      const plain = earlier.length === 1 && first.f.type === 'extrude' && !first.f.hollow;
      const again = plain && num(f.t) > 0 && madeHollow(first, f, num, warn);
      if (again) return again;
      try {
        const softened = hollowSoftened(body, f, num, warn, earlier);
        if (softened) return softened;
      } catch {
        // what was wrong first is reported
      }
      try {
        const joined = hollowJoined(body, f, num, earlier);
        if (joined) return joined;
      } catch {
        // the same
      }
      const rounded = earlier.some((e) => onlyRounded(e.f, num));
      if (!rounded || !(num(f.t) > 0) || !body.faces.some(opening(body, f.open))) throw err;
      throw new Error('a shell does not work on this body with its rounded edges: put "hollow" on the step that makes the body instead of a shell');
    }
  }

  // ---------- a pocket for another piece ----------

  // The solid within a shell. makeSolid sews the faces together first, which takes the shell
  // off a single one, such as the face of a whole ball.
  function closed(shell) {
    if (shell.faces.length > 1) return r.makeSolid([shell]);
    const fixer = new (r.getOC().ShapeFix_Solid)();
    const solid = r.cast(fixer.SolidFromShell(shell.wrapped));
    fixer.delete();
    return solid;
  }

  // The same faces, but each on a surface that runs smoothly. The surface of an egg is one
  // of several stretches, and a face on more of it than one stretch cannot be offset.
  function smoothFaces(list) {
    const oc = r.getOC();
    return list.flatMap((face) => {
      const surface = splineOf(face);
      if (!surface || (surface.IsCNu(1) && surface.IsCNv(1))) return [face];
      const { uMin, uMax, vMin, vMax } = face.UVBounds;
      const spans = (count, knot, low, high) => Array.from({ length: count - 1 }, (_, i) => i + 1)
        .filter((i) => Math.min(knot(i + 1), high) - Math.max(knot(i), low) > 1e-6);
      const us = spans(surface.NbUKnots(), (i) => surface.UKnot(i), uMin, uMax);
      const vs = spans(surface.NbVKnots(), (i) => surface.VKnot(i), vMin, vMax);
      // The rounding along an edge covers all of its surface, and then so do the stretches: cutting them to it is slow.
      const all = new oc.BRepBuilderAPI_MakeFace(surface, 1e-6);
      const area = r.measureArea(face);
      const whole = Math.abs(r.measureArea(r.cast(all.Face())) - area) < area * 1e-7;
      all.delete();
      return us.flatMap((u) => vs.flatMap((v) => {
        const stretch = oc.GeomConvert.SplitBSplineSurface(surface, u, u + 1, v, v + 1, true, true);
        const maker = new oc.BRepBuilderAPI_MakeFace(stretch, 1e-6);
        if (whole) {
          const part = r.cast(maker.Face());
          [stretch, maker].forEach((x) => x.delete());
          return [part];
        }
        const range = new oc.Message_ProgressRange();
        const shared = new oc.BRepAlgoAPI_Common(maker.Face(), face.wrapped, range);
        const { faces } = r.cast(shared.Shape());
        [stretch, maker, range, shared].forEach((x) => x.delete());
        return faces;
      }));
    });
  }

  // The same shell on smooth surfaces. `volume` is what it holds.
  function smoothShell(shell, volume) {
    const { faces } = shell;
    const smooth = smoothFaces(faces);
    if (smooth.every((face) => faces.includes(face))) throw new Error('its surface is smooth already');
    const solid = r.makeSolid(smooth);
    const want = volume();
    if (Math.abs(volumeOf(solid) - want) > want * 1e-5) throw new Error('its surface could not be made smooth');
    return r.cast([...r.iterTopo(solid.wrapped, 'shell')][0]);
  }

  const shellsOf = (solid) => [...r.iterTopo(solid.wrapped, 'shell')].map((s) => r.cast(s));

  // The shell around a solid, without those of closed spaces inside it.
  function outerShell(solid) {
    const shells = shellsOf(solid);
    const across = new Map(shells.map((s) => [s, dist(...looseBox(s))]));
    return shells.reduce((a, b) => (across.get(b) > across.get(a) ? b : a));
  }

  // As r.makeOffset, but every face is cut with every other one and not only with its neighbours. That is
  // several times slower, and gets past a slight kink between smooth faces, such as the foot of a dome.
  function offsetThoroughly(shell, gap) {
    const oc = r.getOC();
    const maker = new oc.BRepOffsetAPI_MakeOffsetShape();
    const range = new oc.Message_ProgressRange();
    try {
      maker.PerformByJoin(shell.wrapped, gap, 1e-6, oc.BRepOffset_Mode.BRepOffset_Skin, true, false, oc.GeomAbs_JoinType.GeomAbs_Arc, false, range);
      return r.cast(maker.Shape());
    } finally {
      maker.delete();
      range.delete();
    }
  }

  // One solid with its outside moved out by the gap, or in when that is negative. Null when it fails.
  // `thorough` takes seconds more where the quick ways fail.
  function offsetSolid(solid, gap, thorough = false) {
    const outside = once(() => outerShell(solid));
    const holds = () => volumeOf(shellsOf(solid).length > 1 ? closed(outside()) : solid);
    const ways = [outside, () => smoothShell(outside(), holds)].map((shell) => () => r.makeOffset(shell(), gap));
    if (thorough) ways.push(() => offsetThoroughly(outside(), gap));
    for (const way of ways) {
      try {
        // The offset of a joined or rounded body is only a shell, and cutting with that fails.
        const out = closed(way());
        const more = volumeOf(out) - volumeOf(solid);
        if (sound(out) && volumeOf(out) > 0 && more * gap > 0) return out;
      } catch {
        // the next way, or null below
      }
    }
    return null;
  }

  // A face pushed along the way it looks, from one distance to another.
  function goingOn(face, from, to) {
    const way = unit(face.normalAt().toTuple());
    return r.basicFaceExtrusion(face.clone().translate(way.map((v) => v * from)), new r.Vector(way.map((v) => v * (to - from))));
  }

  // A space made smaller by the gap first, and then taken out through its mouths. Where the sides slant, the
  // way out makes a kink with them that the offset of both together fails on. Null when it does not work out.
  function carriedOut(space, mouths, gap) {
    const small = offsetSolid(space, -gap, true);
    if (!small) return null;
    try {
      const ways = mouths.map((mouth) => {
        const [middle, way] = [mouth.center.toTuple(), unit(mouth.normalAt().toTuple())];
        const moved = small.faces.find((face) => face.geomType === 'PLANE' && dot(unit(face.normalAt().toTuple()), way) > 0.999
          && Math.abs(dot(add(face.center.toTuple(), middle, -1), way) + gap) < gap / 100);
        // Clear of the edge of the mouth, and of the sides behind it: the one is narrower or the other, as they slant.
        const clear = offsetSolid(goingOn(mouth, -2 * gap, 4 * gap), -gap, true);
        return goingOn(moved, 0, 4 * gap).intersect(clear);
      });
      const out = combine(small, ways, 'fuse');
      return out.solids.length === 1 && sound(out.solids[0]) ? out.solids[0] : null;
    } catch {
      return null;
    }
  }

  // The two flat ends of a solid that runs straight from one to the other, as { end, way, long }: one of them, the way
  // out of it and how far off the other is. Null for any other solid.
  function straightEnds(solid) {
    const faces = solid.faces.map((face) => ({ face, type: face.geomType }));
    if (faces.some(({ type }) => !['PLANE', 'CYLINDRE', 'EXTRUSION_SURFACE'].includes(type))) return null;
    const flat = faces.filter(({ type }) => type === 'PLANE').map(({ face }) => ({ face, way: unit(face.normalAt().toTuple()), at: face.center.toTuple() }));
    // The ends of a piece with many sides have the most edges, so those are tried first.
    const tried = flat.map((side) => ({ ...side, edges: side.face.edges.length })).sort((a, b) => b.edges - a.edges).slice(0, 6);
    for (const { face, way, at } of tried) {
      const along = flat.filter((side) => Math.abs(dot(side.way, way)) > 1e-9);
      if (along.length !== 2) continue;
      const other = along.find((side) => dot(side.way, way) < 0);
      const long = other ? dot(add(at, other.at, -1), way) : 0;
      if (!(long > TOL)) continue;
      // All other edges go straight across, so no side is slanted or bulges. The volume tells it once more, but not
      // exactly: OpenCascade is a little off with free curves.
      const straight = solid.edges.every((edge) => {
        const [from, to] = [edge.startPoint, edge.endPoint].map((p) => p.toTuple());
        const [a, b] = [from, to].map((p) => dot(add(at, p, -1), way));
        if (Math.abs(a - b) < TOL) return Math.min(Math.abs(a), Math.abs(a - long)) < TOL;
        return edge.geomType === 'LINE' && Math.abs(dist(from, to) - long) < 1e-6;
      });
      const holds = r.measureArea(face) * long;
      if (straight && Math.abs(volumeOf(solid) - holds) < holds * 1e-3) return { end: face, way, long };
    }
    return null;
  }

  // A solid that runs straight between two flat ends, larger all round by the gap: its outline moved out and extruded
  // again. The outline also tells whether the gap is kept, which is far quicker than between all the faces of
  // a gear. Null for any other solid, and when it does not work out.
  function largerStraight(solid, gap) {
    try {
      const ends = straightEnds(solid);
      if (!ends) return null;
      const { way, long } = ends;
      // It is shifted before its outline moves out: OpenCascade spoils a free curve that is shifted after that.
      const end = ends.end.clone().translate(way.map((v) => v * gap));
      const outer = end.clone().outerWire();
      const holes = end.clone().innerWires();
      const areaIn = (wire) => r.measureArea(r.makeFace(wire.clone()));
      const moved = [outer, ...holes].map((wire, i) => {
        // Which way is out depends on how the wire runs. A hole gets smaller.
        const right = (out) => (i ? areaIn(out) < areaIn(wire) : areaIn(out) > areaIn(wire));
        const first = wire.clone().offset2D(gap);
        const out = right(first) ? first : wire.clone().offset2D(-gap);
        return right(out) && keepsClear(out, wire, gap) ? out : null;
      });
      if (moved.includes(null)) return null;
      // A hole has to run the other way round than the outside, or the face gets larger by it.
      const inner = moved.slice(1).map((hole) => (
        r.measureArea(r.makeFace(moved[0], [hole])) < areaIn(moved[0]) ? hole : hole.clone().flipOrientation()
      ));
      const out = r.basicFaceExtrusion(r.makeFace(moved[0], inner), new r.Vector(way.map((v) => -v * (long + 2 * gap))));
      const [area, ...open] = moved.map(areaIn);
      const holds = open.reduce((left, hole) => left - hole, area);
      const off = Math.abs(volumeOf(out) / (long + 2 * gap) - holds);
      return sound(out) && off < Math.min(holds * 1e-3, ...open.map((hole) => hole / 2)) ? out : null; // no hole was filled up
    } catch {
      return null;
    }
  }

  // What is left of the space in hollow walls when they get thicker by the gap: `outer` is the solid
  // before it was hollowed. An open side stays open, so there the space first goes on out through the mouth.
  function smallerSpace(outer, walls, gap) {
    const skins = outer.solids.map(outerShell);
    const atSkin = (p) => skins.some((skin) => r.measureDistanceBetween(r.makeVertex(p), skin) < 0.02);
    // The middle of every triangle counts: a wall that runs from mouth to mouth has all its corners on the skin.
    const isMouth = (face) => {
      const { vertices, triangles } = face.mesh({ tolerance: 0.01, angularTolerance: 0.5 });
      const corner = (i) => vertices.slice(triangles[i] * 3, triangles[i] * 3 + 3);
      for (let i = 0; i < triangles.length; i += 3) {
        const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)];
        if (!atSkin(a.map((v, k) => (v + b[k] + c[k]) / 3))) return false;
      }
      return triangles.length > 0;
    };
    return pieces(outer.cut(walls)).flatMap((space) => {
      const mouths = space.faces.filter(isMouth);
      const on = mouths.map((face) => goingOn(face, 0, gap * 3));
      const long = on.length ? combine(space, on, 'fuse').solids[0] : space;
      const small = offsetSolid(long, -gap) ?? (on.length ? carriedOut(space, mouths, gap) : null) ?? offsetSolid(long, -gap, true);
      // One too narrow for that closes, which makes the pocket larger there.
      if (!small && r.measureVolume(space) / r.measureArea(space) > gap) throw new Error('its space could not be made smaller');
      return small ?? [];
    });
  }

  // A loft with a dome drawn again, larger all round by the gap: its outside can't be moved in one go.
  // Gives { list, loose }, with `loose` for one that is much further away where it does not slant.
  // Null for any other step, and when it does not work out.
  function largerDomes(f, gap, num) {
    const domes = f.type === 'loft' ? domesOf(f, num) : [];
    if (!domes.some(Boolean)) return null;
    const secs = f.sections.map(({ h, shape }) => ({ h: num(h), d: smoothed(drawShape(shape, num)).d, poses: posesOf(shape, num) }));
    if (secs.some(({ d }) => loops(d).length !== 1)) return null;
    try {
      const piece = loftThrough(secs, f, [0, 0, 0], domes);
      // A side that slants comes nearer than its sections moved, so they move further to make up for it.
      let by = gap;
      for (let i = 0; i < 3; i++) {
        const larger = loftThrough(secs, f, [0, 0, 0], domes, by);
        const left = r.measureDistanceBetween(outerShell(larger), piece);
        if (left > gap * 0.96) return { list: place(points(f.at, num).map((at) => larger.clone().translate(at)), f, num), loose: by > gap * 1.1 };
        if (!(left > gap / 2)) return null;
        by *= gap / left;
      }
    } catch {
      // null below
    }
    return null;
  }

  // One solid larger all round by the gap, or null. Closed spaces inside it do not count, and are slow to measure to.
  function largerSolid(hollow, gap) {
    const solid = shellsOf(hollow).length > 1 ? closed(outerShell(hollow)) : hollow;
    const straight = largerStraight(solid, gap);
    if (straight) {
      squared.add(straight);
      return straight;
    }
    const out = offsetSolid(solid, gap);
    // Where a soft joint curves tighter than the gap, the offset turns inside out and comes too near.
    return out && keepsClear(outerShell(out), solid, gap) ? out : null;
  }

  // An extrude with a second outline drawn again, larger all round by the gap: often its edges, where the two outlines
  // meet, can't be moved. What lies in both larger outlines is clear of the piece when each is clear of its own, so
  // the slow measuring between the curved sides is not needed. Null for any other step, and when it does not work out.
  function largerWithin(f, gap, num) {
    if (!trimmedWithin(f) || [f.round, f.hollow, f.outside].some(isGiven)) return null;
    const larger = (prism) => {
      const parts = prism.solids.map((solid) => largerSolid(solid, gap));
      if (!parts.length || parts.includes(null)) throw new Error('an outline could not be moved');
      return parts.reduce((a, b) => a.fuse(b));
    };
    try {
      const both = tools({ ...f, within: undefined }, num, () => null).map((own) => {
        const first = larger(own);
        return first.intersect(larger(rightThrough(first, drawWithin(f.within, num), f.within, num)));
      });
      return both.every((solid) => volumeOf(solid) > 0 && sound(solid)) ? place(both, f, num) : null;
    } catch {
      return null;
    }
  }

  // The body made again from its steps, each larger by the gap. A cut gets smaller by it, and so does the
  // space in a hollow step. A soft joint curves less by it. Null when that fails or does not give the gap.
  function grownSteps(body, chain, gap, num) {
    const hollowed = (large, outer, walls) => {
      const spaces = smallerSpace(outer, walls, gap);
      return spaces.length ? combine(large, spaces, 'cut') : large;
    };
    try {
      let out = null;
      let waiting = []; // what is added one step after another goes in at once, which is quicker
      const settle = () => {
        if (waiting.length) out = firstGood([() => allAtOnce(out, waiting, 'fuse').out], (one) => fusesWell(out, waiting, one)) ?? combine(out, waiting, 'fuse');
        waiting = [];
      };
      for (const [i, { f, tools: list, solid: made }] of chain.entries()) {
        if (f.type === 'shell') {
          settle();
          const [before, after] = besideShell(chain, i);
          if (out && before && after !== before) out = hollowed(out, before, after);
          continue;
        }
        if (!made || !list?.length || f.type === 'spring') continue; // it failed, or changes edges only
        const solids = list.flatMap((s) => s.solids);
        if (made.op === 'cut') {
          settle();
          // What a cut too small for that takes away stays in, which makes the pocket larger there.
          const smaller = solids.map((s) => offsetSolid(s, -gap)).filter(Boolean);
          if (out && smaller.length) out = combine(out, smaller, 'cut');
          continue;
        }
        const domed = largerDomes(f, gap, num);
        const hollows = made.bodies?.();
        const outers = hollows?.map(({ outer }) => outer) ?? solids;
        const drawn = (k) => (domed?.list.length === outers.length ? domed.list[k] : null);
        // Moving the outside itself takes seconds on a dome, but gives the same gap everywhere.
        const large = largerWithin(f, gap, num) ?? outers.map((s, k) => (domed?.loose ? null : drawn(k)) ?? offsetSolid(s, gap, true) ?? drawn(k));
        const larger = hollows && !large.includes(null) ? large.map((s, k) => hollowed(s, outers[k], hollows[k].walls)) : large;
        if (larger.includes(null)) return null;
        if (made.op === 'intersect') {
          settle();
          out = larger.reduce((a, s) => a.intersect(s), out);
          continue;
        }
        if (!out) {
          out = larger.slice(1).reduce((a, s) => a.fuse(s), larger[0]);
          continue;
        }
        const curve = takesBlend(f, () => {}) ? num(f.blend) - gap : 0;
        if (curve > 0) settle();
        const before = out;
        waiting.push(...larger);
        if (!(curve > 0)) continue;
        settle();
        out = blendInto(out, before, larger, { blend: curve }, num, () => {});
      }
      settle();
      const all = out?.solids.map((solid) => closed(outerShell(solid))) ?? [];
      return all.length && all.every(sound) && keepsGap(all, body, gap) ? all : null;
    } catch {
      return null;
    }
  }

  // Whether the meshes of a skin and a piece with free surfaces settle that it stays the gap away. Those take OpenCascade
  // seconds to measure, as all along such a skin its faces are equally near.
  function seemsClear(skin, piece, gap) {
    if (!piece.faces.some((face) => face.geomType === 'BSPLINE_SURFACE') || !skin.faces.length) return false;
    const [around, inside] = [skin, piece].map((shape) => {
      const mesh = shape.mesh({ tolerance: gap / 4, angularTolerance: 0.5 });
      r.getOC().BRepTools.Clean(shape.wrapped, false); // as in trianglesOf()
      return mesh;
    });
    return keepsAway(around, inside, gap);
  }

  // Whether the meshes of a freely curved piece and its skin already tell that they stay the gap apart. Between such
  // faces OpenCascade measures for seconds. False leaves it open: it may only look too near on a mesh.
  function curvesClear(skin, piece, gap) {
    if (![skin, piece].every(isFreeform)) return false;
    try {
      const off = gap / 2;
      const [a, b] = [skin, piece].map((s) => {
        const mesh = s.mesh({ tolerance: off, angularTolerance: 0.4 });
        r.getOC().BRepTools.Clean(s.wrapped, false); // as in trianglesOf()
        return bentTriangles(mesh);
      });
      return staysApart(a, b, { gap: gap * 0.95, off, step: gap * 10 });
    } catch {
      return false;
    }
  }

  const FINE = 1 / 100; // of the gap: how far the meshes for plainlyClear() may be off
  const fineMesh = (shape, gap) => {
    if (!fineMeshes.has(shape)) fineMeshes.set(shape, new Map());
    const known = fineMeshes.get(shape);
    if (!known.has(gap)) known.set(gap, meshed(trianglesOf(shape, gap * FINE)));
    return known.get(gap);
  };
  const fineMeshes = new WeakMap(); // shape -> gap -> its triangles

  const isPlain = (shape, more = []) => shape.faces.length > 0 && shape.faces.every(({ geomType }) => PLAIN.has(geomType) || more.includes(geomType));

  // Whether fine meshes settle that a skin stays the gap away from a piece with plain faces. OpenCascade measures each
  // face of the one to each of the other. False leaves it open.
  function plainlyClear(skin, piece, gap) {
    if (!isPlain(piece) || !isPlain(skin, ['SPHERE', 'TORUS'])) return false;
    return goesAroundClear(fineMesh(skin, gap), fineMesh(piece, gap), gap * (0.95 + 2 * FINE));
  }

  // Whether a skin stays about the gap away from a piece. OpenCascade cannot measure between some round faces
  // on one axis, such as those along a rounded corner, and then the points of the mesh of each tell.
  function keepsClear(skin, piece, gap) {
    if (plainlyClear(skin, piece, gap) || seemsClear(skin, piece, gap) || curvesClear(skin, piece, gap)) return true;
    try {
      return r.measureDistanceBetween(skin, piece) > gap * 0.95;
    } catch {
      try {
        return [[skin, piece], [piece, skin]].every(([from, to]) => {
          const spots = new Map(trianglesOf(from, gap / 2).flat().map((p) => [p.map((v) => v.toFixed(4)).join(), p]));
          // All at once, as OpenCascade then passes over those that are not the nearest.
          return r.measureDistanceBetween(r.makeCompound([...spots.values()].map((p) => r.makeVertex(p))), to) > gap * 0.95;
        });
      } catch {
        return false; // what cannot be measured either way is not known to be clear
      }
    }
  }

  // Whether solids made around a body leave about the gap to it: never less, and nowhere twice as much.
  function keepsGap(around, body, gap) {
    const skins = around.map((solid) => ({ solid, skin: outerShell(solid) }));
    const pieces = body.solids;
    // Each piece lies in one of them, clear of its skin.
    const inside = pieces.every((piece) => skins.some(({ solid, skin }) => (
      r.measureDistanceBetween(r.makeVertex(piece.edges[0].startPoint.toTuple()), solid) < TOL
        && keepsClear(skin, piece, gap)
    )));
    return inside && skins.every(({ skin }) => {
      const { vertices } = skin.mesh({ tolerance: gap / 2, angularTolerance: 0.5 });
      const count = vertices.length / 3;
      const every = Math.max(1, Math.floor(count / 100)); // each one may be measured, which takes a while
      const near = gap * (2 - FINE);
      const plain = pieces.filter((piece) => isPlain(piece)); // a fine mesh of any other may be huge
      for (let i = 0; i < count; i += every) {
        const at = vertices.slice(i * 3, i * 3 + 3);
        if (plain.some((piece) => nearTo(at, [fineMesh(piece, gap)], near))) continue;
        const spot = r.makeVertex(at);
        if (Math.min(...pieces.map((piece) => r.measureDistanceBetween(spot, piece))) > gap * 2) return false;
      }
      return true;
    });
  }

  // Whether a cut reaches the space inside a piece, or at least its walls.
  const opensInto = (a, b) => {
    try {
      return a.solids.some((x) => b.solids.some((y) => r.measureDistanceBetween(x, y) < TOL));
    } catch {
      return overlap(looseBox(a), looseBox(b));
    }
  };

  // The body before and after the shell at this place in a chain. It keeps them itself where steps were left out.
  const besideShell = (chain, i) => chain[i].sides ?? [chain[i - 1], chain[i]].map((e) => e && bodyOf(e.made.held));

  // What that shell took out.
  function shelled(chain, i) {
    const [before, after] = besideShell(chain, i);
    return before && after !== before ? [before.cut(after)] : [];
  }

  // The steps of a body without what makes it hollow. A cut that opens into the space inside goes
  // too, or a pin would stand in the pocket where it was. Gives { steps, spaces, opened, unopened }, with `opened` for
  // whether there was such a cut and `unopened` for the steps without those, still hollow, or null when nothing is hollow.
  function filledChain(chain) {
    const spaces = [];
    const out = [];
    const cuts = new Set();
    chain.forEach((entry, i) => {
      const { f, tools: list, solid: made } = entry;
      if (f.type === 'shell') {
        spaces.push(...(list ?? shelled(chain, i)));
      } else if (made?.op === 'add' && made.bodies) {
        const bodies = made.bodies();
        spaces.push(...bodies.map(({ space }) => space()));
        out.push({ ...entry, tools: bodies.map(({ outer }) => outer), solid: { ...made, bodies: null } });
      } else if (made?.op !== 'cut' || !spaces.some((space) => list.some((tool) => opensInto(space, tool)))) out.push(entry);
      else cuts.add(entry);
    });
    return spaces.length ? { steps: out, spaces, opened: cuts.size > 0, unopened: chain.filter((entry) => !cuts.has(entry)) } : null;
  }

  const spacesIn = (chain) => filledChain(bodySteps(chain))?.spaces ?? [];

  // The body that these steps make. Without `edges` its later fillets and chamfers are left out, and
  // `spare` gives for each of those which edges it leaves sharp. `spaces` is for blendInto().
  const madeAgain = (chain, edges, num, spaces, spare) => chain.reduce((body, entry) => stepAgain(body, entry, edges, num, spaces, spare), null);

  // The body after one more of these steps.
  function stepAgain(body, { f, tools: list, solid: made }, edges, num, spaces, spare = () => undefined) {
    if (f.type === 'fillet' || f.type === 'chamfer') {
      try {
        return edges ? blend(body, { ...f, skip: spare(f) }, num, () => {}) : body;
      } catch {
        return body; // it was on an edge of what was left out
      }
    }
    if (!made || !list?.length || f.type === 'spring') return body;
    if (made.op === 'intersect') return list.reduce((a, t) => a.intersect(t), body);
    if (made.op === 'cut') return combine(body, list, 'cut');
    if (!body) return joinEach(list);
    const joined = joinTo(body, list);
    return takesBlend(f, () => {}) ? blendInto(joined, body, list, f, num, () => {}, spaces) : joined;
  }

  // A shape without the texts in it and in its "also": null when nothing is left, and the shape itself when it has none,
  // or when what is left cannot be drawn as one shape.
  function shapeWithoutText(s) {
    if (!textShapes(s).length) return s;
    const also = [s.also ?? []].flat().map(shapeWithoutText).filter(Boolean);
    if (s.kind !== 'text') return { ...s, also };
    if (!also.length) return null;
    // Another one takes the place of the text. One with holes of its own can't, as those would go through the others too.
    const first = also.find((x) => !x.holes?.length && !textShapes(x).length);
    if (!first) return s;
    return { ...first, also: [...first.also ?? [], ...also.filter((x) => x !== first)], holes: s.holes };
  }

  // The step of a copied group with this body in place of the finished one of that group.
  function copyOf(entry, from, plain) {
    const copy = from.put(plain);
    copiedFrom.set(copy, from);
    return { ...entry, tools: [copy], solid: { ...entry.solid, solids: () => [copy] } };
  }

  // A step without its text: null when it is nothing else, and the entry itself when it has none. `before` gives the
  // body it goes into, and `earlier` has the steps before it.
  function stepWithoutText(entry, before, earlier, num) {
    const { f, tools: list, solid } = entry;
    if (!solid) return entry;
    if (f.type === 'copy') {
      const from = copiedFrom.get(list[0]);
      const plain = from && withoutText(from.source.made.body, from.source.chain, num).body;
      return plain && plain !== from.source.made.body ? copyOf(entry, from, plain) : entry;
    }
    if (f.type !== 'extrude' || solid.op === 'intersect') return entry;
    const shape = shapeWithoutText(f.shape);
    if (shape === f.shape) return entry;
    if (!shape) return null;
    const own = { ...f, shape };
    const box = once(() => before() && boxOf(before()));
    const out = placedSolids(own, num, box, () => {}, null, null, takesWhenAdding(f, 'outside', () => {}) ? earlier : null);
    return { ...entry, f: own, tools: out.list, solid: { ...solid, ...out.more } };
  }

  const plainOf = new WeakMap(); // body -> it without its text, see withoutText()

  // A finished body and its steps without the text raised on it or cut into it, as { body, chain }. The same body
  // when it has none, or when what is left is not sound, as with a piece that is only letters.
  function withoutText(body, steps, num) {
    const chain = bodySteps(steps);
    if (!plainOf.has(body)) plainOf.set(body, madeWithout(chain, num, (...step) => stepWithoutText(...step, num)) ?? { body, chain });
    return plainOf.get(body);
  }

  const looseOf = new WeakMap(); // body -> it without what its bought parts press into the material around them, see ungripped()
  const coresOf = new WeakMap(); // the same with the screws as thin as their cores

  // A finished body in which the bought parts that are pressed or melted in are only as wide as their holes.
  // What is wider sits in the piece that holds them, and is meant to. The same body when it has none.
  // With `threads` the bought screws are without their threads too, which may bite into a narrower hole.
  function ungripped(body, steps, num, threads = false) {
    const known = threads ? coresOf : looseOf;
    if (!known.has(body)) known.set(body, madeWithout(bodySteps(steps), num, (entry) => stepUngripped(entry, num, threads))?.body ?? body);
    return known.get(body);
  }

  function stepUngripped(entry, num, threads) {
    const { f, tools: list, solid } = entry;
    if (!solid) return entry;
    if (f.type === 'copy') {
      const from = copiedFrom.get(list[0]);
      const loose = from && ungripped(from.source.made.body, from.source.chain, num, threads);
      return loose && loose !== from.source.made.body ? copyOf(entry, from, loose) : entry;
    }
    if (f.type !== 'bought' || solid.op !== 'add' || !isPressedIn(boughtPart(f.part, num(f.len ?? 0)), threads)) return entry;
    const own = { ...f, [UNGRIPPED]: { threads } };
    const out = placedSolids(own, num, () => null, () => {}, null, null, null);
    return { ...entry, f: own, tools: out.list, solid: { ...solid, ...out.more } };
  }

  // The body made again with what `leave` gives for each step, as { body, chain }: null leaves the step out, and the
  // entry itself keeps it as it is. Null when nothing was left out, or when the rest is not sound.
  function madeWithout(chain, num, leave) {
    try {
      const steps = [];
      let out = null;
      let found = false;
      for (const [i, entry] of chain.entries()) {
        // Up to the first step left out the body is there already.
        const before = () => (found || !i ? out : bodyOf(chain[i - 1].made.held));
        const plain = leave(entry, before, steps);
        if (plain !== entry) {
          out = before();
          found = true;
        }
        if (!plain) continue;
        // What the letters or marks kept from being rounded or hollowed in full stays whole, or the room gets too tight for the piece.
        if (found && ['fillet', 'chamfer', 'shell'].includes(entry.f.type) && entry.problems.length) continue;
        if (found) {
          out = plain.f.type === 'shell' ? shell(out, plain.f, num, () => {}, steps) : stepAgain(out, plain, true, num, () => spacesIn(steps));
          steps.push({ ...plain, made: madeOf(held(out), entry.made.springs) });
        } else steps.push(plain);
      }
      return found && out.solids.length && sound(out) && volumeOf(out) > 1e-6 ? { body: out, chain: steps } : null;
    } catch {
      return null;
    }
  }

  // How far a point is from the nearest of these shapes. One by one, as a point in a solid seems to be away from a compound.
  const awayFrom = (p, shapes) => {
    const spot = r.makeVertex(p);
    return Math.min(...shapes.map((s) => r.measureDistanceBetween(spot, s)));
  };

  const MARK_MESH = 0.02; // mm, how far the triangles that marks are looked at with may lie off a round face

  // The faces of a body as { face, triangles, box, covered }, to look at what marks it.
  const wallsOf = (faces) => faces.map((face) => {
    const triangles = trianglesOf(face, MARK_MESH);
    return { face, triangles, box: boxOfPoints(triangles.flat()), covered: 0 };
  });

  const boxOfPoints = (points) => [Math.min, Math.max].map((most) => [0, 1, 2].map((k) => points.reduce((v, p) => most(v, p[k]), points[0][k])));

  // Whether a point is within `far` of the triangles of one of these faces. Far quicker than measuring to the faces.
  const nearTo = (p, walls, far) => walls.some(({ triangles, box }) => (
    p.every((v, k) => v > box[0][k] - far && v < box[1][k] + far) && triangles.some((t) => toTriangle(p, t) < far)));

  // Whether all of a triangle is within `far` of these walls. It is when its corners are that near to one and the same
  // triangle; otherwise its quarters tell, down to pieces as small as that.
  function liesNear(triangle, walls, far) {
    const box = boxOfPoints(triangle);
    const near = walls.filter((wall) => [0, 1, 2].every((k) => box[1][k] > wall.box[0][k] - far && box[0][k] < wall.box[1][k] + far));
    if (!triangle.every((p) => nearTo(p, near, far))) return false;
    if (near.some(({ triangles }) => triangles.some((t) => triangle.every((p) => toTriangle(p, t) < far)))) return true;
    if (dist(...box) < far) return nearTo(middleOf(triangle), near, far);
    const [a, b, c] = triangle;
    const [ab, bc, ca] = [[a, b], [b, c], [c, a]].map(([p, q]) => between(p, q));
    return [[ab, bc, ca], [a, ab, ca], [ab, b, bc], [ca, bc, c]].every((part) => liesNear(part, near, far));
  }

  // The faces of a solid as { face, triangles, box, on }, with `on` for the one of these walls that it is a part of.
  function facesOn(solid, walls) {
    return wallsOf(solid.faces).map((side) => {
      const middle = middleOf(side.triangles[0]);
      const flat = side.face.geomType === 'PLANE';
      const near = walls.filter((wall) => nearTo(middle, [wall], flat ? TOL : 3 * MARK_MESH) && (wall.face.geomType === 'PLANE') === flat);
      if (flat || !near.length) return { ...side, on: near[0] };
      // On a round face the middle of a triangle lies a little beside it.
      const off = awayFrom(middle, [side.face]) + TOL;
      return { ...side, on: near.find((wall) => awayFrom(middle, [wall.face]) < off) };
    });
  }

  const middleOf = (triangle) => [0, 1, 2].map((k) => (triangle[0][k] + triangle[1][k] + triangle[2][k]) / 3);

  // Which way a triangle faces.
  const facingOf = ([a, b, c]) => unit(cross(add(b, a, -1), add(c, a, -1)));

  // How far a ray goes from `from` before it meets this triangle, or Infinity.
  function rayTo(from, way, [a, b, c]) {
    const [ab, ac, to] = [add(b, a, -1), add(c, a, -1), add(from, a, -1)];
    const across = cross(way, ac);
    const det = dot(ab, across);
    if (Math.abs(det) < 1e-12) return Infinity;
    const u = dot(to, across) / det;
    const turned = cross(to, ab);
    const v = dot(way, turned) / det;
    const far = dot(ac, turned) / det;
    return u < -1e-9 || v < -1e-9 || u + v > 1 + 1e-9 || far < 1e-6 ? Infinity : far;
  }

  // The faces through which a shallow cut comes in, of what it takes away: straight in from anywhere on those is a
  // floor within SHALLOW, and nothing lies further from them. Null when it is deeper, or goes through a thin wall.
  function mouthsOf(faces) {
    const all = faces.flatMap(({ triangles, on }) => triangles.map((triangle) => ({ triangle, on, box: boxOfPoints(triangle) })))
      .sort((a, b) => a.box[0][0] - b.box[0][0]);
    const wide = all.reduce((most, { box }) => Math.max(most, box[1][0] - box[0][0]), 0);
    // Those near the first stretch of a ray, as what it meets further on is no floor. They are in the order of where they start along X.
    const nearRay = (from, way) => {
      const box = boxOfPoints([from, add(from, way, SHALLOW + TOL)]);
      let [first, end] = [0, all.length];
      while (first < end) {
        const half = (first + end) >> 1;
        if (all[half].box[0][0] < box[0][0] - wide - TOL) first = half + 1;
        else end = half;
      }
      const near = [];
      for (let i = first; i < all.length && all[i].box[0][0] < box[1][0] + TOL; i++) if (overlap(all[i].box, box)) near.push(all[i]);
      return near;
    };
    const mouths = [];
    for (const side of faces.filter(({ on }) => on)) {
      let floors = true;
      for (const triangle of side.triangles) {
        const way = facingOf(triangle).map((v) => -v);
        const from = middleOf(triangle);
        let hit = { far: Infinity };
        for (const other of nearRay(from, way)) {
          const far = other.triangle === triangle ? Infinity : rayTo(from, way, other.triangle);
          if (far < hit.far) hit = { far, ...other };
        }
        const shallow = hit.far < SHALLOW + TOL;
        if (shallow && hit.on && dot(facingOf(hit.triangle), way) > 0.5) return null;
        floors &&= shallow && !hit.on;
      }
      if (floors) mouths.push(side);
    }
    const corners = new Map(all.flatMap(({ triangle }) => triangle).map((p) => [p.map((v) => v.toFixed(3)).join(), p]));
    return mouths.length && [...corners.values()].every((p) => nearTo(p, mouths, SHALLOW + 2 * MARK_MESH)) ? mouths : null;
  }

  // The solids that this one takes out of a body, or else that it adds to it.
  const changedBy = (body, solid, cuts) => (cuts ? sharedPart(solid, body) : solid.cut(body, { simplify: false })).solids;

  // Whether the surface of a face stays the same when it is shifted by this: a flat one along itself, a round one along its axis.
  function staysOn(face, by) {
    if (face.geomType === 'PLANE') return Math.abs(dot(by, face.normalAt().toTuple())) < 1e-6;
    const line = face.geomType === 'CYLINDRE' && face.edges.find((edge) => edge.geomType === 'LINE'); // it runs along the axis
    return Boolean(line) && Math.hypot(...cross(by, unit(line.tangentAt(0).toTuple()))) < 1e-6;
  }

  // These solids as { solid, near, count }, with one for all copies that change the body the same way: they are shifted
  // along each face within `far` of them. `faces` has those of the body as { face, box }.
  function alikeOn(list, faces, far) {
    const out = [];
    for (const solid of list) {
      const [low, high] = looseBox(solid);
      const around = [low.map((v) => v - far), high.map((v) => v + far)];
      const near = faces.filter(({ box }) => overlap(around, box));
      const spots = once(() => solid.edges.flatMap((edge) => [0, 0.5].map((at) => edge.pointAt(at).toTuple())));
      const same = out.find((other) => {
        if (other.near.length !== near.length || !near.every((wall, i) => wall === other.near[i])) return false;
        const [mine, others] = [spots(), other.spots()];
        const by = add(mine[0], others[0], -1);
        return mine.length === others.length && mine.every((p, i) => dist(p, add(others[i], by)) < 1e-6)
          && near.every(({ face }) => staysOn(face, by));
      });
      if (same) same.count++;
      else out.push({ solid, near, spots, count: 1 });
    }
    return out;
  }

  // Whether most of one of these walls is covered, which is a change of size and no mark.
  const anyCovered = (walls) => walls.some(({ face, covered }) => covered && covered >= r.measureArea(face) * 0.75);

  // Whether what is added to a body lies over most of one of its faces.
  function isLayer(body, added) {
    const boxes = added.map(looseBox);
    const walls = wallsOf(body.faces.filter((face) => boxes.some((box) => overlap(box, looseBox(face)))));
    for (const { face, on } of added.flatMap((s) => facesOn(s, walls))) if (on) on.covered += r.measureArea(face);
    return anyCovered(walls);
  }

  // Whether a step only marks the surface of the body it goes into: a cut no deeper than SHALLOW, or something added
  // that lies within the gap, so that the room for the body holds it too. One that covers most of a face is a change of size.
  function isMark(body, { f, tools: list, solid: made }, gap) {
    if (!body || !list?.length || !['add', 'cut'].includes(made?.op)) return false;
    if (['copy', 'fillet', 'chamfer', 'shell', 'spring', 'thread', 'pocket'].includes(f.type) || isGiven(f.blend)) return false;
    const cuts = made.op === 'cut';
    const far = cuts ? SHALLOW + 2 * MARK_MESH : gap + TOL;
    const all = body.faces.map((face) => ({ face, box: looseBox(face) }));
    const alike = alikeOn(list, all, far);
    const beside = new Set(alike.flatMap(({ near }) => near));
    const walls = wallsOf(all.filter((wall) => beside.has(wall)).map(({ face }) => face));
    // Far off all faces is too deep for a cut when it is in the body, and too high for what is added when it is outside.
    const solids = body.solids;
    const wrong = (p) => !nearTo(p, walls, far) && (awayFrom(p, solids) < TOL) === cuts;
    // A few places tell it for most steps, before anything is cut.
    if (alike.some(({ solid }) => solid.edges.slice(0, LOOKS).some((edge) => [0, 0.5].some((at) => wrong(edge.pointAt(at).toTuple()))))) return false;
    for (const { solid, count } of alike) {
      for (const part of changedBy(body, solid, cuts)) {
        const faces = facesOn(part, walls);
        const on = cuts ? mouthsOf(faces) : faces.filter((side) => side.on);
        if (!on?.length) return false;
        if (!cuts && !faces.every(({ triangles }) => triangles.every((t) => liesNear(t, walls, far)))) return false;
        for (const side of on) side.on.covered += r.measureArea(side.face) * count;
      }
    }
    return !anyCovered(walls);
  }

  // A finished body and its steps without the shallow marks on it, as { body, chain, sure }, or null when it has none.
  // It is not `sure` that the room for it holds the marked one when a later step may round or hollow it another way.
  // `kept` are the steps that stay in whatever they are.
  function withoutMarks(chain, gap, num, kept = new Set()) {
    const cuts = [];
    let again = false;
    let marked = false;
    let sure = true;
    const out = madeWithout(chain, num, (entry, before) => {
      const { f, tools: list, solid } = entry;
      if (marked && ['fillet', 'chamfer', 'shell'].includes(f.type)) sure = false;
      if (!solid || kept.has(entry)) return entry;
      if (f.type === 'copy') {
        const from = copiedFrom.get(list[0]);
        const plain = from && withoutMarks(withoutText(from.source.made.body, from.source.chain, num).chain, gap, num);
        if (!plain) return entry;
        marked = true;
        sure &&= plain.sure;
        return copyOf(entry, from, plain.body);
      }
      if (isMark(before(), entry, gap)) {
        marked = true;
        if (solid.op === 'cut') cuts.push(entry);
        return null;
      }
      // A cut that goes on from the floor of a mark would be closed without that one.
      for (const mark of solid.op === 'cut' ? cuts : []) {
        if (!list.some((tool) => mark.tools.some((other) => opensInto(tool, other)))) continue;
        kept.add(mark);
        again = true;
      }
      return entry;
    });
    return again ? withoutMarks(chain, gap, num, kept) : out && { ...out, sure };
  }

  // The shapes of a piece to make its pocket for, best first, as { body, chain }. A hollow piece keeps its hollow, so that
  // what reaches in through its open side can stay, but not the holes in its walls, or a pin would hold the block inside it.
  // Next comes the piece filled up, for a hollow that cannot be grown.
  function* pocketShapes(body, chain, num) {
    let hollow = null;
    try {
      hollow = filledChain(chain);
    } catch {
      // the pocket is made for the piece as it is
    }
    // A closed space changes nothing about the outside, so the piece is mostly not even filled up.
    if (!hollow?.opened) yield { body, chain };
    if (!hollow) return;
    // Filled up, or with fewer cuts, a piece holds all it had, as long as no edge is softened. Cutting them from each
    // other to see that can take forever on an egg, whose whole outside is the same in both.
    const holdsAll = !hollow.steps.some(({ f }) => ['fillet', 'chamfer'].includes(f.type) || isGiven(f.blend));
    let full = null;
    try {
      for (const edges of holdsAll ? [true] : [true, false]) {
        const out = madeAgain(hollow.steps, edges, num, () => hollow.spaces);
        // On the solid body a fillet may find another edge, and take away what the piece still has.
        if (!sound(out) || (!holdsAll && volumeOf(body.cut(out)) >= volumeOf(body) * 1e-5)) continue;
        full = { body: out, chain: hollow.steps };
        break;
      }
    } catch {
      // the same
    }
    if (full && hollow.opened) {
      try {
        const again = holdsAll && !hollow.unopened.some(({ f }) => f.type === 'shell');
        const walls = again ? madeAgain(hollow.unopened, true, num) : combine(full.body, hollow.spaces, 'cut').fuse(body);
        if (sound(walls)) yield { body: walls, chain: hollow.unopened };
      } catch {
        // filled up, then
      }
    } else if (hollow.opened) yield { body, chain };
    if (full) yield full;
  }

  // Plain cylinders as wide and long as each ridge of a thread. One around a hollow neck starts at the foot of
  // the ridge, so that it leaves the inside open.
  function plainThread(f, num, body) {
    const { d, h, foot } = ridgeOf(f, num);
    const { dir } = axisOf(f.axis);
    const round = (rad) => place(points(f.at, num).map((at) => r.makeCylinder(rad, h, at, dir)), f, num);
    const inner = round(foot);
    return round(d / 2).map((outer, i) => {
      const middle = r.makeVertex(between(...looseBox(inner[i])));
      return body.solids.some((solid) => r.measureDistanceBetween(middle, solid) < TOL) ? outer : outer.cut(inner[i]);
    });
  }

  // A piece with its threads made plain, as { body, chain }: moving out the winding faces of a ridge takes minutes,
  // and the piece has to drop into its pocket anyway. A groove takes nothing from the outside, so it is left out.
  function withoutThreads(body, chain, num) {
    if (!chain.some(({ f, solid }) => f.type === 'thread' && solid)) return { body, chain };
    const steps = [];
    const plain = [];
    chain.forEach((entry, i) => {
      const { f, solid } = entry;
      if (f.type === 'shell') steps.push({ ...entry, tools: shelled(chain, i), solid: { op: 'cut' }, sides: besideShell(chain, i) });
      else if (f.type !== 'thread') steps.push(entry);
      else if (solid && !isGroove(f)) plain.push({ after: steps.length, entry: { ...entry, tools: plainThread(f, num, body) } });
    });
    // They come after the last rounding, which would find the rims of the cylinders too.
    const last = steps.findLastIndex(({ f }) => f.type === 'fillet' || f.type === 'chamfer') + 1;
    for (const { after, entry } of plain.toReversed()) steps.splice(Math.max(after, last), 0, entry);
    return { body: madeAgain(steps, true, num, () => spacesIn(chain)), chain: steps };
  }

  // ---------- lettering and other shallow marks on a piece ----------

  const isOnlyText = (s) => s?.kind === 'text' && [s.also ?? []].flat().every(isOnlyText);

  // Whether a step only puts something on a body or takes something from it, with nothing else hanging on it.
  const isPlainStep = ({ f, tools: list, solid: made }) => Boolean(list?.length) && ['add', 'cut'].includes(made?.op) && !made.bodies
    && !['copy', 'pocket', 'spring', 'thread'].includes(f.type) && ![f.blend, f.outside].some(isGiven);

  const farFrom = (p, solids) => {
    const spot = r.makeVertex(p);
    return Math.min(...solids.map((s) => r.measureDistanceBetween(spot, s)));
  };

  // Spots all over the skin of a step's solids, each once: the corners of the triangles, and the middles of those and of their
  // sides, as a thin wall across a cup has all its corners near the cup.
  function skinSpots(list) {
    const spots = list.flatMap((s) => trianglesOf(s, 0.1)).flatMap(([a, b, c]) => [a, b, c, between(a, b), between(b, c), between(c, a), add(add(a, b), c).map((v) => v / 3)]);
    return [...new Map(spots.map((p) => [p.map((v) => v.toFixed(3)).join(), p])).values()];
  }

  // The corners of a solid with straight edges, each once.
  const cornersOf = (solid) => [...new Map(solid.edges.flatMap((edge) => [edge.startPoint, edge.endPoint]).map((p) => p.toTuple()).map((p) => [p.map((v) => v.toFixed(3)).join(), p])).values()];

  // Whether a step may be a shallow mark, by its own depth and the solids next to it. Lettering always is one.
  function maybeMark(entry, chain, deep) {
    const { f, tools: list, solid: made } = entry;
    if (!isPlainStep(entry)) return false;
    if (f.type === 'extrude' && isOnlyText(f.shape)) return true;
    if (made.op === 'cut') return false; // see isMark()
    const thin = list.every((s) => {
      const [low, high] = looseBox(s);
      return Math.min(...add(high, low, -1)) <= deep * 2; // part of it may be sunk in
    });
    if (!thin) return false;
    const others = chain.filter((e) => e !== entry && e.solid?.op === 'add' && e.tools).flatMap((e) => e.tools.flatMap((s) => s.solids));
    if (!others.length) return false;
    const around = others.map(looseBox).reduce(join).map((p, i) => p.map((v) => v + (i ? deep : -deep) * 1.01));
    if (!list.every((s) => holds(around, looseBox(s)))) return false;
    const spots = skinSpots(list);
    return spots.length <= MARK.spots && spots.every((p) => farFrom(p, others) <= deep);
  }

  // One plain block around each copy of a raised extrude, just as high and wide. For a text around a wall it is larger by `more`.
  function framesAround({ f, letters }, num, more = 0) {
    const box = letters?.added?.box ?? (() => undefined);
    if (wraps(f)) return alone(f, { ...f.shape, [BLOCK]: more }, num, box);
    const { shape } = f;
    // A text is measured before it is turned, evenly to both sides, as it may be mirrored.
    const single = shape.kind === 'text' && ![shape.also, shape.holes].some(isGiven);
    const [low, high] = drawShape(single ? { ...shape, angle: undefined, c: undefined } : shape, num).boundingBox.bounds;
    const [w, h] = [0, 1].map((k) => (single ? 2 * Math.max(-low[k], high[k]) : high[k] - low[k]));
    const c = single ? shape.c : [0, 1].map((k) => (low[k] + high[k]) / 2);
    return alone({ ...f, within: undefined }, { kind: 'rect', w, h, c, angle: single ? shape.angle : undefined }, num, box);
  }

  // The same larger all round by the gap. Null when that would take far more room than the mark itself, as around a rim.
  function blocksAround(entry, frames, gap, num) {
    const { f, tools: list } = entry;
    if (wraps(f)) return framesAround(entry, num, gap);
    if (!isOnlyText(f.shape) && volumeOf(frames[0]) > volumeOf(list[0]) * MARK.block) return null;
    const larger = frames.map((s) => largerSolid(s.solids[0], gap));
    return larger.includes(null) ? null : larger;
  }

  const plains = new Map(); // keys of the steps -> { body, chain, keys, failed, idle }: a piece without its marks, and the gaps by which it cannot be grown

  // A piece made again without some of its steps. All before the first of those is there already.
  function withoutSteps(chain, marks, num) {
    const first = chain.findIndex((e) => marks.includes(e));
    // What the marks kept from being rounded or hollowed in full stays whole, or the room gets too tight for the piece.
    const isLeftOut = (e, i) => marks.includes(e) || (i > first && ['fillet', 'chamfer', 'shell'].includes(e.f.type) && e.problems.length > 0);
    const steps = chain.filter((e, i) => !isLeftOut(e, i));
    const keys = steps.map((e) => e.key);
    const name = JSON.stringify(keys);
    if (!plains.has(name)) {
      const plain = { body: null, chain: null, keys, failed: new Set(), idle: 0 };
      plains.set(name, plain);
      try {
        const start = first ? bodyOf(chain[first - 1].made.held) : null;
        const later = chain.filter((e, i) => i > first && !isLeftOut(e, i));
        const made = chain.slice(0, first);
        let body = start;
        for (const e of later) {
          // The hollow is made anew, as the old one may reach into what stood out.
          body = e.f.type === 'shell' ? shell(body, e.f, num, () => {}, made) : stepAgain(body, e, true, num, () => spacesIn(made));
          made.push({ ...e, made: madeOf(held(body), e.made.springs) });
        }
        if (body?.solids.length && (!later.length || body.solids.every(sound))) Object.assign(plain, { body, chain: made });
      } catch {
        // the piece is used as it is
      }
    }
    const plain = plains.get(name);
    plain.idle = 0;
    return plain;
  }

  // Splits a piece in what is left without its marks, and blocks for those that stand out further than the gap:
  // { plain, blocks, key }, with `key` for what those blocks hang on. Null when it has no marks, or can't be made without them.
  function splitMarks(chain, gap, num) {
    const added = chain.filter((e) => e.solid?.op === 'add' && e.tools).flatMap((e) => e.tools);
    if (!added.length) return null;
    const deep = dist(...added.map(looseBox).reduce(join)) * MARK.deep;
    const base = chain.findIndex((e) => e.solid);
    let marks = chain.filter((e, i) => i > base && maybeMark(e, chain, deep));
    while (marks.length) {
      const plain = withoutSteps(chain, marks, num);
      if (!plain.body) return null;
      const { solids } = plain.body;
      const high = new Map();
      const kept = marks.filter((e) => {
        const text = isOnlyText(e.f.shape);
        if (e.solid.op === 'cut') return true; // lettering needs no room there
        const frames = once(() => framesAround(e, num));
        // Letters have hundreds of corners, so the block around them is measured.
        const spots = text && !wraps(e.f) ? frames().flatMap((s) => [...cornersOf(s), ...s.faces.map((face) => face.center.toTuple())]) : skinSpots(text ? frames() : e.tools);
        const out = Math.max(...spots.map((p) => farFrom(p, solids)));
        if (out <= gap * 0.95) return text; // for any other one that low see growPlain()
        const blocks = e.f.type === 'extrude' ? blocksAround(e, frames(), gap, num) : null;
        if (blocks) high.set(e, blocks);
        return Boolean(blocks);
      });
      if (kept.length < marks.length) {
        marks = kept;
        continue;
      }
      // A rounding may find other edges without the marks, and take away what the piece still has.
      const later = chain.slice(chain.indexOf(marks[0])).filter((e) => !marks.includes(e));
      if (later.some(({ f }) => ['fillet', 'chamfer', 'shell'].includes(f.type) || isGiven(f.blend))) {
        const raised = marks.filter((e) => e.solid.op === 'add').flatMap((e) => high.get(e) ?? e.tools);
        const body = bodyOf(chain.at(-1).made.held);
        const over = body.cut(plain.body);
        const most = volumeOf(body) * 1e-5;
        if (volumeOf(over) > most && !(raised.length && volumeOf(combine(over, raised, 'cut')) <= most)) return null;
      }
      const key = [...high].map(([{ f, key: own }, blocks]) => [
        f.shape.kind === 'text' ? { ...f, shape: { ...f.shape, text: null } } : f,
        JSON.parse(own)[1],
        blocks.map((s) => [...looseBox(s).flat(), volumeOf(s)].map((v) => +v.toFixed(3))),
      ]);
      return { plain, blocks: [...high.values()].flat(), key };
    }
    return null;
  }

  const splits = new WeakMap(); // held body, which may not be made yet -> gap -> what splitMarks() gave for it

  function marksOn(chain, gap, num) {
    const place = chain?.at(-1)?.made.held;
    if (!place || !(gap > 0)) return null;
    if (!splits.has(place)) splits.set(place, new Map());
    const known = splits.get(place);
    if (!known.has(gap)) {
      let split = null;
      try {
        split = splitMarks(chain, gap, num);
      } catch {
        // the piece is used as it is
      }
      known.set(gap, split);
    }
    const split = known.get(gap);
    if (!split || split.plain.failed.has(gap)) return null;
    split.plain.idle = 0;
    return split;
  }

  // What the pocket for a piece hangs on: the keys of its steps without its marks, and the blocks for the high ones.
  function pocketKeys(chain, gap, num) {
    const split = marksOn(chain, gap, num);
    const keys = split?.plain.keys ?? chain.map((e) => e.key);
    const [first] = split?.plain.chain ?? chain;
    const copy = keys.length === 1 && first.f.type === 'copy' && copiedFrom.get(first.made.body);
    return [copy ? [JSON.parse(keys[0]).slice(0, 2), pocketKeys(roomOf(copy.source, gap, num).chain, gap, num)] : keys, split?.key];
  }

  const squared = new WeakSet(); // solids made larger from their outline, with sharp corners: any other way rounds those by the gap
  const grownOf = new WeakMap(); // body -> gap -> its solids larger by that, or null when that failed

  // The solids of a piece larger by the gap, or null. A plain copy of another group gets those of that one, put where the copy is.
  // Letters are slow to move out or fail, and the room for the piece is wide enough without them.
  // With `marked` there is also room for the marks that stand out further than the gap.
  function largerBy(piece, gap, num, marked = false) {
    const split = marked ? marksOn(piece.chain, gap, num) : null;
    if (split) {
      split.larger ??= withRods(piece, piece.chain, gap, num, true) ?? withBlocks(split, gap, num);
      if (split.larger) return split.larger;
    }
    const { body, chain } = withoutText(piece.made.body, piece.chain, num);
    if (!grownOf.has(body)) grownOf.set(body, new Map());
    const known = grownOf.get(body);
    const copy = copiedFrom.get(body);
    const name = copy && marked ? `${gap} marked` : gap;
    const putCopy = (s) => stillSquared([s], [copy.put(s)])[0];
    if (!known.has(name)) known.set(name, copy ? largerBy(roomOf(copy.source, gap, num), gap, num, marked)?.map(putCopy) ?? null : withRods(piece, chain, gap, num, marked) ?? growPlain(body, chain, gap, num) ?? growAll(body, chain, gap, num));
    return known.get(name);
  }

  // The solids made from these larger ones, which have sharp corners when one of those has.
  function stillSquared(from, made) {
    if (from.some((s) => squared.has(s))) made.forEach((s) => squared.add(s));
    return made;
  }

  // Whether a solid is a plain cylinder: round sides between two flat ends.
  function isRod(solid) {
    const types = solid.faces.map((face) => face.geomType);
    return types.filter((type) => type === 'PLANE').length === 2 && types.includes('CYLINDRE')
      && types.every((type) => type === 'PLANE' || type === 'CYLINDRE') && straightEnds(solid) !== null;
  }

  // A piece whose last step joins plain cylinders to it, larger by the gap: the piece before that step made larger, which
  // is mostly known already, with the larger cylinders joined to it. All else about the piece stays as it was, so only the
  // cylinders are moved out and measured. `chain` has its steps, or those that are left without its text. Null for any
  // other piece, and when the result cannot be trusted.
  function withRods(piece, chain, gap, num, marked) {
    const last = chain.at(-1);
    if (chain.length < 2 || last.f.type === 'shell' || last.solid?.op !== 'add' || !isPlainStep(last)) return null;
    try {
      const rods = last.tools.flatMap((s) => s.solids);
      if (rods.length > MANY || !rods.every(isRod)) return null;
      // With its text the piece before is the one that is known. When the text came last, there is none like that.
      const steps = piece.chain.at(-1).key === last.key ? piece.chain : chain;
      const before = { made: { body: bodyOf(steps.at(-2).made.held) }, chain: steps.slice(0, -1) };
      if (!before.made.body?.solids.length || isMark(before.made.body, last, gap)) return null;
      if (marked) {
        // The cylinder can also change which other steps are marks, as that hangs on the size of the piece.
        const [was, now] = [before.chain, steps].map((all) => {
          const split = marksOn(all, gap, num);
          return [split?.plain.keys ?? all.map((e) => e.key), split?.key ?? null];
        });
        if (JSON.stringify([[...was[0], last.key], was[1]]) !== JSON.stringify(now)) return null;
      }
      const larger = rods.map((rod) => {
        const out = offsetSolid(rod, gap);
        // Each of its few faces is the same way off all over, so one spot on each tells.
        const isOff = (face) => Math.abs(r.measureDistanceBetween(r.makeVertex(face.pointOnSurface(0.5, 0.5).toTuple()), rod) - gap) < gap * 0.05;
        return out?.faces.every(isOff) ? out : null;
      });
      const room = larger.includes(null) ? null : largerBy(before, gap, num, marked);
      if (!room || room.some((s) => squared.has(s))) return null;
      const [first, ...others] = room;
      const list = [...others, ...larger];
      const joined = allAtOnce(first, list, 'fuse').out;
      const out = joined.solids.map((solid) => (shellsOf(solid).length > 1 ? closed(outerShell(solid)) : solid));
      return joinsWell(first, list, joined) && out.every(sound) ? out : null;
    } catch {
      return null;
    }
  }

  // A piece without its marks larger by the gap, with the blocks for the high ones, or null.
  function withBlocks({ plain, blocks }, gap, num) {
    const out = largerBy({ made: { body: plain.body }, chain: plain.chain }, gap, num, true);
    if (!out) plain.failed.add(gap);
    if (!out || !blocks.length) return out;
    // As one solid it goes in quicker, and so does every later look at it.
    const whole = out.length === 1 && firstGood([() => combine(out[0], blocks, 'fuse')], (one) => one.solids.length === 1 && sound(one.solids[0]));
    return whole ? stillSquared(out, whole.solids) : [...out, ...blocks];
  }

  const rooms = new WeakMap(); // step of a chain -> gap -> what counts for the pocket up to there, see roomAfter()

  // The piece that a pocket is made for, as { made, chain }: without the steps that change nothing about the room it needs.
  // That hangs on its steps alone, and never on what was built before, so a part opened from a file gets the same pocket.
  function roomOf(source, gap, num) {
    let room = null;
    const chain = bodySteps(source.chain); // a pocket has no room for springs, so it does not hang on them
    chain.forEach(({ origin }, i) => {
      if (!rooms.has(origin)) rooms.set(origin, new Map());
      const known = rooms.get(origin);
      if (!known.has(gap)) known.set(gap, roomAfter(room, chain, i, gap, num));
      room = known.get(gap);
    });
    return room ? { made: { get body() { return room.body(); } }, chain: room.steps } : source;
  }

  // The steps that count after the one at this place, as { steps, body, box, skin }. `room` is the same for the step
  // before. After a step that needs more of the body than its own solids, such as a rounding, all count, as it may have worked on
  // what the others left.
  function roomAfter(room, chain, i, gap, num) {
    const { f, made, tools: list, solid } = chain[i];
    const roomFor = (steps, body, box = once(() => looseBox(body()))) => ({ steps, body, box, skin: once(() => r.makeCompound(body().faces)) });
    const all = (box) => roomFor(chain.slice(0, i + 1), once(() => (made.held.body || made.held.row ? bodyOf(made.held) : null)), box);
    if (!room) return all();
    if (made.held === chain[i - 1].made.held) return room; // it failed
    // The room is made without text. Only a piece of nothing but letters gets one for those, see withoutText().
    const isText = (e) => e.f.type === 'extrude' && e.solid?.op !== 'intersect' && shapeWithoutText(e.f.shape) === null;
    // Raised lettering stays in, as it may need a block: it is taken off as a mark later, see splitMarks().
    const lettering = solid?.op === 'add' && f.type === 'extrude' && isOnlyText(f.shape) && isPlainStep(chain[i]);
    if (!lettering && isText(chain[i]) && room.steps.some((e) => e.solid?.op === 'add' && !['copy', 'spring'].includes(e.f.type) && !isText(e))) return room;
    const how = f.type === 'pocket' || !solid || !list?.length ? null : howJoined(f);
    if (!how) return all();
    try {
      const stays = !lettering && (how === 'cut' ? staysClosed(list, room) : staysInRoom(list, room, gap, num));
      // One that goes on from the floor of a small cut looks closed only because that one was left out.
      const goesOn = stays && how === 'cut' && room.left && !staysClosed(list, roomFor(room.steps, () => room.left));
      if (stays && !goesOn) return room;
      const left = how === 'cut' ? leftBySmall(list, room, gap) : null;
      if (left) return { ...room, left };
      const box = how === 'cut' ? room.box : once(() => list.map(looseBox).reduce(join, room.box()));
      if (goesOn || room.steps.length === i) return all(box); // with what it goes on from, or none was left out
      if (lettering) {
        // Joining the letters is slow, and mostly only the piece without them is needed.
        const lettered = once(() => {
          const out = firstGood([() => combine(room.body(), list, how)], sound);
          return out ?? bodyOf(made.held);
        });
        const place = { get body() { return lettered(); }, row: null };
        return roomFor([...room.steps, { ...chain[i], made: madeOf(place, made.springs) }], lettered, box);
      }
      const body = combine(room.body(), list, how);
      // The step gets the body without what was left out, as withoutText() goes on from there.
      return sound(body) ? roomFor([...room.steps, { ...chain[i], made: madeOf(held(body), made.springs) }], () => body, box) : all();
    } catch {
      return all();
    }
  }

  // How far a point is from a body: nothing when it lies within. OpenCascade tells that only of one solid at a time.
  const offBody = (body, spot) => Math.min(...body.solids.map((solid) => r.measureDistanceBetween(spot, solid)));

  // Whether what a step adds lies in the piece, or in the room that the gap gives around it. The boxes tell most that do not, and
  // some points most others. Only what passes both is compared with the piece made larger, which its pocket needs anyway.
  function staysInRoom(list, room, gap, num) {
    const solids = list.flatMap((s) => s.solids);
    const wide = room.box().map((p, i) => p.map((v) => v + (i ? 1 : -1) * (gap + TOL)));
    if (solids.length > MANY || !solids.every((s) => holds(wide, looseBox(s)) || holds(wide, boxOf(s)))) return false;
    const { body } = withoutText(room.body(), room.steps, num); // the room is made without the text, so what lies in a letter may reach out of it
    const off = (p) => offBody(body, r.makeVertex(p));
    const spots = solids.flatMap((s) => s.edges.slice(0, LOOKS).map((edge) => off(edge.pointAt(0.5).toTuple())));
    if (spots.some((far) => far > gap)) return false;
    const rest = solids.flatMap((s) => s.cut(body).solids);
    if (!rest.length) return spots.every((far) => far < TOL);
    if (rest.some((s) => s.faces.some((face) => off(face.pointOnSurface(0.5, 0.5).toTuple()) > gap))) return false;
    if (isLayer(body, rest)) return false; // it would take the gap away on that whole side
    const larger = largerBy({ made: { body: room.body() }, chain: room.steps }, gap, num);
    return Boolean(larger) && !larger.reduce((left, whole) => left.flatMap((s) => s.cut(whole).solids), rest).length;
  }

  // Whether a cut stays within a piece and opens no hollow in it: it is closed all round but for one small opening at most.
  // The pocket is then made as if it were not there, or a pin would stand in it.
  function staysClosed(list, room) {
    const solids = list.flatMap((s) => s.solids);
    const [low, high] = room.box();
    const goesThrough = ([from, to]) => [0, 1, 2].some((k) => from[k] < low[k] + TOL && to[k] > high[k] - TOL);
    if (solids.length > MANY || solids.some((s) => goesThrough(looseBox(s)))) return false;
    const body = room.body();
    const [w, d, h] = add(high, low, -1);
    let opened = 0; // as a part of what one sees of the piece from there
    return solids.every((s) => {
      const open = [];
      for (const face of s.faces) {
        const at = face.pointOnSurface(0.5, 0.5);
        const spot = r.makeVertex(at.toTuple());
        if (offBody(body, spot) < TOL && r.measureDistanceBetween(spot, room.skin()) > TOL) continue;
        if (open.length) return false;
        open.push(face);
        const way = unit(face.normalAt(at).toTuple()).map(Math.abs);
        opened += r.measureArea(face) / dot(way, [d * h, w * h, w * d]);
      }
      // What of it lies off the piece has to be in front of the opening, and not in a hollow further in.
      return opened < DENT && s.cut(body).solids.every((out) => open.some((face) => r.measureDistanceBetween(out, face) < TOL));
    });
  }

  // What small cuts leave of a piece, together with those before them that were left out as small, or null when they
  // take a large share or a whole end of it.
  function leftBySmall(list, room, gap) {
    if (list.flatMap((s) => s.solids).length > MANY) return null;
    const body = room.body();
    const left = combine(room.left ?? body, list, 'cut');
    if (!(volumeOf(left) >= volumeOf(body) * (1 - SMALL_CUT))) return null;
    // The box of the room may still be that from before an end was cut off.
    const [[low, high], [lower, upper]] = [body, left].map(looseBox);
    return low.every((v, k) => lower[k] < v + gap && upper[k] > high[k] - gap) ? left : null;
  }

  // The solids that a pocket is cut with.
  function grown(source, f, num) {
    if (source.wrong) throw new Error(source.wrong);
    const gap = num(f.gap);
    if (!marksOn(source.chain, gap, num) && !source.made.body?.solids.length) throw new Error(`"${f.for}" has no solid body to make a pocket for`);
    if (!(gap > 0)) throw new Error('gap must be more than 0');
    const out = largerBy(source, gap, num, true);
    if (!out) throw new Error(`"${f.for}" could not be made ${+gap.toFixed(2)} mm larger all round: try another gap, or simplify the edges of that piece`);
    return out;
  }

  // The same as growAll() for the piece without its shallow marks, as each little face is moved out by itself. Null when
  // it has none, or when the piece with them does not fit in that.
  function growPlain(body, chain, gap, num) {
    try {
      const plain = withoutMarks(chain, gap, num);
      const out = plain && growAll(plain.body, plain.chain, gap, num);
      return out && (plain.sure || volumeOf(out.reduce((left, room) => left.cut(room), body)) < volumeOf(body) * 1e-5) ? out : null;
    } catch {
      return null;
    }
  }

  // The solids of a finished body, larger all round by the gap, or null. Only the outside of each is
  // grown, so that a closed space inside the piece is not left standing in the pocket.
  function growAll(finished, steps, gap, num) {
    const drawn = steps.length === 1 && largerWithin(steps[0].f, gap, num);
    if (drawn) {
      const solids = drawn.flatMap((s) => s.solids);
      solids.forEach((s) => squared.add(s));
      return solids;
    }
    const piece = withoutThreads(finished, steps, num);
    for (const { body, chain } of pocketShapes(piece.body, piece.chain, num)) {
      const whole = [];
      for (const solid of body.solids) {
        const out = largerSolid(solid, gap);
        if (!out) break;
        whole.push(out);
      }
      const out = whole.length === body.solids.length ? whole : chain && grownSteps(body, chain, gap, num);
      if (out) return out;
    }
    return null;
  }

  // Tells whether a solid lies within what a tight wrap around this one would hold: it reaches no further than this one,
  // whichever way one looks. The flat faces are looked at squarely, as the opening of a hollow piece lies along one.
  function hollowOf(around) {
    const [low, high] = looseBox(around);
    const reach = (pts, way) => pts.reduce((most, p) => Math.max(most, dot(p, way)), -Infinity);
    const spotsOf = (s) => [...new Map(trianglesOf(s, 0.1).flat().map((p) => [p.join(), p])).values()];
    const ends = once(() => {
      const spots = spotsOf(around);
      const flat = around.faces.filter((face) => face.geomType === 'PLANE').map((face) => unit(face.normalAt().toTuple()));
      return [...flat, ...ALL_ROUND].map((way) => ({ way, end: reach(spots, way) + 0.1 }));
    });
    const holdsAll = (pts) => ends().every(({ way, end }) => reach(pts, way) < end);
    return (solid) => {
      // The corners tell for most that reach out of it, without a mesh, and one far outside the box without a mesh of either.
      const corners = eachOf(solid, 'edge').map((edge) => edge.startPoint.toTuple());
      if (corners.some((p) => p.some((v, k) => v > high[k] + 1 || v < low[k] - 1))) return false;
      return holdsAll(corners) && holdsAll(spotsOf(solid));
    };
  }

  // What a pocket leaves of a body, without the blocks that it cut loose in the hollow of the piece it is for.
  // Of each solid that the body had at least one stays, or a body that sits wholly in that hollow would go.
  function withoutCores(body, out, list) {
    const now = out.solids;
    if (now.length < 2) return out;
    const hollows = list.map(hollowOf);
    const cores = new Set(now.filter((piece) => hollows.some((holds) => holds(piece))));
    if (!cores.size) return out;
    const was = body.solids;
    const isOn = spotsOn(was);
    const from = Map.groupBy(now, (piece) => {
      const edges = eachOf(piece, 'edge').slice(0, LOOKS);
      return was.length < 2 ? was[0] : was.find((solid) => edges.every((edge) => isOn(edge, [solid])));
    });
    const loose = new Set();
    for (const [solid, pieces] of from) {
      if (!solid || pieces.length < 2) continue;
      const inside = pieces.filter((piece) => cores.has(piece));
      if (inside.length < pieces.length) inside.forEach((core) => loose.add(core));
    }
    return loose.size ? together(now.filter((piece) => !loose.has(piece))) : out;
  }

  // ---------- copies of a group ----------

  const copiedFrom = new WeakMap(); // body of a copied group -> { source, put }: what it is a copy of, and what puts a shape of that where the copy is

  // Adds what another group is made of: mirrored first, then turned, then moved. `source` is
  // { made } with the body and springs of that group, and { wrong } with why it cannot be copied. "shift" is another name for "move".
  function copyGroup(body, f, key, num, source, keepTool, keepSprings) {
    if (source.wrong) throw new Error(source.wrong);
    if (!source.made?.body?.solids.length && !source.made?.springs.length) throw new Error(`group "${f.of}" is empty, so there is nothing to copy`);
    const by = f.move ?? f.shift;
    if (!f.mirror && !f.rot && by === undefined) throw new Error('a copy needs "mirror":"X", "rot" or "move":[x,y,z], or it lies in the same place');
    if (by !== undefined && !(Array.isArray(by) && by.length === 3)) throw new Error('"move" must be [x,y,z]');
    const put = (s) => {
      let out = f.mirror ? mirrored(s, f.mirror) : s.clone();
      if (f.rot) out = out.rotate(num(f.rot.deg), points(f.rot.about, num)[0], axisOf(f.rot.axis).dir);
      return by ? out.translate(by.map(num)) : out;
    };
    const putBody = () => {
      const copy = put(source.made.body);
      copiedFrom.set(copy, { source: { made: source.made, chain: source.chain }, put });
      return copy;
    };
    const { solids, springs } = ownOf(key, null, null, () => ({
      solids: source.made.body?.solids.length ? [putBody()] : [],
      springs: source.made.springs.map((s) => {
        const copy = put(s);
        sleeveOf.set(copy, once(() => put(sleeveOf.get(s)())));
        const link = links.get(s);
        if (link) links.set(copy, { ...link, frame: once(() => put(link.frame())) });
        return copy;
      }),
    }));
    keepTool([...solids, ...springs], { op: 'add', solids: () => solids });
    keepSprings(springs);
    return body && solids.length ? joinTo(body, solids) : solids[0] ?? body;
  }

  // ---------- one step ----------

  // Whether a hole cuts only with the bit by which its tool starts early: then it
  // points out of the part. `removed` is what its `count` copies took away.
  function pointsAway(body, box, f, num, removed, count) {
    if (!f.cbore && !f.csink && (f.depth === undefined || f.depth === 'through')) return false;
    const rad = num((f.cbore ?? f.csink ?? f).d) / 2;
    if (removed > Math.PI * rad * rad * EARLY * count * 1.001) return false;
    // A shallow or grazing hole can take as little, but also cuts beyond its point.
    const before = volumeOf(body);
    const beyond = combine(body, place(tools(f, num, box, () => {}, 0), f, num), 'cut');
    return before - volumeOf(beyond) < Math.max(before * 1e-7, 1e-6);
  }

  function takesWhenAdding(f, what, warn) {
    if (!isGiven(f[what])) return false;
    if (BLENDS.includes(f.type) && (f.op ?? 'add') === 'add') return true;
    warn(refusedField(f, what) ?? `"${what}" was left out: it only works when adding ${BLENDS.join(', ')}`);
    return false;
  }

  const takesBlend = (f, warn) => takesWhenAdding(f, 'blend', warn);

  const endAtWall = new WeakSet(); // the lists of solids that keptOutside() cut off

  // The solids of a step without what lies in the space of the hollow step it names, or beyond it.
  // `earlier` has the steps of the group so far.
  function keptOutside(list, f, num, warn, earlier) {
    const leftOut = (why) => {
      warn(`"outside" was left out: ${why}`);
      return list;
    };
    const named = earlier.find((e) => e.f.id === f.outside);
    if (!named) return leftOut(`there is no earlier step "${f.outside}" in its group`);
    if (!named.solid?.bodies) return leftOut(`"${f.outside}" is not a step with "hollow"`);
    let kept;
    try {
      const t = num(named.f.hollow.t);
      const into = Math.min(INTO_WALL, t / 4);
      const larger = (space) => (named.f.type === 'sphere' && scaledUp(space, into, t / 4)) || offsetSolid(space, into);
      const bodies = named.solid.bodies().map((b) => ({ outer: b.outer, inside: b.space, box: looseBox(b.outer), space: once(() => intoWall(b.space(), into, larger)) }));
      const trimmed = (shape) => {
        const near = bodies.filter(({ box }) => overlap(box, looseBox(shape)));
        if (!near.length) return [shape];
        return shape.solids.flatMap((solid) => near.reduce((some, { outer, space }) => some.flatMap((s) => nearSide(s, space(), outer)), [solid]));
      };
      const rings = new Map(); // ring -> its first copy as { deg, solids, even }, where `even` tells whether the others are the same, turned
      kept = list.map((shape) => {
        const ring = bodies.length === 1 && ringWith.get(shape);
        if (!ring) return trimmed(shape);
        const deg = ring.turned.get(shape);
        const first = rings.get(ring);
        if (first?.even()) return first.solids.map((s) => turnedCopy(s, deg - first.deg, ring));
        const solids = trimmed(shape);
        if (!first) rings.set(ring, { deg, solids, even: once(() => evenAround(bodies[0].inside(), ring, into / 4)) });
        return solids;
      });
    } catch (err) {
      return leftOut(reason(err));
    }
    const gone = kept.filter((solids) => !solids.length).length;
    if (gone === list.length) throw new Error(`all of it lies in the space inside "${f.outside}": leave out "outside", or move it to the wall`);
    if (gone) warn(`${gone} of ${list.length} copies lie wholly in the space inside "${f.outside}" and were left out`);
    const out = kept.flat();
    endAtWall.add(out);
    return out;
  }

  // A copy turned on around its ring, that is clear of the same bodies.
  function turnedCopy(solid, deg, ring) {
    const copy = solid.clone().rotate(deg, ring.center, ring.dir);
    ringWith.set(copy, ring);
    if (cutClear.has(solid)) cutClear.set(copy, cutClear.get(solid));
    return copy;
  }

  // Whether a space is as good as round about the axis of a ring: turned around it, no face moves by more than `most`.
  // An egg that is as wide as it is deep is drawn with free surfaces, which are round only to a few microns.
  function evenAround(space, { dir, center }, most) {
    if (space.solids.length !== 1) return false;
    // Spread unevenly, so that they don't all lie on a mirror plane.
    const spots = [[0.04, 0.37], [0.13, 0.81], [0.29, 0.11], [0.42, 0.58], [0.57, 0.94], [0.68, 0.26], [0.83, 0.71], [0.96, 0.46]];
    return space.faces.every((face) => spots.every(([u, v]) => {
      const on = face.pointOnSurface(u, v);
      const aside = cross(dir, add(on.toTuple(), center, -1));
      return Math.abs(dot(unit(face.normalAt(on).toTuple()), aside)) * Math.PI < most;
    }));
  }

  // A solid that bulges out all over, such as a ball or a part of one, scaled up so that each face moves out by `by`
  // or more. That keeps its simple surfaces, where an offset gives ones that are slow to cut. Null where any moves over `most`.
  function scaledUp(solid, by, most) {
    const middle = r.measureShapeVolumeProperties(solid).centerOfMass;
    const gap = r.measureDistanceBetween(r.makeVertex(middle), outerShell(solid));
    if (!(gap > TOL && (by / gap) * dist(...looseBox(solid)) < most)) return null;
    const larger = solid.clone().scale(1 + by / gap, middle);
    return sound(larger) ? larger : null;
  }

  // The space inside a hollow body, reaching a hair into its walls all round. A solid cut off right at the wall
  // shares a face with it, and seams that lie in line, as on a ball, also make a join go wrong. So it is turned
  // too, by so little that it still covers all of the space.
  function intoWall(space, by, enlarge) {
    const larger = enlarge(space);
    if (!larger) return space;
    const [low, high] = looseBox(larger);
    return larger.rotate((by / dist(low, high)) * (180 / Math.PI), between(low, high), unit([1, 2, 3]));
  }

  // What is left of a solid on its own side of a space: the largest piece, as those past the space
  // are cut off from it. A bar that comes out evenly on both sides keeps both its ends.
  // One that nothing came off is not noted in `cutClear`, so the check still looks at it: the cut may have missed.
  function nearSide(solid, space, outer) {
    const before = r.measureVolume(solid);
    const partsBy = (cut) => (before - r.measureVolume(cut) < Math.max(before * 1e-7, 1e-6) ? [solid] : pieces(cut));
    const isGood = (left) => left[0] === solid || left.every(sound);
    // replicad's own cut works everything out twice.
    const left = firstGood([() => partsBy(allAtOnce(solid, [space], 'cut').out)], (list) => list.length && isGood(list)) ?? partsBy(solid.cut(space));
    if (!isGood(left)) throw new Error('it could not be cut off at the wall');
    const sizes = left.map((s) => r.measureVolume(s));
    const most = Math.max(...sizes);
    const kept = left.filter((_, i) => sizes[i] > most * 0.99);
    for (const s of kept.filter((x) => x !== solid)) cutClear.set(s, new Set([...(cutClear.get(solid) ?? []), outer]));
    return kept;
  }

  // The edges of the joined body where the old body and the added solids meet: those
  // that lie on both. Only faces are measured: a whole solid takes longer, and no edge of the
  // joined body lies inside one.
  // `known` are some already found.
  function sharedEdges(joined, body, list, known = []) {
    const sides = [body.solids, list].map((solids) => onFaces(solids.flatMap((solid) => solid.faces)));
    return edgeInfo(joined).filter((e) => known.some((x) => x.edge.isSame(e.edge)) || sides.every((on) => e.pts.every(on)));
  }

  // Edges that meet end to end, or no further than `off` apart, as one list for each line they make.
  function linesOf(edges, off = 0.01) {
    const lines = [];
    for (const e of edges) {
      const touches = (x) => [0, 4].some((i) => [0, 4].some((j) => dist(e.pts[i], x.pts[j]) < off));
      const near = lines.filter((line) => line.some(touches));
      for (const line of near) lines.splice(lines.indexOf(line), 1);
      lines.push([...near.flat(), e]);
    }
    return lines;
  }

  // How far a flat end has to go on for all of it to lie in the body, up to `most`.
  // 0 when it does already, null when it never does: it may come out on the other side of a thin wall.
  function wayIn(face, dir, body, most) {
    // Not one next to the other, as those that are still out lie side by side, and one of them is enough to tell.
    const pts = face.edges.flatMap((e) => [0, 0.25, 0.5, 0.75].map((t) => e.pointAt(t).toTuple()))
      .map((p, i) => ({ p, at: (i * 0.618) % 1 })).sort((a, b) => a.at - b.at).map(({ p }) => p);
    let least = 0; // a point that is so far from the body cannot be in it before the end has gone on by that much
    const isIn = (p, way) => {
      const away = r.measureDistanceBetween(r.makeVertex(add(p, dir, way)), body);
      if (away >= 1e-4) least = way + away - 1e-4;
      return away < 1e-4;
    };
    const within = (way) => {
      if (way < least) return false;
      const out = pts.findIndex((p) => !isIn(p, way));
      if (out > 0) pts.unshift(...pts.splice(out, 1)); // most likely it is still out the next time
      return out < 0;
    };
    if (within(0)) return 0;
    for (let way = 0.02; way <= most; way *= 2) {
      if (within(way)) return way * 2 <= most && within(way * 2) ? way * 2 : way;
    }
    return null;
  }

  // What a flat end of a solid has to go on by to lie in the body. In a thin wall its far side comes
  // out at the back before the near side is in. Then this is only what closes the gap at the front:
  // the bits that start at the end and run out in the wall. None of them lies behind the wall, where
  // the end may be out already: there the solid has only a stub, and at the front the most of it.
  // Each piece comes with the volume `out` that it has outside the body. `walls` is the body as it is, where `body` has
  // its space filled in: then nothing lies behind the wall.
  function reachIn(face, solid, body, most, walls) {
    const dir = unit(face.normalAt().toTuple());
    const longer = (way) => r.basicFaceExtrusion(face, new r.Vector(dir.map((v) => v * way)));
    const way = wayIn(face, dir, walls, most);
    if (way !== null) return (way ? [longer(way)] : []).map((piece) => ({ piece, out: r.measureVolume(cutOff(piece, body)) }));
    const start = face.center.toTuple();
    const bits = cutOff(longer(most), body).solids.filter((bit) => {
      const levels = edgeInfo(bit).flatMap((e) => e.pts).map((p) => dot(add(p, start, -1), dir));
      return Math.min(...levels) < TOL && Math.max(...levels) < most - TOL;
    });
    const sized = (list) => list.map((piece) => ({ piece, out: r.measureVolume(piece) }));
    if (!bits.length || walls !== body) return sized(bits);
    const [front] = sized(cutOff(solid, body).solids).sort((a, b) => b.out - a.out);
    return front ? sized(bits.filter((bit) => r.measureDistanceBetween(bit, front.piece) < TOL)) : [];
  }

  // What is left of a solid outside a body. replicad's own cut works everything out twice.
  const cutOff = (solid, body) => firstGood([() => allAtOnce(solid, [body], 'cut').out], (out) => staysWithin(solid, out)) ?? solid.cut(body);

  // The flat faces of a solid that the joint runs along.
  function endsOn(solid, shared) {
    return solid.faces.filter((face) => face.geomType === 'PLANE' && shared.some((e) => runsAlong(e, face)));
  }

  const runsAlong = (e, face) => [e.pts[1], e.mid, e.pts[3]].every((p) => r.measureDistanceBetween(r.makeVertex(p), face) < 0.01);

  // The side of a sweep on a surface that runs straight on past its first or last row of poles, over `by` along `dir`.
  // Null when it is on another kind of surface, or `end` is not all of a row.
  function runOn(face, end, dir, by) {
    if (face.geomType !== 'BSPLINE_SURFACE') return null;
    const oc = r.getOC();
    const made = [];
    const keep = (x) => {
      made.push(x);
      return x;
    };
    try {
      const old = keep(keep(new oc.BRepAdaptor_Surface(face.wrapped, false)).BSpline());
      const { uMin, uMax, vMin, vMax } = face.UVBounds;
      const [nu, nv, ku, kv] = [old.NbUPoles(), old.NbVPoles(), old.NbUKnots(), old.NbVKnots()];
      const bounds = [old.UKnot(1), old.UKnot(ku), old.VKnot(1), old.VKnot(kv)];
      if (old.VDegree() !== 3 || old.IsUPeriodic() || old.IsVPeriodic()) return null;
      if ([uMin, uMax, vMin, vMax].some((v, i) => Math.abs(v - bounds[i]) > 1e-9)) return null;
      const at = (i, j) => {
        const p = keep(old.Pole(i, j));
        return { p: [p.X(), p.Y(), p.Z()], w: old.Weight(i, j) };
      };
      const touches = (j) => [1, nu].every((i) => [end.startPoint, end.endPoint].some((p) => dist(at(i, j).p, p.toTuple()) < TOL));
      const last = touches(nv);
      if (!last && !touches(1)) return null;
      const knots = Array.from({ length: kv }, (_, i) => [old.VKnot(i + 1), old.VMultiplicity(i + 1)]);
      if (!last) knots.reverse();
      const step = Math.abs(knots.at(-1)[0] - knots.at(-2)[0]);
      const rows = Array.from({ length: nu }, (_, i) => {
        const row = Array.from({ length: nv }, (_, j) => at(i + 1, last ? j + 1 : nv - j));
        const [before, tip] = row.slice(-2);
        const way = add(tip.p, before.p, -1);
        const rise = dot(way, dir);
        if (!(rise > 0.5 * Math.hypot(...way))) return null;
        return { row, before, tip, way: way.map((v) => v / rise), rise };
      });
      if (rows.includes(null)) return null;
      // At the same speed on both sides of the old end the surface is smooth there, and needs no pole at that place.
      const k = by / (3 * Math.max(...rows.map(({ rise }) => rise)));
      const span = step * k;
      const poles = keep(new oc.NCollection_Array2_gp_Pnt(1, nu, 1, nv + 2));
      const weights = keep(new oc.NCollection_Array2_double(1, nu, 1, nv + 2));
      rows.forEach(({ row, before, tip, way, rise }, i) => {
        const w = tip.w + (tip.w - before.w) * k;
        const first = (rise * k * before.w) / w;
        const all = [...row.slice(0, -1), ...[first, (first + by) / 2, by].map((far) => ({ p: add(tip.p, way, far), w }))];
        if (!last) all.reverse();
        all.forEach(({ p, w }, j) => {
          poles.SetValue(i + 1, j + 1, keep(new oc.gp_Pnt(...p)));
          weights.SetValue(i + 1, j + 1, w);
        });
      });
      const list = (kind, values) => {
        const out = keep(new oc[kind](1, values.length));
        values.forEach((v, i) => out.SetValue(i + 1, v));
        return out;
      };
      const [final] = knots.at(-1);
      const vs = [...knots.slice(0, -1), [final, 2], [final + (last ? span : -span), 4]];
      if (!last) vs.reverse();
      const us = Array.from({ length: ku }, (_, i) => [old.UKnot(i + 1), old.UMultiplicity(i + 1)]);
      const [uk, um] = [0, 1].map((k) => list(k ? 'NCollection_Array1_int' : 'NCollection_Array1_double', us.map((x) => x[k])));
      const [vk, vm] = [0, 1].map((k) => list(k ? 'NCollection_Array1_int' : 'NCollection_Array1_double', vs.map((x) => x[k])));
      const surface = keep(new oc.Geom_BSplineSurface(poles, weights, uk, vk, um, vm, old.UDegree(), 3, false, false));
      return r.cast(keep(new oc.BRepBuilderAPI_MakeFace(surface, 1e-6)).Face());
    } finally {
      for (const x of made) x.delete();
    }
  }

  // Tells whether a point is as high as the new flat end that a sweep gets when it runs on.
  function onTip({ end, dir, by }) {
    const start = end.center.toTuple();
    return (p) => Math.abs(dot(add(p, start, -1), dir) - by) < 1e-5;
  }

  // A sweep whose sides run straight on past these flat ends of it, each to a new flat end.
  // Null when a side cannot.
  function carriedOn(solid, ends) {
    let sides = solid.faces.filter((face) => !ends.some(({ end }) => end.isSame(face)));
    const tips = [];
    const same = (a, b) => [(t) => t, (t) => 1 - t].some((to) => [0.25, 0.5, 0.75].every((t) => dist(a.pointAt(t).toTuple(), b.pointAt(to(t)).toTuple()) < TOL));
    for (const { end, dir, by } of ends) {
      const rims = end.edges;
      sides = sides.map((face) => {
        const { edges } = face; // new ones where the other end has run on already, so they are compared by place
        const rim = rims.find((e) => edges.some((x) => same(x, e)));
        return rim ? runOn(face, rim, dir, by) : face;
      });
      if (sides.includes(null)) return null;
      const isNew = onTip({ end, dir, by });
      tips.push(r.makeFace(r.assembleWire(sides.flatMap((face) => face.edges).filter((e) => [0, 0.5, 1].every((t) => isNew(e.pointAt(t).toTuple()))))));
    }
    const longer = r.makeSolid([...sides, ...tips]);
    return sound(longer) && r.measureVolume(longer) > 0 ? longer : null;
  }

  // Where a slanted end of a sweep comes partly out of a flat wall, the joint runs over the end too, and a stub that
  // closes the gap leaves a crease across it. This lets the sides of the sweep themselves run on into the wall, so that
  // the joint lies on them alone. Null when no sweep in the list has such ends.
  function carryIn(body, list, shared, rad) {
    const pointsOf = (shape) => shape.edges.flatMap((e) => [0, 0.25, 0.5, 0.75, 1].map((t) => e.pointAt(t).toTuple()));
    // What lies outside the body, the longest piece first. Measuring their volumes takes far longer.
    const outsideOf = (solid) => solid.cut(body).solids
      .map((piece) => ({ piece, pts: pointsOf(piece) }))
      .map((p) => ({ ...p, size: dist(...p.pts.reduce((all, at) => join(all, [at, at]), NONE)) }))
      .sort((a, b) => b.size - a.size);
    const carried = list.map((solid) => {
      const ends = endsOn(solid, shared).map((end) => pastWall(end, shared, rad));
      if (!ends.length || ends.includes(null)) return null;
      // Behind a thin wall an end may come out already. That stays as it is, and is too short for the blend.
      const [, ...stubs] = outsideOf(solid);
      if (stubs.some(({ pts }) => pts.some((p) => r.measureDistanceBetween(r.makeVertex(p), body) > rad))) return null;
      const longer = carriedOn(solid, ends);
      const [front] = longer ? outsideOf(longer) : [];
      if (!front || ends.some((end) => front.pts.some(onTip(end)))) return null;
      const all = [front, ...stubs].map(({ piece }) => piece);
      return { front: front.piece, all: stubs.length ? r.makeCompound(all.map((piece) => piece.clone())) : front.piece };
    });
    if (!carried.some(Boolean)) return null;
    const joined = combine(body, list.map((solid, i) => carried[i]?.all ?? solid), 'fuse');
    return { joined, shared: sharedEdges(joined, body, list.map((solid, i) => carried[i]?.front ?? solid)) };
  }

  // How far a flat end has to go on for all of it to lie well behind the flat wall it comes out of: { end, dir, by }.
  // Null when that is not one flat wall, or when more comes out than the blend covers.
  function pastWall(end, shared, rad) {
    const dir = unit(end.normalAt().toTuple());
    const walls = shared.filter((e) => runsAlong(e, end)).flatMap((e) => e.faces.filter((face) => face.geomType === 'PLANE'))
      .map((face) => ({ at: face.center.toTuple(), out: unit(face.normalAt().toTuple()) }))
      .filter(({ out }) => dot(out, dir) < 0 && dot(out, dir) > 1e-6 - 1); // not the end itself, nor the back of a thin wall
    if (!walls.length) return null;
    const [{ at, out }] = walls;
    const level = (p) => dot(add(p, at, -1), out);
    if (walls.some((wall) => dot(wall.out, out) < 1 - 1e-6 || Math.abs(level(wall.at)) > TOL)) return null;
    const most = Math.max(...end.edges.flatMap((e) => [0, 0.25, 0.5, 0.75].map((t) => level(e.pointAt(t).toTuple()))));
    const slant = -dot(out, dir);
    return slant > 0.5 && most > 0 && most < rad ? { end, dir, by: (2 * most) / slant } : null;
  }

  // How wide a flat face is at most, across its narrower way.
  function narrowest(face) {
    const pts = face.edges.flatMap((e) => [0, 0.25, 0.5, 0.75].map((t) => e.pointAt(t).toTuple()));
    const out = unit(face.normalAt().toTuple());
    const side = unit(add(pts[1], pts[0], -1));
    const up = cross(out, side);
    const across = (deg) => {
      const way = add(side.map((v) => v * Math.cos(deg * (Math.PI / 180))), up, Math.sin(deg * (Math.PI / 180)));
      const levels = pts.map((p) => dot(p, way));
      return Math.max(...levels) - Math.min(...levels);
    };
    return Math.min(...[0, 30, 60, 90, 120, 150].map(across));
  }

  // Where a corner of a flat end just comes out through the wall, the joint runs over slivers
  // that no fillet fits on. This lets such ends go on until they lie in the body, as long as
  // that adds less than the blend itself would, and none goes on further than it is wide. Null when there is none.
  function sinkEnds(joined, body, list, shared, asked, walls) {
    const ends = list.flatMap((solid) => endsOn(solid, shared).map((face) => ({ solid, face, wide: narrowest(face) })));
    const rad = Math.min(asked, Math.max(0, ...ends.map(({ wide }) => wide)));
    const more = ends.flatMap(({ solid, face, wide }) => reachIn(face, solid, body, Math.min(rad, wide), walls));
    if (!more.length) return null;
    const filled = (1 - Math.PI / 4) * rad * rad * shared.reduce((sum, e) => sum + r.measureLength(e.edge), 0);
    // Measured on the small pieces: the volume of a whole part with smooth surfaces is not exact enough.
    if (more.reduce((sum, { out }) => sum + out, 0) > filled) return null;
    const added = more.map(({ piece }) => piece);
    const deeper = firstGood([() => allAtOnce(joined, added, 'fuse').out], (out) => fusesWell(joined, added, out)) ?? combine(joined, added, 'fuse');
    return { joined: deeper, shared: sharedEdges(deeper, body, [...list, ...added], shared) };
  }

  // Fillets each line of the joint by itself, for where they can't all take the radius asked for.
  // Once one is done the others are tried together with its radius, so that copies look alike.
  // `all` is the joint with what was left out of `shared`, which may take that smaller radius too.
  function blendApart({ joined, shared, all }, asked, num, warn) {
    const lines = linesOf(shared);
    const fit = (body, some, most) => filletToFit(body, asked, { skip: () => (e) => !some.some((x) => x.edge.isSame(e)), most }, num, warn);
    let solid = joined;
    let most = lines.length > 1 ? asked : asked / 2;
    let less = null;
    let widest = 0;
    let done = 0;
    let wrong = null;
    let failed = 0;
    for (let i = 0; i < lines.length && failed < 2; i++) { // each one that fails takes seconds
      try {
        const made = fit(solid, lines[i], most);
        ({ solid, used: most } = made);
        less = made.less ?? less;
        widest = Math.max(widest, most);
        done++;
      } catch (err) {
        wrong ??= err;
        failed++;
        continue;
      }
      const rest = lines.slice(i + 1);
      if (rest.length < 2) continue;
      try {
        const skip = (e) => !rest.flat().some((x) => x.edge.isSame(e));
        solid = blend(solid, { type: 'fillet', r: most, skip }, num, warn, true);
        done += rest.length;
        break;
      } catch {
        // one by one, then
      }
    }
    if (!done) throw wrong;
    if (done < lines.length) warn(`its joint was blended in ${done} of ${lines.length} places and left sharp in the rest: ${reason(wrong)}`);
    else if (less) warn(widest > most ? less.replace(' mm,', ' mm in places,') : less);
    if (all && less && done === lines.length && widest === most) {
      try {
        return blend(joined, { type: 'fillet', r: most, skip: (e) => !all.some((x) => x.edge.isSame(e)) }, num, () => {}, true);
      } catch {
        // without it, then
      }
    }
    return solid;
  }

  // The joint without what lies on the rim of a hollow body, on each line that also runs on its outside. There is seldom
  // room for a curve on a rim. Without it the outside and the inside are lines of their own. Only the walls outside stay
  // clear of the `spaces` in the body, and a rim is what meets those. Null when all of the joint stays.
  function besideRim(body, shared, spaces, off = undefined) {
    if (!spaces.length) return null;
    const room = shared.flatMap((e) => e.pts).reduce((all, p) => join(all, [p, p]), NONE);
    const near = body.solids.flatMap((solid) => solid.faces).filter((face) => overlap(looseBox(face), room));
    // The edges tell it, as measuring from whole curved faces is slow: a rim has one around the space, and a lid has that inside.
    const spots = (shapes) => shapes.flatMap((shape) => shape.edges).flatMap((e) => [0.25, 0.5, 0.75].map((t) => e.pointAt(t).toTuple()));
    const [onSpace, around] = [onFaces(spaces.flatMap((space) => space.faces)), spots(spaces)];
    const meets = (face) => spots([face]).some(onSpace) || around.some(onFaces([face]));
    const { true: walls = [], false: others = [] } = Object.groupBy(near, (face) => !meets(face));
    const onWall = sameIn(walls.flatMap((face) => face.edges));
    const [isOut, isRim] = [walls, others.filter((face) => face.edges.some(onWall))].map((faces) => onFaces(faces, off));
    const left = linesOf(shared, off).flatMap((line) => {
      const out = line.filter((e) => e.pts.every(isOut));
      return out.length ? line.filter((e) => out.includes(e) || !e.pts.every(isRim)) : line;
    });
    return left.length < shared.length ? left : null;
  }

  // Where the line of the joint passes a corner of the added solid by a hair, it has slivers that no fillet gets past. This
  // joins the two again with such corners made one. Null when there is no sliver, or when that does not go well.
  function withoutSlivers(joined, body, list, shared) {
    const isSliver = (e) => r.measureLength(e.edge) < NEARLY;
    if (!shared.some(isSliver)) return null;
    const { out } = allAtOnce(body, list, 'fuse', NEARLY);
    if (!sound(out) || out.solids.length !== joined.solids.length || Math.abs(volumeOf(out) - volumeOf(joined)) > volumeOf(joined) * 1e-3) return null;
    const line = r.makeCompound(shared.map((e) => e.edge.clone()));
    const again = edgeInfo(out).filter((e) => e.pts.every((p) => r.measureDistanceBetween(r.makeVertex(p), line) < NEARLY));
    return again.length && !again.some(isSliver) ? { joined: out, shared: again } : null;
  }

  // The round wall that a face is a part of: { at, dir, rad }, with `low` and `high` along `dir` from `at`, how far round it
  // goes as `turn`, whether that is all the way `round`, and whether it is the wall of a `bore`. Null for any other face.
  function roundWall(face) {
    if (face.geomType !== 'CYLINDRE') return null;
    const made = [];
    const keep = (x) => {
      made.push(x);
      return x;
    };
    try {
      const cylinder = keep(keep(new (r.getOC().BRepAdaptor_Surface)(face.wrapped, false)).Cylinder());
      const axis = keep(cylinder.Axis());
      const [at, dir] = [keep(axis.Location()), keep(axis.Direction())].map((v) => [v.X(), v.Y(), v.Z()]);
      const { uMin, uMax, vMin, vMax } = face.UVBounds;
      const spot = face.pointOnSurface(0.5, 0.5);
      const off = add(spot.toTuple(), at, -1);
      const bore = dot(face.normalAt(spot).toTuple(), add(off, dir, -dot(off, dir))) < 0;
      return { at, dir, rad: cylinder.Radius(), low: vMin, high: vMax, turn: uMax - uMin, round: uMax - uMin > 2 * Math.PI - 1e-6, bore };
    } finally {
      for (const x of made) x.delete();
    }
  }

  const sameAxis = (a, b) => size(cross(a.dir, b.dir)) < 1e-6 && size(cross(add(b.at, a.at, -1), a.dir)) < TOL;

  // Where two equally thick rods or pipes meet, the line between them runs out to nothing at both sides, and no fillet goes
  // on past there. This makes the added ones thinner by a hair, too little to see or measure, and only on the
  // round wall itself: how long they are and how wide inside stays. Null when no two are equally thick at the joint.
  function thinByHair(body, list, shared) {
    const pairs = shared.map((e) => e.faces.map(roundWall))
      .filter(([a, b]) => a && b && !a.bore && !b.bore && Math.abs(a.rad - b.rad) < HAIR / 2 && size(cross(a.dir, b.dir)) > 1e-3);
    if (!pairs.length) return null;
    const walls = [];
    const thinner = list.map((solid) => solid.faces.map(roundWall).filter((wall) => wall?.round && !wall.bore).reduce((left, wall) => {
      const pair = pairs.find((two) => two.some((x) => sameAxis(x, wall) && Math.abs(x.rad - wall.rad) < 1e-6));
      if (!pair) return left;
      walls.push(wall);
      const { at, dir, rad, low, high } = wall;
      const rod = (by, more) => r.makeCylinder(rad + by, high - low + 2 * more, add(at, dir, low - more), dir);
      // Past the ends of the wall there may be a wider part, such as a flange, and that stays as it is.
      const alone = r.measureVolume(left.cut(rod(TOL, 0))) < 1e-6;
      const more = alone ? 1 : 0;
      return left.cut(rod(1, more).cut(rod(Math.min(...pair.map((x) => x.rad)) - rad - HAIR / 2, more + 1)));
    }, solid));
    if (!walls.length) return null;
    const joined = joinTo(body, thinner);
    const lines = sharedEdges(joined, body, thinner);
    const inBore = lines.filter((e) => e.faces.map(roundWall).some((x) => x?.bore && walls.some((wall) => sameAxis(x, wall))));
    return { joined, shared: lines, inBore };
  }

  // Blends the joint of equally thick rods or pipes by all of the radius asked for, or gives null. Only at the closed foot
  // of the bore of an added pipe, where nobody sees it, the curve may be smaller: a thin wall often takes less there.
  function blendEqual(body, list, shared, asked, num, warn) {
    const on = thinByHair(body, list, shared);
    if (!on) return null;
    const all = (edges) => blend(on.joined, { type: 'fillet', r: asked, skip: (e) => !edges.some((x) => x.edge.isSame(e)) }, num, warn, true);
    try {
      return all(on.shared);
    } catch (err) {
      const seen = on.shared.filter((e) => !on.inBore.includes(e));
      if (!on.inBore.length || !seen.length) throw err;
      return blendApart({ joined: all(seen), shared: on.inBore }, asked, num, () => {});
    }
  }

  // Joins the added solids to the body with a soft hollow curve along the line where they meet.
  // `spaces` gives the spaces inside the body where it is hollow. `walls` is the body as it is, where `body` has them filled in.
  function blendInto(joined, body, list, f, num, warn, spaces = () => [], walls = body) {
    try {
      const asked = num(f.blend);
      if (asked === 0) return joined;
      const shared = sharedEdges(joined, body, list);
      if (!shared.length) {
        warn(NO_BLEND);
        return joined;
      }
      const whole = (on) => blend(on.joined, { type: 'fillet', r: asked, skip: (e) => !on.shared.some((x) => x.edge.isSame(e)) }, num, warn, true);
      let carried = null;
      try {
        if (asked > 0) carried = carryIn(body, list, shared, asked);
      } catch {
        // the ends stay where they are
      }
      let on = carried ?? { joined, shared };
      let first;
      try {
        return whole(on);
      } catch (err) {
        if (!(asked > 0)) throw err;
        first = err;
      }
      try {
        const equal = blendEqual(body, list, shared, asked, num, warn);
        if (equal) return equal;
      } catch {
        // as with any other joint, then
      }
      let tidy = null;
      try {
        if (!carried) tidy = withoutSlivers(joined, body, list, shared);
      } catch {
        // the slivers stay
      }
      const plain = tidy ?? on;
      // Without the rim of a hollow body, then, and after that with ends that go on into the wall.
      const beside = (made) => {
        try {
          const shared = besideRim(body, made.shared, spaces(), tidy ? NEARLY : undefined);
          return shared && { joined: made.joined, shared, all: tidy ? null : made.shared };
        } catch {
          return null; // all of the joint
        }
      };
      const rimless = once(() => ({ on: beside(plain) }));
      const tries = [
        () => rimless().on ?? tidy, // with its rim OpenCascade can go on for minutes once such corners are one
        () => {
          const deeper = carried || tidy ? null : sinkEnds(plain.joined, body, list, (rimless().on ?? plain).shared, asked, walls);
          return deeper && (beside(deeper) ?? deeper);
        },
      ];
      for (const next of tries) {
        try {
          const other = next();
          if (!other) continue;
          on = other;
          return whole(on);
        } catch {
          // smaller, or one place at a time
        }
      }
      try {
        return blendApart(on, asked, num, warn);
      } catch {
        throw first;
      }
    } catch (err) {
      warn(`its joint was left sharp: ${reason(err, f, 'blend')}`);
      return joined;
    }
  }

  // A body with the space of its hollow step filled in, for solids that end at the wall outside it: { filled, hollowed },
  // where `hollowed` gives a solid that was made from it its space back, or null when what closes the opening is not whole
  // any more. The faces inside follow the wall all over, so whatever is joined, cut or measured there is crossed with
  // them too, in vain and slowly. Null when the solids, or a curve of `rad` around them, come near the opening, or when
  // the walls are not made of the faces of the outside.
  function filledIn(body, { bodies }, list, rad) {
    const all = bodies();
    if (all.length !== 1) return null;
    const [{ outer, walls }] = all;
    const [lids, inner] = [leftOut(outer.faces, walls.faces), leftOut(walls.faces, outer.faces)];
    if (!lids.length || lids.length === outer.faces.length || leftOut(inner, body.faces).length) return null;
    // Only to lose no time, as hollowed() tells for sure. The loose box of a curved end is far larger than its edges.
    const near = list.flatMap((solid) => solid.edges).map(looseBox).map((box) => box.map((p, i) => p.map((v) => v + (i ? rad : -rad))));
    if (lids.map(looseBox).some((lid) => near.some((box) => overlap(lid, box)))) return null;
    const space = volumeOf(outer) - volumeOf(walls);
    const swapped = (solid, out, into) => {
      const { faces } = solid;
      return leftOut(out, faces).length ? null : sewn(() => [...leftOut(faces, out), ...into], volumeOf(solid) + (into === lids ? space : -space));
    };
    const filled = body === walls ? outer : swapped(body, inner, lids);
    return filled && { filled, hollowed: (solid) => swapped(solid, lids, inner) };
  }

  // Joins solids that end at the wall of a hollow step, and blends the joint, while the space inside is filled in. Null
  // when that does not work out.
  function blendOutside(body, list, f, num, warn, named) {
    try {
      const rad = num(f.blend);
      const plug = rad > 0 && body.solids.length === 1 && filledIn(body, named.solid, list, rad);
      if (!plug) return null;
      const said = [];
      const joined = allAtOnce(plug.filled, list, 'fuse').out;
      // One sound solid that still has a whole face of each, such as the far end of a spout, lost none of them. That is quick to tell.
      const hasAll = joined.solids.length === 1 && list.every((s) => leftOut(s.faces, joined.faces).length < s.faces.length);
      if (!(hasAll && fusesWell(plug.filled, list, joined)) && !joinsWell(plug.filled, list, joined)) return null;
      const out = plug.hollowed(blendInto(joined, plug.filled, list, f, num, (text) => said.push(text), undefined, body));
      if (out) said.forEach((text) => warn(text));
      return out;
    } catch {
      return null;
    }
  }

  // What a step makes by itself, from `make`, or the very same shapes as the last time with the same key. `said` are the
  // warnings that came with them, and `box` is the one around the body, or what else they look at of it, when they were made to fit that, and otherwise null.
  function ownOf(key, box, warn, make) {
    const old = owns.get(key);
    if (old && (!old.box || old.box === JSON.stringify(box() ?? null))) {
      for (const text of old.said) warn(text);
      return old.made;
    }
    const own = { made: null, said: [], box: null };
    const seen = () => {
      own.box = JSON.stringify(box() ?? null); // there may be no body yet
      return box();
    };
    own.made = make(seen, (text) => {
      own.said.push(text);
      warn(text);
    });
    owns.set(key, own);
    return own.made;
  }

  // A hollow sweep of round sections that is open along its length, made at once from the halves of its sections that
  // stay: their flat side opens like that of any other sweep. That is far quicker than cutting the other half off a
  // whole one. Null for any other step, and where it does not come out just as asked.
  function thinHalf(f, num, box, warn) {
    if (f.type !== 'sweep' || !isGiven(f.hollow) || !takes(f, 'hollow', () => {})) return null;
    if (isGiven(f.round?.edges) && f.round.edges !== 'all') return null; // the half has other edges to pick from
    try {
      if (!f.sections.every(({ shape }) => isRound(drawShape(shape, num)))) return null;
      const pts = sweepPath(f, num);
      const curve = sweepCurve(pts);
      const ends = comesBack(pts) ? [] : [0, 1].map((k) => unit(curve.tangentAt(k).toTuple()).map((v) => (k ? v : -v)));
      const sides = [f.hollow.open ?? '+Z'].flat().map((side) => axisOf(side));
      // With an open end as well OpenCascade's shell does it, which leaves a more even wall.
      if (new Set(sides.map(nameOf)).size !== 1 || ends.some((out) => dot(out, sides[0].dir) > 0.7)) return null;
      const half = { ...f, [HALF_ON]: { side: sides[0] } };
      const said = [];
      const sharp = tools(half, num, box, (text) => said.push(text));
      const amiss = () => { throw new Error('the whole sweep may do better'); };
      const thinned = thin(soften(sharp, half, num, amiss), sharp, half, num, amiss, box);
      said.forEach((text) => warn(text));
      return { sharp, thinned };
    } catch {
      return null;
    }
  }

  // The solids of a step where they go, and what the checks need to know of them. `earlier` has the steps of the
  // group so far when these solids have to stay out of the space inside one of them, and is null otherwise.
  function placedSolids(f, num, box, warn, source, body, earlier) {
    const half = thinHalf(f, num, box, warn);
    const sharp = half?.sharp ?? (f.type === 'pocket' ? grown(source, f, num) : isGroove(f) ? grooves(f, num, body, warn) : tools(f, num, box, warn));
    const thinned = half?.thinned ?? thin(soften(sharp, f, num, warn), sharp, f, num, warn, box);
    const walls = thinned.map(({ made }) => made);
    const whole = thinned.map((s) => s.whole);
    const placed = place(walls, f, num);
    const list = earlier ? keptOutside(placed, f, num, warn, earlier) : placed;
    const anyHollow = walls.some((s, i) => s !== whole[i]);
    if (f.type === 'thread' && !isGroove(f) && walls.every((s, i) => s === sharp[i])) noteRidges(list, f, num);
    const coil = f.type === 'spring';
    const added = coil && (f.op ?? 'add') === 'add';
    return {
      list,
      more: {
        solids: coil ? once(() => place(sleeves(f, num), f, num)) : () => list,
        bodies: anyHollow ? once(() => hollowBodies(thinned, f, num)) : null,
        core: added ? once(() => place(sleeves(f, num, true), f, num)) : null,
        threads: added ? once(() => place(threads(f, num), f, num)) : null,
      },
    };
  }

  // The steps that gave the body its shape, with those of a copied group in place of the copy. Those that failed don't count.
  const shapingSteps = (chain) => bodySteps(chain).filter((e) => e.solid)
    .flatMap(({ f, tools: list }) => (f.type === 'copy' ? shapingSteps(copiedFrom.get(list[0])?.source.chain ?? []) : [f]));

  // Gives the new body. A spring that adds material goes to `keepSprings` instead:
  // fused in, its long round wire would be meshed as finely as the rest every time.
  // `keepCopies` gets what findMisses() needs of a cut, as only a warning comes of that.
  // `source` is what a copy or a pocket is made from, with the `chain` of its steps. With `wait`, a plain add or cut gives its
  // solids to that, to go in together with other steps, and `body` is the one before all of those.
  // `key` holds the step, the sizes it uses and the steps of its source.
  function step(body, f, key, num, warn, keepTool, keepSprings, keepCopies, earlier, source, wait) {
    const blends = takesBlend(f, warn);
    const staysOut = takesWhenAdding(f, 'outside', warn);
    if (f.type === 'copy') return copyGroup(body, f, key, num, source, keepTool, keepSprings);
    const refused = body && refusedAfter(f, shapingSteps(earlier));
    if (refused) throw new Error(refused);
    if (f.type === 'fillet' || f.type === 'chamfer') {
      if (!body) throw new Error('there is no solid yet');
      return blend(body, f, num, warn);
    }
    if (f.type === 'shell') {
      if (!body) throw new Error('there is no solid yet');
      return shell(body, f, num, warn, earlier);
    }
    const op = isCut(f) ? 'cut' : (f.op ?? 'add');
    if (!body && op !== 'add') throw new Error('there is no solid to cut yet');
    const isText = f.type === 'extrude' && !wraps(f) && textsIn(f.shape).length > 0;
    // Slow, and few steps need it. A text only looks at which side it is on, and gets it from the faces, which is quicker.
    const box = once(() => body && (isText && !boxes.has(body) ? boxOfFaces(eachOf(body, 'face'), [0, 1, 2]) : boxOf(body)));
    if (f.type === 'extrude' && f.within && !trimmedWithin(f)) warn('"within" was left out: it only works when adding an extrude');
    const make = (seen, say) => placedSolids(f, num, seen, say, source, body, staysOut ? earlier : null);
    // A groove hangs on the walls it is cut into, and not just on the box around them.
    const own = isGroove(f) ? make(box, warn) : ownOf(key, wraps(f) ? once(() => (body ? roundsOf(body) : undefined)) : box, warn, make);
    let { list } = own;
    if (isText) for (const solid of list) straightTexts.add(solid);
    keepTool(list, own.more);
    if (op === 'add' && f.type === 'spring') {
      keepSprings(list);
      return body;
    }
    if (op === 'add') {
      if (wait) return wait(list);
      if (!body && blends) warn(NO_BLEND);
      if (!body) return joinEach(list);
      // Next to a curved wall replicad's own fuse is slow, as it works everything out twice.
      const quickly = () => firstGood([() => allAtOnce(body, list, 'fuse').out], (out) => joinsWell(body, list, out));
      const soft = blends && endAtWall.has(list) && blendOutside(body, list, f, num, warn, earlier.find((e) => e.f.id === f.outside));
      if (soft) return soft;
      const joined = (staysOut && quickly()) || joinTo(body, list);
      return blends ? blendInto(joined, body, list, f, num, warn, () => spacesIn(earlier)) : joined;
    }
    if (op === 'intersect') {
      const shared = list.reduce((a, t) => a.intersect(t), body);
      if (volumeOf(shared) < 1e-6) throw new Error('it leaves nothing: it does not overlap the part');
      return shared;
    }
    if (op !== 'cut') throw new Error(`unknown op "${op}"`);
    // The bit by which a hole starts early does not count, see pointsAway().
    if (wait) return wait(list, f.type === 'hole' ? () => place(tools(f, num, box, () => {}, 0), f, num) : undefined);
    const before = volumeOf(body);
    const [ring, turns] = [ringOf(f, num), copyTurnsOf(f, num)];
    let out = combine(body, list, 'cut', ring, turns);
    const removed = Math.abs(before - volumeOf(out));
    if (removed < Math.max(before * 1e-7, 1e-6)) {
      if (f.type === 'hole') {
        // Drilled from a point off the part: start it on the outer face instead.
        const ax = axisOf(f.axis, '-Z');
        const k = 'XYZ'.indexOf(ax.letter);
        const level = box()[ax.sign > 0 ? 0 : 1][k];
        const at = points(f.at, num).map((p) => p.map((v, i) => (i === k ? level : v)));
        list = place(tools({ ...f, at }, num, box), { ...f, at }, num);
        keepTool(list, { solids: () => list });
        out = combine(body, list, 'cut', ring, turns);
        if (Math.abs(before - volumeOf(out)) > 1e-6) {
          warn(`its start point missed the part, so it was moved to ${ax.letter.toLowerCase()} = ${+level.toFixed(2)}`);
          keepCopies(body, box, list);
          return out;
        }
      }
      throw new Error(NOTHING);
    }
    if (f.type === 'hole' && pointsAway(body, box, f, num, removed, list.length)) {
      const ax = axisOf(f.axis, '-Z');
      const turned = { ...f, axis: `${ax.sign > 0 ? '-' : '+'}${ax.letter}` };
      list = place(tools(turned, num, box), turned, num);
      out = combine(body, list, 'cut', ring, turns);
      if (before - volumeOf(out) < removed * 2) throw new Error(NOTHING);
      keepTool(list, { solids: () => list });
      warn('it pointed away from the part, so it was turned round');
    }
    if (volumeOf(out) < 1e-6) throw new Error('it removes the whole part');
    if (f.type === 'pocket') return withoutCores(body, out, list);
    keepCopies(body, box, list);
    return out;
  }

  // ---------- joints ----------

  // How far each group is turned or slid: group -> { stand, rows, shift, move }. A point p
  // ends up at rows * p + shift, `move` gives a moved copy of a shape, and `stand` tells
  // one place from another. `by` lists the joints that move it, a hinge with { about, dir, deg }, also
  // when it moves along its axis as it turns. A group moves on its own joint first, and then with the group
  // that carries it, and so on up. `joints` tells where each joint itself then is:
  // group -> { type, dir, at, now }, `dir` being the way it opens and `at` null for a slide. A fixed one has no place
  // or turn of its own, and its group just goes along.
  function turns(part, num, problems) {
    const out = new Map();
    const joints = new Map();
    for (const j of part.joints ?? []) {
      if (isFixed(j)) continue;
      const fault = j.ends && limitFault(j, scopeOf(part));
      if (fault) problems.push({ id: j.id, level: 'error', text: `it ${fault}` });
      try {
        const now = Math.min(Math.max(num(j.now), num(j.min)), num(j.max));
        const dir = Array.isArray(j.axis) ? jointAxis(j.axis, scopeOf(part)) : axisOf(j.axis).dir;
        const way = Math.abs(num(j.min)) > Math.abs(num(j.max)) ? -1 : 1; // some open towards their lower end
        const placed = { type: j.type ?? 'hinge', dir: dir.map((v) => v * way), at: null, now: now * way };
        if (j.type === 'slide') {
          joints.set(j.group, placed);
          if (!now) continue;
          const shift = dir.map((v) => v * now);
          out.set(j.group, { stand: JSON.stringify([shift]), rows: Object.values(AXES), shift, move: (s) => s.clone().translate(shift) });
          continue;
        }
        const [about] = points(j.at, num); // also when closed, so that a mistake in it is reported
        const rise = num(j.rise ?? 0);
        joints.set(j.group, { ...placed, at: about });
        if (!now) continue;
        const [sin, cos] = [Math.sin(now * Math.PI / 180), Math.cos(now * Math.PI / 180)];
        const spun = Object.values(AXES).map((v) => add(add(v.map((x) => x * cos), cross(dir, v), sin), dir, dot(dir, v) * (1 - cos)));
        const rows = [0, 1, 2].map((k) => spun.map((v) => v[k]));
        const along = dir.map((v) => (v * rise * now) / 360);
        const shift = about.map((v, k) => v - dot(rows[k], about) + along[k]);
        out.set(j.group, { stand: JSON.stringify([now, about, dir, ...(rise ? [rise] : [])]), rows, shift, about, dir, deg: now, move: (s) => (rise ? s.clone().rotate(now, about, dir).translate(along) : s.clone().rotate(now, about, dir)) });
      } catch (err) {
        problems.push({ id: j.id, level: 'error', text: reason(err) });
      }
    }
    const carriers = new Map((part.joints ?? []).map((j) => [j.group, j.on]));
    const carried = new Map();
    for (const group of carriers.keys()) {
      const chain = new Set(); // stops at a group it has met, so a circle does no harm
      for (let g = group; g && !chain.has(g); g = carriers.get(g)) chain.add(g);
      const moves = [...chain].flatMap((g) => out.get(g) ?? []);
      if (!moves.length) continue;
      const turn = { ...moves.reduce(thenTurn), by: moves };
      carried.set(group, turn);
      // Its own movement leaves a joint where it is, so this is what the carriers do to it.
      const joint = joints.get(group);
      if (!joint) continue;
      joint.dir = turn.rows.map((row) => dot(row, joint.dir));
      joint.at &&= turn.rows.map((row, k) => dot(row, joint.at) + turn.shift[k]);
    }
    return { turn: carried, joints };
  }

  // Two turns in one: the first, and then the second.
  function thenTurn(a, b) {
    return {
      stand: a.stand + b.stand,
      rows: b.rows.map((row) => [0, 1, 2].map((k) => dot(row, a.rows.map((r) => r[k])))),
      shift: b.rows.map((row, k) => dot(row, a.shift) + b.shift[k]),
      move: (s) => b.move(a.move(s)),
    };
  }

  // ---------- outer box ----------

  const join = (a, b) => [a[0].map((v, k) => Math.min(v, b[0][k])), a[1].map((v, k) => Math.max(v, b[1][k]))];
  const meet = (a, b) => [a[0].map((v, k) => Math.max(v, b[0][k])), a[1].map((v, k) => Math.min(v, b[1][k]))];
  const holds = (a, b) => [0, 1, 2].every((k) => a[0][k] <= b[0][k] && b[1][k] <= a[1][k]);

  // A box that is quick to find and never too small, but may be too large.
  function looseBox(s) {
    const box = new r.BoundingBox();
    s.oc.BRepBndLib.Add(s.wrapped, box.wrapped, false);
    return box.bounds;
  }

  const NONE = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];

  // What the box around a group is made from, before its joint moves it. Needs the mesh.
  function restBoxes(made, margin) {
    return made.rest ??= {
      solid: made.solid && (made.held.rest ??= boxOfFaces(outerFaces(made.solid, made.mesh, Object.values(AXES), margin), [0, 1, 2])),
      springs: made.springs.map((s) => ({ loose: looseBox(s), exact: () => boxOf(s) })),
    };
  }

  // The same where the joint puts it, kept until it moves again.
  function movedBoxes(made, turn, margin) {
    const rest = restBoxes(made, margin);
    if (!turn) return rest;
    if (made.moved?.stand !== turn.stand) {
      const { held: place } = made;
      if (made.solid && place.moved?.stand !== turn.stand) place.moved = { stand: turn.stand, box: movedBox(made, turn, margin) };
      made.moved = {
        stand: turn.stand,
        solid: made.solid && place.moved.box,
        springs: made.springs.map((s) => {
          const there = once(() => turn.move(s));
          return { loose: looseBox(there()), exact: once(() => there().boundingBox.bounds) };
        }),
      };
    }
    return made.moved;
  }

  // The exact box of a turned body. Along a direction that was an axis before the turn too, its
  // own box tells. For the others only the faces that may reach furthest are measured: the
  // mesh tells which, as it is never further than `margin` from the body.
  function movedBox({ rest, solid, mesh }, turn, margin) {
    const straight = turn.rows.map((row) => row.filter((v) => Math.abs(v) > 1e-12).length === 1);
    const ends = turn.rows.map((row, k) => rest.solid.map((p) => dot(row, p) + turn.shift[k]).sort((a, b) => a - b));
    if (!straight.every(Boolean)) {
      const askew = [0, 1, 2].filter((k) => !straight[k]);
      const box = boxOfFaces(outerFaces(solid, mesh, askew.map((k) => turn.rows[k]), margin), askew, turn.move);
      straight.forEach((is, k) => { if (!is) ends[k] = [box[0][k], box[1][k]]; });
    }
    return [0, 1].map((side) => ends.map((e) => e[side]));
  }

  // The faces of a body that may be the outermost along one of these directions, or the
  // whole body when its mesh does not show them all.
  function outerFaces(solid, mesh, directions, margin) {
    const [shown] = mesh.body;
    const { vertices, triangles, faceGroups } = shown;
    const spans = shown.spans ??= faceGroups.map(({ start, count }) => {
      const corners = triangles.slice(start, start + count);
      return corners.reduce(([lo, hi], i) => [Math.min(lo, i), Math.max(hi, i)], [Infinity, -Infinity]);
    });
    const outer = new Set();
    for (const [a, b, c] of directions) {
      const reach = spans.map(([from, to]) => {
        let [lo, hi] = [Infinity, -Infinity];
        for (let i = from * 3; i <= to * 3; i += 3) {
          const v = a * vertices[i] + b * vertices[i + 1] + c * vertices[i + 2];
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
        return [lo, hi];
      });
      const [lo, hi] = reach.reduce((all, one) => [Math.min(all[0], one[0]), Math.max(all[1], one[1])], [Infinity, -Infinity]);
      reach.forEach((one, i) => { if (one[0] < lo + margin || one[1] > hi - margin) outer.add(faceGroups[i].faceId); });
    }
    const found = mesh.faces.filter((face) => outer.has(face.hashCode));
    return faceGroups.length === mesh.faces.length && found.length >= outer.size ? found : [solid];
  }

  // The whole ring that a rounded corner is a piece of, worked out from points on it. `x`, `y` and `z`
  // are its own axes, and `spans` how far round it the corner goes, along the ring and around the tube.
  function ringAround(face) {
    const surface = new face.oc.BRepAdaptor_Surface(face.wrapped, true);
    const at = (u, v) => {
      const p = surface.Value(u, v);
      const out = [p.X(), p.Y(), p.Z()];
      p.delete();
      return out;
    };
    const [outer, across, side, inner, top] = [at(0, 0), at(Math.PI, 0), at(Math.PI / 2, 0), at(0, Math.PI), at(0, Math.PI / 2)];
    const spans = [[surface.FirstUParameter(), surface.LastUParameter()], [surface.FirstVParameter(), surface.LastVParameter()]];
    surface.delete();
    const center = between(outer, across);
    const [x, y, z] = [add(outer, center, -1), add(side, center, -1), add(top, between(outer, inner), -1)].map(unit);
    return { center, x, y, z, ring: dist(between(outer, inner), center), tube: dist(outer, inner) / 2, spans };
  }

  // The box around that whole ring. Along a flat side it ends where the side is, and the quick box goes past.
  function ringBox(face) {
    const { center, z, ring, tube } = ringAround(face);
    const reach = z.map((v) => ring * Math.sqrt(Math.max(0, 1 - v * v)) + tube);
    return [add(center, reach, -1), add(center, reach)];
  }

  // Whether a rounded corner reaches furthest along these axes at its edges. A ring bulges out only
  // where it is furthest as a whole, so it does unless one of those places lies on the corner.
  function endsAtEdges(face, along) {
    const { x, y, z, ring, tube, spans } = ringAround(face);
    if (ring < tube + TOL) return false;
    const within = (angle, [from, to]) => (angle - from + 1e-6) - Math.floor((angle - from + 1e-6) / (2 * Math.PI)) * 2 * Math.PI < to - from + 2e-6;
    return !along.some((k) => [1, -1].some((sign) => {
      const [a, b, c] = [x[k], y[k], z[k]].map((v) => v * sign);
      const out = Math.hypot(a, b);
      // Straight along its axis it is a whole circle that is furthest, which cannot lie on a piece without meeting an edge.
      return out > 1e-6 && within(Math.atan2(b, a), spans[0]) && within(Math.atan2(c, out), spans[1]);
    }));
  }

  // The exact box of a face, along the axes `along`. That of a rounded one is slow to find, and that of its edges is not.
  function faceBox(face, along) {
    if (face.geomType !== 'TORUS' || !endsAtEdges(face, along)) return boxOf(face);
    return face.edges.map((edge) => edge.boundingBox.bounds).reduce(join);
  }

  // The box around a free surface with a few long rows of poles, such as the rounding along a curved
  // edge. Each point of it lies between the curves that the rows give, and those are quick to
  // measure. Null where the rows are many.
  function rowsBox(face) {
    const { oc } = face;
    const used = [];
    const keep = (x) => (used.push(x), x);
    try {
      const surface = keep(new oc.Geom_BSplineSurface(keep(keep(new oc.BRepAdaptor_Surface(face.wrapped, false)).BSpline())));
      if (Math.min(surface.NbUPoles(), surface.NbVPoles()) > 4 || surface.IsUPeriodic() || surface.IsVPeriodic()) return null;
      const { uMin, uMax, vMin, vMax } = face.UVBounds;
      const [us, vs] = [surface.NbUKnots(), surface.NbVKnots()];
      surface.Segment(Math.max(uMin, surface.UKnot(1)), Math.min(uMax, surface.UKnot(us)), Math.max(vMin, surface.VKnot(1)), Math.min(vMax, surface.VKnot(vs)));
      if (surface.NbUPoles() > surface.NbVPoles()) surface.ExchangeUV();
      const rows = surface.NbUPoles();
      const n = surface.NbVPoles();
      const [knots, times] = [keep(surface.VKnots()), keep(surface.VMultiplicities())];
      return Array.from({ length: rows }, (_, i) => i + 1).reduce((all, i) => {
        const [poles, weights] = [keep(new oc.NCollection_Array1_gp_Pnt(1, n)), keep(new oc.NCollection_Array1_double(1, n))];
        for (let j = 1; j <= n; j++) {
          const p = surface.Pole(i, j);
          poles.SetValue(j, p);
          p.delete();
          weights.SetValue(j, surface.Weight(i, j));
        }
        const row = edgeAlong(new oc.Geom_BSplineCurve(poles, weights, knots, times, surface.VDegree(), false));
        return join(all, row.boundingBox.bounds);
      }, NONE);
    } finally {
      used.forEach((x) => x.delete());
    }
  }

  // The loose box, drawn closer for a face whose own sticks out so far that it would be measured
  // each time: a rounded corner or the rounding along a curved edge.
  function quickBox(s) {
    const loose = looseBox(s);
    const { geomType } = s;
    if (geomType === 'TORUS') return meet(loose, ringBox(s));
    return geomType === 'BSPLINE_SURFACE' ? meet(loose, rowsBox(s) ?? loose) : loose;
  }

  // The loose box of a wall of a pocket, drawn closer along each axis that no part of it lies square to: there it is
  // furthest at its edges. Its own box follows the whole piece, past where the pocket opens.
  function wallBox(face) {
    const loose = looseBox(face);
    if (face.geomType !== 'OFFSET_SURFACE') return loose;
    const { normals } = face.mesh({ tolerance: dist(...loose) / 50, angularTolerance: 0.3 });
    r.getOC().BRepTools.Clean(face.wrapped, false); // as in trianglesOf()
    const upright = [0, 1, 2].map((k) => normals.length > 0 && normals.every((v, i) => i % 3 !== k || Math.abs(v) < 0.7));
    if (!upright.some(Boolean)) return loose;
    const edges = face.edges.map((edge) => edge.boundingBox.bounds).reduce(join);
    return loose.map((p, side) => p.map((v, k) => (upright[k] ? edges[side][k] : v)));
  }

  // The exact box around faces, along the axes `along`. Simple faces go first: they take no
  // time, and a slow rounded one often only touches the plane that one of them lies in.
  function boxOfFaces(faces, along, move = (s) => s) {
    const simple = (face) => ['PLANE', 'CYLINDRE', 'CONE'].includes(face.geomType);
    return [...faces].sort((a, b) => simple(b) - simple(a)).reduce((box, face) => {
      const there = move(face);
      const inside = (quick) => along.every((k) => box[0][k] < quick[0][k] + 1e-6 && quick[1][k] - 1e-6 < box[1][k]);
      return inside(looseBox(there)) || inside(quickBox(there)) || inside(wallBox(there)) ? box : join(box, faceBox(there, along));
    }, NONE);
  }

  // The box around everything. A spring is the slowest to measure, so that is only
  // done when it may reach out of the bodies.
  function boxAround(boxes) {
    const solid = boxes.reduce((box, b) => (b.solid ? join(box, b.solid) : box), NONE);
    return boxes.flatMap((b) => b.springs).reduce((box, s) => (holds(box, s.loose) ? box : join(box, s.exact())), solid);
  }

  // ---------- springs between two pieces ----------

  // Notes what it takes to draw these springs at another length or with other turns. `frame` gives three lines of 1 mm along
  // X, Y and Z from the start of the spring, placed as the spring is: they tell how it was turned or mirrored.
  function linkSprings(springs, f, num) {
    const [d, wire, h, turns] = [f.d, f.wire, f.h, f.turns].map(num);
    const legs = isGiven(f.legs) ? f.legs.map(num) : undefined;
    const angle = isGiven(f.angle) ? num(f.angle) : undefined;
    const frames = once(() => copies(points(f.at, num).map((p) => r.makeCompound(Object.values(AXES).map((v) => r.makeLine(p, add(p, v))))), f, num));
    springs.forEach((s, i) => links.set(s, { id: f.id, to: f.to, dir: axisOf(f.axis).dir, h, spring: { d, wire, turns, legs, angle }, frame: once(() => frames()[i]) }));
  }

  // Why the "to" of a spring does nothing, or null.
  function wrongEnd(f, features) {
    if (f.type !== 'spring' || f.to == null) return null;
    const why = (f.op ?? 'add') !== 'add' ? 'it only works when adding a spring'
      : typeof f.to !== 'string' ? 'it must be the name of a group'
        : f.to === (f.group ?? '') ? 'it names the group of the spring itself, and must name the other piece'
          : !features.some((x) => (x.group ?? '') === f.to) ? `there is no group "${f.to}"` : null;
    return why && `"to" was left out, so the spring keeps its length: ${why}`;
  }

  // A copy of a shape, turned about the origin by `rows`, which may also mirror, and then shifted.
  function moveShape(shape, rows, shift) {
    const flips = dot(rows[0], cross(rows[1], rows[2])) < 0;
    const m = flips ? rows.map(([x, y, z]) => [-x, y, z]) : rows;
    const about = [m[2][1] - m[1][2], m[0][2] - m[2][0], m[1][0] - m[0][1]];
    const deg = Math.atan2(size(about), m[0][0] + m[1][1] + m[2][2] - 1) * 180 / Math.PI;
    let out = flips ? mirrored(shape, 'X') : shape.clone();
    if (deg > 1e-9) {
      // At half a turn `about` is nothing, and the turn itself holds the axis.
      const sums = m.map((row, i) => row.map((v, k) => v + (i === k ? 1 : 0)));
      const axis = size(about) > 1e-6 ? about : sums.reduce((a, b) => (size(b) > size(a) ? b : a));
      out = out.rotate(deg, [0, 0, 0], unit(axis));
    }
    return out.translate(shift);
  }

  const putPoint = (t, p) => (t ? t.rows.map((row, k) => dot(row, p) + t.shift[k]) : p);

  // Where a linked spring starts and ends in the closed pose, and how it was turned or mirrored, as rows.
  function placeOf(link) {
    const lines = link.frame().edges;
    const start = lines[0].startPoint.toTuple();
    const sides = lines.map((e) => add(e.endPoint.toTuple(), start, -1));
    const placed = [0, 1, 2].map((k) => sides.map((v) => v[k]));
    return { start, end: add(start, placed.map((row) => dot(row, link.dir)), link.h), placed };
  }

  // A coil of this length along `dir`, turned by `rows` and with its start at `from`: { mesh, box, solid }.
  function drawnCoil(coil, dir, long, rows, from) {
    const mesh = once(() => turnedCoil(coil, dir, long, rows, from));
    return {
      mesh,
      box: once(() => {
        const box = [[...NONE[0]], [...NONE[1]]];
        mesh().vertices.forEach((v, i) => {
          box[0][i % 3] = Math.min(box[0][i % 3], v);
          box[1][i % 3] = Math.max(box[1][i % 3], v);
        });
        return box;
      }),
      solid: once(() => moveShape(springSolid({ ...coil, h: long }, [0, 0, 0], dir, (v) => v), rows, from)),
    };
  }

  // Where each leg of a spring touches a body in the closed pose, or null: { slice, off }. `slice` counts from the
  // tip of the leg to the first bit that touches, and `off` is how far the middle of the wire is from the body there.
  function legsOn(spring, body) {
    if (!reached.has(spring)) {
      const link = links.get(spring);
      const { start, placed } = placeOf(link);
      const { wire } = link.spring;
      const legs = springLine({ ...link.spring, h: link.h }, [0, 0, 0], link.dir, (v) => v).legs.map(({ from, way, long }) => {
        const [root, out] = [add(start, placed.map((row) => dot(row, from))), placed.map((row) => dot(row, way))];
        const rod = (a, b) => {
          const shape = r.makeCylinder(wire / 2, b - a, add(root, out, a), out);
          return { shape, box: looseBox(shape), middle: once(() => r.makeLine(add(root, out, a), add(root, out, b))) };
        };
        return { whole: rod(0, long), slices: once(() => Array.from({ length: SLICES }, (_, i) => rod(long * (1 - (i + 1) / SLICES), long * (1 - i / SLICES)))) };
      });
      reached.set(spring, { legs, bodies: new WeakMap() });
    }
    const { legs, bodies } = reached.get(spring);
    if (!bodies.has(body)) {
      const solids = body.solids.map((solid) => ({ solid, box: looseBox(solid) }));
      const touched = (rod) => solids.filter(({ solid, box }) => overlap(box, rod.box) && r.measureDistanceBetween(solid, rod.shape) < TOL);
      bodies.set(body, legs.map(({ whole, slices }) => {
        if (!touched(whole).length) return null;
        for (const [slice, rod] of slices().entries()) {
          const held = touched(rod);
          if (held.length) return { slice, off: Math.min(...held.map(({ solid }) => r.measureDistanceBetween(solid, rod.middle()))) };
        }
        return null;
      }));
    }
    return bodies.get(body);
  }

  // The two groups that the legs of a spring rest on, the one of its first leg first, or null when that is one
  // group or none. What a leg touches nearest its tip counts, as near the coil both pieces of a hinge are close.
  function heldByLegs(spring, groups) {
    const all = [...groups].flatMap(([group, { body }]) => (body ? [{ group, legs: legsOn(spring, body) }] : []));
    const [first, last] = [0, 1].map((end) => {
      const near = all.flatMap(({ group, legs }) => (legs[end] ? [{ group, ...legs[end] }] : []));
      return near.filter((x) => near.every((y) => x.slice <= y.slice));
    });
    const pairs = first.flatMap((a) => last.filter((b) => b.group !== a.group).map((b) => ({ groups: [a.group, b.group], off: a.off + b.off })));
    return pairs.length ? pairs.reduce((a, b) => (b.off < a.off ? b : a)).groups : null;
  }

  // A spring whose legs rest on two pieces that a hinge along its axis has turned apart, as stretched() gives it:
  // its first leg goes along with its piece, and the turns change by what the other piece turned from there.
  // Null when the legs do not follow a hinge, or cannot.
  function opened(spring, groups, turn) {
    const link = links.get(spring);
    if (!link?.spring.legs) return null;
    const { dir, h, spring: { d, wire, legs } } = link;
    const { start, placed } = placeOf(link);
    const way = unit(placed.map((row) => dot(row, dir)));
    const onAxis = ({ about, dir: line }) => about && size(cross(line, way)) < TOL && size(cross(add(about, start, -1), way)) < wire / 4;
    if (![...turn.values()].some(({ by }) => by.some(onAxis))) return null; // so most springs are not measured
    const held = heldByLegs(spring, groups);
    if (!held) return null;
    const [near, far] = held.map((group) => turn.get(group));
    // A joint that carries both pieces does not turn one from the other.
    const [mine, other] = [[near, far], [far, near]].map(([a, b]) => (a?.by ?? []).filter((m) => !b?.by.includes(m)));
    if (!mine.length && !other.length) return null;
    if (![...mine, ...other].every(onAxis)) return null;
    const turned = (moves) => moves.reduce((sum, m) => sum + m.deg * Math.sign(dot(m.dir, way)), 0);
    const turns = turnsOf(link.spring) + handOf(placed) * (turned(other) - turned(mine)) / 360;
    if (turns < 0.01 || turns > 60) return null; // the kernel winds no such spring
    const coil = { d, wire, turns, legs };
    const long = Math.max(h, shortestCoil(coil) * (1 + 1e-9)); // wound tighter, a closed coil grows by a bit of its wire
    return { id: link.id, close: 0, ...drawnCoil(coil, dir, long, near ? timesRows(near.rows, placed) : placed, putPoint(near, start)) };
  }

  // Whether a spring hangs between its own group and another one of these. A wrong name is reported, and changes nothing.
  const hangs = (spring, group, known) => known.has(links.get(spring)?.to) && links.get(spring).to !== group;

  // What it takes to draw a spring between two pieces anew: { near, far, from, to, coil, dir, rows }. `near` and `far` are
  // the groups its ends `from` and `to` go along with, and `coil`, `dir` and `rows` are what stretchCoil() takes. All
  // of it is as `turn` has put the pieces, or else with every joint at 0.
  function hung(spring, group, turn = new Map()) {
    const link = links.get(spring);
    const { start, end, placed } = placeOf(link);
    const own = turn.get(group);
    return { near: group, far: link.to, from: putPoint(own, start), to: putPoint(turn.get(link.to), end), coil: link.spring, dir: link.dir, rows: own ? timesRows(own.rows, placed) : placed };
  }

  // A spring whose two pieces have moved apart, each end with its own: { id, to, close, mesh, box, solid }.
  // `close` is how much too near its ends are, `mesh` and `solid` make it where it stands. Gives
  // null for a spring that moves as one with its piece.
  function stretched(spring, group, turn) {
    const link = links.get(spring);
    const [near, far] = [turn.get(group), turn.get(link.to)];
    if (near?.stand === far?.stand) return null;
    const { from, to, coil, dir, rows: placed } = hung(spring, group, turn);
    const { rows, long, least, close } = stretchCoil(coil, dir, placed, from, to);
    return { id: link.id, to: link.to, least, close, ...drawnCoil(coil, dir, long, rows, from) };
  }

  // The stretched and opened ones among all springs, with one warning for each step that is pressed too short.
  function stretchSprings(groups, features, turn, problems) {
    const known = new Set(features.map((f) => f.group ?? '')); // a wrong name is reported, and changes nothing
    const out = new Map();
    for (const [group, { springs }] of groups) {
      for (const s of springs) {
        const now = opened(s, groups, turn) ?? (known.has(links.get(s)?.to) ? stretched(s, group, turn) : null);
        if (now) out.set(s, now);
      }
    }
    const tight = new Map();
    for (const s of out.values()) if (s.close > TOL && !(tight.get(s.id)?.close >= s.close)) tight.set(s.id, s);
    for (const { id, to, least, close } of tight.values()) {
      problems.push({ id, level: 'warning', text: `it cannot get shorter than ${+least.toFixed(2)} mm, where its turns touch, and ${to ? `"${to}"` : 'the fixed body'} comes ${+close.toFixed(2)} mm too close for that: it is drawn at that length` });
    }
    return out;
  }

  // ---------- springs ----------

  // How far a coil may reach out of its sleeve, as its surface is only close to the true one.
  const SLACK = 0.01;

  // Whether a spring touches a solid. A coil is slow to measure, so its sleeve rules out what is not near it.
  function touches(spring, { box, faces, solid, sleeve }) {
    if (!overlap(box, spring.box)) return false;
    const near = (shape) => r.measureDistanceBetween(shape, spring.sleeve()) < TOL + SLACK;
    if (sleeve && !near(sleeve())) return false;
    // One point in the material is enough, and quick to find.
    const inside = (p) => overlap(box, [p, p]) && r.measureDistanceBetween(solid, r.makeVertex(p)) < TOL;
    const [first, ...others] = spring.points();
    if (inside(first)) return true;
    // Measured to the whole solid, a spring takes seconds: only the faces near it matter.
    const close = faces().filter((f) => overlap(f.box, spring.box) && near(f.face));
    // Clear of every face, all of the spring is outside, as its first point is.
    if (!close.length) return false;
    if (others.some(inside)) return true;
    // Turn by turn, as a face is mostly near a few of them.
    if (close.some((f) => spring.faces().some((turn) => overlap(f.box, turn.box) && r.measureDistanceBetween(f.face, turn.face) < TOL))) return true;
    // What is clear of the coil's surface may still be so small that it lies in the wire.
    return holds(spring.box, box) && r.measureDistanceBetween(r.makeVertex(solid.edges[0].startPoint.toTuple()), spring.solid) < TOL;
  }

  // Finds the groups that are in several pieces. The page tells this from other warnings by its `kind`. Pauses after each group it had to count.
  // The text is for Claude. The panel makes its own sentence from `loose`, and from `overlap` in findRunThrough().
  // Several screws may share a group, so one with nothing but bought parts is left out.
  function* findLoose(groups, part) {
    const found = [];
    for (const [group, made] of groups) {
      const fresh = made.pieces === undefined;
      made.pieces ??= countPieces(made);
      const bought = () => onlyBought(part.features.filter((f) => (f.group ?? '') === group && !f.off), part);
      if (made.pieces > 1 && !bought()) found.push({ id: null, level: 'warning', kind: 'loose', groups: [group], loose: { group, pieces: made.pieces }, text: `${group ? `group "${group}"` : 'the part'} is in ${made.pieces} separate pieces that do not touch` });
      if (fresh) yield;
    }
    return found;
  }

  // How many pieces a group is in. Springs join whatever they touch.
  function countPieces({ body, springs }) {
    // `of` is the shape that stays the same object while it is unchanged, and `i` the place of the solid in it.
    const withBoxes = (solid, of, i) => ({ of, i, solid, box: looseBox(solid), faces: once(() => solid.faces.map((face) => ({ face, box: looseBox(face) }))) });
    let pieces = (body?.solids ?? []).map((s, i) => [withBoxes(s, body, i)]);
    for (const spring of springs) {
      const mine = {
        ...withBoxes(spring, spring, 0),
        sleeve: sleeveOf.get(spring),
        // One point on each turn, without the ones its edges share.
        points: once(() => [...new Map(spring.edges.map((e) => e.startPoint.toTuple()).map((p) => [p.map((v) => v.toFixed(3)).join(), p])).values()]),
      };
      if (!touching.has(spring)) touching.set(spring, new WeakMap());
      const known = touching.get(spring);
      const meets = (other) => {
        if (!known.has(other.of)) known.set(other.of, []);
        return known.get(other.of)[other.i] ??= touches(mine, other);
      };
      const held = pieces.filter((piece) => piece.some(meets));
      pieces = [...pieces.filter((piece) => !held.includes(piece)), [...held.flat(), mine]];
    }
    return pieces.length;
  }

  // ---------- groups that nothing holds ----------

  const LOOSE = { least: 2, share: 1 / 200 }; // how far pieces that belong together may be apart: in mm, and as a share of the whole part
  const farOff = new WeakMap(); // made -> made -> { gap, near, most }: what is known of how far two groups are apart

  // How far apart two boxes are. What is in them is at least as far apart.
  const boxGap = (a, b) => size([0, 1, 2].map((k) => Math.max(0, a[0][k] - b[1][k], b[0][k] - a[1][k])));

  // The solids of a group with their boxes. A coil is slow to measure, so its sleeve stands in for it.
  function lumpsOf(made) {
    return made.lumps ??= [...(made.body?.solids ?? []), ...made.springs.map((s) => sleeveOf.get(s)?.() ?? s)].map((solid) => ({
      solid, box: looseBox(solid), faces: once(() => solid.faces.map((face) => ({ face, box: looseBox(face) }))),
    }));
  }

  // How low a group reaches. The mesh tells it at once, and the loose box of a curved body can reach far too low.
  function lowestOf(made) {
    return made.lowest ??= Math.min(
      ...(made.mesh?.body.length ? [made.mesh.body[0].vertices.reduce((low, v, i) => (i % 3 === 2 ? Math.min(low, v) : low), Infinity)] : (made.body?.solids ?? []).map((s) => boxOf(s)[0][2])),
      ...lumpsOf(made).slice(made.body?.solids.length ?? 0).map(({ box }) => box[0][2]),
    );
  }

  const nearestFirst = (list, others, most) => list
    .flatMap((a) => others.map((b) => ({ a, b, gap: boxGap(a.box, b.box) })))
    .filter(({ gap }) => gap <= most)
    .sort((p, q) => p.gap - q.gap);

  // Whether two groups come within `most` of each other. Face by face, as the first two that are close settle it.
  function comeNear(one, two, most) {
    if (one.body && two.body && (shares.get(one.body)?.get(two.body) || shares.get(two.body)?.get(one.body))) return true;
    const pairs = nearestFirst(lumpsOf(one), lumpsOf(two), most);
    if (pairs.some(({ a, b }) => nearestFirst(a.faces(), b.faces(), most).some((p) => r.measureDistanceBetween(p.a.face, p.b.face) <= most))) return true;
    // With no faces close, one can still lie wholly in the other.
    const within = (a, b) => {
      const p = a.solid.edges[0]?.startPoint.toTuple();
      return p && overlap(b.box, [p, p]) && r.measureDistanceBetween(r.makeVertex(p), b.solid) < TOL;
    };
    return pairs.some(({ a, b }) => within(a, b) || within(b, a));
  }

  function groupGap(one, two) {
    let least = Infinity;
    for (const { a, b, gap } of nearestFirst(lumpsOf(one), lumpsOf(two), Infinity)) {
      if (gap >= least) break;
      least = Math.min(least, r.measureDistanceBetween(a.solid, b.solid));
    }
    return least;
  }

  // Finds the groups that hang in the air: neither they nor what they touch stands on the ground, which is as low as
  // the part reaches. So a lid that lies beside its box is fine. Looks at the part as modelled, before the joints turn it,
  // and pauses after each two groups it had to measure. With a solid hidden nothing is said, as that may be what holds the rest.
  function* findFloating(groups, part) {
    const all = [...groups].filter(([group, made]) => !part.aside?.includes(group) && (made.body?.solids.length || made.springs.length))
      .map(([group, made]) => ({ group, made }));
    if (all.length < 2 || part.features.some((f) => f.off && !isCut(f) && f.op !== 'cut')) return [];
    const known = ({ made: a }, { made: b }) => {
      if (!farOff.has(a)) farOff.set(a, new WeakMap());
      if (!farOff.get(a).has(b)) farOff.get(a).set(b, {});
      return farOff.get(a).get(b);
    };
    try {
      for (const one of all) one.box = lumpsOf(one.made).map(({ box }) => box).reduce(join);
      const most = Math.max(LOOSE.least, dist(...all.map(({ box }) => box).reduce(join)) * LOOSE.share);
      const ground = Math.min(...all.map(({ made }) => lowestOf(made)));
      const stands = ({ made }) => lowestOf(made) <= ground + most;
      let left = all.filter((one) => !stands(one));

      // Takes all that hangs together with these out of `left`.
      const gather = function* (set) {
        for (const one of set) {
          for (const other of left) {
            if (boxGap(one.box, other.box) > most) continue;
            const pair = known(one, other);
            if (pair.most !== most) {
              Object.assign(pair, { near: comeNear(one.made, other.made, most), most });
              yield;
            }
            if (pair.near) set.push(other); // the loop comes to it later
          }
          left = left.filter((other) => !set.includes(other));
        }
        return set;
      };

      yield* gather(all.filter(stands));
      const found = [];
      while (left.length) {
        const set = yield* gather(left.splice(0, 1));
        let nearest = { gap: Infinity };
        for (const { a, b, gap } of nearestFirst(set, all.filter((one) => !set.includes(one)), Infinity)) {
          if (gap >= nearest.gap) break;
          const pair = known(a, b);
          if (pair.gap === undefined) {
            pair.gap = groupGap(a.made, b.made);
            yield;
          }
          if (pair.gap < nearest.gap) nearest = { a, b, gap: pair.gap };
        }
        found.push(sayFloating(set, nearest));
      }
      return found;
    } catch {
      return []; // the shapes cannot be compared, and the part itself is fine
    }
  }

  function sayFloating(set, { a, b, gap: exact }) {
    const gap = +exact.toFixed(1);
    const name = ({ group }) => (group ? `"${group}"` : 'the fixed body');
    const away = `${gap} mm away from ${name(b)}`;
    const names = set.map(name);
    const text = names.length > 1
      ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)} float in the air together, nothing holds them: ${name(a)} is ${away}`
      : `${names[0]} floats ${away}, nothing holds it`;
    const groups = set.map(({ group }) => group);
    return { id: null, level: 'warning', kind: 'floating', groups, floating: { groups, closest: a.group, nearest: b.group, gap }, text };
  }

  // The groups with something in them, each with its meshes as modelled, those of its springs last. The mesh on screen tells enough,
  // and a build that is looked over before it has one makes a coarse one.
  function meshedPieces(groups, part) {
    const coarse = ({ solid }) => {
      const corners = meshOf(solid).triangles.flat();
      return { vertices: corners.flat(), triangles: corners.map((_, i) => i) };
    };
    return [...groups].filter(([group, made]) => !part.aside?.includes(group) && (made.body?.solids.length || made.springs.length)).map(([group, made]) => {
      const meshes = once(() => (made.mesh ? [...made.mesh.body, ...made.mesh.springs] : lumpsOf(made).map(coarse)));
      return { group, meshes, springs: () => (made.springs.length ? meshes().slice(-made.springs.length) : []) };
    });
  }

  // Finds the hinges that turn about a line outside their pieces, those that nothing holds, and ball joints that swing too far. With a step that `failed`,
  // what holds a piece may be missing.
  function* findBadPivots(groups, part, failed) {
    if (!part.joints?.length) return [];
    const pieces = meshedPieces(groups, part);
    const found = [];
    try {
      found.push(...yield* findPivots(part, pieces));
      const near = (a, b) => comeNear(groups.get(a), groups.get(b), LOOSE.least);
      if (!failed) found.push(...yield* findUnheld(part, pieces, near, new Set(found.map((p) => p.id))));
      found.push(...yield* findBallLimits(part, pieces));
    } catch {
      // the pieces cannot be meshed or compared, and the part itself is fine
    }
    return found;
  }

  // Finds the ball joints whose socket does not hold the ball, or does not let it in. With a step that `failed`, what holds it may be missing.
  function* findBadSockets(groups, part, failed) {
    if (failed || !(part.joints?.length > 1)) return [];
    try {
      return yield* findBallHolds(part, meshedPieces(groups, part));
    } catch {
      return []; // the pieces cannot be meshed, and the part itself is fine
    }
  }

  // Finds the screws that end in the first piece they go through. With a step that `failed`, the next one may be missing.
  function* findShort(groups, part, failed) {
    if (failed) return [];
    try {
      const pieces = meshedPieces(groups, part).map(({ group, meshes, springs }) => ({ group, meshes: () => meshes().slice(0, meshes().length - springs().length) }));
      return yield* findShortScrews(part, pieces);
    } catch {
      return []; // the pieces cannot be meshed, and the part itself is fine
    }
  }

  // Finds the motors that are too weak for what their hinge carries, or turn less far than it. Weighing that is slow, so it is only done when there is such a motor.
  function* findWeak(part) {
    try {
      return [...loadProblems(part, masses), ...rangeProblems(part, masses)];
    } catch {
      return []; // a piece cannot be weighed, and the part itself is fine
    }
  }

  // The faces of a body as findTightSlides() takes them, kept as long as the body.
  const slideFaces = new WeakMap();
  function slideFacesOf(body) {
    if (!slideFaces.has(body)) {
      slideFaces.set(body, body.solids.flatMap((solid) => solid.faces).map((face) => ({
        flat: face.geomType === 'PLANE' ? { out: unit(face.normalAt().toTuple()), at: face.pointOnSurface(0.5, 0.5).toTuple() } : null,
        round: roundWall(face),
        box: once(() => looseBox(face)),
        triangles: once(() => trianglesOf(face, MARK_MESH)),
      })));
    }
    return slideFaces.get(body);
  }

  // Finds the pieces that slide with no room in their guide. `told` has the groups of each two that run through each other.
  function* findWedged(groups, chains, part, told) {
    if (!part.joints?.some((j) => j.type === 'slide')) return [];
    const pieces = [...groups].filter(([group, { body }]) => !part.aside?.includes(group) && body?.solids.length).map(([group, { body }]) => {
      const bought = (chains.get(group) ?? []).filter(({ f }) => onlyBought([f], part)).flatMap(({ tools: list }) => list ?? []);
      const isBoughtFace = ({ triangles }) => bought.length > 0 && awayFrom(middleOf(triangles()[0]), bought) < 2 * MARK_MESH;
      return { group, faces: once(() => slideFacesOf(body).map((face) => ({ ...face, bought: () => isBoughtFace(face) }))) };
    });
    try {
      return yield* findTightSlides(part, pieces, (a, b) => told.has(bothOf(a, b)));
    } catch {
      return []; // the shapes cannot be compared, and the part itself is fine
    }
  }

  // Finds the pins that a hinge turns in a hole without room for it. What was bought has its real size, so its walls are left out.
  function* findNoRoom(groups, chains, told, part) {
    if (!part.joints?.length) return [];
    const wallsIn = (solids) => solids.flatMap((s) => s.faces).flatMap((face) => roundWall(face) ?? []);
    const pieces = [...groups].filter(([group, made]) => !part.aside?.includes(group) && made.body?.solids.length).map(([group, made]) => ({
      group,
      walls: () => made.walls ??= (() => {
        const bought = wallsIn((chains.get(group) ?? []).flatMap(({ f, solid }) => (solid && isBought(f) ? solid.solids() : [])));
        return wallsIn(made.body.solids).filter((w) => !bought.some((b) => b.bore === w.bore && Math.abs(b.rad - w.rad) < TOL && sameAxis(b, w)));
      })(),
    }));
    try {
      return yield* findTight(part, pieces, (a, b) => told.has(bothOf(a, b)));
    } catch {
      return []; // the faces cannot be read, and the part itself is fine
    }
  }

  // The ids of the edges where a body runs on without a crease: both faces beside the edge, or
  // both ends of one face that closes on itself, look the same way all along it.
  function smoothEdges(faces) {
    const oc = r.getOC();
    const { TopAbs_EDGE, TopAbs_SHAPE } = oc.TopAbs_ShapeEnum;
    const [point, normal] = [new oc.gp_Pnt(), new oc.gp_Vec()];
    // Where the edge runs at a few places, and which way the face looks there. An edge knows its
    // way over each face, so no point has to be searched for. Reading a face goes over all its
    // edges, so each is read once.
    const surfaces = new Map();
    // Gives a reader of one such place, at the part `t` of the edge.
    const along = (edge, face) => {
      const path = new oc.BRepAdaptor_Curve2d(edge, face.wrapped);
      if (!surfaces.has(face)) surfaces.set(face, new oc.BRepGProp_Face(face.wrapped, false));
      const surface = surfaces.get(face);
      const [from, to] = [path.FirstParameter(), path.LastParameter()];
      const read = (t) => {
        const uv = path.Value(from + (to - from) * t);
        surface.Normal(uv.X(), uv.Y(), point, normal);
        uv.delete();
        return { at: [point.X(), point.Y(), point.Z()], out: unit([normal.X(), normal.Y(), normal.Z()]) };
      };
      return { read, path };
    };
    const uses = new Map(); // edge id -> each time a face has it; the seam of a round face is there twice
    for (const face of faces) {
      const explorer = new oc.TopExp_Explorer(face.wrapped, TopAbs_EDGE, TopAbs_SHAPE);
      for (; explorer.More(); explorer.Next()) {
        const shape = explorer.Current();
        const edge = oc.TopoDS.Edge(shape);
        shape.delete();
        const id = oc.ReplicadShapeHasher.HashCode(edge, r.HASH_CODE_MAX);
        if (!uses.has(id)) uses.set(id, []);
        uses.get(id).push({ edge, face });
      }
      explorer.delete();
    }
    const smooth = new Set();
    for (const [id, sides] of uses) {
      const readers = [];
      try {
        if (oc.BRep_Tool.Degenerated(sides[0].edge)) smooth.add(id); // the pole of a ball: a point, not a line
        if (sides.length !== 2) continue; // an open border
        for (const { edge, face } of sides) readers.push(along(edge, face));
        // The middle first, as most edges are a crease and it shows there.
        if ([0.5, 0.02, 0.25, 0.75, 0.98].every((t) => {
          const [a, b] = readers.map(({ read }) => read(t));
          return dist(a.at, b.at) < 0.01 && dot(a.out, b.out) > SMOOTH;
        })) smooth.add(id);
      } catch {
        // an edge that cannot be read keeps its line
      } finally {
        for (const { path } of readers) path.delete();
        for (const { edge } of sides) edge.delete();
      }
    }
    for (const reader of [...surfaces.values(), point, normal]) reader.delete();
    return smooth;
  }

  // The mesh and edge lines of a group's body and of its springs, unturned. Both are slow to mesh, so on screen each
  // keeps its mesh while the tolerance is within a quarter of the one it was made with: a longer spring changes that a little.
  function meshGroup(made, tolerance, fine) {
    const { solid, springs, held: place } = made;
    const isGood = (old) => old?.fine === fine && (old.tolerance === tolerance || (!fine && Math.abs(tolerance - old.tolerance) < old.tolerance / 4));
    const meshOf = (shape, tol, angle, edgeAngle = angle, smooth = null) => {
      const mesh = shape.mesh({ tolerance: tol, angularTolerance: angle });
      const { lines, edgeGroups } = shape.meshEdges({ tolerance: tol, angularTolerance: edgeAngle });
      const drawn = smooth?.size ? edgeGroups.filter((g) => !smooth.has(g.edgeId)).flatMap(({ start, count }) => lines.slice(start * 3, (start + count) * 3)) : lines;
      return { ...mesh, lines: drawn };
    };
    const springMesh = (s) => {
      const old = springMeshes.get(s);
      if (isGood(old)) return old.mesh;
      const mesh = meshOf(s, tolerance * 2, fine ? 0.25 : 0.8);
      springMeshes.set(s, { mesh, tolerance, fine });
      return mesh;
    };
    // The same at every tolerance, and listing the faces of a large body is slow.
    if (solid) place.smooth ??= smoothEdges(place.faces ??= eachOf(solid, 'face'));
    if (solid && !isGood(place.mesh)) place.mesh = { mesh: meshOf(solid, tolerance, fine ? 0.1 : 0.25, fine ? 0.1 : 0.2, place.smooth), tolerance, fine };
    return {
      faces: place.faces,
      body: solid ? [place.mesh.mesh] : [],
      springs: springs.map(springMesh),
    };
  }

  // Joins the [mesh, turn, spring] of each { name, shade, list } into new arrays: the worker gives them away.
  // `groups` says what is whose: { name, shade, triangles: [start, count], lines: [start, count], box },
  // counted in whole triangles and in points of the edge lines, with the box where its joint has put it.
  // `springs` says the same of each mesh with a `spring`, as hung() gives it.
  function joinMeshes(parts) {
    const list = parts.flatMap((p) => p.list);
    const total = (name) => list.reduce((n, [m]) => n + m[name].length, 0);
    const out = {
      vertices: new Float32Array(total('vertices')),
      normals: new Float32Array(total('normals')),
      triangles: new Uint32Array(total('triangles')),
      lines: new Float32Array(total('lines')),
      groups: [],
      springs: [],
    };
    let [point, corner, line] = [0, 0, 0];
    for (const { name, shade, list } of parts) {
      const [firstPoint, firstCorner, firstLine] = [point, corner, line];
      for (const [m, turn, spring] of list) {
        if (spring) out.springs.push({ ...spring, triangles: [corner / 3, m.triangles.length / 3], lines: [line / 3, m.lines.length / 3] });
        putTurned(m.vertices, out.vertices, point, turn, turn?.shift);
        putTurned(m.normals, out.normals, point, turn);
        putTurned(m.lines, out.lines, line, turn, turn?.shift);
        m.triangles.forEach((i, k) => { out.triangles[corner + k] = i + point / 3; });
        point += m.vertices.length;
        corner += m.triangles.length;
        line += m.lines.length;
      }
      const box = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
      for (let i = firstPoint; i < point; i++) {
        const k = i % 3;
        box[0][k] = Math.min(box[0][k], out.vertices[i]);
        box[1][k] = Math.max(box[1][k], out.vertices[i]);
      }
      out.groups.push({ name, shade, triangles: [firstCorner / 3, (corner - firstCorner) / 3], lines: [firstLine / 3, (line - firstLine) / 3], box });
    }
    return out;
  }

  // One binary STL: an 80-byte header, the triangle count, then for each triangle
  // its normal, three corners and two zero bytes. Gives { data, box }, with the box around all that is in it.
  function writeSTL(meshes) {
    const count = meshes.reduce((n, m) => n + m.triangles.length / 3, 0);
    const out = new DataView(new ArrayBuffer(84 + 50 * count));
    out.setUint32(80, count, true);
    const box = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    let at = 84;
    for (const { vertices, triangles } of meshes) {
      const corner = (i) => [0, 1, 2].map((k) => vertices[triangles[i] * 3 + k]);
      for (let i = 0; i < triangles.length; i += 3) {
        const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)];
        const n = cross(add(b, a, -1), add(c, a, -1));
        const normal = size(n) > 0 ? unit(n) : n;
        [...normal, ...a, ...b, ...c].forEach((v, k) => out.setFloat32(at + k * 4, v, true));
        for (const p of [a, b, c]) {
          for (let k = 0; k < 3; k++) {
            box[0][k] = Math.min(box[0][k], p[k]);
            box[1][k] = Math.max(box[1][k], p[k]);
          }
        }
        at += 50;
      }
    }
    return { data: new Blob([out.buffer], { type: 'application/sla' }), box };
  }

  // How finely a body is meshed for a file. Around a thin rim made of patches the smaller angle gives ten times the
  // triangles of all the rest, and with the larger one the mesh is still within the same tolerance of the body.
  function fineness(solid) {
    const faces = eachOf(solid, 'face');
    const patches = faces.filter((face) => face.geomType === 'BSPLINE_SURFACE').length;
    for (const face of faces) face.delete();
    return { tolerance: 0.02, angularTolerance: patches > MANY_PATCHES ? 0.2 : 0.1 };
  }

  // The meshes for a file. A spring's long round wire is meshed coarser: as finely as the
  // rest it takes many seconds and tens of megabytes.
  const fileMeshes = ({ solid, springs }) => [
    ...(solid ? [solid.mesh(fineness(solid))] : []),
    ...springs.map((s) => s.mesh({ tolerance: 0.02, angularTolerance: 0.5 })),
  ];

  const stl = () => writeSTL(fileMeshes(shown()));

  // The mesh of every piece as modelled, with its joint at 0: next to each other in rows, each standing on z = 0.
  // `centred` puts the middle of them all at x = 0 and y = 0, in place of the corner.
  function layApart(centred) {
    const meshes = shown().rest.map(({ group, made }) => joinMeshes([{ name: group, list: fileMeshes(made).map((m) => [{ ...m, lines: [] }]) }]));
    const boxes = meshes.map((m) => m.groups[0].box);
    const places = inRows(boxes.map(([low, high]) => ({ width: high[0] - low[0], depth: high[1] - low[1] })), PIECE_GAP);
    const middle = [0, 1].map((k) => (centred ? Math.max(...boxes.map(([low, high], i) => places[i][k] + high[k] - low[k])) / 2 : 0));
    return meshes.map((mesh, i) => {
      const [low] = boxes[i];
      const shift = [places[i][0] - low[0] - middle[0], places[i][1] - low[1] - middle[1], -low[2]];
      return { ...mesh, vertices: mesh.vertices.map((v, k) => v + shift[k % 3]) };
    });
  }

  const stlApart = ({ centred = false } = {}) => writeSTL(layApart(centred));

  // The pieces lie as in stlApart({ centred: true }), each with its name and the colour it has on screen. A piece alone has the name of the part.
  function threeMf(part) {
    const shades = shadesOf(part);
    const meshes = layApart(true);
    return writeThreeMF(meshes.map(({ vertices, triangles, groups: [{ name }] }) => ({
      name: productName(meshes.length > 1 && name, part.name) || 'fixed body', color: shades.get(name).color, vertices, triangles,
    })));
  }

  // A joint that could not be placed stands still, as in the other files.
  const withPlacedJoints = (part, placed) => ({
    ...part, joints: part.joints?.map((j) => (isFixed(j) || placed.has(j.group) ? j : { ...j, axis: '+Z', at: [0, 0, 0], rise: undefined, min: 0, max: 0 })),
  });

  // What a film or a file that shows the movement is made from, of the part as it was last built. Each piece
  // is meshed as modelled, with every joint at 0. The springs between two pieces are in a list of their own, as
  // they get longer and shorter: each as hung() gives it, with its `color`.
  function moving(part) {
    const { rest, placed } = shown();
    const ready = withPlacedJoints(part, placed);
    const mechanism = mechanismOf(ready);
    const shades = shadesOf(part);
    const known = new Set(part.features.map((f) => f.group ?? ''));
    const pieces = rest.map(({ group, made }) => ({
      name: group,
      color: shades.get(group).color,
      mesh: joinMeshes([{ name: group, list: fileMeshes({ ...made, springs: made.springs.filter((s) => !hangs(s, group, known)) }).map((m) => [{ ...m, lines: [] }]) }]),
    }));
    const springs = rest.flatMap(({ group, made }) => made.springs.filter((s) => hangs(s, group, known)).map((s) => ({ ...hung(s, group), color: shades.get(group).color })));
    // A group of which nothing was built has nothing to see.
    const features = part.features.filter((f) => pieces.some(({ name }) => name === (f.group ?? '')));
    const round = roundOf({ ...ready, features });
    return { pieces, springs, mechanism, moments: round?.moments ?? [{ t: 0, values: restOf(mechanism) }] };
  }

  function glb(part) {
    const { pieces, springs, mechanism, moments } = moving(part);
    return new Blob([writeGLB(pieces, mechanism, moments, springs)], { type: 'model/gltf-binary' });
  }

  // ---------- parts that stick out ----------

  // Stands in for a spring, whose coil is slow to cut. `short` leaves off one wire
  // at each end, which may be sunk into the face that holds it, and the legs.
  function sleeves(f, num, short = false) {
    const { dir } = axisOf(f.axis);
    const [d, wire, h] = [f.d, f.wire, f.h].map(num);
    const off = short ? wire : 0;
    const long = h - 2 * off;
    if (long < TOL) return [];
    return points(f.at, num).map((p) => {
      const at = add(p, dir, off);
      const ring = r.makeCylinder(d / 2, long, at, dir).cut(r.makeCylinder(d / 2 - wire, long, at, dir));
      if (short || !isGiven(f.legs)) return ring;
      return springLine(f, p, dir, num).legs.reduce((s, leg) => s.fuse(r.makeCylinder(wire / 2, leg.long, leg.from, leg.way)), ring);
    });
  }

  // Thin lines along the inside of each sleeve of `sleeves(f, num, true)`, spread evenly
  // over its ring: the share of their length in a solid is about that of the sleeve.
  function threads(f, num) {
    const { dir } = axisOf(f.axis);
    const [d, wire, h] = [f.d, f.wire, f.h].map(num);
    const long = h - 2 * wire;
    if (long < TOL) return [];
    const side = unit(cross(dir, Math.abs(dir[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const up = cross(dir, side);
    const [inner, outer] = [d / 2 - wire, d / 2].map((v) => v * v);
    return points(f.at, num).map((p) => r.makeCompound(Array.from({ length: THREADS }, (_, i) => {
      const rad = Math.sqrt(inner + (outer - inner) * (((i * 3) % DEPTHS) + 0.5) / DEPTHS);
      const turn = ((i + 0.37) / THREADS) * 2 * Math.PI; // off the planes a part is often even about
      const from = add(add(add(p, dir, wire), side, rad * Math.cos(turn)), up, rad * Math.sin(turn));
      return r.makeLine(from, add(from, dir, long));
    })));
  }

  // The walls next to an open side, one wall thickness deep. A part that leaves
  // through that side may sink into them, and so may the base they stand on.
  const rim = (solid, f, num) => rims(solid, f, num).reduce((a, b) => a.fuse(b));

  // The same as a list, with one for each open face.
  function rims(solid, f, num) {
    const t = num(f.t);
    return solid.faces.filter(opening(solid, f.open)).map((face) => {
      const n = unit(face.normalAt().toTuple());
      return r.basicFaceExtrusion(face.clone().translate(n.map((v) => v * t)), new r.Vector(n.map((v) => v * -2 * t)));
    });
  }

  // The space between a solid and the walls left of it. Its faces are those of the walls that lie off the
  // outside, with a lid on each opening: the cut can take forever on an egg, whose whole outside is the same in both.
  function spaceIn(outer, walls) {
    return sewn(() => {
      const skin = outerShell(outer);
      const off = (face) => face.edges.some((e) => r.measureDistanceBetween(r.makeVertex(e.pointAt(0.5).toTuple()), skin) > TOL);
      const { true: inner = [], false: rims = [] } = Object.groupBy(walls.faces, off);
      return [...inner, ...mouths({ inner, rims }).map((w) => r.makeFace(w))];
    }, volumeOf(outer) - volumeOf(walls)) ?? outer.cut(walls);
  }

  // The space inside walls that are closed all round. Cutting them out of the outer solid is slow, and
  // for an egg it gives a wrong shape, but their inner shells are just what is around the space.
  function enclosed(walls) {
    const spaces = walls.solids.flatMap((solid) => {
      const outside = outerShell(solid);
      return [...r.iterTopo(solid.wrapped, 'shell')].map((s) => r.cast(s)).filter((s) => !s.isSame(outside)).map(closed);
    });
    return spaces.length === 1 ? spaces[0] : r.makeCompound(spaces);
  }

  // Where a step's hollow solids end up: the outer solid, the walls and the space inside.
  function hollowBodies(thinned, f, num) {
    const [whole, walls] = ['whole', 'made'].map((key) => thinned.map((s) => s[key]));
    const closed = isClosed(f.hollow);
    const rims = whole.map((s, i) => (closed || s === walls[i] ? s : rim(s, f.hollow, num)));
    const [outer, wall, edge] = [whole, walls, rims].map((list) => copies(list, f, num));
    const kept = distinct(wall, f);
    // Found once for each solid of the step, and then placed like that solid. The copies of one follow each other.
    const each = wall.length / walls.length;
    const spaces = thinned.map((one, i) => once(() => {
      const list = whole.map((s, j) => (i === j ? takenOut(one, f.hollow.open) : s));
      return copies(list, f, num).slice(i * each, (i + 1) * each);
    }));
    const spaceAt = (i) => () => spaces[Math.floor(i / each)]()[i % each];
    return wall.flatMap((w, i) => (kept.includes(w) ? [{
      outer: outer[i],
      walls: w,
      rim: closed ? null : edge[i],
      wall: once(() => (closed ? w : takeOut(w, edge[i], false))), // replicad's own cut works everything out twice
      space: spaceAt(i),
      rooms: once(() => spaceAt(i)().solids),
    }] : []));
  }

  // The solid as the later steps of its group leave it. Cuts only make it smaller, so its
  // first box holds for all of them, and a loose box at worst lets in a cut that misses.
  const trim = (solid, later, cut = (s, near) => combine(s, near, 'cut')) => {
    const box = once(() => looseBox(solid));
    return later.reduce((s, m) => {
      if (m.op === 'intersect') return m.solids().reduce((a, t) => a.intersect(t), s);
      const near = m.solids().filter((_, i) => overlap(box(), boxesOf(m)[i]));
      return near.length ? cut(s, near) : s;
    }, solid);
  };

  const pieces = (shape) => shape.solids.filter((s) => r.measureVolume(s) > 1e-3);

  const meshes = new WeakMap(); // shape -> its triangles, for through.js
  function meshOf(shape) {
    if (!meshes.has(shape)) meshes.set(shape, meshed(trianglesOf(shape, OFF)));
    return meshes.get(shape);
  }

  // The planes of the flat faces of a solid, facing outwards, each with the middle of the box around the face.
  const flats = new WeakMap();
  function flatsOf(shape) {
    if (!flats.has(shape)) {
      // Solid by solid, as listing the faces of many at once takes far longer.
      flats.set(shape, shape.solids.flatMap((solid) => solid.faces).filter((face) => face.geomType === 'PLANE').map((face) => {
        const [out, at] = [unit(face.normalAt().toTuple()), face.pointOnSurface(0.5, 0.5).toTuple()];
        return { out, end: dot(at, out), at };
      }));
    }
    return flats.get(shape);
  }
  const flatTool = (shape) => ({ ...meshOf(shape), flats: flatsOf(shape) });

  // What the later steps leave of a solid, as planeBetween() takes it.
  function leftOf(solid, box, later) {
    const tools = (list) => list.flatMap((m) => m.solids().filter((_, i) => m.op === 'intersect' || overlap(box, boxesOf(m)[i])).map(flatTool));
    const { true: whole = [], false: cuts = [] } = Object.groupBy(later, (m) => m.op === 'intersect');
    return { body: meshOf(solid), planes: planesAround(meshOf(solid), { gone: tools(cuts), only: [flatTool(solid), ...tools(whole)] }) };
  }

  // Whether a text is known to meet these walls only at an outer face, see onWall() and onFlat().
  function staysOnWall(text, { outer, walls }) {
    const known = lettering.get(text);
    return Boolean(known) && walls.faces.every(sameIn(known.body.faces)) && outer.faces.some((face) => face.isSame(known.face));
  }

  // The same of all solids of step `m` and the walls of step `h`, which is known before the space in `h` is worked out.
  function standsOn(m, h) {
    const [first, ...rest] = m.solids().map((s) => lettering.get(s));
    return Boolean(first) && rest.every((known) => known?.body === first.body)
      && h.solids().flatMap((walls) => eachOf(walls, 'face')).every(sameIn(eachOf(first.body, 'face')));
  }

  // What sticksOut() says, as far as boxes and meshes tell it for sure, and otherwise null.
  function clearlyOut({ solid, box, later, left }, body) {
    if (staysOnWall(solid, body)) return false;
    // Any solid in the wall lies in both boxes, and one too small for pieces() does not count.
    const common = meet(box, body.box);
    if (common[1].reduce((all, v, k) => all * Math.max(0, v - common[0][k]), 1) < 1e-3) return false;
    // The later steps may leave the two on either side of a plane, such as a case and its lid.
    if ((later.length || body.later.length) && planeBetween(left(), body.left())) return false;
    // Without a place where the surfaces meet it is all inside, all outside or all within the wall.
    const [mine, outer, walls] = [solid, body.outer, body.walls].map(meshOf);
    if (body.outer.solids.length === 1 && [outer, walls].some((other) => surfacesApart(mine, other))) return false;
    // It may be sunk into the wall from outside, and end there. The space is at hand where the walls are closed.
    const staysOut = () => body.rooms().every((room) => surfacesApart(mine, meshOf(room)));
    if (!body.rim && staysOut()) return false;
    const tools = (list, op) => list.filter((m) => (m.op === 'intersect') === (op === 'intersect'))
      .flatMap((m) => m.solids().filter((_, i) => op === 'intersect' || overlap(box, boxesOf(m)[i]) || overlap(body.box, boxesOf(m)[i])).map(meshOf));
    const through = surelyThrough({
      solid: mine,
      outer,
      walls,
      gone: [...tools(later, 'cut'), ...tools(body.later, 'cut')],
      only: [...tools(later, 'intersect'), ...tools(body.later, 'intersect')],
      kept: body.rim ? [meshOf(body.rim)] : [],
    });
    if (through) return true;
    // One within the box of the body hardly comes from outside, so for that the space is not worked out.
    const comesOut = [0, 1, 2].some((k) => box[0][k] < body.box[0][k] || box[1][k] > body.box[1][k]);
    return body.rim && comesOut && staysOut() ? false : null;
  }

  // Leaves out copies turned around the axis of a round body: what holds for the first of them holds for all.
  function unlike(pairs) {
    const seen = new Map(); // body -> ring -> whether the body and all later steps are round about it
    return pairs.filter(([{ solid, later }, body]) => {
      const ring = ringWith.get(solid);
      if (!ring) return true;
      if (!seen.has(body)) seen.set(body, new Map());
      const rings = seen.get(body);
      if (rings.has(ring)) return !rings.get(ring)();
      rings.set(ring, once(() => [
        body.outer, body.walls, ...(body.rim ? [body.rim] : []), ...[...later, ...body.later].flatMap((m) => m.solids()),
      ].every((s) => sameAllRound(s, ring))));
      return true;
    });
  }

  // What a cut leaves of a small piece that is only looked at. Tidying up the faces, as combine() does, takes most of its time.
  function quickCut(s, near) {
    const covered = (edge) => near.some((t) => r.measureDistanceBetween(r.makeVertex(edge.pointAt(0.5).toTuple()), t) < TOL);
    const isGood = (out) => (out.solids.length ? staysWithin(s, out) : s.edges.slice(0, LOOKS).every(covered));
    return firstGood([() => takeOut(s, near, false)], isGood) ?? combine(s, near, 'cut');
  }

  // It sticks out where a stretch of it inside the wall joins what is in the
  // space inside to what is outside. The later steps only take material away: what is
  // not in all three places before them is not after them either. What was found in each
  // is small, so that is trimmed, and never a whole wall.
  function sticksOut({ solid, later }, body) {
    const outside = pieces(takeOut(solid, body.outer, false));
    if (!outside.length) return false;
    const sunk = pieces(sharedPart(solid, body.wall()));
    if (!sunk.length) return false;
    const inside = pieces(sharedPart(solid, body.space()));
    if (!inside.length) return false;
    const left = (list, cuts) => list.flatMap((s) => {
      const rest = trim(s, cuts, quickCut);
      return rest === s ? [s] : pieces(rest);
    });
    const within = left(left(sunk, body.later), later);
    if (!within.length) return false;
    const sides = [outside, inside].map((list) => left(list, later));
    return within.some((w) => sides.every((list) => list.some((s) => r.measureDistanceBetween(w, s) < TOL)));
  }

  const boxesOf = (m) => m.boxes ??= m.solids().map(looseBox);

  // The steps that can change the solids of step `m` after it was made. A cut only
  // counts when its box touches one of theirs; `overlap` leaves the margin for that.
  const laterCuts = (m, made) => made.slice(made.indexOf(m) + 1).filter((x) => x.group === m.group && (
    x.op === 'intersect' || (x.op === 'cut' && boxesOf(x).some((a) => boxesOf(m).some((b) => overlap(a, b))))
  ));

  // Where a hole starts and how long it is depend on the body it is drilled in.
  const mark = (m) => (m.op === 'add' ? m.key : m.mark ??= m.key + JSON.stringify(boxesOf(m)));

  // What the pairs of one check share of a step, each made when the first pair needs it.
  function sharedOf(m, made) {
    const later = laterCuts(m, made);
    const withLeft = (one, solid) => ({ ...one, later, left: once(() => leftOf(solid, one.box, later)) });
    const bodies = once(() => m.bodies().map((b) => withLeft({ ...b, box: b.outer.boundingBox.bounds }, b.outer)));
    return {
      later,
      solids: once(() => m.solids().map((s, i) => withLeft({ solid: s, box: boxesOf(m)[i] }, s))),
      bodies,
      bulk: once(() => bodies().reduce((sum, b) => sum + r.measureVolume(b.outer), 0)),
    };
  }

  const bothOf = (a, b) => JSON.stringify([a, b].sort());

  // Compares every hollow step with every other step that adds a solid, before
  // the joints turn them. `made` has the solids of each step, in order. Pauses after each
  // pair it had to work out. That is noted at once, and old builds are only forgotten at
  // the end, so that a look which is cut short leaves all that is known. `told` gets the
  // groups of each two bodies it reports, and so does `through` of what it found. A solid that "outside" cut off at a wall is not compared with that one.
  function* findSticking(made, told) {
    const now = new Map();
    const hollows = made.filter((m) => m.bodies);
    if (!hollows.length) return [];
    const shared = new Map(made.filter((m) => m.op === 'add' || m.bodies).map((m) => [m, sharedOf(m, made)]));
    const found = [];
    for (const h of hollows) {
      for (const m of made) {
        if (m === h || m.op !== 'add') continue;
        const [mine, its] = [shared.get(m), shared.get(h)];
        // A later pocket for the hollow piece leaves nothing in its walls. If it went wrong, findRunThrough() tells.
        if (mine.later.some(({ roomFor }) => roomFor === h.group)) continue;
        const pair = JSON.stringify([[m, ...mine.later], [h, ...its.later]].map((list) => list.map(mark)));
        let out = compared.find((old) => old.has(pair))?.get(pair);
        const fresh = out === undefined;
        if (fresh) {
          try {
            const near = standsOn(m, h) ? [] : mine.solids().flatMap((s) => its.bodies().filter((b) => overlap(s.box, b.box) && !cutClear.get(s.solid)?.has(b.outer)).map((b) => [s, b]));
            // Of two hollow steps, the smaller one is the part inside.
            out = near.length > 0 && !(m.bodies && mine.bulk() > its.bulk()) && unlike(near).some((two) => clearlyOut(...two) ?? sticksOut(...two));
          } catch {
            out = false; // the shapes cannot be compared, and the part itself is fine
          }
        }
        now.set(pair, out);
        if (fresh) (compared[0] ??= new Map()).set(pair, out);
        if (out) {
          found.push({ id: m.id, level: 'warning', text: `"${m.id}" sticks out through the wall of "${h.id}"`, ...(!m.core && m.group !== h.group && { through: [m.group, h.group] }) });
          if (!m.core) told.add(bothOf(m.group, h.group));
        }
        if (fresh) yield;
      }
    }
    compared = remember(compared, now);
    return found;
  }

  // ---------- groups that run through each other ----------

  const sidesOf = ([from, to]) => add(to, from, -1);

  // Whether two bodies surely have nothing in common, though they may touch. Cutting curved surfaces that wind closely
  // past each other, as a thread does in its groove, takes seconds. So only the places where the meshes come close are cut.
  function surelyClear(a, b, room) {
    const [p, q] = [a, b].map(meshOf);
    const places = meetingPlaces(p, q, sidesOf(room).reduce((all, v) => all * v, 1) / 4);
    if (!places) return false;
    for (const place of places) {
      const [one, two] = [a, b].map((s) => s.intersect(r.makeBox(...place)));
      // Both have a surface there, so a part that is empty went wrong.
      if (![one, two, one.intersect(two)].every((s, i) => (r.measureVolume(s) > 1e-6) === i < 2)) return false;
    }
    // Where no surfaces cross, one can still lie wholly in the other.
    const outOf = (body, mesh) => [...r.iterTopo(body.wrapped, 'shell')].every((shell) => {
      for (const edge of r.cast(shell).edges.slice(0, LOOKS)) {
        const held = holdsPoint(mesh, edge.pointAt(0.37).toTuple());
        if (held !== null) return !held;
      }
      return false;
    });
    return outOf(a, q) && outOf(b, p);
  }

  // The walls of a pocket for an egg are offsets of its surface, and as slow to cut as that.
  const isFreeform = (body) => body.faces.some((face) => /BSPLINE|BEZIER|OFFSET|OTHER/.test(face.geomType));

  // The group that a pocket goes all round, if this step is one. One that is turned or repeated may lie elsewhere.
  const roomMadeBy = (f) => (f.type === 'pocket' && !f.rot && ![f.repeat ?? []].flat().length ? sourceOf(f) : null);

  // Whether the last steps of a group only cut it, and one of them is the pocket for this other group. Then the two
  // have nothing in common, as grown() goes all round that one. A few places tell whether the cut went well.
  function madeRoomFor(chain, body, group, other) {
    const cuts = chain.slice(chain.findLastIndex(({ f, solid }) => !solid || !isCut(f)) + 1);
    if (!cuts.some(({ f }) => roomMadeBy(f) === group)) return false;
    return other.edges.slice(0, LOOKS).every((edge) => (
      r.measureDistanceBetween(r.makeVertex(edge.pointAt(0.5).toTuple()), body) > TOL));
  }

  // How deep two bodies run through each other, along which axis and with what volume, or null.
  // `apart` tells whether they are known to have nothing in common.
  function sharedBy(a, b, apart) {
    const [p, q] = [a, b].map(looseBox);
    const room = [p[0].map((v, k) => Math.max(v, q[0][k])), p[1].map((v, k) => Math.min(v, q[1][k]))];
    if (Math.min(...sidesOf(room)) < SLIVER.deep) return null;
    // Two that only face each other share nothing, and cutting curved ones with each other is slow.
    if (mayFace(flatsOf(a), flatsOf(b)) && planeBetween(...[a, b].map((s) => leftOf(s, null, [])))) return null;
    if ([a, b].every(isFreeform) && (apart() || surelyClear(a, b, room))) return null; // the others are cut quickly
    // A thin skin around a tight pin has a large box, so its thickness is what tells.
    const thick = (s) => 2 * r.measureVolume(s) / r.measureArea(s);
    const common = pieces(a.intersect(b, { simplify: false })).filter((s) => thick(s) >= SLIVER.deep);
    const volume = common.reduce((sum, s) => sum + r.measureVolume(s), 0);
    if (volume < SLIVER.volume) return null;
    // Face by face, as the exact box of each piece is slow and only the outermost faces count.
    const sides = sidesOf(boxOfFaces(common.flatMap((s) => s.faces), [0, 1, 2]));
    const deep = Math.min(...sides);
    return deep < SLIVER.deep ? null : { deep, axis: 'XYZ'[sides.indexOf(deep)], volume };
  }

  // Compares the finished bodies of every two groups, before the joints turn them, but not
  // those in `told`, which gets the ones it reports too. Springs are left to findSunkSprings(). Pauses as findSticking() does.
  // A pocket is made for a piece without its text, so there the piece is compared without it too.
  // An insert is wider than the hole it is melted into, so it is compared as wide as that. A screw whose core has room only
  // bites with its thread, which is how it holds.
  function* findRunThrough(groups, chains, told, num) {
    const found = [];
    const seenBy = (group, other) => {
      const { body } = groups.get(group);
      const sits = chains.get(other)?.some(({ f, solid }) => f.type === 'pocket' && f.for === group && solid);
      const seen = sits ? withoutText(body, chains.get(group), num) : { body, chain: chains.get(group) ?? [] };
      return [false, true].map((threads) => once(() => ungripped(seen.body, seen.chain, num, threads)));
    };
    const full = [...groups].filter(([, { body }]) => body?.solids.length).sort(([a], [b]) => !a - !b); // the fixed body is named last
    for (const [i, [group]] of full.entries()) {
      for (const [other] of full.slice(i + 1)) {
        if (told.has(bothOf(group, other))) continue;
        const [[whole, core], [wholeOther, coreOther]] = [seenBy(group, other), seenBy(other, group)];
        const [body, second] = [whole(), wholeOther()];
        if (!shares.has(body)) shares.set(body, new WeakMap());
        const known = shares.get(body);
        const fresh = !known.has(second);
        if (fresh) {
          let out = null;
          try {
            const shared = (a, b) => sharedBy(a, b, () => (
              madeRoomFor(chains.get(group) ?? [], a, other, b) || madeRoomFor(chains.get(other) ?? [], b, group, a)));
            out = shared(body, second);
            if (out && (core() !== body || coreOther() !== second) && !shared(core(), coreOther())) out = null;
          } catch {
            // the shapes cannot be compared, and the part itself is fine
          }
          known.set(second, out);
        }
        const shared = known.get(second);
        if (shared) {
          const volume = shared.volume.toLocaleString('en-US', { maximumSignificantDigits: 2 });
          const deep = +shared.deep.toFixed(1);
          found.push({ id: null, level: 'warning', kind: 'overlap', groups: [group, other], overlap: { groups: [group, other], deep }, text: `"${group}" and ${other ? `"${other}"` : 'the fixed body'} run through each other by about ${deep} mm along ${shared.axis}, ${volume} mm3` });
          told.add(bothOf(group, other));
        }
        if (fresh) yield;
      }
    }
    return found;
  }

  // ---------- pieces that run into each other on their way ----------

  const pieceNamed = (group) => (group ? `the ${group.replaceAll('_', ' ')}` : 'the fixed body');

  // Gives what makes the meshes of the pieces, without the springs. A bought screw is
  // without its thread in them, as that may bite into the piece it moves along or out of.
  function solidMeshes(full, chains, num, off) {
    const drawn = full.filter(([, { solid }]) => solid).map(([name, { solid, mesh }]) => ({ name, body: solid, mesh }));
    return () => drawn.map(({ name, body, mesh }) => {
      if (!mesh.core) {
        const core = ungripped(body, chains.get(name) ?? [], num, true);
        mesh.core = core === body ? mesh.body[0] : core.mesh({ tolerance: off, angularTolerance: 0.25 });
      }
      return { name, vertices: mesh.core.vertices, triangles: mesh.core.triangles };
    });
  }

  // What to say about it, and `stop`: the end of the joint, "min" or "max", that could be at `at` instead.
  // It is null when that is no way out: the pieces are in each other as modelled, or could not move at all then.
  function touchProblem({ joint: id, at, end, sunk, groups }, { joints }) {
    const { type, min, max } = joints.find((j) => j.id === id);
    const moved = (group) => chainOf(joints, group).some((j) => j.id === id);
    const [a, b] = groups.toSorted((p, q) => moved(q) - moved(p)).map(pieceNamed);
    // Rounded towards the start, so that the pieces are still free there when it becomes the limit.
    const place = (type === 'slide' ? Math.trunc(at * 10) / 10 : Math.trunc(at)) || 0;
    const text = `T${a.slice(1)} runs into ${b} at ${place} ${type === 'slide' ? 'mm' : 'degrees'}, its joint allows ${+end.toFixed(1)}`;
    const stop = !sunk && place > min && place < max ? { end: end === max ? 'max' : 'min', at: place } : null;
    return { id, level: 'warning', meets: true, text, stop };
  }

  // Each joint is tried from where the moves before its own in `order` leave the others. `meshesOf` makes the meshes.
  function* findTouches(meshesOf, mechanism, off, order) {
    const found = [];
    const meshes = meshesOf();
    for (const { id } of driversIn(mechanism, meshes.map((m) => m.name))) {
      yield;
      const hit = yield* findTouch(meshes, mechanism, id, off, poseBefore(mechanism, order, id));
      if (hit) found.push(touchProblem(hit, mechanism));
    }
    return found;
  }

  // The look at the pieces as modelled, without the springs, which give way. It is the last one
  // again, as far as that got, until a body, a tie, the order of the moves or anything of a joint but where it stands changes.
  function touchLook(part, placed, full, off, chains, num) {
    const solid = full.filter(([, { solid }]) => solid);
    const { joints, ties } = mechanismOf(withPlacedJoints(part, placed));
    const order = orderOf(part.motion);
    const key = JSON.stringify([joints.map(({ now, ...j }) => j), ties, order, solid.map(([group]) => group)]);
    if (lastTouch?.key !== key || solid.some(([, made], i) => made.solid !== lastTouch.bodies[i])) {
      const meshes = solidMeshes(solid, chains, num, off);
      lastTouch = { key, bodies: solid.map(([, made]) => made.solid), steps: findTouches(meshes, { joints, ties }, off, order), found: null };
    }
    return lastTouch;
  }

  // The pieces that are in each other where the joints of the part stand: [{ groups, text }], the deepest first. The one that more joints have moved is named first.
  function* poseLook(part, placed, full, off, chains, num) {
    const mechanism = mechanismOf(withPlacedJoints(part, placed));
    const { joints } = mechanism;
    const values = Object.fromEntries(joints.map((j) => [j.id, isFixed(j) ? 0 : Math.min(Math.max(j.now, j.min), j.max)]));
    const movedBy = (group) => chainOf(joints, group).filter((j) => values[j.id]).length;
    const found = yield* findInPose(solidMeshes(full, chains, num, off)(), mechanism, values, off);
    return found.map(({ groups }) => {
      const [first, second] = groups.toSorted((p, q) => movedBy(q) - movedBy(p));
      return { groups: [first, second], text: `T${pieceNamed(first).slice(1)} ${isPlural(first) ? 'run' : 'runs'} into ${pieceNamed(second)} like this.` };
    });
  }

  function* goOn(look) {
    while (!look.found) {
      const { done, value } = look.steps.next();
      if (done) look.found = value ?? []; // nothing when it failed before
      else yield;
    }
    return look.found;
  }

  // ---------- springs inside solid material ----------

  // A spring lying on a face may be sunk into it by about its wire, which for a
  // thin wire is up to this share of its sleeve.
  const SUNK = 0.15;

  // Cutting a whole sleeve with a detailed body is slow, so thin lines along it are cut
  // first. Their share can be off by about CLOSE, as they lie at DEPTHS depths in the wire.
  const THREADS = 32;
  const DEPTHS = 8;
  const CLOSE = 0.07;

  // The stretches of thin lines that lie in a body. Cutting them with all of a detailed body is slow, so they are
  // split where they meet the faces near them, and one point tells for each stretch whether it lies inside.
  function linesIn(lines, body) {
    const oc = r.getOC();
    const room = looseBox(lines);
    const [from, tools, splitter] = [new oc.NCollection_List_TopoDS_Shape(), new oc.NCollection_List_TopoDS_Shape(), new oc.BRepAlgoAPI_Splitter()];
    try {
      const faces = body.solids.flatMap((s) => s.faces);
      const near = faces.filter((face) => overlap(looseBox(face), room));
      for (const { wrapped } of near) tools.Append(wrapped);
      let split = lines;
      if (near.length) {
        from.Append(lines.wrapped);
        splitter.SetArguments(from);
        splitter.SetTools(tools);
        splitter.Build();
        split = r.cast(splitter.Shape());
        const long = r.measureLength(lines);
        if (!(Math.abs(r.measureLength(split) - long) < long * 1e-5)) return lines.intersect(body, { simplify: false });
      }
      const isSimple = faces.length <= FEW_FACES && faces.every((face) => face.geomType === 'PLANE');
      const inside = (p) => (isSimple ? null : holdsPoint(meshOf(body), p)) ?? body.solids.some((s) => r.measureDistanceBetween(r.makeVertex(p), s) < TOL);
      return r.makeCompound(split.edges.filter((edge) => inside(edge.pointAt(0.5).toTuple())).map((edge) => edge.clone()));
    } finally {
      [splitter, from, tools].forEach((x) => x.delete());
    }
  }

  // The id of the step whose solid the sleeve lies in, or null when it has room.
  function solidAround(sleeve, lines, groups, made) {
    const bulk = (list) => list.reduce((sum, s) => sum + r.measureVolume(s), 0);
    const full = r.measureLength(lines);
    const room = looseBox(sleeve);
    const near = [...groups].flatMap(([group, { body }]) => (body && overlap(looseBox(body), room) ? [{ group, body }] : []));
    const common = (a, b) => a.intersect(b, { simplify: false });
    // How long the lines still are when the steps `later` have cut them.
    const left = (some, later) => (r.measureLength(some) > TOL ? r.measureLength(trim(some, later)) : 0);
    const inside = new Map(near.map(({ group, body }) => [group, linesIn(lines, body)]));
    const share = [...inside.values()].reduce((sum, s) => sum + r.measureLength(s), 0) / full;
    const held = once(() => new Map(near.map(({ group, body }) => [group, pieces(sleeve.intersect(body))])));
    const sunken = Math.abs(share - SUNK) > CLOSE ? share > SUNK : bulk([...held().values()].flat()) > SUNK * r.measureVolume(sleeve);
    if (!sunken) return null;

    let most = { id: null, long: 0 };
    for (const m of made) {
      if (m.op !== 'add' || m.core || !inside.has(m.group)) continue;
      const later = laterCuts(m, made);
      const long = m.solids().filter((_, i) => overlap(boxesOf(m)[i], room)).reduce((sum, s) => sum + left(common(inside.get(m.group), s), later), 0);
      if (long > most.long) most = { id: m.id, long };
    }
    return most.id;
  }

  // Compares every spring with the bodies as they stand at the end, before the
  // joints turn them. Pauses and forgets as findSticking() does. `filled` gets the steps whose solid they lie in.
  function* findSunkSprings(chains, groups, made, filled) {
    const now = new Map();
    const found = [];
    for (const m of made) {
      if (!m.core) continue;
      let id = null;
      let fresh = false;
      try {
        const room = m.core().map(looseBox);
        const near = (x) => x.op === 'intersect' || boxesOf(x).some((a) => room.some((b) => overlap(a, b)));
        // Only the steps next to the spring count, and all those up to the last one
        // that works on the whole body, such as a shell.
        const around = [...chains.values()].flatMap((chain) => {
          const steps = chain.filter((e) => !e.solid?.core);
          const whole = steps.findLastIndex((e) => !e.solid);
          return steps.filter((e, i) => i <= whole || near(e.solid));
        });
        const key = JSON.stringify([m.key, ...around.map((e) => (e.solid ? mark(e.solid) : e.key))]);
        const known = sunk.find((old) => old.has(key));
        if (known) id = known.get(key);
        else {
          fresh = true;
          m.core().forEach((sleeve, i) => { id ??= solidAround(sleeve, m.threads()[i], groups, made); });
        }
        now.set(key, id);
        if (fresh) (sunk[0] ??= new Map()).set(key, id);
      } catch {
        // the shapes cannot be compared, and the part itself is fine
      }
      if (id) filled.add(id);
      if (id) found.push({ id: m.id, level: 'warning', text: `"${m.id}" lies inside the solid of "${id}": make that body hollow, or move the spring into its space` });
      if (fresh) yield;
    }
    sunk = remember(sunk, now);
    return found;
  }

  // ---------- steps that add nothing ----------

  // What a step is added to: the body before it, or the one its row starts from and the solids that came before it in the row.
  const under = (place) => (place.row?.how === 'fuse' ? [place.row.from.body, ...place.row.parts.flatMap((p) => p.list)] : [bodyOf(place)]);

  // Whether all of a step was solid already. Most steps show by a volume that is already known,
  // by their box or by a point on one of their edges, and only what is left after that is cut with the body. Pauses after each solid it cuts.
  function* addsNothing(m, before, after) {
    const [was, is] = [before.body, after.body].map((body) => volumes.get(body));
    if (is - was > was * 1e-5) return false; // not known for every step, but it saves the slow looks at points
    const around = under(before.held).map((solid) => ({ solid, box: looseBox(solid) }));
    const [low, high] = around.map(({ box }) => box).reduce(join);
    const room = [low.map((v) => v - TOL), high.map((v) => v + TOL)];
    if (!boxesOf(m).every((box) => holds(room, box))) return false;
    // Solid by solid: measured to a compound, a point enclosed in it seems to be away from it.
    const solids = once(() => around.flatMap(({ solid }) => solid.solids.map((s) => ({ solid: s, box: looseBox(s) }))));
    const filled = (p) => solids().some(({ solid, box }) => overlap(box, [p, p]) && r.measureDistanceBetween(r.makeVertex(p), solid) < TOL);
    for (const [i, s] of m.solids().entries()) {
      if (!s.edges.slice(0, LOOKS).every((e) => filled(e.pointAt(0.5).toTuple()))) return false;
      const least = r.measureVolume(s) * 1e-5;
      let left = s;
      for (const { solid, box } of around) {
        if (!overlap(box, boxesOf(m)[i])) continue;
        left = left.cut(solid);
        if (r.measureVolume(left) < least) break;
      }
      if (r.measureVolume(left) >= least) return false;
      yield;
    }
    return true;
  }

  // The one step that all of a hidden step lies in, when that is solid and could take a "hollow", or null. Of several it is
  // the largest. `before` has the steps of the group since its last shell. `repeats` tells whether the two have the same
  // kinds of faces, as a block in a larger block: that is more likely the same material twice than a piece inside.
  function bodyAround(m, before) {
    const bulk = ({ solid }) => solid.solids().reduce((sum, s) => sum + r.measureVolume(s), 0);
    const kinds = (solid) => solid.faces.map((face) => face.geomType).sort().join();
    const around = before.filter(({ f, solid }) => solid?.op === 'add' && !solid.bodies && HOLLOWS.includes(f.type) && !wraps(f));
    for (const { body } of around.map((body) => ({ body, size: bulk(body) })).sort((a, b) => b.size - a.size)) {
      const cuts = before.slice(before.indexOf(body) + 1).flatMap(({ solid }) => (solid && solid.op !== 'add' ? [solid] : []));
      const holder = (s, i) => {
        const [volume, box] = [r.measureVolume(s), boxesOf(m)[i]];
        const t = body.solid.solids().find((one, k) => overlap(boxesOf(body.solid)[k], box) && r.measureVolume(s.cut(one)) < volume * 1e-5);
        // Where a cut had made room, a later step filled it up again, and that one is around it.
        return t && r.measureVolume(trim(s, cuts)) > volume * (1 - 1e-5) ? t : null;
      };
      const holders = m.solids().map(holder);
      if (holders.every(Boolean)) return { id: body.f.id, repeats: m.solids().every((s, i) => kinds(s) === kinds(holders[i])) };
    }
    return null;
  }

  // One warning for all that lies in a solid body. It is at the last of them, as that is what the last answer added.
  function sayFilled(body, ids) {
    const names = ids.map((id) => `"${id}"`);
    const many = names.length > 1;
    const list = many ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
    const rest = many ? 'remove those that are not pieces of their own' : `remove ${list} if it is not a piece of its own`;
    return { id: ids.at(-1), level: 'warning', text: `${list} ${many ? 'lie' : 'lies'} inside the solid of "${body}", which is probably hollow on the real thing: send the step "${body}" again with "hollow", open on the side one looks into, or ${rest}` };
  }

  // Finds the steps that lie in what their group already was. One that a later step cuts into, or
  // that comes before a shell, may show after all. What is found is kept with the step.
  // `filled` has the bodies that springs lie in: what else is in those is a piece inside too, whatever its shape.
  function* findHidden(chains, made, filled) {
    const hidden = [];
    for (const chain of chains.values()) {
      const lastShell = chain.findLastIndex(({ f }) => f.type === 'shell');
      for (const [i, { solid: m, made: after }] of chain.entries()) {
        const before = chain[i - 1]?.made;
        if (i < lastShell || m?.op !== 'add' || !(before?.held.body || before?.held.row)) continue;
        if (after.springs.length > before.springs.length || laterCuts(m, made).length) continue;
        if (m.hidden === undefined) {
          try {
            m.hidden = yield* addsNothing(m, before, after);
            if (m.hidden) m.around = bodyAround(m, chain.slice(lastShell + 1, i));
          } catch {
            m.hidden ??= false; // the shapes cannot be compared, and the part itself is fine
          }
          yield;
        }
        if (m.hidden) hidden.push(m);
      }
    }
    const hollow = new Set([...filled, ...hidden.flatMap(({ around }) => (around && !around.repeats ? [around.id] : []))]);
    const inside = Map.groupBy(hidden, ({ around }) => (hollow.has(around?.id) ? around.id : null));
    return [...inside].flatMap(([body, steps]) => (
      body === null ? steps.map(({ id }) => ({ id, level: 'warning', text: HIDDEN })) : [sayFilled(body, steps.map(({ id }) => id))]));
  }

  // ---------- copies that miss the part ----------

  function missed(f, body, box, list) {
    try {
      const text = findMisses(body(), box, list, f);
      return text ? [{ id: f.id, level: 'warning', text }] : [];
    } catch {
      return []; // the shapes cannot be compared, and the cut itself is fine
    }
  }

  // ---------- letters that miss the part ----------

  // The texts that a step adds or cuts, each as a shape of its own. Also those in "also", which lie in the same sketch.
  const textShapes = (s) => (!s || typeof s !== 'object' ? [] : [...(s.kind === 'text' ? [{ ...s, also: undefined, holes: undefined }] : []), ...[s.also ?? []].flat().flatMap(textShapes)]);

  // The solids of an extrude with another shape in place of its own, one for each copy, twins too.
  const alone = (f, shape, num, box) => copies(tools({ ...f, shape }, num, box, () => {}), f, num);

  const lettersOf = (text, num) => layOut(text.text, num(text.h), text.case).letters.map(({ char }, i) => ({ char, shape: { ...text, [ONLY]: i } }));

  function sayMissed(chars) {
    const names = [...new Set(chars)].map((char) => `"${char}"`);
    const many = names.length > 1;
    return `the letter${many ? 's' : ''} ${many ? `${names.slice(0, -1).join(', ')} and ` : ''}${names.at(-1)} ${many ? 'miss' : 'misses'} the surface: make the text smaller or place it where the body is flat`;
  }

  // From where to where a shape reaches along a direction.
  function reachAlong(shape, dir) {
    const k = dir.findIndex((v) => Math.abs(v) > 1 - 1e-9);
    if (k < 0) {
      const [low, high] = shape.clone().rotate(Math.acos(dir[2]) * 180 / Math.PI, [0, 0, 0], unit(cross(dir, AXES.Z))).boundingBox.bounds;
      return [low[2], high[2]];
    }
    const [low, high] = shape.boundingBox.bounds;
    return dir[k] > 0 ? [low[k], high[k]] : [-high[k], -low[k]];
  }

  // The letters of a cut that take away nothing, or less than half of what they would where the body is flat.
  // `box` gives the box that the texts were turned by, see readable().
  // `list` has the solids that were cut out.
  function missedLetters(f, num, body, box, list) {
    const around = looseBox(body);
    const { dir } = axisOf(f.axis);
    const depth = Math.sign(num(f.depth));
    // The way each copy goes in, as turning and repeating leave it.
    const ways = copies(points(f.at, num).map((at) => r.makeLine(at, add(at, dir, depth))), f, num)
      .map((line) => unit(add(line.endPoint.toTuple(), line.startPoint.toTuple(), -1)));
    const known = lettering.get(list[0]);
    if (list.every((text) => lettering.get(text)?.even && lettering.get(text).body === body)) return []; // see onFlat()
    const sunk = known?.sunk && known.body === body ? new Map(list[0].solids.map((solid, i) => [solid, r.makeCompound(known.sunk[i].map((s) => s.clone()))])) : null;
    // How much of a solid the body fills, along how much of its depth, and whether that goes on to its end.
    const filled = (solid, i) => {
      const none = { share: 0, reach: 0, ends: false };
      if (!overlap(around, looseBox(solid))) return none;
      const shared = sunk?.get(solid) ?? solid.intersect(body);
      const share = r.measureVolume(shared) / r.measureVolume(solid);
      if (!(share > 1e-6)) return none;
      const [[from, to], [low, high]] = [solid, shared].map((s) => reachAlong(s, ways[i]));
      return { share, reach: (high - low) / (to - from), ends: high > to - TOL };
    };
    // Whether a letter takes less than half of what it would where the body is flat.
    const fewest = ({ share, reach, ends }, best) => share <= (ends ? best : reach) / 2;
    if (sunk) {
      const solids = [...sunk.keys()];
      const got = layOut(f.shape.text, num(f.shape.h), f.shape.case).letters.map(({ char, outer }) => ({ char, bits: solids.splice(0, outer.length).map((s) => filled(s, 0)) }));
      const best = Math.max(...got.flatMap(({ bits }) => bits.map(({ reach }) => reach)));
      return got.filter(({ bits }) => bits.every((bit) => fewest(bit, best))).map(({ char }) => char);
    }
    const whole = once(() => alone(f, f.shape, num, box));
    return textShapes(f.shape).flatMap((text) => {
      const { width } = layOut(text.text, num(text.h), text.case);
      // The block around the text comes first: where the body fills it evenly, no letter is in doubt.
      // A flat block tells nothing of letters that go around a wall, so those are all looked at.
      const blocks = wraps(f) ? whole().map(() => ({ share: 0 })) : alone(f, { ...text, kind: 'rect', w: width }, num, box).map(filled);
      const doubt = blocks.flatMap(({ share, reach }, i) => {
        if (share > 0) return share < reach * 0.99 ? [i] : [];
        return blocks.length > 1 && !filled(whole()[i], i).share ? [] : [i]; // a whole copy that misses is told by findMisses()
      });
      if (!doubt.length) return [];
      const letters = lettersOf(text, num).map(({ char, shape }) => ({ char, solids: alone(f, shape, num, box) }));
      return doubt.flatMap((i) => {
        const got = letters.map(({ char, solids }) => ({ char, ...filled(solids[i], i) }));
        const best = Math.max(...got.map(({ reach }) => reach));
        // One that is cut right through takes less where the body is thinner, and is there all the same.
        return got.filter((one) => fewest(one, best)).map(({ char }) => char);
      });
    });
  }

  function missedText(f, num, body, box, list) {
    try {
      const chars = missedLetters(f, num, body(), box, list);
      return chars.length ? [{ id: f.id, level: 'warning', text: sayMissed(chars) }] : [];
    } catch {
      return []; // the shapes cannot be compared, and the cut itself is fine
    }
  }

  // Finds the added letters that touch nothing: each is a piece by itself. Only a group in several
  // pieces can have them, so findLoose() goes first. Pauses after each group it looked at.
  function* findLooseLetters(chains, groups) {
    const found = [];
    for (const [group, made] of groups) {
      const steps = (chains.get(group) ?? []).filter((e) => e.letters?.added);
      if (!steps.length || !made.body || !(made.pieces > 1)) continue;
      if (!made.looseLetters) {
        try {
          made.looseLetters = looseLetters(steps, made.body);
        } catch {
          made.looseLetters = []; // the shapes cannot be compared, and the part itself is fine
        }
        yield;
      }
      found.push(...made.looseLetters);
    }
    return found;
  }

  function looseLetters(steps, body) {
    const pieces = body.solids.map((solid) => ({ solid, box: solid.boundingBox.bounds }));
    const loose = new Set();
    const found = steps.flatMap(({ f, solid, letters: { added } }) => {
      // Making the letters one by one is slow, and none is a piece when no piece fits in the box around the text.
      const [low, high] = boxesOf(solid).reduce(join);
      const around = [low.map((v) => v - TOL), high.map((v) => v + TOL)];
      if (!pieces.some(({ box }) => holds(around, box))) return [];
      const chars = textShapes(f.shape).flatMap((text) => lettersOf(text, added.num)).filter(({ shape }) => {
        const own = alone(f, shape, added.num, added.box).flatMap((s) => s.solids);
        const mine = own.flatMap((s) => {
          const box = s.boundingBox.bounds;
          return pieces.filter((p) => p.box.every((corner, i) => dist(corner, box[i]) < TOL) && volumeOf(p.solid) < r.measureVolume(s) * 1.001);
        });
        mine.forEach((p) => loose.add(p));
        return mine.length;
      }).map(({ char }) => char);
      return chars.length ? [{ id: f.id, level: 'warning', text: sayMissed(chars) }] : [];
    });
    return loose.size < pieces.length ? found : []; // letters by themselves have no body to miss
  }

  // `rows` has the `misses` of each step that cuts several copies, and the `letters` of each that cuts a text.
  function* findMissing(rows) {
    const found = [];
    for (const misses of rows) {
      const fresh = !misses.found;
      found.push(...(misses.found ??= misses.look()));
      if (fresh) yield;
    }
    return found;
  }

  // ---------- public ----------

  // A compound takes over the shapes it is given, so the cached ones go in as copies.
  const together = (list) => (list.length > 1 ? r.makeCompound(list.map((s) => s.clone())) : list[0] ?? null);

  // Why a pocket cannot be made for the group it names, or null when it can. `chains` has what is built so far.
  function noPocket(f, part, chains) {
    if (typeof f.for !== 'string' || !f.for) return 'it needs "for" with the name of the group that sits in it';
    if (f.for === f.group) return `"${f.for}" is its own group: "for" names another piece, the one that sits in the pocket`;
    const steps = part.features.filter((x) => x.group === f.for);
    if (!steps.length) return `there is no group "${f.for}" to make a pocket for`;
    if (steps.every((x) => x.off)) return `all steps of "${f.for}" are hidden, so there is nothing to make a pocket for`;
    if (chains.get(f.for)?.length !== steps.filter((x) => !x.off).length) return `the pockets go round in a circle: "${f.for}" itself has a pocket that waits for this piece, so take one of them out`;
    return null;
  }

  // Keeps the chains of this build. One that is the start of another needs no place of its own.
  function keep(chains, changed) {
    const startsWith = (long, short) => long[short.length - 1] === short.at(-1);
    for (const [group, chain] of chains) {
      const old = cache.get(group)?.chains ?? [];
      const newest = old.find((c) => startsWith(c, chain)) ?? chain;
      cache.set(group, { chains: [newest, ...old.filter((c) => !startsWith(newest, c))].slice(0, KEPT), idle: 0 });
    }
    if (!changed) return;
    for (const [group, kept] of cache) {
      if (!chains.has(group) && ++kept.idle >= KEPT) cache.delete(group);
    }
    const used = new Set([...cache.values()].flatMap(({ chains: kept }) => kept.flat().map((e) => e.key)));
    for (const key of owns.keys()) if (!used.has(key)) owns.delete(key);
    for (const [name, plain] of plains) if (++plain.idle > KEPT) plains.delete(name);
  }

  // The id of the step that made the spot at `point` on a group, or null. The latest step with its own shape there counts, as a
  // hole is cut out of what was there before. Roundings, shells and blends have no shape of their own: theirs is the
  // spot that the body has since that step. `reach` is how far the spot may be off, as it was seen on the mesh.
  function stepAt(point, chain, { turn, stretch, reach }) {
    const off = turn && add(point, turn.shift, -1);
    const home = turn ? [0, 1, 2].map((k) => dot(turn.rows.map((row) => row[k]), off)) : point; // before its joint moved it
    const near = (box, p) => overlap(box, [p.map((v) => v - reach), p.map((v) => v + reach)]);
    // A point within a solid is at no distance from it, so its faces are measured.
    const touchesFace = (shape, p) => near(looseBox(shape), p) && shape.faces.some((face) => near(looseBox(face), p) && r.measureDistanceBetween(r.makeVertex(p), face) < reach);
    const isOn = (s) => {
      const drawn = stretch.get(s);
      return drawn ? near(drawn.box(), point) && touchesFace(drawn.solid(), point) : touchesFace(s, home);
    };
    const own = chain.findLast((e) => e.solid && e.tools?.some(isOn));
    if (own) return own.f.id;
    let since = null;
    for (const { f, made } of chain.toReversed()) {
      if (!made.held.body) continue; // went in together with the steps after it
      if (!touchesFace(made.held.body, home)) break;
      since = f.id;
    }
    return since;
  }

  // Rebuilds each group from the first step that none of its kept chains has. A step that fails is skipped
  // and reported, so one bad fillet never blanks the whole part. `onStep` is told the
  // id of each step just before it is built, and `onRow` is called before several go in at once,
  // which `singly` rules out. With `later`, copies and letters that miss the part, parts
  // that stick out, groups that run through each other, springs without room, steps that add
  // nothing, groups in several pieces, groups that nothing holds, hinges beside their pieces and motors that are too weak are not looked for, and `pieces` is left out:
  // check() does that, and returns only those problems. It is a generator that pauses
  // after each comparison, and may be left there for a newer build.
  // touch() is one more such look, at the ways of the joints. What it found is among the problems
  // of later builds for as long as it holds.
  // `forFile` makes only the bodies that step(), stl(), stlApart(), threeMf() and glb() write, without what the screen
  // shows: those same warnings, the mesh, the sizes and the count of pieces.
  // The groups in `part.aside` are built only for what is made from them, and are not in the result.
  function build(part, { ghosts = [], fine = false, later = false, forFile = false, singly = false, onStep, onRow } = {}) {
    check = touch = pose = nothing;
    faceBoxes.clear();
    pick = () => null;
    sizeOf = () => null;
    masses = () => ({});
    const scope = scopeOf(part);
    const num = (v) => evaluate(v, scope);
    const chains = new Map(); // the steps of each group in this build
    let changed = false; // whether any step had to be built
    const problems = [];
    const toolShapes = {};
    const rows = []; // finds the copies that miss the part, for each step that cuts several
    const stepSolids = []; // in step order, whatever their group
    const steps = part.features.filter((f) => !f.off);
    // The body and springs of each, in step order; steps without a group share the fixed one.
    const groups = new Map(steps.map((f) => [f.group ?? '', madeOf(held(null), [])]));
    const built = new Map(); // step -> its entry
    // Groups that are copied or sit in a pocket go first, and the other steps keep their order.
    const sources = new Set(steps.map(sourceOf).filter(Boolean));
    const turnOf = new Map(groupOrder(steps).map((group, i) => [group, sources.has(group) ? i : Infinity]));
    const first = (f) => turnOf.get(f.group ?? '');
    const order = steps.toSorted((a, b) => (first(a) === first(b) ? 0 : first(a) - first(b)));
    const groupOf = (f) => f.group ?? '';
    // Puts an entry at the end of its group.
    const put = (f, entry) => {
      chains.get(groupOf(f)).push(entry);
      groups.set(groupOf(f), entry.made);
      built.set(f, entry);
    };
    // A copy is made again when any step of the group it is made from changes, and a pocket when one does that counts for its room
    // and is more than a mark, see roomOf() and pocketKeys().
    const sourceFor = (f) => {
      if (f.type === 'cam') {
        try {
          return { wrong: null, drive: camDrive(f, part) };
        } catch (err) {
          return { wrong: reason(err) };
        }
      }
      const refused = { copy: () => copyRefused(f, part.features), pocket: () => noPocket(f, part, chains) }[f.type];
      if (!refused) return null;
      const wrong = refused();
      if (groups.has(sourceOf(f))) mend(sourceOf(f));
      const source = { wrong, made: groups.get(sourceOf(f)), chain: chains.get(sourceOf(f)) };
      if (wrong || f.type !== 'pocket') return source;
      try {
        const gap = num(f.gap);
        return gap > 0 ? { wrong, ...roomOf(source, gap, num) } : source;
      } catch {
        return source; // making the pocket tells what is wrong
      }
    };

    let strict = false; // whether each new body is measured at once, see mend()

    // Makes a step on what its group is so far. With `how` its solids wait for the ones after it.
    function make(f, key, source, how = null) {
      const group = groupOf(f);
      const last = groups.get(group);
      const { row } = last.held;
      const from = row ? row.from : last.held;
      const entry = { key, f, made: last, problems: [], tools: null, solid: null, misses: null, letters: null };
      entry.origin = entry;
      let { springs } = last;
      let next = last.held;
      const wait = how && ((list, probes = () => list) => {
        const mine = { list, probes, sure: null, pocket: f.type === 'pocket' };
        next = held(null, { from, how, parts: [...(row?.parts ?? []), mine] });
        if (how === 'cut' && f.type !== 'pocket' && list.length > 1) {
          const before = once(() => bodyOf(last.held));
          const look = () => (mine.sure === 'all' ? [] : missed(f, before, () => boxOf(before()), list));
          entry.misses = { found: null, look };
        }
        return from.body;
      });
      try {
        const body = step(from.body, f.type === 'cam' ? { ...f, [DRIVE]: source } : f, key, num, (text) => entry.problems.push({ id: f.id, level: 'warning', text }), (list, more) => {
          entry.tools = list;
          entry.solid = { id: f.id, key, group, op: isCut(f) ? 'cut' : (f.op ?? 'add'), roomFor: roomMadeBy(f), ...more };
        }, (list) => {
          springs = [...springs, ...list];
        }, (before, box, list) => {
          if (list.length > 1) entry.misses = { found: null, look: () => missed(f, () => before, box, list) };
        }, chains.get(group), source, wait);
        if (body && body !== from.body && !isReal(body, strict)) throw new Error(BROKEN);
        entry.made = madeOf(body === from.body ? next : held(body), springs);
        if (f.type === 'extrude' && textShapes(f.shape).length) {
          const box = once(() => (wraps(f) && from.body ? roundsOf(from.body) : from.body?.boundingBox.bounds));
          if (f.op === 'cut') entry.letters = { found: null, look: () => missedText(f, num, () => bodyOf(last.held), box, entry.tools) };
          else if ((f.op ?? 'add') === 'add') entry.letters = { added: { num, box } };
        }
        const unknown = unknownFields(f, entry.problems.map((p) => p.text));
        if (unknown) entry.problems.push({ id: f.id, level: 'warning', text: unknown });
      } catch (err) {
        entry.problems.push({ id: f.id, level: 'error', text: reason(err, f) });
        entry.solid = null;
      }
      return entry;
    }

    // Makes the body of a group whose last steps still wait. When they cannot go in at once they are made
    // again one at a time, which tells what is wrong with which. The old entries stay as they are for the chains that have them.
    function settle(group) {
      const { held: place } = groups.get(group);
      if (place.body || !place.row) return;
      onRow?.();
      const body = rowBody(place.row);
      if (body) {
        Object.assign(place, held(body));
        return;
      }
      changed = true;
      const chain = chains.get(group);
      const start = chain.findLastIndex((e) => e.made.held === place.row.from) + 1;
      const again = chain.splice(start);
      const mine = order.filter((f) => groupOf(f) === group).slice(start);
      groups.set(group, chain.at(-1).made);
      again.forEach(({ key }, i) => put(mine[i], make(mine[i], key, sourceFor(mine[i]))));
    }

    // Settles a finished group and makes sure that its body has a volume. That is measured for the screen anyway, so the
    // bodies in between are only measured when it, or one that a step had to measure, has none. Then the
    // steps from the first such body on are made again, and the one that breaks it is refused.
    function mend(group) {
      settle(group);
      const chain = chains.get(group) ?? [];
      const isBad = ({ made: { body } }, measure) => Boolean(body) && !isReal(body, measure);
      if (!chain.some((e, i) => isBad(e, i === chain.length - 1))) return;
      changed = true;
      const start = chain.findIndex((e) => isBad(e, true));
      const again = chain.splice(start);
      const mine = order.filter((f) => groupOf(f) === group).slice(start);
      groups.set(group, chain.at(-1)?.made ?? madeOf(held(null), []));
      strict = true;
      again.forEach(({ key }, i) => {
        if (groups.get(group).held.row) settle(group);
        put(mine[i], make(mine[i], key, sourceFor(mine[i])));
      });
      strict = false;
    }

    for (const [i, f] of order.entries()) {
      const group = groupOf(f);
      if (!chains.has(group)) chains.set(group, []);
      const chain = chains.get(group);
      const uses = [...paramsUsed(f, part)].sort().map((k) => [k, scope[k]]);
      const source = sourceFor(f);
      const sourceKeys = () => {
        if (f.type === 'cam') return source.drive;
        const from = source.chain;
        if (f.type !== 'pocket' || source.wrong || !from) return from?.map((e) => e.key);
        try {
          return pocketKeys(from, num(f.gap), num);
        } catch {
          return from.map((e) => e.key); // making the step tells what is wrong with it
        }
      };
      const beside = isGiven(f.outside) ? chain.find((e) => e.f.id === f.outside)?.key : undefined; // its solids end at the wall of that step
      const keyNow = () => JSON.stringify([f, uses, source && [source.wrong, sourceKeys()], beside]);
      const key = keyNow();
      // Only good while every earlier step of the group came from the same chain. An entry is
      // only ever reused after the very entries it was built on, so the one before tells.
      const at = chain.length;
      let entry = cache.get(group)?.chains.find((old) => old[at]?.key === key && (at === 0 || chain[at - 1] === old[at - 1]))?.[at];
      if (!entry) {
        changed = true;
        if (!isBeside(f)) entry = besideOthers(key, chain, cache.get(group)?.chains ?? []);
      }
      if (!entry) {
        if (part.features.indexOf(f) > 400) throw new Error('too many steps');
        const how = singly ? null : howJoined(f);
        // A ring of cuts in a round body is quicker by itself than in a row, see cutRing() and cutTurned().
        const alone = (shape) => {
          try {
            if (how !== 'cut' || !shape) return false;
            const [ring, turns] = [ringOf(f, num), copyTurnsOf(f, num)];
            return Boolean((ring && slowAndRound(shape, ring)) || (turns && sameAllRound(shape, turns)));
          } catch {
            return false; // making the step tells what is wrong with it
          }
        };
        if (alone(groups.get(group).held.row?.from.body)) settle(group);
        if (!isBeside(f) && groups.get(group).held.row?.how !== how) settle(group);
        const { body, row } = groups.get(group).held;
        // Every step after a changed one is joined again too, so the next one tells whether there is a row.
        const next = order.slice(i + 1).find((x) => groupOf(x) === group && x.type !== 'spring');
        const waits = how && (row || (body && next && howJoined(next) === how && !alone(body)));
        onStep?.(f.id);
        entry = make(f, key, source, waits ? how : null);
        if (f.type === 'pocket') {
          entry.key = keyNow(); // another one when the piece could only be grown with its marks
          if (entry.solid) entry.solid.key = entry.key;
        }
      }
      put(f, entry);
    }
    for (const group of groups.keys()) mend(group);
    for (const f of steps) {
      const entry = built.get(f);
      problems.push(...entry.problems);
      if (entry.tools) toolShapes[f.id] = entry.tools;
      if (entry.solid) stepSolids.push(entry.solid);
      if (entry.misses) rows.push(entry.misses);
      if (entry.letters?.look) rows.push(entry.letters);
      const text = wrongEnd(f, part.features); // hangs on the other steps, so it is not kept with this one
      if (text) problems.push({ id: f.id, level: 'warning', text });
    }
    keep(chains, changed);
    // An intersect that misses leaves a body with nothing in it, which cannot be measured.
    for (const made of groups.values()) made.solid ??= made.body?.solids.length || made.body?.faces.length ? made.body : null;
    const full = [...groups].filter(([group, made]) => (made.solid || made.springs.length) && !part.aside?.includes(group));
    const printed = withoutBought(part);
    masses = once(() => (printed === part ? massesOf(full) : besides(() => {
      build(printed, { forFile: true });
      return masses();
    })));
    if (!forFile) {
      check = function* () {
        const told = new Set();
        const filled = new Set();
        const missing = yield* findMissing(rows);
        const sticking = yield* findSticking(stepSolids, told);
        const through = yield* findRunThrough(groups, chains, told, num);
        for (const p of through) told.add(bothOf(...p.groups));
        return [
          ...missing,
          ...sticking,
          ...through,
          ...yield* findWedged(groups, chains, part, told),
          ...yield* findSunkSprings(chains, groups, stepSolids, filled),
          ...yield* findHidden(chains, stepSolids, filled),
          ...yield* findLoose(groups, part),
          ...yield* findLooseLetters(chains, groups),
          ...yield* findFloating(groups, part),
          ...yield* findBadPivots(groups, part, problems.some((p) => p.level === 'error')),
          ...yield* findBadSockets(groups, part, problems.some((p) => p.level === 'error')),
          ...yield* findShort(groups, part, problems.some((p) => p.level === 'error')),
          ...yield* findNoRoom(groups, chains, told, part),
          ...yield* findWeak(part),
        ];
      };
    }
    if (!later) problems.push(...finish(check()));
    const { turn, joints } = turns(part, num, problems);
    const stretch = stretchSprings(groups, part.features, turn, problems);
    const turned = (group, s) => stretch.get(s)?.solid() ?? turn.get(group)?.move(s) ?? s;
    // Only the exports need the turned bodies, so they are not made before one asks.
    shown = once(() => {
      const bodies = full.map(([group, made]) => ({
        group,
        solids: made.solid ? [turned(group, made.solid)] : [],
        springs: made.springs.map((s) => turned(group, s)),
        joint: joints.get(group) ?? null,
      }));
      const solids = bodies.flatMap((b) => b.solids);
      const springs = bodies.flatMap((b) => b.springs);
      const rest = full.map(([group, made]) => ({ group, made }));
      return { bodies, body: together([...solids, ...springs]), solid: together(solids), springs, rest, placed: joints };
    });
    if (!full.length) return { empty: true, problems, ghosts: {} };
    if (forFile) return { empty: false, problems };

    for (const [, made] of full) {
      const shapes = [...(made.solid ? [made.solid] : []), ...made.springs];
      made.volume ??= shapes.reduce((sum, s) => sum + volumeOf(s), 0);
    }
    // Sized by the unturned part, so that turning a joint keeps the meshes. The quick box
    // will do for that; the exact one is found with the help of the mesh.
    const diag = dist(...full.map(([, made]) => made.loose ??= [...(made.solid ? [made.solid] : []), ...made.springs].map(looseBox).reduce(join)).reduce(join));
    const tolerance = fine ? Math.min(0.02, diag / 4000) : Math.max(diag / 1500, 0.01);
    const meshKey = `${tolerance} ${fine}`;
    for (const [, made] of full) {
      if (made.mesh?.key !== meshKey) made.mesh = { key: meshKey, ...meshGroup(made, tolerance, fine) };
    }
    const shades = shadesOf(part);
    const known = new Set(part.features.map((f) => f.group ?? ''));
    const mesh = joinMeshes(full.map(([name, made]) => {
      const coils = made.mesh.springs.map((m, i) => {
        const s = made.springs[i];
        const drawn = stretch.get(s);
        // One whose turns follow a hinge goes along with its piece until the next build.
        const free = hangs(s, name, known) && (!drawn || drawn.to !== undefined);
        return [...(drawn ? [drawn.mesh(), undefined] : [m, turn.get(name)]), free ? hung(s, name, turn) : null];
      });
      // Those between two pieces come last, so that the rest of the group is in one row.
      return { name, shade: shades.get(name), list: [...made.mesh.body.map((m) => [m, turn.get(name)]), ...coils.filter(([,, free]) => !free), ...coils.filter(([,, free]) => free)] };
    }));
    const box = boxAround(full.map(([group, made]) => {
      const { solid, springs } = movedBoxes(made, turn.get(group), tolerance * 3);
      return { solid, springs: springs.map((b, i) => (stretch.has(made.springs[i]) ? { loose: stretch.get(made.springs[i]).box(), exact: stretch.get(made.springs[i]).box } : b)) };
    }));
    if (part.joints?.length) {
      pose = () => poseLook(part, joints, full, tolerance, chains, num);
      try {
        const look = touchLook(part, joints, full, tolerance, chains, num);
        if (look.found) problems.push(...look.found);
        else touch = () => goOn(look);
      } catch {
        // a tie cannot be worked out, and the part itself is fine
      }
    }
    pick = (group, point) => stepAt(point, chains.get(group) ?? [], { turn: turn.get(group), stretch, reach: tolerance * 2 + TOL });
    sizeOf = (group) => {
      const made = groups.get(group);
      return full.some(([name]) => name === group) ? boxAround([restBoxes(made, tolerance * 3)]) : null;
    };
    const belts = beltLengths(steps.filter((f) => !problems.some((p) => p.id === f.id && p.level === 'error')), num);
    const ghostMeshes = {};
    for (const id of ghosts) {
      if (!toolShapes[id]) continue;
      const { group = '' } = part.features.find((f) => f.id === id);
      ghostMeshes[id] = toolShapes[id].slice(0, 60).flatMap((s) => {
        try {
          if (stretch.has(s)) return [stretch.get(s).mesh()];
          const m = turned(group, s).mesh({ tolerance: tolerance * 3, angularTolerance: 0.5 });
          return [{ vertices: new Float32Array(m.vertices), triangles: new Uint32Array(m.triangles) }];
        } catch {
          return []; // only the highlight is lost, not the part
        }
      });
    }
    return {
      empty: false,
      ...mesh,
      box,
      volume: full.reduce((sum, [, made]) => sum + made.volume, 0),
      ...(!later && { pieces: full.reduce((sum, [, made]) => sum + made.pieces, 0) }),
      ...(belts.length && { belts }),
      bodies: full.filter(([, made]) => made.solid).length, // groups with more than springs
      problems,
      ghosts: ghostMeshes,
    };
  }

  // The volume of each group and the centre of its material, where it stands before its joint moves it: { group: { volume, centre } }.
  function massesOf(full) {
    return Object.fromEntries(full.map(([group, made]) => {
      const all = [...(made.solid ? [made.solid] : []), ...made.springs].map(centredOf);
      const volume = all.reduce((sum, one) => sum + one.volume, 0);
      return [group, { volume, centre: [0, 1, 2].map((k) => all.reduce((sum, one) => sum + one.centre[k] * one.volume, 0) / volume) }];
    }));
  }

  // Runs something that builds another part, and leaves what is known of the last built one as it was.
  function besides(run) {
    const before = [shown, check, touch, pick, sizeOf, masses];
    try {
      return run();
    } finally {
      [shown, check, touch, pick, sizeOf, masses] = before;
    }
  }

  // What to buy for a part, as a list of { part, count }, with the `len` of a part that comes in any length, and the `wide` of a belt.
  // A spring has all its sizes. Builds nothing that shows.
  function toBuy(part) {
    const size = (v) => +v.toFixed(2);
    const scope = scopeOf(part);
    const num = (v) => evaluate(v, scope);
    const steps = part.features.filter((f) => !f.off);
    const namesIn = (list) => list.flatMap((f) => {
      if (f.type === 'copy') return copyRefused(f, part.features) ? [] : namesIn(steps.filter((x) => x.group === f.of));
      try {
        if (isSpring(f)) {
          springLine(f, [0, 0, 0], axisOf(f.axis).dir, num); // throws when it cannot be made
          const [wide, wire, len, asked] = [f.d, f.wire, f.h, f.turns].map(num);
          const legs = isGiven(f.legs) ? f.legs.map(num) : null;
          const one = { part: 'spring', wide: size(wide), wire: size(wire), len: size(len), turns: size(turnsOf({ turns: asked, legs, angle: isGiven(f.angle) ? num(f.angle) : null })), ...(legs && { legs: legs.map(size).sort((a, b) => a - b) }) };
          return distinct(copies(sleeves(f, num), f, num), f).map(() => one); // a coil is slow to make
        }
        const each = isBought(f)
          ? [{ part: f.part, ...(hasLength(f.part) && { len: size(num(f.len)) }) }]
          : beltLengths([f], num).map(({ length }) => ({ part: 'belt', len: +length.toFixed(1), wide: size(Math.abs(num(f.depth))) }));
        return each.length ? place(tools(f, num, null, () => {}), f, num).flatMap(() => each) : [];
      } catch {
        return []; // the page tells that it could not be built
      }
    });
    const found = namesIn(steps.filter((f) => !part.aside?.includes(f.group)));
    return [...Map.groupBy(found, (one) => JSON.stringify(one)).values()].map((all) => ({ ...all[0], count: all.length }));
  }

  // Builds what is printed of a part, for stl(), stlApart() and threeMf(). Gives what is left out of it, as toBuy() does: a belt or a spring is in it.
  function buildToPrint(part) {
    build(withoutBought(part), { forFile: true });
    return toBuy(part).filter((one) => !['belt', 'spring'].includes(one.part));
  }

  const last = () => shown().body;

  // The closed bodies by group, where their joints put them, each with its joint as turns() gives it.
  // Its last `springs` solids are springs.
  const bodies = () => shown().bodies.map(({ group, solids, springs, joint }) => ({ group, body: together([...solids, ...springs]).clone(), springs: springs.length, joint }));

  const productName = (group, name) => (group ? group.replaceAll('_', ' ') : name);

  // One named product for each group, so a CAD program lists the lid as "lid".
  function named(name) {
    if (shown().bodies.length < 2) return [{ shape: last(), name }];
    return bodies().map(({ group, body }) => ({ shape: body, name: productName(group, name) }));
  }

  return {
    build,
    buildToPrint,
    toBuy,
    check: () => check(),
    touch: () => touch(),
    pose: () => pose(),
    pick: (group, point) => pick(group, point),
    sizeOf: (group) => sizeOf(group),
    // What is printed of each group of the last built part, as massesOf() gives it. Measured only when asked for, as that is slow.
    masses: () => masses(),
    step: (name) => r.exportSTEP(named(name), { unit: 'MM', modelUnit: 'MM' }),
    stl,
    stlApart,
    threeMf,
    glb,
    moving,
    body: last,
    bodies,
  };
}
