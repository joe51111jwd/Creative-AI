// Files are made in a CAD worker of their own, so the model keeps moving meanwhile.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bench, dimsAre, openPage, roomFor, test, text, until, wait } from './page.js';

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
  await bench.page.click(`[data-save="${format}"]`);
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

const press = (key) => bench.page.keyboard.press(key);
const openMenu = () => bench.page.click('#save summary');
const problemShown = () => bench.page.locator('#problem').isVisible();

test('with the menu open, only the menu says that a file is saved', async () => {
  await bench.page.evaluate(() => (document.querySelector('#said').textContent = 'As before'));
  await save('stl');
  await saidSaved(`Saved box.stl.${roomFor(40, 20, 9)}`);
  assert.equal(await bench.page.locator('#save-result').isVisible(), true);
  assert.equal(await text('#said'), 'As before');
  assert.equal(await problemShown(), false);
});

test('an old result is gone when the menu is opened again', async () => {
  await press('Escape');
  await openMenu();
  assert.equal(await bench.page.locator('[data-save=stl]').isVisible(), true);
  assert.equal(await bench.page.locator('#save-result').isVisible(), false);
});

// Holds the next file at the last step, until the test lets it be saved or fail.
const holdFile = () => bench.page.evaluate(() => {
  window.claude = { use: () => new Promise((ok, fail) => {
    const done = (end) => {
      delete window.claude;
      end();
    };
    window.letSave = () => done(() => ok({ save: async () => {} }));
    window.letFail = (code) => done(() => fail(Object.assign(new Error('the disk is full'), { code })));
  }) };
});
async function saveClosed(end, code) {
  await holdFile();
  await save('stl');
  await until(() => window.letSave);
  await press('Escape');
  await openMenu();
  assert.equal(await text('#save-result'), 'Preparing the file', 'the progress is still there in the menu');
  await press('Escape');
  await bench.page.evaluate(([name, c]) => {
    window[name](c);
    delete window.letSave;
  }, [end, code]);
}

test('with the menu closed, the page says that a file is saved', async () => {
  await saveClosed('letSave');
  await until((t) => document.querySelector('#said').textContent === t, `Saved box.stl.${roomFor(40, 20, 9)}`);
  assert.equal(await problemShown(), false);
  await openMenu();
  assert.equal(await bench.page.locator('#save-result').isVisible(), false);
});

test('a file that the person declined to save is not mentioned on the page', async () => {
  await bench.page.evaluate(() => (document.querySelector('#said').textContent = 'As before'));
  await saveClosed('letFail', 'declined');
  await saidSaved('Not saved.');
  assert.equal(await text('#said'), 'As before');
  assert.equal(await problemShown(), false);
});

test('with the menu closed, the page says that a file could not be saved', async () => {
  await saveClosed('letFail');
  await until(() => /^Could not save: the disk is full\.$/.test(document.querySelector('#problem').firstElementChild.textContent));
  assert.equal(await problemShown(), true);
  assert.equal(await text('#said'), 'As before');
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
  await saidSaved(`Saved box-pieces.stl.${roomFor(40, 35, 5)}`);
});

test('the 3MF button saves a file for a printer, in which each piece has its name', async () => {
  const saved = bench.page.waitForEvent('download');
  await save('3mf');
  const file = await saved;
  assert.equal(file.suggestedFilename(), 'box.3mf');
  const data = readFileSync(await file.path(), 'latin1');
  assert.match(data, /^PK/);
  assert.match(data, /<object [^>]*name="arm"/);
  await saidSaved('Saved box.3mf.');
});

const fillet = (id, more) => ({ id, type: 'fillet', r: 500, ...more });
async function openWith(...steps) {
  const project = { part: { ...part, features: [...part.features, ...steps] } };
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) });
  await until((n) => document.querySelectorAll('#steps em').length === n, steps.filter((f) => f.type === 'fillet' && !f.off).length);
}

test('a step that could not be built is named when a STEP file is saved, but not for the project', async () => {
  await openWith(fillet('rim', { label: 'The rounded rim' }));
  await save('step');
  await saidSaved('Saved box.step without the rounded rim, which could not be built.');
  await save('pieces');
  await saidSaved(`Saved box-pieces.stl without the rounded rim, which could not be built.${roomFor(40, 35, 5)}`);
  await save('json');
  await saidSaved('Saved box.json.');
});

test('at most three missing steps are named', async () => {
  await openWith(...['one', 'two', 'three', 'four', 'five'].map((id) => fillet(id)));
  await save('stl');
  await saidSaved(`Saved box.stl without the one, the two, the three and 2 more, which could not be built.${roomFor(40, 20, 9)}`);
});

const block = (id, more) => ({ id, type: 'extrude', depth: 3, shape: { kind: 'rect', w: 8, h: 8 }, at: [0, 0, 9], ...more });
async function hide(id) {
  await bench.page.locator('#save').evaluate((d) => (d.open = false)); // it may cover the steps
  await bench.page.locator('#steps-box').evaluate((d) => (d.open = true));
  await bench.page.locator(`#steps li[data-step=${id}]`).getByRole('button', { name: 'Hide', exact: true }).click();
  await until((step) => document.querySelector(`#steps li[data-step=${step}]`).classList.contains('off'), id);
}

test('a step hidden with its button is named, and a group that is all hidden is named once', async () => {
  await openWith(block('lid', { label: 'The lid' }), block('knob', { group: 'arm' }));
  await hide('lid');
  await save('stl');
  await saidSaved(`Saved box.stl without the lid, which is hidden.${roomFor(40, 20, 12)}`);
  await hide('top');
  await save('step');
  await saidSaved('Saved box.step without the top and the lid, which are hidden.');
  await hide('knob');
  await save('glb');
  await saidSaved('Saved box.glb without the arm and the lid, which are hidden.');
  await save('json');
  await saidSaved('Saved box.json.');
});

test('failed and hidden steps are both named, at most three of each', async () => {
  await openWith(fillet('rim'), block('lid', { off: true }));
  await save('stl');
  await saidSaved(`Saved box.stl without the rim, which could not be built, and the lid, which is hidden.${roomFor(40, 20, 9)}`);
  await openWith(...['one', 'two', 'three', 'four', 'five'].map((id) => block(id, { off: true })));
  await save('stl');
  await saidSaved(`Saved box.stl without the one, the two, the three and 2 more, which are hidden.${roomFor(40, 20, 9)}`);
});

test('with everything hidden no file is made, from the menu or by voice', async () => {
  const ALL_HIDDEN = 'Everything is hidden, so there is nothing to save. Say "show everything" first.';
  await openWith();
  await until(() => document.querySelectorAll('#steps li').length === 2);
  await hide('base');
  await hide('top');
  const files = [];
  const keep = (file) => files.push(file.suggestedFilename());
  bench.page.on('download', keep);
  await save('stl');
  await saidSaved(ALL_HIDDEN);
  for (const words of ['save it as STL', 'save the animation']) {
    await bench.page.evaluate(() => (document.querySelector('#said').textContent = ''));
    await bench.page.fill('#words', words);
    await bench.page.press('#words', 'Enter');
    await until((want) => document.querySelector('#said').textContent === want, ALL_HIDDEN);
  }
  await bench.page.locator('#save').evaluate((d) => (d.open = true));
  const saved = bench.page.waitForEvent('download');
  await save('json');
  await saved;
  await saidSaved('Saved box.json.');
  assert.deepEqual(files, ['box.json']);
  bench.page.off('download', keep);
});

test('a part of one piece cannot be saved with its pieces apart', async () => {
  const project = { part: { ...part, features: part.features.slice(0, 1), joints: [] } };
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) });
  await dimsAre('40 mm', '20 mm', '5 mm');
  await bench.page.locator('#save').evaluate((d) => (d.open = true));
  assert.ok(await bench.page.locator('[data-save=stl]').isVisible());
  assert.equal(await pieces().isVisible(), false);
});

test('a file for printing leaves out what is bought and says what to buy', async () => {
  const servo = { id: 'servo', type: 'bought', group: 'servo', part: 'servo standard', at: [0, 0, 0] };
  const bracket = { id: 'bracket', type: 'extrude', at: [0, 0, -30], depth: 26, shape: { kind: 'rect', w: 120, h: 60 } };
  const project = { part: { name: 'Mount', params: {}, features: [bracket, { ...servo, id: 'window', group: undefined, op: 'cut', gap: 0.3 }, servo] } };
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) });
  await dimsAre('120 mm', '60 mm', '42.9 mm');
  await bench.page.locator('#save').evaluate((d) => (d.open = true));
  await save('stl');
  await saidSaved(`Saved mount.stl.${roomFor(120, 60, 26)} Left out, to buy: 1 standard servo.`);
  await save('3mf');
  await saidSaved('Saved mount.3mf. Left out, to buy: 1 standard servo.');
  await save('step');
  await saidSaved('Saved mount.step.');
  const saying = async (words, want) => {
    await bench.page.fill('#words', words);
    await bench.page.press('#words', 'Enter');
    await until((t) => document.querySelector('#said').textContent === t, want).catch(async () => assert.equal(await text('#said'), want));
  };
  await saying('save the pieces side by side', `Saved mount-pieces.stl.${roomFor(120, 60, 26)} Left out, to buy: 1 standard servo.`);
  await saying('save it as STL and STEP', `Saved mount.stl and mount.step.${roomFor(120, 60, 26, 'mount.stl')} Left out of mount.stl, to buy: 1 standard servo.`);
  await bench.page.evaluate(() => document.querySelector('#units').click()); // the open menu covers it
  await saying('save it as an STL', 'Saved mount.stl. It needs 4.724 × 2.362 in on the printer and is 1.024 in high. Left out, to buy: 1 standard servo.');
  await saying('save it as a STEP file', 'Saved mount.step.');
  await bench.page.evaluate(() => document.querySelector('#units').click()); // the open menu covers it
  await saying('what do I need to buy', 'To buy: 1 standard servo. To print: the bracket.');
  await saying('print the servo', 'The servo is a bought part, so there is nothing to print.');
  const asked = bench.asked.length + bench.quick.length;
  await saying('Which motors do I need?', 'To buy: 1 standard servo.');
  await wait(2700); // longer than the page waits before it sends words
  assert.equal(bench.asked.length + bench.quick.length, asked);
});
