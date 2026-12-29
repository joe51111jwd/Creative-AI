// One piece plays alone when it is asked for by name, and "play it" plays everything again.
import assert from 'node:assert/strict';
import { bench, idle, openPage, speak, test, until, wait } from './page.js';

openPage();
const block = (id, w, h, depth, more) => ({ feature: { id, type: 'extrude', depth, shape: { kind: 'rect', w, h }, ...more } });
const reads = (want) => until((w) => document.querySelector('#play').textContent === w, want);
// How far each slider gets, the lid's and then the drawer's, while a round goes by.
const ways = (ms = 4500) => bench.page.evaluate((long) => new Promise((ok) => {
  const seen = [...document.querySelectorAll('#joints [type=range]')].map(() => [Infinity, -Infinity]);
  const end = performance.now() + long;
  const look = (t) => {
    document.querySelectorAll('#joints [type=range]').forEach((input, i) => {
      const at = Number(input.value);
      seen[i] = [Math.min(seen[i][0], at), Math.max(seen[i][1], at)];
    });
    if (t > end) ok(seen);
    else requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}), ms);

test('a box with a lid and a drawer that stands a bit open', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  bench.answers = [[
    block('box', 40, 40, 16), block('lid', 40, 40, 4, { group: 'lid', at: [0, 0, 16] }), block('drawer', 20, 20, 8, { group: 'drawer', at: [0, 0, 4] }),
    { joint: { id: 'lid_hinge', group: 'lid', axis: '-X', at: [0, 20, 16], min: 0, max: 90, now: 0 } },
    { joint: { id: 'drawer_slide', type: 'slide', group: 'drawer', axis: '-Y', min: 0, max: 30, now: 12 } },
  ]];
  await speak('It is a box with a lid and a drawer.');
  await until(() => document.querySelectorAll('#joints [type=range]').length === 2);
  await idle();
  await bench.page.locator('#play').waitFor();
});

test('"show me how the lid opens" plays only the lid, and "play it" then plays both, without Claude', async () => {
  const asked = bench.asked.length;
  await speak('Show me how the lid opens.');
  await reads('Stop');
  const [lid, drawer] = await ways();
  assert.ok(lid[0] < 5 && lid[1] > 85, `the lid goes from ${lid}`);
  assert.deepEqual(drawer, [12, 12], 'the drawer stays');
  await speak('Play it.');
  const both = await ways(8000);
  assert.ok(both[0][1] > 85 && both[1][1] > 28, `they go from ${both.join(' and ')}`);
  await reads('Stop');
  await speak('Play only the drawer.');
  await wait(600);
  const [still, out] = await ways();
  assert.equal(still[0], still[1], 'the lid stays where it was on screen');
  assert.ok(out[0] < 2 && out[1] > 28, `the drawer goes from ${out}`);
  await speak('Stop.');
  await reads('Play');
  await wait(2700); // longer than the page waits before it sends words
  const words = bench.asked.slice(asked).map((a) => a.prompt.split('NEW words:\n')[1] ?? '');
  for (const said of ['how the lid opens', 'Play it', 'only the drawer', 'Stop.']) assert.ok(!words.some((text) => text.includes(said)), `not for Claude: ${said}`);
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/ERR_INCOMPLETE_CHUNKED|status of 502|fonts\./.test(e)), []));
