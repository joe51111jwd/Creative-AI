// A saved project brings the pictures of the part back when it is opened again.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bench, idle, openPage, steps, test, until, wait } from './page.js';

openPage();

const pictures = (n) => until((want) => document.querySelectorAll('#views img').length === want, n);
const loaded = () => until(() => [...document.querySelectorAll('#views img')].every((img) => img.naturalWidth === 1280));
const open = (project) => bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) });
const nameIs = (name) => until((n) => document.querySelector('#part-name').value === n, name);
const renamed = (name) => ({ ...project, part: { ...project.part, name } });
async function storageHoldsNone() {
  const all = await bench.page.evaluate(() => JSON.stringify({ ...localStorage }));
  assert.ok(!all.includes(project.pictures[0].blob.slice(0, 40)));
  assert.equal(await bench.page.evaluate(() => typeof JSON.parse(localStorage.getItem('talk-cad')).pictures), 'string', 'only their mark');
}
let project;

test('two photos are there again after saving, New part and opening the file', async () => {
  const { page } = bench;
  bench.looks = [[{ say: 'A peg.' }, { feature: { id: 'peg', type: 'cylinder', d: 6, h: 6, at: [0, 0, 0], axis: 'Z' } }, { seen: [{ picture: 1, side: 'front', open: false, pieces: ['peg'], sure: true }] }]];
  await page.setInputFiles('#photo', [1, 2].map((i) => `example/${i}.jpg`));
  await pictures(2);
  await until(() => document.querySelectorAll('#steps li').length === 1);
  await idle();
  await page.locator('#save').evaluate((d) => (d.open = true));
  const saved = page.waitForEvent('download');
  await page.click('[data-save=json]');
  project = JSON.parse(readFileSync(await (await saved).path(), 'utf8'));
  assert.equal(project.pictures.length, 2);

  await page.click('#new');
  await pictures(0);
  await open(project);
  await pictures(2);
  await loaded();
  assert.equal(await steps(), 1);
  await page.locator('#compare').waitFor();
  await storageHoldsNone();
});

test('Compare sends them, with what was seen in them', async () => {
  const from = bench.asked.length;
  await bench.page.click('#compare');
  for (let i = 0; i < 100 && bench.asked.length === from; i++) await wait(50);
  const { prompt, pictures: sent } = bench.asked[from];
  assert.match(prompt, /whether the model matches/);
  assert.match(prompt, /seen as the front/);
  assert.ok(sent.length >= 2, `${sent.length} pictures`);
  await idle();
});

test('an old file without pictures opens as before', async () => {
  const { pictures: _, ...old } = renamed('Old');
  await open(old);
  await nameIs('Old');
  await pictures(0);
  assert.equal(await steps(), 1);
});

test('a broken picture is skipped, and the part and the other picture are there', async () => {
  const [good, other] = project.pictures;
  await open({ ...renamed('Broken'), pictures: [null, { ...other, blob: '%%%' }, { ...other, blob: btoa('no picture') }, good] });
  await nameIs('Broken');
  await pictures(1);
  await loaded();
  assert.equal(await steps(), 1);
  await storageHoldsNone();
  assert.equal(await bench.page.locator('#save-result').textContent().then((t) => /not a Talk CAD project/.test(t)), false);
  assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []);
});
