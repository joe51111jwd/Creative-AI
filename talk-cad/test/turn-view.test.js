// Turning the 3D view on from where it is by voice: only the view changes.
import assert from 'node:assert/strict';
import { bench, dimsAre, idle, openPage, test, until, wait } from './page.js';

openPage();

const block = (id, w, h, depth, more) => ({ id, type: 'extrude', depth, shape: { kind: 'rect', w, h }, ...more });
const part = {
  name: 'Winder',
  named: true,
  params: { thick: { value: 5, unit: 'mm', label: 'Base thickness', source: 'said' } },
  features: [block('base', 40, 20, 'thick'), block('arm', 30, 10, 4, { group: 'crank', at: [-5, 0, 5] })],
  joints: [{ id: 'crank_hinge', group: 'crank', type: 'hinge', axis: '-Y', at: [-20, 0, 5], min: 0, max: 360, now: 0 }],
};
async function type(words) {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
}
// Where the size labels stand once a turn is over. They tell from where the model is seen.
const places = () => bench.page.locator('.dim').evaluateAll((all) => all.map((el) => (el.hidden ? null : (({ left, top, width }) => [left + width / 2, top])(el.getBoundingClientRect()))));
async function settled() {
  await wait(700); // longer than a turn takes
  return places();
}
const near = (a, b) => a.every((p, i) => (p && b[i] ? Math.hypot(p[0] - b[i][0], p[1] - b[i][1]) < 2 : p === b[i]));
// Which side is on screen, whatever the zoom: one size is seen end on, and the others stand left, right or in the middle.
async function side() {
  const middle = await bench.page.locator('#pane').evaluate((el) => (({ left, width }) => left + width / 2)(el.getBoundingClientRect()));
  return (await settled()).map((p) => (p ? (Math.abs(p[0] - middle) < 2 ? 'middle' : p[0] < middle ? 'left' : 'right') : 'end on')).join();
}
const press = (name) => bench.page.locator('#angles').getByRole('button', { name, exact: true }).click();
const sizes = () => bench.page.locator('.dim').allTextContents();
const crank = () => bench.page.locator('#joints input[type=range]').inputValue();

test('a part with a crank is opened', async () => {
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await dimsAre('40 mm', '20 mm', '9 mm');
});

test('each sentence turns the view the way the front is to go, and the part and its undo steps stay', async () => {
  const before = [await sizes(), await crank(), await bench.page.locator('#undo').isDisabled()];
  const seen = {};
  for (const name of ['Front', 'Side', 'Back', 'Left', 'Top']) {
    await press(name);
    seen[name] = await side();
  }
  assert.equal(new Set(Object.values(seen)).size, 5);
  for (const [words, name] of [['rotate it 90 degrees', 'Left'], ['turn it left 90 degrees', 'Side'], ['spin it around', 'Back'], ['tilt it down 120 degrees', 'Top']]) {
    await press('Front');
    await settled();
    await type(words);
    assert.equal(await side(), seen[name], `${words} shows the ${name} view`);
  }
  await press('Front');
  const front = await settled();
  await type('turn it a bit to the right');
  const bit = await settled();
  assert.ok(!near(bit, front));
  await type('turn it right 30 degrees');
  const three = await settled();
  await press('Front');
  await settled();
  await type('rotate right');
  assert.ok(near(await settled(), three), 'without an angle it is 45 degrees');
  assert.deepEqual([await sizes(), await crank(), await bench.page.locator('#undo').isDisabled()], before);
  await wait(1500); // longer than it waits before asking about words
  await idle();
  assert.equal(bench.asked.length, 0);
});

test('"flip it over" shows the bottom, and the top the next time, without a request to Claude', async () => {
  const seen = {};
  for (const name of ['Bottom', 'Top', 'Front']) {
    await press(name);
    seen[name] = await side();
  }
  assert.notEqual(seen.Bottom, seen.Top);
  for (const [words, name] of [['flip it over', 'Bottom'], ['flip it over', 'Top'], ['turn it upside down', 'Bottom']]) {
    await type(words);
    assert.equal(await side(), seen[name], `${words} shows the ${name} view`);
  }
  await wait(1500); // longer than it waits before asking about words
  await idle();
  assert.equal(bench.asked.length, 0);
});

test('"zoom to fit" shows the whole model again from the same direction, and so does "center it" right after a zoom', async () => {
  await bench.page.evaluate(async () => {
    const { Vector3 } = await import('/vendor/three.js');
    const { project } = Vector3.prototype;
    Vector3.prototype.project = function (camera) {
      window.eye = camera;
      return project.call(this, camera);
    };
  });
  // Which way it looks, and how far from the middle the outermost corner of the model is: 1 is the edge of the pane.
  const look = async () => {
    await settled();
    return bench.page.evaluate(async () => {
      const { Vector3 } = await import('/vendor/three.js');
      const { eye } = window;
      const corners = [-20, 20].flatMap((x) => [-10, 10].flatMap((y) => [0, 9].map((z) => new Vector3(x, y, z).project(eye))));
      return { way: eye.getWorldDirection(new Vector3()).toArray(), reach: Math.max(...corners.flatMap(({ x, y }) => [Math.abs(x), Math.abs(y)])) };
    });
  };
  await press('Front');
  await settled();
  await type('turn it right 30 degrees');
  await look();
  const { way } = await look();
  for (const words of ['zoom to fit', 'center it']) {
    await type('zoom in more');
    await type('zoom in more');
    const close = await look();
    assert.ok(close.reach > 1, `zoomed in, the model reaches past the pane: ${close.reach}`);
    await type(words);
    const whole = await look();
    assert.ok(whole.reach < 1 && whole.reach > 0.5, `${words}: the whole model is in view: ${whole.reach}`);
    assert.ok(whole.way.every((v, i) => Math.abs(v - way[i]) < 1e-3), `${words}: ${whole.way} is not ${way}`);
  }
  await wait(1500); // longer than it waits before asking about words
  await idle();
  assert.equal(bench.asked.length, 0);
});

test('"turn the crank 90 degrees" still turns the crank', async () => {
  await type('turn the crank 90 degrees');
  await until(() => !document.querySelector('#undo').disabled);
  assert.equal(await crank(), '90');
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
