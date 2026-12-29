// Files are made in a CAD worker of their own, so the model keeps moving meanwhile.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bench, dimsAre, openPage, test, text, until, wait } from './page.js';

openPage();
const CLOSED = ['40 mm', '20 mm', '9 mm'];
const OPEN = ['44 mm', '20 mm', '35 mm'];
const part = {
  name: 'Box',
  params: {},
  features: [
    { id: 'base', type: 'extrude', depth: 5, shape: { kind: 'rect', w: 40, h: 20 } },
    { id: 'top', type: 'extrude', depth: 4, shape: { kind: 'rect', w: 30, h: 10 }, group: 'arm', at: [-5, 0, 5] },
  ],
  joints: [{ id: 'top_lid', group: 'arm', axis: '-Y', at: [-20, 0, 5], min: 0, max: 90, now: 0 }],
};
const WORKER = '**/src/worker.js';
const workers = () => bench.page.workers().length;
const turn = async (key) => {
  await bench.page.getByLabel('top lid', { exact: true }).focus();
  await bench.page.keyboard.press(key);
};
async function save(format) {
  await bench.page.locator('#save').evaluate((d) => (d.open = true));
  await bench.page.click(`[data-save=${format}]`);
}
const saidSaved = (want) => until((t) => document.querySelector('#save-result').textContent === t, want)
  .catch(async () => assert.equal(await text('#save-result'), want));

test('loading the page starts one CAD worker', async () => {
  // Every export takes 3 seconds longer, as that of a big part does.
  await bench.page.route(WORKER, async (route) => {
    const code = readFileSync('src/worker.js', 'utf8');
    const slow = code.replace("type === 'export') {", '$& for (const end = Date.now() + 3000; Date.now() < end; );');
    assert.notEqual(slow, code);
    await route.fulfill({ contentType: 'text/javascript', body: slow });
  });
  await bench.page.reload();
  await dimsAre('60 mm', '40 mm', '35 mm');
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await dimsAre(...CLOSED);
  assert.equal(workers(), 1);
});

test('the hinge slider moves the model while a file is made', async () => {
  const saved = bench.page.waitForEvent('download');
  await save('step');
  await turn('End');
  await dimsAre(...OPEN);
  assert.equal(await text('#save-result'), 'Preparing the file', 'the model moved before the file was done');
  assert.equal(await text('#engine'), '');
  assert.match(readFileSync(await (await saved).path(), 'utf8'), /^ISO-10303-21/);
  assert.equal(workers(), 2);
});

test('the next file uses the same worker, which ends when it is no longer needed', async () => {
  const saved = bench.page.waitForEvent('download');
  await save('stl');
  const data = readFileSync(await (await saved).path());
  assert.equal(data.length, 84 + 50 * data.readUInt32LE(80));
  assert.equal(workers(), 2);
  for (let i = 0; i < 150 && workers() > 1; i++) await wait(100);
  assert.equal(workers(), 1);
});

test('when that worker cannot start, saving says so and the model still moves', async () => {
  await bench.page.unroute(WORKER);
  await bench.page.route(WORKER, (route) => route.abort());
  await save('step');
  await until(() => /^Could not save: .*CAD engine/.test(document.querySelector('#save-result').textContent));
  await turn('Home');
  await dimsAre(...CLOSED);
  assert.equal(await text('#engine'), '');
});

test('the next try starts afresh', async () => {
  await bench.page.unroute(WORKER);
  const saved = bench.page.waitForEvent('download');
  await save('step');
  assert.match(readFileSync(await (await saved).path(), 'utf8'), /^ISO-10303-21/);
  await saidSaved('Saved box.step.');
});

const pieces = () => bench.page.locator('[data-save=pieces]');

test('the pieces can be saved apart when there are two', async () => {
  await bench.page.locator('#save').evaluate((d) => (d.open = true));
  assert.ok(await pieces().isVisible());
  const saved = bench.page.waitForEvent('download');
  await save('pieces');
  const file = await saved;
  assert.equal(file.suggestedFilename(), 'box-pieces.stl');
  const data = readFileSync(await file.path());
  assert.equal(data.length, 84 + 50 * data.readUInt32LE(80));
  await saidSaved('Saved box-pieces.stl.');
});

const fillet = (id, more) => ({ id, type: 'fillet', r: 500, ...more });
async function openWith(...steps) {
  const project = { part: { ...part, features: [...part.features, ...steps] } };
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) });
  await until((n) => document.querySelectorAll('#steps em').length === n, steps.filter((f) => !f.off).length);
}

test('a step that could not be built is named when a STEP file is saved, but not for the project', async () => {
  await openWith(fillet('rim', { label: 'The rounded rim' }), fillet('hidden', { off: true }));
  await save('step');
  await saidSaved('Saved box.step without the rounded rim, which could not be built.');
  await save('pieces');
  await saidSaved('Saved box-pieces.stl without the rounded rim, which could not be built.');
  await save('json');
  await saidSaved('Saved box.json.');
});

test('at most three missing steps are named', async () => {
  await openWith(...['one', 'two', 'three', 'four', 'five'].map((id) => fillet(id)));
  await save('stl');
  await saidSaved('Saved box.stl without the one, the two, the three and 2 more, which could not be built.');
});

test('a part of one piece cannot be saved with its pieces apart', async () => {
  const project = { part: { ...part, features: part.features.slice(0, 1), joints: [] } };
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) });
  await dimsAre('40 mm', '20 mm', '5 mm');
  await bench.page.locator('#save').evaluate((d) => (d.open = true));
  assert.ok(await bench.page.locator('[data-save=stl]').isVisible());
  assert.equal(await pieces().isVisible(), false);
});
