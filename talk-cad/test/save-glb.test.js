// The movement in the files that show it: the 3D file, and the moments that the film is made from.
import assert from 'node:assert/strict';
import { test } from './part.js';
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { roundOf } from '../src/motion.js';
import { loadKernel } from './load-kernel.js';

const near = (a, b, off = 0.01) => assert.ok(Math.abs(a - b) < off, `${a} is not ${b}`);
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
  const stl = async () => Buffer.from(await kernel.stl().data.arrayBuffer());
  kernel.build(box, { forFile: true });
  const before = await stl();
  kernel.glb(box);
  assert.ok(before.equals(await stl()));
});

const chest = {
  ...box,
  features: [...box.features, { id: 'drawer', type: 'extrude', depth: 3, shape: { kind: 'rect', w: 30, h: 14 }, group: 'tray', at: [0, 0, 1] }],
  joints: [...box.joints, { id: 'tray_slide', type: 'slide', group: 'tray', axis: '+X', min: 0, max: 30, now: 0 }],
};
function momentsOf(part) {
  kernel.build(part, { forFile: true });
  return kernel.moving(part).moments;
}

test('files_show_the_movement_that_plays', () => {
  const motion = { id: 'show', moves: [{ joint: 'tray_slide', to: 30, s: 1 }, { joint: 'lid_hinge', to: 90, s: 1 }] };
  const ordered = momentsOf({ ...chest, motion });
  const first = (id) => ordered.findIndex(({ values }) => values[id] > 1);
  assert.ok(first('tray_slide') > 0 && first('tray_slide') < first('lid_hinge'));
  assert.deepEqual(ordered, roundOf({ ...chest, motion }).moments);
  const plain = momentsOf(chest);
  assert.ok(plain.findIndex(({ values }) => values.lid_hinge > 1) < plain.findIndex(({ values }) => values.tray_slide > 1));
  assert.deepEqual(plain, roundOf(chest).moments);
});

test('files_leave_out_a_piece_that_could_not_be_built', () => {
  const broken = { ...chest, features: chest.features.map((f) => (f.group === 'tray' ? { ...f, depth: 'gone' } : f)) };
  const moments = momentsOf(broken);
  assert.ok(moments.some(({ values }) => values.lid_hinge > 1));
  assert.ok(moments.every(({ values }) => values.tray_slide === 0));
});

test('files_of_a_part_that_cannot_move_have_one_moment_within_the_limits', async () => {
  const part = { ...box, joints: [{ ...box.joints[0], min: 30, max: 30, now: 30 }] };
  // The film says that no piece can move when the last moment is at 0 seconds.
  assert.deepEqual(momentsOf(part), [{ t: 0, values: { lid_hinge: 30 } }]);
  const { animations, meshes } = await saved(part);
  assert.deepEqual([animations.length, meshes.length], [0, 2]);
});
