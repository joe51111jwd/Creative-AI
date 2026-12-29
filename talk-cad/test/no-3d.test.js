// A browser with graphics acceleration off: the page says so, and nothing on it looks as if it works.
import assert from 'node:assert/strict';
import { bench, openPage, test, text, until } from './page.js';

openPage();

const usable = (page) => page.locator('button:enabled, input:enabled').count();

test('with 3D the page starts', async () => {
  await until(() => document.querySelector('#engine').textContent === '' && document.querySelector('.dim'));
  for (const id of ['#talk', '#start', '#example', '#words']) assert.equal(await bench.page.locator(id).isEnabled(), true, id);
  assert.deepEqual(bench.errors, []);
});

test('without 3D it says what helps, and every button and box is off', async () => {
  const page = (bench.page = await bench.page.context().newPage());
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
      return /^webgl2?$/.test(kind) ? null : real.call(this, kind, ...rest);
    };
  });
  await page.goto(new URL('./', page.context().pages()[0].url()).href);
  await until(() => !document.querySelector('#engine').textContent.startsWith('Loading'));
  assert.equal(await text('#engine'), 'This browser cannot show 3D. Turn on graphics acceleration in the browser settings, then reload this page.');
  for (const id of ['#talk', '#start', '#example', '#words', '#mic']) assert.equal(await page.locator(id).isDisabled(), true, id);
  assert.equal(await usable(page), 0);
  assert.deepEqual(errors, ['The browser cannot show 3D']);
});

test('any other failure of the view is not taken for that one', async () => {
  const kept = await bench.page.context().pages()[0].evaluate(async () => {
    const { No3D, createViewer } = await import('/src/viewer.js');
    const canvas = document.createElement('canvas');
    canvas.getContext('webgl2').getExtension = () => {
      throw new Error('something else');
    };
    try {
      createViewer({ canvas, ruler: document.createElement('canvas'), labels: document.createElement('div') });
    } catch (e) {
      return [e instanceof No3D, e.message];
    }
  });
  assert.deepEqual(kept, [false, 'something else']);
});
