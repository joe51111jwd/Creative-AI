// Someone who adds a photo first can still get back to Start, and record from there.
import assert from 'node:assert/strict';
import { bench, openPage, steps, test, text, until } from './page.js';

openPage();

const visible = (sel) => bench.page.locator(sel).isVisible();
const mode = (want) => until((m) => document.querySelector('#stage').dataset.mode === m, want);
const addPhoto = async () => {
  await bench.page.setInputFiles('#photo', 'example/2.jpg');
  await mode('photo');
};

test('after a photo, a button leads back to Start and keeps the part and its photo', async () => {
  const { page } = bench;
  assert.equal(await visible('#stop'), false);
  bench.looks = [[{ say: 'A peg.' }, { feature: { id: 'peg', type: 'cylinder', d: 6, h: 6, at: [0, 0, 0], axis: 'Z' } }]];
  await addPhoto();
  await until(() => document.querySelectorAll('#steps li').length === 1);
  assert.equal(await visible('#start'), false);
  assert.equal(await text('#stop'), 'Back to start');
  await page.click('#stop');
  await mode('idle');
  assert.equal(await visible('#start'), true);
  assert.equal(await visible('#stop'), false);
  assert.equal(await steps(), 1);
  assert.equal(await page.locator('#views img').count(), 1);
  assert.match(await text('#start-note'), /^Start goes on with /);
});

test('New part leads back to Start too, also while measuring on the photo', async () => {
  const { page } = bench;
  for (const measuring of [false, true]) {
    await addPhoto();
    if (measuring) {
      await page.click('#freeze');
      await mode('measure');
    }
    await page.click('#new');
    await mode('idle');
    assert.equal(await visible('#start'), true);
    assert.equal(await visible('#measure'), false);
    assert.equal(await steps(), 0);
    await page.click('#undo');
    await until(() => document.querySelectorAll('#steps li').length === 1);
  }
});

test('Start then records with the camera, and goes on with that part', async () => {
  const { page } = bench;
  await addPhoto();
  await page.click('#stop');
  await page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent > '0:00');
  await mode('live');
  assert.equal(await page.evaluate(() => document.querySelector('#video').srcObject.active), true);
  assert.equal(await visible('#stop'), false, 'the recording has its own Stop');
  assert.equal(await steps(), 1);
  await page.setInputFiles('#more', 'example/2.jpg');
  await page.click('#new');
  await until(() => document.querySelectorAll('#steps li').length === 0);
  assert.equal(await page.locator('#stage').getAttribute('data-mode'), 'live', 'New part does not end a recording');
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
