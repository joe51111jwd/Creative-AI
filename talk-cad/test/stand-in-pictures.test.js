// A sentence shows as a stand-in at once, also while what the pictures show is being worked in.
import assert from 'node:assert/strict';
import { bench, dimsAre, gate, idle, openPage, speak, steadyCamera, test, until, wait } from './page.js';

openPage(steadyCamera);

const KEPT = 'I kept the earlier model, the new one did not hold together.';
const block = [{ say: 'A block.' }, { param: 'w', value: 77, source: 'guess' }, { param: 'deep', value: 20, source: 'said' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 'deep' } } }];
const idIn = (prompt) => /\b(new_\d+)"/.exec(prompt.split('---- NOW ----')[1])[1];
const post = (id, depth, x = -25) => ({ feature: { id, type: 'extrude', at: [x, 0, 9], depth: depth + 1, shape: { kind: 'circle', d: 8 } } });
const hole = (id, x) => ({ feature: { id, type: 'hole', axis: '-Z', at: [x, 0, 10], d: 5 } });
const count = (n) => until((want) => document.querySelectorAll('#steps li').length === want, n);
const ids = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part.features.map((f) => f.id));
const idsAre = (...want) => until((w) => JSON.stringify(JSON.parse(localStorage.getItem('talk-cad')).part.features.map((f) => f.id)) === JSON.stringify(w), want).catch(async () => assert.deepEqual(await ids(), want));
const undo = () => bench.page.click('#undo');
const looks = () => bench.asked.filter((a) => /No new words: they/.test(a.prompt)).length;
const checks = () => bench.asked.filter((a) => /whether the model matches/.test(a.prompt)).length;
async function reaches(count, n) {
  for (const end = Date.now() + 9000; count() < n && Date.now() < end; ) await wait(20);
  assert.equal(count(), n);
}
// Says it, and returns the id of its stand-in once that is asked for, which has to be at once.
async function sayMeanwhile(words) {
  const asked = bench.quick.length;
  const said = await speak(words);
  await reaches(() => bench.quick.length, asked + 1);
  assert.ok(bench.quick.at(-1).at - said < 500, `${bench.quick.at(-1).at - said} ms`);
  return idIn(bench.quick.at(-1).prompt);
}
// They begin another sentence, which holds the full request for the one before it back.
const goOn = () => bench.page.evaluate(() => window.mic.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: 'and then' }], { isFinal: false })] }));

test('a first full version that lands as a whole leaves the stand-in and the size of words that wait', async () => {
  const [fill, first, second] = [gate(), gate(), gate()];
  bench.answers = [block, [{ wait: first.opened }, { say: 'Noted.' }], (prompt) => [{ wait: second.opened }, post(idIn(prompt), 12)]];
  bench.looks = [[{ wait: fill.opened }, { say: 'A hole.' }, hole('seen_hole', 10)]];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await speak('It is a small flat block.');
  await dimsAre('77 mm', '20 mm', '10 mm');
  await reaches(looks, 1);
  bench.quicks = [[{ say: 'Yes.' }], (prompt) => [{ param: 'w', value: 90, source: 'said' }, post(idIn(prompt), 5)]];
  await speak('It looks about right to me so far.');
  await reaches(() => bench.quick.length, 1);
  const id = await sayMeanwhile('Stretch it to my thumb with a post at the left end.');
  await dimsAre('90 mm', '20 mm', '15 mm');
  fill.open();
  await wait(300);
  first.open();
  await idsAre('body', 'seen_hole', id);
  await dimsAre('90 mm', '20 mm', '15 mm');
  second.open();
  await dimsAre('90 mm', '20 mm', '22 mm');
  await idle();
  await idsAre('body', 'seen_hole', id);
  await undo();
  await dimsAre('77 mm', '20 mm', '10 mm');
  await idsAre('body', 'seen_hole');
});

test('words during a first full version that has changed the part already show before it ends', async () => {
  await bench.page.click('#new');
  await count(0);
  const [fill, full] = [gate(), gate()];
  const from = looks();
  bench.answers = [block, (prompt) => [{ wait: full.opened }, post(idIn(prompt), 12)]];
  bench.looks = [[hole('seen_hole', 10), { wait: fill.opened }, hole('other_hole', 25)]];
  bench.quicks = [(prompt) => [post(idIn(prompt), 5)]];
  await speak('It is a small flat block.');
  await reaches(looks, from + 1);
  await count(2);
  const id = await sayMeanwhile('There is a tall post at the left end.');
  await count(3);
  await dimsAre('77 mm', '20 mm', '15 mm');
  fill.open();
  await idsAre('body', 'seen_hole', 'other_hole', id);
  await dimsAre('77 mm', '20 mm', '15 mm');
  full.open();
  await dimsAre('77 mm', '20 mm', '22 mm');
  await idle();
  await idsAre('body', 'seen_hole', 'other_hole', id);
  await undo();
  await idsAre('body', 'seen_hole', 'other_hole');
  await undo();
  await idsAre('body');
});

async function check(...lines) {
  await idle();
  const from = checks();
  const { opened, open } = gate();
  const at = lines.indexOf('wait');
  bench.answers = [lines.with(at, { wait: opened })];
  await bench.page.click('#compare');
  await reaches(checks, from + 1);
  return open;
}

test('a loose stand-in is no fault of the check that is still answering', async () => {
  const open = await check(hole('seen_hole', 10), 'wait', hole('other_hole', 25));
  await count(2);
  bench.quicks = [(prompt) => [post(idIn(prompt), 5, 80)]];
  bench.answers.push((prompt) => [post(idIn(prompt), 12)]);
  const id = await sayMeanwhile('There is a tall post at the left end.');
  await count(3);
  await goOn();
  open();
  await dimsAre('77 mm', '20 mm', '22 mm');
  await idle();
  await idsAre('body', 'seen_hole', 'other_hole', id);
  assert.doesNotMatch(await bench.page.locator('#log').textContent(), new RegExp(KEPT));
  await undo();
  await idsAre('body', 'seen_hole', 'other_hole');
  await undo();
  await idsAre('body');
});

test('a check that is taken back takes no stand-in along', async () => {
  const open = await check(hole('seen_hole', 10), 'wait', post('far_post', 5, 80));
  await count(2);
  bench.quicks = [(prompt) => [{ param: 'w', value: 90, source: 'said' }, post(idIn(prompt), 5)]];
  const full = gate();
  const answer = (prompt) => {
    if (/NEW words:\n/.test(prompt)) return [{ wait: full.opened }, post(idIn(prompt), 12)];
    bench.answers.unshift(answer); // the check may first be asked to mend its loose post
    return [{ say: 'It stays.' }];
  };
  bench.answers.push(answer);
  const id = await sayMeanwhile('Stretch it to my thumb with a post at the left end.');
  await count(3);
  await goOn();
  open();
  await until((t) => document.querySelector('#log').textContent.includes(t), KEPT);
  await idsAre('body', id);
  await dimsAre('90 mm', '20 mm', '15 mm');
  full.open();
  await dimsAre('90 mm', '20 mm', '22 mm');
  await idle();
  await undo();
  await dimsAre('77 mm', '20 mm', '10 mm');
  await idsAre('body');
  assert.deepEqual(bench.errors, []);
});
