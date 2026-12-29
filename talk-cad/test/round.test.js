// One full round of what a part can do, and the 3D file that shows it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mechanismOf } from '../src/linkage.js';
import { roundOf } from '../src/round.js';
import { loadKernel } from './load-kernel.js';

const near = (a, b, off = 0.01) => assert.ok(Math.abs(a - b) < off, `${a} is not ${b}`);
const hinge = (group, more) => ({ id: group, group, type: 'hinge', dir: [0, -1, 0], at: [0, 0, 0], min: 0, max: 90, ...more });
const slide = (group, more) => ({ id: group, group, type: 'slide', dir: [1, 0, 0], min: 0, max: 30, ...more });
const said = (name) => mechanismOf(JSON.parse(readFileSync(new URL(`./linkages/${name}.json`, import.meta.url), 'utf8')));
const round = (mechanism) => {
  const moments = roundOf(mechanism, ['', ...mechanism.joints.map((j) => j.group)]);
  moments.forEach(({ t }, i) => near(t, i / 24, 1e-9));
  return { moments, of: (id) => moments.map(({ values }) => values[id]) };
};
const range = (list) => [Math.min(...list), Math.max(...list)];

test('round_joints_go_there_and_back_one_after_the_other', () => {
  const { of } = round({ joints: [hinge('lid'), slide('tray')], ties: [] });
  const [lid, tray] = [of('lid'), of('tray')];
  assert.deepEqual([range(lid), range(tray)], [[0, 90], [0, 30]]);
  assert.deepEqual([lid[0], lid.at(-1), tray[0], tray.at(-1)], [0, 0, 0, 0]);
  assert.ok(lid.every((v, i) => v === 0 || tray[i] === 0));
  const steps = lid.slice(1, 49).map((v, i) => v - lid[i]);
  assert.ok(steps[0] < steps[24] / 10 && steps[47] < steps[24] / 10, 'slow at both ends');
});

test('round_begins_at_the_end_nearest_to_how_it_was_modelled', () => {
  for (const [min, max, first, far] of [[-90, 0, 0, -90], [-8, 55, -8, 55], [10, 40, 10, 40], [30, 30, 30, 30]]) {
    const lid = round({ joints: [hinge('lid', { min, max })], ties: [] }).of('lid');
    assert.deepEqual([lid[0], lid.at(-1)], [first, first]);
    assert.ok(lid.includes(far));
  }
});

test('round_goes_once_around_when_a_joint_can', () => {
  for (const [min, max, first] of [[0, 360, 0], [-3600, 3600, 0], [-180, 180, -180]]) {
    const knob = round({ joints: [hinge('knob', { min, max })], ties: [] }).of('knob');
    assert.deepEqual([knob[0], knob.at(-1)], [first, first + 360]);
    assert.ok(knob.every((v, i) => !i || v > knob[i - 1]));
  }
});

test('round_moves_only_the_joints_that_no_tie_moves', () => {
  const engine = round(said('engine'));
  near(engine.of('crank_turn').at(-1), 360);
  near(range(engine.of('piston_slide'))[1] - range(engine.of('piston_slide'))[0], 28, 0.5); // about twice the throw
  assert.equal(engine.moments.length, 97);
  const lamp = round(said('lamp'));
  assert.deepEqual(range(lamp.of('lower_hinge')), [-8, 55]);
  assert.equal(lamp.moments.length, 97);
  const gears = round(said('gears'));
  near(gears.of('small_turn').at(-1), 360);
  near(gears.of('big_turn').at(-1), -180);
  assert.equal(gears.moments.length, 97);
});

test('round_finds_the_crank_whatever_the_order_of_the_joints', () => {
  const engine = said('engine');
  assert.equal(round({ ...engine, joints: engine.joints.toReversed() }).of('crank_turn').at(-1), 360);
});

test('round_turns_back_where_the_pieces_are_stuck', () => {
  // The coupler is 104.4 long and the rocker 40, so the crank cannot go all the way round.
  const joints = [hinge('crank', { min: -360, max: 360 }), hinge('coupler', { on: 'crank', at: [0, 0, 70], min: -360, max: 360 }), hinge('rocker', { at: [100, 0, 0], min: -360, max: 360 })];
  const { moments, of } = round({ joints, ties: [{ id: 'pin', groups: ['coupler', 'rocker'], at: [100, 0, 40] }] });
  const crank = of('crank');
  const [low, high] = range(crank);
  assert.ok(low < -5 && high > 5 && high - low < 360, `${low} to ${high}`);
  near(crank[0], low);
  near(crank.at(-1), low);
  assert.deepEqual(moments.at(-1).values, moments[0].values);
  const top = crank.indexOf(high);
  assert.ok(high - crank[top - 1] < 1, 'it slows down before it turns back');
});

test('round_never_turns_a_fast_gear_the_short_way_back', () => {
  const { of } = round({ joints: [hinge('large', { min: 0, max: 360 }), hinge('small', { min: -36000, max: 36000 })], ties: [{ id: 'mesh', joints: ['large', 'small'], ratio: -60 }] });
  const small = of('small');
  near(small.at(-1), -21600);
  small.slice(1).forEach((v, i) => assert.ok(Math.abs(v - small[i]) < 120));
});

const kernel = await loadKernel();
const box = {
  name: 'Box',
  params: {},
  features: [
    { id: 'base', type: 'extrude', depth: 5, shape: { kind: 'rect', w: 40, h: 20 } },
    { id: 'top', type: 'extrude', depth: 4, shape: { kind: 'rect', w: 40, h: 20 }, group: 'lid', at: [0, 0, 5] },
  ],
  joints: [{ id: 'lid_hinge', group: 'lid', axis: '-Y', at: [-20, 0, 5], min: 0, max: 90, now: 35 }],
};
async function saved(part) {
  kernel.build(part, { forFile: true });
  const file = kernel.glb(part);
  assert.equal(file.type, 'model/gltf-binary');
  const { scene, animations } = await new GLTFLoader().parseAsync(await file.arrayBuffer(), '');
  return { scene, animations, meshes: scene.getObjectsByProperty('isMesh', true) };
}
const size = (o) => new T.Box3().setFromObject(o, true).getSize(new T.Vector3()).multiplyScalar(1000).toArray();

test('glb_of_a_box_with_a_lid_opens_it_all_the_way_and_closes_it', async () => {
  const { scene, animations: [clip], meshes } = await saved(box);
  assert.equal(meshes.length, 2);
  assert.deepEqual(clip.tracks.map((t) => t.name), ['lid.position', 'lid.quaternion']);
  size(scene).forEach((v, k) => near(v, [40, 9, 20][k])); // closed, although it stands open on screen
  const { times, values } = clip.tracks[1];
  const at = (i) => new T.Quaternion().fromArray(values, i * 4);
  const angles = [...times].map((_, i) => (at(i).angleTo(at(0)) * 180) / Math.PI);
  near(Math.max(...angles), 90);
  near(angles.at(-1), 0);
  const mixer = new T.AnimationMixer(scene);
  mixer.clipAction(clip).play();
  mixer.setTime(times[angles.indexOf(Math.max(...angles))]);
  size(scene).forEach((v, k) => near(v, [44, 45, 20][k]));
});

test('glb_follows_the_order_that_was_set', async () => {
  const { animations: [clip] } = await saved({ ...box, motion: { id: 'show', moves: [{ joint: 'lid_hinge', to: 45, s: 1 }] } });
  const { times, values } = clip.tracks[1];
  const at = (i) => new T.Quaternion().fromArray(values, i * 4);
  near(times.at(-1), 2);
  near(Math.max(...[...times].map((_, i) => (at(i).angleTo(at(0)) * 180) / Math.PI)), 45);
});

test('glb_of_a_part_without_joints_stands_still', async () => {
  for (const joints of [undefined, []]) {
    const { animations, meshes, scene } = await saved({ ...box, joints });
    assert.deepEqual([animations.length, meshes.length], [0, 2]);
    size(scene).forEach((v, k) => near(v, [40, 9, 20][k]));
  }
});

test('glb_is_saved_when_a_joint_cannot_be_placed_or_its_piece_is_hidden', async () => {
  const [hingeOfLid] = box.joints;
  assert.equal((await saved({ ...box, joints: [{ ...hingeOfLid, at: ['gone', 0, 5] }] })).animations.length, 0);
  const hidden = await saved({ ...box, features: box.features.map((f) => (f.group ? { ...f, off: true } : f)) });
  assert.deepEqual([hidden.animations.length, hidden.meshes.length], [0, 1]);
});

test('glb_leaves_the_stl_in_the_pose_on_screen', async () => {
  const stl = async () => Buffer.from(await kernel.stl().arrayBuffer());
  kernel.build(box, { forFile: true });
  const before = await stl();
  kernel.glb(box);
  assert.ok(before.equals(await stl()));
});
