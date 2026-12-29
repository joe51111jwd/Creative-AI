// A new tab opens empty and offers the last part. A reload brings it back by itself and says that it is their last one.
import assert from 'node:assert/strict';
import { WAITING } from '../scripts/update.mjs';
import { bench, dimsAre, idle, openPage, size, speak, steps, test, text, until, wait } from './page.js';

openPage();
const tag = () => bench.page.locator('#last-tag');
const words = () => text('#last-tag p');
const shown = () => tag().isVisible();
const day = (time, year) => bench.page.evaluate(([t, y]) => new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric', ...(y && { year: 'numeric' }) }), [time, year]);
const storedTime = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).time);
const storeTime = (time) => bench.page.evaluate((t) => localStorage.setItem('talk-cad', JSON.stringify({ ...JSON.parse(localStorage.getItem('talk-cad')), time: t })), time);
async function make(name, w) {
  const part = {
    name,
    params: { w: { value: w, unit: 'mm', source: 'said', label: 'Width' } },
    features: [{ id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 20 } }],
  };
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await dimsAre(`${w} mm`, '20 mm', '10 mm');
}

test('the example and a project they have just opened have no such tag', async () => {
  await until(() => document.querySelector('#steps li'));
  assert.equal(await bench.page.locator('#sample-tag').isVisible(), true);
  assert.equal(await shown(), false);
  await make('Shelf block', 55);
  assert.equal(await shown(), false);
});

test('after a reload the tag names the part and the day it was changed', async () => {
  const time = await storedTime();
  assert.ok(Math.abs(Date.now() - time) < 60000);
  await bench.page.reload();
  await dimsAre('55 mm', '20 mm', '10 mm');
  assert.equal(await words(), `Your last part: Shelf block, changed ${await day(time)}`);
  assert.equal(await bench.page.locator('#sample-tag').isVisible(), false);
  assert.equal(await storedTime(), time, 'opening the page changes nothing');
});

test('a day in another year has its year, and a part stored without a time shows no day', async () => {
  const time = new Date(2020, 4, 6, 12).getTime();
  await storeTime(time);
  await bench.page.reload();
  assert.equal(await words(), `Your last part: Shelf block, changed ${await day(time, true)}`);
  await storeTime(undefined);
  await bench.page.reload();
  assert.equal(await words(), 'Your last part: Shelf block');
});

test('its New part button empties the model, and Undo brings the part back', async () => {
  await bench.page.click('#last-new');
  await until(() => !document.querySelector('#steps li'));
  assert.equal(await shown(), false);
  assert.equal(await text('#said'), 'Started a new part. Undo brings the last one back.');
  await bench.page.reload();
  assert.equal(await shown(), false, 'an empty page');
  await bench.page.click('#undo');
  await dimsAre('55 mm', '20 mm', '10 mm');
  assert.equal(await steps(), 1);
});

test('changing the part takes the tag away', async () => {
  await bench.page.reload();
  await tag().waitFor();
  await size('Width').fill('60');
  await size('Width').press('Enter');
  await dimsAre('60 mm', '20 mm', '10 mm');
  assert.equal(await shown(), false);
});

test('a long name stays whole beside the button on a narrow window', async () => {
  await make('Wall bracket for the long garden hose with a hook on the left and a tray below', 70);
  await bench.page.setViewportSize({ width: 360, height: 780 });
  await bench.page.reload();
  await tag().waitFor();
  const fits = await bench.page.evaluate(() => {
    const box = (sel) => document.querySelector(sel).getBoundingClientRect();
    const [pane, name, button] = ['#pane', '#last-tag p', '#last-new'].map(box);
    const p = document.querySelector('#last-tag p');
    return { inside: name.left >= pane.left && button.right <= pane.right && name.bottom <= pane.bottom, apart: name.right <= button.left, whole: p.scrollWidth <= p.clientWidth };
  });
  assert.deepEqual(fits, { inside: true, apart: true, whole: true });
  await bench.page.setViewportSize({ width: 1360, height: 850 });
});

test('Start talking takes the tag away', async () => {
  await bench.page.click('#talk');
  await until(() => document.querySelector('#stage').dataset.mode === 'talk' && document.querySelector('#mic').getAttribute('aria-pressed') === 'true');
  assert.equal(await shown(), false);
  bench.answers = [[{ say: 'Noted.' }]];
  await speak('it hangs on a wall');
  await until(() => document.querySelector('#said').textContent === 'Noted.');
  await idle();
  assert.equal(await shown(), false);
  assert.deepEqual(bench.errors, []);
});

const goOn = () => bench.page.locator('#go-on');
const earlier = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad-earlier') ?? '[]').map((p) => p.name));
const stored = () => bench.page.evaluate(() => ['talk-cad', 'talk-cad-undo'].map((k) => localStorage.getItem(k)));
const type = async (words) => {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
};
// The tabs before it stay open, as theirs may.
async function newTab(query = '') {
  const page = await bench.page.context().newPage();
  page.setDefaultTimeout(9000);
  page.on('pageerror', (e) => bench.errors.push(String(e)));
  await page.goto(new URL(`./${query}`, bench.page.url()).href);
  await page.evaluate(() => import(document.querySelector('script[src="src/app.js"]').src));
  bench.page = page;
}
async function isEmpty() {
  assert.equal(await steps(), 0);
  assert.equal(await bench.page.inputValue('#part-name'), 'Untitled part');
  assert.equal(await bench.page.locator('#sample-tag').isVisible(), false);
  assert.equal(await bench.page.locator('#log li').count(), 0);
  assert.equal(await goOn().innerText(), 'Go on with Bracket');
}

test('a new tab is empty and offers the last part, also after a reload and the example', async () => {
  await make('Bracket', 40);
  bench.answers = [[{ say: 'It hangs well.' }]];
  await type('it hangs on a wall');
  await until(() => document.querySelector('#said').textContent === 'It hangs well.');
  await idle();
  await size('Width').fill('45');
  await size('Width').press('Enter');
  await dimsAre('45 mm', '20 mm', '10 mm');
  const before = await stored();
  await newTab();
  await isEmpty();
  await bench.page.reload();
  await isEmpty();
  await bench.page.click('#example');
  await bench.page.click('#skip');
  await isEmpty();
  await bench.page.click('#new');
  await isEmpty();
  assert.deepEqual(await stored(), before);
});

const NOTHING_YET = 'There is nothing to save yet.';
const OFFERED = `${NOTHING_YET} “Go on with Bracket” brings that part back, so that it can be saved.`;
const saveResult = () => bench.page.locator('#save-result').textContent();
const kinds = () => bench.page.locator('[data-save]').evaluateAll((all) => all.filter((b) => b.checkVisibility()).map((b) => b.dataset.save));
const openMenu = () => bench.page.locator('#save').evaluate((d) => (d.open = true));
async function savesNothing(want) {
  let files = 0;
  const count = () => files++;
  bench.page.on('download', count);
  await openMenu();
  const shown = await kinds();
  assert.deepEqual(shown, ['step', 'stl', '3mf', 'glb', 'json']);
  for (const kind of shown) {
    await bench.page.evaluate(() => (document.querySelector('#save-result').textContent = ''));
    await bench.page.click(`[data-save="${kind}"]`);
    await until(() => !/^(Preparing.*)?$/.test(document.querySelector('#save-result').textContent));
    assert.equal(await saveResult(), want, kind);
  }
  await wait(300);
  bench.page.off('download', count);
  assert.equal(files, 0);
}

test('the Save menu of the empty page saves nothing and names the last part, and once that is back it saves every kind', async () => {
  await savesNothing(OFFERED);
  await type('save the project');
  await until((t) => document.querySelector('#said').textContent === t, OFFERED);
  const { page } = bench;
  await newTab();
  await goOn().click();
  await dimsAre('45 mm', '20 mm', '10 mm');
  await openMenu();
  for (const kind of await kinds()) {
    const [file] = await Promise.all([bench.page.waitForEvent('download'), bench.page.click(`[data-save="${kind}"]`)]);
    assert.equal(file.suggestedFilename(), `bracket.${kind}`);
    await until(() => /^Saved /.test(document.querySelector('#save-result').textContent));
  }
  await bench.page.close();
  bench.page = page;
});

test('without a last part the Save menu says only that there is nothing yet, and a project of sizes alone is saved', async () => {
  const { page } = bench;
  const context = await page.context().browser().newContext();
  bench.page = await context.newPage();
  await bench.page.goto(new URL('./', page.url()).href);
  await until(() => document.querySelector('#steps li'));
  await bench.page.click('#new');
  await until(() => !document.querySelector('#steps li'));
  await savesNothing(NOTHING_YET);
  const part = { name: 'Sizes', params: { w: { value: 40, unit: 'mm', source: 'said', label: 'Width' } }, features: [] };
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await size('Width').waitFor();
  await openMenu();
  const [file] = await Promise.all([bench.page.waitForEvent('download'), bench.page.click('[data-save=json]')]);
  assert.equal(file.suggestedFilename(), 'sizes.json');
  await bench.page.click('[data-save=step]');
  await until((t) => document.querySelector('#save-result').textContent === t, NOTHING_YET);
  await context.close();
  bench.page = page;
});

test('its button brings back the part, its talk and Undo, and then a reload does', async () => {
  await goOn().click();
  await dimsAre('45 mm', '20 mm', '10 mm');
  assert.equal(await goOn().isVisible(), false);
  assert.equal(await bench.page.inputValue('#part-name'), 'Bracket');
  assert.match(await text('#log'), /it hangs on a wall[^]*It hangs well\./);
  await bench.page.reload();
  await dimsAre('45 mm', '20 mm', '10 mm');
  assert.equal(await goOn().isVisible(), false);
  await bench.page.click('#undo');
  await dimsAre('40 mm', '20 mm', '10 mm');
});

test('something new leaves the last part under Earlier parts, as the other tab has it by then', async () => {
  const first = bench.page;
  await newTab();
  await isEmpty();
  await first.getByLabel('Width', { exact: true }).fill('48');
  await first.getByLabel('Width', { exact: true }).press('Enter');
  await until(() => JSON.parse(localStorage.getItem('talk-cad')).part.params.w.value === 48);
  assert.ok(!(await earlier()).includes('Bracket'));
  bench.answers = [[{ param: 'd', value: 30, unit: 'mm', source: 'said', label: 'Across' }, { feature: { id: 'disc', type: 'extrude', depth: 5, shape: { kind: 'circle', d: 'd' } } }]];
  await type('a disc 30 across');
  await until(() => document.querySelectorAll('#steps li').length === 1);
  await idle();
  assert.equal(await goOn().isVisible(), false);
  assert.equal((await earlier())[0], 'Bracket');
  await bench.page.click('#save > summary');
  await bench.page.click('#earlier > summary');
  await bench.page.locator('#earlier-list button', { hasText: 'Bracket' }).first().click();
  await dimsAre('48 mm', '20 mm', '10 mm');
  assert.match(await text('#log'), /it hangs on a wall/);
});

test('words that still waited for an answer are sent once the part is brought back', async () => {
  await bench.page.evaluate(() => {
    const kept = JSON.parse(localStorage.getItem('talk-cad'));
    kept.talk.push({ who: 'person', text: 'round the top', fresh: true });
    localStorage.setItem('talk-cad', JSON.stringify(kept));
  });
  await newTab();
  const asked = () => bench.asked.filter(({ prompt }) => /round the top/.test(prompt)).length;
  await wait(1000);
  assert.equal(asked(), 0);
  bench.answers = [[{ say: 'Rounded.' }]];
  await goOn().click();
  await until(() => document.querySelector('#said').textContent === 'Rounded.');
  assert.equal(asked(), 1);
});

test('a link to a recording has the last part beneath it, as before', async () => {
  await newTab('?open=20200101-000000');
  await dimsAre('48 mm', '20 mm', '10 mm');
  assert.equal(await goOn().isVisible(), false);
  assert.deepEqual(bench.errors.filter((e) => !/404/.test(e)), []);
});

const picture = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad-picture')));
const pictureKept = () => until(() => JSON.parse(localStorage.getItem('talk-cad-picture'))?.time === JSON.parse(localStorage.getItem('talk-cad')).time);
const LONG = 'Wall bracket for the long garden hose with a hook on the left and a tray below';

test('once the part rests, a new tab has a small picture of it on the button', async () => {
  await make('Bracket', 52);
  assert.equal(await picture(), null, 'not at once');
  await pictureKept();
  const { image } = await picture();
  assert.match(image, /^data:image\/jpeg;/);
  assert.ok(image.length <= 20000, `${image.length} characters`);
  await newTab();
  await isEmpty();
  const seen = await goOn().locator('img').evaluate(async (img) => {
    await img.decode();
    const g = new OffscreenCanvas(img.naturalWidth, img.naturalHeight).getContext('2d');
    g.drawImage(img, 0, 0);
    const { data } = g.getImageData(0, 0, img.naturalWidth, img.naturalHeight);
    const drawn = data.filter((v, i) => i % 4 === 0 && v < 230).length / (data.length / 4);
    return { alt: img.getAttribute('alt'), width: img.getBoundingClientRect().width, drawn };
  });
  assert.equal(seen.alt, '');
  assert.equal(seen.width, 120);
  assert.ok(seen.drawn > 0.1 && seen.drawn < 0.9, `${seen.drawn} of it is the part`);
});

test('the picture and a long name fit in a narrow window', async () => {
  await goOn().click();
  await bench.page.fill('#part-name', LONG);
  await bench.page.press('#part-name', 'Enter');
  await pictureKept();
  await newTab();
  await bench.page.setViewportSize({ width: 360, height: 780 });
  const fits = await bench.page.evaluate(() => {
    const box = (sel) => document.querySelector(sel).getBoundingClientRect();
    const [pane, button, img, name, engine] = ['#pane', '#go-on', '#go-on img', '#go-on span', '#engine'].map(box);
    const inside = (a, b) => a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom;
    return { button: inside(button, pane), img: inside(img, button) && img.width === 120, name: inside(name, button), beside: img.right <= name.left, below: !engine.height || engine.top >= button.bottom };
  });
  assert.deepEqual(fits, { button: true, img: true, name: true, beside: true, below: true });
  await bench.page.setViewportSize({ width: 1360, height: 850 });
});

test('without a picture, or with one of another version, the button has the name alone', async () => {
  const other = { ...(await picture()), time: 1 };
  for (const kept of [null, other]) {
    await bench.page.evaluate((p) => (p ? localStorage.setItem('talk-cad-picture', JSON.stringify(p)) : localStorage.removeItem('talk-cad-picture')), kept);
    await newTab();
    assert.equal(await goOn().innerText(), `Go on with ${LONG}`);
    assert.equal(await goOn().locator('img').isVisible(), false);
  }
});

test('in a full storage the picture makes room for the part, its undo steps and the earlier parts', async () => {
  await goOn().click();
  await pictureKept();
  const list = await earlier();
  const undos = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad-undo')).past.length);
  const before = await undos();
  await bench.page.evaluate(() => {
    let filler = '';
    for (let more = 2 ** 22; more >= 1; more /= 2) {
      try {
        localStorage.setItem('filler', filler + 'x'.repeat(more));
        filler += 'x'.repeat(more);
      } catch {} // half as much may still fit
    }
  });
  await size('Width').fill('53');
  await size('Width').press('Enter');
  await until(() => JSON.parse(localStorage.getItem('talk-cad')).part.params.w.value === 53);
  assert.equal(await undos(), before + 1);
  assert.deepEqual(await earlier(), list);
  assert.equal(await bench.page.locator('#problem').isVisible(), false);
  await bench.page.evaluate(() => localStorage.removeItem('filler'));
});

test('the picture goes with its part', async () => {
  await size('Width').fill('54');
  await size('Width').press('Enter');
  await pictureKept();
  await bench.page.click('#new');
  await until(() => !document.querySelector('#steps li'));
  assert.equal(await picture(), null);
});

const partIs = async (count, ...sizes) => {
  await dimsAre(...sizes);
  assert.equal(await steps(), count);
  assert.equal(await goOn().isVisible(), false);
};
const talkIs = async () => assert.match(await text('#log'), /a plate 50 wide[^]*A plate\.[^]*a peg on it[^]*A peg\./);

test('a reload in the middle of a session brings back the part, its talk, question and undo steps, also through an update', async () => {
  await newTab();
  bench.answers = [
    [{ say: 'A plate.' }, { param: 'w', value: 50, unit: 'mm', source: 'said', label: 'Width' }, { feature: { id: 'plate', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 20 } } }],
    [{ say: 'A peg.' }, { feature: { id: 'peg', type: 'cylinder', d: 6, h: 14, axis: 'Z' } }, { ask: 'How wide is the plate?', params: ['w'] }],
  ];
  await type('a plate 50 wide');
  await partIs(1, '50 mm', '20 mm', '10 mm');
  await idle();
  await type('a peg on it');
  await partIs(2, '50 mm', '20 mm', '14 mm');
  await idle();
  const question = await text('#ask');
  assert.match(question, /How wide is the plate\?/);
  const isBack = async () => {
    await partIs(2, '50 mm', '20 mm', '14 mm');
    await talkIs();
    assert.equal(await text('#ask'), question);
  };
  await bench.page.reload();
  await isBack();

  const address = bench.page.url();
  let waits = 2;
  await bench.page.route(address, (route) => (waits-- > 0 ? route.fulfill({ status: 503, contentType: 'text/html', body: WAITING }) : route.continue()));
  await bench.page.reload();
  assert.equal(await bench.page.title(), 'Talk CAD is updating');
  await isBack();
  await bench.page.unroute(address);
  await bench.page.click('#undo');
  await partIs(1, '50 mm', '20 mm', '10 mm');
  await bench.page.click('#redo');
  await partIs(2, '50 mm', '20 mm', '14 mm');
});

test('a duplicated tab shows the same part', async () => {
  const first = bench.page;
  // A window that a page opens gets a copy of its sessionStorage, as a duplicated tab does.
  const [copy] = await Promise.all([first.waitForEvent('popup'), first.evaluate(() => void window.open(location.href))]);
  bench.page = copy;
  await partIs(2, '50 mm', '20 mm', '14 mm');
  await talkIs();
  await copy.close();
  bench.page = first;
});

test('in words the empty page opens the part it offers, as its button does, and an older one by its own name', async () => {
  await newTab();
  await make('Phone stand', 30);
  await make('Bracket', 40);
  bench.answers = [[{ say: 'It hangs well.' }]];
  await type('it hangs on a wall');
  await until(() => document.querySelector('#said').textContent === 'It hangs well.');
  await idle();
  await size('Width').fill('45');
  await size('Width').press('Enter');
  await partIs(1, '45 mm', '20 mm', '10 mm');
  const before = await stored();
  const older = await bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad-earlier')).filter((p) => p.name === 'Phone stand').slice(0, 1));
  assert.equal(older.length, 1);
  const emptyTab = async (list) => {
    await bench.page.evaluate(([[part, undo], parts]) => {
      localStorage.setItem('talk-cad', part);
      localStorage.setItem('talk-cad-undo', undo);
      localStorage.setItem('talk-cad-earlier', JSON.stringify(parts));
    }, [before, list]);
    await newTab();
    await isEmpty();
  };
  const requests = bench.asked.length;
  for (const list of [older, []]) {
    for (const said of ['go on with the last one', 'open my last part', 'open the bracket']) {
      await emptyTab(list);
      await bench.page.click('#what-to-say');
      assert.match(await text('#sayings'), /open my last part/);
      await type(said);
      await partIs(1, '45 mm', '20 mm', '10 mm');
      assert.equal(await bench.page.inputValue('#part-name'), 'Bracket');
      assert.match(await text('#log'), /it hangs on a wall[^]*It hangs well\./);
      await bench.page.click('#undo');
      await dimsAre('40 mm', '20 mm', '10 mm');
    }
  }
  await emptyTab(older);
  await type('open the phone stand');
  await partIs(1, '30 mm', '20 mm', '10 mm');
  assert.equal(await bench.page.inputValue('#part-name'), 'Phone stand');
  assert.equal((await earlier())[0], 'Bracket');
  assert.equal(bench.asked.length, requests);
});

test('after New part a reload stays empty, also when another tab has saved a part since', async () => {
  const first = bench.page;
  await first.click('#new');
  await until(() => !document.querySelector('#steps li'));
  await first.reload();
  await until(() => !document.querySelector('#undo').disabled);
  assert.equal(await steps(), 0);
  assert.equal(await bench.page.locator('#sample-tag').isVisible(), false);
  await newTab();
  await make('Bracket', 40);
  bench.page = first;
  await first.reload();
  await goOn().waitFor();
  await isEmpty();
});

test('a browser that refuses to keep the mark brings the part back at every opening', async () => {
  await bench.page.context().addInitScript(() => Object.defineProperty(window, 'sessionStorage', { get() { throw new DOMException('refused', 'SecurityError'); } }));
  await newTab();
  await partIs(1, '40 mm', '20 mm', '10 mm');
  await bench.page.reload();
  await partIs(1, '40 mm', '20 mm', '10 mm');
  assert.deepEqual(bench.errors.filter((e) => !/404/.test(e)), []);
});
