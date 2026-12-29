// Going closer to one step or piece by voice: only the view changes.
import assert from 'node:assert/strict';
import { bench, dimsAre, idle, openPage, test, until, wait } from './page.js';

openPage();

const size = (value, label) => ({ value, unit: 'mm', label, source: 'said' });
const block = (id, w, h, depth, more) => ({ id, type: 'extrude', depth, shape: { kind: 'rect', w, h }, ...more });
const part = {
  name: 'Case',
  named: true,
  params: { width: size(60, 'Box width'), slot_w: size(8, 'Slot width') },
  features: [
    block('box', 'width', 40, 20),
    block('cover', 60, 40, 4, { group: 'lid', at: [0, 0, 20] }),
    block('slot', 'slot_w', 4, 30, { group: 'lid', op: 'cut', both: true, at: [20, 10, 22] }), // reaches far past the lid
  ],
};
async function type(words) {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
}
// Which way it looks, and where a box from `low` to `high` is in the pane: how far off the middle it is and how much of it it fills.
async function look(low, high) {
  await wait(900); // longer than the engine and a turn take
  return bench.page.evaluate(async ([low, high]) => {
    const { Vector3 } = await import('/vendor/three.js');
    const { eye } = window;
    const all = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => new Vector3(...[0, 1, 2].map((k) => ((i >> k) & 1 ? high : low)[k])).project(eye));
    const ends = ['x', 'y'].map((k) => [Math.min(...all.map((p) => p[k])), Math.max(...all.map((p) => p[k]))]);
    return { way: eye.getWorldDirection(new Vector3()).toArray(), off: Math.max(...ends.map(([a, b]) => Math.abs(a + b) / 2)), fills: Math.max(...ends.map(([a, b]) => (b - a) / 2)) };
  }, [low, high]);
}
let undoable; // opening the part over the example can itself be undone
const undoIs = () => bench.page.locator('#undo').evaluate((el) => [el.disabled, el.title, el.textContent]);
const SLOT = [[16, 8, 20], [24, 12, 24]];
const LID = [[-30, -20, 20], [30, 20, 24]];
const WHOLE = [[-30, -20, 0], [30, 20, 24]];
const same = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-3);
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.02, `${a} is not ${b}`);

test('"zoom in on the slot" goes closer to it and marks it, and "zoom to fit" shows everything again', async () => {
  const { page } = bench;
  await page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await dimsAre('60 mm', '40 mm', '24 mm');
  await page.evaluate(async () => {
    const { Vector3 } = await import('/vendor/three.js');
    const { project } = Vector3.prototype;
    Vector3.prototype.project = function (camera) {
      window.eye = camera;
      return project.call(this, camera);
    };
  });
  undoable = await undoIs();
  await type('zoom out a bit');
  await type('zoom to fit');
  const before = await look(...SLOT);
  assert.ok(before.fills < 0.25 && before.off > 0.1);

  await type('zoom in on the slot');
  await until(() => [...document.querySelectorAll('#sizes .picked label')].map((l) => l.textContent).join() === 'Slot length,Slot depth,Slot width');
  const close = await look(...SLOT);
  near(close.fills, 0.5);
  near(close.off, 0);
  assert.ok(same(close.way, before.way), 'the direction stays');

  await type('zoom to fit');
  const whole = await look(...WHOLE);
  near(whole.fills, 0.7);
  near(whole.off, 0);

  await type('show me the back');
  const back = await look(...WHOLE);
  assert.ok(same(back.way, [0, -1, 0]), `${back.way} is the back`);
  await type('where is the lid');
  const lid = await look(...LID);
  near(lid.off, 0);
  assert.ok(same(lid.way, back.way), 'the direction stays');
});

test('none of it asks Claude or changes what can be undone, and a name that fits nothing goes to Claude', async () => {
  await wait(1500); // longer than it waits before asking about words
  await idle();
  assert.equal(bench.asked.length, 0);
  assert.deepEqual(await undoIs(), undoable);
  await type('zoom in on the handle');
  for (let i = 0; i < 50 && !bench.asked.length; i++) await wait(100);
  assert.match(bench.asked[0].prompt, /zoom in on the handle/);
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
