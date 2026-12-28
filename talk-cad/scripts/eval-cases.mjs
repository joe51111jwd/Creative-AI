const P = (features) => ({ name: 'truth', params: {}, notes: [], features });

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
];
