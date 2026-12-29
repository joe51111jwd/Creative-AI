// A case with a hinged lid and two loose pieces, handled the way a person does: opening,
// lifting out, turning, taking apart, putting back and closing, one after the other in one session.
import assert from 'node:assert/strict';
import { bench, dimsAre, idle, openPage, speak, test, until, wait } from './page.js';

openPage();

const block = (id, w, h, depth, more) => ({ feature: { id, type: 'extrude', depth, shape: { kind: 'rect', w, h }, ...more } });
const CASE = [
  { param: 'long', value: 80, source: 'said' },
  block('shell', 'long', 50, 30), block('space', 74, 44, 27, { op: 'cut', at: [0, 0, 3] }),
  block('cover', 'long', 50, 4, { group: 'lid', at: [0, 0, 30] }),
  block('tray', 30, 36, 22, { group: 'tray', at: [-18, 0, 3] }), block('key', 24, 30, 20, { group: 'key', at: [20, 0, 3] }),
  { joint: { id: 'lid_hinge', group: 'lid', axis: '-X', at: [0, 25, 30], min: 0, max: 90, now: 0 } },
];
const CLOSED = ['80 mm', '50 mm', '34 mm'];
const OPEN = ['80 mm', '54 mm', '80 mm'];
const TRAY = [-18, 0, 25]; // the middle of its top
const KEY = [20, 0, 23];

const button = () => bench.page.locator('#put-back');
const lidIs = (angle) => until((want) => document.querySelector('#joints [type=range]').value === want, String(angle));
const wordsSent = () => bench.asked.filter((a) => /^NEW words:/m.test(a.prompt)).length;
const near = (a, b, by, what) => a.forEach((v, k) => assert.ok(Math.abs(v - b[k]) < by, `${what}: ${a} is not ${b}`));
const plus = (a, b) => a.map((v, k) => v + b[k]);

// Where the eye is and, unless the model is in one, each piece: how far it is from its place, how far it is turned and the box around it.
const look = () => bench.page.evaluate(() => ({
  eye: [...window.eye.matrixWorld.elements, window.eye.zoom],
  pieces: Object.fromEntries(window.stage.children.filter((o) => o.isGroup && o.name && o.visible).map((o) => {
    const { geometry } = o.children[0];
    const box = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    const v = o.position.clone();
    for (let i = geometry.drawRange.start; i < geometry.drawRange.start + geometry.drawRange.count; i++) {
      v.fromBufferAttribute(geometry.attributes.position, geometry.index.getX(i)).applyMatrix4(o.matrixWorld).toArray().forEach((x, k) => {
        box[0][k] = Math.min(box[0][k], x);
        box[1][k] = Math.max(box[1][k], x);
      });
    }
    return [o.name, { at: o.position.toArray(), turned: 2 * Math.acos(Math.min(1, Math.abs(o.quaternion.w))), box }];
  })),
}));
// The same once nothing moves any more.
async function rest() {
  for (let last = await look(), i = 0; i < 40; i++) {
    await wait(200);
    const now = await look();
    if (JSON.stringify(now) === JSON.stringify(last)) return now;
    last = now;
  }
  throw new Error('the view never came to rest');
}
const middle = ({ box: [a, b] }) => a.map((v, k) => (v + b[k]) / 2);
const inPlace = (piece, name) => near([...piece.at, piece.turned], [0, 0, 0, 0], 1e-3, name);

// The place on the screen where a point of the model is seen.
async function spot(point) {
  const { x, y, width, height } = await bench.page.locator('#view').boundingBox();
  const [px, py] = await bench.page.evaluate((p) => window.stage.position.clone().fromArray(p).project(window.eye).toArray(), point);
  return [x + ((px + 1) / 2) * width, y + ((1 - py) / 2) * height];
}
async function drag([x, y], [toX, toY], key) {
  if (key) await bench.page.keyboard.down(key);
  await bench.page.mouse.move(x, y);
  await bench.page.mouse.down();
  await bench.page.mouse.move(toX, toY, { steps: 8 });
  await bench.page.mouse.up();
  if (key) await bench.page.keyboard.up(key);
}

const stored = () => bench.page.evaluate(() => ({ part: JSON.parse(localStorage.getItem('talk-cad')).part, undo: localStorage.getItem('talk-cad-undo') }));
const drawing = ({ part: { params, features, joints } }) => ({ params, features, joints: joints.map(({ now, ...joint }) => joint) });
let built; // the sizes, steps and joints as they were made

// What holds after every step: the part is as it was made, and a drag beside it turns the view and nothing else.
async function stillFine() {
  const [before, saved] = [await rest(), await stored()];
  assert.deepEqual(drawing(saved), built);
  const { x, y, height } = await bench.page.locator('#view').boundingBox();
  await drag([x + 20, y + height - 20], [x + 80, y + height - 30]);
  const after = await rest();
  assert.notDeepEqual(after.eye, before.eye, 'the view turned');
  assert.deepEqual(after.pieces, before.pieces);
  assert.deepEqual(await stored(), saved);
  await bench.page.click('[data-view=iso]');
  await rest();
  assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []);
}

test('the case is built', async () => {
  // The scene and the camera of the page's own view, caught when something is next added to it.
  await bench.page.evaluate(async () => {
    const { Scene } = await import('/vendor/three.js');
    const proto = Object.getPrototypeOf(Scene.prototype);
    const { add } = proto;
    proto.add = function (...list) {
      if (this.isScene && this.environment) {
        window.stage = this;
        this.onBeforeRender = (renderer, scene, camera) => (window.eye = camera);
      }
      return add.apply(this, list);
    };
  });
  // The stand-in microphone is silent. The warning about that makes the view smaller, at times in the middle of a drag.
  await bench.page.addStyleTag({ content: '.bar-rec .unheard { display: none !important }' });
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  bench.answers = [[{ say: 'A case.' }, ...CASE]];
  await speak('It is a case with a lid and two loose pieces.');
  await dimsAre(...CLOSED);
  await idle();
  await until(() => window.eye);
  await rest();
  built = drawing(await stored());
  assert.equal(built.features.length, 5);
  await stillFine();
});

test('the lid is dragged open', async () => {
  // Its front edge is pulled to where that is a little past the end of the hinge.
  const [out, up, a] = [45, 4, (100 * Math.PI) / 180];
  await drag(await spot([0, 25 - out, 30 + up]), await spot([0, 25 - out * Math.cos(a) + up * Math.sin(a), 30 + out * Math.sin(a) + up * Math.cos(a)]));
  await lidIs(90);
  await dimsAre(...OPEN);
  assert.deepEqual((await rest()).pieces, {}, 'nothing was lifted out');
  await stillFine();
});

test('a piece is lifted out and turned, and the others stay', async () => {
  const before = await stored();
  const from = await spot(TRAY);
  const to = plus(from, [220, 40]);
  await drag(from, to);
  await button().waitFor();
  const lifted = (await rest()).pieces;
  near(await spot(plus(TRAY, lifted.tray.at)), to, 1, 'the piece is under the pointer');
  assert.equal(lifted.tray.turned, 0);
  await drag(to, plus(to, [60, 0]), 'Shift');
  const { pieces } = await rest();
  near([pieces.tray.turned], [0.6], 0.02, 'turned');
  near(middle(pieces.tray), middle(lifted.tray), 0.1, 'it turned about its own middle');
  for (const name of ['fixed', 'lid', 'key']) inPlace(pieces[name], name);
  near(pieces.lid.box.flat(), [-40, 25, 30, 40, 29, 80], 0.1, 'the lid is open');
  assert.deepEqual(await stored(), before);
  await stillFine();
});

test('everything is taken apart, also the piece that was out, and put together', async () => {
  const before = await stored();
  await bench.page.click('#apart');
  const { pieces } = await rest();
  assert.deepEqual(Object.keys(pieces).sort(), ['fixed', 'key', 'lid', 'tray']);
  const all = Object.entries(pieces);
  all.forEach(([a, { box: p }], i) => all.slice(i + 1).forEach(([b, { box: q }]) => {
    assert.ok([0, 1, 2].some((k) => p[1][k] < q[0][k] || q[1][k] < p[0][k]), `${a} and ${b} overlap`);
  }));
  if (process.env.SHOTS) await bench.page.screenshot({ path: `${process.env.SHOTS}/case-apart.png` });
  await stillFine();
  await bench.page.click('#apart');
  assert.deepEqual((await rest()).pieces, {});
  assert.equal(await button().isVisible(), false);
  await dimsAre(...OPEN);
  assert.deepEqual(await stored(), before);
  await stillFine();
});

test('"put it back" returns a piece that is lifted out again', async () => {
  const [before, sent] = [await stored(), wordsSent()];
  const from = await spot(KEY);
  await drag(from, plus(from, [0, -120]));
  await button().waitFor();
  const { pieces } = await rest();
  near(await spot(plus(KEY, pieces.key.at)), plus(from, [0, -120]), 1, 'the piece is under the pointer');
  for (const name of ['fixed', 'lid', 'tray']) inPlace(pieces[name], name);
  await speak('Put it back');
  await button().waitFor({ state: 'hidden' });
  assert.deepEqual((await rest()).pieces, {});
  await dimsAre(...OPEN);
  assert.deepEqual(await stored(), before);
  assert.equal(wordsSent(), sent, 'it did not go to Claude');
  await stillFine();
});

test('the lid is closed, and undo opens it and then closes it again', async () => {
  await speak('Close the lid');
  await lidIs(0);
  await dimsAre(...CLOSED);
  await stillFine();
  await bench.page.click('#undo');
  await lidIs(90);
  await dimsAre(...OPEN);
  await stillFine();
  await bench.page.click('#undo'); // the whole drag is one step
  await lidIs(0);
  await dimsAre(...CLOSED);
  assert.deepEqual((await rest()).pieces, {});
  await stillFine();
});
