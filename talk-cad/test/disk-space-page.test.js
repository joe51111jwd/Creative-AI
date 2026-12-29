// A recording on an almost full disk says so before it is full, and stops saying it when there is room again.
import assert from 'node:assert/strict';
import { bench, openPage, test, text, until } from './page.js';

openPage(() => {
  const real = window.setInterval.bind(window);
  window.setInterval = (run, ms, ...more) => real(run, ms === 60000 ? 1000 : ms, ...more); // a minute is long for a test
}, { build: false });

test('an almost full disk is named while recording, until there is room again', async () => {
  const { page } = bench;
  let free = 60e6;
  const small = async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), free } });
  };
  await page.route('**/rec/new', small);
  await page.route('**/rec/info', small);
  await page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent > '0:00');
  await page.waitForFunction(() => /The disk is almost full/.test(document.querySelector('#problem').innerText), null, { timeout: 20000 });
  assert.match(await text('#problem'), /The disk is almost full: (about \d minutes? of|less than a minute of) recording still fits?\. Stop and save, or free some space\./);
  free = 500e9;
  await until(() => document.querySelector('#problem').hidden);
  await page.click('#stop-recording');
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_/.test(e)), []));
