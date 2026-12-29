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
//   pose   where joints stand, in degrees or mm by id, such as { lid_hinge: 80 }; the others stay as in the true part
//   hide   groups that are left out, such as pieces lifted out, with '' for the steps without a group
//   light  1 is a bright room, as when left out, and about 0.15 a dark one
const P = (features, joints = []) => ({ name: 'truth', params: {}, notes: [], features, joints: joints.map((j) => ({ min: 0, now: 0, ...j })) });
const ovals = (...list) => list.map(([h, w, d]) => ({ h, shape: { kind: 'ellipse', w, h: d } }));

/** The part with its joints where `pose` puts them. */
export function posed(part, pose = {}) {
  for (const [id, now] of Object.entries(pose)) {
    const joint = part.joints.find((j) => j.id === id);
    if (!joint) throw new Error(`the pose names "${id}", which is not a joint of the part`);
    if (!(now >= joint.min && now <= joint.max)) throw new Error(`the pose puts "${id}" at ${now}, but it goes from ${joint.min} to ${joint.max}`);
  }
  return { ...part, joints: part.joints.map((j) => ({ ...j, now: pose[j.id] ?? j.now })) };
}

/** The part as one shot shows it: posed, and without the groups it hides. */
export function standing(truth, { pose, hide = [] }) {
  const missing = hide.filter((g) => !truth.features.some((f) => (f.group ?? '') === g));
  if (missing.length) throw new Error(`the shot hides "${missing.join('", "')}", which is not a group of the part`);
  const part = posed(truth, pose);
  return { ...part, features: part.features.filter((f) => !hide.includes(f.group ?? '')) };
}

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
];
