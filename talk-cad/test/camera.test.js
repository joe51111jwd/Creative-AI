import test from 'node:test';
import assert from 'node:assert/strict';
import { boxToCut, cameraProblem, closeWindow, createCamera, current, cutAround, cutPiece, inWhole, leastNeeded, otherSide, partBox, partCells, partLight, partMask, partScale, partWindow, sharpness, wholeBox } from '../src/camera.js';
import { recordTo } from '../src/trace.js';

const COLS = 40;
const ROWS = 30;
const MIDDLE = { x: 0.25, y: 0.25 };

// A map of change with one moving patch, given in cells.
function moving(x, y, w, h, amount = 200) {
  const map = new Float32Array(COLS * ROWS);
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) map[j * COLS + i] = amount;
  return map;
}

test('the close-up goes where the change is', () => {
  assert.deepEqual(closeWindow(moving(32, 0, 8, 6)), { x: 0.5, y: 0 });
  assert.deepEqual(closeWindow(moving(0, 24, 8, 6)), { x: 0, y: 0.5 });
  assert.deepEqual(closeWindow(moving(16, 11, 8, 8)), MIDDLE);
});

test('a part away from the edges sits in the middle of its close-up', () => {
  const { x, y } = closeWindow(moving(22, 8, 8, 6));
  assert.ok(Math.abs(x + 0.25 - 26 / COLS) <= 1 / COLS, `x ${x}`);
  assert.ok(Math.abs(y + 0.25 - 11 / ROWS) <= 1 / ROWS, `y ${y}`);
});

test('the larger of two changes wins', () => {
  const map = moving(30, 2, 8, 8);
  moving(2, 20, 6, 6, 60).forEach((v, i) => (map[i] += v));
  assert.deepEqual(closeWindow(map), { x: 0.5, y: 0 });
});

test('with nothing moving, or only camera noise, it is the middle', () => {
  assert.deepEqual(closeWindow(), MIDDLE);
  assert.deepEqual(closeWindow(new Float32Array(COLS * ROWS)), MIDDLE);
  assert.deepEqual(closeWindow(moving(20, 0, 20, 15, 3)), MIDDLE);
});

test('the close-up never leaves the frame', () => {
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const at = closeWindow(moving(x, y, 1, 1, 1e5));
      assert.ok(at.x >= 0 && at.x <= 0.5 && at.y >= 0 && at.y <= 0.5, `${x},${y} gave ${at.x},${at.y}`);
      assert.ok(x / COLS >= at.x && (x + 1) / COLS <= at.x + 0.5 && y / ROWS >= at.y && (y + 1) / ROWS <= at.y + 0.5, `${x},${y} is cut off`);
    }
  }
});

const plus = (...maps) => maps[0].map((_, i) => maps.reduce((sum, m) => sum + m[i], 0));
const flat = (amount) => moving(0, 0, COLS, ROWS, amount);
// The same every run, evenly spread between -amount and amount.
function noise(amount) {
  let n = 7;
  return flat(0).map(() => ((n = (n * 16807) % 2147483647) / 2147483647 - 0.5) * 2 * amount);
}
const scene = moving(12, 8, 10, 8, 90);
const at = { x: 0.25, y: 0.25 };

test('a small change around the part makes another side', () => {
  const opened = plus(scene, moving(20, 12, 5, 6, 100));
  assert.ok(otherSide(opened, scene, at));
  assert.ok(!otherSide(opened, scene, null), 'the whole view hardly changed');
});

test('noise and an even change of light make no other side', () => {
  assert.ok(!otherSide(scene, scene, at));
  assert.ok(!otherSide(plus(scene, noise(12)), scene, at));
  assert.ok(!otherSide(plus(scene, flat(12)), scene, at));
  assert.ok(!otherSide(plus(scene, moving(10, 7, 20, 15, 30)), scene, at), 'light on the window alone');
});

test('a small change away from the part makes no other side, a large one does', () => {
  assert.ok(!otherSide(plus(scene, moving(0, 0, 8, 7, 150)), scene, at));
  assert.ok(otherSide(plus(scene, moving(0, 0, 10, 30, 150)), scene, at));
});

test('the part is only placed when one thing moved', () => {
  assert.deepEqual(partWindow(moving(32, 0, 8, 6)), { x: 0.5, y: 0 });
  assert.equal(partWindow(flat(0)), null);
  assert.equal(partWindow(moving(20, 0, 20, 15, 3)), null);
  assert.equal(partWindow(flat(50)), null);
});

const boxed = (x, y, w, h) => [x / COLS, y / ROWS, w / COLS, h / ROWS];
const boxIn = (map) => partBox(map, partWindow(map));

test('the box fits the whole part, whatever its size and place', () => {
  assert.deepEqual(boxIn(moving(22, 8, 5, 4)), boxed(22, 8, 5, 4), 'small');
  assert.deepEqual(boxIn(moving(30, 20, 3, 3, 40)), boxed(30, 20, 3, 3), 'too small to count in the half window');
  assert.deepEqual(boxIn(moving(3, 12, 34, 5)), boxed(3, 12, 34, 5), 'longer than half the frame');
  assert.deepEqual(boxIn(moving(34, 0, 6, 7)), boxed(34, 0, 6, 7), 'in a corner');
  assert.deepEqual(boxIn(plus(moving(12, 10, 2, 8), moving(20, 10, 2, 8))), boxed(12, 10, 10, 8), 'a plain one, of which only the edges change');
});

test('stray cells, faint patches and a change of light do not stretch the box', () => {
  const part = moving(10, 10, 8, 6);
  assert.deepEqual(boxIn(plus(part, moving(22, 18, 1, 1), moving(39, 29, 1, 1))), boxed(10, 10, 8, 6));
  assert.deepEqual(boxIn(plus(part, moving(20, 17, 2, 1, 9))), boxed(10, 10, 8, 6));
  assert.deepEqual(boxIn(plus(part, moving(34, 0, 3, 3, 40))), boxed(10, 10, 8, 6), 'faint and far away');
  assert.deepEqual(boxIn(plus(moving(16, 14, 8, 13), moving(18, 3, 4, 4, 40))), boxed(16, 14, 8, 13), 'faint, where a piece could be');
  assert.deepEqual(boxIn(plus(part, flat(15))), boxed(10, 10, 8, 6));
});

test('a piece held apart from the rest is in the box', () => {
  const large = moving(16, 14, 8, 13);
  assert.deepEqual(boxIn(plus(large, moving(17, 3, 5, 5))), boxed(16, 3, 8, 24), 'above');
  assert.deepEqual(boxIn(plus(moving(16, 3, 8, 13), moving(17, 22, 5, 5))), boxed(16, 3, 8, 24), 'below');
  assert.deepEqual(boxIn(plus(moving(4, 8, 13, 12), moving(28, 11, 5, 5))), boxed(4, 8, 29, 12), 'beside');
  assert.deepEqual(boxIn(plus(moving(4, 10, 9, 9), moving(24, 11, 9, 9))), boxed(4, 10, 29, 10), 'two of about the same size');
  assert.deepEqual(boxIn(plus(moving(15, 12, 10, 8), moving(17, 3, 5, 2), moving(17, 26, 5, 3))), boxed(15, 3, 10, 26), 'on both sides');
});

test('there is no box when a clear patch may or may not be a piece of the part', () => {
  const part = moving(10, 10, 8, 6);
  assert.equal(boxIn(plus(part, moving(34, 0, 5, 5))), null, 'off to a corner');
  assert.equal(boxIn(plus(part, moving(34, 11, 5, 5))), null, 'level with it, but further off than the part is long');
  assert.equal(boxIn(plus(moving(2, 2, 8, 8), moving(28, 20, 8, 8))), null, 'two of the same size in opposite corners');
});

test('there is no box when nothing moved, or everything did', () => {
  assert.equal(boxIn(flat(0)), null);
  assert.equal(boxIn(noise(5).map(Math.abs)), null);
  assert.equal(boxIn(moving(7, 7, 1, 1)), null, 'one stray cell');
  assert.equal(boxIn(flat(50)), null);
  assert.equal(boxIn(noise(90).map(Math.abs)), null, 'unevenly');
  assert.equal(boxIn(flat(0).map((_, i) => ((i % COLS) % 5 < 2 ? 80 : 0))), null, 'stripes all over');
});

const views = (...sent) => sent.map((s) => ({ sent: s }));

test('the oldest picture Claude has seen goes first', () => {
  assert.equal(leastNeeded(views(true, true, false)), 0);
  assert.equal(leastNeeded(views(false, false, true, false, true, false, false)), 2);
});

const taken = (kept, sharp = 100) => ({ sent: false, kept, sharp });
// What is left of `had` once all of `more` have come in, with room for 40.
const after = (had, more) => more.reduce((all, shot) => {
  const now = [...all, shot];
  return now.length > 40 ? now.toSpliced(leastNeeded(now), 1) : now;
}, had);

test('when Claude has seen none of them, one of the two closest in time goes, the less sharp one', () => {
  assert.equal(leastNeeded([taken(0), taken(5000), taken(6000, 90), taken(11000), taken(16000)]), 2);
  assert.equal(leastNeeded([taken(0), taken(5000, 90), taken(6000), taken(11000), taken(16000)]), 1);
  assert.equal(leastNeeded([taken(0, 10), taken(1000), taken(6000), taken(11000)]), 1, 'the start stays');
  assert.equal(leastNeeded([taken(0), taken(9000, 10), taken(10000), taken(12000), taken(17000)]), 2, 'no large hole for a sharper one');
  assert.equal(leastNeeded([taken(0), taken(6000), taken(11000), taken(11100)]), 2, 'the newest fills the hole');
  assert.equal(leastNeeded([taken(0), taken(1000)]), 0);
});

test('the only picture of a side stays while the part is turned on and on', () => {
  const bottom = placed('bottom');
  const front = placed('front');
  const turned = Array.from({ length: 139 }, (_, i) => taken(i * 1000));
  const left = after([bottom, front], turned);
  assert.equal(left.length, 40);
  assert.ok(left.includes(bottom) && left.includes(front));
  assert.ok(left.includes(turned[0]) && left.includes(turned.at(-1)));
});

test('the 40 that are left of 250 span the whole session, however sharp each is', () => {
  const step = 280000 / 249;
  for (const sharp of [() => 100, (i) => i + 1, (i) => 250 - i, (i) => (i * 37) % 101]) {
    const left = after([], Array.from({ length: 250 }, (_, i) => taken(i * step, sharp(i))));
    assert.equal(left.length, 40);
    assert.deepEqual([left[0].kept, Math.round(left.at(-1).kept)], [0, 280000]);
    const longest = Math.max(...left.slice(1).map((v, i) => v.kept - left[i].kept));
    assert.ok(longest <= 3 * (280000 / 39), `${sharp}: a hole of ${longest} ms`);
  }
});

test('an added photo stays until Claude has seen it', () => {
  const photo = { added: true, sent: false };
  const side = { sent: false };
  assert.equal(leastNeeded([photo, photo, side, side]), 2);
  assert.equal(leastNeeded([photo, { added: true, sent: true }, side]), 1);
  assert.equal(leastNeeded([photo, photo, photo]), -1);
  assert.equal(leastNeeded([photo, photo, side]), -1, 'nor does the newest side go at once');
});

const placed = (side, { open = false, pieces = ['base'], sure = true, sharp = 100, sent = true } = {}) => ({ sent, sharp, seen: { side, open, pieces, sure } });
const newest = { sent: false, sharp: 100 };

test('the only picture of a side stays, and the least sharp of the side shown most goes', () => {
  assert.equal(leastNeeded([placed('front'), placed('top'), placed('top', { sharp: 40 }), placed('top'), newest]), 2);
  assert.equal(leastNeeded([placed('front', { sharp: 10 }), placed('front'), placed('top'), placed('top'), placed('top'), newest]), 2, 'the oldest when they are as sharp');
  assert.equal(leastNeeded([placed('top', { sharp: 40 }), placed('top'), placed('top', { sure: false }), newest]), 2, 'an unsure one before that');
  assert.equal(leastNeeded([placed('top', { open: true }), placed('top'), placed('top'), newest]), 1, 'open is another state');
  assert.equal(leastNeeded([placed('front'), placed('top'), placed('top', { sent: false })]), 1, 'the newest counts as another of its side');
});

test('the only picture that names a piece goes later than others', () => {
  const spring = placed('top', { pieces: ['base', 'Spring'], sharp: 10 });
  assert.equal(leastNeeded([placed('front'), spring, placed('top'), placed('top'), newest]), 2);
  assert.equal(leastNeeded([spring, placed('top', { pieces: ['spring'] }), placed('top'), newest]), 0, 'another one names it too');
  assert.equal(leastNeeded([placed('front'), spring, placed('top', { pieces: ['pin'] }), newest]), 1, 'but before the only one of a side');
});

test('a picture Claude did not place goes before the only one of a side', () => {
  assert.equal(leastNeeded([placed('front'), placed('top'), { sent: true }, newest]), 2);
  assert.equal(leastNeeded([{ sent: true }, placed('top'), placed('top'), newest]), 1, 'but after one of several');
  assert.equal(leastNeeded([placed('front'), placed('top'), newest]), 0, 'the oldest when nothing else is left');
  assert.equal(leastNeeded([placed('front'), placed('top'), taken(0), newest]), 2, 'and one it has not seen goes before that');
});

test('pictures that were not sent stay, however many show the side', () => {
  const waiting = placed('top', { sent: false, sharp: 1 });
  assert.equal(leastNeeded([waiting, waiting, placed('front'), placed('top'), newest]), 3);
  assert.equal(leastNeeded([{ ...waiting, added: true }, placed('front'), newest]), 1);
});

test('a piece is cut out with a margin, inside the picture, and never enlarged', async (t) => {
  let from;
  let canvas;
  const before = ['document', 'createImageBitmap'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  t.after(() => before.forEach(([k, d]) => (d ? Object.defineProperty(globalThis, k, d) : delete globalThis[k])));
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => (canvas = {
    getContext: () => ({ drawImage: (_, ...a) => (from = a.slice(0, 4)) }),
    toBlob: (ok, type) => ok(new Blob(['x'], { type })),
  }) } });
  Object.defineProperty(globalThis, 'createImageBitmap', { configurable: true, value: async ({ width, height }) => ({ width, height, close() {} }) });
  const cut = async (width, height, box) => {
    assert.equal((await cutPiece({ blob: { width, height } }, box)).type, 'image/jpeg');
    return { from, size: [canvas.width, canvas.height] };
  };
  assert.deepEqual(await cut(1000, 800, [0.4, 0.5, 0.2, 0.1]), { from: [370, 388, 260, 104], size: [260, 104] });
  assert.deepEqual(await cut(1000, 800, [0, 0, 0.2, 0.1]), { from: [0, 0, 230, 92], size: [230, 92] });
  assert.deepEqual(await cut(1000, 800, [0.8, 0.9, 0.2, 0.1]), { from: [770, 708, 230, 92], size: [230, 92] });
  assert.deepEqual(await cut(2400, 1800, [0, 0, 1, 1]), { from: [0, 0, 2400, 1800], size: [1600, 1200] });
  assert.equal(await cutPiece({ blob: {} }), null, 'the whole picture is sent');
});

const near = (got, want) => got.forEach((v, i) => assert.ok(Math.abs(v - want[i]) < 1e-9, `${got} is not ${want}`));

test('the part is where the camera saw it, or around all its pieces when each has a box', () => {
  const boxes = { base: [0.2, 0.5, 0.4, 0.2], top_arm: [0.3, 0.1, 0.5, 0.3] };
  near(boxToCut({ seen: { pieces: ['base', 'Top arm'], boxes } }), [0.2, 0.1, 0.6, 0.6]);
  assert.deepEqual(boxToCut({ box: [0.1, 0.1, 0.2, 0.2], seen: { pieces: ['base'], boxes } }), [0.1, 0.1, 0.2, 0.2]);
  for (const shot of [{}, { seen: { pieces: ['base'] } }, { seen: { pieces: [], boxes } }, { seen: { pieces: ['base', 'spring'], boxes } }]) assert.equal(boxToCut(shot), null);
});

// A thing of 10 by 12 cells with a lid of 10 by 3 on it, the lid `up` cells higher and all of it `along` cells to the right.
const standing = ({ up = 0, along = 0, light = 0 } = {}) => plus(flat(100 + light), moving(8 + along, 15, 10, 9, 70), moving(8 + along, 12 - up, 10, 3, -60));
const stood = { box: boxed(8, 12, 10, 12), sig: standing() };

test('a lid lifted off a thing that stands still does not lose the thing', () => {
  near(wholeBox(boxed(8, 4, 14, 11), standing({ up: 8 }), stood), boxed(8, 4, 14, 20));
  near(wholeBox(boxed(24, 2, 10, 3), plus(standing(), moving(24, 2, 10, 3)), stood), boxed(8, 2, 26, 22));
});

test('nor when the light changes meanwhile', () => {
  for (const light of [-30, 30]) near(wholeBox(boxed(8, 4, 14, 11), standing({ up: 8, light }), stood), boxed(8, 4, 14, 20));
});

test('a thing carried to another place is only there', () => {
  for (const light of [0, 30]) assert.deepEqual(wholeBox(boxed(24, 12, 10, 12), standing({ along: 16, light }), stood), boxed(24, 12, 10, 12));
});

test('what moved counts alone when nothing is remembered yet, or when it holds all that is', () => {
  assert.deepEqual(wholeBox(boxed(8, 4, 14, 11), standing({ up: 8 }), null), boxed(8, 4, 14, 11));
  assert.deepEqual(wholeBox(boxed(6, 10, 14, 16), standing(), stood), boxed(6, 10, 14, 16));
});

test('there is no box when it can not be told whether the thing still stands there', () => {
  assert.equal(wholeBox(null, standing(), stood), null, 'nor where the movement was');
  assert.equal(wholeBox(boxed(24, 2, 10, 3), plus(standing(), moving(8, 12, 10, 4)), stood), null, 'a third of it changed');
  assert.equal(wholeBox(boxed(0, 0, 40, 12), standing(), { ...stood, box: boxed(8, 12, 10, 18) }), null, 'both fill the frame');
});

test('a cut of the part is about 1500 px long, and a small part is not enlarged into a blur', () => {
  assert.equal(partScale(1000, 400) * 1000, 1500);
  assert.equal(partScale(600, 3000) * 3000, 1500);
  assert.equal(partScale(100, 200), 2.2);
});

test('a box in a cut is turned back into the same place in the whole picture', () => {
  near(inWhole([0.5, 0.25, 0.5, 0.5], [0.2, 0.4, 0.4, 0.2]), [0.4, 0.45, 0.2, 0.1]);
  const box = [0.8, 0.4, 0.2, 0.3]; // at the edge, where there is less room around it
  const [left, top, w, h] = cutAround(box, 2000, 1000);
  assert.deepEqual([left, top, w, h], [1540, 355, 460, 390]);
  near(inWhole([(1600 - left) / w, (400 - top) / h, 400 / w, 300 / h], [left / 2000, top / 1000, w / 2000, h / 1000]), box);
});

test('a camera that drops out gives no picture, and what moved before is forgotten', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  let shown = moving(0, 0, 0, 0);
  let drawn = [];
  const canvas = () => ({
    getContext: () => ({
      drawImage: (...a) => drawn.push(a),
      getImageData: () => ({ data: Float32Array.from({ length: COLS * ROWS * 4 }, (_, i) => shown[i >> 2]) }),
    }),
    toBlob: (ok) => ok(new Blob(['x'])),
  });
  const track = { readyState: 'live', muted: false, stop() {} };
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
  const video = { readyState: 4, videoWidth: 2560, videoHeight: 1440, play: async () => {} };
  const before = ['document', 'navigator'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  t.after(() => before.forEach(([k, d]) => (d ? Object.defineProperty(globalThis, k, d) : delete globalThis[k])));
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { hidden: false, createElement: canvas } });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices: { getUserMedia: async () => stream } } });

  const camera = createCamera(video);
  await camera.start();
  const look = () => t.mock.timers.tick(260);
  // Where the close-up was cut from, as fractions of the frame.
  const cutAt = async () => {
    drawn = [];
    assert.ok(await camera.grab());
    const [, x, y] = drawn.find((a) => a.length === 9);
    return { x: x / 2560, y: y / 1440 };
  };
  look();
  shown = moving(32, 0, 8, 6);
  look();
  assert.deepEqual(await cutAt(), { x: 0.5, y: 0 });

  track.muted = true;
  assert.equal(camera.live, false);
  assert.equal(await camera.grab(), null);
  look();
  shown = moving(0, 24, 8, 6);
  track.muted = false;
  look();
  assert.deepEqual(await cutAt(), MIDDLE);

  track.readyState = 'ended';
  assert.equal(camera.live, false);
  assert.equal(await camera.grab(), null);
  camera.stop();
});

test('an empty picture does not take an added photo along that Claude has not seen', async (t) => {
  const canvas = () => ({
    getContext: () => ({ drawImage() {}, getImageData: () => ({ data: new Uint8ClampedArray(COLS * ROWS * 4) }) }),
    toBlob: (ok) => ok(new Blob(['x'])),
  });
  const before = ['document', 'createImageBitmap'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  t.after(() => before.forEach(([k, d]) => (d ? Object.defineProperty(globalThis, k, d) : delete globalThis[k])));
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: canvas } });
  Object.defineProperty(globalThis, 'createImageBitmap', { configurable: true, value: async () => ({ width: 40, height: 30, close() {} }) });
  const camera = createCamera({});
  const [none, seen, unseen] = [await camera.addPhoto(), await camera.addPhoto(), await camera.addPhoto()];
  seen.sent = true;
  camera.drop(none);
  assert.deepEqual(camera.views, [unseen]);
  assert.equal(unseen.box, undefined, 'nothing moved in a photo');
});

test('removing a picture takes only that one, and says nothing about its scene', async (t) => {
  const canvas = () => ({
    getContext: () => ({ drawImage() {}, getImageData: () => ({ data: new Uint8ClampedArray(COLS * ROWS * 4) }) }),
    toBlob: (ok) => ok(new Blob(['x'])),
  });
  const before = ['document', 'createImageBitmap'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  t.after(() => before.forEach(([k, d]) => (d ? Object.defineProperty(globalThis, k, d) : delete globalThis[k])));
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: canvas } });
  Object.defineProperty(globalThis, 'createImageBitmap', { configurable: true, value: async () => ({ width: 40, height: 30, close() {} }) });
  const freed = t.mock.method(URL, 'revokeObjectURL').mock;
  const onViews = t.mock.fn();
  const camera = createCamera({}, { onViews });
  const [wrong, alike] = [await camera.addPhoto(), await camera.addPhoto()];
  alike.sent = true;
  camera.remove(wrong);
  assert.deepEqual(camera.views, [alike]);
  assert.deepEqual(freed.calls.map((c) => c.arguments[0]), [wrong.url]);
  assert.deepEqual(onViews.mock.calls.at(-1).arguments[0], [alike]);
  assert.equal(camera.shows(wrong), true);
  const told = onViews.mock.callCount();
  camera.remove(wrong);
  assert.equal(onViews.mock.callCount(), told, 'a picture that is not kept changes nothing');
});

test('a recording that goes on with the same part gets every kept picture again', async (t) => {
  const canvas = () => ({
    getContext: () => ({ drawImage() {}, getImageData: () => ({ data: new Uint8ClampedArray(COLS * ROWS * 4) }) }),
    toBlob: (ok) => ok(new Blob(['x'])),
  });
  const before = ['document', 'createImageBitmap'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  t.after(() => before.forEach(([k, d]) => (d ? Object.defineProperty(globalThis, k, d) : delete globalThis[k])));
  t.after(() => recordTo(null));
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: canvas } });
  Object.defineProperty(globalThis, 'createImageBitmap', { configurable: true, value: async () => ({ width: 40, height: 30, close() {} }) });
  const camera = createCamera({});
  const [none, studied, waiting] = [await camera.addPhoto(), await camera.addPhoto(), await camera.addPhoto()];
  camera.remove(none);
  const seen = { side: 'back', sure: true };
  Object.assign(studied, { sent: true, seen });
  const files = new Map();
  const events = [];
  recordTo({ file: (name, blob) => (files.set(name, blob), name), event: (type, data) => events.push({ type, ...data }) });
  camera.keepAgain();
  assert.deepEqual(camera.views, [studied, waiting]);
  assert.deepEqual([...files], [['views/002.jpg', studied.blob], ['views/003.jpg', waiting.blob]]);
  assert.deepEqual(events.map((e) => [e.type, e.view, e.again, e.side]), [['view', 2, true, 'back'], ['view', 3, true, undefined]]);
  assert.deepEqual([studied.event, waiting.event], [1, 2]);
  assert.deepEqual([studied.sent, studied.seen, waiting.sent], [true, seen, false]);
});

test('pictures put back after a reload come before the ones added since, and no two share a number', async (t) => {
  const canvas = () => ({
    getContext: () => ({ drawImage() {}, getImageData: () => ({ data: new Uint8ClampedArray(COLS * ROWS * 4) }) }),
    toBlob: (ok) => ok(new Blob(['x'])),
  });
  const before = ['document', 'createImageBitmap'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  t.after(() => before.forEach(([k, d]) => (d ? Object.defineProperty(globalThis, k, d) : delete globalThis[k])));
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: canvas } });
  Object.defineProperty(globalThis, 'createImageBitmap', { configurable: true, value: async () => ({ width: 40, height: 30, close() {} }) });
  const onViews = t.mock.fn();
  const camera = createCamera({}, { onViews });
  const early = await camera.addPhoto();
  const old = [7, 3].map((id) => ({ id, blob: new Blob(['x']), sig: new Float32Array(COLS * ROWS), sent: true })); // 7 took the place of an older one
  camera.putBack(old);
  assert.deepEqual(onViews.mock.calls.at(-1).arguments, [[...old, early], true]);
  assert.ok(old.every((v) => v.url.startsWith('blob:')));
  const late = await camera.addPhoto();
  assert.deepEqual(camera.views.map((v) => v.id), [7, 3, 8, 9]);
  assert.equal(camera.views.at(-1), late);
  const told = onViews.mock.callCount();
  camera.putBack([]);
  assert.equal(onViews.mock.callCount(), told, 'nothing to put back changes nothing');

  const away = camera.views;
  const addresses = away.map((v) => v.url);
  camera.forget();
  const since = await camera.addPhoto();
  camera.putBack(away);
  assert.deepEqual(camera.views, [...away, since]);
  assert.deepEqual(camera.views.map((v) => v.id), [7, 3, 8, 9, 10], 'without a reload each keeps its number');
  assert.ok(away.every((v, i) => v.url !== addresses[i]), 'the old addresses were freed');

  const all = camera.views;
  const { url } = all[2];
  camera.remove(all[2]);
  camera.putBack([all[2]], 2);
  assert.deepEqual(camera.views, all, 'a removed one gets its place again');
  assert.notEqual(all[2].url, url);
});

test('of 45 pictures 40 stay, the ones Claude has seen go first, and their addresses are freed', async (t) => {
  const canvas = () => ({
    getContext: () => ({ drawImage() {}, getImageData: () => ({ data: new Uint8ClampedArray(COLS * ROWS * 4) }) }),
    toBlob: (ok) => ok(new Blob(['x'])),
  });
  const before = ['document', 'createImageBitmap'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  t.after(() => before.forEach(([k, d]) => (d ? Object.defineProperty(globalThis, k, d) : delete globalThis[k])));
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: canvas } });
  Object.defineProperty(globalThis, 'createImageBitmap', { configurable: true, value: async () => ({ width: 40, height: 30, close() {} }) });
  const freed = t.mock.method(URL, 'revokeObjectURL').mock;
  const urls = () => freed.calls.map((c) => c.arguments[0]);
  const camera = createCamera({});
  const all = [];
  for (let i = 0; i < 45; i++) {
    const shot = await camera.addPhoto();
    shot.sent = i >= 10 && i < 15;
    all.push(shot);
  }
  const gone = all.slice(10, 15);
  assert.deepEqual(camera.views.map((v) => v.id), all.filter((v) => !gone.includes(v)).map((v) => v.id));
  assert.deepEqual(urls(), gone.map((v) => v.url));
  camera.forget();
  assert.deepEqual(urls().toSorted(), all.map((v) => v.url).toSorted(), 'each once');
});

test('a blurred edge is less sharp than a crisp one', () => {
  const edge = (width) => Float32Array.from({ length: 400 }, (_, i) => 200 * Math.min(1, Math.max(0, ((i % 20) - 8) / width)));
  assert.ok(sharpness(edge(1), 20, 20) > 4 * sharpness(edge(5), 20, 20));
  assert.equal(sharpness(new Float32Array(400).fill(90), 20, 20), 0);
});

// The middle window as 320 by 240 pixels of chequers, crisp or blurred, with a part of 10 by 8 cells in it.
function chequers(crispPart, crispRoom) {
  return Float32Array.from({ length: 320 * 240 }, (_, i) => {
    const [x, y] = [i % 320, Math.floor(i / 320)];
    const wave = Math.sin(((x + 0.5) / 8) * Math.PI) * Math.sin(((y + 0.5) / 8) * Math.PI);
    const inPart = x >= 80 && x < 240 && y >= 64 && y < 192;
    return 128 + 100 * ((inPart ? crispPart : crispRoom) ? Math.sign(wave) : wave);
  });
}

test('how sharp a picture is depends on the part, not on the room behind it', () => {
  const [blurred, sharp] = [chequers(false, true), chequers(true, false)];
  const mask = partMask(partCells(moving(15, 11, 10, 8), MIDDLE), 320, 240);
  assert.ok(sharpness(blurred, 320, 240) > sharpness(sharp, 320, 240), 'the room wins when all of it counts');
  assert.ok(sharpness(blurred, 320, 240, mask) < sharpness(sharp, 320, 240, mask));
});

test('how much of the picture counts does not change how sharp it is', () => {
  const all = chequers(true, true);
  const mask = partMask(partCells(moving(15, 11, 10, 8), MIDDLE), 320, 240);
  const ratio = sharpness(all, 320, 240, mask) / sharpness(all, 320, 240);
  assert.ok(ratio > 0.95 && ratio < 1.05, `${ratio}`);
});

test('the part covers what moved in the window and one cell around it', () => {
  const { cells } = partCells(plus(moving(15, 11, 10, 8), moving(0, 0, 5, 5), flat(3)), MIDDLE);
  assert.deepEqual([...cells], [...moving(14, 10, 12, 10, 1)]);
  assert.deepEqual([...partCells(plus(moving(15, 11, 10, 8), flat(20)), MIDDLE).cells], [...cells], 'whatever the whole room changed by');
  const corner = { x: 0.5, y: 0 };
  assert.deepEqual([...partCells(moving(32, 0, 8, 6), corner).cells], [...moving(31, 0, 9, 7, 1)], 'not past the edge of the frame');
});

test('a part held still is where it last moved', () => {
  const last = partCells(moving(32, 0, 8, 6), { x: 0.5, y: 0 });
  assert.equal(partCells(moving(15, 11, 3, 2), MIDDLE, last), last);
  assert.notEqual(partCells(moving(15, 11, 10, 8), MIDDLE, last), last);
  assert.equal(partCells(flat(0), MIDDLE), null, 'nothing has moved yet');
  assert.equal(partCells(flat(50), MIDDLE), null, 'everything moved, so the whole window counts');
});

// A camera on stripes that slide while `scene.moving`; `scene.crisp` is how sharp they are.
async function stripes(t) {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'] });
  const scene = { bars: 4, crisp: 1, moving: true, drawn: 0 };
  let tick = 0;
  const canvas = () => ({
    getContext: () => ({
      drawImage: (...a) => (scene.drawn += a.length === 9 && a[7] === 1280),
      getImageData: (x, y, w, h) => {
        const slide = scene.moving ? (tick % 2) * 0.02 : 0; // of a stripe
        const data = new Uint8ClampedArray(w * h * 4);
        for (let i = 0; i < w * h; i++) {
          const wave = Math.sin((((i % w) / w) * scene.bars + slide) * 2 * Math.PI);
          const [cx, cy] = [(i % w) / w, Math.floor(i / w) / h];
          const lid = scene.open && cx >= 0.4 && cx < 0.65 && cy >= 0.3 && cy < 0.6;
          data.fill(lid ? (Math.floor(cx * 40) % 2) * 255 : 128 + 60 * Math.max(-1, Math.min(1, wave * 8 * scene.crisp)), i * 4, i * 4 + 4);
        }
        return { data };
      },
    }),
    toBlob: (ok) => (scene.waiting ? scene.waiting.push(ok) : ok(new Blob(['x']))),
  });
  const track = { readyState: 'live', muted: false, stop() {} };
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
  const before = ['document', 'navigator'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  t.after(() => before.forEach(([k, d]) => (d ? Object.defineProperty(globalThis, k, d) : delete globalThis[k])));
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { hidden: false, createElement: canvas } });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices: { getUserMedia: async () => stream } } });
  const camera = createCamera({ readyState: 4, videoWidth: 2560, videoHeight: 1440, play: async () => {} });
  await camera.start();
  const look = async (times) => {
    for (let i = 0; i < times; i++) {
      tick++;
      t.mock.timers.tick(260);
      await new Promise((ok) => setImmediate(ok));
    }
  };
  return { camera, scene, look };
}

test('a scene that never stands still is kept, and a sharper picture takes its place', async (t) => {
  const { camera, scene, look } = await stripes(t);
  scene.crisp = 0.4;
  await look(9);
  assert.equal(camera.views.length, 1);
  const [blurred] = camera.views;
  const { kept } = blurred;
  scene.crisp = 1;
  await look(9);
  assert.equal(camera.views.length, 1);
  const [sharp] = camera.views;
  assert.notEqual(sharp, blurred);
  assert.ok(sharp.sharp > blurred.sharp);
  assert.equal(sharp.kept, kept, 'the side does not wait longer for it');
  camera.stop();
});

test('a sharper picture also replaces one Claude has seen, and the side counts as seen still', async (t) => {
  const { camera, scene, look } = await stripes(t);
  scene.crisp = 0.4;
  await look(9);
  const [blurred] = camera.views;
  const { kept } = blurred;
  const seen = { side: 'front', open: false, pieces: ['base'], sure: true, said: true };
  Object.assign(blurred, { sent: true, seen });
  assert.equal(current(blurred), blurred);
  Object.assign(scene, { crisp: 1, moving: false });
  await look(6);
  assert.equal(camera.views.length, 1);
  const [sharp] = camera.views;
  assert.notEqual(sharp, blurred);
  assert.ok(sharp.sharp > blurred.sharp);
  assert.deepEqual([sharp.sent, sharp.seen, sharp.kept], [true, seen, kept], 'so no new look is asked for');
  assert.equal(current(blurred), sharp, 'an answer about the old picture finds the new one');

  scene.open = true;
  await look(8);
  assert.equal(camera.views.length, 2, 'a new detail has its own place');
  assert.equal(camera.views[0], sharp);
  assert.equal(camera.views[1].sent, false);
  camera.stop();
});

test('a side that is sent while its sharper picture is being made is still replaced, as sent', async (t) => {
  const { camera, scene, look } = await stripes(t);
  scene.crisp = 0.4;
  await look(9);
  const [blurred] = camera.views;
  scene.waiting = [];
  scene.crisp = 1;
  await look(9);
  assert.ok(scene.waiting.length, 'one is being made');
  blurred.sent = true;
  scene.waiting.forEach((ok) => ok(new Blob(['x'])));
  await new Promise((ok) => setImmediate(ok));
  assert.equal(camera.views.length, 1);
  assert.notEqual(camera.views[0], blurred);
  assert.equal(camera.views[0].sent, true);
  camera.stop();
});

test('a photo added by hand is never replaced', async (t) => {
  const { camera, scene, look } = await stripes(t);
  scene.crisp = 0.4;
  await look(9);
  const [photo] = camera.views;
  Object.assign(photo, { added: true, sent: true });
  scene.crisp = 1;
  await look(9);
  assert.deepEqual(camera.views, [photo]);
  camera.stop();
});

test('a blurred scene is dropped while it moves, but kept once it is held still', async (t) => {
  const { camera, scene, look } = await stripes(t);
  await look(9);
  assert.equal(camera.views.length, 1);
  Object.assign(scene, { bars: 1, crisp: 0.2 });
  await look(8);
  assert.equal(camera.views.length, 1);
  scene.moving = false;
  await look(4);
  assert.equal(camera.views.length, 2);
  camera.stop();
});

test('a part held still is kept sharp when the camera finds its focus only later', async (t) => {
  const { camera, scene, look } = await stripes(t);
  Object.assign(scene, { crisp: 0.4, moving: false });
  await look(8);
  assert.equal(camera.views.length, 1);
  const [blurred] = camera.views;
  scene.crisp = 1;
  await look(4);
  assert.equal(camera.views.length, 1);
  const [sharp] = camera.views;
  assert.ok(sharp.sharp > blurred.sharp);
  await look(8);
  assert.equal(camera.views[0], sharp, 'nothing is taken again while it stays as sharp');

  camera.remove(sharp);
  await look(8);
  assert.equal(camera.views.length, 0, 'a side that was removed does not come back by itself');
  camera.stop();
});

test('a moving scene costs at most three full-size pictures a second', async (t) => {
  const { camera, scene, look } = await stripes(t);
  await look(1);
  for (let i = 0; i < 8; i++) {
    scene.crisp = 0.3 + i * 0.1;
    scene.drawn = 0;
    await look(4);
    assert.ok(scene.drawn <= 3, `${scene.drawn} drawn`);
  }
  camera.stop();
});

test('a part begun while a picture is still being made starts without it', async (t) => {
  const { camera, scene, look } = await stripes(t);
  scene.waiting = [];
  await look(8);
  assert.ok(scene.waiting.length, 'one is being made');
  camera.forget();
  scene.waiting.forEach((ok) => ok(new Blob(['x'])));
  await new Promise((ok) => setImmediate(ok));
  assert.equal(camera.views.length, 0);
  camera.stop();
});

test('a part held still is kept again after the camera forgets it, once it is to look anew', async (t) => {
  const { camera, scene, look } = await stripes(t);
  scene.moving = false;
  await look(8);
  assert.equal(camera.views.length, 1);
  camera.forget();
  await look(8);
  assert.equal(camera.views.length, 0, 'the part before a new one is not taken for it');
  camera.lookAnew();
  await look(4);
  assert.equal(camera.views.length, 1);
  camera.stop();
});

test('an opened lid is a side of its own, and does not take the place of the closed one', async (t) => {
  const { camera, scene, look } = await stripes(t);
  Object.assign(scene, { moving: false, crisp: 0.2 });
  await look(4);
  assert.equal(camera.views.length, 1);
  const [closed] = camera.views;
  scene.open = true;
  await look(8);
  assert.equal(camera.views.length, 2);
  assert.equal(camera.views[0], closed);
  assert.ok(camera.views[1].sharp > closed.sharp * 2, 'sharp enough to replace it, were it the same side');
  assert.deepEqual(camera.views[1].box, boxed(16, 9, 10, 9), 'the lid, though it is held still by now');
  await look(20);
  assert.deepEqual((await camera.grab()).box, boxed(16, 9, 10, 9), 'and long after');
  assert.ok(camera.same(camera.views[1], camera.views[1]) && !camera.same(closed, camera.views[1]));
  camera.stop();
});

test('a thing put down stays in the box while its lid is lifted, until the camera forgets it', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'] });
  let shown = flat(100);
  const canvas = () => ({
    getContext: () => ({
      drawImage() {},
      getImageData: (x, y, w, h) => ({ data: Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => shown[(i >> 2) % shown.length]) }),
    }),
    toBlob: (ok) => ok(new Blob(['x'])),
  });
  const track = { readyState: 'live', muted: false, stop() {} };
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
  const before = ['document', 'navigator'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  t.after(() => before.forEach(([k, d]) => (d ? Object.defineProperty(globalThis, k, d) : delete globalThis[k])));
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { hidden: false, createElement: canvas } });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices: { getUserMedia: async () => stream } } });
  const camera = createCamera({ readyState: 4, videoWidth: 1600, videoHeight: 1200, play: async () => {} });
  const boxAfter = async (picture) => {
    shown = picture;
    t.mock.timers.tick(260 * 16); // long enough for the movement to fade
    return (await camera.grab()).box;
  };
  const lifted = standing({ up: 8 });
  const lidOnly = boxed(8, 4, 10, 11);

  await camera.start();
  await boxAfter(flat(100));
  near(await boxAfter(standing()), boxed(8, 12, 10, 12));
  near(await boxAfter(lifted), boxed(8, 4, 10, 20));

  for (let along = 1; along < 22; along++) {
    shown = standing({ along });
    t.mock.timers.tick(260);
  }
  const [x, y, w, h] = await boxAfter(standing({ along: 22 }));
  assert.ok(x > 10 / COLS, `${x}: where it was carried from is left out`);
  near([x + w, y, h], [40 / COLS, 12 / ROWS, 12 / ROWS]);
  near(await boxAfter(standing({ up: 8, along: 22 })), [x, 4 / ROWS, w, 20 / ROWS]);
  await boxAfter(standing({ along: 22 }));

  camera.forget();
  assert.equal((await camera.grab()).box, null);
  near(await boxAfter(standing({ up: 8, along: 22 })), boxed(30, 4, 10, 11));

  await camera.start();
  await boxAfter(standing());
  near(await boxAfter(lifted), lidOnly);
  camera.stop();
});

// Looks at made-up grey frames, `frame(tick)` each, and counts how often the part was called too dark.
async function darkCalls(t, frame, looks) {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'] });
  let tick = 0;
  const canvas = () => ({
    getContext: () => ({
      drawImage() {},
      getImageData: (x, y, w, h) => {
        const grey = frame(tick);
        return { data: Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => grey[(i >> 2) % grey.length]) };
      },
    }),
    toBlob: (ok) => ok(new Blob(['x'])),
  });
  const track = { readyState: 'live', muted: false, stop() {} };
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
  const before = ['document', 'navigator'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  t.after(() => before.forEach(([k, d]) => (d ? Object.defineProperty(globalThis, k, d) : delete globalThis[k])));
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { hidden: false, createElement: canvas } });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices: { getUserMedia: async () => stream } } });
  let calls = 0;
  const camera = createCamera({ readyState: 4, videoWidth: 2560, videoHeight: 1440, play: async () => {} }, { onDark: () => calls++ });
  await camera.start();
  for (; tick < looks; tick++) t.mock.timers.tick(260);
  camera.stop();
  return calls;
}
// A narrow part of one grey, moved to and fro in a room of another.
const held = (part, room) => (tick) => flat(room).map((g, i) => {
  const [x, y] = [i % COLS, Math.floor(i / COLS)];
  const left = 16 + (tick % 4);
  return x >= left && x < left + 5 && y >= 8 && y < 24 ? part : g;
});

test('a dark part in a bright room is not called too dark within the first 3 seconds', async (t) => {
  assert.equal(await darkCalls(t, held(10, 180), 12), 0);
});
test('but it is after that, while it is moved', async (t) => {
  assert.ok((await darkCalls(t, held(10, 180), 20)) > 0);
});
test('a well-lit part is not too dark', async (t) => {
  assert.equal(await darkCalls(t, held(70, 180), 40), 0);
});
test('nor is an empty dark room, whatever noise the camera adds', async (t) => {
  assert.equal(await darkCalls(t, (tick) => flat(8).map((g, i) => g + ((i * 7 + tick * 3) % 3)), 40), 0);
});

test('only what moves counts for how light the part is', () => {
  const grey = flat(5).map((g, i) => (i % COLS >= 15 && i % COLS < 25 ? 120 : g));
  assert.equal(partLight(grey, moving(15, 10, 10, 10), MIDDLE), 120);
});

test('a picture of a part is scored on the part when it is kept', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'] });
  const scored = async (crispPart, crispRoom) => {
    let tick = 0;
    const grey = chequers(crispPart, crispRoom);
    const canvas = () => ({
      getContext: () => ({
        drawImage() {},
        getImageData: (x, y, w, h) => {
          const from = w === COLS ? moving(15, 11, 10, 8, 100 + (Math.min(tick, 6) % 2) * 80) : grey;
          return { data: Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => from[i >> 2]) };
        },
      }),
      toBlob: (ok) => ok(new Blob(['x'])),
    });
    const track = { readyState: 'live', muted: false, stop() {} };
    const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
    Object.defineProperty(globalThis, 'document', { configurable: true, value: { hidden: false, createElement: canvas } });
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices: { getUserMedia: async () => stream } } });
    const camera = createCamera({ readyState: 4, videoWidth: 1600, videoHeight: 1200, play: async () => {} });
    await camera.start();
    for (; tick < 12; tick++) {
      t.mock.timers.tick(260);
      await new Promise((ok) => setImmediate(ok));
    }
    camera.stop();
    assert.ok(camera.views.length);
    return camera.views.at(-1).sharp;
  };
  const before = ['document', 'navigator'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  t.after(() => before.forEach(([k, d]) => (d ? Object.defineProperty(globalThis, k, d) : delete globalThis[k])));
  assert.ok((await scored(false, true)) < (await scored(true, false)));
});

test('a camera that does not start says what to do, and other errors are left alone', async (t) => {
  const before = ['document', 'navigator'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  t.after(() => before.forEach(([k, d]) => (d ? Object.defineProperty(globalThis, k, d) : delete globalThis[k])));
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => ({ getContext: () => ({}) }) } });
  const again = 'press “Carry on with this part” again';
  const said = async (name, more) => {
    const getUserMedia = async () => { throw new DOMException('Could not start video source', name); };
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices: { getUserMedia } } });
    return cameraProblem(await createCamera({}).start().catch((e) => e), { again, ...more });
  };
  const taken = `The camera could not start. Another app, such as a video call, may be using it. Close that app, then ${again}.`;
  assert.equal(await said('NotReadableError'), taken);
  assert.equal(await said('AbortError'), taken);
  assert.equal(await said('NotFoundError', { without: 'Use a photo.' }), `No camera was found. Connect one, then ${again}. Use a photo.`);
  assert.match(await said('NotAllowedError'), /^The camera is not allowed\. Click .* then press “Carry on with this part” again\./);
  assert.equal(await said('NotAllowedError', { refused: 'Allow it.' }), 'Allow it.');
  assert.equal(await said('OverconstrainedError'), '');
  for (const name of ['AbortError', 'NotFoundError']) assert.equal(cameraProblem(new DOMException('The disk is full', name), { again }), '');
});
