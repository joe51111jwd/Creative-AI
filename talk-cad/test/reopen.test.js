// The model of an earlier recording can be saved, and worked on again, from that recording's page.
import assert from 'node:assert/strict';
import { appendFileSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { bench, dimsAre, idle, openPage, size, speak, steadyCamera, steps, test, text, until, wait } from './page.js';

openPage(steadyCamera);
const recordings = () => readdirSync(process.env.TALK_CAD_RECORDINGS).sort();
const goTo = (where) => bench.page.goto(new URL(where, bench.page.url()).href);
const block = (name, w) => [
  { say: 'A block.' }, { rename: name }, { param: 'w', label: 'Width', value: w, source: 'said' },
  { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 20 } } },
  { feature: { id: 'h', type: 'hole', axis: '-Z', at: [0, 0, 10], d: 5 } },
];

const carryOn = () => bench.page.locator('#carry-on-start');

async function record(name, w, more = []) {
  await bench.page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent === '0:01');
  bench.answers = [[...block(name, w), ...more]];
  await speak('A small block with a hole.');
  await dimsAre(`${w} mm`, '20 mm', '10 mm');
  await idle();
  await bench.page.click('#stop-recording');
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
}

test('a recording’s page saves its model', async () => {
  assert.equal(await bench.page.locator('#start-note').isVisible(), false, 'nothing for the example');
  assert.equal(await carryOn().isVisible(), false);
  await record('Shelf Block', 55);
  await bench.page.getByRole('button', { name: 'All recordings' }).click();
  await record('Other block', 80);
  await goTo(`review.html?id=${recordings()[0]}`);
  for (const [name, saved] of [['Save STEP', 'shelf-block.step'], ['Save STL', 'shelf-block.stl']]) {
    const link = bench.page.getByRole('link', { name });
    await link.waitFor();
    assert.equal(await link.getAttribute('download'), saved);
    assert.equal(await link.evaluate((a) => fetch(a.href).then((r) => r.status)), 200);
  }
});

test('its model opens, and is still there after a reload', async () => {
  await bench.page.getByRole('link', { name: 'Open this model' }).click();
  await dimsAre('55 mm', '20 mm', '10 mm');
  assert.equal(await steps(), 2);
  assert.equal(await bench.page.locator('#part-name').inputValue(), 'Shelf Block');
  assert.equal(new URL(bench.page.url()).search, '');
  assert.equal(await text('#said'), 'Opened Shelf Block. Undo brings the last part back.');
});

test('Undo brings back the part that was there before', async () => {
  await bench.page.click('#undo');
  await dimsAre('80 mm', '20 mm', '10 mm');
  await bench.page.click('#redo');
  await dimsAre('55 mm', '20 mm', '10 mm');
});

test('a reload keeps what was changed since', async () => {
  await size('Width').fill('60');
  await size('Width').press('Enter');
  await dimsAre('60 mm', '20 mm', '10 mm');
  await bench.page.reload();
  await dimsAre('60 mm', '20 mm', '10 mm');
  assert.equal(await steps(), 2);
});

test('before Start it says that it goes on with the part on screen', async () => {
  const note = bench.page.locator('#start-note');
  assert.equal(await text('#start-note'), 'Start goes on with Shelf Block. Press New part first to begin another one.');
  assert.equal(await carryOn().isVisible(), false, 'not for an unsaved part');
  const only = bench.page.getByRole('checkbox', { name: /Only record/ });
  await only.check();
  assert.equal(await note.isVisible(), false);
  await only.uncheck();
  assert.equal(await note.isVisible(), true);
  await bench.page.click('#new');
  assert.equal(await note.isVisible(), false);
  await bench.page.click('#undo');
  await dimsAre('60 mm', '20 mm', '10 mm');
  assert.equal(await note.isVisible(), true);
});

test('a recording that does not exist says so, and leaves the part alone', async () => {
  await goTo('./?open=20200101-000000');
  await until(() => /No model was found/.test(document.querySelector('#idle-note').textContent));
  await dimsAre('60 mm', '20 mm', '10 mm');
  assert.equal(new URL(bench.page.url()).search, '');
});

test('when only recording, it says how to see the opened model', async () => {
  await bench.page.getByRole('checkbox', { name: /Only record/ }).check();
  await goTo(`./?open=${recordings()[0]}`);
  await until(() => /Shelf Block is open/.test(document.querySelector('#idle-note').textContent));
  await bench.page.getByRole('checkbox', { name: /Only record/ }).uncheck();
  await dimsAre('55 mm', '20 mm', '10 mm');
  assert.equal(await text('#idle-note'), '');
});

test('once the part is saved, Start begins a new one', async () => {
  await bench.page.click('#new');
  await record('Third block', 70);
  assert.equal(await bench.page.getByRole('button', { name: 'Carry on with this part' }).count(), 1, 'only the one in the panel');
  assert.equal(await carryOn().isVisible(), false);
  await bench.page.getByRole('button', { name: 'All recordings' }).click();
  assert.equal(await text('#start-note'), 'Start begins a new part. The last one is saved. Carry on goes on with it.');
  assert.equal(await carryOn().isVisible(), true);
  const only = bench.page.getByRole('checkbox', { name: /Only record/ });
  await only.check();
  assert.equal(await carryOn().isVisible(), false);
  await only.uncheck();
  assert.equal(await carryOn().isVisible(), true);
});

test('after a reload, the saved part can be carried on with', async () => {
  await bench.page.reload();
  await dimsAre('70 mm', '20 mm', '10 mm');
  await carryOn().click();
  await until(() => document.querySelector('.clock')?.textContent === '0:01');
  assert.equal(await bench.page.evaluate(() => document.querySelector('#stage').dataset.mode), 'live', 'a filmed part is filmed again');
  assert.equal(await carryOn().isVisible(), false);
  await dimsAre('70 mm', '20 mm', '10 mm');
  assert.equal(await steps(), 2);
  assert.equal(await bench.page.locator('#part-name').inputValue(), 'Third block');
  await bench.page.click('#stop-recording');
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  await bench.page.getByRole('button', { name: 'All recordings' }).click();
});

const drawn = (width) => until((w) => [...document.querySelectorAll('.dim')].some((d) => d.textContent === w), width);
const inStrip = (n) => until((k) => document.querySelectorAll('#views img').length === k, n);

test('after a saved recording, a photo from the start screen begins a new part, and one from the tools does not', async () => {
  const { page } = bench;
  const before = await page.locator('#views img').count();
  await page.setInputFiles('#more', 'example/1.jpg');
  await inStrip(before + 1);
  await idle();
  assert.equal(await steps(), 2);
  assert.equal(await page.locator('#part-name').inputValue(), 'Third block');
  await page.click('#stop');

  await page.setInputFiles('#photo', 'example/2.jpg');
  await until(() => !document.querySelector('#steps li'));
  await inStrip(1);
  await idle();
  await page.click('#undo');
  await dimsAre('70 mm', '20 mm', '10 mm');
  assert.equal(await page.locator('#part-name').inputValue(), 'Third block');
  await page.click('#stop');
  assert.equal(await text('#start-note'), 'Start begins a new part. The last one is saved. Carry on goes on with it.');
});

test('it says when the part was changed after its recording was saved', async () => {
  const { page } = bench;
  const usual = 'Start begins a new part. The last one is saved. Carry on goes on with it.';
  const changed = 'Start begins a new part. Your changes since the recording are not saved in it. Carry on goes on with it.';
  await record('Box', 90, [
    { feature: { id: 'lid', type: 'extrude', depth: 2, at: [0, 0, 8], group: 'lid', shape: { kind: 'rect', w: 10, h: 10 } } },
    { joint: { id: 'lid_hinge', group: 'lid', axis: '-X', at: [0, 5, 10], min: 0, max: 90, now: 0 } },
  ]);
  await page.getByRole('button', { name: 'All recordings' }).click();
  assert.equal(await text('#start-note'), usual);
  const slider = page.locator('#joint-lid_hinge');
  await slider.press('End');
  assert.equal(await slider.inputValue(), '90');
  assert.equal(await text('#start-note'), usual, 'a turned joint is not a change');

  await size('Width').fill('95');
  await size('Width').press('Enter');
  await until((note) => document.querySelector('#start-note').textContent === note, changed);
  await page.reload();
  await until((note) => document.querySelector('#start-note').textContent === note, changed);
  await drawn('95 mm'); // drawing for the first time can hold up the next press for seconds
  await page.click('#undo');
  await until((note) => document.querySelector('#start-note').textContent === note, usual);
  await drawn('90 mm');
});

test('a part finished before “next part” is saved too, and opens from the recording’s page', async () => {
  const inside = (id, ...file) => path.join(process.env.TALK_CAD_RECORDINGS, id, ...file);
  assert.deepEqual(readdirSync(inside(recordings()[0], 'parts')), [], 'nothing extra for a recording of one part');
  await bench.page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent === '0:01');
  bench.answers = [block('First block', 45)];
  await speak('A small block with a hole.');
  await dimsAre('45 mm', '20 mm', '10 mm');
  await idle();
  await speak('next part');
  await until(() => !document.querySelector('#steps li'));
  bench.answers = [block('Second block', 65)];
  await speak('Another block with a hole.');
  await dimsAre('65 mm', '20 mm', '10 mm');
  await idle();
  await bench.page.click('#stop-recording');
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));

  const id = recordings().at(-1);
  const name = (...file) => JSON.parse(readFileSync(inside(id, ...file), 'utf8')).part.name;
  assert.equal(name('parts', '1.json'), 'First block');
  assert.equal(name('project.json'), 'Second block');
  assert.equal(existsSync(inside(id, 'parts', '2.json')), false);
  const event = readFileSync(inside(id, 'events.ndjson'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((e) => e.type === 'part');
  assert.deepEqual([event.file, event.name], ['parts/1.json', 'First block']);

  await goTo(`review.html?id=${id}`);
  await bench.page.getByRole('link', { name: 'Open this model' }).waitFor();
  await bench.page.getByRole('link', { name: 'Open First block' }).click();
  await dimsAre('45 mm', '20 mm', '10 mm');
  assert.equal(await bench.page.locator('#part-name').inputValue(), 'First block');
  assert.equal(new URL(bench.page.url()).search, '');
});

const partIs = (name) => until((n) => document.querySelector('#part-name').value === n, name);
const openFile = (project) => bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) });
const project = (name, said, question) => ({
  part: { name, params: {}, features: [{ id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 33, h: 20 } }] },
  talk: [{ who: 'person', text: said }], ask: { text: question, params: [] }, asks: [question],
});
// Types a phrase, and gives the request it caused.
async function sentWith(words, answer = [{ say: 'Noted.' }]) {
  bench.answers = [answer];
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
  const find = () => bench.asked.find((a) => a.prompt.split('NEW words:\n')[1]?.includes(words));
  for (let i = 0; i < 200 && !find(); i++) await wait(50);
  assert.ok(find(), `"${words}" is sent`);
  await idle();
  return find().prompt;
}
function holds(prompt, own, others) {
  for (const words of own) assert.ok(prompt.includes(words), `"${words}" is in: ${prompt}`);
  for (const words of [...others, 'I took back', 'I put that change back']) assert.ok(!prompt.includes(words), `"${words}" is not in: ${prompt}`);
}
const CLAMP = ['This is a red clamp.', 'How wide is the jaw?'];
const VISE = ['This is a green vise.', 'How long is the screw?'];
const MUG = ['it is a blue mug', 'How tall is the handle?'];

test('Undo after opening a project brings back what was said about the earlier part, and Redo that of the project', async () => {
  await bench.page.click('#new');
  await sentWith(MUG[0], [...block('Mug', 41), { ask: MUG[1] }]);
  await partIs('Mug');
  await openFile(project('Clamp', ...CLAMP));
  await partIs('Clamp');
  assert.equal(await text('#ask-text'), CLAMP[1]);
  assert.equal(await text('#said'), 'Opened Clamp. Undo brings the last part back.');

  await bench.page.click('#undo');
  await partIs('Mug');
  assert.equal(await text('#ask-text'), MUG[1]);
  holds(await sentWith('the mug is shiny'), MUG, CLAMP);

  await bench.page.click('#redo');
  await partIs('Clamp');
  assert.equal(await text('#ask-text'), CLAMP[1]);
  holds(await sentWith('the clamp is dull'), CLAMP, [...MUG, 'the mug is shiny']);
});

test('two projects opened in a row are undone one by one, each with its own talk', async () => {
  await openFile(project('Vise', ...VISE));
  await partIs('Vise');
  await bench.page.click('#undo');
  await partIs('Clamp');
  holds(await sentWith('the clamp is old'), [CLAMP[0], 'the clamp is dull'], [...VISE, ...MUG]);
  await bench.page.click('#undo');
  await partIs('Mug');
  holds(await sentWith('the mug is old'), [MUG[0], 'the mug is shiny'], [...VISE, ...CLAMP]);
  await bench.page.click('#redo');
  await partIs('Clamp');
  await bench.page.click('#redo');
  await partIs('Vise');
  assert.equal(await text('#ask-text'), VISE[1]);
  holds(await sentWith('the vise is old'), VISE, [...CLAMP, ...MUG]);
});

test('it also holds when nothing was modelled yet', async () => {
  const hinge = 'it will be a yellow hinge';
  await bench.page.click('#new');
  await sentWith(hinge);
  await openFile(project('Clamp', ...CLAMP));
  await partIs('Clamp');
  await bench.page.click('#undo');
  await until(() => !document.querySelector('#steps li'));
  holds(await sentWith('it is thin'), [hinge], CLAMP);
  await bench.page.click('#redo');
  await partIs('Clamp');
  assert.equal(await text('#ask-text'), CLAMP[1]);
  holds(await sentWith('the clamp is thin'), CLAMP, [hinge, 'it is thin']);
});

test('opened over the example, Undo leaves an empty part without its talk', async () => {
  await bench.page.evaluate(() => localStorage.removeItem('talk-cad'));
  await bench.page.reload();
  await until(() => !document.querySelector('#sample-tag').hidden && document.querySelector('#steps li'));
  await openFile(project('Clamp', ...CLAMP));
  await partIs('Clamp');
  assert.equal(await text('#said'), 'Opened Clamp.');
  assert.equal(await text('#ask-text'), CLAMP[1]);
  await bench.page.click('#undo');
  await until(() => !document.querySelector('#steps li'));
  assert.equal(await bench.page.locator('#sample-tag').isVisible(), false);
  assert.equal(await bench.page.locator('#ask-text').textContent(), '');
  holds(await sentWith('it is a wheel'), [], CLAMP);
  await bench.page.click('#redo');
  await partIs('Clamp');
  assert.equal(await text('#ask-text'), CLAMP[1]);
  holds(await sentWith('the clamp is wide'), CLAMP, ['it is a wheel']);
});

test('a recording cut off by a reload still opens its newest model', async () => {
  await bench.page.click('#new');
  await bench.page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent === '0:01');
  bench.answers = [block('Cut block', 75)];
  await speak('A small block with a hole.');
  await dimsAre('75 mm', '20 mm', '10 mm');
  await idle();
  const id = recordings().at(-1);
  const inside = (...file) => path.join(process.env.TALK_CAD_RECORDINGS, id, ...file);
  for (let i = 0; i < 90 && !/"type":"model"/.test(readFileSync(inside('events.ndjson'), 'utf8')); i++) await wait(100);
  await bench.page.reload();
  await dimsAre('75 mm', '20 mm', '10 mm');
  await bench.page.click('#new');
  assert.equal(existsSync(inside('project.json')), false);
  writeFileSync(inside('models', '999.json'), '{"name": "Half wri');
  appendFileSync(inside('events.ndjson'), `${JSON.stringify({ id: 99999, t: 99999, type: 'model', part: 'models/999.json' })}\n`);

  const from = bench.asked.length;
  await goTo(`review.html?id=${id}`);
  await bench.page.getByRole('link', { name: 'Open this model' }).click();
  await dimsAre('75 mm', '20 mm', '10 mm');
  assert.equal(await steps(), 2);
  assert.equal(await bench.page.locator('#part-name').inputValue(), 'Cut block');

  await wait(5000); // a look would begin within a second, a comparison after 4
  assert.equal(bench.asked.length, from, 'nothing is asked by itself');
  const prompt = await sentWith('make it a bit longer');
  assert.match(prompt, /Person: A small block with a hole\./);
  assert.doesNotMatch(prompt.split('NEW words:\n')[1], /A small block with a hole/);
});

test('a talk recording cut off by a reload opens as a design, with its guessed sizes as choices', async () => {
  await bench.page.click('#new');
  await bench.page.click('#talk');
  await until(() => document.querySelector('#mic').getAttribute('aria-pressed') === 'true');
  bench.answers = [[...block('Talked block', 85), { param: 'gap', label: 'Gap', value: 3, source: 'guess' }]];
  await speak('Make me a small block with a hole.');
  await dimsAre('85 mm', '20 mm', '10 mm');
  await idle();
  const id = recordings().at(-1);
  const inside = (...file) => path.join(process.env.TALK_CAD_RECORDINGS, id, ...file);
  const written = () => (existsSync(inside('events.ndjson')) ? readFileSync(inside('events.ndjson'), 'utf8') : '');
  for (let i = 0; i < 90 && !(/"type":"model"/.test(written()) && /"type":"film-start"/.test(written())); i++) await wait(100);
  await bench.page.reload();
  await dimsAre('85 mm', '20 mm', '10 mm');
  await bench.page.click('#new');
  assert.equal(existsSync(inside('project.json')), false);

  await goTo(`./?open=${id}`);
  await dimsAre('85 mm', '20 mm', '10 mm');
  assert.equal(await size('Gap').locator('xpath=..').locator('.from').textContent(), 'chosen for you');
});

test('a recording cut off before any model has nothing to open', async () => {
  await bench.page.click('#new');
  await bench.page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent === '0:01');
  await bench.page.reload();
  await goTo(`review.html?id=${recordings().at(-1)}`);
  await until(() => document.querySelector('#detail p')); // the last thing the page fills in
  assert.match(await text('#facts'), /cut off early/);
  assert.equal(await bench.page.getByRole('link', { name: 'Open this model' }).count(), 0);
});

const strip = () => bench.page.locator('#views img').evaluateAll((all) => all.map((i) => i.src));
const isSeen = (side) => until((id) => document.querySelector(`.glance [data-side=${id}]`).classList.contains('seen'), side);
const seenAs = (side) => [{ seen: [{ picture: 1, side, open: false, pieces: ['body'], sure: true }] }];
const askedFor = async (what, from) => {
  const find = () => bench.asked.slice(from).find((a) => what.test(a.prompt));
  for (let i = 0; i < 400 && !find(); i++) await wait(50);
  assert.ok(find(), `${what} is sent`);
};

test('carrying on keeps the sides already shown, and Start on the saved part does not', async () => {
  await goTo('./');
  await bench.page.click('#new');
  await bench.page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent === '0:01');
  bench.answers = [block('Kept block', 35)];
  bench.looks = [seenAs('front')];
  await speak('A small block with a hole.');
  await dimsAre('35 mm', '20 mm', '10 mm');
  await isSeen('front');
  for (const [i, side] of [[1, 'back'], [2, 'top']]) {
    await idle();
    bench.looks = [seenAs(side)];
    await bench.page.evaluate((n) => (window.side = n), i);
    await isSeen(side);
  }
  await bench.page.click('#stop-recording');
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  const before = await strip();
  assert.equal(before.length, 3);

  const from = bench.asked.length;
  await bench.page.getByRole('button', { name: 'Carry on with this part' }).click();
  await until(() => document.querySelector('.clock')?.textContent === '0:01');
  for (const side of ['front', 'back', 'top']) await isSeen(side);
  await wait(6000); // a comparison would begin after 4 seconds
  assert.equal(bench.asked.length, from, 'nothing is asked before anything new happens');
  assert.equal((await strip()).length, 3);
  const inside = (...file) => path.join(process.env.TALK_CAD_RECORDINGS, recordings().at(-1), ...file);
  const views = readFileSync(inside('events.ndjson'), 'utf8').split('\n').slice(0, -1).map((l) => JSON.parse(l)).filter((e) => e.type === 'view' && e.again);
  assert.deepEqual(views.map((e) => e.side), ['front', 'back', 'top']);
  for (const { file } of views) assert.ok(readFileSync(inside(file)).length > 5000, file);

  bench.looks = [seenAs('left')];
  await bench.page.evaluate(() => (window.side = 5));
  await askedFor(/The picture before it, \d+ s earlier, seen as the top\./, from);
  await askedFor(/Another side of the part, seen as the front/, from); // the comparison, now that there is a new side
  await idle();
  await bench.page.click('#stop-recording');
  await bench.page.getByRole('button', { name: 'All recordings' }).click({ timeout: 30000 });

  const old = await strip();
  assert.equal(old.length, 4);
  await bench.page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent === '0:01');
  assert.equal(await steps(), 0);
  assert.deepEqual((await strip()).filter((src) => old.includes(src)), [], 'only what the camera sees now can be there');
  await bench.page.click('#stop-recording');
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
});

test('Start on photos kept over a reload waits with the check of the best sides until a new one comes', async () => {
  await goTo('./');
  await bench.page.click('#new');
  const body = { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 35, h: 20 } } };
  for (const [i, side] of ['front', 'back', 'left', 'bottom'].entries()) { // enough for that check, which photos alone never start
    bench.looks = [[...(i ? [] : [body]), ...seenAs(side)]];
    await bench.page.setInputFiles('#photo', `example/${i + 1}.jpg`);
    for (let n = 0; n < 300 && bench.looks.length; n++) await wait(50);
    assert.equal(bench.looks.length, 0, `the ${side} is studied`);
    await idle();
  }
  await wait(1500); // until that is written too
  await bench.page.reload();
  await until(() => document.querySelectorAll('#views img').length === 4);
  await bench.page.evaluate(() => (window.side = 3));
  const from = bench.asked.length;
  await bench.page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent === '0:01');
  for (const side of ['front', 'back', 'left', 'bottom']) await isSeen(side);
  await wait(6000); // that check would begin at once, the ordinary one after 4 seconds
  assert.equal((await strip()).length, 4);
  assert.equal(bench.asked.length, from, 'nothing is asked before anything new happens');
  await bench.page.evaluate(() => (window.side = 5));
  await askedFor(/whether the model matches the real part/, from);
  await idle();
  await bench.page.click('#stop-recording');
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
});

test('opening a recording brings its pictures back, and only the next check sends them', async () => {
  const { page } = bench;
  await goTo('./');
  await page.click('#new');
  await page.evaluate(() => (window.side = 0));
  await page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent === '0:01');
  bench.answers = [block('Shown block', 25)];
  bench.looks = [seenAs('front')];
  await speak('A small block with a hole.');
  await dimsAre('25 mm', '20 mm', '10 mm');
  await isSeen('front');
  for (const [i, side] of [[1, 'back'], [2, 'top']]) {
    await idle();
    bench.looks = [seenAs(side)];
    await page.evaluate((n) => (window.side = n), i);
    await isSeen(side);
  }
  await page.click('#stop-recording');
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  await page.getByRole('button', { name: 'All recordings' }).click();
  await page.click('#new');
  await inStrip(0);

  const id = recordings().at(-1);
  const from = bench.asked.length;
  await goTo(`./?open=${id}`);
  await dimsAre('25 mm', '20 mm', '10 mm');
  await inStrip(3);
  await until(() => [...document.querySelectorAll('#views img')].every((img) => img.naturalWidth === 1280));
  await page.locator('#compare').waitFor();
  await wait(6000); // a look would begin within a second, a comparison after 4
  assert.equal(bench.asked.length, from, 'nothing is asked by itself');
  await page.click('#compare');
  await askedFor(/whether the model matches the real part/, from);
  const { prompt, pictures } = bench.asked[from];
  for (const side of ['front', 'back', 'top']) assert.match(prompt, new RegExp(`seen as the ${side}`));
  assert.ok(pictures.length >= 3, `${pictures.length} pictures`);
  await idle();

  const views = path.join(process.env.TALK_CAD_RECORDINGS, id, 'views');
  rmSync(path.join(views, readdirSync(views).sort()[0]));
  await goTo(`./?open=${id}`);
  await dimsAre('25 mm', '20 mm', '10 mm');
  await inStrip(2);
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_|status of 404/.test(e)), []));
