// The 3MF for printing: each piece is a closed object under its own name.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from './part.js';
import { writeThreeMF } from '../src/three-mf.js';
import { loadKernel } from './load-kernel.js';

const kernel = await loadKernel();
const near = (a, b, share = 0.01) => assert.ok(Math.abs(a - b) <= share * Math.abs(b), `${a} is not ${b}`);
const rect = (w, h) => ({ kind: 'rect', w, h });
const base = { id: 'base', type: 'extrude', group: 'pencil_box', depth: 20, shape: rect(60, 40) };
const lid = { id: 'top', type: 'extrude', group: 'lid', depth: 5, shape: rect(60, 40), at: [0, 0, 20] };
const box = {
  name: 'Box',
  params: {},
  features: [
    base,
    { id: 'round', type: 'fillet', group: 'pencil_box', r: 4, edges: { dir: 'Z' } },
    { id: 'room', type: 'extrude', op: 'cut', group: 'pencil_box', depth: 18, shape: rect(50, 30), at: [0, 0, 2] },
    lid,
    { id: 'grip', type: 'hole', group: 'lid', d: 8, at: [10, 0, 25], face: '+Z' },
  ],
  joints: [{ id: 'hinge', group: 'lid', axis: '-X', at: [0, 20, 20], min: 0, max: 110, now: 45 }],
};

// What the system's own unzip makes of the bytes: it checks the zip and gives the text of the model.
function unzipped(bytes) {
  const dir = mkdtempSync(path.join(tmpdir(), 'threemf-'));
  try {
    const file = path.join(dir, 'part.3mf');
    writeFileSync(file, bytes);
    assert.match(execFileSync('unzip', ['-t', file], { encoding: 'utf8' }), /No errors detected/);
    const names = execFileSync('unzip', ['-Z1', file], { encoding: 'utf8' }).trim().split('\n');
    assert.deepEqual(names, ['[Content_Types].xml', '_rels/.rels', '3D/3dmodel.model']);
    return execFileSync('unzip', ['-p', file, '3D/3dmodel.model'], { encoding: 'utf8', maxBuffer: 1e9 });
  } finally {
    rmSync(dir, { recursive: true });
  }
}

function read(bytes) {
  const xml = unzipped(bytes);
  assert.match(xml, /<model unit="millimeter"/);
  const objects = [...xml.matchAll(/<object id="(\d+)" type="model" name="([^"]*)"[^>]*>(.*?)<\/object>/gs)].map(([, id, name, mesh]) => {
    const points = [...mesh.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"\/>/g)].map((m) => m.slice(1).map(Number));
    const triangles = [...mesh.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"\/>/g)].map((m) => m.slice(1).map(Number));
    return { id, name, points, triangles };
  });
  assert.deepEqual([...xml.matchAll(/<item objectid="(\d+)"\/>/g)].map(([, id]) => id), objects.map(({ id }) => id));
  return objects;
}

// Each edge is walked once in each direction, so exactly two triangles share it and both face the same way.
function closed({ name, triangles }) {
  const walked = new Set();
  for (const t of triangles) {
    for (const k of [0, 1, 2]) {
      const edge = `${t[k]} ${t[(k + 1) % 3]}`;
      assert.ok(!walked.has(edge), `an edge of ${name} is there twice`);
      walked.add(edge);
    }
  }
  for (const edge of walked) assert.ok(walked.has(edge.split(' ').reverse().join(' ')), `${name} is open`);
}
const volume = ({ points, triangles }) => triangles.reduce((sum, t) => {
  const [a, b, c] = t.map((i) => points[i]);
  return sum + (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
}, 0);
const reach = ({ points }, k) => [Math.min(...points.map((p) => p[k])), Math.max(...points.map((p) => p[k]))];

async function saved(part) {
  kernel.buildToPrint(part);
  const file = kernel.threeMf(part);
  assert.equal(file.type, 'model/3mf');
  return read(new Uint8Array(await file.arrayBuffer()));
}

test('a box with a lid is two closed pieces with their names and volumes, side by side', async () => {
  const objects = await saved(box);
  assert.deepEqual(objects.map(({ name }) => name), ['pencil box', 'lid']);
  const volumes = ['pencil_box', 'lid'].map((group) => kernel.build({ ...box, joints: [], features: box.features.filter((f) => f.group === group) }).volume);
  objects.forEach((one, i) => {
    closed(one);
    near(volume(one), volumes[i]);
    assert.equal(reach(one, 2)[0], 0);
  });
  const [first, second] = objects.map((one) => reach(one, 1));
  assert.ok(second[0] - first[1] > 1 || first[0] - second[1] > 1, 'they lie apart');
});

test('round, blended, hollow and turned pieces are closed too', async () => {
  const shapes = {
    ball: [{ type: 'sphere', d: 31.7 }],
    ring: [{ type: 'revolve', profile: [[13.1, 0], [20.7, 0], [17.3, 9.1]] }],
    cup: [{ type: 'extrude', depth: 33.3, shape: { kind: 'circle', d: 41.7 }, hollow: { t: 1.7, open: '+Z' } }],
    block: [{ type: 'extrude', depth: 17.1, shape: rect(43.3, 21.7), rotate: [13, 27, 41] }, { type: 'fillet', r: 3.3, edges: 'all' }],
  };
  const features = Object.entries(shapes).flatMap(([group, steps], g) => steps.map((f, i) => ({ id: `${group}${i}`, group, ...(f.type !== 'fillet' && { at: [g * 70.7, 0, 0] }), ...f })));
  const objects = await saved({ name: 'Shapes', params: {}, features });
  assert.deepEqual(objects.map(({ name }) => name), Object.keys(shapes));
  objects.forEach(closed);
});

test('one piece has the name of the part, and what is bought is left out', async () => {
  const servo = { id: 'servo', type: 'bought', group: 'servo', part: 'servo standard', at: [0, 0, 60] };
  const objects = await saved({ ...box, joints: [], features: [base, servo] });
  assert.deepEqual(objects.map(({ name }) => name), ['Box']);
});

test('a name with marks of XML in it gives valid XML', async () => {
  const name = 'nut & <bolt> "M3"\u0001';
  const corners = { vertices: [0, 0, 0, 10, 0, 0, 0, 10, 0, 0, 0, 10], triangles: [0, 2, 1, 0, 1, 3, 1, 2, 3, 0, 3, 2] };
  const [one] = read(new Uint8Array(await writeThreeMF([{ name, color: '#cfd6dc', ...corners }]).arrayBuffer()));
  assert.equal(one.name, 'nut &amp; &lt;bolt&gt; &quot;M3&quot; ');
  near(volume(one), 1000 / 6);
});
