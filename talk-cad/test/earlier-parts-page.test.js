// A finished part is still there when its undo steps are gone.
import assert from 'node:assert/strict';
import { bench, dimsAre, openPage, size, steps, test, text, until } from './page.js';

openPage();

const names = () => bench.page.locator('#earlier-list span').allTextContents();
const kept = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part);
const listed = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad-earlier') ?? '[]'));
async function type(words) {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
}
async function make(name, w) {
  const part = {
    name,
    params: { w: { value: w, unit: 'mm', source: 'said', label: 'Width' } },
    features: [
      { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 20 } },
      { id: 'h', type: 'hole', axis: '-Z', at: [0, 0, 10], d: 5 },
    ],
  };
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await dimsAre(`${w} mm`, '20 mm', '10 mm');
}
async function setWidth(value) {
  await size('Width').fill(String(value));
  await size('Width').press('Enter');
  await until((v) => JSON.parse(localStorage.getItem('talk-cad')).part.params.w.value === v, value);
}
async function openList() {
  await bench.page.click('#save > summary');
  if (!(await bench.page.locator('#earlier').evaluate((list) => list.open))) await bench.page.click('#earlier > summary');
}

const NOTE = 'The last 10 parts, kept in this browser without their pictures. Save a project to keep one for good.';
async function noteShown() {
  assert.equal(await bench.page.locator('#earlier-note').isVisible(), true);
  assert.equal(await text('#earlier-note'), NOTE);
}

test('the example is never listed', async () => {
  await until(() => document.querySelector('#steps li'));
  await bench.page.click('#save > summary');
  assert.equal(await bench.page.locator('#earlier').isVisible(), false);
  await bench.page.click('#save > summary');
  await make('Shelf block', 55);
  assert.deepEqual(await listed(), []);
  for (const words of ['go on with the last one', 'show my earlier parts']) {
    await type(words);
    assert.equal(await text('#said'), 'There is no earlier part in this browser yet.');
    assert.equal(await bench.page.locator('#save').getAttribute('open'), null);
    await type('zoom in');
  }
  await dimsAre('55 mm', '20 mm', '10 mm');
});

test('a part left 25 changes ago is listed after a reload, and opens with its sizes and steps', async () => {
  await type('new part');
  await until(() => !document.querySelector('#steps li'));
  await make('Door stop', 80);
  for (let w = 81; w <= 105; w++) await setWidth(w);
  await bench.page.reload();
  await dimsAre('105 mm', '20 mm', '10 mm');
  await openList();
  assert.deepEqual(await names(), ['Shelf block']);
  await noteShown();
  assert.equal(await bench.page.locator('#save > div').evaluate((menu) => menu.scrollWidth <= menu.clientWidth), true);
  if (process.env.SHOTS) await bench.page.screenshot({ path: `${process.env.SHOTS}/earlier-parts.png` });
  await bench.page.click('#earlier-list button');
  await dimsAre('55 mm', '20 mm', '10 mm');
  assert.equal(await steps(), 2);
  assert.equal(await size('Width').inputValue(), '55 mm');
  assert.equal(await text('#said'), 'Opened Shelf block. Undo brings the last part back.');
  assert.equal(await bench.page.locator('#save').getAttribute('open'), null);
});

test('Undo brings the second part back', async () => {
  await bench.page.click('#undo');
  await dimsAre('105 mm', '20 mm', '10 mm');
  assert.equal(await bench.page.locator('#part-name').inputValue(), 'Door stop');
});

test('leaving the same part twice lists it once', async () => {
  await bench.page.click('#new');
  await bench.page.click('#undo');
  await dimsAre('105 mm', '20 mm', '10 mm');
  await bench.page.click('#new');
  assert.deepEqual((await listed()).map((p) => p.name), ['Door stop', 'Shelf block']);
});

test('the last part and one by its name are opened in words, without Claude, and Undo brings the one before back', async () => {
  const requests = () => bench.asked.length + bench.quick.length;
  const before = requests();
  const opened = async (name, w) => {
    await dimsAre(`${w} mm`, '20 mm', '10 mm');
    assert.equal(await bench.page.locator('#part-name').inputValue(), name);
    assert.equal(await size('Width').inputValue(), `${w} mm`);
  };
  await make('Shelf block', 55);
  await type('open my last part');
  await opened('Door stop', 105);
  assert.equal(await text('#said'), 'Opened Door stop. Undo brings the last part back.');
  await type('Open the shelf block again.');
  await opened('Shelf block', 55);
  await bench.page.click('#undo');
  await opened('Door stop', 105);
  await bench.page.click('#undo');
  await opened('Shelf block', 55);
  await bench.page.waitForTimeout(500); // a request would go out after 100 ms
  assert.equal(requests(), before);
  await type('open my last part');
  await opened('Door stop', 105);
  await bench.page.click('#undo');
  await opened('Shelf block', 55);
  await type('Okay, go on with the last one, please.');
  await opened('Door stop', 105);
  assert.equal(await text('#said'), 'Opened Door stop. Undo brings the last part back.');
  await bench.page.waitForTimeout(500);
  assert.equal(requests(), before);
  await bench.page.click('#new');
  assert.deepEqual((await listed()).map((p) => p.name), ['Door stop', 'Shelf block']);
});

test('the list opens in words, without Claude, and a name can be typed next', async () => {
  const requests = () => bench.asked.length + bench.quick.length;
  const before = requests();
  await type('show my earlier parts');
  await bench.page.locator('#earlier-list').waitFor();
  assert.deepEqual(await names(), ['Door stop', 'Shelf block']);
  assert.equal(await text('#said'), 'There are 2 earlier parts in this browser. Say “open the” and a name to open one.');
  assert.equal(await bench.page.evaluate(() => document.activeElement.id), 'words');
  await bench.page.waitForTimeout(500); // a request would go out after 100 ms
  assert.equal(requests(), before);
  await type('open the shelf block');
  await dimsAre('55 mm', '20 mm', '10 mm');
  assert.equal(await bench.page.locator('#save').getAttribute('open'), null);
  await bench.page.click('#undo');
  await until(() => !document.querySelector('#steps li'));
});

const rows = () => bench.page.locator('#earlier-list li').evaluateAll((all) => all.map((li) => li.querySelector('span, p').textContent));
const focused = () => bench.page.evaluate(() => document.activeElement.textContent);
const remove = (name) => bench.page.getByRole('button', { name: new RegExp(`^Remove ${name}`) }).click();

test('a removed part comes back to its place with all it held, also after a reload', async () => {
  const before = await listed();
  await bench.page.click('#save > summary');
  for (const [name, after] of [['Shelf block', ['Door stop', 'Shelf block removed']], ['Door stop', ['Door stop removed', 'Shelf block']]]) {
    await remove(name);
    assert.deepEqual(await rows(), after);
    assert.equal(await focused(), 'Bring it back');
    await noteShown();
    await bench.page.keyboard.press('Enter');
    assert.deepEqual(await rows(), ['Door stop', 'Shelf block']);
    assert.match(await focused(), new RegExp(`^${name}`));
    assert.deepEqual(await listed(), before);
  }
  await bench.page.reload();
  await until(() => document.querySelector('#save'));
  await openList();
  await bench.page.locator('#earlier-list button', { hasText: 'Shelf block' }).click();
  await dimsAre('55 mm', '20 mm', '10 mm');
  assert.equal(await steps(), 2);
  await bench.page.click('#undo');
  await until(() => !document.querySelector('#steps li'));
});

test('without room the row says that the part cannot come back', async () => {
  const before = await listed();
  await openList();
  await remove('Shelf block');
  await bench.page.evaluate(() => {
    const [one] = JSON.parse(localStorage.getItem('talk-cad-earlier'));
    const ten = Array.from({ length: 10 }, (_, n) => ({ ...one, time: one.time + n, part: { ...one.part, name: `Other ${n}` } }));
    localStorage.setItem('talk-cad-earlier', JSON.stringify(ten));
  });
  await bench.page.click('#earlier-back');
  assert.equal(await text('#earlier-removed'), 'Shelf block removed. There is no room to bring it back.');
  assert.equal(await focused(), 'Bring it back');
  assert.equal((await listed()).length, 10);
  await bench.page.evaluate((parts) => localStorage.setItem('talk-cad-earlier', JSON.stringify(parts)), before);
  await bench.page.click('#save > summary');
  await bench.page.click('#save > summary');
  await until(() => document.querySelectorAll('#earlier-list li').length === 2);
  await bench.page.click('#save > summary');
});

test('Remove takes one off the list, for good once the menu is closed', async () => {
  await openList();
  await remove('Door stop');
  assert.deepEqual(await rows(), ['Door stop removed', 'Shelf block']);
  await remove('Shelf block');
  assert.deepEqual(await rows(), ['Shelf block removed']);
  assert.equal(await bench.page.locator('#earlier-back').isVisible(), true);
  assert.deepEqual(await listed(), []);
  await bench.page.click('#save > summary');
  await bench.page.click('#save > summary');
  await until(() => document.querySelector('#earlier').hidden);
  assert.deepEqual(await listed(), []);
  await bench.page.click('#save > summary');
});

test('with full storage the earlier parts make room for the part on screen', async () => {
  await make('Big block', 60);
  await bench.page.click('#new');
  await make('Small block', 30);
  await bench.page.evaluate(() => {
    localStorage.removeItem('talk-cad-undo');
    for (let size = 1 << 22, n = 0; size >= 1; size >>= 1) {
      try {
        while (true) {
          localStorage.setItem(`filler-${n}`, 'x'.repeat(size));
          n++;
        }
      } catch { /* full for this size */ }
    }
  });
  await bench.page.fill('#part-name', `${'Long '.repeat(15)}block`);
  await bench.page.press('#part-name', 'Tab');
  await until(() => JSON.parse(localStorage.getItem('talk-cad')).part.name.startsWith('Long'));
  assert.equal((await kept()).params.w.value, 30);
  assert.deepEqual(await listed(), []);
  assert.equal(await bench.page.locator('#problem').isVisible(), false);
});

test('the start page has a button that opens the list, for as long as there are parts in it', async () => {
  const { page } = bench;
  const button = page.locator('#earlier-here');
  const otherTab = await page.context().newPage();
  await otherTab.route('**/blank', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await otherTab.goto(new URL('/blank', page.url()).href);
  const store = (parts) => otherTab.evaluate((list) => localStorage.setItem('talk-cad-earlier', JSON.stringify(list)), parts);
  const entry = (name, w, time) => ({
    name,
    time,
    part: { name, params: {}, features: [{ id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w, h: 20 } }] },
    talk: [],
  });
  await page.evaluate(() => localStorage.clear());
  await store([entry('Phone stand', 70, 2000), entry('Cable clip', 40, 1000)]);
  await button.waitFor();
  await page.reload();
  await button.waitFor();
  await button.click();
  await until(() => document.activeElement.closest('#earlier-list'));
  assert.deepEqual(await names(), ['Phone stand', 'Cable clip']);
  assert.match(await focused(), /^Phone stand/);
  const inView = await page.locator('#earlier').evaluate((list) => {
    const { top, bottom } = list.getBoundingClientRect();
    return top >= 0 && bottom <= innerHeight;
  });
  assert.equal(inView, true);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/earlier-here.png` });
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#save').getAttribute('open'), null);
  assert.equal(await focused(), 'Earlier parts');
  await button.click();
  await page.locator('#earlier-list button', { hasText: 'Cable clip' }).click();
  await dimsAre('40 mm', '20 mm', '10 mm');
  assert.equal(await page.locator('#save').getAttribute('open'), null);
  await store([]);
  await button.waitFor({ state: 'hidden' });
  await page.reload();
  await dimsAre('40 mm', '20 mm', '10 mm');
  assert.equal(await button.isVisible(), false);
  await otherTab.close();
});
