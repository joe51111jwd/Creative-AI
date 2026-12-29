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
    features: [{ id: 'base', type: 'cylinder', d: 90, h: 3 }, gear('small', 12, [0, 0, 4], small), gear('big', 24, [x, 0, 4], big), ...extra],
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
  quiet(pair({ big: { rot: { axis: 'Z', deg: 7.5 } } }), 'turned to put a tooth in a gap');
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

test('two gears with the same slant do not mesh, and with opposite ones they do', () => {
  one(pair({ small: { helix: 20 }, big: { helix: 20 } }), /slant 20 and 20 degrees, which do not mesh: give "big" a "helix" of -20$/);
  one(pair({ small: { helix: 20 }, big: { helix: -15 } }), /slant 20 and -15 degrees/);
  one(pair({ small: { helix: 20 } }), /slant 20 and 0 degrees/);
  quiet(pair({ small: { helix: 20 }, big: { helix: -20 } }));
  quiet(pair({ small: { helix: 'm*10' }, big: { helix: '-m*10' } }), 'slants by name');
  quiet(pair({ small: { helix: 20 }, big: { helix: -20, axis: '-Z', at: [36, 0, 12] } }), 'a hand is the same from either end');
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
