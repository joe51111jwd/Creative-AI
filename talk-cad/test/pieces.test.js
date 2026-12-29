import test from 'node:test';
import assert from 'node:assert/strict';
import { applyLine, emptyPart } from '../src/model.js';
import { pictureNamed, piecesNamed, piecesOf, sidesFirst } from '../src/pieces.js';
import { EXAMPLE } from '../src/example.js';

const rect = (w, h) => ({ kind: 'rect', w, h });
function build(sizes, features) {
  const part = emptyPart();
  for (const [param, value] of Object.entries(sizes)) applyLine(part, { param, value });
  for (const feature of features) assert.equal(applyLine(part, { feature }).kind, 'feature');
  return part;
}

// The steps and sizes are like those of the recorded staplers.
const stapler = build({ length: 170, width: 40, base_h: 12, height: 60, arm_w: 34, mag_w: 17, spring_d: 8, pusher_l: 75 }, [
  { id: 'base', type: 'extrude', depth: 'base_h', shape: rect('length', 'width') },
  { id: 'top_arm', label: 'Upper arm', group: 'top', type: 'extrude', axis: '+Y', both: true, depth: 'arm_w', shape: { kind: 'path', start: ['-length/2', 'height*0.4'], to: [['length/2', 'height*0.4', 2], { curve: [[0, 'height'], ['-length/2', 'height*0.7']] }] } },
  { id: 'magazine', group: 'top', type: 'extrude', axis: '+Y', both: true, depth: 'mag_w', shape: { kind: 'path', start: ['-length*0.3', 24], to: [['length*0.43', 24], ['length*0.43', 39], ['-length*0.3', 39]] } },
  { id: 'anvil', type: 'extrude', at: ['length*0.39', 0, 'base_h'], depth: 2, shape: rect(20, 16) },
  { id: 'top_slot', group: 'top', type: 'extrude', op: 'cut', depth: 6, shape: rect(5, 10) },
  { id: 'mag_recess', group: 'top', type: 'extrude', op: 'cut', axis: '-X', depth: 2.5, shape: rect('mag_w-4', 13) },
  { id: 'spring', type: 'spring', at: ['-length*0.2', 0, 'base_h'], d: 'spring_d', wire: 1, h: 11, turns: 6 },
  { id: 'spring_ring', type: 'extrude', depth: 1, shape: { kind: 'circle', d: 'spring_d+5' } },
  { id: 'rubber_feet', type: 'cylinder', d: 6, h: 2, repeat: { mirror: 'X' } },
  { id: 'cross_ribs', group: 'top', type: 'extrude', depth: 20, shape: rect(1.2, 8) },
  { id: 'pusher_spring', group: 'top', type: 'spring', axis: '+X', d: 4, wire: 0.5, h: 'pusher_l', turns: 45 },
  { id: 'pusher_rod', group: 'top', type: 'cylinder', axis: '+X', d: 2, h: 'length*0.56' },
  { id: 'rounding', label: 'Softened edges of the arm', group: 'top', type: 'fillet', r: 1, edges: 'all' },
]);
const box = build({ w: 60, d: 40, wall: 2, lid_h: 4 }, [
  { id: 'box', type: 'extrude', depth: 20, shape: rect('w', 'd') },
  { id: 'lid', group: 'lid', type: 'extrude', at: [0, 0, 20], depth: 'lid_h', shape: rect('w', 'd') },
  { id: 'hollow', type: 'shell', t: 'wall', open: ['+Z'] },
  { id: 'box_grip', group: 'lid', type: 'extrude', op: 'cut', depth: 1, shape: rect(10, 3) },
]);

let made = 0;
const shot = (side, pieces, sure = true) => ({ id: ++made, ...(side && { seen: { side, open: false, pieces, sure } }) });
const steps = (pieces) => Object.fromEntries(pieces.map((p) => [p.id, p.steps]));
const find = (pieces, id) => pieces.find((p) => p.id === id);

test('a stapler falls apart into its large bodies and springs, each with the steps on it', () => {
  const pieces = piecesOf(stapler);
  assert.deepEqual(steps(pieces), {
    base: ['base', 'anvil', 'rubber_feet'],
    spring: ['spring', 'spring_ring'],
    top_arm: ['top_arm', 'top_slot', 'rounding'],
    magazine: ['magazine', 'mag_recess', 'cross_ribs'],
    pusher_spring: ['pusher_spring', 'pusher_rod'],
  });
  assert.deepEqual(pieces.map((p) => p.name), ['base', 'spring', 'Upper arm', 'magazine', 'pusher spring']);
  assert.deepEqual(pieces.map((p) => p.group), [undefined, undefined, 'top', 'top', 'top']);
});

test('a lid never shares a piece with its box, whatever its steps are called', () => {
  assert.deepEqual(steps(piecesOf(box)), { box: ['box', 'hollow'], lid: ['lid', 'box_grip'] });
});

test('the sizes of a piece, and those that others use too', () => {
  const [body, lid] = piecesOf(box);
  assert.deepEqual([body.sizes, body.shared], [['w', 'd', 'wall'], ['w', 'd']]);
  assert.deepEqual([lid.sizes, lid.shared], [['lid_h', 'w', 'd'], ['w', 'd']]);
  const base = find(piecesOf(stapler), 'base');
  assert.deepEqual([base.sizes, base.shared], [['base_h', 'length', 'width'], ['base_h', 'length']]);
});

test('a part with one body is one piece, and an empty one has none', () => {
  const part = emptyPart();
  assert.deepEqual(piecesOf(part), []);
  for (const line of EXAMPLE.flatMap((e) => e.lines)) applyLine(part, line);
  const pieces = piecesOf(part);
  assert.deepEqual(steps(pieces), { body: ['body', 'bolt_holes', 'back_hole', 'corners'] });
  assert.deepEqual(pieces[0].shared, []);
});

test('steps that come before the body, have no body or cannot be read still get a piece', () => {
  const hole = { id: 'early', type: 'hole', d: 3 };
  assert.deepEqual(steps(piecesOf(build({}, [hole, { id: 'plate', type: 'extrude', depth: 'unknown', shape: rect(20, 20) }]))), { plate: ['early', 'plate'] });
  assert.deepEqual(steps(piecesOf(build({}, [hole]))), { early: ['early'] });
  assert.deepEqual(steps(piecesOf(build({}, [{ id: 'broken', type: 'loft' }]))), { broken: ['broken'] });
});

test('a group that is only a copy is no piece to redo, and one with steps of its own is', () => {
  const copy = { id: 'right_bud', type: 'copy', of: 'left', group: 'right', mirror: 'X' };
  const pair = [copy, { id: 'left_bud', group: 'left', type: 'sphere', d: 20 }];
  const part = build({}, pair);
  assert.deepEqual(steps(piecesOf(part)), { left_bud: ['left_bud'] });
  assert.deepEqual(piecesNamed('the right bud', part), ['right bud']);
  assert.equal(pictureNamed('right bud', part, [shot('front', ['left'])]), null);
  const more = [...pair, { id: 'nub', group: 'right', type: 'sphere', d: 2 }];
  assert.deepEqual(steps(piecesOf(build({}, more))), { right_bud: ['right_bud', 'nub'], left_bud: ['left_bud'] });
  assert.deepEqual(piecesOf(build({}, [copy])), []);
});

test('every kind of body is measured', () => {
  const plate = { id: 'plate', type: 'extrude', depth: 2, shape: rect(100, 100) };
  const large = [
    { id: 'knob', type: 'revolve', profile: [[0, 0], [30, 0], [30, 40], [0, 40]] },
    { id: 'handle', type: 'tube', d: 8, path: [[0, 0, 0], [0, 0, 60], [60, 0, 60]] },
    { id: 'cone', type: 'loft', sections: [{ h: 0, shape: rect(50, 50) }, { h: 30, shape: { kind: 'circle', d: 10 } }] },
    { id: 'ball', type: 'sphere', d: 50 },
    { id: 'spout', type: 'sweep', path: [[0, 0, 0], [0, 0, 60], [30, 0, 80]], sections: [{ t: 0, shape: { kind: 'ellipse', w: 30, h: 10 } }, { t: 1, shape: { kind: 'circle', d: 10 } }] },
    { id: 'pebble', type: 'sphere', size: [50, 40, 20] },
    { id: 'cover', type: 'sheet', t: 2, rows: [[[0, 0, 0], [50, 0, 10]], [[0, 50, 0], [50, 50, 10]]] },
    { id: 'grip', type: 'flow', melt: 8, forms: [{ kind: 'limb', mirror: 'X', path: [[0, 0, 0], [30, 0, 10]], d: [30, [20, 24]] }, { kind: 'drum', axis: '+Y', d: 40, h: 30 }, { kind: 'egg', op: 'cut', size: [10, 10, 10] }] },
    { id: 'wheel', type: 'extrude', depth: 5, shape: { kind: 'gear', teeth: 24, module: 2 } },
    { id: 'bar', type: 'extrude', depth: 40, shape: { kind: 'rack', teeth: 10, module: 2, h: 8 } },
  ];
  assert.deepEqual(piecesOf(build({}, [plate, ...large])).map((p) => p.id), ['plate', 'knob', 'handle', 'cone', 'ball', 'spout', 'pebble', 'cover', 'grip', 'wheel', 'bar']);
});

test('a sheet is as large as its points and its thickness make it, and gets a picture of its own', () => {
  const plate = { id: 'plate', type: 'extrude', depth: 2, shape: rect(100, 100) };
  const cover = { id: 'cover', type: 'sheet', t: 't', corners: 0.5, rows: [[[0, 0, 0], ['w', 0, 5]], [[0, 'w', 0], ['w', 'w', 5]]] };
  const part = (t) => build({ w: 36, t }, [plate, cover]);
  assert.deepEqual(steps(piecesOf(part(1))), { plate: ['plate', 'cover'] });
  assert.deepEqual(steps(piecesOf(part(4))), { plate: ['plate'], cover: ['cover'] });
  const own = shot('top', ['cover']);
  assert.equal(pictureNamed('cover', part(4), [own, shot('front', ['plate'])]).shot, own);
});

test('a thread goes with the neck it winds around', () => {
  const neck = { id: 'neck', type: 'cylinder', d: 60, h: 20 };
  const ridge = { id: 'ridge', type: 'thread', d: 63, pitch: 4, h: 12, depth: 1.5 };
  assert.deepEqual(steps(piecesOf(build({}, [neck, ridge]))), { neck: ['neck', 'ridge'] });
});

test('a copy counts as large as what it copies, and a circle of copies does no harm', () => {
  const copy = (id, group, of) => ({ id, type: 'copy', group, of, mirror: 'X' });
  const bud = { id: 'left_bud', group: 'left', type: 'extrude', depth: 20, shape: rect(30, 30) };
  const clip = { id: 'clip', group: 'right', type: 'extrude', depth: 2, shape: rect(4, 4) };
  assert.deepEqual(steps(piecesOf(build({}, [bud, copy('right_bud', 'right', 'left'), clip]))), { left_bud: ['left_bud'], right_bud: ['right_bud', 'clip'] });
  assert.deepEqual(steps(piecesOf(build({}, [copy('a', 'left', 'right'), copy('b', 'right', 'left')]))), {});
});

test('the domes of a loft count in its height', () => {
  const plate = { id: 'plate', type: 'extrude', depth: 2, shape: rect(100, 100) };
  const tip = (dome) => ({ id: 'tip', type: 'loft', sections: [{ h: 0, shape: rect(30, 30) }, { h: 10, shape: rect(30, 30) }], dome });
  const ids = (dome) => piecesOf(build({ cap: 50 }, [plate, tip(dome)])).map((p) => p.id);
  assert.deepEqual(ids(undefined), ['plate']);
  assert.deepEqual(ids({ end: 'cap' }), ['plate', 'tip']);
  assert.deepEqual(ids({ start: 'cap', end: 'cap' }), ['plate', 'tip']);
  assert.deepEqual(ids({ start: -25 }), ['plate']);
});

test('each piece gets the pictures that name it by group, step or name', () => {
  const base = shot('bottom', ['Base']);
  const top = shot('left', ['top']);
  const channel = shot('inside', ['magazine', 'pusher-spring']);
  const arm = shot('top', ['upper arm']);
  const slot = shot('back', ['top_slot']);
  const pieces = piecesOf(stapler, [base, top, channel, arm, slot, shot()]);
  assert.deepEqual(find(pieces, 'base').pictures, [base]);
  assert.deepEqual(find(pieces, 'top_arm').pictures, [slot, arm, top]);
  assert.deepEqual(find(pieces, 'magazine').pictures, [channel, top]);
  assert.deepEqual(find(pieces, 'pusher_spring').pictures, [channel, top]);
});

test('sure pictures go first, then other sides, then the newest, and never more than four', () => {
  const old = shot('front', ['lid']);
  const top = shot('top', ['lid']);
  const mid = shot('front', ['lid']);
  const front = shot('front', ['lid']);
  const unsure = shot('back', ['lid'], false);
  const lid = (views) => find(piecesOf(box, views), 'lid').pictures;
  assert.deepEqual(lid([old, top, mid, front, unsure]), [front, top, mid, old]);
  assert.deepEqual(lid([top, front, unsure]), [front, top, unsure]);
});

test('a piece no picture names gets the newest of different sides', () => {
  const [left, front, back, newer, unknown] = [shot('left', ['box']), shot('front', ['box']), shot('back', ['box']), shot('front', ['box']), shot()];
  const lid = (views) => find(piecesOf(box, views), 'lid').pictures;
  assert.deepEqual(lid([left, front, back, newer]), [newer, back, left]);
  assert.deepEqual(lid([shot('top', []), left, front, back, newer, unknown]), [unknown, newer, back, left]);
  assert.deepEqual(lid([]), []);
});

const keptAs = (id, side, more = {}) => ({ id, seen: { side, open: false, sure: true, pieces: [], ...more } });
const order = (views, there) => sidesFirst(views, there).map((v) => v.id);

test('a request takes one picture of every side and state before a second of any', () => {
  const views = [keptAs(1, 'front'), keptAs(2, 'bottom'), keptAs(3, 'inside', { open: true }), ...[4, 5, 6, 7, 8, 9, 10, 11].map((id) => keptAs(id, 'top'))];
  assert.deepEqual(order(views), [11, 3, 2, 1, 10, 9, 8, 7, 6, 5, 4]);
  assert.deepEqual(order(views.slice(0, -1), [views[10].seen, undefined]).slice(0, 4), [3, 2, 1, 10], 'the top is in the request already');
  assert.deepEqual(order([keptAs(1, 'top', { open: true }), keptAs(2, 'top'), keptAs(3, 'top')]), [3, 1, 2], 'open is a state of its own');
  assert.deepEqual(order([]), []);
});

test('of one side the sure and then the sharpest picture goes, and unsure sides wait for the sure ones', () => {
  const sharp = (v, n) => ({ ...v, sharp: n });
  assert.deepEqual(order([sharp(keptAs(1, 'top'), 5), sharp(keptAs(2, 'top'), 9), sharp(keptAs(3, 'top'), 7), sharp(keptAs(4, 'top', { sure: false }), 20)]), [2, 3, 1, 4]);
  assert.deepEqual(order([keptAs(1, 'left'), keptAs(2, 'back', { sure: false }), keptAs(3, 'left')]), [3, 2, 1]);
});

test('each picture nobody has named is a side of its own', () => {
  assert.deepEqual(order([{ id: 1 }, keptAs(2, 'top'), keptAs(3, 'top'), { id: 4 }]), [3, 4, 1, 2]);
});

test('a sentence names pieces by step, label, group or what was seen', () => {
  const part = build({}, [
    { id: 'body', type: 'extrude', depth: 5, shape: rect(90, 30) },
    { id: 'channel', type: 'extrude', depth: 5, shape: rect(80, 20) },
    { id: 'bolt_holes', type: 'hole', d: 3 },
    { id: 'plate', label: 'Metal cover', group: 'side_latch', type: 'extrude', depth: 1, shape: rect(80, 20) },
  ]);
  const views = [shot('inside', ['rubber-foot', 'channel'])];
  for (const [sentence, names] of [
    ['The metal channel has two holes.', ['channel']],
    ["the channel's too long", ['channel']],
    ['the metal piece is thinner', ['metal cover']],
    ['The latch is on this side', ['side latch']],
    ['the rubber foot sits under the channel', ['rubber foot', 'channel']],
    ['this part', []],
    ['the body has a hole on the left side', []],
    ['channeling', []],
    ['', []],
  ]) assert.deepEqual(piecesNamed(sentence, part, views), names, sentence);
  assert.deepEqual(piecesNamed('the spring is shorter', stapler), ['spring']);
  assert.deepEqual(piecesNamed('the pusher spring is shorter', stapler), ['pusher spring']);
  assert.deepEqual(piecesNamed('the channel', emptyPart()), []);
});

test('a pocket goes with the body it cuts, and is no piece of its own', () => {
  const part = build({ gap: 0.3 }, [
    { id: 'pocket', type: 'pocket', for: 'bud', gap: 'gap' },
    { id: 'case', type: 'extrude', depth: 20, shape: rect(30, 30) },
    { id: 'ball', type: 'sphere', group: 'bud', d: 12 },
  ]);
  assert.deepEqual(piecesOf(part).map((p) => [p.id, p.steps]), [['case', ['pocket', 'case']], ['ball', ['ball']]]);
});

test('a named piece gets its best picture and its box there', () => {
  const boxed = (view, boxes) => (Object.assign(view.seen, { boxes }), view);
  const base = boxed(shot('bottom', ['base']), { base: [0, 0, 0.5, 0.5] });
  const inside = boxed(shot('inside', ['top', 'Pusher_Spring']), { top: [0, 0, 1, 1], Pusher_Spring: [0.1, 0.1, 0.2, 0.2] });
  const unsure = shot('front', ['base', 'clip'], false);
  const views = [base, inside, unsure];
  assert.deepEqual(pictureNamed('pusher spring', stapler, views), { name: 'pusher spring', shot: inside, box: [0.1, 0.1, 0.2, 0.2] });
  assert.deepEqual(pictureNamed('anvil', stapler, views), { name: 'base', shot: base, box: [0, 0, 0.5, 0.5] }, 'on the piece it belongs to');
  assert.deepEqual(pictureNamed('clip', stapler, views), { name: 'clip', shot: unsure, box: undefined }, 'seen, but not modelled yet');
  assert.equal(pictureNamed('spring', stapler, views), null, 'no picture is known to show it');
});
