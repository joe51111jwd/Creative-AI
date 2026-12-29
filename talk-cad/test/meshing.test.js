// What the build report says of two tied gears that cannot mesh.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { meshingProblems } from '../src/meshing.js';

const size = (value, unit = 'mm') => ({ label: 'x', value, unit, source: 'guess' });
const gear = (group, teeth, at, more) => ({ id: `${group}_gear`, type: 'gear', group, at, teeth, module: 2, h: 8, bore: 5, ...more });
const hinge = (group, at, more) => ({ id: `${group}_turn`, group, axis: '+Z', at, min: -360, max: 360, now: 0, ...more });

// Twelve teeth and 24 of module 2, so they mesh at 36 mm.
function pair({ x = 36, ratio = -0.5, small, big, hinges = {}, extra = [] } = {}) {
  return {
    params: { m: size(2), wide: size(3.6, 'cm') },
    features: [{ id: 'base', type: 'cylinder', d: 90, h: 3 }, gear('small', 12, [0, 0, 4], small), gear('big', 24, [x, 0, 4], { turn: 187.5, ...big }), ...extra],
    joints: [hinge('small', [0, 0, 0], hinges.small), hinge('big', [x, 0, 0], hinges.big)],
    ties: [{ id: 'mesh', joints: ['small_turn', 'big_turn'], ratio }],
  };
}
const said = (part) => meshingProblems(part).map((p) => p.text);
const quiet = (part, why) => assert.deepEqual(said(part), [], why);
function one(part, text) {
  const problems = meshingProblems(part);
  assert.equal(problems.length, 1, JSON.stringify(problems));
  assert.deepEqual([problems[0].id, problems[0].level], ['small_turn', 'warning']);
  assert.match(problems[0].text, text);
}

test('gears that mesh give nothing', () => {
  quiet(pair());
  quiet(pair({ x: 36.15 }), 'within a tenth of a module');
  quiet(pair({ x: 'wide', ratio: '-12/24', small: { module: 'm' } }), 'sizes by name');
  quiet(pair({ big: { at: [36, 0, 10] } }), 'they still share 2 mm of height');
  quiet(pair({ big: { turn: 0, rot: { axis: 'Z', deg: 7.5 } } }), 'turned to put a tooth in a gap');
});

test('a wrong distance tells the right one', () => {
  one(pair({ x: 40 }), /^gears "small" and "big" are 40 mm apart but mesh at 36 mm$/);
  one(pair({ x: 30 }), /are 30 mm apart but mesh at 36 mm$/);
});

test('a wrong ratio tells the right one, by which way the axes point', () => {
  one(pair({ ratio: -2 }), /"mesh" with a ratio of -2 but 12 and 24 teeth turn at -0\.5$/);
  one(pair({ ratio: 0.5 }), /turn at -0\.5$/);
  const facing = { big: { axis: '-Z' } };
  quiet(pair({ ratio: 0.5, hinges: facing }));
  one(pair({ hinges: facing }), /ratio of -0\.5 but .* turn at 0\.5$/);
});

test('different modules give one warning, with the module for that distance', () => {
  one(pair({ big: { module: 2.5 } }), /have modules 2 and 2\.5 but .* which is 2 for axes 36 mm apart$/);
});

test('gears that miss each other in height tell how far to move, along any axis', () => {
  one(pair({ big: { at: [36, 0, 14] } }), /move "big" by \[0, 0, -10\]/);
  one(pair({ big: { at: [36, 0, 12] } }), /move "big" by \[0, 0, -8\]/);
  const lying = (y) => pair({
    small: { axis: '-Y', at: [0, 0, 0] }, big: { axis: '-Y', at: [36, y, 0] },
    hinges: { small: { axis: '-Y' }, big: { axis: '-Y' } },
  });
  quiet(lying(3));
  one(lying(20), /move "big" by \[0, -20, 0\]/);
});

test('each fault has its own warning', () => {
  assert.equal(said(pair({ x: 40, ratio: 1, big: { at: [40, 0, 30] } })).length, 3);
});

test('a belt, parts without gear steps and gears that are no plain pair give nothing', () => {
  quiet(pair({ x: 43, ratio: 0.5 }), 'a belt');
  one(pair({ x: 41.9 }), /mesh at 36 mm$/);
  const plain = pair({ x: 40, ratio: 3 });
  plain.features.forEach((f) => (f.type = 'cylinder'));
  quiet(plain, 'no gear steps');
  quiet({ params: {}, features: [] });
  quiet(pair({ x: 40, extra: [gear('big', 12, [40, 0, 20])] }), 'two gears on one axis');
  quiet(pair({ x: 40, big: { repeat: { linear: { count: 2, step: [0, 0, 20] } } } }), 'one step that makes two');
  quiet(pair({ x: 12, big: { inside: true } }), 'a ring');
  quiet(pair({ x: 0, ratio: 0.1 }), 'on one axis, as the hands of a clock');
  quiet(pair({ x: 40, hinges: { big: { axis: '+X' } } }), 'axes that cross');
  quiet(pair({ x: 40, hinges: { big: { type: 'slide' } } }), 'a slide');
  quiet(pair({ x: 40, small: { module: 'gone' } }), 'a size that is missing');
});

test('a gear on a moving arm is not held to the ratio of its teeth', () => {
  const planet = pair({ ratio: 1, hinges: { big: { on: 'arm' } } });
  planet.joints.push(hinge('arm', [0, 0, 0]));
  quiet(planet);
});

// The same pair with its gears drawn as outlines and extruded.
const outline = (teeth, more) => ({ kind: 'gear', teeth, module: 2, ...more });
const drawn = (group, teeth, at, shape, more) => ({ id: `${group}_gear`, type: 'extrude', group, at, depth: 8, shape: outline(teeth, shape), ...more });
function drawnPair({ teeth = [12, 24], x = 36, small, big, bigStep, extra = [], ...more } = {}) {
  const part = pair({ x, ...more });
  part.features = [part.features[0], drawn('small', teeth[0], [0, 0, 4], small), drawn('big', teeth[1], [x, 0, 4], big, bigStep), ...extra];
  return part;
}

test('drawn gears that mesh give nothing', () => {
  quiet(drawnPair());
  quiet(drawnPair({ teeth: [30, 10], x: 40, ratio: -3 }));
  quiet(drawnPair({ teeth: [17, 41], x: 87, ratio: '-17/41', small: { module: 'm+1' }, big: { module: 3 } }));
  quiet(drawnPair({ x: 36.15, ratio: -0.504 }), 'within what is allowed');
  quiet(drawnPair({ ratio: 0.5, hinges: { big: { axis: '-Z' } } }), 'axes that point opposite ways');
  quiet(drawnPair({ bigStep: { at: [36, 0, 12], depth: -8 } }), 'drawn downwards');
  quiet(drawnPair({ big: { c: [36, 0] }, bigStep: { at: [0, 0, 4] } }), 'put in place by its outline');
});

test('drawn gears that cannot mesh tell the right value', () => {
  one(drawnPair({ ratio: 0.5 }), /"mesh" with a ratio of 0\.5 but 12 and 24 teeth turn at -0\.5$/);
  one(drawnPair({ ratio: -2 }), /turn at -0\.5$/);
  one(drawnPair({ ratio: -0.51 }), /turn at -0\.5$/);
  one(drawnPair({ teeth: [30, 10], x: 40, ratio: -1 / 3 }), /30 and 10 teeth turn at -3$/);
  one(drawnPair({ hinges: { big: { axis: '-Z' } } }), /turn at 0\.5$/);
  one(drawnPair({ x: 38 }), /are 38 mm apart but mesh at 36 mm$/);
  one(drawnPair({ x: 36.3 }), /mesh at 36 mm$/);
  one(drawnPair({ big: { module: 2.5 } }), /have modules 2 and 2\.5 but .* which is 2 for axes 36 mm apart$/);
  const mixed = drawnPair({ ratio: 0.5 });
  mixed.features[1] = gear('small', 12, [0, 0, 4]);
  one(mixed, /turn at -0\.5$/);
});

test('drawn gears that are no plain pair give nothing', () => {
  const wrong = { x: 40, ratio: 3 };
  assert.equal(said(drawnPair(wrong)).length, 2);
  quiet(drawnPair({ ...wrong, extra: [drawn('big', 12, [40, 0, 20])] }), 'two gears in one group');
  quiet(drawnPair({ ...wrong, extra: [gear('big', 12, [40, 0, 20])] }), 'one of each kind in one group');
  quiet(drawnPair({ ...wrong, bigStep: { repeat: { linear: { count: 2, step: [0, 0, 20] } } } }), 'one step that makes two');
  quiet(drawnPair({ ...wrong, bigStep: { shape: { kind: 'circle', d: 60, holes: [outline(24)] } } }), 'a ring with teeth inside');
  quiet(drawnPair({ ...wrong, bigStep: { op: 'cut' } }), 'a cut');
  quiet(drawnPair({ ...wrong, bigStep: { at: [40, 0, 30] } }), 'at another height');
  quiet(drawnPair({ ...wrong, bigStep: { at: [43, 0, 4] } }), 'not on its own axis');
  quiet(drawnPair({ ...wrong, hinges: { big: { axis: '+X' } } }), 'axes that cross');
  const discs = drawnPair({ x: 40, ratio: 0.5 });
  discs.features.slice(1).forEach((f, i) => (f.shape = { kind: 'circle', d: [24, 48][i] }));
  quiet(discs, 'a belt between two plain discs');
});

// Cones of 20 and 40 teeth of module 2 that share the point at [0, 0, 0]: the small one points up to it, and the big one
// lies on its +X side with its axis leaned over from there, by as many degrees as the shafts are apart.
function cones({ shafts = 90, ratio = -0.5, small, big, hinges = {}, teeth = [20, 40] } = {}) {
  const between = (shafts * Math.PI) / 180;
  const [low, out] = [[0, 1], [1, 0]].map(([own, other]) => teeth[other] / Math.sin(between) + teeth[own] / Math.tan(between));
  const at = [out * Math.sin(between), 0, -out * Math.cos(between)];
  const lean = { axis: 'Y', deg: -shafts };
  const cone = (group, own, partner, from, more) => gear(group, own, from, { partner, ...(shafts !== 90 && { shafts }), ...more });
  return {
    params: {},
    features: [cone('small', teeth[0], teeth[1], [0, 0, -low], small), cone('big', teeth[1], teeth[0], at, { rot: lean, h: 6, ...big })],
    joints: [hinge('small', [0, 0, 0], hinges.small), hinge('big', at, { axis: [-Math.sin(between), 0, Math.cos(between)], ...hinges.big })],
    ties: [{ id: 'mesh', joints: ['small_turn', 'big_turn'], ratio }],
  };
}

test('cones that mesh give nothing, on shafts at any angle', () => {
  quiet(cones());
  quiet(cones({ big: { rot: undefined, axis: '-X' }, hinges: { big: { axis: '-X' } } }), 'as the prompt tells to place them');
  quiet(cones({ shafts: 60 }));
  quiet(cones({ shafts: 110 }));
  quiet(cones({ small: { partner: undefined, cone: 26.57 }, big: { partner: undefined, cone: 63.43 } }), 'by the angle of the cone');
  quiet(cones({ ratio: 0.5, hinges: { small: { axis: '-Z' } } }), 'one axis points away from the shared point');
  quiet(cones({ hinges: { small: { axis: '-Z' }, big: { axis: '+X' } } }), 'both do');
});

test('cones with a wrong ratio or a wrong sign tell the right one', () => {
  one(cones({ ratio: 3 }), /^gears "small" and "big" are tied by "mesh" with a ratio of 3 but 20 and 40 teeth turn at -0\.5$/);
  one(cones({ ratio: 0.5 }), /turn at -0\.5$/);
  one(cones({ shafts: 60, ratio: -2 }), /turn at -0\.5$/);
  one(cones({ hinges: { big: { axis: '+X' } } }), /turn at 0\.5$/);
});

test('cones that are not made for each other tell the right size', () => {
  one(cones({ big: { module: 2.5 } }), /"small" and "big" have modules 2 and 2\.5 .* give both 2$/);
  one(cones({ small: { module: 2.5 } }), /have modules 2\.5 and 2 .* give both 2$/);
  one(cones({ small: { partner: 30 } }), /"small" has a "partner" of 30 teeth but "big" has 40$/);
  one(cones({ big: { partner: 24 } }), /"big" has a "partner" of 24 teeth but "small" has 20$/);
  one(cones({ small: { partner: undefined, cone: 45 } }), /"small" has a "cone" of 45 degrees but needs 26\.57$/);
  one(cones({ shafts: 60, small: { shafts: undefined }, big: { shafts: undefined } }), /shafts at 60 degrees .* "small" is made for 90 and "big" is made for 90: set "shafts" to 60$/);
});

test('cones that do not share one point tell how far to move', () => {
  one(cones({ small: { at: [0, 0, -45] } }), /"small" and "big" miss each other: .* 40 mm and 20 mm along .* 5 mm apart, so move "small" by \[0, 0, 5\]$/);
  one(cones({ big: { at: [25, 0, 0] } }), /move "big" by \[-5, 0, 0\]$/);
  one(cones({ big: { at: [20, 5, 0] } }), /move "big" by \[0, -5, 0\]$/);
  one(cones({ big: { at: [20, 5, 0] }, hinges: { big: { at: [20, 5, 0] } } }), /move "big" and its joint by \[0, -5, 0\]$/);
  one(cones({ small: { at: [0, 0, -240] } }), /move "small" by \[0, 0, 200\]$/);
});

test('cones that are no plain pair give nothing', () => {
  quiet(cones({ ratio: 3, small: { partner: undefined } }), 'a flat gear and a cone');
  quiet(cones({ ratio: 3, small: { partner: 'gone' } }), 'a size that is missing');
  quiet(cones({ ratio: 3, small: { h: 60 } }), 'a cone that cannot be made');
  quiet(cones({ ratio: 3, big: { partner: 24, at: [200, 0, 0] } }), 'far apart and not made for each other');
  const carried = cones({ ratio: 1, hinges: { big: { on: 'arm' } } });
  carried.joints.push(hinge('arm', [0, 0, 0]));
  quiet(carried, 'one rides on an arm');
});

test('two gears with the same slant do not mesh, and with opposite ones they do', () => {
  one(pair({ small: { helix: 20 }, big: { helix: 20 } }), /slant 20 and 20 degrees, which do not mesh: give "big" a "helix" of -20$/);
  one(pair({ small: { helix: 20 }, big: { helix: -15 } }), /slant 20 and -15 degrees/);
  one(pair({ small: { helix: 20 } }), /slant 20 and 0 degrees/);
  quiet(pair({ small: { helix: 20 }, big: { helix: -20 } }));
  quiet(pair({ small: { helix: 'm*10' }, big: { helix: '-m*10' } }), 'slants by name');
  quiet(pair({ small: { helix: 20 }, big: { helix: -20, axis: '-Z', at: [36, 0, 12], turn: 194.451 } }), 'a hand is the same from either end');
});

test('herringbone gears mesh with their mirror image only', () => {
  const both = (small, big, more) => pair({ small: { helix: 20, herringbone: true, ...small }, big: { helix: -20, herringbone: true, ...big }, ...more });
  quiet(both());
  one(both({}, { helix: 20 }), /give "big" a "helix" of -20$/);
  one(both({}, { herringbone: false }), /only "small" is a herringbone gear/);
  one(both({}, { helix: 0 }), /a "helix" of -20 and "herringbone":true$/);
  const upsideDown = { axis: '-Z', at: [36, 0, 12] };
  quiet(both({}, { ...upsideDown, helix: 20 }), 'its halves change places');
  one(both({}, upsideDown), /a "helix" of 20$/);
});

// Two gears that mesh by the rule in the prompt: the second lies `round` degrees round the axis from +X, or from +Y when the axis is X.
function beside({ teeth = [20, 20], turn1 = 0, round = 0, axis = '+Z', lift = 0, first, second } = {}) {
  const [z1, z2] = teeth;
  const [cos, sin] = [Math.cos, Math.sin].map((f) => (z1 + z2) * f((round * Math.PI) / 180));
  const at = { '+Z': [cos, sin, lift], '-Z': [cos, -sin, -lift], '+X': [lift, cos, sin], '+Y': [cos, lift, -sin] }[axis];
  const turn = round + 180 + 180 / z2 - ((turn1 - round) * z1) / z2;
  return {
    params: {},
    features: [gear('small', z1, [0, 0, 0], { axis, turn: turn1, ...first }), gear('big', z2, at, { axis, turn, ...second })],
    joints: [hinge('small', [0, 0, 0], { axis }), hinge('big', at, { axis })],
    ties: [{ id: 'mesh', joints: ['small_turn', 'big_turn'], ratio: -z1 / z2 }],
  };
}

const TOLD = /do not move them, but give "(\w+)" a "turn" of (-?[\d.]+)$/;
// Does what each warning says, and gives how many there were.
function obey(part) {
  const texts = said(part);
  for (const text of texts) {
    const [, group, turn] = text.match(TOLD) ?? assert.fail(text);
    part.features.find((f) => f.group === group).turn = +turn;
  }
  return texts.length;
}

// Fits as made, is told a turn when the second is half a tooth or less off, and fits again with that.
function turnsRight(sizes, why) {
  quiet(beside(sizes), why);
  for (const share of [0.5, 0.2, -0.3]) {
    const part = beside(sizes);
    const big = part.features[1];
    big.turn += (share * 360) / big.teeth;
    one(part, TOLD);
    obey(part);
    quiet(part, `${why}, ${share} of a tooth off, now with turn ${big.turn}`);
  }
}

test('teeth that stand on each other tell the turn that puts them in the gaps', () => {
  quiet(beside({ second: { turn: 189 } }));
  one(beside({ second: { turn: 180 } }), /^gears "small" and "big" are the right distance apart, but their teeth stand on each other .* give "big" a "turn" of 189$/);
  quiet(beside({ second: { turn: 189 - 18 * 3 } }), 'whole teeth further');
  quiet(beside({ second: { turn: 189.5 } }), 'a small part of a tooth');
  turnsRight({}, 'even');
  turnsRight({ teeth: [17, 31] }, 'odd');
  turnsRight({ teeth: [12, 25], turn1: 7 }, 'the first is turned');
  turnsRight({ teeth: [15, 24], round: 30, turn1: 11 }, 'at 30 degrees round the first');
  for (const axis of ['+X', '+Y', '-Z']) turnsRight({ teeth: [15, 22], round: 30, turn1: 5, axis }, axis);
});

test('the turn is counted about the own axis of a gear, with its "rot"', () => {
  // Seen from the other end, the same teeth are turned the other way.
  quiet(beside({ teeth: [20, 25], second: { axis: '-Z', at: [45, 0, 8], turn: -187.2 } }));
  one(beside({ teeth: [20, 25], round: 0, second: { axis: '-Z', at: [45, 0, 8], turn: -184.2 } }), /"turn" of -187\.2$/);
  quiet(beside({ second: { turn: 0, rot: { axis: 'Z', deg: 189 } } }));
  one(beside({ second: { turn: 0, rot: { axis: 'Z', deg: 184 } } }), /"turn" of 5$/);
});

test('slanted teeth are judged where both gears lie', () => {
  const slanted = { first: { helix: 20 }, second: { helix: -20 } };
  turnsRight(slanted, 'at one height');
  for (const [axis, lift] of [['+Z', 4], ['+Z', -3], ['+X', 4], ['-Z', 4]]) {
    const part = beside({ ...slanted, axis, lift });
    one(part, TOLD);
    // The second starts `lift` further, where the first has already turned on by so many degrees.
    const risen = ((lift * Math.tan(Math.PI / 9)) / 20) * (180 / Math.PI);
    const big = part.features[1];
    const own = big.turn;
    obey(part);
    const teethOff = (big.turn - (own - risen)) / 18;
    assert.ok(Math.abs(teethOff - Math.round(teethOff)) < 0.001, `${axis} ${lift}: ${big.turn}`);
    quiet(part);
  }
  const both = { first: { helix: 20, herringbone: true }, second: { helix: -20, herringbone: true } };
  turnsRight(both, 'herringbone');
  quiet(beside({ ...both, lift: 4 }), 'no turn makes these fit');
});

test('gears in a row are told turns that fit together, whichever tie comes first', () => {
  const row = (ties) => ({
    params: {},
    features: [gear('a', 20, [0, 0, 0]), gear('b', 15, [35, 0, 0]), gear('c', 24, [74, 0, 0])],
    joints: [hinge('a', [0, 0, 0]), hinge('b', [35, 0, 0]), hinge('c', [74, 0, 0])],
    ties: ties.map(([one, other, ratio]) => ({ id: one + other, joints: [`${one}_turn`, `${other}_turn`], ratio })),
  });
  for (const ties of [[['a', 'b', -20 / 15], ['b', 'c', -15 / 24]], [['b', 'c', -15 / 24], ['a', 'b', -20 / 15]], [['a', 'b', -20 / 15], ['c', 'b', -24 / 15]]]) {
    const part = row(ties);
    assert.ok(obey(part) > 0);
    quiet(part, JSON.stringify(ties));
  }
});

test('a turn is not judged for gears that do not fit in another way, or are no plain pair', () => {
  const off = { turn: 180 };
  one(beside({ second: { ...off, module: 2.5 } }), /have modules/);
  one(beside({ lift: 20, second: off }), /different heights/);
  one(beside({ second: { ...off, helix: 20 } }), /slant 0 and 20/);
  quiet(beside({ second: { ...off, repeat: { circle: { count: 2 } } } }), 'repeated');
  quiet(drawnPair({ big: { angle: 0 } }), 'drawn');
  const far = beside({ second: off });
  far.features[1].at = far.joints[1].at = [41, 0, 0];
  one(far, /41 mm apart but mesh at 40 mm$/);
});
