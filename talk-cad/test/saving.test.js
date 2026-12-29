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
      held.push((broken) => send.call(this, msg.format === broken ? { ...msg, part: { ...msg.part, features: [] } } : msg, ...rest));
    };
  });
}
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
  assert.equal(JSON.parse(saved('session.json')).finished, true);
  assert.ok(await bench.page.locator('#start').isEnabled());
  assert.equal(await bench.page.evaluate(() => dispatchEvent(new Event('beforeunload', { cancelable: true }))), true);
});

test('a file that cannot be made does not stop the recording from being saved', async () => {
  await bench.page.getByRole('button', { name: 'All recordings' }).click();
  await recordHeld();
  await bench.page.click('#stop-recording');
  for (let i = 0; i < 200 && (await exported()).length < 2; i++) await wait(100);
  await bench.page.evaluate(() => window.letGo('step'));
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  assert.equal(JSON.parse(saved('session.json')).finished, true);
  assert.throws(() => saved('model.step'), /ENOENT/);
  assert.ok(saved('model.stl').length > 0);
  assert.ok(events().some((e) => e.type === 'error' && e.where === 'model.step'));
});
