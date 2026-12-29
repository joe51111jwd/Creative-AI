// What the build report says of gears that do not fit into the ring they lie in.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ringProblems } from '../src/ring-check.js';

const size = (value, unit = 'mm') => ({ label: 'x', value, unit, source: 'guess' });
const gear = (group, teeth, at, more) => ({ id: `${group}_gear`, type: 'gear', group, at, teeth, module: 1, h: 8, bore: 3, ...more });
const around = (out, deg) => [out * Math.cos((deg * Math.PI) / 180), out * Math.sin((deg * Math.PI) / 180), 0];

// Sun 12, three planets of 18 and a ring of 48, so the planets lie 15 mm out. The ring is part of the fixed body.
function gearbox({ out = 15, sun, planet, ring, first, extra = [] } = {}) {
  return {
    params: { m: size(1), far: size(1.5, 'cm') },
    features: [
      { id: 'ring', type: 'gear', at: [0, 0, 0], teeth: 48, module: 1, h: 8, od: 60, inside: true, ...ring },
      gear('sun', 12, [0, 0, 0], sun),
      ...[0, 120, 240].map((deg, i) => gear(`p${i + 1}`, 18, around(out, deg), { ...planet, ...(i ? {} : first) })),
      ...extra,
    ],
  };
}
const without = (part, ...ids) => ({ ...part, features: part.features.filter((f) => !ids.includes(f.id)) });
const said = (part) => ringProblems(part).map((p) => p.text);
const quiet = (part, why) => assert.deepEqual(said(part), [], why);
function one(part, id, text) {
  const problems = ringProblems(part);
  assert.equal(problems.length, 1, JSON.stringify(problems));
  assert.deepEqual([problems[0].id, problems[0].level], [id, 'warning']);
  assert.match(problems[0].text, text);
}

test('planets that fit give nothing', () => {
  quiet(gearbox());
  quiet(gearbox({ out: 15.08 }), 'within a tenth of a module');
  quiet(gearbox({ first: { at: ['far', 0, 0], module: 'm' } }), 'sizes by name');
  quiet(without(gearbox(), 'sun_gear'), 'no sun');
  quiet({ params: {}, features: [] });
});

test('a ring with the wrong teeth tells how many fit, once for all planets', () => {
  one(gearbox({ ring: { teeth: 50 } }), 'ring', /^ring gear "ring" has 50 teeth but needs 48 to fit sun gear "sun_gear" of 12 teeth and gears "p1_gear", "p2_gear" and "p3_gear" of 18$/);
});

test('a wrong distance tells the right one', () => {
  one(gearbox({ first: { at: [16, 0, 0] } }), 'p1_gear', /^gear "p1_gear": 16 mm from the axis of ring gear "ring" but the teeth mesh at 15 mm$/);
  one(gearbox({ out: 14 }), 'p1_gear', /^gears "p1_gear", "p2_gear" and "p3_gear": 14 mm .* mesh at 15 mm$/);
  one(without(gearbox({ ring: { teeth: 50 } }), 'sun_gear'), 'p1_gear', /mesh at 16 mm$/);
});

test('another module tells the one for that distance', () => {
  one(gearbox({ first: { module: 1.5 } }), 'p1_gear', /^gear "p1_gear" and ring gear "ring" have modules 1\.5 and 1 but .* which is 1 for axes 15 mm apart$/);
});

test('planets made by one repeated step are each judged', () => {
  const repeated = (out) => ({ first: { at: [out, 0, 0], repeat: { circle: { count: 3 } } } });
  quiet(without(gearbox(repeated(15)), 'p2_gear', 'p3_gear'));
  one(without(gearbox(repeated(16)), 'p2_gear', 'p3_gear'), 'p1_gear', /^gear "p1_gear": 16 mm/);
});

test('a gearbox along another axis is judged the same', () => {
  const lying = (out) => {
    const part = gearbox({ out });
    part.features.forEach((f) => Object.assign(f, { axis: f.inside ? '+X' : '-X', at: [f.inside ? 0 : 8, f.at[0], f.at[1]] }));
    return part;
  };
  quiet(lying(15));
  one(lying(16), 'p1_gear', /16 mm .* mesh at 15 mm$/);
});

test('gears that do not lie in the ring, or cannot be worked out, give nothing', () => {
  const wrong = (first) => gearbox({ first: { at: [16, 0, 0], ...first } });
  quiet(wrong({ at: [16, 0, 8] }), 'above the ring');
  quiet(wrong({ at: [33, 0, 0] }), 'outside the ring');
  quiet(wrong({ axis: '+X' }), 'square to the ring');
  quiet(wrong({ group: undefined }), 'one piece with the ring');
  quiet(wrong({ off: true }), 'switched off');
  quiet(wrong({ op: 'cut' }), 'a space');
  quiet(wrong({ partner: 20 }), 'a cone');
  quiet(wrong({ module: 'gone' }), 'a size that is missing');
  quiet(gearbox({ out: 16, ring: { teeth: 'gone' } }), 'a ring without its size');
});

test('a sun at another height does not count for the teeth of the ring', () => {
  quiet(gearbox({ sun: { teeth: 20, at: [0, 0, 8] } }));
});

// A drum with 60 teeth inside, driven by a gear of 20 that lies 20 mm out.
function drum({ ratio = '1/3', x = 20, ring, pinion, hinges = {}, tie, joints = [], extra = [] } = {}) {
  const hinge = (group, at, more) => ({ id: `${group}_turn`, group, axis: '+Z', at, min: -360, max: 360, now: 0, ...more });
  return {
    params: {},
    features: [
      { id: 'base', type: 'cylinder', d: 90, h: 3, at: [0, 0, -5] },
      { id: 'drum_ring', type: 'gear', group: 'drum', at: [0, 0, 0], teeth: 60, module: 1, h: 8, od: 70, inside: true, ...ring },
      gear('pinion', 20, [x, 0, 0], pinion),
      ...extra,
    ],
    joints: [hinge('pinion', [x, 0, 0], hinges.pinion), hinge('drum', [0, 0, 0], hinges.drum), ...joints],
    ties: [{ id: 'mesh', joints: ['pinion_turn', 'drum_turn'], ratio, ...tie }],
  };
}

test('a tie between a ring and the gear in it tells the right ratio', () => {
  quiet(drum());
  one(drum({ ratio: '-1/3' }), 'pinion_turn', /^gears "pinion" and "drum" are tied by "mesh" with a ratio of -0\.3333 but 20 and 60 teeth turn at 0\.3333$/);
  one(drum({ ratio: 0.5 }), 'pinion_turn', /ratio of 0\.5 but 20 and 60 teeth turn at 0\.3333$/);
});

test('a tie from the ring to the gear is judged the other way round', () => {
  const joints = ['drum_turn', 'pinion_turn'];
  quiet(drum({ ratio: 3, tie: { joints } }));
  one(drum({ tie: { joints } }), 'drum_turn', /^gears "drum" and "pinion" .* 60 and 20 teeth turn at 3$/);
});

test('with one axis turned round the ring and the gear turn opposite ways', () => {
  for (const hinges of [{ pinion: { axis: '-Z' } }, { drum: { axis: '-Z' } }]) {
    quiet(drum({ ratio: '-1/3', hinges }));
    one(drum({ hinges }), 'pinion_turn', /ratio of 0\.3333 but .* turn at -0\.3333$/);
  }
  quiet(drum({ hinges: { pinion: { axis: '-Z' }, drum: { axis: '-Z' } } }), 'both turned round');
});

test('a tie that the teeth of the two do not settle gives nothing', () => {
  const wrong = (more) => drum({ ratio: 0.5, ...more });
  const arm = { id: 'arm_turn', group: 'arm', axis: '+Z', at: [0, 0, 0], min: -360, max: 360, now: 0 };
  quiet(wrong({ hinges: { pinion: { on: 'arm' } }, joints: [arm] }), 'the gear is on an arm that turns');
  quiet(wrong({ joints: [arm], tie: { joints: ['pinion_turn', 'arm_turn', 'drum_turn'], ratio: undefined, ratios: [0.5, 1] } }), 'a joint that follows two');
  quiet(wrong({ tie: { ratio: undefined, follows: [[0, 0], [180, 90], [360, 0]] } }), 'a joint that follows a table');
  quiet(wrong({ pinion: { at: [20, 0, 8] } }), 'above the ring');
  quiet(wrong({ x: 45 }), 'outside the ring');
  quiet(wrong({ x: 0 }), 'on the axis of the ring, so by way of planets');
  quiet(wrong({ ratio: 'gone' }), 'a ratio that is missing');
});

test('a planetary gearbox with a ring that stands still gives nothing for its ties', () => {
  const part = gearbox();
  const hinge = (group, at, on) => ({ id: `${group}_turn`, group, axis: '+Z', at, min: -360, max: 360, now: 0, ...(on && { on }) });
  part.joints = [hinge('sun', [0, 0, 0]), hinge('carrier', [0, 0, 0]), ...[0, 120, 240].map((deg, i) => hinge(`p${i + 1}`, around(15, deg), 'carrier'))];
  part.ties = [
    { id: 'slow', joints: ['sun_turn', 'carrier_turn'], ratio: 0.2 },
    ...[1, 2, 3].map((i) => ({ id: `roll${i}`, joints: ['carrier_turn', `p${i}_turn`], ratio: '-48/18' })),
  ];
  quiet(part);
});
