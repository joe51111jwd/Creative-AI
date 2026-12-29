// A wrong picture can be taken out from the strip, and is not sent again.
import assert from 'node:assert/strict';
import { bench, idle, openPage, steadyCamera, steps, test, until } from './page.js';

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

test('neither the next sentence nor "Model this view" sends it', async () => {
  const { page } = bench;
  await sendsOnlyTheRightOne(async () => {
    await page.fill('#words', 'there is a groove around it');
    await page.click('#type button');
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
