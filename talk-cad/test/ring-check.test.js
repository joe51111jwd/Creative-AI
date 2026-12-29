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
