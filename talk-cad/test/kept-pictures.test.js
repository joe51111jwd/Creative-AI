// The pictures of the part outlast a reload, in this browser only.
import assert from 'node:assert/strict';
import { bench, idle, openPage, steps, test, until, wait } from './page.js';

openPage();

const pictures = (n) => until((want) => document.querySelectorAll('#views img').length === want, n);
const loaded = () => until(() => [...document.querySelectorAll('#views img')].every((img) => img.naturalWidth === 1280));
const asked = () => bench.asked.length + bench.begun.length + bench.judged.length;
const stored = () => bench.page.evaluate(() => new Promise((ok) => {
  indexedDB.open('talk-cad').onsuccess = (e) => {
    const base = e.target.result;
    base.transaction('pictures').objectStore('pictures').getAll().onsuccess = (all) => {
      base.close();
      ok(all.target.result.map(({ sent, seen }) => ({ sent, side: seen?.side })));
    };
  };
}));
async function storedAre(want) {
  for (let i = 0; i < 100 && JSON.stringify(await stored()) !== JSON.stringify(want); i++) await wait(100);
  assert.deepEqual(await stored(), want);
}
// Once every photo was sent, the page compares by itself, one time.
async function compared() {
  for (let i = 0; i < 300 && !bench.asked.some((a) => /whether the model matches/.test(a.prompt)); i++) await wait(50);
  assert.ok(bench.asked.some((a) => /whether the model matches/.test(a.prompt)));
  await idle();
  await wait(1500); // until that is written too
}

test('three photos are still there after a reload, and no request goes out by itself', async () => {
  const { page } = bench;
  bench.looks = [[{ say: 'A peg.' }, { feature: { id: 'peg', type: 'cylinder', d: 6, h: 6, at: [0, 0, 0], axis: 'Z' } }, { seen: [{ picture: 1, side: 'front', open: false, pieces: ['peg'], sure: true }] }]];
  await page.setInputFiles('#photo', [1, 2, 3].map((i) => `example/${i}.jpg`));
  await pictures(3);
  await until(() => document.querySelectorAll('#steps li').length === 1);
  await compared();
  const now = await stored();
  assert.equal(now.length, 3);
  assert.ok(now.every((v) => v.sent), 'also that Claude has had them');
  assert.ok(now.some((v) => v.side === 'front'), 'and what it saw');

  const from = asked();
  await page.reload();
  await pictures(3);
  await loaded();
  assert.equal(await steps(), 1);
  await page.locator('#compare').waitFor();
  await wait(4500); // a look would begin within a second, a comparison after 4
  assert.equal(asked(), from);
});

test('Compare sends them', async () => {
  const from = bench.asked.length;
  await bench.page.click('#compare');
  for (let i = 0; i < 100 && bench.asked.length === from; i++) await wait(50);
  const { prompt, pictures: sent } = bench.asked[from];
  assert.match(prompt, /whether the model matches/);
  assert.match(prompt, /seen as the front/);
  assert.ok(sent.length >= 3, `${sent.length} pictures`);
  await idle();
});

test('a picture that is taken out stays out, and one that Claude has not had is not sent by itself', async () => {
  const { page } = bench;
  await page.locator('#views button').first().evaluate((b) => b.click()); // the start screen of this computer's page hides the strip
  await page.click('#remove-picture');
  await pictures(2);
  for (let i = 0; i < 50 && (await stored()).length !== 2; i++) await wait(100);
  assert.equal((await stored()).length, 2);
  await page.evaluate(() => new Promise((ok) => {
    indexedDB.open('talk-cad').onsuccess = (e) => {
      const base = e.target.result;
      const change = base.transaction('pictures', 'readwrite');
      const all = change.objectStore('pictures');
      all.getAll().onsuccess = ({ target }) => target.result.forEach((v) => all.put({ ...v, sent: false }));
      change.oncomplete = () => ok(base.close());
    };
  }));
  const from = asked();
  await page.reload();
  await pictures(2);
  await wait(3000);
  assert.equal(asked(), from);
});

test('undoing New part brings them back, also after a reload, and without that none comes back', async () => {
  const { page } = bench;
  await page.click('#new');
  await pictures(0);
  await page.click('#undo');
  await until(() => document.querySelectorAll('#steps li').length === 1);
  await pictures(2);
  await wait(1500); // until that is written too
  await page.reload();
  await until(() => document.querySelectorAll('#steps li').length === 1);
  await pictures(2);
  await page.click('#new');
  await storedAre([]);
  await page.reload();
  await until(() => !document.querySelector('#undo').disabled);
  await wait(1000);
  await pictures(0);
});

test('without that storage the page works as before', async () => {
  const { page } = bench;
  await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('no', 'SecurityError'); } }));
  await page.reload();
  bench.looks = [[{ say: 'A peg.' }, { feature: { id: 'peg', type: 'cylinder', d: 6, h: 6, at: [0, 0, 0], axis: 'Z' } }]];
  await page.setInputFiles('#photo', 'example/2.jpg');
  await pictures(1);
  await until(() => document.querySelector('#said').textContent === 'A peg.');
  await wait(1500);
  assert.equal(await page.locator('#problem').isVisible(), false);
  await page.reload();
  await until(() => document.querySelector('#sample-tag').hidden && document.querySelectorAll('#steps li').length === 1);
  await pictures(0);
  assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []);
});
