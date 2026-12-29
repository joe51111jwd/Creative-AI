// Recording: everything reaches the disk, nothing reaches Claude, and what was
// kept can be watched back and traced from cause to effect.
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { bench, dimsAre, idle, openPage, speak, test, text, until, wait } from './page.js';

openPage(null, { build: false });

const HOME = process.env.TALK_CAD_RECORDINGS;
const sessions = () => readdirSync(HOME).sort();
const read = (id, file) => readFileSync(path.join(HOME, id, file), 'utf8');
const events = (id) => read(id, 'events.ndjson').trim().split('\n').map((l) => JSON.parse(l));
const recording = () => until(() => document.querySelector('.clock')?.textContent > '0:00');

// The list may name the sides. Nothing else may, and none of them can be pressed.
async function namesNoSide() {
  assert.equal(await bench.page.locator('.sides li').count(), 6);
  assert.equal(await bench.page.locator('#record :is(button, a, [role=button])').filter({ hasText: /front|back|left|right|top|bottom|edge|next/i }).filter({ hasNotText: 'Stop' }).count(), 0);
  assert.doesNotMatch(await text('#ask-text'), /\b(front|back|left|right|top|bottom|edge)\b/i);
}

test('one press records, and the screen says what is being kept', async () => {
  await bench.page.click('#start');
  await recording();
  await until(() => /Being written down/.test(document.querySelector('#record').textContent));
  assert.match(await text('#record'), /frames a second/);
  assert.match(await text('#ask-text'), /^Turn it slowly all the way round/);
  await namesNoSide();
});

test('words, sides and marks are kept', async () => {
  await speak('It is an L shaped bracket with two holes in the bottom.');
  await wait(1200);
  await speak('this is the back');
  await until(() => document.querySelector('.sides [data-side=back]').textContent === 'Back, seen');
  assert.equal(await bench.page.locator('.sides .seen').count(), 1);
  await namesNoSide();
  await bench.page.keyboard.press('m');
  await speak("That's wrong.");
  await until(() => /\(2\)/.test(document.querySelector('#mark').textContent));
  await wait(5000);
});

test('stopping saves a complete session', async () => {
  await bench.page.click('#stop-recording');
  await bench.page.getByPlaceholder('What was the part?').fill('Shelf bracket');
  await bench.page.getByPlaceholder('What should the model get right?', { exact: false }).fill('The bend is a sharp corner.');
  await bench.page.getByRole('button', { name: 'Save notes' }).click();
  await until(() => /Notes saved/.test(document.querySelector('#record').textContent));
  const [id] = sessions();
  const all = events(id);
  const summary = JSON.parse(read(id, 'summary.json'));
  assert.ok(summary.camera.fps > 15, `camera at ${summary.camera.fps}`);
  assert.ok(summary.per_second.stills > 1 && summary.per_second.stills < 2.6, `${summary.per_second.stills} stills a second`);
  assert.equal(summary.events.mark, 2);
  assert.deepEqual(all.filter((e) => e.type === 'side').map((e) => [e.side, e.by]), [['back', 'said']]);
  for (const film of summary.films) assert.ok(statSync(path.join(HOME, id, film.file)).size > 50000, film.file);
  assert.deepEqual(summary.films.map((f) => f.file.split('-')[0]).sort(), ['camera', 'screen']);
  // Every still an event names is a real picture.
  for (const e of all.filter((x) => x.type === 'still' || x.type === 'view')) assert.deepEqual([...readFileSync(path.join(HOME, id, e.file)).subarray(0, 2)], [0xff, 0xd8], e.file);
  assert.match(read(id, 'SUMMARY.md'), /The bend is a sharp corner[\s\S]*Problems the person marked\n- `0:/);
  assert.ok(read(id, 'frames.csv').split('\n').length > 100);
});

test('what Claude would have been sent is written down, and nothing was sent', async () => {
  assert.equal(bench.asked.length, 0);
  const [id] = sessions();
  const all = events(id);
  const byId = new Map(all.map((e) => [e.id, e]));
  const talk = all.find((e) => e.type === 'request' && e.task === 'talk');
  assert.equal(talk.sent, false);
  assert.match(byId.get(talk.cause).text, /L shaped bracket/); // the words that led to it
  assert.equal(byId.get(byId.get(talk.cause).cause).type, 'words'); // and the mic before that
  const kept = JSON.parse(read(id, talk.file));
  assert.match(kept.prompt, /NEW words:\nIt is an L shaped bracket/);
  assert.ok(kept.pictures.length >= 1);
  for (const p of kept.pictures) assert.ok(statSync(path.join(HOME, id, p.file)).size > 5000);
  assert.ok(all.every((e, i) => e.id === i + 1), 'events are numbered in order');
  assert.doesNotMatch(read(id, 'SUMMARY.md'), /object Object|undefined/);
  for (const e of all) if (e.cause) assert.ok(byId.has(e.cause), `event ${e.id} has no cause ${e.cause}`);
});

test('a recording that is cut off still plays', async () => {
  const [, before] = [null, sessions().length];
  await bench.page.getByRole('button', { name: 'All recordings' }).click();
  await bench.page.click('#start');
  await recording();
  await wait(4500);
  bench.page.once('dialog', (d) => d.accept());
  await bench.page.goto(new URL('review.html', bench.page.url()).href);
  assert.equal(sessions().length, before + 1);
  await until(() => document.querySelector('#camera').readyState >= 2);
  assert.ok(events(sessions().at(-1)).some((e) => e.type === 'view'), 'it finds its own sides, not the last recording’s');
  assert.match(await text('#facts'), /cut off early/);
  assert.ok(await bench.page.evaluate(() => document.querySelector('#camera').videoWidth) > 600);
});

test('watching back shows the words, and what they led to', async () => {
  await bench.page.goto(new URL(`review.html?id=${sessions()[0]}`, bench.page.url()).href);
  await bench.page.getByRole('button', { name: /Heard: It is an L shaped/ }).click();
  assert.ok(readdirSync(path.join(HOME, sessions()[0])).includes('project.json'));
  assert.deepEqual(await bench.page.locator('header .button:visible').allTextContents(), ['Build the model from this'], 'nothing was modelled, so there is nothing to open or save');
  await until(() => /It led to/.test(document.querySelector('#detail').textContent));
  await bench.page.locator('#detail').getByRole('button', { name: /Would have asked Claude/ }).click();
  await until(() => document.querySelector('#detail img')?.naturalWidth > 300);
  assert.match(await text('#detail'), /The exact message/);
  const at = await text('#clock');
  await bench.page.click('#play');
  await until((t) => document.querySelector('#clock').textContent > t && !document.querySelector('#camera').paused, at);
  const apart = await bench.page.evaluate(async () => {
    await new Promise((ok) => setTimeout(ok, 1200));
    const [c, s] = ['camera', 'screen'].map((x) => document.getElementById(x));
    return Math.abs(c.currentTime - s.currentTime);
  });
  assert.ok(apart < 0.6, `the two films are ${apart} s apart`);
});

test('watching back shows the model after each answer', async () => {
  const id = '20990101-000000';
  for (const sub of ['models', 'requests']) mkdirSync(path.join(HOME, id, sub), { recursive: true });
  writeFileSync(path.join(HOME, id, 'requests/001.json'), JSON.stringify({ prompt: 'Make it longer', pictures: [] }));
  for (const n of ['001', '002']) {
    copyFileSync(new URL('../example/1.jpg', import.meta.url), path.join(HOME, id, `models/${n}.jpg`));
    writeFileSync(path.join(HOME, id, `models/${n}.json`), '{}');
  }
  writeFileSync(path.join(HOME, id, 'session.json'), JSON.stringify({ started: '2099-01-01T00:00:00Z', finished: true, seconds: 5 }));
  writeFileSync(path.join(HOME, id, 'events.ndjson'), [
    { id: 1, t: 1000, type: 'request', task: 'words', pictures: 0, file: 'requests/001.json', sent: true },
    { id: 2, t: 2000, type: 'model', cause: 1, file: 'models/001.jpg', part: 'models/001.json' },
    { id: 3, t: 3000, type: 'model', cause: 1, file: 'models/002.jpg', part: 'models/002.json' },
    { id: 4, t: 4000, type: 'model', cause: 1, file: 'models/002.jpg', part: 'models/002.json' },
  ].map((e) => `${JSON.stringify(e)}\n`).join(''));
  await bench.page.goto(new URL(`review.html?id=${id}`, bench.page.url()).href);
  const models = bench.page.locator('#story').getByRole('button', { name: /Model after this answer/ });
  await until(() => document.querySelectorAll('#story button').length === 4);
  assert.deepEqual((await models.allTextContents()).map((x) => /replaced at 0:04\.0/.test(x)), [false, true, false]);
  await bench.page.locator('#story').getByRole('button', { name: /Asked Claude/ }).click();
  await bench.page.locator('#detail').getByRole('button', { name: /Model after this answer/ }).first().click();
  await until(() => document.querySelector('#detail img')?.naturalWidth > 300);
  assert.match(await bench.page.locator('#detail img').getAttribute('src'), /models\/001\.jpg$/);
  assert.match(await bench.page.locator('#detail a').getAttribute('href'), /models\/001\.json$/);
  assert.doesNotMatch(await text('#detail'), /The model at that moment/);
});

test('the notes can be read and changed while watching back', async () => {
  const [id] = sessions();
  const { page } = bench;
  await page.goto(new URL(`review.html?id=${id}`, page.url()).href);
  await until(() => document.querySelector('#name').value === 'Shelf bracket');
  assert.equal(await page.inputValue('#notes'), 'The bend is a sharp corner.');
  await page.route('**/notes', (r) => r.abort()); // they also save by themselves
  await page.fill('#name', '');
  await page.locator('#name').pressSequentially('Left shelf bracket');
  await page.fill('#notes', '');
  await page.locator('#notes').pressSequentially('Both holes go right through.');
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.inputValue('#notes'), 'Both holes go right through.');
  assert.deepEqual([await text('#play'), await text('#clock')], ['Play', '0:00.0']);

  await page.getByRole('button', { name: 'Save notes' }).click();
  await until(() => document.querySelector('#noted').textContent === 'The notes could not be saved.');
  assert.match(await text('#title'), /^Shelf bracket \d/);
  await page.unroute('**/notes');

  await page.getByRole('button', { name: 'Save notes' }).click();
  await until(() => document.querySelector('#noted').textContent === 'Notes saved.');
  assert.match(read(id, 'SUMMARY.md'), /Both holes go right through\./);
  const titles = () => page.evaluate(() => [document.querySelector('#title').textContent, document.querySelector('#which').selectedOptions[0].text, document.title]);
  const date = await text('#title small');
  assert.match(date, /\d/);
  const want = [`Left shelf bracket ${date}`, `Left shelf bracket · ${date}`, `Left shelf bracket · ${date} · Talk CAD`];
  assert.deepEqual(await titles(), want);

  await page.reload();
  await until(() => /^Left shelf bracket /.test(document.querySelector('#title').textContent)); // written after the notes, once the events are read
  assert.deepEqual([await page.inputValue('#name'), await page.inputValue('#notes')], ['Left shelf bracket', 'Both holes go right through.']);
  assert.deepEqual(await titles(), want);
});

test('building live asks for no side either, and a side they name is still ticked', async () => {
  const { page } = bench;
  await page.goto(new URL('./', page.url()).href);
  await page.getByLabel('Only record, do not build').uncheck();
  await page.click('#start');
  await recording();
  await namesNoSide();
  await speak('this is the back');
  await until(() => document.querySelector('.glance [data-side=back]').textContent === 'Back, seen');
  await namesNoSide();
  await page.click('#stop-recording');
  await until(() => /Watch it back|Press to stop now/.test(document.querySelector('#record').textContent));
  if (await page.locator('#stop-recording').count()) await page.click('#stop-recording');
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
});

test('saying it is wrong marks the problem and has the model compared with the pictures, and "mark that" only marks', async () => {
  const { page } = bench;
  const spoken = () => bench.asked.map((a) => a.prompt.split('NEW words:\n')[1]?.split('\n')[0]).filter(Boolean);
  const marked = (n) => until((want) => document.querySelector('#mark').textContent === `Problem marked (${want})`, n);
  await page.getByRole('button', { name: 'All recordings' }).click();
  await page.click('#start');
  await recording();
  await until(() => document.querySelector('#mic').textContent === 'Mic on');
  bench.answers = [[{ say: 'A block.' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 60, h: 20 } } }]];
  await speak('It is a small flat block.');
  await dimsAre('60 mm', '20 mm', '10 mm');
  await idle();
  const from = spoken().length;
  const compared = (words) => bench.asked.some((a) => /whether the model matches the real part/.test(a.prompt) && a.prompt.includes(`Person: ${words}`));
  await speak("That's wrong.");
  await marked(1);
  for (let i = 0; i < 160 && !compared("That's wrong."); i++) await wait(50);
  assert.ok(compared("That's wrong."));
  await idle();
  await speak('Mark that.');
  await marked(2);
  await wait(1500);
  assert.equal(spoken().length, from);
  await speak("No, that's not right.");
  await marked(3);
  for (let i = 0; i < 160 && !compared("No, that's not right."); i++) await wait(50);
  assert.ok(compared("No, that's not right."));
  await idle();
  const marks = ['mark the problem', 'mark this problem', 'mark that problem', 'mark this as wrong'];
  for (const [i, words] of marks.entries()) {
    await speak(words);
    await marked(4 + i);
  }
  await wait(1500);
  assert.equal(spoken().length, from);
  await page.click('#stop-recording');
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  const id = sessions().findLast((s) => s < '2099'); // the made-up one of that year is not this one
  assert.equal(events(id).filter((e) => e.type === 'mark').length, 7);
});

test('another website cannot use the recorder', async () => {
  const { origin } = new URL(bench.page.url());
  const ask = (headers) => fetch(`${origin}/rec/new`, { method: 'POST', body: '{}', headers }).then((r) => r.status);
  assert.equal(await ask({ origin: 'https://example.com' }), 403);
  const id = sessions()[0];
  const write = (file) => fetch(`${origin}/rec/${id}/write?at=0&file=${encodeURIComponent(file)}`, { method: 'POST', body: 'x' }).then((r) => r.status);
  assert.deepEqual([await write('../../x.json'), await write('/etc/x.txt'), await write('a/../b.txt')], [400, 400, 400]);
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_/.test(e)), []));
