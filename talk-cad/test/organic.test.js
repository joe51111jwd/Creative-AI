import { test } from './part.js';
import assert from 'node:assert/strict';
import { importSTEP, measureVolume } from 'replicad';
import { applyLine, clone, emptyPart, scaleGuesses, scaleWhole, scopeOf, spanOf } from '../src/model.js';
import { boxAround, fieldOf, inside, patchesOf, pointOf, sheetNet, skinOf } from '../src/organic.js';
import { GUIDE } from '../src/prompt.js';
import { refusedAfter, refusedField } from '../src/sculpted.js';
import { finish } from '../src/kernel.js';
import { loadKernel } from './load-kernel.js';

const near = (a, b, slack, text) => assert.ok(Math.abs(a - b) <= slack, `${text ?? ''} ${a} is not within ${slack} of ${b}`);
const partOf = (...features) => ({ name: 'part', params: { t: { value: 2, unit: 'mm' }, rise: { value: 8, unit: 'mm' } }, features, joints: [], notes: [] });
const flatRows = [-30, 0, 30].map((y) => [-40, 0, 40].map((x) => [x, y, 0]));
const curved = { id: 'cover', type: 'sheet', t: 't', corners: 0.5, rows: [
  [[-40, -30, 0], [0, -30, 'rise'], [40, -30, 0]],
  [[-40, 0, 'rise'], [0, 0, '2*rise'], [40, 0, 'rise']],
  [[-40, 30, 0], [0, 30, 'rise'], [40, 30, 0]],
] };

const flow = (more) => ({ id: 'body', type: 'flow', melt: 12, cell: 6, forms: [
  { kind: 'drum', axis: '+Y', at: [-50, 0, 0], d: 40, h: 36, r: 6 },
  { kind: 'drum', axis: '+Y', at: [50, 0, 0], d: 32, h: 30, r: 6 },
  { kind: 'limb', path: [[-50, 0, 0], [0, 0, 14], [50, 0, 0]], d: [24, 18, 20] },
], ...more });
const BODIES = {
  link: { melt: 12, cell: 6, wall: 2, forms: [
    { kind: 'drum', at: [-50, 0, 0], along: [0, 1, 0], rad: 20, high: 36, r: 6 },
    { kind: 'drum', at: [50, 0, 0], along: [0, 1, 0], rad: 16, high: 30, r: 6 },
    { kind: 'limb', path: [[-50, 0, 0], [0, 0, 14], [50, 0, 0]], widths: [[24, 24], [18, 18], [20, 20]] },
  ] },
  'mirrored eggs with a cut': { melt: 26, cell: 8, wall: 2.5, forms: [
    { kind: 'block', at: [0, 14, 0], half: [59, 29, 18], r: 17 },
    { kind: 'egg', mirror: ['X'], at: [52, 16, 4], half: [31, 32, 21] },
    { kind: 'egg', mirror: ['X'], cut: true, blend: 8, at: [0, -46, -14], half: [28, 46, 30] },
  ] },
  coil: { melt: 4, cell: 5, wall: 2, forms: [
    { kind: 'limb', path: Array.from({ length: 13 }, (_, i) => [30 * Math.cos((i * Math.PI) / 4), 30 * Math.sin((i * Math.PI) / 4), i * 4]), widths: [[14, 14]] },
  ] },
};

test('the field of one form is the distance from its skin', () => {
  const off = (form, p) => fieldOf([form], 0)(p);
  near(off({ kind: 'drum', at: [1, 0, 0], along: [0, 0, 1], rad: 10, high: 8, r: 2 }, [14, 0, 0]), 3, 1e-9, 'drum');
  near(off({ kind: 'block', at: [0, 0, 1], half: [10, 5, 4], r: 1 }, [0, 0, 7]), 2, 1e-9, 'block');
  near(off({ kind: 'egg', mirror: ['X'], at: [20, 0, 0], half: [5, 6, 7] }, [-20, 8, 0]), 2, 1e-9, 'mirrored egg');
  near(off({ kind: 'limb', path: [[0, 0, 0], [40, 0, 0]], widths: [[10, 6]] }, [20, 0, 5]), 2, 1e-9, 'limb');
});

test('melted forms make one closed net whose patches lie on the skin', () => {
  const { forms, melt, cell } = BODIES.link;
  const field = fieldOf(forms, melt);
  const net = skinOf(field, boxAround(forms, melt), cell);
  assert.ok(net.around.every((ring) => ring.length >= 3));
  const off = patchesOf(net).flatMap((patch) => [[0, 0], [0.5, 0.5], [1, 0.5]].map(([u, v]) => Math.abs(field(pointOf(patch, u, v)))));
  near(Math.max(...off), 0, 0.6, 'the spot farthest off');
});

for (const [name, { forms, melt, cell, wall }] of Object.entries(BODIES)) test(`the hollow inside a flow keeps to its wall, without many looks at the forms: ${name}`, () => {
  let looks = 0;
  const field = fieldOf(forms, melt);
  const box = boxAround(forms, melt);
  const [close, exact] = inside((p) => {
    looks++;
    return field(p);
  }, wall);
  skinOf(close, box, cell);
  const cheap = looks;
  const net = skinOf(close, box, cell, exact);
  const more = (looks - 2 * cheap) / net.points.length;
  assert.ok(more < 700, `the true distance takes ${more} more looks at the forms for each point`);
  near(Math.max(...net.points.map((p) => Math.abs(exact(p)))), 0, 0.01, 'the point farthest off');
});

test('patches beside each other share their whole side', () => {
  const net = sheetNet([[[-20, 0, 5], [0, 0, 0], [20, 0, 5]], [[-20, 30, 5], [0, 30, 0], [20, 30, 5]]], 2, 0.5, 6, 6);
  const patches = patchesOf(net);
  const sides = new Map();
  net.cells.forEach((cell, n) => {
    const p = patches[n];
    [[p[0][0], p[0][1], p[0][2], p[0][3]], [p[0][3], p[1][3], p[2][3], p[3][3]], [p[3][3], p[3][2], p[3][1], p[3][0]], [p[3][0], p[2][0], p[1][0], p[0][0]]]
      .forEach((line, i) => sides.set(`${cell[i]} ${cell[(i + 1) % 4]}`, line));
  });
  for (const [key, line] of sides) assert.deepEqual(sides.get(key.split(' ').reverse().join(' ')).toReversed(), line);
});

test('a sheet is equally thick up to its rim, and the rim is round', () => {
  const steps = Array.from({ length: 33 }, (_, i) => i / 16 - 1); // so close that the sheet is the bowl itself
  const rowsOf = (deep) => steps.map((v) => steps.map((u) => [40 * u, 30 * v, -deep * (u * u + v * v)]));
  // How far a point is from the bowl z = -deep * ((x / 40)² + (y / 30)²): along the slope at the nearest place of it.
  const away = ([x, y, z], deep) => {
    let [a, b, up] = [x, y, 0];
    for (let i = 0; i < 20; i++) {
      up = z + deep * ((a / 40) ** 2 + (b / 30) ** 2);
      [a, b] = [x - (2 * deep * a * up) / 1600, y - (2 * deep * b * up) / 900];
    }
    return Math.hypot(x - a, y - b, up);
  };
  const parts = Array.from({ length: 9 }, (_, i) => i / 8);
  for (const [name, deep] of [['flat', 0], ['curved', 8]]) for (const t of [2, 4]) for (const corners of [0, 0.5, 1]) {
    const text = `${name}, ${t} mm, corners ${corners}:`;
    const net = sheetNet(rowsOf(deep), t, corners);
    const patches = patchesOf(net);
    assert.equal(patches.length, 384, text);
    let worst = 0;
    for (const patch of patches.slice(0, net.rim)) for (const u of parts) for (const v of parts) {
      worst = Math.max(worst, Math.abs(away(pointOf(patch, u, v), deep) - t / 2));
    }
    assert.ok(worst < 0.03, `${text} ${worst} off`);
    if (name === 'flat') for (const patch of patches.slice(net.rim)) for (const u of parts) {
      const [x, y, height] = pointOf(patch, u, 0);
      const [cx, cy] = patch[0][0];
      near(Math.hypot(x - cx, y - cy, height), t / 2, 0.05, `${text} rim`);
    }
  }
});

test('a sheet goes through its points with its thickness', async () => {
  const kernel = await loadKernel();
  const flat = kernel.build(partOf({ id: 'seat', type: 'sheet', t: 't', rows: flatRows }));
  assert.deepEqual(flat.problems, []);
  near(flat.box[1][2] - flat.box[0][2], 2, 0.01, 'thickness');
  near(flat.volume, 2 * 80 * 60, 1000, 'volume');
  assert.equal(flat.pieces, 1);
  const thick = kernel.build(partOf({ id: 'seat', type: 'sheet', t: 4, rows: flatRows })); // the next test builds the curved ones
  assert.deepEqual(thick.problems, []);
  assert.equal(thick.pieces, 1);
  near(thick.box[1][2] - thick.box[0][2], 4, 0.01, 'thickness');
});

test('a curved sheet follows the sizes it names, and a hole goes through it', async () => {
  const kernel = await loadKernel();
  const build = (sizes, ...more) => {
    const part = partOf(curved, ...more);
    for (const [name, value] of Object.entries(sizes)) part.params[name].value = value;
    const out = kernel.build(part);
    assert.deepEqual(out.problems, []);
    assert.equal(out.pieces, 1);
    return out;
  };
  const thin = build({});
  near(thin.box[1][2], 17, 0.3, 'top');
  near(build({ t: 4 }).volume / thin.volume, 2, 0.15, 'twice as thick');
  near(build({ rise: 12 }).box[1][2], 25, 0.3, 'top of the deeper one');
  const holed = build({}, { id: 'bore', type: 'hole', axis: '-Z', at: [0, 0, 30], d: 10, depth: 'through' });
  near(thin.volume - holed.volume, Math.PI * 25 * 2, 8, 'what the hole takes away');
});

test('a flow is one solid that later steps can cut, and "wall" makes it hollow', async () => {
  const kernel = await loadKernel();
  const build = (t, ...features) => {
    const part = partOf(...features);
    part.params.t.value = t;
    const out = kernel.build(part);
    assert.deepEqual(out.problems, []);
    assert.equal(out.pieces, 1);
    return out;
  };
  const solid = build(2, flow());
  const hollow = build(2, flow({ wall: 't' }));
  assert.ok(hollow.volume > solid.volume * 0.15 && hollow.volume < solid.volume * 0.5, `${hollow.volume} of ${solid.volume}`);
  near(build(3, flow({ wall: 't' })).volume / hollow.volume, 1.45, 0.1, 'a thicker wall');
  const bored = build(2, flow({ wall: 't' }), { id: 'bore', type: 'hole', axis: '+Y', at: [-50, -30, 0], d: 10 });
  near(hollow.volume - bored.volume, 2 * Math.PI * 25 * 2, 30, 'what the bore takes out of both walls');
});

test('a wall that fills a thin neck leaves a space on each side of it', async () => {
  const kernel = await loadKernel();
  const ends = { kind: 'egg', at: [30, 0, 0], size: [36, 36, 36], mirror: 'X' };
  const neck = { kind: 'limb', path: [[-30, 0, 0], [30, 0, 0]], d: 9 };
  const build = (wall) => kernel.build(partOf({ id: 'bell', type: 'flow', melt: 3, cell: 3, wall, forms: [ends, neck] }));
  const [solid, hollow] = [build(undefined), build(5)];
  assert.deepEqual([...solid.problems, ...hollow.problems], []);
  near(solid.volume - hollow.volume, 2 * (4 / 3) * Math.PI * 13 ** 3, 900, 'the two spaces');
});

test('a flow that cannot be made says why', async () => {
  const kernel = await loadKernel();
  const told = (more) => kernel.build(partOf(flow(more))).problems.map((p) => p.text);
  const egg = { kind: 'egg', size: [20, 20, 20] };
  const cases = [
    [{ forms: [] }, 'a flow needs at least one form that is not a cut'],
    [{ forms: [{ kind: 'ball', d: 9 }] }, '"ball" is not a kind of form: use "limb", "egg", "block" or "drum"'],
    [{ forms: [{ size: [9, 9, 9] }] }, 'a form in "forms" has no "kind": use "limb", "egg", "block" or "drum"'],
    [{ forms: [{ kind: 'egg', size: 9 }] }, '"size" of an egg in "forms" must be [x, y, z]'],
    [{ forms: [{ kind: 'drum', d: 0, h: 5 }] }, '"d" of a drum in "forms" must be more than 0'],
    [{ forms: [{ kind: 'limb', path: [[0, 0, 0]], d: 5 }] }, 'the "path" of a limb needs at least 2 points, each in another place than the one before'],
    [{ forms: [{ ...egg, mirror: '+X' }] }, '"mirror" of a form must be "X", "Y" or "Z", or a list of them'],
    [{ forms: [egg, { ...egg, at: [90, 0, 0] }] }, 'the forms do not make one body: let each one overlap the others well'],
    [{ wall: 0 }, '"wall" must be more than 0'],
    [{ wall: 30 }, 'a wall of 30 mm does not fit'],
  ];
  for (const [more, want] of cases) assert.deepEqual(told(more), [want], JSON.stringify(more));
});

test('the example of a flow in the guide builds as one body', async () => {
  const kernel = await loadKernel();
  const lines = GUIDE.split('\n');
  const from = lines.findIndex((l) => l.startsWith('{"feature":{"id":"hook","type":"flow"'));
  const features = lines.slice(from, from + 2).map((l) => JSON.parse(l).feature);
  const sizes = { melt: 10, base_d: 44, reach: 45, tip_h: 12, arm_d: 16 };
  const out = kernel.build({ ...partOf(...features), params: Object.fromEntries(Object.entries(sizes).map(([name, value]) => [name, { value, unit: 'mm' }])) });
  assert.deepEqual(out.problems, []);
  assert.equal(out.pieces, 1);
  near(out.box[1][1], 0, 0.01, 'its flat back');
});

test('a sheet that cannot be made says why', async () => {
  const kernel = await loadKernel();
  const told = (more) => kernel.build(partOf({ ...curved, ...more })).problems.map((p) => p.text);
  assert.deepEqual(told({ t: 0 }), ['sheet thickness must be more than 0']);
  assert.deepEqual(told({ corners: 2 }), ['"corners" must be from 0 to 1']);
  assert.deepEqual(told({ rows: flatRows.slice(1, 2) }), ['a sheet needs at least 2 rows of at least 2 points']);
});

test('the first real length scales the points of a sheet, not how round its corners are', () => {
  const part = emptyPart();
  applyLine(part, { param: 'width', value: 80, unit: 'mm', source: 'guess' });
  applyLine(part, { feature: { id: 'cover', type: 'sheet', t: 2, corners: 0.5, rows: [[['-width/2', 0, 0], ['width/2', 0, 0]], [['-width/2', 60, 5], ['width/2', 60, 5]]] } });
  applyLine(part, { param: 'width', value: 160, unit: 'mm', source: 'said' });
  scaleGuesses(part, 'width', { value: 80, unit: 'mm', source: 'guess' }, 80);
  const [sheet] = part.features;
  assert.equal(sheet.corners, 0.5);
  assert.equal(sheet.t, 4);
  assert.deepEqual(sheet.rows[1][1], ['width/2', 120, 10]);
});

const bore = { id: 'bore', type: 'hole', axis: '-Z', at: [0, 0, 30], d: 10, depth: 'through' };
const block = { id: 'block', type: 'extrude', at: [0, 0, -10], depth: 20, shape: { kind: 'rect', w: 50, h: 40 } };
const shell = { id: 'last', type: 'shell', t: 0.5, open: '-Z' };

test('what a sheet cannot take is refused at once with what to do instead, and the sheet stays as it was', async () => {
  const kernel = await loadKernel();
  const make = (steps) => kernel.build(partOf(...steps), { later: true }); // without the slow looks at the whole part
  const told = (before, after, text) => {
    const { volume } = make(before);
    const start = performance.now();
    const out = make(after);
    const took = performance.now() - start;
    assert.equal(out.problems.length, 1);
    assert.match(out.problems[0].text, text);
    near(out.volume, volume, 1e-6, 'volume');
    return took;
  };
  const copied = [{ ...curved, group: 'a' }, { id: 'twin', type: 'copy', of: 'a', group: 'b', move: [0, 0, 40] }];
  for (const [steps, last, text] of [
    [[curved], { id: 'last', type: 'fillet', r: 0.5, edges: 'all' }, /round at its rim already, so leave the fillet out$/],
    [[curved], { id: 'last', type: 'chamfer', d: 0.5 }, /round at its rim already, so leave the chamfer out$/],
    [[curved], shell, /^a shell does not work on a body with a sheet in it: a sheet is a thin wall already/],
    [[curved, bore], shell, /^a shell does not work/],
    [copied, { ...shell, group: 'b' }, /^a shell does not work/],
  ]) assert.ok(told(steps, [...steps, last], text) < 1000, `${last.type} took too long`);
  told([curved], [{ ...curved, round: 1 }], /^"round" was left out: a sheet is round at its rim already$/);
  told([curved], [{ ...curved, hollow: { t: 0.5 } }], /^"hollow" was left out: a sheet is a thin wall already/);
  told([curved], [{ ...curved, blend: 1 }], /^"blend" was left out: .*put "blend" on the step that joins it$/);
});

test('the edge of a bore in a sheet is rounded or chamfered', async () => {
  const kernel = await loadKernel();
  const build = (...steps) => {
    const out = kernel.build(partOf(...steps), { later: true });
    assert.deepEqual(out.problems, []);
    return out.volume;
  };
  const sharp = build(curved, bore);
  for (const type of ['fillet', 'chamfer']) assert.ok(build(curved, bore, { id: 'soft', type, r: 0.5, edges: 'all' }) < sharp - 1, type);
});

test('a flow is told to use its wall, and only a flow or sheet alone has no edges', () => {
  const flow = { type: 'flow' };
  assert.match(refusedAfter(shell, [block, flow]), /give the flow a "wall" instead of a shell/);
  assert.match(refusedField(flow, 'hollow'), /give the flow a "wall" instead/);
  assert.match(refusedAfter({ type: 'fillet' }, [flow]), /smooth all over already, so leave the fillet out/);
  for (const [f, steps] of [[{ type: 'fillet' }, [flow, bore]], [{ type: 'chamfer' }, [{ ...flow, repeat: {} }]], [shell, [block, bore]], [bore, [flow]]]) assert.equal(refusedAfter(f, steps), null);
  assert.equal(refusedField(block, 'round'), null);
});

test.slow('a sheet is as large as its points say, and is scaled, turned, moved and mirrored like any other step', async () => {
  const kernel = await loadKernel();
  const build = (part) => {
    const out = kernel.build(part);
    assert.deepEqual(out.problems.filter(({ kind }) => kind !== 'loose'), []);
    return out;
  };
  const nearBox = (box, want, text) => box.flat().forEach((v, i) => near(v, want.flat()[i], 0.6, text));
  const square = { ...curved, corners: 0 }; // rounded corners would take away its lowest points
  const whole = build(partOf({ ...square, at: [60, 5, 0] }));
  nearBox(whole.box, [[19, -26, -1], [101, 36, 17]], 'moved');
  assert.deepEqual(spanOf(square, scopeOf(partOf())), [82, 62, 18]);

  const rounded = partOf(curved);
  const half = clone(rounded);
  scaleWhole(half, 0.5);
  near(build(half).volume / build(rounded).volume, 1 / 8, 1e-3, 'half as big');
  const mirrored = build(partOf({ ...square, at: [60, 5, 0], rot: { axis: 'Z', deg: 90 }, repeat: { mirror: 'X' } }));
  nearBox(mirrored.box, [[-91, -36, -1], [91, 46, 17]], 'turned and mirrored');
  near(mirrored.volume / whole.volume, 2, 1e-3, 'mirrored');
});

// The volume and the sizes of a list of triangles, each three points. Every edge must be walked as often one way as the other.
function whole(triangles, text) {
  const walked = new Map();
  const box = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  let volume = 0;
  for (const [a, b, c] of triangles) {
    volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    for (const [p, q] of [[a, b], [b, c], [c, a]]) walked.set(`${p} ${q}`, (walked.get(`${p} ${q}`) ?? 0) + 1);
    for (const p of [a, b, c]) p.forEach((v, k) => { box[0][k] = Math.min(box[0][k], v); box[1][k] = Math.max(box[1][k], v); });
  }
  const open = [...walked].filter(([edge, times]) => walked.get(edge.split(' ').reverse().join(' ')) !== times);
  assert.equal(open.length, 0, `${text}: open edges`);
  return { volume, sizes: sizesOf(box) };
}
const sizesOf = ([low, high]) => high.map((v, k) => v - low[k]);
const threes = (list) => Array.from({ length: list.length / 3 }, (_, i) => Array.from(list.slice(i * 3, i * 3 + 3)));

const READERS = {
  STEP: async (kernel) => {
    const solid = await importSTEP(kernel.step('Body'));
    const { vertices, triangles } = solid.mesh({ tolerance: 0.05, angularTolerance: 0.3 });
    const points = threes(vertices);
    whole(threes(triangles).map((t) => t.map((i) => points[i])), 'STEP');
    return { volume: measureVolume(solid), sizes: sizesOf(solid.boundingBox.bounds) };
  },
  STL: async (kernel) => {
    const file = new DataView(await kernel.stl().data.arrayBuffer());
    const corner = (at) => [0, 4, 8].map((k) => file.getFloat32(at + k, true));
    const read = whole(Array.from({ length: file.getUint32(80, true) }, (_, i) => [12, 24, 36].map((k) => corner(84 + i * 50 + k))), 'STL');
    return { ...read, bytes: file.byteLength };
  },
  '3MF': async (kernel, part) => {
    const text = await kernel.threeMf(part).text();
    const read = (tag) => [...text.matchAll(new RegExp(`<${tag} \\w+="([^"]+)" \\w+="([^"]+)" \\w+="([^"]+)"/>`, 'g'))].map((m) => m.slice(1).map(Number));
    const points = read('vertex');
    return whole(read('triangle').map((t) => t.map((i) => points[i])), '3MF');
  },
};

for (const [name, most, steps] of [
  ['a sheet with a hole', 2.5e6, [curved, { ...bore, at: [20, 10, 30] }]],
  ['a solid flow', 4e6, [flow()]],
  ['a hollow flow with a bore', 7e6, [flow({ wall: 2 }), { ...bore, axis: '+Y', at: [-50, -30, 0], depth: undefined }]],
]) test(`the STEP, STL and 3MF of ${name} open again, closed and as large as the model`, async () => {
  const kernel = await loadKernel();
  const part = partOf(...steps);
  const out = kernel.build(part, { later: true });
  assert.deepEqual(out.problems, []);
  if (steps[0].wall) assert.ok(out.volume < 30000, 'it is hollow'); // 92000 when solid
  for (const [format, read] of Object.entries(READERS)) {
    const { volume, sizes, bytes = 0 } = await read(kernel, part);
    assert.ok(bytes < most, `${format}: ${bytes} bytes`);
    near(volume, out.volume, out.volume * 0.01, `${format} volume`);
    sizes.forEach((v, k) => near(v, sizesOf(out.box)[k], 0.1, `${format} size`));
  }
});

test('a sheet turns on a hinge without a false warning', async () => {
  const kernel = await loadKernel();
  const along = (id, group, x, depth, d, more) => ({ id, group, type: 'extrude', axis: '+X', at: [x, -36, 8], depth, shape: { kind: 'circle', d }, ...more });
  const ear = (id, x) => along(id, 'base', x, 5, 0, { at: [x, -38, 8], shape: { kind: 'rect', w: 12, h: 8 } });
  const steps = [
    { id: 'wall', group: 'base', type: 'extrude', at: [0, -47, -10], depth: 24, shape: { kind: 'rect', w: 50, h: 8 } },
    ear('left', -15), ear('right', 10), along('pin', 'base', -12, 24, 4),
    { ...curved, group: 'cover' }, along('barrel', 'cover', -9.5, 19, 12), along('eye', 'cover', -9.6, 19.2, 4.4, { op: 'cut' }),
  ];
  const tops = [0, 40, 70].map((now) => {
    const out = kernel.build({ ...partOf(...steps), joints: [{ id: 'hinge', group: 'cover', axis: '+X', at: [0, -36, 8], min: 0, max: 70, now }] });
    assert.deepEqual([...out.problems, ...finish(kernel.check())], [], `at ${now} degrees`);
    assert.equal(out.bodies, 2);
    return out.box[1][2];
  });
  assert.ok(tops[0] < tops[1] && tops[1] < tops[2], `it opens: ${tops}`);
});
