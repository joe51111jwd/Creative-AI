// Once enough sides are known the model is compared one time with the six best of them together.
import assert from 'node:assert/strict';
import { bench, dimsAre, idle, openPage, speak, steadyCamera, test, until, wait } from './page.js';

openPage(steadyCamera);

const SIDES = ['front', 'back', 'left', 'right', 'top', 'bottom']; // enough are known only with the last
const block = (w) => ({ feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w, h: 20 } } });
const seen = (side) => [{ say: 'Noted.' }, { seen: [{ picture: 1, side, open: false, pieces: ['body'], sure: true }] }];
const together = () => bench.asked.filter((a) => a.images === 7);
const sentWith = (words) => bench.asked.find((a) => a.prompt.split('NEW words:\n')[1]?.includes(words));
const newest = () => bench.page.evaluate(() => [...document.querySelectorAll('#views img')].at(-1)?.src);

async function show(picture) {
  const before = await newest();
  await bench.page.evaluate((n) => (window.side = n), picture);
  await until((src) => [...document.querySelectorAll('#views img')].at(-1)?.src !== src, before);
}
async function sent(words) {
  await speak(words);
  for (let i = 0; i < 160 && !sentWith(words); i++) await wait(50);
  assert.ok(sentWith(words), `"${words}" is sent`);
}

test('six known sides go with the model in one request, and words said meanwhile are answered at once', async () => {
  bench.answers = [[{ say: 'A block.' }, block(77)]];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await until(() => document.querySelector('#views img')); // or each side would be named before its picture is kept
  await sent('It is a plain block');
  await dimsAre('77 mm', '20 mm', '10 mm');
  for (const [i, side] of SIDES.entries()) {
    await show(4 + i);
    assert.equal(together().length, 0, `not before the ${side}`);
    bench.answers = [seen(side), ...(side === 'bottom' ? [[{ wait: 12000 }, { say: 'It matches.' }], [{ say: 'Wider.' }, block(90)]] : [])];
    await sent(`it has corner number ${i + 1}`);
    if (side !== 'bottom') await idle();
  }
  for (let i = 0; i < 160 && !together().length; i++) await wait(50);
  const [check] = together();
  assert.ok(check, `one goes out: ${bench.asked.map((a) => a.images)}`);
  assert.match(check.prompt, /whether the model matches the real part/);
  const captions = check.prompt.split('---- PICTURES ----')[1].split('---- NOW ----')[0];
  for (const side of SIDES) assert.equal(captions.split(`seen as the ${side}, closed`).length, 2, captions);
  assert.match(captions, /7\. .*MODEL/);
  assert.ok(!captions.includes('The camera right now'), captions);

  await sent('make the block wider');
  await dimsAre('90 mm', '20 mm', '10 mm');
  assert.ok(Date.now() - check.at < 12000, 'the comparison was still going on');
});

test('later sides go in as before, without another such request', async () => {
  await wait(Math.max(0, together()[0].at + 13000 - Date.now()));
  const from = bench.asked.length;
  await show(10);
  for (let i = 0; i < 200 && bench.asked.length === from; i++) await wait(50);
  assert.match(bench.asked[from].prompt, /No new words: they/);
  await wait(4000); // longer than from one request to the next
  assert.equal(together().length, 1);
  assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []);
});
