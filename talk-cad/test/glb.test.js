// The 3D file with the movement in it, read back by hand and by the reader of three.js.
import assert from 'node:assert/strict';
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
