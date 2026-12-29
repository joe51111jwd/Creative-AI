// Saving a file in words, with the Save menu closed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bench, dimsAre, idle, openPage, speak, steadyCamera, test, text, until, wait } from './page.js';

openPage(steadyCamera);

const block = [{ say: 'A block.' }, { rename: 'Block' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 60, h: 20 } } }];
const said = (want) => until((t) => document.querySelector('#said').textContent === t, want).catch(async () => assert.equal(await text('#said'), want));
const sentAsNew = (words) => bench.asked.some((a) => a.prompt.split('NEW words:\n')[1]?.split('\n').includes(words));
async function type(words) {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
}

test('typing "save it as an STL" saves the model on screen and asks Claude nothing', async () => {
  await dimsAre('60 mm', '40 mm', '35 mm');
  const saved = bench.page.waitForEvent('download');
  await type('save it as an STL');
  const file = await saved;
  assert.equal(file.suggestedFilename(), 'shelf-bracket.stl');
  const data = readFileSync(await file.path());
  assert.equal(data.length, 84 + 50 * data.readUInt32LE(80));
  await said('Saved shelf-bracket.stl.');
  assert.equal(await bench.page.locator('#save-result').textContent(), 'Saved shelf-bracket.stl.');
  await type('Save it.');
  await said('Say which: STEP, STL or project.');
  await wait(2700); // longer than the page waits before it sends words
  assert.equal(bench.asked.length, 0);
});

test('with an empty model there is nothing to save', async () => {
  await bench.page.click('#new');
  await until(() => document.querySelectorAll('#steps li').length === 0);
  await type('save the project');
  await said('There is nothing to save yet.');
});

test('a file is saved during a recording, and "stop and save" still ends the recording', async () => {
  const { page } = bench;
  await page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live' && document.querySelector('#mic').getAttribute('aria-pressed') === 'true');
  bench.answers = [block];
  await speak('It is a small flat block.');
  await dimsAre('60 mm', '20 mm', '10 mm');
  await idle();
  const saved = page.waitForEvent('download');
  await speak('Save the project');
  assert.equal((await saved).suggestedFilename(), 'block.json');
  assert.equal(await page.locator('#stage').getAttribute('data-mode'), 'live');
  let files = 0;
  page.on('download', () => files++);
  await speak('stop and save');
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  assert.equal(files, 0);
  assert.ok(sentAsNew('It is a small flat block.'));
  for (const words of ['Save the project', 'stop and save']) assert.ok(!sentAsNew(words), words);
});
