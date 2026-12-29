// Every tab keeps its part in the same place, so one that is about to replace the part of another says so.
import assert from 'node:assert/strict';
import { bench, openPage, test, wait } from './page.js';

openPage();

const LINE = 'This part was changed in another tab. Reload to go on with that one, or keep working here to replace it.';
const project = {
  part: {
    name: 'Box',
    params: { w: { value: 40, unit: 'mm', source: 'said', label: 'Width' }, h: { value: 20, unit: 'mm', source: 'said', label: 'Height' } },
    features: [
      { id: 'base', type: 'extrude', depth: 'h', shape: { kind: 'rect', w: 'w', h: 20 } },
      { id: 'top', type: 'extrude', depth: 4, shape: { kind: 'rect', w: 30, h: 10 }, group: 'arm', at: [-5, 0, 'h'] },
    ],
    joints: [{ id: 'top_lid', group: 'arm', axis: '-Y', at: [-20, 0, 20], min: 0, max: 90, now: 0 }],
  },
};
const line = (page) => page.locator('#other-tab');
const reload = (page) => line(page).getByRole('button', { name: 'Reload' });
const sizesAre = (page, w, h) => page.waitForFunction((want) => ['w', 'h'].map((n) => document.querySelector(`#size-${n}`)?.value).join() === want, `${w} mm,${h} mm`);
async function setSize(page, label, value) {
  const box = page.getByLabel(label, { exact: true });
  await box.fill(String(value));
  await box.press('Enter');
}
let second;

test('with one tab the line never shows', async () => {
  const { page } = bench;
  await page.evaluate(() => {
    window.lines = 0;
    new MutationObserver(() => window.lines++).observe(document.querySelector('#other-tab'), { attributes: true });
  });
  await page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) });
  await sizesAre(page, 40, 20);
  await setSize(page, 'Width', 50);
  await sizesAre(page, 50, 20);
  await page.click('#undo');
  await sizesAre(page, 40, 20);
  assert.equal(await line(page).isVisible(), false);
  assert.equal(await page.evaluate(() => window.lines), 0);
});

test('a change in a second tab shows the line in the first, until the second takes it back', async () => {
  const { page } = bench;
  second = await page.context().newPage();
  second.setDefaultTimeout(9000);
  await second.goto(page.url());
  await second.click('#go-on');
  await sizesAre(second, 40, 20);
  await second.getByLabel('top lid', { exact: true }).fill('30');
  await second.waitForFunction(() => JSON.parse(localStorage.getItem('talk-cad')).part.joints[0].now === 30);
  await wait(300);
  assert.equal(await line(page).isVisible(), false, 'a turned joint is no other part');
  await setSize(second, 'Width', 60);
  await line(page).waitFor();
  assert.equal(await line(page).locator('span').innerText(), LINE);
  assert.equal(await reload(page).isVisible(), true);
  assert.equal(await line(second).isVisible(), false);
  await second.click('#undo');
  await line(page).waitFor({ state: 'hidden' });
});

test('a change in the first tab replaces that part, and Undo brings it back', async () => {
  const { page } = bench;
  await setSize(second, 'Width', 60);
  await line(page).waitFor();
  await setSize(page, 'Height', 25);
  await line(page).waitFor({ state: 'hidden' });
  await sizesAre(page, 40, 25);
  await page.click('#undo');
  await sizesAre(page, 40, 20);
  await page.click('#undo');
  await sizesAre(page, 60, 20);
});

test('Reload goes on with the part of the other tab', async () => {
  const { page } = bench;
  await setSize(second, 'Width', 70);
  await line(page).waitFor();
  await reload(page).click();
  await sizesAre(page, 70, 20);
  assert.equal(await line(page).isVisible(), false);
});

test('a new part begun over the example keeps the part of the other tab as an undo step', async () => {
  const { page } = bench;
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.locator('#sample-tag').waitFor();
  await setSize(second, 'Width', 80);
  await wait(300);
  assert.equal(await line(page).isVisible(), false, 'nothing of their own is on screen');
  await page.click('#new');
  await page.click('#undo');
  await sizesAre(page, 80, 20);
});

test('during a recording the line has no button, as a reload would end it', async () => {
  const { page } = bench;
  await page.bringToFront();
  await setSize(second, 'Width', 90);
  await reload(page).waitFor();
  await page.click('#talk');
  await page.waitForFunction(() => document.querySelector('.clock')?.textContent === '0:01');
  assert.equal(await line(page).isVisible(), true, 'the line was there already, and stays');
  assert.equal(await reload(page).isVisible(), false);
  assert.deepEqual(bench.errors, []);
});
