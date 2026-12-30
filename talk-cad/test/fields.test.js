import { test } from './part.js';
import assert from 'node:assert/strict';
import { CASES } from '../scripts/eval-cases.mjs';
import { unknownFields } from '../src/fields.js';
import { TYPES } from '../src/model.js';
import { GUIDE, MOVING } from '../src/prompt.js';
import { loadKernel } from './load-kernel.js';

const rect = { kind: 'rect', w: 20, h: 10 };
const known = (f) => assert.equal(unknownFields(f), null, JSON.stringify(f));

test('a step with fields that do nothing is built, with one warning that names them all', async () => {
  const kernel = await loadKernel();
  const block = { id: 'base', type: 'extrude', depth: 5, draft: 3, hollw: { t: 1 }, shape: { ...rect, taper: 5 } };
  const build = () => kernel.build({ name: 't', params: {}, notes: [], features: [block] });
  const want = [{ id: 'base', level: 'warning', text: '"draft", "hollw" and "taper" in "shape" are not known on an extrude, so they were left out' }];
  const out = build();
  assert.ok(Math.abs(out.volume - 1000) < 1e-3);
  assert.deepEqual(out.problems, want);
  assert.deepEqual(build().problems, want, 'also when the step comes from the cache');
});

test('a step that is refused reports only why', async () => {
  const kernel = await loadKernel();
  const { problems } = kernel.build({ name: 't', params: {}, notes: [], features: [{ id: 'a', type: 'extrude', depth: 0, draft: 3, shape: rect }] });
  assert.deepEqual(problems, [{ id: 'a', level: 'error', text: 'depth must not be 0' }]);
});

test('a field that only works on other steps is reported once', async () => {
  const kernel = await loadKernel();
  for (const step of [{ type: 'hole', d: 2 }, { type: 'fillet', r: 1 }, { type: 'shell', t: 1 }]) {
    for (const [name, value] of [['within', { shape: rect }], ['blend', 1], ['outside', 'base']]) {
      const { problems } = kernel.build({ name: 't', params: {}, notes: [], features: [
        { id: 'base', type: 'extrude', depth: 5, shape: rect },
        { id: 'a', ...step, [name]: value },
      ] });
      assert.equal(problems.filter((p) => p.text.includes(`"${name}"`)).length, 1, `${name} on ${step.type}: ${JSON.stringify(problems)}`);
    }
  }
});

test('a step without a size it needs names that field, and those that are not known beside it', async () => {
  const kernel = await loadKernel();
  const told = (step) => {
    const { problems } = kernel.build({ name: 't', params: {}, notes: [], features: [{ id: 'base', type: 'extrude', depth: 4, shape: { ...rect, w: 30 } }, { id: 'a', ...step }] });
    return problems.filter((p) => p.id === 'a').map((p) => `${p.level}: ${p.text}`);
  };
  const block = { type: 'extrude', depth: 5, shape: rect };
  const cases = [
    [{ ...block, shape: { kind: 'rect', w: 80, d: 40 } }, 'error: "h" in "shape" is missing; "d" is not known on a rect'],
    [{ ...block, shape: { kind: 'circle', r: 20 } }, 'error: "d" in "shape" is missing; "r" is not known on a circle'],
    [{ ...block, shape: { kind: 'slot', w: 5, h: 20 } }, 'error: "len" in "shape" is missing; "h" is not known on a slot'],
    [{ ...block, repeat: { linear: { n: 3, step: [30, 0, 0] } } }, 'error: "count" in "linear" is missing; "n" is not known in "linear"'],
    [{ ...block, hollow: { open: '+Z' } }, 'warning: it was left solid: "t" in "hollow" is missing'],
    [{ ...block, hollow: { wall: 1 } }, 'warning: it was left solid: "t" in "hollow" is missing; "wall" is not known in "hollow"'],
    [{ ...block, hollow: true }, 'warning: it was left solid: "t" in "hollow" is missing'],
    [{ ...block, round: { edges: 'all' } }, 'warning: its edges were left sharp: "r" in "round" is missing'],
    [{ ...block, hollow: {}, shape: { kind: 'ellipse', w: 4 } }, 'error: "h" in "shape" is missing'],
    [{ ...block, within: { shape: { kind: 'rect', w: 4 } } }, 'error: its "within" outline cannot be drawn: "h" in "shape" is missing'],
    [{ ...block, repeat: { linear: { count: 3 } } }, 'error: "step" in "linear" is missing'],
    [{ type: 'extrude', height: 5, shape: { kind: 'polygon' } }, 'error: "depth" is missing; "height" is not known on an extrude; "af" in "shape" is missing'],
    [{ type: 'cylinder', r: 5 }, 'error: "d" and "h" are missing; "r" is not known on a cylinder'],
    [{ type: 'sphere' }, 'error: "d" is missing'],
    [{ type: 'sheet', wall: 2 }, 'error: "rows" and "t" are missing; "wall" is not known on a sheet'],
    [{ type: 'flow', smooth: 2 }, 'error: "forms" is missing; "smooth" is not known on a flow'],
    [{ type: 'flow', forms: [{ kind: 'egg', size: [9, 9, 9] }, { kind: 'drum', d: 20, height: 5 }] }, 'error: "h" of a drum in "forms" is missing; "height" is not known on a drum'],
    [{ type: 'flow', forms: [{ kind: 'limb', d: 5 }] }, 'error: "path" of a limb in "forms" is missing'],
    [{ type: 'flow', forms: [{ kind: 'egg' }] }, 'error: "size" of an egg in "forms" is missing'],
    [{ type: 'flow', forms: [{ kind: 'egg', size: [9, null, 9] }] }, 'error: "size" in "forms" is not a size: null'],
    [{ type: 'fillet' }, 'error: "r" is missing'],
    [{ type: 'hole', d: 2, cbore: { d: 4 } }, 'error: "depth" in "cbore" is missing'],
    [{ type: 'loft', sections: [{ h: 0, shape: rect }, { t: 1, shape: rect }] }, 'error: "h" in "sections" is missing'],
    [{ type: 'sweep', path: [[0, 0, 0], [0, 0, 9]], sections: [{ shape: { kind: 'circle' } }] }, 'error: "d" in "shape" is missing'],
    [{ ...block, both: true, shape: { ...rect, r: true } }, 'error: "r" in "shape" is not a size: true'],
    [{ ...block, at: [0, null, 0] }, 'error: "at" is not a size: null'],
  ];
  for (const [step, want] of cases) assert.deepEqual(told(step), [want], JSON.stringify(step));
});

test('without any of its sizes, no step says just that a size is missing', async () => {
  const kernel = await loadKernel();
  for (const type of TYPES) {
    const { problems } = kernel.build({ name: 't', params: {}, notes: [], features: [{ id: 'base', type: 'extrude', depth: 5, shape: rect }, { id: 'a', type }] });
    const error = problems.find((p) => p.id === 'a' && p.level === 'error');
    assert.ok(error, type);
    assert.doesNotMatch(error.text, /undefined/, type);
  }
});

test('a gear has a bore, and a ring with teeth inside an outer diameter', () => {
  const ring = { id: 'a', type: 'gear', teeth: 48, module: 1.5, h: 8, inside: true, play: 0.2, turn: 5, helix: 20, herringbone: true };
  known({ ...ring, od: 85 });
  known({ ...ring, inside: false, bore: 6 });
  known({ ...ring, inside: false, bore: 6, partner: 20, shafts: 80 });
  known({ ...ring, inside: false, bore: 6, cone: 45 });
  assert.equal(unknownFields({ ...ring, inside: false, bore: 6, od: 85 }), '"od" is not known on a gear, so it was left out');
});

test('one unknown field is named with its step', () => {
  assert.equal(unknownFields({ id: 's', type: 'sphere', d: 5, scale: 2 }), '"scale" is not known on a sphere, so it was left out');
});

test('every type of step is checked', () => {
  for (const type of TYPES) assert.match(unknownFields({ id: 'a', type, nonsense: 1 }) ?? '', /^"nonsense" is not known on an? /, type);
});

test('unknown fields inside other fields are found', () => {
  const found = (more, type = 'extrude') => unknownFields({ id: 'a', type, ...more })?.split(' not known')[0];
  assert.equal(found({ round: { r: 1, edge: 'all' } }), '"edge" in "round" is');
  assert.equal(found({ hollow: { t: 1, sides: ['+Z'] } }), '"sides" in "hollow" is');
  assert.equal(found({ rot: { axis: 'Z', angle: 5 } }), '"angle" in "rot" is');
  assert.equal(found({ repeat: [{ mirror: 'X' }, { linear: { count: 2, gap: 4 } }] }), '"gap" in "linear" is');
  assert.equal(found({ repeat: { circle: { n: 4 }, grid: 1 } }), '"n" in "circle" and "grid" in "repeat" are');
  assert.equal(found({ cbore: { d: 9, h: 2 }, csink: { d: 9, deg: 90 } }, 'hole'), '"h" in "cbore" and "deg" in "csink" are');
  assert.equal(found({ shape: { ...rect, holes: [{ kind: 'circle', d: 2, r: 1 }], also: [{ ...rect, len: 3 }], band: { w: 1, t: 2 } } }), '"r" in "holes", "len" in "also" and "t" in "band" are');
  assert.equal(found({ sections: [{ h: 0, shape: { ...rect, d: 1 } }, { h: 5, shape: { ...rect, d: 1 } }] }, 'loft'), '"d" in "shape" is');
  assert.equal(found({ forms: [{ kind: 'egg', size: [5, 5, 5], d: 5 }] }, 'flow'), '"d" in "forms" is');
  assert.equal(found({ profile: { points: [[0, 0], [5, 0], [0, 5]], bulge: 1 } }, 'revolve'), '"bulge" in "profile" is');
});

test('other spellings, and fields that are on their way, are known', () => {
  known({ id: 'a', label: 'A', type: 'cylinder', d: 5, depth: 4, d2: 3, off: false, group: 'lid', blend: 1, round: 1, hollow: { t: 1 } });
  known({ id: 'a', type: 'extrude', depth: 5, shape: rect, within: { axis: '+X', at: [0, 0, 0], shape: rect } });
  known({ id: 'a', type: 'extrude', depth: 5, shape: { kind: 'path', points: [[0, 0], [5, 0], [0, 5]], r: 1 } });
  known({ id: 'a', type: 'extrude', depth: 5, shape: { kind: 'polygon', d: 5, c: [1, 1], angle: 30 } });
  known({ id: 'a', type: 'extrude', depth: 5, shape: { kind: 'gear', teeth: 24, module: 2, pressure: 25, play: 0.2, inner: true } });
  known({ id: 'a', type: 'extrude', depth: 5, shape: { kind: 'rack', teeth: 10, module: 2, h: 8, pressure: 25, play: 0.2 } });
  known({ id: 'a', type: 'revolve', profile: { start: [0, 0], to: [[5, 0], [0, 5]], r: 1 }, angle: 90 });
  known({ id: 'a', type: 'revolve', profile: [[0, 0], [5, 0, 1], { curve: [[6, 3], [4, 6]], smooth: true }, { arc: [2, 8], via: [3, 7.5] }, [0, 8]] });
  known({ id: 'a', type: 'spring', d: 10, wire: 1, h: 20, turns: 5, legs: [10, 'arm'], angle: 90 });
  known({ id: 'a', type: 'fillet', d: 2 });
  known({ id: 'a', type: 'chamfer', size: 2 });
  known({ id: 'a', type: 'sphere', size: [1, 2, 3] });
  known({ id: 'a', type: 'sheet', rows: [], t: 2, corners: 0.5 });
  known({ id: 'a', type: 'flow', melt: 5, wall: 2, cell: 3, forms: [{ kind: 'limb', path: [], d: [5], mirror: 'X' }, { kind: 'block', at: [0, 0, 0], size: [5, 5, 5], r: 1, op: 'cut', blend: 2 }] });
  known({ id: 'a', type: 'loft', sections: [], ruled: false, dome: 2 });
  known({ id: 'a', type: 'sweep', path: [[0, 0, 0], [0, 0, 9]], sections: [{ t: 0, shape: rect }] });
  known({ id: 'a', type: 'copy', of: 'b', mirror: 'X', move: [1, 0, 0], rot: { axis: 'Z', deg: 90 } });
  known({ id: 'a', type: 'copy', of: 'left', group: 'right', shift: [30, 0, 0] });
  known({ id: 'a', type: 'extrude', repeat: { mirror: 'X', at: 5 } });
});

test('every field the kernel looks for on a step is known', async () => {
  const kernel = await loadKernel();
  const steps = {
    extrude: { depth: 5, shape: rect },
    revolve: { profile: [[0, 0], [5, 0], [0, 5]] },
    cylinder: { d: 5, h: 5 },
    sphere: { d: 5 },
    sheet: { t: 2, rows: [[[-20, -20, 0], [20, -20, 0]], [[-20, 20, 0], [20, 20, 5]]] },
    flow: { melt: 4, forms: [{ kind: 'egg', size: [30, 30, 20] }] },
    hole: { d: 2 },
    tube: { d: 2, path: [[0, 0, 0], [0, 0, 9]] },
    spring: { d: 10, wire: 1, h: 20, turns: 5 },
    thread: { d: 10, pitch: 2, h: 5, depth: 1 },
    gear: { teeth: 12, module: 2, h: 8, bore: 6 },
    cam: { tie: 'lift', group: 'wheel', d: 20, h: 5, roller: 6 },
    rack: { axis: '+X', face: '+Y', teeth: 6, module: 2, w: 8, back: 6 },
    bought: { part: 'servo micro' },
    loft: { sections: [{ h: 0, shape: rect }, { h: 5, shape: rect }] },
    sweep: { path: [[0, 0, 0], [0, 0, 9]], sections: [{ t: 0, shape: rect }] },
    copy: { of: 'source', group: 'twin', mirror: 'X' },
    fillet: {}, // without a size, so that every name for it is tried
    chamfer: {},
    shell: { t: 1 },
    pocket: { for: 'source', gap: 0.3 },
  };
  for (const type of TYPES) {
    assert.ok(steps[type], `an example of ${type} is needed here`);
    const read = new Set();
    const watched = new Proxy({ id: 'a', type, ...steps[type] }, {
      get(f, name) {
        if (typeof name === 'string') read.add(name);
        return f[name];
      },
    });
    const joints = [{ id: 'turn', group: 'wheel', axis: '+Z', at: [0, 0, 0], min: 0, max: 360, now: 0 }, { id: 'slide', type: 'slide', group: 'rod', axis: '+X', min: 0, max: 9, now: 0 }];
    const ties = [{ id: 'lift', joints: ['turn', 'slide'], follows: [[0, 0], [180, 4], [360, 0]] }];
    const { problems } = kernel.build({ name: 't', params: {}, notes: [], ...(type === 'cam' && { joints, ties }), features: [
      { id: 'base', type: 'extrude', depth: 5, shape: rect },
      { id: 'other', type: 'extrude', group: 'source', depth: 5, shape: { ...rect, w: 8, h: 4 } },
      watched,
    ] });
    if (Object.keys(steps[type]).length) assert.ok(!problems.some((p) => p.level === 'error'), `${type}: ${JSON.stringify(problems)}`);
    read.delete('toJSON'); // JSON.stringify asks for it
    read.delete('within'); // looked for on every step, though only an extrude takes it
    for (const name of read) assert.equal(unknownFields({ id: 'a', type, [name]: 1 }), null);
  }
});

// The object or list that starts at `from`, with its placeholders filled in: {"id","d":outside diameter,"shape":SHAPE}.
function example(text, from) {
  let depth = 0;
  let end = from;
  do {
    if ('[{'.includes(text[end])) depth++;
    if (']}'.includes(text[end])) depth--;
    end++;
  } while (depth);
  const filled = text.slice(from, end)
    .replace(/("[^"]*")|[A-Za-z][\w ]*/g, (word, quoted) => quoted ?? ({ SHAPE: '{"kind":"rect"}', true: word, false: word }[word] ?? '1'))
    .replace(/([{,])("\w+")(?=[,}])/g, '$1$2:1')
    .replace(/,?\.\.\./g, '');
  return JSON.parse(filled);
}

const examples = (text, start) => [...text.matchAll(start)].map((m) => example(text, m.index + m[0].length - 1));

test('no step in the guide has a field that is reported', () => {
  const steps = [...examples(GUIDE, /^[a-z, ]+\{(?="id")/gm), ...examples(GUIDE + MOVING, /\{"feature":\{/g)];
  // The guide has one example for fillet and chamfer together. It may leave out the gear, which works without it.
  assert.deepEqual([...new Set([...steps.map((f) => f.type), 'gear'])].sort(), TYPES.filter((t) => t !== 'chamfer').sort());
  steps.forEach(known);

  const shapes = examples(GUIDE, /\{(?="kind":"(?!circle"\}))/g);
  const isForm = ({ kind }) => ['limb', 'egg', 'block', 'drum'].includes(kind);
  assert.deepEqual([...new Set(shapes.filter(isForm).map(({ kind }) => kind))].sort(), ['block', 'drum', 'egg', 'limb']);
  known({ id: 'a', type: 'flow', forms: shapes.filter(isForm) });
  assert.ok(shapes.filter((shape) => !isForm(shape)).length >= 6);
  for (const shape of shapes.filter((one) => !isForm(one))) known({ id: 'a', type: 'extrude', shape });
  for (const name of ['band', 'holes', 'also']) {
    const found = examples(GUIDE, new RegExp(`"${name}":[{[]`, 'g'));
    assert.ok(found.length, name);
    for (const value of found) known({ id: 'a', type: 'extrude', shape: { kind: 'rect', [name]: value } });
  }
  for (const name of ['round', 'hollow', 'rot', 'repeat', 'cbore', 'csink']) {
    const found = examples(GUIDE, new RegExp(`"${name}":[{[]`, 'g'));
    assert.ok(found.length, name);
    for (const value of found) known({ id: 'a', type: 'hole', [name]: value });
  }
  const copies = examples(GUIDE, /\{(?="(linear|circle|mirror)":)/g);
  assert.ok(copies.length >= 3);
  for (const repeat of copies) known({ id: 'a', type: 'hole', repeat });
  // Told in words beside the example.
  known({ id: 'a', type: 'hole', tip: true, thread: 'M6' });
  known({ id: 'a', type: 'thread', d: 10, pitch: 2, h: 5, depth: 1, hand: 'left' });
  known({ id: 'a', type: 'cylinder', d2: 4 });
  known({ id: 'a', type: 'tube', smooth: true });
  known({ id: 'a', type: 'loft', ruled: false });
});

test('no true part of the evaluation has a field that is reported', () => {
  for (const { truth } of CASES) truth.features.forEach(known);
});
