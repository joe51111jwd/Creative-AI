// A piece that is taken out while a comparison is still being thought through does not come back with it.
import assert from 'node:assert/strict';
import { bench, gate, idle, openPage, speak, steadyCamera, test, until, wait } from './page.js';

openPage(steadyCamera);

const box = (id, more) => ({ feature: { id, type: 'extrude', depth: 10, shape: { kind: 'rect', w: 77, h: 40 }, ...more } });
const lid = box('cover', { group: 'lid', at: [0, 0, 10], depth: 4 });
const hinge = { joint: { id: 'lid_hinge', group: 'lid', axis: '-X', at: [0, 20, 10], min: 0, max: 90, now: 0 } };
const peg = (id, x, more) => ({ feature: { id, type: 'extrude', at: [x, 0, 10], depth: 3, shape: { kind: 'rect', w: 3, h: 3 }, ...more } });
const pegs = (y) => [0, 1, 2, 3, 4, 5].map((i) => peg(`peg${i}`, i * 5 - 12, { at: [i * 5 - 12, y, 10] }));
const checks = () => bench.asked.filter((a) => /whether the model matches the real part/.test(a.prompt)).length;
const part = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part);
const shows = (name) => until((n) => Boolean(document.querySelector(`#steps li[data-step="${n}"]`)), name);
const gone = (name) => until((n) => !document.querySelector(`#steps li[data-step="${n}"]`), name);

async function compared(from) {
  for (const end = Date.now() + 25000; checks() === from && Date.now() < end; ) await wait(20);
  assert.equal(checks(), from + 1);
}
// Six changed steps bring a comparison on, which finds more of the lid and one peg. `takeOut` happens before it answers.
async function lateCheck(y, found, takeOut) {
  const { opened, open } = gate();
  const from = checks();
  bench.answers = [[{ say: 'A lid and six pegs.' }, lid, hinge, ...pegs(y)], [{ wait: opened }, peg('lid_knob', 0, { group: 'lid', at: [0, 0, 14] }), hinge, peg(found, 30)]];
  await speak('There is a lid on it, and six pegs');
  await shows('cover');
  await compared(from);
  await takeOut();
  await gone('cover');
  open();
  await shows(found);
  await idle();
  const now = await part();
  assert.deepEqual([now.features.filter((f) => f.group === 'lid'), now.joints], [[], []]);
  return from + 1;
}

test('"remove the lid" said during a slow check keeps every piece of it out', async () => {
  bench.answers = [[{ say: 'A box.' }, box('body')]];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await speak('It is a small flat box');
  await shows('body');
  for (const side of [4, 5, 6]) {
    const before = await bench.page.evaluate((n) => ((window.side = n), [...document.querySelectorAll('#views img')].at(-1)?.src), side);
    await until((src) => [...document.querySelectorAll('#views img')].at(-1)?.src !== src, before);
  }
  for (let seen = -1; seen !== bench.asked.length; ) {
    seen = bench.asked.length;
    await wait(4000);
    await idle();
  }
  await lateCheck(0, 'found_one', () => speak('Remove the lid'));
});

test('so does a lid that Claude takes out because of what they say, and then the model is compared again as it is now', async () => {
  const asked = await lateCheck(8, 'found_two', async () => {
    bench.answers = [[{ remove: 'cover' }, { remove: 'lid_hinge' }]];
    await speak('It turns out there is no lid on this thing');
  });
  await compared(asked);
  assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_/.test(e)), []);
});
