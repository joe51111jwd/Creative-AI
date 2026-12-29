// After Stop: the films end and the project is saved at once, the CAD files
// follow, and pressing again meanwhile starts nothing twice.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bench, dimsAre, gate, idle, openPage, roomFor, speak, steadyCamera, test, until, wait } from './page.js';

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

const ROUGH = ' It is still the rough shape, so save it again when the details are in.';
const WAITING = ' What you asked for last is not in it yet, so save it again in a moment.';
const type = async (words) => {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
};
const result = (want) => until((t) => document.querySelector('#save-result').textContent === t, want)
  .catch(async () => assert.equal(await bench.page.locator('#save-result').textContent(), want));
async function saveFromMenu(format) {
  await bench.page.locator('#save').evaluate((d) => (d.open = true));
  await bench.page.click(`[data-save=${format}]`);
}

test('a file saved during the rough shape says so, also when the details come in while it is made', async () => {
  const { page } = bench;
  await page.click('#new');
  await until(() => document.querySelectorAll('#steps li').length === 0);
  const details = gate();
  const hole = { feature: { id: 'h', type: 'hole', axis: '-Z', at: [0, 0, 10], d: 5 } };
  bench.answers = [[{ rename: 'Block' }, ...block(55)], [{ wait: details.opened }, hole]]; // without pictures the details come from words too
  await type('there is a small flat block');
  await until(() => !document.querySelector('#rough-tag').hidden);
  for (const [format, name] of [['step', 'block.step'], ['glb', 'block.glb'], ['json', 'block.json']]) {
    await saveFromMenu(format);
    await result(`Saved ${name}.${ROUGH}`);
  }
  await type('save it as an STL');
  await result(`Saved block.stl.${roomFor(55, 20, 10)}${ROUGH}`);
  await until((t) => document.querySelector('#said').textContent === t, `Saved block.stl.${roomFor(55, 20, 10)}${ROUGH}`);
  await page.evaluate(() => {
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (msg, ...rest) {
      if (msg.type !== 'export') return send.call(this, msg, ...rest);
      Worker.prototype.postMessage = send;
      window.letGo = () => send.call(this, msg, ...rest);
    };
    window.letGo = null;
  });
  await saveFromMenu('stl');
  await until(() => window.letGo);
  details.open();
  await until(() => document.querySelector('#rough-tag').hidden);
  await page.evaluate(() => window.letGo());
  await result(`Saved block.stl.${roomFor(55, 20, 10)}${ROUGH}`);
  await idle();
});

test('a file saved while a later sentence waits for its answer says so, and one saved after it does not', async () => {
  const answer = gate();
  bench.answers = [[{ wait: answer.opened }, { param: 'w', value: 90, source: 'said' }]];
  await type('Stretch it out to where my thumb is.');
  for (const [format, name, room] of [['stl', 'block.stl', roomFor(55, 20, 10)], ['json', 'block.json', '']]) {
    await saveFromMenu(format);
    await result(`Saved ${name}.${room}${WAITING}`);
  }
  await type('save it as a STEP file');
  await result(`Saved block.step.${WAITING}`);
  answer.open();
  await dimsAre('90 mm', '20 mm', '10 mm');
  await idle();
  for (const [format, name, room] of [['stl', 'block.stl', roomFor(90, 20, 10)], ['json', 'block.json', '']]) {
    await saveFromMenu(format);
    await result(`Saved ${name}.${room}`);
  }
});
