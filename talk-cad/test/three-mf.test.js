// The 3MF file for a printer, read back by hand.
import assert from 'node:assert/strict';
import { crc32 } from 'node:zlib';
import { shadesOf } from '../src/shades.js';
import { writeThreeMF } from '../src/three-mf.js';
import { loadKernel } from './load-kernel.js';
import { test } from './part.js';

const near = (a, b, off = 1e-3) => a.forEach((v, k) => assert.ok(Math.abs(v - b[k]) < off, `${a} is not ${b}`));

// The files in a ZIP of stored files, by name, found through the list at its end.
function unzip(bytes) {
  const end = bytes.length - 22;
  assert.equal(bytes.readUInt32LE(end), 0x06054b50);
  const files = new Map();
  let at = bytes.readUInt32LE(end + 16);
  assert.equal(at + bytes.readUInt32LE(end + 12), end);
  for (let i = 0; i < bytes.readUInt16LE(end + 10); i++) {
    assert.equal(bytes.readUInt32LE(at), 0x02014b50);
    const start = bytes.readUInt32LE(at + 42);
    assert.equal(bytes.readUInt32LE(start), 0x04034b50);
    // From the version up to the lengths of the name and the extra, both headers say the same.
    assert.ok(bytes.subarray(at + 6, at + 32).equals(bytes.subarray(start + 4, start + 30)));
    const [method, sum, packed, size, long] = [bytes.readUInt16LE(at + 10), bytes.readUInt32LE(at + 16), bytes.readUInt32LE(at + 20), bytes.readUInt32LE(at + 24), bytes.readUInt16LE(at + 28)];
    const name = bytes.toString('utf8', at + 46, at + 46 + long);
    const data = bytes.subarray(start + 30 + long, start + 30 + long + size);
    assert.deepEqual([method, packed], [0, size]);
    assert.equal(crc32(data), sum, name);
    files.set(name, data.toString('utf8'));
    at += 46 + long;
  }
  assert.equal(at, end);
  return files;
}

const fieldsOf = (tag) => Object.fromEntries([...tag.matchAll(/([\w:]+)="([^"]*)"/g)].map(([, name, value]) => [name, value]));
const tags = (xml, name) => [...xml.matchAll(new RegExp(`<${name} [^>]*>`, 'g'))].map(([tag]) => fieldsOf(tag));

async function read(blob) {
  assert.equal(blob.type, 'model/3mf');
  const files = unzip(Buffer.from(await blob.arrayBuffer()));
  assert.deepEqual([...files.keys()], ['[Content_Types].xml', '_rels/.rels', '3D/3dmodel.model']);
  assert.equal(tags(files.get('_rels/.rels'), 'Relationship')[0].Target, '/3D/3dmodel.model');
  const xml = files.get('3D/3dmodel.model');
  assert.equal(tags(xml, 'model')[0].unit, 'millimeter');
  const colours = tags(xml, 'base');
  const objects = [...xml.matchAll(/<object [^>]*>.*?<\/object>/gs)].map(([text]) => {
    const { id, name, pid, pindex } = tags(text, 'object')[0];
    assert.equal(pid, tags(xml, 'basematerials')[0].id);
    const corners = tags(text, 'vertex').map(({ x, y, z }) => [x, y, z].map(Number));
    const faces = tags(text, 'triangle').map(({ v1, v2, v3 }) => [v1, v2, v3].map(Number));
    const box = [Math.min, Math.max].map((pick) => [0, 1, 2].map((k) => corners.reduce((v, p) => pick(v, p[k]), corners[0][k])));
    return { id, name, color: colours[pindex].displaycolor, corners, faces, box };
  });
  assert.deepEqual(tags(xml, 'item').map(({ objectid }) => objectid), objects.map(({ id }) => id));
  return objects;
}

// Every edge belongs to two triangles, which go along it in opposite ways.
function isClosed({ corners, faces }) {
  const edges = new Set();
  for (const face of faces) {
    face.forEach((a, k) => {
      const edge = `${a} ${face[(k + 1) % 3]}`;
      assert.ok(corners[a] && !edges.has(edge), edge);
      edges.add(edge);
    });
  }
  for (const edge of edges) assert.ok(edges.has(edge.split(' ').reverse().join(' ')), `${edge} is open`);
}

const volumeOf = ({ corners, faces }) => faces.reduce((sum, face) => {
  const [[a, b, c], [d, e, f], [g, h, i]] = face.map((k) => corners[k]);
  return sum + (a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g)) / 6;
}, 0);

const block = (w, h, depth, more) => ({ id: 'box', type: 'extrude', at: [0, 0, 0], depth, shape: { kind: 'rect', w, h }, ...more });

test('a box with a lid is a 3MF of two closed objects with their names and colours, side by side', async () => {
  const kernel = await loadKernel();
  const part = {
    name: 'Nuts & "bolts"',
    params: {},
    features: [
      block(60, 40, 20, { round: 5, hollow: { t: 2, open: '+Z' } }),
      block(60, 40, 4, { id: 'lid', group: 'top_lid', at: [0, 0, 30] }),
      { id: 'hole', type: 'hole', group: 'top_lid', axis: '-Z', at: [10, 0, 34], d: 8, depth: 'through' },
    ],
    joints: [{ id: 'hinge', group: 'top_lid', axis: '-X', at: [0, 20, 30], min: 0, max: 110, now: 45 }],
  };
  assert.deepEqual(kernel.buildToPrint(part), []);
  const objects = await read(kernel.threeMf(part));
  assert.deepEqual(objects.map(({ name }) => name), ['Nuts &amp; &quot;bolts&quot;', 'top lid']);
  const shades = shadesOf(part);
  assert.deepEqual(objects.map(({ color }) => color.toLowerCase()), ['', 'top_lid'].map((group) => shades.get(group).color));
  objects.forEach(isClosed);
  const [box, lid] = objects;
  near([...box.box[0], ...box.box[1]], [-30, -42.5, 0, 30, -2.5, 20]);
  near([...lid.box[0], ...lid.box[1]], [-30, 2.5, 0, 30, 42.5, 4]);
  near([volumeOf(lid)], [(60 * 40 - Math.PI * 16) * 4], 2);
});

test('corners at the same place are joined, also a hair apart, and a triangle that shrinks to a line is left out', async () => {
  // Each face of a pyramid with corners of its own, moved by less than counts, across a round number.
  const [a, b, c, top] = [[0, 0, 0], [10, 0, 0], [0, 10, 0], [0, 0, 10]];
  const faces = [[a, c, b], [a, b, top], [b, c, top], [c, a, top], [a, a, b]];
  const vertices = Float32Array.from(faces.flatMap((face, i) => face.flat().map((v) => v + (i % 2 ? 2e-5 : -2e-5))));
  const [pyramid] = await read(writeThreeMF([{ name: '<a\u0001>', color: '#cfd6dc', vertices, triangles: Uint32Array.from({ length: 15 }, (_, i) => i) }]));
  assert.equal(pyramid.name, '&lt;a &gt;');
  assert.deepEqual([pyramid.corners.length, pyramid.faces.length], [4, 4]);
  isClosed(pyramid);
});
