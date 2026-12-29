// After Stop: the films end and the project is saved at once, the CAD files
// follow, and pressing again meanwhile starts nothing twice.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bench, dimsAre, idle, openPage, speak, steadyCamera, test, until, wait } from './page.js';

openPage(steadyCamera);
const HOME = process.env.TALK_CAD_RECORDINGS;
const saved = (file) => readFileSync(path.join(HOME, readdirSync(HOME).sort().at(-1), file), 'utf8');
const events = () => saved('events.ndjson').trim().split('\n').map((l) => JSON.parse(l));
const block = (w) => [{ say: 'A rough block.' }, { param: 'w', value: w, source: 'guess' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 20 } } }];

// Records a small block, with the CAD files held back until `window.letGo()`.
async function recordHeld() {
  await bench.page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent === '0:01');
  bench.answers = [block(55)];
  bench.looks = [];
  await speak('A small block.');
  await dimsAre('55 mm', '20 mm', '10 mm');
  await until(() => document.querySelector('#rough-tag').hidden);
  await idle();
  await bench.page.evaluate(() => {
    const send = (window.realSend ??= Worker.prototype.postMessage);
    const held = [];
    window.exported = [];
    window.letGo = (broken) => held.splice(0).forEach((go) => go(broken));
    Worker.prototype.postMessage = function (msg, ...rest) {
      if (msg.type !== 'export') return send.call(this, msg, ...rest);
      window.exported.push(msg.format);
      held.push((broken) => send.call(this, broken?.includes(msg.format) ? { ...msg, part: { ...msg.part, features: [] } } : msg, ...rest));
    };
  });
}
const page = () => bench.page.locator('#record').textContent();
const pressStop = () => bench.page.evaluate(() => document.querySelector('#stop-recording')?.click());
const exported = () => bench.page.evaluate(() => window.exported.toSorted());

test('pressing Stop again while the files are made saves once, and says so', async () => {
  await recordHeld();
  let finishes = 0;
  const count = (r) => (finishes += r.url().endsWith('/finish'));
  bench.page.on('request', count);
  await pressStop();
  for (let i = 0; i < 100 && !(await exported()).length; i++) {
    await wait(100);
    if (i % 10 === 9) await pressStop();
  }
  for (let i = 0; i < 5; i++) {
    await pressStop();
    await wait(200);
  }
  await bench.page.fill('#words', 'stop recording');
  await bench.page.press('#words', 'Enter');
  await until(() => document.querySelector('#stop-recording').textContent === 'Saving the files');
  assert.ok(await bench.page.locator('#stop-recording').isDisabled());
  assert.ok(await bench.page.locator('#start').isDisabled(), 'the next recording waits for this one');
  await wait(1500);
  assert.deepEqual(await exported(), ['step', 'stl']);
  assert.equal(JSON.parse(saved('project.json')).part.features.length, 1, 'the project is saved while the files are made');
  const all = events();
  assert.equal(all.filter((e) => e.type === 'film-end').length, all.filter((e) => e.type === 'film-start').length, 'the films have ended');
  assert.equal(JSON.parse(saved('session.json')).finished, false);
  assert.equal(await bench.page.evaluate(() => dispatchEvent(new Event('beforeunload', { cancelable: true }))), false, 'closing the page still warns');
  await bench.page.evaluate(() => window.letGo());
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  bench.page.off('request', count);
  assert.equal(finishes, 1);
  assert.deepEqual(await exported(), ['step', 'stl']);
  assert.match(saved('model.step'), /ISO-10303/);
  assert.ok(saved('model.stl').length > 0);
  assert.doesNotMatch(await page(), /could not be made/);
  assert.equal(JSON.parse(saved('session.json')).finished, true);
  assert.ok(await bench.page.locator('#start').isEnabled());
  assert.equal(await bench.page.evaluate(() => dispatchEvent(new Event('beforeunload', { cancelable: true }))), true);
});

test('a file that cannot be made does not stop the recording from being saved', async () => {
  await bench.page.getByRole('button', { name: 'All recordings' }).click();
  await recordHeld();
  await bench.page.click('#stop-recording');
  for (let i = 0; i < 200 && (await exported()).length < 2; i++) await wait(100);
  await bench.page.evaluate(() => window.letGo(['step']));
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  assert.equal(JSON.parse(saved('session.json')).finished, true);
  assert.throws(() => saved('model.step'), /ENOENT/);
  assert.ok(saved('model.stl').length > 0);
  assert.ok(events().some((e) => e.type === 'error' && e.where === 'model.step'));
  assert.match(await page(), /The STEP file could not be made\. The model itself is kept: open it and save it again\./);
});

test('when neither file can be made, both are named', async () => {
  await bench.page.getByRole('button', { name: 'All recordings' }).click();
  await recordHeld();
  await bench.page.click('#stop-recording');
  for (let i = 0; i < 200 && (await exported()).length < 2; i++) await wait(100);
  await bench.page.evaluate(() => window.letGo(['step', 'stl']));
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  assert.match(await page(), /The STEP and STL files could not be made\./);
});

const NOTES = 'What should the model get right?';
const note = () => bench.page.getByPlaceholder(NOTES, { exact: false });
const press = (name) => bench.page.getByRole('button', { name }).click();
const latest = () => bench.page.evaluate(async () => (await fetch('/rec/list').then((r) => r.json()))[0]);
const listed = () => until(() => document.querySelector('.sessions li'));
const said = (words) => until((t) => document.querySelector('#record form [role=status]').textContent === t, words);
let sent = 0;
async function stopAndSave() {
  await bench.page.evaluate(() => (Worker.prototype.postMessage = window.realSend));
  await pressStop();
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
}

test('“All recordings” keeps the notes just typed, and sends nothing when there are none', async () => {
  bench.page.on('request', (r) => (sent += r.url().endsWith('/notes')));
  const before = await latest();
  await press('All recordings');
  await listed();
  assert.equal(sent, 0);
  assert.deepEqual(await latest(), before);
  await recordHeld();
  await stopAndSave();
  await note().fill('The corner is sharp.');
  await press('All recordings');
  await listed();
  assert.equal((await latest()).notes, 'The corner is sharp.');
  assert.equal(sent, 1);
});

test('so does “Carry on with this part”', async () => {
  const carryOn = async () => {
    await press('Carry on with this part');
    await until(() => document.querySelector('.clock')?.textContent === '0:01');
  };
  sent = 0;
  await recordHeld();
  await stopAndSave();
  const { id } = await latest();
  await carryOn();
  assert.equal(sent, 0);
  await stopAndSave();
  const second = await latest();
  assert.notEqual(second.id, id);
  await note().fill('It has two holes.');
  await carryOn();
  const all = await bench.page.evaluate(() => fetch('/rec/list').then((r) => r.json()));
  assert.equal(all.find((r) => r.id === second.id).notes, 'It has two holes.');
  assert.equal(all.find((r) => r.id === id).notes, undefined);
  assert.equal(sent, 1);
  await stopAndSave();
});

test('notes save by themselves, stay when that fails, and an empty form is never sent', async () => {
  sent = 0;
  await note().fill('The lid is open.');
  await said('Notes saved.');
  assert.equal((await latest()).notes, 'The lid is open.');
  await press('Save notes');
  await said('Notes saved.');
  await note().fill('');
  await press('Save notes');
  await said('Empty notes are not saved.');
  assert.equal(sent, 1);
  assert.equal((await latest()).notes, 'The lid is open.');
  await bench.page.route('**/notes', (r) => r.abort());
  await note().fill('The lid is shut.');
  await press('All recordings');
  await said('The notes could not be saved.');
  assert.equal(await note().inputValue(), 'The lid is shut.');
  await bench.page.unroute('**/notes');
});

test('leaving the page keeps them too', async () => {
  await note().fill('The lid slides.');
  await bench.page.reload();
  await listed();
  await until(async () => (await fetch('/rec/list').then((r) => r.json()))[0].notes === 'The lid slides.');
});
