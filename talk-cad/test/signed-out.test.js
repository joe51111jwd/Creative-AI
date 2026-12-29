// Claude Code signed out in the middle of a session: the page says so for as
// long as it lasts, keeps what is said, and goes on once they have signed in.
import assert from 'node:assert/strict';
import { bench, dimsAre, openPage, speak, test, text, until, wait } from './page.js';

openPage();
const requests = () => bench.asked.length + bench.begun.length;
const signedOut = () => Object.assign(new Error('401 OAuth session expired'), { code: 'signed_out' });
const block = [{ say: 'A block.' }, { param: 'w', value: 77, source: 'said' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 20 } } }];
let sent; // before the warning came up: a look at the camera may have gone ahead of the words
let failed;

test('the warning stays while they talk, and no sentence is sent', async () => {
  bench.down = signedOut();
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await speak('This is a flat block.');
  await bench.page.locator('#retry').waitFor();
  failed = Date.now();
  sent = requests();
  assert.match(await text('#problem'), /signed out.*press Try again/);
  await bench.page.evaluate(() => {
    window.gone = 0;
    const el = document.querySelector('#problem');
    new MutationObserver(() => (window.gone += el.hidden || !/signed out/.test(el.textContent))).observe(el, { attributes: true, childList: true, subtree: true });
  });
  await speak('It is seventy seven long.');
  await wait(1500);
  await speak('And there is nothing on top.');
  await wait(1500);
  assert.equal(await bench.page.evaluate(() => window.gone), 0);
  assert.equal(await bench.page.locator('#retry').isVisible(), true);
  assert.equal(requests(), sent);
});

test('it tries again by itself, but not often', async () => {
  for (let i = 0; i < 200 && requests() === sent; i++) await wait(100);
  assert.equal(requests(), sent + 1);
  assert.ok(Date.now() - failed > 12000, `${Date.now() - failed} ms`);
  await wait(1500);
  assert.equal(requests(), sent + 1);
  assert.equal(await bench.page.evaluate(() => window.gone), 0);
});

test('after signing in, Try again sends everything they said and the warning goes', async () => {
  bench.down = null;
  bench.answers = [block];
  const from = bench.asked.length;
  await bench.page.click('#retry');
  await dimsAre('77 mm', '20 mm', '10 mm');
  assert.match(bench.asked[from].prompt, /NEW words:\nThis is a flat block\.\nIt is seventy seven long\.\nAnd there is nothing on top\./);
  await until(() => document.querySelector('#problem').hidden);
});
