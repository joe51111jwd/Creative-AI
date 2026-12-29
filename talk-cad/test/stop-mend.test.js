// After Stop: a design made from words alone still gets its one check, if the kernel warns of something and there is time.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bench, gate, openPage, speak, test, text, until, wait } from './page.js';

openPage();
const HOME = process.env.TALK_CAD_RECORDINGS;
const slabAt = () => JSON.parse(readFileSync(path.join(HOME, readdirSync(HOME).sort().at(-1), 'project.json'), 'utf8')).part.features.find((f) => f.id === 'slab').at[0];
const block = (id, x, more) => ({ feature: { id, type: 'extrude', depth: 20, at: [x, 0, 0], shape: { kind: 'rect', w: 40, h: 20 }, ...more } });
const slab = (x) => block('slab', x, { group: 'slab' });
const repaired = [{ say: 'I see nothing to mend.' }]; // an overlap has its one repair before any check
const checks = (from) => bench.asked.slice(from).filter((a) => /They asked you to check the design/.test(a.prompt));
const saved = () => until(() => /Watch it back/.test(document.querySelector('#record').textContent));
const pressStop = () => bench.page.click('#stop-recording');

// Says what to make, with the second piece at `x`, and presses Stop while that is still being answered.
async function stopEarly(x, ...after) {
  const again = bench.page.getByRole('button', { name: 'All recordings' });
  if (await again.count()) await again.click();
  await bench.page.click('#talk');
  await until(() => document.querySelector('.clock')?.textContent === '0:01');
  const from = bench.asked.length;
  const held = gate();
  bench.answers = [[{ say: 'A block.' }, block('base', 0)], [{ say: 'Two pieces.' }, block('base', 0), slab(x), { wait: held.opened }, { wait: 800 }], ...after];
  await speak('Make me two blocks.');
  await until(() => document.querySelectorAll('#steps li').length === 2);
  await pressStop();
  await until(() => /at most \d+ seconds left$/.test(document.querySelector('.time-left')?.textContent));
  return { from, held };
}

test('with too little time left the design is not checked', async () => {
  const { from, held } = await stopEarly(30, repaired);
  await bench.page.evaluate(() => {
    const now = Date.now.bind(Date);
    const by = Number(/\d+/.exec(document.querySelector('.time-left').textContent)[0]) * 1000 - 9000;
    Date.now = () => now() + by;
  });
  held.open();
  await saved();
  assert.equal(checks(from).length, 0);
  assert.equal(slabAt(), 30);
});

test('pieces that run through each other are checked once, and the repair is saved', async () => {
  const check = gate();
  const { from, held } = await stopEarly(30, repaired, [{ wait: check.opened }, { say: 'I moved the slab away.' }, slab(60)]);
  held.open();
  for (let i = 0; i < 180 && !checks(from).length; i++) await wait(50);
  assert.match(checks(from)[0]?.prompt ?? '', /"slab" and the fixed body run through each other/);
  await until(() => /^Checking the design, at most \d+ seconds left$/.test(document.querySelector('.time-left')?.textContent));
  assert.match(await text('.bar-rec .aloud-only'), /^Checking the design/);
  check.open();
  await saved();
  assert.equal(checks(from).length, 1);
  assert.equal(slabAt(), 60);
});

test('a design without warnings is saved without a check', async () => {
  const { from, held } = await stopEarly(60);
  held.open();
  await saved();
  assert.equal(bench.asked.length - from, 2);
});

test('a second press of Stop ends the check at once', async () => {
  const { from, held } = await stopEarly(30, repaired, [{ wait: 30000 }, slab(60)]);
  held.open();
  for (let i = 0; i < 180 && !checks(from).length; i++) await wait(50);
  assert.equal(checks(from).length, 1);
  const pressed = Date.now();
  await pressStop();
  await saved();
  assert.ok(Date.now() - pressed < 5000, `${Date.now() - pressed} ms`);
  assert.equal(slabAt(), 30);
  assert.deepEqual(bench.errors, []);
});
