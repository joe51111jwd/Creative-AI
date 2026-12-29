// A wrong picture can be taken out from the strip, and is not sent again.
import assert from 'node:assert/strict';
import { bench, idle, openPage, steadyCamera, steps, test, until, wait } from './page.js';

openPage(steadyCamera);

const mode = (want) => until((m) => document.querySelector('#stage').dataset.mode === m, want);
const inStrip = (count) => until((n) => document.querySelectorAll('#views img').length === n, count);
const open = async (i) => {
  await bench.page.locator('#views button').nth(i).click();
  await mode('measure');
};
const removable = () => bench.page.locator('#remove-picture').isVisible();
const onScreen = () => bench.page.evaluate(() => document.querySelector('#still').src);
// The pictures in the strip, as they are sent.
const kept = () => bench.page.evaluate(() => Promise.all([...document.querySelectorAll('#views img')].map(async ({ src }) => {
  const bytes = new Uint8Array(await (await fetch(src)).arrayBuffer());
  let text = '';
  for (const b of bytes) text += String.fromCharCode(b);
  return { src, data: btoa(text) };
})));

let right;
let wrong;
async function sendsOnlyTheRightOne(act) {
  const from = bench.asked.length;
  await act();
  for (const end = Date.now() + 9000; bench.asked.length === from && Date.now() < end; ) await bench.page.waitForTimeout(50);
  await idle();
  const sent = bench.asked.slice(from);
  assert.ok(sent.length, 'something was asked');
  for (const { pictures } of sent) {
    assert.ok(pictures.includes(right.data), 'the other photo goes along');
    assert.ok(!pictures.includes(wrong.data), 'the removed one does not');
  }
}

test('a photo opened from the strip can be removed, and the model stays', async () => {
  const { page } = bench;
  bench.looks = [[{ say: 'A peg.' }, { feature: { id: 'peg', type: 'cylinder', d: 6, h: 6, at: [0, 0, 0], axis: 'Z' } }]];
  await page.setInputFiles('#photo', ['example/1.jpg', 'example/2.jpg']);
  await inStrip(2);
  await until(() => document.querySelectorAll('#steps li').length === 1);
  await idle();
  [right, wrong] = await kept();
  assert.ok(bench.asked.some((a) => a.pictures.includes(wrong.data)), 'it was sent before');
  assert.equal(await onScreen(), wrong.src);
  await open(1);
  assert.equal(await removable(), true);
  await page.click('#remove-picture');
  await mode('photo');
  assert.deepEqual(await kept(), [right]);
  assert.equal(await onScreen(), right.src);
  assert.equal(await steps(), 1);
});

test('"delete the photo" tells how, removes nothing and is not sent to Claude', async () => {
  const { page } = bench;
  const count = () => bench.asked.length + bench.quick.length;
  const from = count();
  const answers = async (words, start) => {
    await page.fill('#words', words);
    await page.press('#words', 'Enter');
    await until((want) => document.querySelector('#said').textContent.startsWith(want), start);
  };
  await answers('delete the photo', 'Press the one to remove in the row of small pictures');
  await open(0);
  await answers('how do I delete a photo', 'Press “Remove this picture” under the picture.');
  await page.click('#measure-close');
  await mode('photo');
  await wait(300); // a request would go out after 100 ms
  assert.equal(count(), from);
  assert.deepEqual(await kept(), [right]);
});

test('neither the next sentence nor "Model this view" sends it', async () => {
  const { page } = bench;
  await sendsOnlyTheRightOne(async () => {
    await page.fill('#words', 'there is a groove around it');
    await page.click('#type [type=submit]');
  });
  await sendsOnlyTheRightOne(() => page.click('#look'));
});

test('without a picture left it goes back to the start screen', async () => {
  const { page } = bench;
  await open(0);
  await page.click('#remove-picture');
  await mode('idle');
  await inStrip(0);
  assert.equal(await page.locator('#start').isVisible(), true);
  assert.match(await onScreen(), /example\/1\.jpg$/);
  assert.equal(await steps(), 1);
});

const asked = () => bench.asked.length + bench.begun.length + bench.judged.length;
const canBringBack = () => bench.page.locator('#bring-back').isVisible();
// What this browser keeps of each picture over a reload.
const stored = () => bench.page.evaluate(() => new Promise((ok) => {
  indexedDB.open('talk-cad').onsuccess = (e) => {
    const base = e.target.result;
    base.transaction('pictures').objectStore('pictures').getAll().onsuccess = ({ target }) => {
      base.close();
      ok(target.result.map(({ id, sent, seen }) => ({ id, sent, side: seen?.side })));
    };
  };
}));

test('the last photo comes back from the start screen', async () => {
  const { page } = bench;
  assert.equal(await canBringBack(), true);
  await page.click('#bring-back');
  await mode('photo');
  const [back] = await kept();
  assert.equal(back.data, right.data);
  assert.notEqual(back.src, right.src);
  assert.equal(await onScreen(), back.src);
  assert.equal(await canBringBack(), false);
});

test('a removed photo comes back to its place, is not sent again, and outlasts a reload', async () => {
  const { page } = bench;
  const from = bench.asked.length;
  bench.looks = [[{ say: 'The front.' }, { seen: [{ picture: 1, side: 'front', open: false, pieces: ['peg'], sure: true }] }]];
  await page.setInputFiles('#more', 'example/3.jpg');
  await inStrip(2);
  await until(() => document.querySelector('#said').textContent === 'The front.');
  await idle();
  assert.ok(bench.asked.length > from);
  await wait(2500); // until that is written
  const before = await stored();
  assert.ok(before.length === 2 && before.every((v) => v.sent) && before.some((v) => v.side === 'front'));
  const data = (await kept()).map((v) => v.data);
  const sent = asked();
  for (const i of [0, 1]) {
    await open(i);
    await page.click('#remove-picture');
    await inStrip(1);
    assert.equal(await page.locator('#said').innerText(), 'Picture removed.');
    await wait(1500); // until it is out of the store too
    assert.equal((await stored()).length, 1);
    if (i === 0) await page.click('#bring-back');
    else {
      await page.fill('#words', 'Bring it back');
      await page.click('#type [type=submit]');
    }
    await inStrip(2);
    assert.deepEqual((await kept()).map((v) => v.data), data);
    await open(i);
    await page.click('#measure-close');
    await wait(1500);
    assert.deepEqual(await stored(), before);
  }
  await wait(3000);
  assert.equal(asked(), sent);
  await page.reload();
  await inStrip(2);
  assert.deepEqual((await kept()).map((v) => v.data), data);
});

test('after New part it can no longer be brought back', async () => {
  const { page } = bench;
  await page.locator('#views button').first().evaluate((b) => b.click()); // the start screen of this computer's page hides the strip
  await mode('measure');
  await page.click('#remove-picture');
  await inStrip(1);
  assert.equal(await canBringBack(), true);
  await page.click('#new');
  await inStrip(0);
  assert.equal(await canBringBack(), false);
});

test('a frozen camera picture that is not in the strip has no such button', async () => {
  const { page } = bench;
  await page.click('#start');
  await mode('live');
  await until(() => document.querySelector('#video').videoWidth > 0);
  await page.click('#freeze');
  await mode('measure');
  assert.equal(await removable(), false);
  await page.click('#measure-close');
  await mode('live');
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
