import { test } from './part.js';
import assert from 'node:assert/strict';
import { getOC, importSTEP, measureVolume } from 'replicad';
import { GUIDE } from '../src/prompt.js';
import { loadKernel } from './load-kernel.js';

const kernel = await loadKernel();
const build = (...features) => kernel.build({ name: 't', params: {}, features, notes: [] });
const near = (got, want, slack) => assert.ok(Math.abs(got - want) < slack, `got ${got}, wanted ${want}`);
const neck = { id: 'neck', type: 'cylinder', d: 60, h: 20 };
const ridge = { id: 'ridge', type: 'thread', at: [0, 0, 4], d: 63, pitch: 4, h: 12, depth: 1.5 };

// What a ridge adds outside its neck: its section there, carried around the axis.
function ridgeVolume({ d, pitch, h, depth }) {
  const slant = Math.tan(Math.PI / 6);
  const foot = 2 * depth * 1.15 * slant; // it goes 15% of its height into the neck
  const top = Math.min(pitch / 4, 0.95 * pitch - foot);
  const turns = (h - top - foot) / pitch;
  const steps = 1000;
  let area = 0; // times its distance from the axis
  for (let i = 0; i < steps; i++) {
    const down = (depth * (i + 0.5)) / steps;
    area += (d / 2 - down) * (top + 2 * down * slant) * (depth / steps);
  }
  return 2 * Math.PI * area * turns;
}

const isSound = (solid) => {
  const check = new (getOC().BRepCheck_Analyzer)(solid.wrapped, true, false);
  try {
    return check.IsValid();
  } finally {
    check.delete();
  }
};

function oneSoundSolid(out) {
  assert.deepEqual(out.problems, []);
  const { solids } = kernel.body();
  assert.equal(solids.length, 1);
  assert.ok(isSound(solids[0]));
}

test('a thread on a neck is one sound solid with it, in under two seconds', () => {
  const start = process.cpuUsage();
  const out = build(neck, ridge);
  const { user, system } = process.cpuUsage(start);
  assert.ok((user + system) / 1e6 < 2, `took ${(user + system) / 1e6} s`);
  oneSoundSolid(out);
  near(out.box[1][0] - out.box[0][0], 63, 1e-3);
  near(out.box[1][1] - out.box[0][1], 63, 1e-3);
  const want = ridgeVolume(ridge);
  near(out.volume - Math.PI * 30 ** 2 * 20, want, want * 0.01);
});

test('a thread ends within its length at both ends', () => {
  const { box } = build(ridge);
  near(box[0][2], 4, 1e-3);
  near(box[1][2], 16, 1e-3);
});

test('a thread on a hollow neck leaves its inside alone, and the STEP file can be read back', async () => {
  const hollow = { ...neck, hollow: { t: 0.8, open: ['+Z', '-Z'] } };
  const bare = build(hollow).volume;
  const out = build(hollow, ridge);
  oneSoundSolid(out);
  const want = ridgeVolume(ridge);
  near(out.volume - bare, want, want * 0.01);
  const back = await importSTEP(kernel.step('Neck'));
  assert.equal(back.solids.length, 1);
  assert.ok(isSound(back.solids[0]));
  near(measureVolume(back), out.volume, out.volume * 1e-3);
});

test('a thread is right-handed whichever way it points', () => {
  // A thin plate at each height cuts the ridge where it is there: a right-handed one turns
  // counterclockwise as it comes towards the eye.
  const angleAt = (axis, z) => {
    const { box } = build({ ...ridge, axis, at: [0, 0, axis === '+Z' ? 0 : 12] }, { id: 'cut', type: 'extrude', op: 'intersect', at: [0, 0, z], depth: 0.01, shape: { kind: 'rect', w: 80, h: 80 } });
    return Math.atan2(box[0][1] + box[1][1], box[0][0] + box[1][0]);
  };
  for (const axis of ['+Z', '-Z']) {
    const turn = angleAt(axis, 6.5) - angleAt(axis, 6);
    near(((turn + 3 * Math.PI) % (2 * Math.PI)) - Math.PI, (2 * Math.PI * 0.5) / 4, 0.05);
  }
});

test('a metric bolt can have its thread, and copies of one can be placed and turned', () => {
  const bolt = { d: 20, pitch: 2.5, h: 15, depth: 2.5 * 0.6134 };
  const rod = { type: 'cylinder', d: bolt.d - 2 * bolt.depth, h: 15, axis: '+X' };
  const pair = { repeat: { linear: { count: 2, step: [0, 40, 0] } }, rot: { axis: 'X', deg: 30 }, group: 'bolts' };
  const out = build({ id: 'rod', ...rod, ...pair }, { id: 'ridge', type: 'thread', axis: '+X', ...bolt, ...pair });
  assert.ok(out.problems.every(({ text }) => text.includes('separate pieces')), JSON.stringify(out.problems));
  const want = 2 * ridgeVolume(bolt);
  near(out.volume - 2 * Math.PI * (rod.d / 2) ** 2 * 15, want, want * 0.01);
  assert.deepEqual(build({ id: 'rod', ...rod }, { id: 'ridge', type: 'thread', axis: '+X', ...bolt, off: true }).box[1].map(Math.round), [15, 8, 8]);
});

test('a thread that cannot be made is refused in plain words', () => {
  const told = (more) => build(neck, { ...ridge, ...more }).problems.map(({ level, text }) => `${level}: ${text}`);
  assert.deepEqual(told({ depth: 3 }), ['error: a ridge 3 mm high would touch the next turn with a pitch of 4 mm: make it at most 2.48 mm high, or use a larger pitch']);
  assert.deepEqual(told({ depth: 2.48 }), []);
  assert.match(told({ h: 2 })[0], /^error: a thread of 2 mm long has no room for its ridge/);
  assert.match(told({ d: 3 })[0], /^error: a ridge 1.5 mm high does not fit in a diameter of 3 mm/);
  assert.match(told({ pitch: 0 })[0], /^error: thread diameter, pitch, length and depth must be more than 0/);
  assert.match(told({ pitch: 1, depth: 0.5, h: 80 })[0], /^error: a thread can have at most 60 turns/);
});

test('the guide tells a thread that shows from one that is only named', () => {
  assert.match(GUIDE, /\nthread {4}\{"id","type":"thread".*when the thread has to be seen or printed/);
  assert.match(GUIDE, /For a tapped hole keep the "thread" field on the hole\./);
});
