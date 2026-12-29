// The last part shows at once when it is opened again, as it was last built, until the engine has built it anew.
import assert from 'node:assert/strict';
import { bench, dimsAre, gate, openPage, size, test, text, until, wait } from './page.js';

openPage();

const WASM = '**/opencascade.wasm';
const NOTE = 'This is your last model. The exact one is still being prepared.';
const box = (id, x, w) => ({ id, type: 'extrude', depth: 10, at: [x, 0, 0], group: id, shape: { kind: 'rect', w, h: 20 } });
const part = {
  name: 'Shelf',
  params: { w: { value: 55, unit: 'mm', source: 'said', label: 'Width' } },
  features: [box('plate', 0, 'w'), box('foot', 60, 20), { id: 'bore', type: 'hole', d: 6, at: [0, 0, 0], group: 'plate' }, { id: 'rim', type: 'fillet', r: 400, group: 'foot' }],
};
const SIZES = ['97.5 mm', '20 mm', '10 mm'];
const kept = () => bench.page.evaluate(() => new Promise((ok) => {
  const request = indexedDB.open('talk-cad-mesh', 1);
  request.onsuccess = () => {
    const base = request.result;
    base.transaction('meshes').objectStore('meshes').getAll().onsuccess = ({ target }) => {
      base.close();
      ok(target.result.map(({ shape }) => JSON.parse(shape)[1].w?.value));
    };
  };
}));
async function keptIs(width) {
  for (let i = 0; i < 100 && String(await kept()) !== String(width); i++) await wait(100);
  assert.deepEqual(await kept(), [width]);
}
// The engine cannot load, and so not build either, until the test opens the gate.
async function hold() {
  const { opened, open } = gate();
  const context = bench.page.context();
  await context.unroute(WASM);
  await context.route(WASM, async (route) => {
    await opened;
    await route.continue();
  });
  return open;
}
const built = () => until(() => !document.querySelector('#engine').textContent);
const drawn = () => bench.page.evaluate(() => [...document.querySelectorAll('.dim')].some((d) => d.textContent));
const places = () => bench.page.evaluate(() => new Promise((ok) => {
  requestAnimationFrame(() => requestAnimationFrame(() => ok([...document.querySelectorAll('.dim')].map((d) => d.style.transform))));
}));

test('the mesh is written once the model has rested, and not that of the example', async () => {
  const { page } = bench;
  await until(() => document.querySelector('.dim').textContent);
  await wait(3500);
  assert.deepEqual(await kept(), []);
  await page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await dimsAre(...SIZES);
  assert.deepEqual(await kept(), [], 'not at once');
  await keptIs(55);
});

test('after a reload the model shows before the engine has built it, and the built one leaves the view as it is', async () => {
  const { page } = bench;
  const open = await hold();
  await page.reload();
  await dimsAre(...SIZES);
  assert.equal(await text('#engine'), NOTE);
  await page.focus('#view');
  await page.keyboard.press('ArrowLeft');
  await wait(700);
  const before = await places();
  open();
  await built();
  assert.deepEqual(await places(), before);
  await dimsAre(...SIZES);
});

test('a file waits for the built model, and tells what could not be built', async () => {
  const { page } = bench;
  const open = await hold();
  await page.reload();
  await dimsAre(...SIZES);
  await page.locator('#save').evaluate((d) => (d.open = true));
  const saved = page.waitForEvent('download');
  await page.click('[data-save=stl]');
  await wait(500);
  assert.equal(await text('#save-result'), 'Preparing the file');
  open();
  await saved;
  await until(() => /^Saved shelf\.stl without .*could not be built/.test(document.querySelector('#save-result').textContent));
  await page.locator('#save').evaluate((d) => (d.open = false));
});

test('going on in a new tab shows it too, and the empty page asked for before does not wipe it', async () => {
  const first = bench.page;
  const open = await hold();
  const page = (bench.page = await first.context().newPage());
  await page.goto(first.url());
  await page.click('#go-on');
  await dimsAre(...SIZES);
  await page.evaluate(() => {
    window.blank = 0;
    new MutationObserver(() => (window.blank += !document.querySelector('.dim').textContent)).observe(document.querySelector('#dims'), { subtree: true, childList: true, characterData: true });
  });
  open();
  await built();
  await dimsAre(...SIZES);
  assert.equal(await page.evaluate(() => window.blank), 0);
  await page.close();
  bench.page = first;
});

test('after a changed size the old mesh is never shown', async () => {
  const { page } = bench;
  await size('Width').fill('75');
  await size('Width').press('Enter');
  await dimsAre('107.5 mm', '20 mm', '10 mm');
  assert.deepEqual(await kept(), [55], 'the new one is not written yet');
  const open = await hold();
  await page.reload();
  await wait(1500);
  assert.equal(await drawn(), false);
  assert.notEqual(await text('#engine'), NOTE);
  open();
  await dimsAre('107.5 mm', '20 mm', '10 mm');
  await keptIs(75);
});

test('without that storage the page works as before', async () => {
  const { page } = bench;
  await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('no', 'SecurityError'); } }));
  const open = await hold();
  await page.reload();
  await wait(1000);
  assert.equal(await drawn(), false);
  open();
  await dimsAre('107.5 mm', '20 mm', '10 mm');
  await wait(3500);
  assert.equal(await page.locator('#problem').isVisible(), false);
  assert.deepEqual(bench.errors, []);
});
