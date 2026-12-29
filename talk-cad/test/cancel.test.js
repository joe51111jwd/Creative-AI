// The Cancel button beside what Claude is busy with: it calls off what was asked for, and nothing else.
import assert from 'node:assert/strict';
import { bench, gate, idle, openPage, steps, test, text, until, wait } from './page.js';

openPage(() => {
  window.shown = 0; // how often the button came up
  document.addEventListener('DOMContentLoaded', () => {
    const button = document.querySelector('#cancel');
    new MutationObserver(() => (window.shown += button.hidden ? 0 : 1)).observe(button, { attributeFilter: ['hidden'] });
  });
});
bench.checks = [];

const cancel = () => bench.page.locator('#cancel');
const timesShown = () => bench.page.evaluate(() => window.shown);
const gone = () => until(() => document.querySelector('#cancel').hidden);
const said = (words) => until((w) => document.querySelector('#said').textContent === w, words);
const place = (sel) => bench.page.locator(sel).boundingBox();
const type = async (words) => {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
};
// Types words whose answer never comes, and returns their request once it is out.
async function ask(words) {
  bench.answers = [[{ wait: gate().opened }]];
  await type(words);
  const sent = () => bench.asked.find((a) => a.prompt.split('NEW words:\n')[1]?.startsWith(`${words}\n`));
  for (let i = 0; i < 100 && !sent(); i++) await wait(50);
  assert.ok(sent(), words);
  return sent();
}
async function stopped(request) {
  for (let i = 0; i < 100 && !request.ended; i++) await wait(20);
  assert.ok(request.ended, 'the request was stopped');
}
// Neither the text nor the word box may make room for the button, and it may not lie on another one.
async function fits() {
  const places = async () => [await place('#said'), await place('#type')];
  const before = await places();
  await cancel().waitFor();
  assert.deepEqual(await places(), before);
  const button = await place('#cancel');
  const [above, below] = [await place('#what-to-say'), await place('#type')];
  assert.ok(button.y >= above.y + above.height && button.y + button.height <= below.y, JSON.stringify({ above, button, below }));
}

test('on the start screen it shows after three seconds, and a press calls the first words off', async () => {
  const request = await ask('it is a small peg');
  await said('Working out the shape');
  assert.equal(await cancel().isVisible(), false);
  await fits();
  assert.ok(Date.now() - request.at >= 2500, 'not at once');
  await cancel().focus();
  await bench.page.keyboard.press('Enter');
  await said('Cancelled that.');
  await gone();
  await stopped(request);
  assert.equal(await steps(), 0);
  assert.equal(await bench.page.evaluate(() => document.activeElement.id), 'words');
});

test('a quick answer never shows it', async () => {
  const from = await timesShown();
  bench.answers = [[{ say: 'A peg.' }, { feature: { id: 'peg', type: 'cylinder', d: 6, h: 6, at: [0, 0, 0], axis: 'Z' } }]];
  await type('it is a round peg');
  await until(() => document.querySelectorAll('#steps li').length === 1);
  await idle();
  await wait(4000); // also not for what follows by itself
  await idle();
  assert.equal(await timesShown(), from);
});

test('in a narrow window too, it leaves the model as it was', async () => {
  await bench.page.setViewportSize({ width: 400, height: 800 });
  const before = await text('#steps');
  const request = await ask('it should look friendlier');
  await said('Working on what you said');
  await fits();
  await cancel().click();
  await said('Cancelled that.');
  await gone();
  await stopped(request);
  assert.equal(await text('#steps'), before);
  await bench.page.setViewportSize({ width: 1360, height: 850 });
});

test('during a recording a press leaves the recording running', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent === '0:01');
  const request = await ask('it will be painted blue');
  await cancel().click();
  await said('Cancelled that.');
  await gone();
  await stopped(request);
  const clock = await text('.clock');
  await until((was) => document.querySelector('.clock')?.textContent > was, clock);
  assert.ok(await bench.page.locator('#stop-recording').isVisible());
  assert.equal(await steps(), 1);
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_/.test(e)), []));
