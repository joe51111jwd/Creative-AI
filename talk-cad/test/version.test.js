import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test as unit } from 'node:test';
import { versionText } from '../src/version.js';
import { bench, openPage, test, text, until } from './page.js';

const at = (...a) => new Date(2026, 11, ...a).getTime();

unit('an update from today shows its time, an older one its date too', () => {
  const now = new Date(at(28, 20, 0));
  assert.match(versionText({ number: 30, updated: at(28, 18, 58) }, undefined, now), /^Version 30, updated at 6:58\sPM$/);
  assert.match(versionText({ number: 30, updated: at(27, 18, 58) }, undefined, now), /^Version 30, updated Dec 27, 6:58\sPM$/);
});

unit('a newer update asks for a reload', () => {
  const now = new Date(at(28, 20, 0));
  assert.match(versionText({ number: 30, updated: at(28, 18, 58) }, { number: 31, updated: at(28, 19, 4) }, now), /^Version 31 is out, updated at 7:04\sPM\. Reload to use it\.$/);
});

openPage();

test('the page shows the version it runs, counted from the updates to this folder', async () => {
  await until(() => !document.querySelector('#version').hidden);
  const count = execFileSync('git', ['rev-list', '--count', 'HEAD', '--', '.'], { encoding: 'utf8' }).trim();
  assert.match(await text('#version'), new RegExp(`^Version ${count}, updated `));
});

test('an update that lands while the page is open is announced', async () => {
  await bench.page.route('**/rec/info', async (route) => {
    const info = await (await route.fetch()).json();
    await route.fulfill({ json: { ...info, number: info.number + 1, updated: Date.now() } });
  });
  await bench.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await until(() => /is out, updated at .*Reload to use it/.test(document.querySelector('#version').textContent));
});

test('the page logged no errors', () => assert.deepEqual(bench.errors, []));
