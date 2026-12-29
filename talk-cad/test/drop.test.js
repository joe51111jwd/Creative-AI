// Files dropped on the page: photos and projects are used, and nothing takes the person away from the app.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bench, dimsAre, openPage, steadyCamera, test, text, until, wait } from './page.js';

openPage(steadyCamera);

const SENTENCE = 'You can drop photos or one Talk CAD project file here.';
const photo = (i, name = `${i}.jpg`, type = 'image/jpeg') => ({ name, type, data: readFileSync(`example/${i}.jpg`).toString('base64') });
const file = (name, type, words) => ({ name, type, data: Buffer.from(words).toString('base64') });
const box = { name: 'Dropped box', named: true, params: {}, features: [{ id: 'b', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 44, h: 20 } }] };
const project = file('part.json', 'application/json', JSON.stringify({ part: box }));

const outlined = () => bench.page.locator('#stage').evaluate((el) => el.hasAttribute('data-drop'));
const pictures = () => bench.page.locator('#views img').count();
const mode = (want) => until((m) => document.querySelector('#stage').dataset.mode === m, want);

// Sends one drag event, and says whether the browser was kept from handling it.
const drag = (type, files, on = 'body') => bench.page.evaluate(([type, files, on]) => {
  const dataTransfer = new DataTransfer();
  for (const { name, type: kind, data } of files) dataTransfer.items.add(new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], name, { type: kind }));
  if (!files.length) dataTransfer.setData('text/plain', 'some words');
  return !document.querySelector(on).dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }));
}, [type, files, on]);

async function drop(files, { taken = true } = {}) {
  const address = bench.page.url();
  assert.equal(await drag('dragover', files), true);
  assert.equal(await outlined(), taken);
  assert.equal(await drag('drop', files), true);
  assert.equal(await outlined(), false);
  assert.equal(bench.page.url(), address);
}

test('the outline goes when the drag leaves, and dragged text is left alone', async () => {
  await drag('dragover', [photo(1)]);
  assert.equal(await outlined(), true);
  await drag('dragleave', [photo(1)]);
  assert.equal(await outlined(), false);
  for (const type of ['dragover', 'drop']) assert.equal(await drag(type, [], '#words'), false);
  assert.equal(await outlined(), false);
});

test('anything else only says what can be dropped, also while the example plays', async () => {
  await bench.page.click('#example');
  await mode('playing');
  await drop([file('notes.txt', 'text/plain', 'hello')]);
  assert.equal(await text('#said'), SENTENCE);
  await mode('playing');
  await bench.page.click('#skip');
  for (const files of [[file('notes.txt', 'text/plain', 'hello')], [project, project], [photo(1), project]]) {
    await drop(files);
    assert.equal(await text('#said'), SENTENCE);
  }
  await drop([file('part.stl', 'model/stl', 'solid part')]);
  assert.equal(await text('#said'), 'Talk CAD opens only its own project files and photos, not STL files.');
  await mode('idle');
});

test('a project opens, and ends the example', async () => {
  await bench.page.click('#example');
  await mode('playing');
  await drop([project]);
  await dimsAre('44 mm', '20 mm', '10 mm');
  await mode('idle');
  assert.equal(await bench.page.locator('#part-name').inputValue(), 'Dropped box');
  assert.equal(await text('#said'), 'Opened Dropped box.', 'there was only the example');
});

test('dropped while the example plays over a part of their own, it says that Undo brings that part back', async () => {
  await bench.page.click('#example');
  await mode('playing');
  const other = { ...box, name: 'Other box', features: [{ ...box.features[0], shape: { kind: 'rect', w: 66, h: 20 } }] };
  await drop([file('other.json', 'application/json', JSON.stringify({ part: other }))]);
  await dimsAre('66 mm', '20 mm', '10 mm');
  assert.equal(await text('#said'), 'Opened Other box. Undo brings the last part back.');
  await bench.page.click('#undo');
  await dimsAre('44 mm', '20 mm', '10 mm');
  assert.equal(await bench.page.locator('#part-name').inputValue(), 'Dropped box');
});

test('a .json file that is no project says so where it can be seen', async () => {
  await drop([file('other.json', 'application/json', '{}')]);
  await bench.page.getByText('That file is not a Talk CAD project.').waitFor();
  assert.equal(await bench.page.locator('#part-name').inputValue(), 'Dropped box');
});

test('two photos on the start screen start a photo session with both', async () => {
  await bench.page.click('#new');
  await drop([photo(1), photo(3, 'IMG_3.HEIC', '')]);
  await mode('photo');
  await until(() => document.querySelectorAll('#views img').length === 2);
});

test('nothing is taken while measuring', async () => {
  await bench.page.click('#freeze');
  await mode('measure');
  await drop([photo(4)], { taken: false });
  await drop([project], { taken: false });
  await mode('measure');
  await bench.page.click('#measure-close');
  assert.equal(await pictures(), 2);
  await bench.page.click('#new');
});

test('a photo dropped during a live session is added to it', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent > '0:00');
  await mode('live');
  const sent = () => [...bench.begun, ...bench.asked].filter((a) => /A photo they just added/.test(a.prompt)).length;
  const before = sent();
  await drop([photo(4)]);
  for (let i = 0; i < 300 && sent() === before; i++) await wait(30);
  assert.ok(sent() > before, 'the photo is sent');
  await mode('live');
});

test('nothing is taken while the recording is being saved', async () => {
  let release;
  const held = new Promise((ok) => (release = ok));
  await bench.page.route('**/rec/**', async (route) => {
    await held;
    await route.continue();
  });
  await bench.page.click('#stop-recording');
  await drop([project], { taken: false });
  release();
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  assert.notEqual(await bench.page.locator('#part-name').inputValue(), 'Dropped box');
  await bench.page.unroute('**/rec/**');
});

test('nothing is taken while the page only records', async () => {
  await bench.page.evaluate(() => localStorage.setItem('talk-cad-record-only', true));
  await bench.page.reload();
  await until(() => document.body.dataset.record === 'only');
  await drop([photo(1)], { taken: false });
  await drop([project], { taken: false });
  await mode('idle');
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
