import { arrived, drive, mechanismOf } from '../src/linkage.js';
import { MOST } from '../src/movement.js';

const CLEAR = 1.5; // how many times more a side must face the camera than the next one

// The side of the part a shot looks at, or null when it shows two about equally.
// Turns the way to the camera back by `rot`, which scripts/photo.html applies as Rx * Ry * Rz.
export function sideOf({ rot = [0, 0, 0], eye, look = [0, 0, 10] }) {
  const way = eye.map((v, k) => v - look[k]);
  for (const [k, deg] of rot.entries()) {
    const [a, b] = [(k + 1) % 3, (k + 2) % 3];
    const [cos, sin] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
    [way[a], way[b]] = [cos * way[a] + sin * way[b], cos * way[b] - sin * way[a]];
  }
  const [x, y, z] = way;
  const [most, next] = [[x > 0 ? 'right' : 'left', x], [y > 0 ? 'back' : 'front', y], [z > 0 ? 'top' : 'bottom', z]]
    .map(([side, v]) => ({ side, v: Math.abs(v) }))
    .sort((p, q) => q.v - p.v);
  return most.v >= CLEAR * next.v ? most.side : null;
}

// Each case is a true part and the turns of talk and pictures that show it. A shot has
// `eye`, `look`, `fov`, `rot` and `rule`, and may also have:
//   pose   where joints stand, in degrees or mm by id, such as { lid_hinge: 80 }; the others stay as in the true part,
//          and pieces that are tied to these go along
//   hide   groups that are left out, such as pieces lifted out, with '' for the steps without a group
//   light  1 is a bright room, as when left out, and about 0.15 a dark one
// A turn may have a `movement`: its `joint` goes from `from` to `to`, in degrees or mm, in so many `seconds`,
// seen by one shot, whose `eye`, `look` and the rest stand beside them. Without a `joint` the whole thing is turned,
// from one `rot` to another. It goes along with what is said, or as one shown without a word when the turn has no `say`.
// A case may also have `told`: a few plain sentences that describe the closed thing with its sizes, enough to model it
// without a picture (--no-pictures). They are one text, said in one go, or a list with one text for each turn.
// A case may have a `look`, what it is made of: `color`, `metalness` and `roughness`, the last two
// from 0 to 1. What is left out is as in scripts/photo.html, a grey metal.
// `ties` make joints move together, in either form that src/linkage.js describes. A part without any has no `ties`.
const P = (features, joints = [], ties = []) => ({
  name: 'truth', params: {}, notes: [], features, joints: joints.map((j) => ({ min: 0, now: 0, ...j })), ...(ties.length && { ties }),
});
const ovals = (...list) => list.map(([h, w, d]) => ({ h, shape: { kind: 'ellipse', w, h: d } }));

/** The part with its joints where `pose` puts them, and with what is tied to them moved along. */
export function posed(part, pose = {}) {
  for (const [id, now] of Object.entries(pose)) {
    const joint = part.joints.find((j) => j.id === id);
    if (!joint) throw new Error(`the pose names "${id}", which is not a joint of the part`);
    if (!(now >= joint.min && now <= joint.max)) throw new Error(`the pose puts "${id}" at ${now}, but it goes from ${joint.min} to ${joint.max}`);
  }
  const values = part.ties?.length ? tiedValues(part, pose) : pose;
  return { ...part, joints: part.joints.map((j) => ({ ...j, now: values[j.id] ?? j.now })) };
}

function tiedValues(part, pose) {
  const mechanism = mechanismOf(part);
  let values = Object.fromEntries(part.joints.map((j) => [j.id, j.now]));
  for (const [id, to] of Object.entries(pose)) {
    const moved = drive(mechanism, values, id, to);
    if (moved.stuck) {
      const why = moved.stuck === id ? 'where the tied pieces lock' : `where "${moved.stuck}" reaches its end`;
      throw new Error(`the pose puts "${id}" at ${to}, but it gets stuck at ${+moved.values[id].toFixed(2)}, ${why}`);
    }
    values = moved.values;
  }
  const pushed = Object.keys(pose).find((id) => !arrived(values[id], pose[id]));
  if (pushed) throw new Error(`the pose puts "${pushed}" at ${pose[pushed]}, but a joint tied to it takes it to ${+values[pushed].toFixed(2)}`);
  return values;
}

/** The part as one shot shows it: posed, and without the groups it hides. */
export function standing(truth, { pose, hide = [] }) {
  const missing = hide.filter((g) => !truth.features.some((f) => (f.group ?? '') === g));
  if (missing.length) throw new Error(`the shot hides "${missing.join('", "')}", which is not a group of the part`);
  const part = posed(truth, pose);
  return { ...part, features: part.features.filter((f) => !hide.includes(f.group ?? '')) };
}

/** The frames that show a movement, evenly spread: `at`, the time in ms, and the shot. */
export const framesOf = ({ joint, from, to, seconds, ...shot }) => Array.from({ length: MOST }, (_, i) => {
  const done = i / (MOST - 1);
  const between = (a, b) => a + (b - a) * done;
  const place = joint ? { pose: { ...shot.pose, [joint]: between(from, to) } } : { rot: from.map((deg, k) => between(deg, to[k])) };
  return { at: done * seconds * 1000, shot: { ...shot, ...place } };
});

/** The turns of a run without pictures: what the case has in `told`, or else the words of its turns. */
export function wordTurns({ told, turns }) {
  return (told ? [told].flat() : turns.map((t) => t.say).filter(Boolean)).map((say) => ({ say }));
}

const TURNED_OVER = { from: [0, 0, 0], to: [180, 0, 0], seconds: 2, eye: [50, -120, 210], look: [0, 0, 14] };

export const CASES = [
  {
    // Everything is said out loud; pictures only show the layout.
    name: 'bracket-spoken',
    truth: P([
      { id: 'l', type: 'extrude', axis: '+X', both: true, depth: 60, shape: { kind: 'path', start: [-20, 0], to: [[20, 0], [20, 35], [16, 35], [16, 4], [-20, 4]] } },
      { id: 'h', type: 'hole', axis: '-Z', at: [20, -6, 4], d: 6, repeat: { mirror: 'X' } },
      { id: 'u', type: 'hole', axis: '-Y', at: [0, 20, 22], d: 10 },
      { id: 'r', type: 'fillet', r: 5, edges: [{ dir: 'Z', y: -20 }, { dir: 'Y', z: 35 }] },
    ]),
    turns: [
      { say: "ok this is an L bracket it's sixty millimeters wide and the bottom leg sticks out 40 and it's 35 tall", shots: [{ eye: [130, -230, 170] }] },
      { say: "it's bent out of four mil plate so 4 mm thick everywhere. there's two holes in the bottom leg, six millimeters", shots: [{ eye: [0, -200, 260] }, { eye: [150, -180, 120] }] },
      { say: 'the holes are 40 apart, centered left to right, and 14 from the front edge. and one ten millimeter whole in the back leg, in the middle, 22 up from the bottom', shots: [{ eye: [20, -270, 90] }] },
      { say: 'the outside corners are all rounded, radius five', shots: [{ eye: [130, -230, 170] }] },
    ],
  },
  {
    // Turned part, inches, some sizes only on the ruler.
    name: 'flange-inches',
    units: 'in',
    truth: P([
      { id: 'f', type: 'cylinder', d: 50.8, h: 6.35 },
      { id: 'hub', type: 'cylinder', d: 25.4, h: 25.4 },
      { id: 'bore', type: 'hole', at: [0, 0, 25.4], d: 12.7 },
      { id: 'bolts', type: 'hole', at: [19.05, 0, 6.35], d: 5, repeat: { circle: { count: 4 } } },
    ]),
    turns: [
      { say: "this is a flange with a hub on it. two inches across the flange, quarter inch thick, and the hub is an inch in diameter and the whole thing's one inch tall", shots: [{ eye: [90, -180, 150] }] },
      { say: 'half inch bore straight through, and four screw holes evenly spaced on an inch and a half bolt circle', shots: [{ eye: [0, -60, 260] }, { eye: [90, -180, 150] }] },
      { say: 'here is the ruler across one of the little holes', shots: [{ eye: [19, -10, 130], look: [19, 0, 6], fov: 16, rot: [0, 0, 0], rule: { len: 60, at: [16.5, 0, 6.4] } }] },
    ],
  },
  {
    // No numbers spoken at all: every size has to come off the ruler.
    name: 'plate-ruler-only',
    truth: P([
      { id: 'p', type: 'extrude', depth: 6, shape: { kind: 'rect', w: 80, h: 46, r: 6 } },
      { id: 's', type: 'extrude', op: 'cut', depth: 6, shape: { kind: 'slot', len: 36, w: 10 } },
      { id: 'h', type: 'hole', at: [[-31, 0, 6], [31, 0, 6]], d: 7 },
    ]),
    turns: [
      { say: 'this is a flat plate with a slot and two holes, ruler is along the long side', shots: [{ eye: [0, -40, 260], look: [0, -8, 0], rule: { len: 150, at: [-40, -24, 0] } }] },
      { say: 'now the ruler is across the short side', shots: [{ eye: [10, -30, 260], look: [10, 0, 0], rule: { len: 150, at: [41, -23, 0], rot: [0, 0, 90] } }] },
      { say: 'and this is how thick it is, standing on its edge', shots: [{ rot: [90, 0, 0], eye: [0, -30, 170], look: [0, 0, 40], fov: 18, rule: { len: 60, at: [-3, -3, 46.2] } }] },
      { say: 'ruler over the slot, then the hole', shots: [{ eye: [0, -20, 190], look: [0, 0, 6], fov: 26, rule: { len: 60, at: [-18, 0, 6.2] } }, { eye: [31, -10, 130], look: [31, 0, 6], fov: 18, rule: { len: 60, at: [27.5, 0, 6.2] } }] },
    ],
  },
  {
    // A box with a hinged lid: shut, open, and both in a dark room.
    name: 'hinged-box',
    truth: P([
      { id: 'body', type: 'extrude', depth: 24, shape: { kind: 'rect', w: 70, h: 44, r: 3 } },
      { id: 'hollow', type: 'shell', t: 2.5, open: ['+Z'] },
      { id: 'lid', type: 'extrude', group: 'lid', at: [0, 0, 24], depth: 4, shape: { kind: 'rect', w: 70, h: 44, r: 3 } },
    ], [{ id: 'lid_hinge', group: 'lid', axis: '-X', at: [0, 22, 24], max: 110 }]),
    turns: [
      { say: "this is a little box with a lid, it's seventy wide, forty four deep and 28 tall when it's shut", shots: [{ eye: [110, -190, 130] }] },
      { say: 'the lid is hinged at the back and opens like this', shots: [{ eye: [110, -190, 150], look: [0, 0, 28], pose: { lid_hinge: 80 } }] },
      { shots: [{ eye: [110, -190, 150], look: [0, 0, 28], pose: { lid_hinge: 80 }, light: 0.15 }, { eye: [110, -190, 130], light: 0.15 }] },
    ],
  },
  // From here on the shape is the challenge: no ruler, no sizes in the words.
  // The first pictures come with the words, the rest as the part is turned.
  {
    // A strap that holds a pipe to a wall: an arch between two flat ears.
    name: 'shape-saddle-clamp',
    truth: P([
      { id: 'strap', type: 'extrude', axis: '+Y', both: true, depth: 22, shape: { kind: 'path', start: [-36, 0], to: [[-36, 3], [-17, 3], [-17, 10], { arc: [17, 10], via: [0, 27] }, [17, 3], [36, 3], [36, 0], [14, 0], [14, 10], { arc: [-14, 10], via: [0, 24] }, [-14, 0]] } },
      { id: 'h', type: 'hole', at: [26, 0, 3], d: 6 },
      { id: 's', type: 'extrude', op: 'cut', at: [-26, 0, 0], depth: 3, shape: { kind: 'slot', len: 11, w: 6 } },
      { id: 'r', type: 'fillet', r: 5, edges: [{ dir: 'Z', x: -36 }, { dir: 'Z', x: 36 }] },
    ]),
    turns: [
      { say: 'okay model this', shots: [{ eye: [100, -170, 110] }, { eye: [0, -230, 14], look: [0, 0, 13], fov: 24 }] },
      { shots: [{ eye: [0, -40, 220], look: [0, 0, 5], fov: 26 }, { eye: [-120, 150, 80] }] },
    ],
  },
  {
    // A shelf bracket stiffened by a triangular rib, with slots to adjust it.
    name: 'shape-gusset-bracket',
    truth: P([
      { id: 'l', type: 'extrude', axis: '+X', both: true, depth: 50, shape: { kind: 'path', start: [-30, 0], to: [[30, 0], [30, 50], [25, 50], [25, 5], [-30, 5]] } },
      { id: 'g', type: 'extrude', axis: '+X', both: true, depth: 5, shape: { kind: 'path', start: [26, 4], to: [[-18, 4], [-18, 5], [25, 42], [26, 42]] } },
      { id: 's', type: 'extrude', op: 'cut', at: [16, -8, 0], depth: 5, shape: { kind: 'slot', len: 18, w: 7, angle: 90 }, repeat: { mirror: 'X' } },
      { id: 'h', type: 'hole', axis: '+Y', at: [15, 25, 36], d: 6.5, repeat: { mirror: 'X' } },
      { id: 'r', type: 'fillet', r: 8, edges: { dir: 'Y', z: 50 } },
      { id: 'q', type: 'fillet', r: 4, edges: { dir: 'Z', y: -30 } },
    ]),
    turns: [
      { say: 'this is the part, model this for me', shots: [{ eye: [130, -210, 140], look: [0, 0, 20] }, { eye: [230, 0, 25], look: [0, 0, 24], fov: 26 }] },
      { shots: [{ eye: [0, -90, 250], look: [0, 0, 10], fov: 26 }, { eye: [-110, 210, 100], look: [0, 0, 20] }] },
    ],
  },
  {
    // A two-speed V-belt pulley with a hub, a keyed bore and a set screw.
    name: 'shape-stepped-pulley',
    truth: P([
      { id: 'body', type: 'revolve', profile: [[0, 0], [40, 0], [40, 3], [33, 6], [33, 9], [40, 12], [40, 15], [27, 15], [27, 18], [20, 21], [20, 24], [27, 27], [27, 30], [13, 30], [13, 42], [0, 42]] },
      { id: 'bore', type: 'hole', at: [0, 0, 42], d: 12 },
      { id: 'key', type: 'extrude', op: 'cut', depth: 42, shape: { kind: 'rect', w: 4, h: 5, c: [0, 5.5] } },
      { id: 'set', type: 'hole', axis: '+Y', at: [0, -13, 36], d: 4, depth: 10 },
    ]),
    told: [
      "it's a pulley for V belts with two steps, a big one at the bottom and a smaller one on top of it, all turned from one piece",
      'the big step is 80 millimeters across and 15 thick, the small one is 54 across and also 15 thick',
      'each step has one V groove around its rim, 7 deep, 9 wide at the outside and 3 wide at the bottom, in the middle of the step',
      'on top of the small step there is a round hub, 26 across and 12 tall',
      'a 12 millimeter bore goes straight through the middle, and it has a keyway along its whole length, 4 wide, that reaches 8 from the center',
      'and there is a 4 millimeter set screw hole in the side of the hub, halfway up, going into the bore right across from the keyway',
    ],
    turns: [
      { say: 'can you model this', shots: [{ eye: [90, -200, 130], look: [0, 0, 18] }, { eye: [0, -260, 21], look: [0, 0, 20], fov: 24 }] },
      { shots: [{ eye: [0, -40, 260], look: [0, 0, 20], fov: 24 }, { rot: [180, 0, 0], eye: [90, -190, 150], look: [0, 0, 18] }] },
    ],
  },
  {
    // The bottom half of a small electronics case: thin walls, posts, openings.
    name: 'shape-open-case',
    truth: P([
      { id: 'body', type: 'extrude', depth: 24, shape: { kind: 'rect', w: 80, h: 56, r: 6 } },
      { id: 'hollow', type: 'shell', t: 2.5, open: ['+Z'] },
      { id: 'posts', type: 'cylinder', at: [34, 22, 1], d: 8, h: 17, repeat: [{ mirror: 'X' }, { mirror: 'Y' }] },
      { id: 'screws', type: 'hole', at: [34, 22, 18], d: 3, depth: 12, repeat: [{ mirror: 'X' }, { mirror: 'Y' }] },
      { id: 'cable', type: 'extrude', op: 'cut', axis: '+X', at: [35, 0, 0], depth: 10, shape: { kind: 'rect', w: 14, h: 12, c: [0, 19] } },
      { id: 'vents', type: 'extrude', op: 'cut', depth: 3, shape: { kind: 'slot', len: 30, w: 4 }, repeat: { linear: { count: 3, step: [0, 9, 0], centered: true } } },
    ]),
    told: [
      "it's the bottom half of a small electronics case, a box that is open at the top, 80 millimeters long, 56 wide and 24 tall",
      'the four upright corners are rounded with a 6 millimeter radius, and the walls and the floor are 2.5 thick',
      'inside there is a round post in each corner, 8 across, its center 6 in from both outer walls, and the tops are 18 above the underside of the case',
      'each post has a 3 millimeter screw hole from the top, 12 deep',
      'the short wall on the right has a notch for a cable in the middle of its top edge, 14 wide and 11 deep',
      'and the floor has three vent slots right through it, 30 long and 4 wide with round ends, along the length of the case, centered and 9 apart from middle to middle',
    ],
    turns: [
      { say: "here's a part, go ahead and model this", shots: [{ eye: [110, -190, 180], look: [0, 0, 8] }, { eye: [0, -30, 290], look: [0, 0, 5], fov: 24 }] },
      { shots: [{ eye: [240, -50, 60], look: [0, 0, 12], fov: 26 }, { rot: [180, 0, 0], eye: [100, -180, 150], look: [0, 0, 8] }] },
    ],
  },
  {
    // A clevis lever: a bored round end, a tapered arm with pockets, a fork.
    // Slanted views, then one from straight above and one of the underside,
    // the only one that shows the lower pocket.
    name: 'shape-clevis-lever',
    truth: P([
      { id: 'boss', type: 'cylinder', at: [-35, 0, 0], d: 24, h: 20 },
      { id: 'arm', type: 'extrude', at: [0, 0, 6], depth: 8, shape: { kind: 'path', start: [-35, -9], to: [[28, -6], [28, 6], [-35, 9]] } },
      { id: 'fork', type: 'extrude', axis: '+Y', both: true, depth: 16, shape: { kind: 'path', start: [24, 0], to: [[40, 0], { arc: [40, 20], via: [50, 10] }, [24, 20]] } },
      { id: 'gap', type: 'extrude', op: 'cut', axis: '+Y', both: true, depth: 6, shape: { kind: 'rect', w: 24, h: 24, c: [44, 10] } },
      { id: 'pin', type: 'hole', axis: '+Y', at: [40, -8, 10], d: 8 },
      { id: 'bore', type: 'hole', at: [-35, 0, 20], d: 12 },
      { id: 'pockets', type: 'extrude', op: 'cut', at: [[0, 0, 11.5], [0, 0, 5.5]], depth: 3, shape: { kind: 'path', start: [-19, -5, 2], to: [[18, -3.5, 2], [18, 3.5, 2], [-19, 5, 2]] } },
    ]),
    turns: [
      { say: 'okay so model this one', shots: [{ eye: [110, -170, 130], look: [5, 0, 8] }, { eye: [200, -70, 70], look: [5, 0, 8] }] },
      { shots: [{ eye: [-110, -150, 100], look: [0, 0, 8] }, { eye: [0, -30, 240], look: [5, 0, 8], fov: 28 }, { rot: [180, 0, 0], eye: [-40, -60, 210], look: [2, 0, 10], fov: 28 }] },
    ],
  },
  {
    // A pebble-shaped case with a hinged lid. Two pieces with a round head on a
    // stem stand in a plate inside and lift out. Shown closed, open, emptied,
    // the pieces by themselves, and closed again.
    name: 'shape-pebble-case',
    truth: P([
      { id: 'bowl', type: 'loft', ruled: false, sections: ovals([0, 44, 28], [8, 60, 41], [18, 66, 46], [26, 66, 46]) },
      { id: 'space', type: 'loft', op: 'cut', ruled: false, sections: ovals([2, 43, 27], [8, 56, 37], [18, 62, 42], [26, 62, 42]) },
      { id: 'plate', type: 'extrude', at: [0, 0, 16], depth: 2, shape: { kind: 'ellipse', w: 63.5, h: 43.5 } },
      { id: 'wells', type: 'hole', at: [14, 0, 18], d: 8, depth: 2, repeat: { mirror: 'X' } },
      { id: 'cover', type: 'loft', group: 'lid', at: [0, 0, 26.4], ruled: false, sections: ovals([0, 66, 46], [6, 61, 42], [13, 42, 27]) },
      { id: 'cover_space', type: 'loft', op: 'cut', group: 'lid', at: [0, 0, 26.4], ruled: false, sections: ovals([0, 62, 42], [6, 56, 37], [11, 41, 26]) },
      { id: 'left_stem', type: 'cylinder', group: 'left', at: [-14, 0, 5], d: 6, h: 18 },
      { id: 'left_head', type: 'sphere', group: 'left', at: [-14, 0, 24.6], d: 15 },
      { id: 'right_stem', type: 'cylinder', group: 'right', at: [14, 0, 5], d: 6, h: 18 },
      { id: 'right_head', type: 'sphere', group: 'right', at: [14, 0, 24.6], d: 15 },
    ], [{ id: 'lid_hinge', group: 'lid', axis: '-X', at: [0, 23, 26.4], min: 0, max: 110, now: 0 }]),
    turns: [
      { say: 'okay model this little case', shots: [{ eye: [100, -180, 100], look: [0, 0, 18] }, { eye: [0, -230, 22], look: [0, 0, 20], fov: 24 }] },
      { shots: [{ eye: [0, -30, 240], look: [0, 0, 18], fov: 24 }, { eye: [-230, 20, 40], look: [0, 0, 20], fov: 24 }] },
      { say: 'it opens like this', shots: [{ pose: { lid_hinge: 95 }, eye: [70, -190, 130], look: [0, 8, 32] }, { pose: { lid_hinge: 95 }, eye: [230, -40, 60], look: [0, 10, 34] }] },
      { say: 'and these two pieces lift out', shots: [{ pose: { lid_hinge: 95 }, hide: ['left', 'right'], eye: [30, -140, 190], look: [0, 6, 26] }, { pose: { lid_hinge: 95 }, hide: ['left'], eye: [-80, -180, 130], look: [0, 8, 32] }, { hide: ['', 'lid'], rot: [90, 0, 0], eye: [40, -150, 110], look: [0, -18, 6], fov: 26 }] },
      { shots: [{ light: 0.3, eye: [-110, -170, 90], look: [0, 0, 18] }, { rot: [25, -20, 30], eye: [90, -190, 110], look: [0, 0, 24] }, { rot: [150, 15, 0], eye: [-60, -200, 120], look: [0, -10, 24] }] },
    ],
  },
  {
    // Two pieces that move: a hollow box and its lid, which stands open in every picture.
    name: 'shape-hinged-box',
    truth: {
      ...P([
        { id: 'box', type: 'extrude', depth: 25, shape: { kind: 'rect', w: 60, h: 40 }, hollow: { t: 2.5, open: ['+Z'] } },
        { id: 'barrel', type: 'cylinder', axis: '+X', at: [-15, 22, 25], d: 5, h: 30 },
        { id: 'notch', type: 'extrude', op: 'cut', axis: '+Y', at: [0, -21, 0], depth: 5, shape: { kind: 'rect', w: 16, h: 12, c: [0, 25] } },
        { id: 'lid', type: 'extrude', group: 'lid', at: [0, -0.5, 25], depth: 8, shape: { kind: 'rect', w: 60, h: 39 }, hollow: { t: 2, open: ['-Z'] } },
        { id: 'tab', type: 'extrude', group: 'lid', at: [0, -22.5, 27], depth: 4, shape: { kind: 'rect', w: 12, h: 6 } },
      ]),
      joints: [{ id: 'lid_hinge', group: 'lid', axis: '-X', at: [0, 22, 25], min: 0, max: 110, now: 75 }],
    },
    turns: [
      { say: "here's a small box with a hinged lid, go ahead and model this", shots: [{ eye: [120, -190, 130], look: [0, 5, 28] }, { eye: [0, -110, 230], look: [0, 5, 20] }] },
      { shots: [{ eye: [240, -20, 60], look: [0, 10, 30], fov: 28 }, { eye: [-120, 190, 110], look: [0, 10, 28] }] },
    ],
  },
  {
    // A pebble that opens: a hinged lid, and two rounded pieces that lift out of their pockets.
    name: 'shape-egg-case',
    told: 'This is a case shaped like a smooth flat pebble, 72 mm wide, 54 deep and about 30 tall, with a small flat on the bottom to stand on. '
      + 'It is split level 16.5 mm above the bottom, and the upper part is a hollow lid with a wall of about 2.5 mm that swings up on a 20 mm long hinge pin at the back. '
      + 'The lower part is solid, with a shallow thumb dent in the middle of the front rim and two pockets side by side, 30 mm apart from centre to centre. '
      + 'In each pocket sits an egg-shaped piece, 18 mm wide, 24 deep and 18 tall, with a 9 mm ball growing out of its side towards the middle and the front. '
      + 'The two pieces mirror each other, stand half out of their pockets when the lid is open, and lift straight up.',
    truth: P([
      { id: 'pebble', type: 'sphere', at: [0, 0, 14.5], size: [72, 54, 32] },
      { id: 'above', type: 'extrude', op: 'cut', at: [0, 0, 16.5], depth: 20, shape: { kind: 'rect', w: 80, h: 60 } },
      { id: 'foot', type: 'extrude', op: 'cut', axis: '-Z', depth: 5, shape: { kind: 'rect', w: 80, h: 60 } },
      { id: 'pin', type: 'cylinder', axis: '+X', at: [-10, 27, 16.5], d: 4, h: 20 },
      { id: 'dent', type: 'sphere', op: 'cut', at: [0, -30, 16.5], d: 14 },
      { id: 'pockets', type: 'sphere', op: 'cut', at: [15, 0, 16.5], size: [19, 25, 19], repeat: { mirror: 'X' } },
      { id: 'nooks', type: 'sphere', op: 'cut', at: [8, -7, 16.5], d: 10, repeat: { mirror: 'X' } },
      { id: 'lid', type: 'sphere', group: 'lid', at: [0, 0, 14.5], size: [72, 54, 32] },
      { id: 'lid_space', type: 'sphere', op: 'cut', group: 'lid', at: [0, 0, 14.5], size: [67, 49, 27] },
      { id: 'below', type: 'extrude', op: 'cut', group: 'lid', axis: '-Z', at: [0, 0, 16.5], depth: 20, shape: { kind: 'rect', w: 80, h: 60 } },
      { id: 'pin_gap', type: 'cylinder', op: 'cut', group: 'lid', axis: '+X', at: [-10.5, 27, 16.5], d: 5, h: 21 },
      { id: 'egg', type: 'sphere', group: 'right', at: [15, 0, 16.5], size: [18, 24, 18] },
      { id: 'ball', type: 'sphere', group: 'right', at: [8, -7, 16.5], d: 9 },
      { id: 'left_egg', type: 'copy', group: 'left', of: 'right', mirror: 'X' },
    ], [
      { id: 'lid_hinge', group: 'lid', axis: '-X', at: [0, 27, 16.5], max: 100 },
      { id: 'right_lift', type: 'slide', group: 'right', axis: '+Z', max: 40 },
      { id: 'left_lift', type: 'slide', group: 'left', axis: '+Z', max: 40 },
    ]),
    turns: [
      { say: 'okay model this little case', shots: [{ eye: [100, -170, 110], look: [0, 0, 14] }, { eye: [0, -230, 20], look: [0, 0, 15], fov: 26 }] },
      { say: 'it opens, and these two come out', shots: [{ eye: [70, -170, 150], look: [0, 8, 28], pose: { lid_hinge: 95 } }, { eye: [0, -60, 250], look: [0, 12, 20], fov: 28, pose: { lid_hinge: 95 } }, { eye: [90, -210, 120], look: [0, 5, 32], pose: { lid_hinge: 95, right_lift: 32, left_lift: 18 } }] },
      { shots: [{ rot: [180, 0, 0], eye: [60, -130, 170], look: [0, 0, 14] }, { rot: [20, -25, 30], eye: [80, -190, 130], look: [0, 0, 35], pose: { lid_hinge: 70 }, light: 0.2 }, { eye: [-120, 170, 90], look: [0, 0, 14], light: 0.15 }] },
    ],
  },
  {
    // A computer mouse: one smooth body, higher at the back, with a wheel between its buttons.
    name: 'shape-mouse',
    told: 'This is a computer mouse, 108 mm long, about 64 wide and 37 tall, with a flat bottom and one smooth arched back that is highest a little behind the middle. '
      + 'It is about 56 mm wide at the front, 55 at the waist and widest near the back, seen from above both ends are rounded, the back one more, and its sides stand upright for 7 mm at the ends and 17 in the middle, with the top arching over from there to about 15 mm high at both ends. '
      + 'A groove 1.5 mm wide and 2 to 3 deep runs along the middle of the top from the front edge to just before the highest point and parts the two buttons. '
      + 'A wheel 22 mm across and 7 wide sits upright in a slot in that groove, 30 mm ahead of the middle, turns on a pin that runs left to right and stands about 4 mm out of the top. '
      + 'The bottom has a round sensor hole, 8 mm wide and 3 deep, in the middle and a thin sliding pad, 30 by 6 mm, near each end.',
    truth: P([
      { id: 'body', type: 'loft', axis: '+Y', ruled: false, sections: [[-54, 28, 7, 15], [-28, 27.5, 12, 26], [4, 28, 17, 36], [30, 32, 15, 34], [54, 29, 6, 16]]
        .map(([h, x, side, top]) => ({ h, shape: { kind: 'path', start: [-x, 0], to: [[x, 0], [x, side], { arc: [-x, side], via: [0, top] }] } })) },
      { id: 'outline', type: 'extrude', op: 'intersect', depth: 45, shape: { kind: 'path', start: [-33, -44], to: [{ arc: [33, -44], via: [0, -54] }, [33, 28], { arc: [-33, 28], via: [0, 54] }] } },
      { id: 'groove', type: 'extrude', op: 'cut', axis: '+X', both: true, depth: 1.5, shape: { kind: 'path', start: [-56, 12], to: [{ curve: [[-28, 24], [-4, 32.5]] }, [-4, 45], [-56, 45]] } },
      { id: 'slot', type: 'extrude', op: 'cut', at: [0, -30, 5], depth: 40, shape: { kind: 'slot', len: 27, w: 9, angle: 90 } },
      { id: 'sensor', type: 'hole', axis: '+Z', at: [0, 0, 0], d: 8, depth: 3 },
      { id: 'pads', type: 'extrude', axis: '-Z', at: [[0, -40, 0.5], [0, 38, 0.5]], depth: 1.3, shape: { kind: 'slot', len: 30, w: 6 } },
      { id: 'wheel', type: 'cylinder', group: 'wheel', axis: '+X', at: [-3.5, -30, 18], d: 22, h: 7, round: 1.5 },
    ], [{ id: 'wheel_turn', group: 'wheel', axis: '+X', at: [0, -30, 18], max: 360 }]),
    turns: [
      { say: "here's a mouse, model this", shots: [{ eye: [130, -200, 140], look: [0, 0, 14] }, { eye: [260, 0, 24], look: [0, 0, 18], fov: 28 }] },
      { say: 'and from the other sides', shots: [{ eye: [0, -40, 290], look: [0, 0, 15], fov: 28 }, { eye: [0, -270, 40], look: [0, 0, 18], fov: 24 }, { rot: [180, 0, 0], eye: [70, -120, 230], look: [0, 0, 18] }] },
      { shots: [{ rot: [25, 20, -35], eye: [60, -220, 160], look: [0, 0, 40], light: 0.2 }, { eye: [-140, 190, 110], look: [0, 0, 14], light: 0.15 }] },
    ],
  },
  {
    // A thin bottle with a curved shoulder, and a cap that pulls off upwards.
    name: 'shape-bottle',
    told: 'This is a small round bottle, 44 mm across and 86 mm tall, hollow, with walls 1.5 mm thick and open at the top. The sides go straight up for 45 mm, then the shoulder curves in smoothly to a straight neck 18 mm across that starts 72 mm up. A round cap, 22 mm across and 14 mm tall, sits over the neck and reaches 2 mm above it. The cap is a separate piece, hollow and open underneath, and it slides straight up to come off.',
    truth: P([
      { id: 'bottle', type: 'revolve', profile: [[0, 0], [22, 0, 3], [22, 45], { curve: [[19, 58], [11.5, 66], [9, 72]], smooth: true }, [9, 86], [0, 86]], hollow: { t: 1.5, open: ['+Z'] } },
      { id: 'cap', type: 'cylinder', group: 'cap', at: [0, 0, 74], d: 22, h: 14, hollow: { t: 1.8, open: ['-Z'] } },
    ], [{ id: 'cap_slide', type: 'slide', group: 'cap', axis: '+Z', max: 40 }]),
    turns: [
      { say: 'okay model this bottle', shots: [{ eye: [130, -240, 130], look: [0, 0, 44] }, { eye: [0, -290, 46], look: [0, 0, 44], fov: 26 }] },
      { say: 'the cap comes off', shots: [{ eye: [130, -250, 150], look: [0, 0, 62], pose: { cap_slide: 36 } }, { eye: [-110, -150, 250], look: [0, 0, 60], pose: { cap_slide: 40 } }] },
      { shots: [{ rot: [60, 0, 25], eye: [60, -260, 130], look: [15, -30, 25], pose: { cap_slide: 30 } }, { rot: [180, 0, 0], eye: [90, -210, 190], look: [0, 0, 44] }, { eye: [-150, 220, 90], look: [0, 0, 44], light: 0.15 }] },
    ],
  },
  {
    // A thin round bowl on a wire handle that bends up and then over.
    name: 'shape-spoon',
    told: 'This is a spoon with a round, shallow bowl, 36 mm across and 9 mm deep, like a piece of a ball. The bowl is open at the top and only 1.4 mm thick. The handle is a solid round rod, 4 mm thick, that starts at the rim of the bowl and goes straight away from it for 88 mm. Seen from the side it is one smooth bend: it rises to about 32 mm above the bottom of the bowl and dips by 3 mm at its end.',
    truth: P([
      { id: 'bowl', type: 'revolve', profile: [[0, 0], { arc: [18, 9], via: [10.062, 2.375] }, [16.216, 9], { arc: [0, 1.4], via: [8.954, 3.394] }] },
      { id: 'handle', type: 'tube', d: 4, smooth: true, path: [[17, 0, 7], [35, 0, 12], [60, 0, 26], [85, 0, 32], [105, 0, 29]] },
    ]),
    turns: [
      { say: 'can you model this spoon', shots: [{ eye: [110, -190, 130], look: [42, 0, 14] }, { eye: [44, -250, 18], look: [44, 0, 16], fov: 28 }] },
      { shots: [{ eye: [44, -40, 260], look: [44, 0, 10], fov: 28 }, { eye: [-110, -120, 100], look: [35, 0, 12] }] },
      { shots: [{ rot: [180, 0, 0], eye: [110, -180, 140], look: [42, 0, 14] }, { rot: [35, 0, 20], eye: [60, -220, 120], look: [40, 10, 20], light: 0.15 }] },
    ],
  },
  {
    // Two arms on a pin at one end, with a coil spring between them.
    name: 'shape-clip',
    told: 'This is a clip made of two flat arms, one above the other, 74 mm long, 16 mm wide and 16 mm tall when shut. Each arm is 4 mm thick, and at the front end each has a jaw 8 mm long that reaches towards the other until they meet. At the back the lower arm has two round ears, and the upper arm turns up between them on a 3 mm pin that runs across the width. A coil spring stands upright between the arms, about halfway along, 9 mm across with five turns of 0.8 mm wire. The upper arm is a separate piece and swings up by 40 degrees, and the spring stays on the lower arm.',
    truth: P([
      { id: 'lower', type: 'extrude', axis: '+Y', both: true, depth: 16, shape: { kind: 'path', start: [-4, 0], to: [[70, 0], [70, 9], [62, 9], [62, 4], [-4, 4]] } },
      { id: 'ears', type: 'extrude', axis: '+Y', both: true, at: [0, 6.2, 0], depth: 3.6, shape: { kind: 'path', start: [-4, 0], to: [[4, 0], [4, 12], { arc: [-4, 12], via: [0, 16] }] }, repeat: { mirror: 'Y' } },
      { id: 'pin', type: 'cylinder', axis: '+Y', at: [0, -9, 12], d: 3, h: 18 },
      { id: 'coil', type: 'spring', at: [34, 0, 3.6], d: 9, wire: 0.8, h: 8.8, turns: 5 },
      { id: 'upper', type: 'extrude', group: 'upper', axis: '+Y', both: true, depth: 16, shape: { kind: 'path', start: [5, 12], to: [[62, 12], [62, 9], [70, 9], [70, 16], [5, 16]] } },
      { id: 'knuckle', type: 'extrude', group: 'upper', axis: '+Y', both: true, depth: 8, shape: { kind: 'path', start: [0, 16], to: [{ arc: [0, 8], via: [-4, 12] }, { arc: [4, 12], via: [2.828, 9.172] }, [8, 12], [8, 16]] } },
      { id: 'eye', type: 'hole', group: 'upper', axis: '+Y', at: [0, -4, 12], d: 3.4, depth: 8 },
    ], [{ id: 'arm_hinge', group: 'upper', axis: '-Y', at: [0, 0, 12], max: 40 }]),
    turns: [
      { say: "here's a clip, model this", shots: [{ eye: [110, -150, 90], look: [33, 0, 8] }, { eye: [33, -190, 12], look: [33, 0, 10], fov: 28 }] },
      { say: 'it opens like this', shots: [{ eye: [130, -150, 80], look: [30, 0, 22], pose: { arm_hinge: 35 } }, { eye: [33, -210, 24], look: [30, 0, 24], fov: 30, pose: { arm_hinge: 40 } }] },
      { shots: [{ eye: [-90, -130, 90], look: [28, 0, 10] }, { rot: [180, 0, 0], eye: [100, -130, 120], look: [33, 0, 8] }, { rot: [0, 0, -30], eye: [170, -70, 70], look: [30, -12, 18], pose: { arm_hinge: 30 }, light: 0.15 }] },
    ],
  },
  {
    // Glossy white plastic, where only faint shading shows the shallow details:
    // a seam groove around the sides and an oval dent in the top. Hollow, with two posts inside.
    name: 'shape-white-cover',
    look: { color: '#f3f3f0', metalness: 0, roughness: 0.18 },
    truth: P([
      { id: 'shell', type: 'extrude', depth: 20, shape: { kind: 'rect', w: 84, h: 54, r: 14 }, round: { r: 4, edges: { face: '+Z' } }, hollow: { t: 2.4, open: ['-Z'] } },
      { id: 'seam', type: 'extrude', op: 'cut', at: [0, 0, 6], depth: 1.2, shape: { kind: 'rect', w: 84, h: 54, r: 14, band: { w: 0.8 } } },
      { id: 'dent', type: 'extrude', op: 'cut', axis: '-Z', at: [20, 0, 20], depth: 1.2, shape: { kind: 'slot', len: 26, w: 14, angle: 90 } },
      { id: 'posts', type: 'cylinder', at: [28, 0, 3], d: 7, h: 15, repeat: { mirror: 'X' } },
      { id: 'screws', type: 'hole', axis: '+Z', at: [28, 0, 3], d: 3, depth: 10, repeat: { mirror: 'X' } },
    ]),
    turns: [
      { say: "here's a plastic cover, model this", shots: [{ eye: [110, -180, 120], look: [0, 0, 8] }, { eye: [0, -220, 24], look: [0, 0, 10], fov: 26 }] },
      { shots: [{ eye: [0, -50, 230], look: [0, 0, 10], fov: 28 }, { eye: [-210, 50, 50], look: [0, 0, 10], fov: 26 }, { rot: [180, 0, 0], eye: [80, -130, 190], look: [0, 0, 8], fov: 28 }] },
    ],
  },
  {
    // Polished metal, which mirrors the room: a turned knob with a step, a flat
    // on one side of the grip and a blind bore from below.
    name: 'shape-polished-knob',
    look: { color: '#d9dbdd', metalness: 1, roughness: 0.12 },
    truth: P([
      { id: 'body', type: 'revolve', profile: [[0, 0], [22, 0, 1], [22, 8, 1.5], [15, 8], [15, 30, 2], [0, 30]] },
      { id: 'flat', type: 'extrude', op: 'cut', at: [0, -16, 12], depth: 20, shape: { kind: 'rect', w: 40, h: 10 } },
      { id: 'bore', type: 'hole', axis: '+Z', at: [0, 0, 0], d: 10, depth: 18 },
    ]),
    turns: [
      { say: 'this is a metal knob, model it', shots: [{ eye: [70, -120, 80], look: [0, 0, 13] }, { eye: [0, -150, 20], look: [0, 0, 14], fov: 26 }] },
      { shots: [{ eye: [0, -30, 150], look: [0, 0, 14], fov: 28 }, { eye: [150, 0, 30], look: [0, 0, 14], fov: 26 }, { rot: [180, 0, 0], eye: [50, -80, 120], look: [0, 0, 14], fov: 28 }] },
    ],
  },
  {
    // A plate with the same outline, hole and pockets on both faces, but the big pocket is three times as
    // deep underneath. It is turned over before the camera without a word, and then lies on its top.
    name: 'turned-over-plate',
    truth: P([
      { id: 'plate', type: 'extrude', depth: 18, shape: { kind: 'path', start: [-48, -28, 6], to: [[48, -18, 6], [48, 18, 6], [-48, 28, 6]] } },
      { id: 'hole', type: 'hole', at: [36, 0, 18], d: 10 },
      { id: 'round_pockets', type: 'extrude', op: 'cut', at: [[14, 0, 0], [14, 0, 14]], depth: 4, shape: { kind: 'circle', d: 18 } },
      { id: 'top_pocket', type: 'extrude', op: 'cut', at: [-20, 0, 15], depth: 3, shape: { kind: 'rect', w: 36, h: 28, r: 4 } },
      { id: 'under_pocket', type: 'extrude', op: 'cut', depth: 9, shape: { kind: 'rect', w: 36, h: 28, r: 4, c: [-20, 0] } },
    ]),
    turns: [
      { say: 'can you model this', shots: [{ eye: [0, -30, 240], look: [0, 0, 9], fov: 28 }, { eye: [100, -160, 130], look: [0, 0, 9] }] },
      { movement: TURNED_OVER, shots: [framesOf(TURNED_OVER).at(-1).shot] },
    ],
  },
  // The next two have tied pieces, which move together. They are blind: they are only scored, and nothing,
  // such as the words of the prompt, is ever tuned on them. They show whether Claude ties pieces on things it was not tried on.
  {
    // A knob whose pinion pushes a toothed bar out of its guides: 12 teeth on a pitch circle of 24 mm.
    name: 'shape-rack-knob',
    told: 'This is a flat plate, 84 mm long, 52 deep and 5 thick, with a knob that pushes a bar out over its right end. '
      + 'The knob is 20 mm across, its top is 25 mm above the underside of the plate, and under it, in one piece with it, sits a gear with 12 teeth, 6 mm thick and 27 mm across, turning on an upright pin 22 mm from the front edge. '
      + 'Behind the gear lies a straight bar, 80 mm long, 8 deep and 6 thick, with teeth on its front that mesh with the gear, and it runs under a small bridge at each end and along a low rail at its back. '
      + 'When the knob turns clockwise by 90 degrees, the gear pushes the bar about 19 mm to the right.',
    truth: P([
      { id: 'plate', type: 'extrude', depth: 5, shape: { kind: 'rect', w: 84, h: 52, r: 4, c: [0, 4] } },
      { id: 'screws', type: 'hole', at: [34, -15, 5], d: 5, repeat: { mirror: 'X' } },
      { id: 'pin', type: 'cylinder', at: [0, 0, 4], d: 6, h: 14 },
      { id: 'rail', type: 'extrude', axis: '+X', both: true, depth: 66, shape: { kind: 'path', start: [22.3, 4], to: [[26, 4], [26, 11], [22.3, 11]] } },
      { id: 'bridges', type: 'extrude', axis: '+X', both: true, at: [36, 0, 0], depth: 8, shape: { kind: 'path', start: [9.7, 4], to: [[13.7, 4], [13.7, 11.6], [22.3, 11.6], [22.3, 4], [26, 4], [26, 15], [9.7, 15]] }, repeat: { mirror: 'X' } },
      { id: 'gear', type: 'cylinder', group: 'knob', at: [0, 0, 5.3], d: 20, h: 6 },
      { id: 'gear_teeth', type: 'extrude', group: 'knob', at: [0, 0, 5.3], depth: 6, shape: { kind: 'path', start: [9, -1.9], to: [[10, -1.8], [12, -1.25], [13.6, -0.6], [13.6, 0.6], [12, 1.25], [10, 1.8], [9, 1.9]] }, repeat: { circle: { count: 12 } } },
      { id: 'grip', type: 'cylinder', group: 'knob', at: [0, 0, 11], d: 20, h: 14 },
      { id: 'mark', type: 'extrude', op: 'cut', group: 'knob', at: [0, -6, 23.5], depth: 3, shape: { kind: 'rect', w: 2, h: 10 } },
      { id: 'bore', type: 'hole', group: 'knob', axis: '+Z', at: [0, 0, 5.3], d: 6.4, depth: 13.2 },
      { id: 'bar', type: 'extrude', group: 'bar', at: [0, 0, 5.3], depth: 6, shape: { kind: 'path', start: [-40, 14], to: [[40, 14], [40, 22], [-40, 22]] } },
      { id: 'bar_teeth', type: 'extrude', group: 'bar', at: [-9 * Math.PI, 0, 5.3], depth: 6, shape: { kind: 'path', start: [-2, 14.5], to: [[-1.9, 14], [-0.6, 10.4], [0.6, 10.4], [1.9, 14], [2, 14.5]] }, repeat: { linear: { count: 7, step: [2 * Math.PI, 0, 0] } } },
    ], [
      { id: 'knob_turn', group: 'knob', axis: '-Z', at: [0, 0, 0], max: 90 },
      { id: 'bar_slide', type: 'slide', group: 'bar', axis: '+X', max: 19 },
    ], [{ id: 'mesh', joints: ['knob_turn', 'bar_slide'], ratio: (12 * Math.PI) / 180 }]),
    turns: [
      { say: "here's a little mechanism, model this", shots: [{ eye: [100, -170, 130], look: [0, 4, 8] }, { eye: [0, -30, 230], look: [0, 4, 8], fov: 28 }] },
      { say: 'when i turn the knob the bar comes out', shots: [{ eye: [110, -170, 130], look: [8, 4, 8], pose: { knob_turn: 45 } }, { eye: [8, -30, 240], look: [8, 4, 8], fov: 30, pose: { knob_turn: 90 } }, { eye: [240, -40, 60], look: [8, 4, 8], pose: { knob_turn: 90 } }] },
      { shots: [{ eye: [-120, 160, 100], look: [0, 4, 8] }, { eye: [0, -230, 24], look: [8, 4, 10], fov: 28, pose: { knob_turn: 90 } }, { rot: [180, 0, 0], eye: [80, -130, 180], look: [0, -4, 0] }] },
    ],
  },
  {
    // A shelf that stays level while two arms on each side lift it: a loop of four bars.
    name: 'shape-lift-shelf',
    told: 'This is a small stand with a shelf that swings up and stays level, 100 mm wide. '
      + 'The base is a flat plate, 92 mm deep and 4 thick, with an upright post at each side near the back, 18 deep, 4 thick and about 57 tall. '
      + 'On each side two flat arms, one 18 mm above the other, 9 mm wide and about 41 long from pin to pin, go from the inside of the post down and forward to the side of the shelf, and a round rod across the width joins the left and the right arm of each pair. '
      + 'The shelf is a flat plate, 80 mm wide, 59 deep and 4 thick, just above the base, with an upright cheek at the back of each side that holds the front pins of the arms. '
      + 'The arms swing up by 80 degrees, always side by side, and so the shelf goes up by about 52 mm without tipping.',
    truth: P([
      { id: 'base', type: 'extrude', depth: 4, shape: { kind: 'rect', w: 100, h: 92, r: 4, c: [0, -14] } },
      { id: 'posts', type: 'extrude', axis: '+X', at: [46, 0, 0], depth: 4, shape: { kind: 'path', start: [11, 2], to: [[29, 2], [29, 48], { arc: [11, 48], via: [20, 57] }] }, repeat: { mirror: 'X' } },
      { id: 'post_pins', type: 'cylinder', axis: '+X', at: [[42, 20, 30], [42, 20, 48]], d: 4, h: 5, repeat: { mirror: 'X' } },
      ...[['lower', 30], ['upper', 48]].flatMap(([group, z]) => [
        { id: `${group}_arms`, type: 'extrude', group, axis: '+X', at: [41, 0, z], depth: 4, shape: { kind: 'path', start: [17.815, 3.933], to: [[-18.185, -16.067], { arc: [-13.815, -23.933], via: [-19.933, -22.185] }, [22.185, -3.933], { arc: [17.815, 3.933], via: [23.933, 2.185] }] }, repeat: { mirror: 'X' } },
        { id: `${group}_rod`, type: 'cylinder', group, axis: '+X', at: [-41.5, 20, z], d: 6, h: 83 },
        { id: `${group}_back_eyes`, type: 'hole', group, axis: '-X', at: [45, 20, z], d: 4.4, depth: 3.4, repeat: { mirror: 'X' } },
        { id: `${group}_front_eyes`, type: 'hole', group, axis: '-X', at: [45, -16, z - 20], d: 4.4, depth: 4, repeat: { mirror: 'X' } },
      ]),
      { id: 'shelf', type: 'extrude', group: 'shelf', at: [0, 0, 5], depth: 4, shape: { kind: 'rect', w: 80, h: 59, c: [0, -40.5] } },
      { id: 'cheeks', type: 'extrude', group: 'shelf', axis: '+X', at: [36, 0, 0], depth: 4, shape: { kind: 'path', start: [-21, 5], to: [[-11, 5], [-11, 28], { arc: [-21, 28], via: [-16, 33] }] }, repeat: { mirror: 'X' } },
      { id: 'shelf_pins', type: 'cylinder', group: 'shelf', axis: '+X', at: [[39, -16, 10], [39, -16, 28]], d: 4, h: 6, repeat: { mirror: 'X' } },
    ], [
      { id: 'lower_swing', group: 'lower', axis: '-X', at: [0, 20, 30], max: 80 },
      { id: 'upper_swing', group: 'upper', axis: '-X', at: [0, 20, 48], max: 85 },
      { id: 'shelf_level', group: 'shelf', on: 'lower', axis: '+X', at: [0, -16, 10], max: 85 },
    ], [{ id: 'upper_pin', groups: ['shelf', 'upper'], at: [0, -16, 28] }]),
    turns: [
      { say: 'okay model this little stand', shots: [{ eye: [140, -210, 150], look: [0, -10, 25] }, { eye: [280, -10, 40], look: [0, -14, 28], fov: 28 }] },
      { say: 'the shelf lifts up like this', shots: [{ eye: [150, -220, 160], look: [0, -10, 35], pose: { lower_swing: 40 } }, { eye: [300, -10, 50], look: [0, -14, 42], fov: 30, pose: { lower_swing: 80 } }, { eye: [130, -220, 170], look: [0, -10, 40], pose: { lower_swing: 80 } }] },
      { shots: [{ eye: [0, -40, 300], look: [0, -14, 20], fov: 28 }, { eye: [-150, 210, 130], look: [0, -10, 40], pose: { lower_swing: 80 } }, { eye: [0, -290, 50], look: [0, -10, 40], fov: 30, pose: { lower_swing: 60 } }] },
    ],
  },
];

// The same thing once more, but in turn `at` its joint is moved before the camera, from one end to the
// other, instead of shown in still pictures. The camera then sees where it stopped, as in the app.
// The names do not begin like the old ones, or asking for an old case would run both.
function moving(name, old, at, movement) {
  const { told, ...rest } = CASES.find((c) => c.name === old);
  return { ...rest, name, turns: rest.turns.with(at, { say: 'it goes like this', movement, shots: [framesOf(movement).at(-1).shot] }) };
}
CASES.push(
  moving('moving-pebble-case', 'shape-pebble-case', 2, { joint: 'lid_hinge', from: 0, to: 110, seconds: 2, eye: [150, -190, 110], look: [0, 8, 32] }),
  moving('moving-bottle', 'shape-bottle', 1, { joint: 'cap_slide', from: 0, to: 40, seconds: 2, eye: [130, -250, 150], look: [0, 0, 62] }),
  moving('moving-clip', 'shape-clip', 1, { joint: 'arm_hinge', from: 0, to: 40, seconds: 1.5, eye: [90, -180, 60], look: [30, 0, 22] }),
);
