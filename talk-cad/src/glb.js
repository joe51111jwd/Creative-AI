// Writes a 3D file (binary glTF 2.0, .glb) in which the pieces move as their joints say.
// Plain logic with no DOM and no three.js, like linkage.js.
import { stretchCoil, timesRows, turnedCoil } from './coil.js';
import { chainOf, pointAt } from './linkage.js';

const [FLOAT, UINT] = [5126, 5125];
const [VERTICES, INDICES] = [34962, 34963];
const WIDTH = { SCALAR: 1, VEC3: 3, VEC4: 4 };
const SAME = 1e-3; // mm: a spring whose length changes less than this keeps it
const dot = (a, b) => a.reduce((sum, v, k) => sum + v * b[k], 0);

// Turns by `b` first and then by `a`, both as [x, y, z, w].
const after = ([ax, ay, az, aw], [bx, by, bz, bw]) => [
  aw * bx + ax * bw + ay * bz - az * by,
  aw * by - ax * bz + ay * bw + az * bx,
  aw * bz + ax * by - ay * bx + az * bw,
  aw * bw - ax * bx - ay * by - az * bz,
];

// How a group is turned when the joints stand at `values`, as [x, y, z, w].
export function rotationAt(joints, values, group) {
  return chainOf(joints, group).filter((j) => j.type !== 'slide').reduce((q, j) => {
    const half = (values[j.id] * Math.PI) / 360;
    return after([...j.dir.map((v) => v * Math.sin(half)), Math.cos(half)], q);
  }, [0, 0, 0, 1]);
}

// A piece hangs on its own hinge, so that between two moments it turns about that and does not wobble.
export const pivotOf = (joints, group) => chainOf(joints, group).find((j) => j.type !== 'slide')?.at ?? [0, 0, 0];

// Of a rotation, q and -q are the same, but on the way from one moment to the next only the nearer
// one takes the short way.
function shortWay(turns) {
  const rotations = [];
  for (const q of turns) rotations.push(rotations.length && dot(q, rotations.at(-1)) < 0 ? q.map((v) => -v) : q);
  return rotations;
}

// Where a piece is at each moment.
const wayOf = (joints, group, pivot, moments) => ({
  translations: moments.map(({ values }) => pointAt(joints, values, group, pivot)),
  rotations: shortWay(moments.map(({ values }) => rotationAt(joints, values, group))),
});

// How a group is turned when the joints stand at `values`, as rows.
function rowsAt(joints, values, group) {
  const [o, ...sides] = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]].map((p) => pointAt(joints, values, group, p));
  return o.map((v, k) => sides.map((side) => side[k] - v));
}

// A turn given by its rows as [x, y, z, w]. Each list is that times four times one of its own numbers: the largest is exact.
function quaternionOf([[a, b, c], [d, e, f], [g, h, i]]) {
  const lists = [
    [1 + a - e - i, b + d, c + g, h - f],
    [b + d, 1 - a + e - i, f + h, c - g],
    [c + g, f + h, 1 - a - e + i, d - b],
    [h - f, c - g, d - b, 1 + a + e + i],
  ];
  const best = lists.reduce((most, list, k) => (list[k] > lists[most][k] ? k : most), 0);
  return lists[best].map((v) => v / Math.hypot(...lists[best]));
}

// A spring between two pieces at each moment, with its start on the near one and its end on the far one.
// Its mesh is at its shortest, with the start in the origin and turned (or mirrored, which a node cannot do) as
// modelled. `morph` is what each point and normal gains up to the longest, and `weights` how much of that there
// is at each moment: every point goes evenly along with the length. Both are left out when the length stays the same.
function springWay(joints, { near, far, from, to, coil, dir, rows }, moments) {
  const starts = moments.map(({ values }) => pointAt(joints, values, near, from));
  const stands = moments.map(({ values }, i) => stretchCoil(coil, dir, timesRows(rowsAt(joints, values, near), rows), starts[i], pointAt(joints, values, far, to)));
  const longs = stands.map(({ long }) => long);
  const [least, most] = [longs.reduce((a, b) => Math.min(a, b)), longs.reduce((a, b) => Math.max(a, b))];
  const [mesh, longest] = [least, most].map((long) => {
    const { vertices, normals, triangles } = turnedCoil(coil, dir, long, rows, [0, 0, 0]);
    return { vertices, normals: unitNormals(normals), triangles };
  });
  const gain = (name) => longest[name].map((v, i) => v - mesh[name][i]);
  const back = [0, 1, 2].map((k) => rows.map((row) => row[k]));
  return {
    translations: starts,
    rotations: shortWay(stands.map((stand) => quaternionOf(timesRows(stand.rows, back)))),
    mesh,
    ...(most - least > SAME && { morph: { vertices: gain('vertices'), normals: gain('normals') }, weights: longs.map((long) => [(long - least) / (most - least)]) }),
  };
}

// The moment of a model that does not move, with every joint at 0.
export const still = (joints) => ({ t: 0, values: Object.fromEntries(joints.map((j) => [j.id, 0])) });

const moves = (list) => list.some((row) => row.some((v, k) => Math.abs(v - list[0][k]) > 1e-9));

// The colour in the file is linear light, not the sRGB of '#cfd6dc'.
const linear = (color) => [1, 3, 5].map((k) => {
  const v = parseInt(color.slice(k, k + 2), 16) / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});

// Readers may refuse normals that are not exactly 1 long.
function unitNormals(normals) {
  const out = new Float32Array(normals.length);
  for (let i = 0; i < out.length; i += 3) {
    const long = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
    if (long) for (let k = 0; k < 3; k++) out[i + k] = normals[i + k] / long;
    else out[i + 2] = 1;
  }
  return out;
}

function boundsOf(array, width) {
  const min = Array(width).fill(Infinity);
  const max = Array(width).fill(-Infinity);
  array.forEach((v, i) => {
    min[i % width] = Math.min(min[i % width], v);
    max[i % width] = Math.max(max[i % width], v);
  });
  return { min, max };
}

// A 12-byte header, then the JSON and the numbers, each with its length and kind before it.
function pack(json, arrays) {
  const text = new TextEncoder().encode(JSON.stringify(json));
  const long = Math.ceil(text.length / 4) * 4;
  const size = arrays.reduce((n, a) => n + a.byteLength, 0);
  const out = new Uint8Array(12 + 8 + long + (size && 8 + size));
  const head = new DataView(out.buffer);
  const put = (at, ...words) => words.forEach((w, k) => head.setUint32(at + k * 4, w, true));
  put(0, 0x46546c67, 2, out.length, long, 0x4e4f534a); // 'glTF', version 2, ..., 'JSON'
  out.fill(0x20, 20, 20 + long);
  out.set(text, 20);
  if (!size) return out;
  put(20 + long, size, 0x004e4942); // 'BIN'
  let at = 28 + long;
  for (const a of arrays) {
    out.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), at);
    at += a.byteLength;
  }
  return out;
}

// The bytes of the file. Each piece is { name, color, mesh: { vertices, normals, triangles } }: its
// group ('' for the fixed body), '#rrggbb', and the mesh in mm with every joint at 0. `mechanism` comes
// from mechanismOf(). Each moment is { t, values }: seconds, rising, and where every joint stands by id.
// Between two moments a piece takes the short way, so they must be less than half a turn apart.
// Without moments the model stands still with every joint at 0. `springs` are those between two pieces, as
// moving() of kernel.js gives them; each becomes a node of its own that gets longer and shorter.
export function writeGLB(pieces, { joints }, moments = [], springs = []) {
  const [arrays, bufferViews, accessors] = [[], [], []];
  let size = 0;
  const add = (array, type, { target, bounds } = {}) => {
    const width = WIDTH[type];
    arrays.push(array);
    bufferViews.push({ buffer: 0, byteOffset: size, byteLength: array.byteLength, target });
    size += array.byteLength;
    accessors.push({
      bufferView: bufferViews.length - 1,
      componentType: array instanceof Uint32Array ? UINT : FLOAT,
      count: array.length / width,
      type,
      ...(bounds && boundsOf(array, width)),
    });
    return accessors.length - 1;
  };

  const stands = moments.length ? moments : [still(joints)];
  const [nodes, meshes, materials, samplers, channels] = [[], [], [], [], []];
  let times;
  // Hangs a mesh on the node that was added last. `morph` is what its points and normals gain at weight 1.
  const dress = (label, color, { vertices, normals, triangles }, morph) => {
    nodes.at(-1).mesh = meshes.length;
    materials.push({ name: label, pbrMetallicRoughness: { baseColorFactor: [...linear(color), 1], metallicFactor: 0.35, roughnessFactor: 0.45 } });
    const corners = (points, looks) => ({
      POSITION: add(points, 'VEC3', { target: VERTICES, bounds: true }),
      NORMAL: add(looks, 'VEC3', { target: VERTICES }),
    });
    meshes.push({
      name: label,
      primitives: [{
        attributes: corners(vertices, unitNormals(normals)),
        indices: add(Uint32Array.from(triangles), 'SCALAR', { target: INDICES }),
        material: materials.length - 1,
        ...(morph && { targets: [corners(morph.vertices, morph.normals)] }),
      }],
    });
  };
  // Moves that node along: each track is [path, a row for each moment, type].
  const animate = (tracks) => {
    times ??= add(Float32Array.from(stands, ({ t }) => t), 'SCALAR', { bounds: true });
    for (const [path, rows, type] of tracks) {
      samplers.push({ input: times, output: add(Float32Array.from(rows.flat()), type), interpolation: 'LINEAR' });
      channels.push({ sampler: samplers.length - 1, target: { node: nodes.length - 1, path } });
    }
  };
  const labelOf = (name) => name || 'fixed body';

  for (const { name, color, mesh } of pieces) {
    const pivot = pivotOf(joints, name);
    const { translations, rotations } = wayOf(joints, name, pivot, stands);
    nodes.push({ name: labelOf(name), translation: translations[0], rotation: rotations[0] });
    if (mesh.triangles.length) dress(labelOf(name), color, { ...mesh, vertices: Float32Array.from(mesh.vertices, (v, i) => v - pivot[i % 3]) });
    if (moves(translations) || moves(rotations)) animate([['translation', translations, 'VEC3'], ['rotation', rotations, 'VEC4']]);
  }
  for (const spring of springs) {
    const { translations, rotations, mesh, morph, weights } = springWay(joints, spring, stands);
    const label = `spring from ${labelOf(spring.near)} to ${labelOf(spring.far)}`;
    nodes.push({ name: label, translation: translations[0], rotation: rotations[0] });
    dress(label, spring.color, mesh, morph);
    if (morph) meshes.at(-1).weights = weights[0];
    const tracks = [
      ...(moves(translations) || moves(rotations) ? [['translation', translations, 'VEC3'], ['rotation', rotations, 'VEC4']] : []),
      ...(morph ? [['weights', weights, 'SCALAR']] : []),
    ];
    if (tracks.length) animate(tracks);
  }
  // Millimetres to metres, and Z up to Y up.
  const top = { name: 'model', scale: [0.001, 0.001, 0.001], rotation: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2] };
  if (nodes.length) top.children = nodes.map((_, i) => i);

  // glTF does not allow empty lists.
  const filled = Object.entries({ meshes, materials, accessors, bufferViews }).filter(([, list]) => list.length);
  return pack({
    asset: { version: '2.0', generator: 'Talk CAD' },
    scene: 0,
    scenes: [{ nodes: [nodes.length] }],
    nodes: [...nodes, top],
    ...Object.fromEntries(filled),
    ...(channels.length && { animations: [{ name: 'movement', samplers, channels }] }),
    ...(size && { buffers: [{ byteLength: size }] }),
  }, arrays);
}
