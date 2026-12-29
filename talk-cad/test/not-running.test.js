// The Terminal window that runs Talk CAD was closed: the page says how to start it
// again, keeps what was said, and goes on by itself once the server is back.
import assert from 'node:assert/strict';
import { bench, dimsAre, idle, openPage, speak, test, text, until, wait } from './page.js';

openPage();
const GONE = 'Talk CAD has stopped on this computer. Open start.command again and leave its Terminal window open. Your model is kept.';
const SERVER = ['**/ask', '**/claude*', '**/rec/**'];
const block = (w) => [{ say: 'A block.' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w, h: 20 } } }];
const cut = (urls) => Promise.all(urls.map((url) => bench.page.route(url, (route) => route.abort())));
const back = () => bench.page.unrouteAll();
const shows = (words) => until((w) => document.querySelector('#problem span').textContent === w, words);
const cleared = () => until(() => document.querySelector('#problem').hidden);
const sent = (words) => bench.asked.filter((a) => a.prompt.split('NEW words:\n')[1]?.includes(words)).length;
// The second try comes 10 seconds after the first.
async function answered(words) {
  for (let i = 0; i < 150 && !sent(words); i++) await wait(100);
  assert.equal(sent(words), 1);
}
async function type(words) {
  await bench.page.fill('#words', words);
  await bench.page.click('#type [type=submit]');
}

test('with the server gone, a typed sentence brings up how to start it again', async () => {
  await cut(SERVER);
  await type('it is a flat block');
  await shows(GONE);
  assert.equal(await bench.page.locator('#retry').isVisible(), true);
  await wait(3500); // the next try fails too
  assert.equal(await text('#problem span'), GONE);
});

test('once it is back, the sentence is answered without a press and the text goes', async () => {
  bench.answers = [block(60)];
  await back();
  await answered('it is a flat block');
  await dimsAre('60 mm', '20 mm', '10 mm');
  await cleared();
});

test('with only the answer failing, the old text shows', async () => {
  await idle();
  await cut(['**/ask']);
  await type('it has a dent somewhere');
  await shows('The connection to Claude dropped. Nothing was lost; press Try again.');
  await back();
  await bench.page.click('#retry');
  await cleared();
  await idle();
});

test('while recording, only the sentence of the recorder shows', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await idle();
  await bench.page.evaluate(() => {
    window.said = new Set();
    const line = document.querySelector('#problem span');
    new MutationObserver(() => window.said.add(line.textContent)).observe(line, { childList: true });
  });
  await cut(SERVER);
  await speak('This one is a longer block.');
  await until(() => /^The recording is not reaching the disk/.test(document.querySelector('#problem span').textContent));
  await wait(2000);
  const said = await bench.page.evaluate(() => [...window.said]);
  assert.ok(!said.some((t) => /has stopped|did not answer|dropped/.test(t)), said.join(' | '));
  bench.answers = [block(80)];
  await back();
  await answered('This one is a longer block');
  await until(() => document.querySelector('.dim')?.textContent === '80 mm');
  await cleared();
});

test('while recording, with only the answer failing, it still says that Claude did not answer', async () => {
  await idle();
  await cut(['**/ask']);
  await speak('There is something on the back.');
  await shows('Claude did not answer. Trying again.');
  await back();
  await cleared();
});
