// The 3D file with the movement in it, read back by hand and by the reader of three.js.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { writeGLB } from '../src/glb.js';
import { drive, mechanismOf, pointAt } from '../src/linkage.js';

const near = (a, b, off = 0.01) => a.forEach((v, k) => assert.ok(Math.abs(v - b[k]) < off, `${a} is not ${b}`));

function box(min, max) {
  const { attributes: { position, normal }, index } = new T.BoxGeometry(...max.map((v, k) => v - min[k])).translate(...max.map((v, k) => (v + min[k]) / 2));
  return { vertices: position.array, normals: normal.array, triangles: Uint32Array.from(index.array) };
}

const engine = mechanismOf(JSON.parse(readFileSync(new URL('./linkages/engine.json', import.meta.url), 'utf8')));
const WRIST = engine.ties[0].at;
const sizes = { '': [[-85, -35, 0], [85, 35, 6]], wheel: [[-67, -22, 8], [-23, 22, 14]], rod: [[-51, -6, 15], [19, 20, 19]], piston: [[13, -8, 9], [63, 8, 25]] };
const pieces = Object.entries(sizes).map(([name, [min, max]], i) => ({ name, color: ['#cfd6dc', '#8fb8f0', '#94d3a2', '#f0a0c8'][i], mesh: box(min, max) }));
const still = ({ joints }) => Object.fromEntries(joints.map((j) => [j.id, 0]));

function round(step = 10) {
  const moments = [{ t: 0, values: still(engine) }];
  for (let deg = step; deg <= 360; deg += step) {
    const { values, stuck } = drive(engine, moments.at(-1).values, 'crank_turn', deg);
    assert.equal(stuck, null);
    moments.push({ t: deg / 180, values });
  }
  return moments;
}

function read(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const word = (at) => view.getUint32(at, true);
  assert.deepEqual([word(0), word(4), word(8)], [0x46546c67, 2, bytes.length]);
  const long = word(12);
  assert.equal(word(16), 0x4e4f534a);
  assert.equal(long % 4, 0);
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + long)));
  assert.equal(word(24 + long), 0x004e4942);
  assert.equal(word(20 + long), json.buffers[0].byteLength);
  assert.equal(28 + long + json.buffers[0].byteLength, bytes.length);
  const rows = (index) => {
    const { bufferView, componentType, count, type } = json.accessors[index];
    const { byteOffset, byteLength } = json.bufferViews[bufferView];
    const Kind = componentType === 5126 ? Float32Array : Uint32Array;
    const all = new Kind(bytes.slice(28 + long + byteOffset, 28 + long + byteOffset + byteLength).buffer);
    const width = { SCALAR: 1, VEC3: 3, VEC4: 4 }[type];
    assert.equal(all.length, count * width);
    return Array.from({ length: count }, (_, i) => [...all.subarray(i * width, (i + 1) * width)]);
  };
  const track = (name, path) => {
    const { samplers, channels } = json.animations[0];
    const { input, output } = samplers[channels.find(({ target }) => target.path === path && json.nodes[target.node].name === name).sampler];
    return { times: rows(input).flat(), rows: rows(output) };
  };
  return { json, rows, track };
}

const load = (bytes) => new Promise((done, fail) => new GLTFLoader().parse(bytes.buffer, '', done, fail));
const place = (p, translation, rotation) => new T.Vector3(...p).applyQuaternion(new T.Quaternion(...rotation)).add(new T.Vector3(...translation)).toArray();

test('glb_has_one_node_for_each_piece_with_the_bounds_of_its_mesh', () => {
  const { json, rows } = read(writeGLB(pieces, engine, round()));
  const top = json.nodes[json.scenes[0].nodes[0]];
  assert.deepEqual(top.children.map((i) => json.nodes[i].name), ['fixed body', 'wheel', 'rod', 'piston']);
  top.children.forEach((i) => {
    const { translation, mesh } = json.nodes[i];
    const [{ attributes, indices }] = json.meshes[mesh].primitives;
    const { min, max } = json.accessors[attributes.POSITION];
    const [low, high] = Object.values(sizes)[i];
    near(min.map((v, k) => v + translation[k]), low, 1e-4);
    near(max.map((v, k) => v + translation[k]), high, 1e-4);
    assert.deepEqual(rows(attributes.NORMAL).flat(), [...pieces[i].mesh.normals]);
    assert.deepEqual(rows(indices).flat(), [...pieces[i].mesh.triangles]);
  });
  // Only what moves has tracks, one of each kind.
  assert.deepEqual(json.animations[0].channels.map(({ target }) => `${json.nodes[target.node].name} ${target.path}`),
    ['wheel', 'rod', 'piston'].flatMap((name) => [`${name} translation`, `${name} rotation`]));
});

test('glb_tracks_put_a_point_of_the_rod_where_the_linkage_does', () => {
  const moments = round();
  const { json, track } = read(writeGLB(pieces, engine, moments));
  const [there, turned] = [track('rod', 'translation'), track('rod', 'rotation')];
  const rest = json.nodes.find((n) => n.name === 'rod').translation; // every joint is at 0 in the first moment
  near(there.times, moments.map(({ t }) => t), 1e-6);
  moments.forEach(({ values }, i) => {
    const got = place(WRIST.map((v, k) => v - rest[k]), there.rows[i], turned.rows[i]);
    near(got, pointAt(engine.joints, values, 'rod', WRIST));
    near(got, pointAt(engine.joints, values, 'piston', WRIST));
  });
});

test('glb_rotations_keep_their_sign_over_more_than_a_turn', () => {
  // From one joint value to the next the half angle may pass any sign, as from 170 to -170.
  const angles = [0, 90, 170, -170, -90, 0, 100, 200, 300, 400, 500];
  const { track } = read(writeGLB(pieces, engine, angles.map((deg, t) => ({ t, values: { ...still(engine), crank_turn: deg } }))));
  for (const name of ['wheel', 'rod']) {
    const { rows } = track(name, 'rotation');
    rows.slice(1).forEach((q, i) => assert.ok(q.reduce((sum, v, k) => sum + v * rows[i][k], 0) > 0, `${name} flips after ${angles[i]}`));
  }
});

test('glb_piece_that_slides_on_a_turning_one_follows_it', () => {
  const joints = [
    { id: 'turn', group: 'arm', type: 'hinge', dir: [0, -1, 0], at: [10, 0, 5] },
    { id: 'tilt', group: 'head', on: 'arm', type: 'hinge', dir: [1, 0, 0], at: [40, 3, 5] },
    { id: 'push', group: 'tip', on: 'head', type: 'slide', dir: [0, 0, 1] },
  ];
  const moments = [0, 1, 2].map((t) => ({ t, values: { turn: 30 + t * 40, tilt: t * -25, push: t * 6 } }));
  const list = ['arm', 'head', 'tip'].map((name) => ({ name, color: '#808080', mesh: box([0, 0, 0], [50, 6, 10]) }));
  const { json, rows, track } = read(writeGLB(list, { joints }, moments));
  list.forEach(({ name, mesh }, n) => {
    const local = rows(json.meshes[n].primitives[0].attributes.POSITION);
    moments.forEach(({ values }, i) => local.forEach((p, k) => {
      const got = place(p, track(name, 'translation').rows[i], track(name, 'rotation').rows[i]);
      near(got, pointAt(joints, values, name, [...mesh.vertices.slice(k * 3, k * 3 + 3)]));
    }));
  });
});

test('glb_piece_fixed_on_a_turning_one_goes_along_with_it', () => {
  const joints = [
    { id: 'turn', group: 'arm', type: 'hinge', dir: [0, -1, 0], at: [10, 0, 5] },
    { id: 'mount', group: 'motor', on: 'arm', type: 'fixed', min: 0, max: 0 },
  ];
  const moments = [0, 1, 2].map((t) => ({ t, values: { turn: t * 40, mount: 0 } }));
  const { track } = read(writeGLB(['arm', 'motor'].map((name) => ({ name, color: '#808080', mesh: box([0, 0, 0], [50, 6, 10]) })), { joints }, moments));
  for (const what of ['translation', 'rotation']) assert.deepEqual(track('motor', what).rows, track('arm', what).rows);
});

test('glb_without_moments_stands_still_as_modelled', async () => {
  const bytes = writeGLB(pieces, engine);
  assert.equal(read(bytes).json.animations, undefined);
  const { scene, animations } = await load(bytes);
  assert.equal(animations.length, 0);
  const { min, max } = new T.Box3().setFromObject(scene);
  near([...min, ...max], [-0.085, 0, -0.035, 0.085, 0.025, 0.035], 1e-6); // metres, with Y up
});

test('glb_piece_without_a_body_leaves_the_file_readable', async () => {
  const none = { name: 'rod', color: '#94d3a2', mesh: { vertices: [], normals: [], triangles: [] } };
  const { scene } = await load(writeGLB([pieces[0], none], engine));
  assert.equal(scene.getObjectByName('rod').isMesh, undefined);
  assert.equal((await load(writeGLB([none], engine))).scene.children.length, 1);
});

test('glb_plays_in_the_reader_of_three', async () => {
  const moments = round();
  const { scene, animations: [clip] } = await load(writeGLB(pieces, engine, moments));
  assert.equal(clip.tracks.length, 6);
  const rod = scene.getObjectByName('rod');
  assert.equal(`#${rod.material.color.getHexString()}`, '#94d3a2');
  const wheel = scene.getObjectByName('wheel');
  const [wrist, hub] = [[rod, WRIST], [wheel, engine.joints[0].at]].map(([o, p]) => new T.Vector3(...p).sub(o.position));
  const mixer = new T.AnimationMixer(scene);
  mixer.clipAction(clip).play();
  const seen = (o, p) => {
    scene.updateMatrixWorld(true);
    const { x, y, z } = o.localToWorld(p.clone()).multiplyScalar(1000);
    return [x, -z, y];
  };
  for (const { t, values } of moments.slice(0, -1)) {
    mixer.setTime(t);
    near(seen(rod, wrist), pointAt(engine.joints, values, 'rod', WRIST));
    mixer.setTime(t + 1 / 36); // halfway to the next moment the wheel is still on its axle
    near(seen(wheel, hub), engine.joints[0].at);
  }
});

const COIL = { d: 8, wire: 1, turns: 5.5 };
const UPRIGHT = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const spring = { near: '', far: 'plate', from: [0, 0, 4], to: [0, 0, 20], coil: COIL, dir: [0, 0, 1], rows: UPRIGHT, color: '#cfd6dc' };
const lift = { id: 'lift', group: 'plate', type: 'slide', dir: [0, 0, 1] };
const blocks = (...names) => names.map((name) => ({ name, color: '#808080', mesh: box([0, 0, 0], [20, 20, 4]) }));
const along = (...list) => list.map((values, t) => ({ t, values }));

// Whether the coil in the file stands between its two pieces at each moment: the middle of its wire
// begins and stops half a wire from their points, and winds around the line between those.
function reaches(file, one, joints, moments) {
  const { json, rows, track } = file;
  const node = json.nodes.find(({ name }) => name.startsWith('spring'));
  const { weights, primitives: [{ attributes, targets }] } = json.meshes[node.mesh];
  const points = rows(attributes.POSITION);
  const gains = targets && rows(targets[0].POSITION);
  const path = (name) => json.animations[0].channels.some(({ target }) => target.path === name && json.nodes[target.node] === node) && track(node.name, name).rows;
  const [there, turned, much] = ['translation', 'rotation', 'weights'].map(path);
  return moments.map(({ values }, i) => {
    const w = much ? much[i][0] : weights?.[0];
    const now = points.map((p, k) => place(gains ? p.map((v, n) => v + w * gains[k][n]) : p, there ? there[i] : node.translation, turned ? turned[i] : node.rotation));
    const [from, to] = [[one.near, one.from], [one.far, one.to]].map(([group, p]) => new T.Vector3(...pointAt(joints, values, group, p)));
    const way = to.clone().sub(from);
    const gap = way.length();
    way.normalize();
    const caps = [now.slice(-32, -16), now.slice(-16)].map((ring) => ring.reduce((sum, p) => sum.add(new T.Vector3(...p)), new T.Vector3()).divideScalar(16));
    const rad = one.coil.wire / 2;
    near(caps.map((c) => c.clone().sub(from).dot(way)), [rad, gap - rad], 0.05);
    for (const c of caps) near([c.clone().sub(from).cross(way).length()], [one.coil.d / 2 - rad], 0.05);
    return { gap, w, start: caps[0].toArray() };
  });
}

test('glb_spring_reaches_from_a_fixed_piece_to_a_sliding_one', () => {
  const moments = along({ lift: 0 }, { lift: 5 }, { lift: 14 }, { lift: -6 });
  const file = read(writeGLB(blocks('', 'plate'), { joints: [lift] }, moments, [spring]));
  const seen = reaches(file, spring, [lift], moments);
  near(seen.map(({ gap }) => gap), [16, 21, 30, 10], 1e-6);
  near(seen.map(({ w }) => w), [0.3, 0.55, 1, 0], 1e-6);

  const { json, rows } = file;
  const { weights, primitives: [{ attributes, targets }] } = json.meshes[2];
  assert.equal(weights.length, targets.length);
  near(weights, [0.3], 1e-6);
  for (const name of ['POSITION', 'NORMAL']) assert.equal(json.accessors[targets[0][name]].count, json.accessors[attributes[name]].count);
  const { min, max } = json.accessors[targets[0].POSITION];
  const gains = rows(targets[0].POSITION);
  assert.deepEqual(min, [0, 1, 2].map((k) => Math.min(...gains.map((p) => p[k]))));
  assert.deepEqual(max, [0, 1, 2].map((k) => Math.max(...gains.map((p) => p[k]))));
  const bends = rows(targets[0].NORMAL);
  rows(attributes.NORMAL).forEach((n, k) => near([Math.hypot(...n), Math.hypot(...n.map((v, i) => v + bends[k][i]))], [1, 1], 1e-5));
  assert.deepEqual(json.animations[0].channels.filter(({ target }) => target.node === 2).map(({ target }) => target.path), ['weights'], 'it stands still on the box');
});

test('glb_spring_follows_pieces_that_turn_on_a_hinge', () => {
  const lever = { id: 'swing', group: 'lever', type: 'hinge', dir: [0, -1, 0], at: [-30, 0, 20] };
  const post = { id: 'tilt', group: 'post', type: 'hinge', dir: [1, 0, 0], at: [0, 40, 0] };
  const moments = along({ swing: 0, tilt: 0 }, { swing: 12, tilt: 20 }, { swing: 25, tilt: 70 });
  const mirrored = [[1, 0, 0], [0, -1, 0], [0, 0, 1]];
  for (const one of [
    { ...spring, far: 'lever' },
    { ...spring, near: 'lever', far: '', from: spring.to, to: spring.from, dir: [0, 0, -1] },
    { ...spring, near: 'post', far: 'lever' },
    { ...spring, near: 'post', far: 'lever', rows: mirrored },
  ]) {
    const joints = [lever, post];
    const seen = reaches(read(writeGLB(blocks('', 'post', 'lever'), { joints }, moments, [one])), one, joints, moments);
    assert.ok(Math.abs(seen[2].gap - seen[0].gap) > 5);
  }
});

test('glb_spring_turns_along_with_its_near_piece', () => {
  const joints = [{ id: 'spin', group: 'knob', type: 'hinge', dir: [0, 0, 1], at: [0, 0, 0] }, { ...lift, on: 'knob' }];
  const one = { ...spring, near: 'knob' };
  const moments = along({ spin: 0, lift: 0 }, { spin: 60, lift: 5 }, { spin: 120, lift: 9 }, { spin: 200, lift: 2 });
  const seen = reaches(read(writeGLB(blocks('knob', 'plate'), { joints }, moments, [one])), one, joints, moments);
  const angles = seen.map(({ start: [x, y] }) => (Math.atan2(y, x) * 180) / Math.PI);
  angles.forEach((a, i) => near([(((a - angles[0] - moments[i].values.spin) % 360) + 540) % 360], [180], 0.5));
});

test('glb_spring_that_keeps_its_length_has_no_morph_target', () => {
  const joints = [lift, { ...lift, id: 'carry', group: 'box' }];
  const one = { ...spring, near: 'box' };
  for (const moments of [along({ lift: 0, carry: 0 }, { lift: 5, carry: 5 }), along({ lift: 3, carry: 0 })]) {
    const file = read(writeGLB(blocks('box', 'plate'), { joints }, moments, [one]));
    const { weights, primitives } = file.json.meshes[2];
    assert.deepEqual([weights, primitives[0].targets], [undefined, undefined]);
    if (moments.length > 1) reaches(file, one, joints, moments);
  }
});

test('glb_spring_stretches_in_the_reader_of_three', async () => {
  const { scene, animations: [clip] } = await load(writeGLB(blocks('', 'plate'), { joints: [lift] }, along({ lift: 0 }, { lift: 14 }, { lift: 0 }), [spring]));
  const coil = scene.getObjectsByProperty('isMesh', true).find((o) => o.morphTargetInfluences);
  const mixer = new T.AnimationMixer(scene);
  mixer.clipAction(clip).play();
  for (const [t, top] of [[0, 20], [0.5, 27], [1, 34]]) {
    mixer.setTime(t);
    scene.updateMatrixWorld(true);
    const heights = Array.from({ length: coil.geometry.attributes.position.count }, (_, i) => coil.localToWorld(coil.getVertexPosition(i, new T.Vector3())).y * 1000);
    near([heights.reduce((a, b) => Math.min(a, b)), heights.reduce((a, b) => Math.max(a, b))], [4, top], 0.05);
  }
});

test('glb_without_springs_between_pieces_has_the_same_bytes_as_before_they_could_stretch', () => {
  const mesh = { vertices: [0, 0, 0, 10, 0, 0, 0, 10, 0], normals: [0, 0, 1, 0, 0, 1, 0, 0, 1], triangles: [0, 1, 2] };
  const bytes = writeGLB([{ name: '', color: '#ffffff', mesh }, { name: 'plate', color: '#000000', mesh }], { joints: [lift] }, along({ lift: 0 }, { lift: 7 }, { lift: 14 }), []);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), '81234ffd2c8a6603a995af3a933ad7365e6fce5e65cf50ef521f02cf4a30ee73');
});

test('glb_a_screw_lid_turns_and_rises', async () => {
  const mechanism = { joints: [{ id: 'turn', group: 'lid', type: 'hinge', dir: [0, 0, 1], at: [5, 0, 10], rise: 4 }], ties: [] };
  const moments = Array.from({ length: 13 }, (_, i) => ({ t: i / 4, values: { turn: i * 60 } })); // two turns
  const { track } = read(writeGLB([{ name: 'lid', color: '#8fb8f0', mesh: box([-5, -10, 10], [15, 10, 15]) }], mechanism, moments));
  const [there, turned] = [track('lid', 'translation').rows, track('lid', 'rotation').rows];
  moments.forEach(({ values }, i) => {
    near(there[i], [5, 0, 10 + values.turn / 90], 1e-4);
    near(place([10, 0, 0], there[i], turned[i]), pointAt(mechanism.joints, values, 'lid', [15, 0, 10]), 1e-4);
  });
  near(there.at(-1), [5, 0, 18], 1e-4);
});
