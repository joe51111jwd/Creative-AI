// What was said is on screen again when a part is carried on after a reload, opened from a file or brought back by Undo.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bench, idle, openPage, steps, test, until } from './page.js';

openPage();

const SAID = [['you', 'there is a knob on it'], ['cad', 'A knob.'], ['you', 'there is a peg on it'], ['cad', 'A peg.']];
const cylinder = (id, x) => ({ feature: { id, type: 'cylinder', d: 6, h: 6, at: [x, 0, 0], axis: 'Z' } });
const count = (n) => until((want) => document.querySelectorAll('#steps li').length === want, n);
// Without the stand-in's answer to the looks that follow by themselves, which come when they come.
const log = () => bench.page.evaluate(() => [...document.querySelectorAll('#log li')].map((li) => [li.className, li.textContent]).filter(([, words]) => words !== 'Nothing new.'));
const hints = () => bench.page.locator('#hints').isVisible();
const open = (project) => bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) });
async function type(words, ...answer) {
  bench.answers = [answer];
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
}
async function talk() {
  await bench.page.click('#mic');
  await until(() => document.querySelector('#stage').dataset.mode === 'talk');
}
let project;

test('the start screen shows what was typed there and answered, with both ways to start in reach', async () => {
  const { page } = bench;
  const shown = () => page.locator('#log').isVisible();
  const inView = (sel) => page.locator(sel).evaluate((el) => {
    const { top, bottom } = el.getBoundingClientRect();
    return top >= 0 && bottom <= innerHeight;
  });
  await until(() => !document.querySelector('#sample-tag').hidden && document.querySelectorAll('#steps li').length);
  assert.equal(await shown(), false, 'nothing beside the example');

  await type(SAID[0][1], { say: SAID[1][1] }, cylinder('knob', 0));
  await count(1);
  await idle();
  await type(SAID[2][1], { say: SAID[3][1] }, cylinder('peg', 9));
  await count(2);
  await idle();
  assert.equal(await page.locator('#stage').getAttribute('data-mode'), 'idle');
  assert.deepEqual(await log(), SAID);
  for (const [, words] of SAID) assert.equal(await page.locator('#log').getByText(words, { exact: true }).isVisible(), true, words);
  for (const sel of ['#talk', '#start', '#log li:last-child']) assert.equal(await inView(sel), true, sel);

  const long = 'a long line about the peg '.repeat(40);
  for (const [width, height] of [[1360, 850], [390, 844]]) {
    await page.setViewportSize({ width, height });
    const box = await page.locator('#log').evaluate((list, words) => {
      const li = Object.assign(document.createElement('li'), { className: 'cad', textContent: words });
      list.append(li);
      const { height, top } = list.getBoundingClientRect();
      const box = { height, top, scrolls: list.scrollHeight > list.clientHeight };
      li.remove();
      return box;
    }, long);
    assert.ok(box.height <= 240 && box.scrolls, `${width} wide: ${JSON.stringify(box)}`);
    for (const id of ['#talk', '#start']) {
      const button = await page.locator(id).boundingBox();
      assert.ok(button.y + button.height <= box.top, `${id} stands above the conversation, ${width} wide`);
      await page.click(id, { trial: true });
    }
  }
  await page.setViewportSize({ width: 1360, height: 850 });

  await page.reload();
  await count(2);
  assert.equal(await shown(), true, 'there again after a reload');
  assert.deepEqual(await log(), SAID);
  await page.evaluate(() => (document.body.dataset.record = 'only'));
  assert.equal(await shown(), false, 'not where nothing is built');
  await page.evaluate(() => (document.body.dataset.record = 'live'));

  await page.click('#new');
  await count(0);
  assert.deepEqual(await log(), []);
  assert.equal(await shown(), false);
});

test('after a reload the list shows what was said, and nothing for a step hidden by hand', async () => {
  const { page } = bench;
  await type(SAID[0][1], { say: SAID[1][1] }, cylinder('knob', 0));
  await count(1);
  await idle();
  await type(SAID[2][1], { say: SAID[3][1] }, cylinder('peg', 9));
  await count(2);
  await idle();
  await page.locator('#steps-box').evaluate((d) => (d.open = true));
  await page.locator('#steps li[data-step="peg"]').getByRole('button', { name: 'Hide', exact: true }).click();
  await page.locator('#save').evaluate((d) => (d.open = true));
  const saved = page.waitForEvent('download');
  await page.click('[data-save=json]');
  project = JSON.parse(readFileSync(await (await saved).path(), 'utf8'));
  assert.ok(project.talk.some((t) => /by hand/.test(t.text)), 'Claude still hears of it');

  await page.reload();
  await count(2);
  await talk();
  assert.deepEqual(await log(), SAID);
  assert.equal(await page.locator('#log').isVisible(), true);
  assert.equal(await hints(), false);
});

test('"New part" empties the list and shows the example sentences, and its Undo brings the conversation back', async () => {
  const { page } = bench;
  await page.click('#new');
  await count(0);
  assert.deepEqual(await log(), []);
  assert.equal(await hints(), true);
  await page.click('#undo');
  await count(2);
  assert.deepEqual((await log()).slice(0, 4), SAID);
  assert.equal(await hints(), false);
  await page.click('#redo');
  await count(0);
  assert.ok(!(await log()).some(([who]) => who === 'you'));
});

test('a saved project opens with its conversation, and Undo and Redo swap it', async () => {
  const { page } = bench;
  await page.reload();
  await open(project);
  await count(2);
  await talk();
  assert.deepEqual((await log()).slice(0, 4), SAID);
  assert.equal(await hints(), false);

  const words = 'another one';
  await open({ ...project, talk: [{ who: 'person', text: words }] });
  await until((w) => document.querySelector('#log li')?.textContent === w, words);
  await page.click('#undo');
  assert.deepEqual((await log()).slice(0, 4), SAID);
  await page.click('#redo');
  assert.deepEqual((await log())[0], ['you', words]);
});

test('a part without a conversation has no example sentences beside it', async () => {
  await open({ ...project, talk: [] });
  await until(() => !document.querySelector('#log .you'));
  await bench.page.reload();
  await count(2);
  await talk();
  assert.deepEqual(await log(), []);
  assert.equal(await steps(), 2);
  assert.equal(await hints(), false);
  assert.deepEqual(bench.errors, []);
});
