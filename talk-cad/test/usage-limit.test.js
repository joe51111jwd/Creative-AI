// The plan's usage limit is reached in the middle of a session: the page says when
// it ends, keeps what is said, and goes on by itself once Claude answers again.
import assert from 'node:assert/strict';
import { bench, dimsAre, openPage, speak, test, text, until, wait } from './page.js';

// The minutes until the next try pass in seconds here.
openPage(() => {
  const real = window.setTimeout;
  window.setTimeout = (run, ms, ...rest) => real(run, ms > 60000 ? ms / 60 : ms, ...rest);
});
const PAUSE = 5000;
const requests = () => bench.asked.length + bench.begun.length;
const hour = (new Date().getHours() + 2) % 24; // more than one pause away
const time = `${hour % 12 || 12}${hour < 12 ? 'am' : 'pm'}`;
const usedUp = () => Object.assign(new Error(`You've hit your limit · resets ${time}`), { code: 'usage_limit' });
const block = [{ say: 'A block.' }, { param: 'w', value: 77, source: 'said' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 20 } } }];

test('it says when the limit ends, and tries once each time', async () => {
  bench.down = usedUp();
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await speak('This is a flat block.');
  await bench.page.locator('#retry').waitFor();
  assert.ok((await text('#problem')).includes(`It is back at ${time}.`), await text('#problem'));
  const sent = requests();
  for (let i = 0; i < 120 && requests() === sent; i++) await wait(100);
  assert.equal(requests(), sent + 1);
  await speak('It is seventy seven long.');
  await wait(PAUSE / 2);
  assert.equal(requests(), sent + 1);
  assert.ok((await text('#problem')).includes(`It is back at ${time}.`));
});

test('once the limit is over, what they said is answered without a press', async () => {
  const from = bench.asked.length;
  bench.answers = [block];
  bench.down = null;
  await dimsAre('77 mm', '20 mm', '10 mm');
  assert.match(bench.asked[from].prompt, /NEW words:\nThis is a flat block\.\nIt is seventy seven long\./);
  await until(() => document.querySelector('#problem').hidden);
});

test('saying "try again" asks at once, like the button', async () => {
  bench.down = usedUp();
  await speak('It has a rib on top.');
  await bench.page.locator('#retry').waitFor();
  const sent = requests();
  await speak('try again');
  for (let i = 0; i < 20 && requests() === sent; i++) await wait(50); // well within the pause
  assert.equal(requests(), sent + 1);
  assert.ok((await text('#problem')).includes(`It is back at ${time}.`));
  const from = bench.asked.length;
  bench.down = null;
  await speak('try again');
  for (let i = 0; i < 20 && bench.asked.length === from; i++) await wait(50);
  assert.match(bench.asked[from].prompt, /NEW words:\nIt has a rib on top\./);
  assert.doesNotMatch(bench.asked[from].prompt.split('NEW words:')[1], /try again/i);
  await until(() => document.querySelector('#problem').hidden);
});

test('New part ends the tries', async () => {
  bench.down = usedUp();
  await speak('It has a hole in the middle.');
  await bench.page.locator('#retry').waitFor();
  await bench.page.click('#new');
  const sent = requests();
  await wait(PAUSE + 1500);
  assert.equal(requests(), sent);
});
