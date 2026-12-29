// A recording made with "Only record, do not build" gets its model afterwards, from its own page.
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { bench, dimsAre, idle, openPage, steps, test, text, until, wait } from './page.js';

const [WORDS, SILENT, MODELLED, TALKED] = ['20261201-101500', '20261202-101500', '20261203-101500', '20261204-101500'];
const body = (w) => ({ id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w, h: 20 } });
const views = [1, 2].map((n) => ({ id: n, t: n * 1000, type: 'view', view: n, file: `views/00${n}.jpg`, width: 1280, height: 960 }));
const heard = [
  { id: 3, t: 3000, type: 'heard', text: 'It is a yellow hinge', via: 'voice' },
  { id: 4, t: 4000, type: 'heard', text: 'show me the back', via: 'voice' },
  { id: 5, t: 4001, type: 'command', text: 'show me the back', cause: 4 },
];
function made(id, events, project) {
  const dir = path.join(process.env.TALK_CAD_RECORDINGS, id);
  mkdirSync(path.join(dir, 'views'), { recursive: true });
  for (const n of [1, 2]) copyFileSync(`example/${n}.jpg`, path.join(dir, `views/00${n}.jpg`));
  writeFileSync(path.join(dir, 'events.ndjson'), events.map((e) => `${JSON.stringify(e)}\n`).join(''));
  if (project) writeFileSync(path.join(dir, 'project.json'), JSON.stringify(project));
}
const blank = { name: 'Untitled part', params: {}, features: [], notes: [] };
made(WORDS, [...views, ...heard]);
made(SILENT, views);
made(MODELLED, [...views, ...heard], { part: { ...blank, features: [body(33)] }, talk: [] });
made(TALKED, [...views, ...heard], { part: blank, talk: [{ who: 'person', text: 'It is a green clamp' }] });

openPage();
const goTo = (where) => bench.page.goto(new URL(where, bench.page.url()).href);
const button = () => bench.page.getByRole('link', { name: 'Build the model from this' });
async function press(id) {
  await goTo(`review.html?id=${id}`);
  await button().click();
}
const noted = (words) => until((w) => document.querySelector('#idle-note')?.textContent.includes(w), words);
const requests = () => [...bench.asked, ...bench.begun];

test('a recording with a model has no button to build one', async () => {
  await goTo(`review.html?id=${MODELLED}`);
  await bench.page.getByRole('link', { name: 'Open this model' }).waitFor();
  assert.equal(await button().count(), 0);
});

test('pressing the button asks once, with the pictures and the words, and the model appears', async () => {
  await goTo(`./?open=${MODELLED}`);
  await dimsAre('33 mm', '20 mm', '10 mm');
  await until(() => document.querySelectorAll('#views img').length === 2);
  await wait(1500); // until they are written too
  bench.looks = [[{ say: 'A hinge.' }, { feature: body(44) }]];
  await press(WORDS);
  await dimsAre('44 mm', '20 mm', '10 mm');
  await idle();
  assert.equal(new URL(bench.page.url()).search, '');
  assert.equal(await bench.page.locator('#stage').getAttribute('data-mode'), 'photo');
  await wait(5000); // another look would begin within a second, a comparison after 4
  assert.equal(requests().length, 1);
  const [{ prompt, pictures }] = requests();
  assert.match(prompt, /Person: It is a yellow hinge/);
  assert.doesNotMatch(prompt, /Person: show me the back/);
  for (const n of [1, 2]) assert.ok(pictures.some((p) => Buffer.from(p, 'base64').equals(readFileSync(`example/${n}.jpg`))), `picture ${n} is sent`);
});

test('Undo takes the model back, and then brings the earlier part', async () => {
  await bench.page.click('#undo');
  await until(() => !document.querySelector('#steps li'));
  await bench.page.click('#undo');
  await dimsAre('33 mm', '20 mm', '10 mm');
  assert.equal(await bench.page.locator('#views img').count(), 2, 'its own pictures');
});

test('a reload does not ask again', async () => {
  await bench.page.reload();
  await dimsAre('33 mm', '20 mm', '10 mm');
  await wait(2000);
  assert.equal(requests().length, 1);
});

test('it works without a word, and with the talk that was saved', async () => {
  for (const [id, w, said] of [[SILENT, 55, /This is the start\./], [TALKED, 66, /Person: It is a green clamp/]]) {
    bench.looks = [[{ feature: body(w) }]];
    await press(id);
    await dimsAre(`${w} mm`, '20 mm', '10 mm');
    await idle();
    assert.match(requests().at(-1).prompt, said);
    assert.doesNotMatch(requests().at(-1).prompt, /yellow hinge/);
  }
  assert.equal(requests().length, 3);
});

test('when only recording, or signed out, nothing is sent and it says what to do', async () => {
  await goTo('./');
  const only = bench.page.getByRole('checkbox', { name: /Only record/ });
  await only.check();
  await press(WORDS);
  await noted('Untick “Only record, do not build” first.');
  await only.uncheck();
  bench.state = 'signed_out';
  await press(WORDS);
  await noted('Claude Code is signed out');
  assert.match(await text('#idle-note'), /press “Build the model from this”/);
  assert.equal(await steps(), 1, 'the part on screen stays');
  assert.equal(requests().length, 3);
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_|status of 404/.test(e)), []));
