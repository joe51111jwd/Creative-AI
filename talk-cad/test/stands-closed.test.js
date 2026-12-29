// A thing made from words alone is shown closed, unless they ask to see it open.
import assert from 'node:assert/strict';
import { bench, idle, openPage, speak, test, until, wait } from './page.js';

openPage();

const block = (id, at, depth, more) => ({ feature: { id, type: 'extrude', depth, at, shape: { kind: 'rect', w: 60, h: 40 }, ...more } });
const sketch = [{ say: 'A box.' }, block('box', [0, 0, 0], 20)];
const full = [{ say: 'A box with a lid.' }, block('box', [0, 0, 0], 20), block('cover', [0, 0, 20], 4, { group: 'lid' }),
  { joint: { id: 'lid_hinge', group: 'lid', axis: '-X', at: [0, 20, 20], min: 0, max: 110, now: 45 } }];
const angle = () => bench.page.locator('#joint-lid_hinge').inputValue();

// Says what to make, and gives the angle of the lid once the sketch and the full version are in.
async function made(words, looks = []) {
  await bench.page.click('#new');
  await until(() => !document.querySelector('#steps li'));
  const from = bench.asked.length;
  bench.answers = looks.length ? [sketch] : [sketch, full];
  bench.looks = looks;
  await speak(words);
  await until(() => document.querySelector('#joints li'));
  await idle();
  assert.ok(bench.asked.length >= from + 2);
  return angle();
}

test('a lid that nobody asked to see open ends closed', async () => {
  await bench.page.click('#talk');
  await until(() => document.querySelector('#mic').getAttribute('aria-pressed') === 'true');
  assert.equal(await made('A box with a hinged lid.'), '0');
});

test('it stays as sent when their words ask to see it open', async () => {
  assert.equal(await made('A box with a hinged lid, show it half open.'), '45');
});

test('a part with pictures keeps the angle that was sent', async () => {
  await bench.page.click('#new');
  await bench.page.reload();
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await wait(500);
  assert.equal(await made('This is a box with a hinged lid.', [full]), '45');
  assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_/.test(e)), []);
});
