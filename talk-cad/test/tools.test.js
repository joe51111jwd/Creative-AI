import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bench, dimsAre, openPage, size, steps, test, text, until } from './page.js';

openPage();

test('typing over a size rebuilds the example', async () => {
  await dimsAre('60 mm', '40 mm', '35 mm');
  assert.equal(await bench.page.locator('#sample-tag').isVisible(), true);
  await size('Overall height').fill('50');
  await size('Overall height').press('Enter');
  await dimsAre('60 mm', '40 mm', '50 mm');
  await bench.page.click('#undo');
  await dimsAre('60 mm', '40 mm', '35 mm');
  await size('Overall height').fill('2 in');
  await size('Overall height').press('Enter');
  await dimsAre('60 mm', '40 mm', '50.8 mm');
  await bench.page.click('#undo');
});

test('a size box reads thousands, metres and feet, and puts back what it cannot read', async () => {
  const { page } = bench;
  const type = async (typed) => {
    await size('Overall width').fill(typed);
    await size('Overall width').press('Enter');
  };
  for (const [typed, shown, long] of [['1,200', '1200 mm', '1200 mm'], ['3 m', '300 cm', '3000 mm'], ['6 ft', '72 in', '1828.8 mm']]) {
    await type(typed);
    await dimsAre(long, '40 mm', '35 mm');
    assert.equal(await size('Overall width').inputValue(), shown);
    await page.click('#undo');
    await dimsAre('60 mm', '40 mm', '35 mm');
  }
  await type('abc 5 xyz');
  assert.equal(await size('Overall width').inputValue(), '60 mm');
  await dimsAre('60 mm', '40 mm', '35 mm');
});

test('saves STEP, STL and a project that opens again', async () => {
  for (const [format, head] of [['step', /^ISO-10303-21/], ['stl', null], ['json', /^\{/]]) {
    await bench.page.locator('#save').evaluate((d) => (d.open = true));
    const [file] = await Promise.all([bench.page.waitForEvent('download'), bench.page.click(`[data-save=${format}]`)]);
    assert.equal(file.suggestedFilename(), `shelf-bracket.${format}`);
    const data = readFileSync(await file.path());
    if (head) assert.match(data.subarray(0, 40).toString(), head);
    else assert.equal(data.length, 84 + 50 * data.readUInt32LE(80));
    if (format === 'json') {
      await bench.page.click('#new');
      await until(() => document.querySelectorAll('#steps li').length === 0);
      await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: data });
      await until(() => document.querySelectorAll('#steps li').length === 4);
    }
  }
});

test('a photo is modelled when there is no camera', async () => {
  bench.looks = [[{ say: 'Same bracket.' }]];
  await bench.page.setInputFiles('#photo', 'example/2.jpg');
  await until(() => document.querySelector('#said').textContent === 'Same bracket.');
  assert.equal(bench.asked.at(-1).images, 2, 'the photo and the current model');
  assert.equal(await steps(), 4);
});

test('measuring on a frozen picture sets the size', async () => {
  const { page } = bench;
  await page.click('#freeze');
  await until(() => document.querySelector('#reading').textContent.length > 0);
  // The marks start 0.2 and 0.4 of the width apart, so twice the ruler distance.
  assert.match(await text('#reading'), /^20 mm$/);
  await page.fill('#known', '1 in');
  assert.match(await text('#reading'), /^2 in$/);
  await page.fill('#known', '10 mm');
  const box = await page.locator('#measure-canvas').boundingBox();
  const w = Math.min(box.width, (box.height * 4) / 3);
  const h = (w * 3) / 4;
  const x = (k) => box.x + (box.width - w) / 2 + w * k;
  const y = (k) => box.y + (box.height - h) / 2 + h * k;
  await page.mouse.move(x(0.7), y(0.42));
  await page.mouse.down();
  await page.mouse.move(x(0.6), y(0.42), { steps: 4 });
  await page.mouse.up();
  assert.match(await text('#reading'), /^1(4\.9|5|5\.1) mm$/);
  await page.fill('#measured-name', 'Bottom holes from front edge');
  await page.click('#measure .main');
  await until(() => /^1(4\.9|5|5\.1) mm$/.test(document.querySelector('#size-bolt_edge').value));
});

test('the part is still there after a reload', async () => {
  await bench.page.reload();
  await dimsAre('60 mm', '40 mm', '35 mm');
  assert.equal(await steps(), 4);
  assert.equal(await bench.page.locator('#sample-tag').isVisible(), false);
});

test('watching the example leaves their own part alone', async () => {
  await size('Overall width').fill('70');
  await size('Overall width').press('Enter');
  await dimsAre('70 mm', '40 mm', '35 mm');
  await bench.page.click('#example');
  await until(() => document.querySelectorAll('#steps li').length === 1);
  await bench.page.click('#skip');
  await dimsAre('70 mm', '40 mm', '35 mm');
});

test('their own part, put back after the example, is the one that is kept', async () => {
  await bench.page.reload();
  await dimsAre('70 mm', '40 mm', '35 mm');
  await bench.page.click('#example');
  await until(() => document.querySelectorAll('#steps li').length === 1);
  await bench.page.click('#new');
  await until(() => document.querySelectorAll('#steps li').length === 0);
  await bench.page.click('#undo');
  await dimsAre('70 mm', '40 mm', '35 mm');
  await bench.page.reload();
  await dimsAre('70 mm', '40 mm', '35 mm');
  assert.equal(await bench.page.locator('#sample-tag').isVisible(), false);
});

test('a typed size, a removed step, undo and a new part all outlast a reload', async () => {
  const { page } = bench;
  await size('Overall width').fill('50');
  await size('Overall width').press('Enter');
  await dimsAre('50 mm', '40 mm', '35 mm');
  await page.click('#steps-box summary');
  await page.locator('#steps li').last().getByRole('button', { name: 'Remove' }).click();
  await until(() => document.querySelectorAll('#steps li').length === 3);
  await page.reload();
  await dimsAre('50 mm', '40 mm', '35 mm');
  assert.equal(await steps(), 3);

  await size('Overall width').fill('55');
  await size('Overall width').press('Enter');
  await dimsAre('55 mm', '40 mm', '35 mm');
  await page.click('#undo');
  await dimsAre('50 mm', '40 mm', '35 mm');
  await page.reload();
  await dimsAre('50 mm', '40 mm', '35 mm');
  assert.equal(await steps(), 3);

  await page.click('#new');
  await until(() => document.querySelectorAll('#steps li').length === 0);
  await page.reload();
  await dimsAre('60 mm', '40 mm', '35 mm');
  assert.equal(await page.locator('#sample-tag').isVisible(), true, 'only the example is there');
});

test('the example is never kept, not even through New part and Undo', async () => {
  const { page } = bench;
  const kept = () => page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part.features.length);
  await size('Overall height').fill('50');
  await size('Overall height').press('Enter');
  await dimsAre('60 mm', '40 mm', '50 mm');
  assert.equal(await kept(), 0);
  await page.click('#new');
  await until(() => document.querySelectorAll('#steps li').length === 0);
  assert.equal(await page.locator('#undo').isDisabled(), true);
  assert.equal(await kept(), 0);
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
