import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { SIPS } from '../scripts/to-jpeg.mjs';
import { bench, dimsAre, openPage, size, steps, test, text, until, wait } from './page.js';

openPage();

test('typing over a size rebuilds the example', async () => {
  await dimsAre('60 mm', '40 mm', '35 mm');
  assert.equal(await bench.page.locator('#sample-tag').isVisible(), true);
  await size('Overall height').fill('50');
  await size('Overall height').press('Enter');
  await dimsAre('60 mm', '40 mm', '50 mm');
  await bench.page.click('#undo');
  await dimsAre('60 mm', '40 mm', '35 mm');
  await size('Overall height').fill('2 in');
  await size('Overall height').press('Enter');
  await dimsAre('60 mm', '40 mm', '50.8 mm');
  await bench.page.click('#undo');
});

test('a size box reads thousands, metres, feet and a decimal comma', async () => {
  const { page } = bench;
  const type = async (typed) => {
    await size('Overall width').fill(typed);
    await size('Overall width').press('Enter');
  };
  for (const [typed, shown, long] of [['1,200', '1200 mm', '1200 mm'], ['3 m', '300 cm', '3000 mm'], ['6 ft', '72 in', '1828.8 mm'], ['4,5', '4.5 mm', '4.5 mm']]) {
    await type(typed);
    await dimsAre(long, '40 mm', '35 mm');
    assert.equal(await size('Overall width').inputValue(), shown);
    await page.click('#undo');
    await dimsAre('60 mm', '40 mm', '35 mm');
  }
});

test('saves STEP, STL, GLB and a project that opens again', async () => {
  for (const [format, head] of [['step', /^ISO-10303-21/], ['stl', null], ['glb', /^glTF/], ['json', /^\{/]]) {
    await bench.page.locator('#save').evaluate((d) => (d.open = true));
    const [file] = await Promise.all([bench.page.waitForEvent('download'), bench.page.click(`[data-save=${format}]`)]);
    assert.equal(file.suggestedFilename(), `shelf-bracket.${format}`);
    const data = readFileSync(await file.path());
    if (head) assert.match(data.subarray(0, 40).toString(), head);
    else assert.equal(data.length, 84 + 50 * data.readUInt32LE(80));
    if (format === 'json') {
      await bench.page.click('#new');
      await until(() => document.querySelectorAll('#steps li').length === 0);
      await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: data });
      await until(() => document.querySelectorAll('#steps li').length === 4);
    }
  }
});

test('a photo is modelled when there is no camera', async () => {
  bench.looks = [[{ say: 'Same bracket.' }]];
  await bench.page.setInputFiles('#photo', 'example/2.jpg');
  await until(() => document.querySelector('#said').textContent === 'Same bracket.');
  assert.equal(bench.asked.at(-1).images, 2, 'the photo and the current model');
  assert.equal(await steps(), 4);
});

test('measuring on a frozen picture sets the size', async () => {
  const { page } = bench;
  await page.click('#freeze');
  await until(() => document.querySelector('#reading').textContent.length > 0);
  // The marks start 0.2 and 0.4 of the width apart, so twice the ruler distance.
  assert.match(await text('#reading'), /^20 mm$/);
  await page.fill('#known', '1 in');
  assert.match(await text('#reading'), /^2 in$/);
  await page.fill('#known', '10 mm');
  const box = await page.locator('#measure-canvas').boundingBox();
  const w = Math.min(box.width, (box.height * 4) / 3);
  const h = (w * 3) / 4;
  const x = (k) => box.x + (box.width - w) / 2 + w * k;
  const y = (k) => box.y + (box.height - h) / 2 + h * k;
  await page.mouse.move(x(0.7), y(0.42));
  await page.mouse.down();
  await page.mouse.move(x(0.6), y(0.42), { steps: 4 });
  await page.mouse.up();
  assert.match(await text('#reading'), /^1(4\.9|5|5\.1) mm$/);
  await page.fill('#measured-name', 'Bottom holes from front edge');
  await page.click('#measure .main');
  await until(() => /^1(4\.9|5|5\.1) mm$/.test(document.querySelector('#size-bolt_edge').value));
});

test('a ruler distance that cannot be read gives no size', async () => {
  const { page } = bench;
  const usable = async (yes) => {
    assert.equal(await page.isEnabled('#use-reading'), yes);
    assert.equal(await page.isVisible('#known-problem'), !yes);
    assert.equal(await page.getAttribute('#known', 'aria-invalid'), String(!yes));
  };
  await page.click('#freeze');
  await until(() => document.querySelector('#reading').textContent === '20 mm');
  await usable(true);
  for (const typed of ['0 mm', 'abc', '45°', '']) {
    await page.fill('#known', typed);
    assert.equal(await text('#reading'), '', typed);
    await usable(false);
  }
  // Dragging a mark a little and back must not bring a number back.
  const box = await page.locator('#measure-canvas').boundingBox();
  const w = Math.min(box.width, (box.height * 4) / 3);
  const x = box.x + (box.width - w) / 2 + w * 0.7;
  const y = box.y + (box.height - (w * 3) / 4) / 2 + w * 0.75 * 0.42;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 40, y, { steps: 2 });
  assert.equal(await text('#reading'), '');
  await page.mouse.move(x, y, { steps: 2 });
  await page.mouse.up();
  await usable(false);
  await page.fill('#known', '10 mm');
  const ten = parseFloat(await text('#reading'));
  await usable(true);
  await page.fill('#known', '20 mm');
  assert.ok(Math.abs(parseFloat(await text('#reading')) - 2 * ten) <= 0.15);
  await page.fill('#known', '3,5 mm');
  assert.match(await text('#reading'), /^7 mm$/);
  await page.fill('#known', '10 mm');
  await page.click('#measure-close');
});

// Adds photos large enough for a closer cut, alike but for their colour, and
// gives the pictures of every request that followed: a photo's number, or what else it is.
async function addPhotos(count) {
  const { page } = bench;
  const from = bench.asked.length;
  const files = await page.evaluate((n) => Array.from({ length: n }, (_, i) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 1600, height: 1200 });
    const g = canvas.getContext('2d');
    g.fillStyle = `rgb(${[4, 2, 1].map((bit) => (i & bit ? 220 : 30)).join(' ')})`;
    g.fillRect(0, 0, 1600, 1200);
    return canvas.toDataURL('image/jpeg').split(',')[1];
  }), count);
  await page.setInputFiles('#photo', files.map((data, i) => ({ name: `${i}.jpg`, mimeType: 'image/jpeg', buffer: Buffer.from(data, 'base64') })));
  const read = () => page.evaluate((requests) => Promise.all(requests.map((list) => Promise.all(list.map(async (data) => {
    const image = Object.assign(new Image(), { src: `data:image/jpeg;base64,${data}` });
    await image.decode();
    if (image.width === 800 && image.height === 600) return 'cut';
    if (image.width !== 1600 || image.height !== 1200) return 'other';
    const g = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d');
    g.drawImage(image, 0, 0, 1, 1);
    const [r, gr, b] = g.getImageData(0, 0, 1, 1).data;
    return (r > 125 ? 4 : 0) + (gr > 125 ? 2 : 0) + (b > 125 ? 1 : 0);
  })))), bench.asked.slice(from).map((a) => a.pictures));
  let requests = [];
  for (const end = Date.now() + 15000; Date.now() < end && new Set(requests.flat().filter(Number.isInteger)).size < count; await wait(100)) requests = await read();
  await wait(4500); // longer than from one look to the next
  return read();
}

for (const count of [6, 8]) {
  test(`${count} photos added at once are all studied, and then it stops asking`, async () => {
    const requests = await addPhotos(count);
    const all = Array.from({ length: count }, (_, i) => i);
    assert.deepEqual([...new Set(requests.flat().filter(Number.isInteger))].sort(), all);
    assert.equal(requests.length, 2, JSON.stringify(requests));
    for (const r of requests) assert.ok(r.length <= 6, `${r.length} pictures`);
    assert.ok(!requests[0].includes('cut'), 'no closer cut while a photo is left out');
    assert.ok(requests[1].includes('cut'), 'closer cuts use the places left over');
  });
}

test('photos that cannot be opened are named, and the others are still studied', async () => {
  const { page } = bench;
  const photo = (i) => ({ name: `IMG_${i}.jpg`, mimeType: 'image/jpeg', buffer: readFileSync(`example/${i}.jpg`) });
  const broken = (name) => ({ name, mimeType: 'image/heic', buffer: Buffer.from('not a picture') });
  const says = (words) => until((w) => document.querySelector('#problem').firstElementChild.textContent === w, words);
  const kept = () => page.locator('#views img').evaluateAll((all) => all.map((img) => img.src));
  const [before, from] = [await kept(), bench.asked.length];
  bench.looks = [[{ say: 'Two more photos.' }]];
  await page.setInputFiles('#photo', [photo(1), broken('IMG_2.heic'), photo(3)]);
  await until(() => document.querySelector('#said').textContent === 'Two more photos.');
  await says('IMG_2.heic could not be opened. Try a JPEG or PNG.');
  const after = await kept();
  assert.equal(after.filter((src) => !before.includes(src)).length, 2);
  const { prompt } = bench.asked[from];
  assert.equal(prompt.match(/A photo they just added\.|A new side of the part, not studied yet\./g)?.length, 2, 'both go in one request');

  await wait(4500); // longer than from one look to the next
  const asked = bench.asked.length;
  await page.setInputFiles('#photo', [broken('a.heic'), broken('b.heic')]);
  await says('2 photos could not be opened: a.heic, b.heic. Try a JPEG or PNG.');
  await wait(1200);
  assert.equal(bench.asked.length, asked, 'nothing to ask about');
  assert.deepEqual(await kept(), after);
});

// Only a Mac can make and read one.
if (existsSync(SIPS)) test('an iPhone photo is shown and sent to Claude', async () => {
  const { page } = bench;
  const dir = mkdtempSync(path.join(tmpdir(), 'talk-cad-heic-'));
  const heic = path.join(dir, 'IMG_4.heic');
  execFileSync(SIPS, ['-s', 'format', 'heic', 'example/4.jpg', '--out', heic]);
  const kept = () => page.locator('#views img').evaluateAll((all) => all.map((img) => img.src));
  const [before, from] = [await kept(), bench.asked.length];
  bench.looks = [[{ say: 'An iPhone photo.' }]];
  await page.setInputFiles('#photo', heic);
  await until(() => document.querySelector('#said').textContent === 'An iPhone photo.');
  rmSync(dir, { recursive: true });
  assert.equal((await kept()).filter((src) => !before.includes(src)).length, 1);
  await until(() => document.querySelector('#still').naturalWidth === 1280);
  const { prompt, pictures } = bench.asked[from];
  assert.match(prompt, /A photo they just added\./);
  assert.ok(pictures.length && pictures.every((data) => data.startsWith('/9j/')), 'JPEGs');
});

test('the part is still there after a reload', async () => {
  await bench.page.reload();
  await dimsAre('60 mm', '40 mm', '35 mm');
  assert.equal(await steps(), 4);
  assert.equal(await bench.page.locator('#sample-tag').isVisible(), false);
});

test('Claude hears of a step removed or hidden by hand, but only with the next words', async () => {
  const { page } = bench;
  await page.locator('#steps-box').evaluate((d) => (d.open = true));
  const last = page.locator('#steps li').last();
  const press = (name) => last.getByRole('button', { name, exact: true }).click();
  const from = bench.asked.length;
  const removed = await last.locator('span').innerText();
  await press('Hide');
  await press('Show');
  await press('Remove');
  await until(() => document.querySelectorAll('#steps li').length === 3);
  await press('Hide');
  const stillHidden = await last.locator('span').innerText();
  await wait(1200);
  assert.equal(bench.asked.length, from, 'the buttons ask for nothing');
  await page.fill('#words', 'there is a mark on the bottom');
  await page.click('#type button');
  for (let i = 0; i < 60 && bench.asked.length === from; i++) await wait(100);
  const { prompt } = bench.asked[from];
  assert.ok(prompt.includes(`Person: I hid the step "${removed}" by hand.`));
  assert.ok(prompt.includes(`Person: I showed the step "${removed}" again by hand.`));
  assert.ok(prompt.includes(`Person: I removed the step "${removed}" by hand. Do not add it again unless I ask.`));
  assert.ok(prompt.includes(`Person: I hid the step "${stillHidden}" by hand.`));
  assert.match(prompt, /They must stay hidden/);
  assert.match(prompt, /NEW words:\nthere is a mark on the bottom\n/, 'and those are the only new words');
  await until(() => !document.querySelector('#said').classList.contains('busy'));
  for (let i = 0; i < 4; i++) await page.click('#undo');
  await until(() => document.querySelectorAll('#steps li').length === 4 && !document.querySelector('#steps .off'));
});

test('watching the example leaves their own part alone', async () => {
  await size('Overall width').fill('70');
  await size('Overall width').press('Enter');
  await dimsAre('70 mm', '40 mm', '35 mm');
  await bench.page.click('#example');
  await until(() => document.querySelectorAll('#steps li').length === 1);
  await bench.page.click('#skip');
  await dimsAre('70 mm', '40 mm', '35 mm');
});

test('their own part, put back after the example, is the one that is kept', async () => {
  await bench.page.reload();
  await dimsAre('70 mm', '40 mm', '35 mm');
  await bench.page.click('#example');
  await until(() => document.querySelectorAll('#steps li').length === 1);
  await bench.page.click('#new');
  await until(() => document.querySelectorAll('#steps li').length === 0);
  await bench.page.click('#undo');
  await dimsAre('70 mm', '40 mm', '35 mm');
  await bench.page.reload();
  await dimsAre('70 mm', '40 mm', '35 mm');
  assert.equal(await bench.page.locator('#sample-tag').isVisible(), false);
});

test('a typed size, a removed step, undo and a new part all outlast a reload', async () => {
  const { page } = bench;
  await size('Overall width').fill('50');
  await size('Overall width').press('Enter');
  await dimsAre('50 mm', '40 mm', '35 mm');
  await page.click('#steps-box summary');
  await page.locator('#steps li').last().getByRole('button', { name: 'Remove' }).click();
  await until(() => document.querySelectorAll('#steps li').length === 3);
  await page.reload();
  await dimsAre('50 mm', '40 mm', '35 mm');
  assert.equal(await steps(), 3);

  await size('Overall width').fill('55');
  await size('Overall width').press('Enter');
  await dimsAre('55 mm', '40 mm', '35 mm');
  await page.click('#undo');
  await dimsAre('50 mm', '40 mm', '35 mm');
  await page.reload();
  await dimsAre('50 mm', '40 mm', '35 mm');
  assert.equal(await steps(), 3);

  await page.click('#new');
  await until(() => document.querySelectorAll('#steps li').length === 0);
  await page.reload();
  await until(() => !document.querySelector('#undo').disabled);
  assert.equal(await steps(), 0);
  assert.equal(await page.locator('#sample-tag').isVisible(), false);

  await page.evaluate(() => localStorage.removeItem('talk-cad-undo'));
  await page.reload();
  await dimsAre('60 mm', '40 mm', '35 mm');
  assert.equal(await page.locator('#sample-tag').isVisible(), true, 'only the example is there');
});

test('the example is never kept, not even through New part and Undo', async () => {
  const { page } = bench;
  const kept = () => page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part.features.length);
  await size('Overall height').fill('50');
  await size('Overall height').press('Enter');
  await dimsAre('60 mm', '40 mm', '50 mm');
  assert.equal(await kept(), 0);
  await page.click('#new');
  await until(() => document.querySelectorAll('#steps li').length === 0);
  assert.equal(await page.locator('#undo').isDisabled(), true);
  assert.equal(await kept(), 0);
});

test('a step keeps its row, so a press and the keyboard focus outlast a change', async () => {
  const { page } = bench;
  const block = (id, x, depth = 10) => ({ id, type: 'extrude', depth, at: [x, 0, 0], shape: { kind: 'rect', w: 10, h: 10 } });
  const names = (...want) => until((w) => [...document.querySelectorAll('#steps li span')].map((n) => n.textContent).join() === w, want.join());
  const part = { name: 'Blocks', params: {}, features: [block('one', 0), block('two', 5), block('three', 10, 0)], joints: [], notes: [] };
  await page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await names('one', 'two', 'three');
  await until(() => document.querySelectorAll('#steps li:nth-child(3) em').length === 1);
  await page.locator('#steps-box').evaluate((d) => (d.open = true));

  const row = (name) => page.locator('#steps li').filter({ has: page.getByText(name, { exact: true }) });
  await row('one').getByRole('button', { name: 'Hide' }).focus();
  await page.keyboard.press('Enter');
  await until(() => document.activeElement.textContent === 'Show' && document.activeElement.closest('li')?.className === 'off');
  await page.keyboard.press('Enter');
  await until(() => document.activeElement.textContent === 'Hide' && document.activeElement.closest('li')?.className === '');

  bench.answers = [[{ wait: 1500 }, { feature: block('three', 10) }, { feature: block('four', 15) }, { feature: block('zero', -5), before: 'two' }, { say: 'Two more blocks.' }]];
  await page.fill('#words', 'There is a peg on either side.');
  await page.press('#words', 'Enter');
  await row('two').getByRole('button', { name: 'Remove' }).hover();
  await page.mouse.down();
  await names('one', 'two', 'three', 'four');
  // The step that comes in above moves the button down, so the hand follows it.
  await names('one', 'zero', 'two', 'three', 'four');
  await row('two').getByRole('button', { name: 'Remove' }).hover();
  await page.mouse.up();
  await names('one', 'zero', 'three', 'four');
  await until(() => !document.querySelector('#steps em'));
  await page.click('#undo');
  await names('one', 'zero', 'two', 'three', 'four');
});

test('pressing the name of a step lights it up in the model and changes nothing', async () => {
  const { page } = bench;
  const block = (id, x) => ({ id, type: 'extrude', depth: 10, at: [x, 0, 0], shape: { kind: 'rect', w: 10, h: 10 } });
  const hole = { id: 'hole', type: 'hole', axis: '-Z', d: 4, at: [0, 0, 10] };
  const part = { name: 'Ribs', params: {}, features: [block('left_rib', 0), block('right_rib', 5), hole], joints: [], notes: [] };
  await page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await until(() => document.querySelectorAll('#steps li').length === 3 && !document.querySelector('#engine').textContent);
  await page.locator('#steps-box').evaluate((d) => (d.open = true));
  await page.evaluate(() => {
    window.builds = [];
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (msg, ...rest) {
      if (msg.type === 'build') {
        this.addEventListener('message', function heard({ data }) {
          if (data.type !== 'reply' || data.id !== msg.id) return;
          this.removeEventListener('message', heard);
          setTimeout(() => window.builds.push({ asked: msg.ghosts, lit: Object.keys(data.out.ghosts), features: msg.part.features }));
        });
      }
      return post.call(this, msg, ...rest);
    };
  });
  const kept = () => page.evaluate(() => [localStorage.getItem('talk-cad'), localStorage.getItem('talk-cad-undo'), document.querySelector('#undo').disabled, document.querySelector('#redo')?.disabled]);
  const nextBuild = async (press) => {
    const n = await page.evaluate(() => window.builds.length);
    await press();
    await until((had) => window.builds.length > had, n);
    return page.evaluate(() => window.builds.at(-1));
  };
  const row = (id) => page.locator(`#steps li[data-step="${id}"]`);
  const name = (id, words) => row(id).getByRole('button', { name: words, exact: true });
  const focused = () => page.evaluate(() => [document.activeElement.closest('li')?.dataset.step, document.activeElement.textContent]);

  const before = await kept();
  const presses = [
    ['right_rib', 'right rib', () => name('right_rib', 'right rib').click()],
    ['hole', 'hole', () => name('hole', 'hole').press('Enter')],
    ['left_rib', 'left rib', () => name('left_rib', 'left rib').press('Space')],
  ];
  for (const [id, words, press] of presses) {
    const { asked, lit, features } = await nextBuild(press);
    assert.deepEqual([asked, lit], [[id], [id]]);
    assert.deepEqual(features, part.features);
    assert.deepEqual(await focused(), [id, words]);
  }
  assert.deepEqual(await kept(), before);

  const hide = (words) => () => row('left_rib').getByRole('button', { name: words, exact: true }).click();
  await nextBuild(hide('Hide'));
  assert.deepEqual(await row('left_rib').getByRole('button').allTextContents(), ['Show', 'Remove']);
  assert.equal(await row('left_rib').locator('span').textContent(), 'left rib');
  await nextBuild(hide('Show'));
  await name('left_rib', 'left rib').focus();
  await nextBuild(() => page.evaluate(() => document.querySelector('#undo').click()));
  assert.deepEqual(await focused(), ['left_rib', 'Show'], 'the focus stays in the row when the name turns into text');
});

test('the sizes stay up to date around the one that is being typed', async () => {
  const { page } = bench;
  const param = (label, value, source, conflict) => ({ label, value, unit: 'mm', source, ...(conflict && { conflict: { value: conflict, unit: 'mm', source: 'ruler' } }) });
  const params = { width: param('Width', 40, 'said', 42), depth: param('Depth', 20, 'guess'), height: param('Height', 10, 'guess') };
  const features = [{ id: 'block', type: 'extrude', depth: 'height', shape: { kind: 'rect', w: 'width', h: 'depth' } }];
  const part = { name: 'Block', params, features, joints: [], notes: [] };
  await page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  const sizesAre = (...want) => until((w) => [...document.querySelectorAll('#sizes li')].map((li) => `${li.querySelector('label')?.textContent} ${li.querySelector('input')?.value}`).join() === w, want.join());
  const typing = () => page.evaluate(() => [document.activeElement.id, document.activeElement.value]);
  await sizesAre('Depth 20 mm', 'Height 10 mm', 'Width 40 mm');

  // The answer starts late enough to be typing by then. The size being typed trades places with the one above it.
  bench.answers = [[{ wait: 1500 }, { param: 'depth', value: 25, unit: 'mm', source: 'said' }, { param: 'wall', value: 3, unit: 'mm', source: 'guess', label: 'Wall' }, { param: 'height', value: 1, unit: 'in', source: 'guess' }, { say: 'A wall.' }]];
  await page.fill('#words', 'It is hollow inside.');
  await page.press('#words', 'Enter');
  await size('Height').click();
  await page.keyboard.type('1');
  await sizesAre('Height 1', 'Wall 3 mm', 'Width 40 mm', 'Depth 25 mm');
  await until(() => document.querySelector('#said').textContent === 'A wall.');
  assert.deepEqual(await typing(), ['size-height', '1']);
  await page.keyboard.type('2');
  await page.keyboard.press('Enter');
  await sizesAre('Wall 3 mm', 'Width 40 mm', 'Depth 25 mm', 'Height 12 mm');

  await size('Wall').click();
  await page.keyboard.type('7');
  await page.keyboard.press('Escape');
  await sizesAre('Wall 3 mm', 'Width 40 mm', 'Depth 25 mm', 'Height 12 mm');

  const note = page.locator('#sizes .conflict');
  const refuse = [() => page.getByRole('button', { name: 'Keep mine' }).click(), () => size('Width').press('Enter')];
  for (const keepMine of refuse) {
    await keepMine();
    await note.waitFor({ state: 'detached' });
    await sizesAre('Wall 3 mm', 'Width 40 mm', 'Depth 25 mm', 'Height 12 mm');
    await until(() => !JSON.parse(localStorage.getItem('talk-cad')).part.params.width.conflict);
    await page.click('#undo');
    await note.waitFor();
    assert.match(await note.innerText(), /The ruler looked like 42 mm\./);
  }

  await page.getByRole('button', { name: 'Use that' }).click();
  await until(() => !document.querySelector('#sizes .conflict'));
  await sizesAre('Wall 3 mm', 'Width 42 mm', 'Depth 25 mm', 'Height 12 mm');
});

test('what a size box cannot read stays there with a line about it, until they type on', async () => {
  const { page } = bench;
  const width = size('Width');
  const line = page.locator('#sizes .problem');
  const refused = async (typed) => {
    assert.equal(await width.inputValue(), typed);
    assert.equal(await width.getAttribute('aria-invalid'), 'true');
    assert.equal(await line.innerText(), 'Type a number, such as 12 mm or 1/2 in.');
    assert.equal(await width.getAttribute('aria-describedby'), await line.getAttribute('id'));
  };
  const modelIs = (...want) => until((w) => {
    const { width, height } = JSON.parse(localStorage.getItem('talk-cad')).part.params;
    return `${width.value} ${height.value}` === w;
  }, want.join(' '));
  const fine = async () => {
    assert.equal(await line.count(), 0);
    assert.equal(await width.getAttribute('aria-invalid'), null);
    assert.equal(await width.getAttribute('aria-describedby'), null);
  };
  await width.fill('about 60');
  await width.press('Enter');
  await refused('about 60');
  await modelIs(42, 12);

  bench.answers = [[{ param: 'height', value: 30, unit: 'mm', source: 'said' }, { say: 'Taller.' }]];
  await page.fill('#words', 'It is a bit taller than that.');
  await page.press('#words', 'Enter');
  await until(() => document.querySelector('#said').textContent === 'Taller.');
  assert.equal(await size('Height').inputValue(), '30 mm');
  await modelIs(42, 30);
  await refused('about 60');

  // Typed on and back to the same words, which the browser does not call a change.
  await width.click();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.type('x');
  await fine();
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Enter');
  await wait(100); // the row is drawn again after the box is left
  await refused('about 60');

  await width.press('Escape');
  await until(() => !document.querySelector('#sizes .problem'));
  assert.equal(await width.inputValue(), '42 mm');
  await fine();

  await width.fill('12 mm deep');
  await width.press('Enter');
  await refused('12 mm deep');
  await width.fill('70');
  await fine();
  await width.press('Enter');
  await modelIs(70, 30);
  assert.equal(await width.inputValue(), '70 mm');
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
