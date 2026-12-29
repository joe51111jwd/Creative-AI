// After Stop: what is still begun in the time that is left, and what the person who waits is shown.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bench, dimsAre, idle, openPage, speak, steadyCamera, test, text, until, wait } from './page.js';

openPage(steadyCamera);
const HOME = process.env.TALK_CAD_RECORDINGS;
const kept = () => JSON.parse(readFileSync(path.join(HOME, readdirSync(HOME).sort().at(-1), 'project.json'), 'utf8')).part.features.map((f) => f.id);
const block = [{ say: 'A block.' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 60, h: 20 } } }];
const hole = (id, x) => ({ feature: { id, type: 'hole', axis: '-Z', at: [x, 0, 10], d: 5 } });
const looks = () => bench.asked.filter((a) => /No new words: they/.test(a.prompt)).length;
const checks = () => bench.asked.filter((a) => /whether the model matches the real part/.test(a.prompt)).length;
const saved = () => until(() => /Watch it back/.test(document.querySelector('#record').textContent));
const seconds = async () => Number(/at most (\d+) seconds? left/.exec(await text('.time-left'))[1]);
async function asked(count, from) {
  for (let i = 0; i < 200 && count() === from; i++) await wait(50);
  assert.equal(count(), from + 1);
}
async function show(side) {
  const before = await bench.page.locator('#views button').count();
  await bench.page.evaluate((n) => (window.side = n), side);
  await until((n) => document.querySelectorAll('#views button').length > n, before);
}
// Records a block, and returns with words being worked on that change it, and another side kept but not studied.
async function keepOneMore() {
  const again = bench.page.getByRole('button', { name: 'All recordings' });
  if (await again.count()) await again.click();
  await bench.page.evaluate(() => (window.side = 0));
  await bench.page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent === '0:01');
  await show(1);
  bench.answers = [block];
  bench.looks = [];
  await speak('A small block.');
  await dimsAre('60 mm', '20 mm', '10 mm');
  await until(() => document.querySelector('#rough-tag').hidden);
  await idle();
  bench.answers = [[{ wait: 5000 }, { say: 'A hole.' }, hole('h', 0)]];
  const from = bench.asked.length;
  await speak('there is a hole in the middle');
  for (let i = 0; i < 100 && bench.asked.length === from; i++) await wait(50);
  await show(2);
}

test('with too little time left nothing more is asked for, and it is saved right away', async () => {
  await keepOneMore();
  const [look, check] = [looks(), checks()];
  await bench.page.click('#stop-recording');
  await until(() => /^Working on what you said, at most \d+ seconds left$/.test(document.querySelector('.time-left')?.textContent));
  // As if the words had taken all but the last moment, less than any answer needs.
  await bench.page.evaluate(() => {
    const now = Date.now.bind(Date);
    const by = Number(/\d+/.exec(document.querySelector('.time-left').textContent)[0]) * 1000 - 7000;
    Date.now = () => now() + by;
  });
  await saved();
  assert.equal(looks(), look);
  assert.equal(checks(), check);
  assert.deepEqual(kept(), ['body', 'h'], 'the last words are in it');
});

test('with enough time both are asked for, the seconds go down, and a second press ends it at once', async () => {
  await keepOneMore();
  const [look, check] = [looks(), checks()];
  bench.looks = [[{ wait: 4000 }, { say: 'Another hole.' }, hole('side', 20)]];
  await bench.page.click('#stop-recording');
  await asked(looks, look);
  await until(() => /^Studying the last sides, at most \d+ seconds left$/.test(document.querySelector('.time-left')?.textContent));
  const first = await seconds();
  assert.ok(first > 40 && first <= 90, `${first}`);
  const aloud = await text('.bar-rec .aloud-only');
  assert.match(aloud, /^Studying the last sides, at most \d+ seconds left$/);
  await wait(2200);
  const later = await seconds();
  assert.ok(later < first && later >= first - 4, `${first}, then ${later}`);
  assert.equal(await text('.bar-rec .aloud-only'), aloud, 'not every second is read aloud');
  assert.equal(await bench.page.locator('.time-left').getAttribute('aria-hidden'), 'true');
  bench.answers = [[{ wait: 30000 }, { say: 'It matches.' }]];
  await asked(checks, check);
  await until(() => /^Comparing with the pictures, at most \d+ seconds left$/.test(document.querySelector('.time-left')?.textContent));
  const pressed = Date.now();
  await bench.page.click('#stop-recording');
  await saved();
  assert.ok(Date.now() - pressed < 5000, `${Date.now() - pressed} ms`);
  assert.deepEqual(kept(), ['body', 'h', 'side']);
});
