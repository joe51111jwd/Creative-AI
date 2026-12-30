import { test } from './part.js';
import assert from 'node:assert/strict';
import { getOC, importSTEP, makeLine, makeVertex, measureDistanceBetween, measureVolume } from 'replicad';
import { MECHANISMS } from '../src/mechanisms.js';
import { applyLine, emptyPart } from '../src/model.js';
import { GUIDE } from '../src/prompt.js';
import { loadKernel } from './load-kernel.js';

const kernel = await loadKernel();
const fresh = await loadKernel();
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
  // The best of three, as the first also warms up the engine. Each is another length, or it would be kept from before.
  let out;
  const times = [12.4, 12.2, ridge.h].map((h) => {
    const start = process.cpuUsage();
    out = build(neck, { ...ridge, h });
    const { user, system } = process.cpuUsage(start);
    return (user + system) / 1e6;
  });
  assert.ok(Math.min(...times) < 2, `took ${times} s`);
  oneSoundSolid(out);
  near(out.box[1][0] - out.box[0][0], 63, 1e-3);
  near(out.box[1][1] - out.box[0][1], 63, 1e-3);
  const want = ridgeVolume(ridge);
  near(out.volume - Math.PI * 30 ** 2 * 20, want, want * 0.01);
});

// A bolt with many turns, whose join would take several seconds if each were cut into the rod anew.
const rod = { id: 'rod', type: 'cylinder', d: 17, h: 52 };
const long = { id: 'long', type: 'thread', d: 20, pitch: 2.5, h: 50, depth: 1.5 };

function near1000th(out, bare, thread) {
  oneSoundSolid(out);
  const want = bare + ridgeVolume(thread);
  near(out.volume, want, want * 1e-3);
}

test('a long thread is joined with its rod in under two seconds, with the volume it always had', () => {
  const times = [49.8, 49.9, long.h].map((h) => {
    const start = process.cpuUsage();
    const out = build(rod, { ...long, h });
    const { user, system } = process.cpuUsage(start);
    if (h === long.h) {
      near1000th(out, Math.PI * 8.5 ** 2 * 52, long);
      near(out.volume, 13838.7, 1);
      out.box.flat().forEach((v, i) => near(v, [-10, -10, 0, 10, 10, 52][i], 1e-3));
    }
    return (user + system) / 1e6;
  });
  assert.ok(Math.min(...times) < 2, `took ${times} s`);
});

test.slow('a long thread is right on every kind of round body, wherever its seam is', () => {
  const [short, bare] = [{ ...long, h: 24 }, Math.PI * 8.5 ** 2 * 26];
  for (const axis of ['-X', '+Y']) near1000th(build({ ...rod, h: 26, axis }, { ...short, axis }), bare, short);
  for (const deg of [180, 300]) near1000th(build({ ...rod, h: 26, rot: { axis: 'Z', deg } }, short), bare, short);
  const tilt = { at: [5, 3, 2], rot: { axis: 'Y', deg: 37 } };
  near1000th(build({ ...rod, h: 26, ...tilt }, { ...short, ...tilt }), bare, short);
  near1000th(build({ id: 'rod', type: 'extrude', depth: 26, shape: { kind: 'circle', d: 17 } }, short), bare, short);
  near1000th(build({ ...rod, h: 26, hollow: { t: 2, open: ['+Z', '-Z'] } }, short), bare - Math.PI * 6.5 ** 2 * 26, short);
  const fine = { ...long, d: 51, pitch: 1.7, h: 18, depth: 0.6, at: [0, 0, 1] };
  near1000th(build({ ...rod, d: 49.8, h: 20 }, fine), Math.PI * 24.9 ** 2 * 20, fine);
});

test('a long thread that runs through something else on its rod is joined with that too', () => {
  const short = { ...long, h: 24 };
  const rail = { id: 'rail', type: 'extrude', depth: 26, shape: { kind: 'rect', c: [10, 0], w: 4, h: 4 } };
  const plain = build({ ...rod, h: 26 }, rail).volume;
  const out = build({ ...rod, h: 26 }, rail, short);
  oneSoundSolid(out);
  const added = out.volume - plain;
  assert.ok(added > ridgeVolume(short) * 0.85 && added < ridgeVolume(short) * 0.97, `added ${added}`);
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

// A lid for that neck, open at the bottom, with room for the neck and its ridge.
const LID = { group: 'lid', type: 'cylinder' };
const lid = { ...LID, id: 'lid', d: 68, h: 24 };
const inside = { ...LID, id: 'inside', op: 'cut', d: 60.6, h: 20.5 };
const groove = { ...ridge, id: 'groove', group: 'lid', op: 'cut', gap: 0.3 };
const texts = (out) => out.problems.map(({ level, text }) => `${level}: ${text}`);
const moved = (solid, angle, rise) => solid.clone().rotate(angle, [0, 0, 0], [0, 0, 1]).translate([0, 0, rise]);
const shared = (a, b) => measureVolume(a.intersect(b));

// The two pieces of a build, each a sound solid and with nothing said about them.
function twoPieces(...features) {
  const out = build(...features);
  assert.deepEqual(texts(out), []);
  const { solids } = kernel.body();
  assert.equal(solids.length, 2);
  assert.ok(solids.every(isSound));
  return solids;
}

test('a lid with the groove closes on the neck without touching it, and screws off', () => {
  const [bottle, cap] = twoPieces(neck, ridge, lid, inside, groove);
  assert.ok(shared(bottle, cap) < 1e-6);
  near(measureDistanceBetween(bottle, cap), 0.3, 0.02);
  for (const angle of [45, 700]) assert.ok(shared(bottle, moved(cap, angle, (4 * angle) / 360)) < 1e-6, `turned by ${angle}`);
  assert.ok(shared(bottle, moved(cap, 0, 2)) > 10, 'pulled straight up it is held');
  assert.ok(build(lid, inside).volume - measureVolume(cap) > 100);
});

const winds = { type: 'thread', at: [0, 0, 55], d: 63, pitch: 4, h: 13, depth: 1.5 };
const jar = [{ id: 'jar', type: 'cylinder', d: 60, h: 70, hollow: { t: 3, open: '+Z' } }, { id: 'winds', ...winds }];
const cap = { id: 'cap', group: 'lid', type: 'cylinder', at: [0, 0, 54], d: 70, h: 19 };
const room = { id: 'room', group: 'lid', type: 'cylinder', op: 'cut', at: [0, 0, 53], d: 60.8, h: 17 };
const slot = { id: 'slot', group: 'lid', ...winds, op: 'cut', gap: 0.4 };

test('a jar with a screw lid is built in under six seconds of processor time', () => {
  const start = process.cpuUsage();
  const out = build(...jar, cap, room, slot);
  const { user, system } = process.cpuUsage(start);
  assert.ok((user + system) / 1e6 < 6, `took ${(user + system) / 1e6} s`);
  assert.deepEqual(texts(out), []);
  assert.equal(kernel.body().solids.length, 2);
  near(out.volume, 70359, 5);
});

test.slow('a screw lid that runs into its jar is reported', () => {
  const crash = /"lid" and the fixed body run through each other/;
  const told = (...lid) => texts(build(...jar, ...lid)).join();
  assert.match(told(cap, { ...room, d: 58 }, slot), crash, 'too narrow for the neck');
  assert.match(told(cap, room, { ...slot, at: [0, 0, 57] }), crash, 'a groove half a turn off');
  const pin = { id: 'pin', group: 'lid', type: 'cylinder', at: [28.5, 0, 69], d: 2, h: 3 };
  assert.match(told(cap, room, slot, pin), crash, 'a pin that goes into the rim');
});

test('the groove comes out at the open end, whichever way the thread points', () => {
  const [, cap] = twoPieces(neck, { ...ridge, axis: '-Z', at: [0, 0, 16] }, lid, inside, { ...groove, axis: '-Z', at: [0, 0, 16] });
  const [bottle] = kernel.body().solids;
  for (const angle of [0, 200]) assert.ok(shared(bottle, moved(cap, angle, (4 * angle) / 360)) < 1e-6, `turned by ${angle}`);
});

test('a nut goes on from both ends, also when it lies on its side as one of two', () => {
  const bolt = { axis: '+X', at: [0, 0, 0], d: 20, pitch: 4, h: 40, depth: 1.5 };
  const pair = { repeat: { linear: { count: 2, step: [0, 50, 0] } } };
  const out = build(
    { id: 'rod', type: 'cylinder', axis: '+X', d: 17, h: 40, ...pair },
    { id: 'ridge', type: 'thread', ...bolt, ...pair },
    { id: 'nut', group: 'nut', type: 'extrude', axis: '+X', at: [12, 0, 0], depth: 12, shape: { kind: 'polygon', sides: 6, af: 30 }, ...pair },
    { id: 'bore', group: 'nut', type: 'hole', axis: '+X', at: [12, 0, 0], d: 17.6, depth: 'through', ...pair },
    { id: 'groove', group: 'nut', type: 'thread', op: 'cut', gap: 0.3, ...bolt, ...pair },
  );
  assert.ok(out.problems.every(({ text }) => text.includes('separate pieces')), JSON.stringify(out.problems));
  const { solids } = kernel.body();
  assert.equal(solids.length, 4);
  assert.ok(solids.every(isSound));
  const pairs = [0, 50].map((y) => solids.filter((s) => Math.abs(s.boundingBox.center[1] - y) < 25).sort((a, b) => b.boundingBox.width - a.boundingBox.width));
  for (const [a, b] of pairs) assert.ok(shared(a, b) < 1e-6);
  const [[rod, nut]] = pairs;
  for (const angle of [-1000, 1000]) assert.ok(shared(rod, nut.clone().rotate(angle, [0, 0, 0], [1, 0, 0]).translate([(4 * angle) / 360, 0, 0])) < 1e-6, `turned by ${angle}`);
});

test('the groove fits the walls again when the inside changes and the outside does not', () => {
  build(lid, inside, groove);
  const deeper = [lid, { ...inside, at: [0, 0, 3.5] }, { ...inside, id: 'top', at: [0, 0, 23], h: 2 }, groove];
  const { volume } = build(...deeper);
  near(volume, fresh.build({ name: 't', params: {}, features: deeper, notes: [] }).volume, 1e-3);
});

test('a wall that is too thin for the groove is reported', () => {
  const told = (d) => texts(build({ ...lid, d }, inside, groove));
  assert.deepEqual(told(63), ['warning: its groove goes right through the wall, which is too thin for it: make the outside there wider than 63.6 mm, or use a lower ridge or a smaller gap']);
  assert.deepEqual(told(64.6), []);
  const flat = { id: 'flat', group: 'lid', type: 'extrude', op: 'cut', at: [31.6, 0, 8], depth: 4, shape: { kind: 'rect', c: [5, 0], w: 10, h: 40 } };
  assert.match(texts(build(lid, inside, flat, groove))[0], /^warning: its groove goes right through the wall/);
  const slot = { ...flat, at: [0, 0, 8], shape: { kind: 'rect', c: [30, 0], w: 20, h: 4 } };
  assert.deepEqual(texts(build(lid, inside, slot, groove)), [], 'a slot in the wall is no thin wall');
});

test('a groove that cannot be made is refused in plain words', () => {
  const told = (more, ...before) => texts(build(...before, { ...groove, ...more }))[0];
  assert.match(told({}, lid), /^error: what screws into it cannot get in: first make a hole or a hollow at least 60.6 mm wide/);
  assert.match(told({}, lid, { ...inside, at: [0, 0, 2] }), /^error: what screws into it cannot get in/);
  assert.match(told({ gap: 0.8 }, lid, inside), /^error: with a gap of 0.8 mm the groove would run into its next turn: make the gap at most 0.\d+ mm/);
  assert.match(told({ gap: -1 }, lid, inside), /^error: "gap" must not be less than 0/);
  assert.match(told({}, lid, { ...inside, d: 66 }), /^error: it removes nothing/);
  assert.deepEqual(texts(build(neck, { ...ridge, gap: 0.3 })), ['warning: "gap" was left out: it only works on a thread with "op":"cut"']);
});

// A block with a pocket for a bolt, which has a ridge 18 mm wide.
const holder = { id: 'holder', type: 'extrude', depth: 30, shape: { kind: 'rect', w: 60, h: 60, r: 8 } };
const shank = { id: 'shank', group: 'g', type: 'cylinder', at: [0, 0, 10], d: 16, h: 30 };
const turn = { id: 'turn', group: 'g', type: 'thread', at: [0, 0, 12], d: 18, pitch: 2.5, h: 26, depth: 1 };
const nest = { id: 'nest', type: 'pocket', for: 'g', gap: 0.3 };

function bodiesOf(...features) {
  const out = build(...features);
  assert.deepEqual(out.problems.filter(({ text }) => !text.includes('separate pieces')), []);
  return ['', 'g'].map((name) => kernel.bodies().find(({ group }) => group === name).body);
}

// The holder is a smooth hole 18.6 mm wide around this line, and stays clear of the bolt.
function fitsAround([block, bolt], from, to) {
  near(measureDistanceBetween(makeLine(from, to), block), 9.3, 1e-3);
  near(measureDistanceBetween(block, bolt), 0.3, 1e-3);
  assert.ok(shared(block, bolt) < 1e-6);
}

// The better of two, as the first also warms up the engine. Each is another length, or it would be kept from before.
function quickNest(from, to, ...bolt) {
  const times = [25.8, turn.h].map((h) => {
    const start = process.cpuUsage();
    const made = bodiesOf(holder, ...bolt.map((f) => (f.type === 'thread' ? { ...f, h } : f)), nest);
    const { user, system } = process.cpuUsage(start);
    fitsAround(made, from, to);
    return (user + system) / 1e6;
  });
  assert.ok(Math.min(...times) < 3, `took ${times} s`);
}

test('a pocket for a bolt with a thread is a smooth hole around it, in under three seconds', () => {
  quickNest([0, 0, 20], [0, 0, 29], shank, turn);
});

test('a pocket for a bolt that lies along X is as quick', () => {
  quickNest([-5, 0, 15], [5, 0, 15], { ...shank, axis: '+X', at: [-15, 0, 15] }, { ...turn, axis: '+X', at: [-13, 0, 15] });
});

test('a pocket for tilted bolts with a thread fits each of them', () => {
  const lean = { rot: { axis: 'X', deg: 20, about: [0, 0, 10] }, repeat: { linear: { count: 2, step: [25, 0, 0], centered: true } } };
  const made = bodiesOf(holder, { ...shank, ...lean }, { ...turn, ...lean }, nest);
  const [y, z] = [-Math.sin(Math.PI / 9), Math.cos(Math.PI / 9)];
  for (const x of [-12.5, 12.5]) fitsAround(made, [x, 10 * y, 10 + 10 * z], [x, 13 * y, 10 + 13 * z]);
});

test('a pocket for a threaded piece that is open at the bottom leaves what reaches up into it', () => {
  const [block, piece] = bodiesOf(holder, { ...shank, hollow: { t: 2, open: '-Z' } }, turn, nest);
  assert.ok(measureDistanceBetween(makeVertex([0, 0, 20]), block.solids[0]) < 1e-6);
  assert.ok(measureDistanceBetween(makeVertex([9.2, 0, 20]), block.solids[0]) > 0.05);
  assert.ok(shared(block, piece) < 1e-6);
});

test('a pocket for a nut follows its outside and not the groove in it', () => {
  const nut = { ...shank, d: 30, h: 15 };
  const bore = { id: 'bore', group: 'g', type: 'hole', axis: '-Z', at: [0, 0, 25], d: 16.6, depth: 'through' };
  const cut = { ...turn, op: 'cut', gap: 0.3, at: [0, 0, 10], h: 15 };
  const [block] = bodiesOf(holder, nut, bore, cut, nest);
  const [plain] = bodiesOf(holder, nut, bore, nest);
  near(measureVolume(block), measureVolume(plain), 1e-3);
});

test('the guide tells a thread that shows from one that is only named', () => {
  assert.match(GUIDE, /\nthread {4}\{"id","type":"thread".*when the thread has to be seen or printed/);
  assert.match(GUIDE, /For a tapped hole keep the "thread" field on the hole\./);
  assert.match(GUIDE, /"hand":"left" makes a left-handed one.*turnbuckle.*left pedal.*negative "rise"/);
  assert.match(GUIDE, /For a screw lid, cap or nut, give both pieces a "thread" with the same d, pitch, .*"gap":0\.3 to 0\.4/);
});

test.slow('the stated threads of a screw valve and a needle valve can be built', () => {
  const { about } = MECHANISMS.find((m) => m.name === 'Valve or tap');
  for (const text of ['the ridge of the spindle is 0.3 * P deep, and the groove in the bonnet has "gap" 0.3', 'P 0.5 to 1 mm with "gap" 0.2 * P', 'the pitch P, 1.5 to 3 mm']) assert.ok(about.includes(text), text);
  const faults = (pitch, depth, gap) => {
    const part = emptyPart();
    const thread = { type: 'thread', at: [0, 0, 0], d: 10, pitch, h: 3 * pitch, depth };
    for (const feature of [
      { id: 'cap', type: 'cylinder', at: [0, 0, 0], d: 16, h: 3 * pitch },
      { id: 'bore', type: 'hole', axis: '+Z', at: [0, 0, 0], d: 10 - 2 * depth + 2 * gap, depth: 'through' },
      { ...thread, id: 'groove', op: 'cut', gap },
    ]) applyLine(part, { feature });
    return kernel.build(part).problems.filter((p) => p.level === 'error');
  };
  for (const [P, gap] of [[1.5, 0.3], [3, 0.3], [0.5, 0.1], [1, 0.2]]) assert.deepEqual(faults(P, 0.3 * P, gap), [], `pitch ${P}`);
  assert.match(faults(2, 1.2, 0.3)[0].text, /next turn/);
});
