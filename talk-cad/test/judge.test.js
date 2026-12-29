// After a check that changed the model, Claude says which of the two matches the photos better.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bench, idle, openPage, speak, steadyCamera, steps, test, until, wait } from './page.js';

openPage(steadyCamera);
const HOME = process.env.TALK_CAD_RECORDINGS;
const events = () => readFileSync(path.join(HOME, readdirSync(HOME).sort().at(-1), 'events.ndjson'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const KEPT = 'I kept the earlier model, it matched the pictures better.';
const said = (t) => until((w) => document.querySelector('#said').textContent === w, t);
const count = (n) => until((want) => document.querySelectorAll('#steps li').length === want, n);
const block = [{ say: 'A block.' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 60, h: 20 } } }];
const hole = (id, x) => ({ feature: { id, type: 'hole', axis: '-Z', at: [x, 0, 10], d: 5 } });
async function soon(done, what) {
  for (let i = 0; i < 450 && !done(); i++) await wait(20);
  assert.ok(done(), what);
}
// A check that gives this answer, up to the moment the two models are being judged.
async function check(answer, verdict) {
  await idle();
  const from = bench.judged.length;
  bench.answers = [answer];
  bench.verdicts = [verdict];
  await bench.page.click('#compare');
  await soon(() => bench.judged.length > from, 'the two models are judged');
}

test('"before" brings the earlier model back, with one sentence and no undo step', async () => {
  bench.answers = [block, [{ say: 'A hole.' }, hole('h1', -20)]];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await speak('It is a flat block.');
  await count(1);
  await until(() => document.querySelector('#rough-tag').hidden);
  await idle();
  await speak('There is a hole in it.');
  await count(2);
  await check([{ say: 'Another hole.' }, hole('h2', 0)], [{ wait: 500 }, { better: 'before' }]);
  assert.equal(await steps(), 3);
  await said(KEPT);
  await count(2);
  const { prompt, images } = bench.judged[0];
  assert.match(prompt, /BEFORE\. MODEL.*\n\d\. AFTER\. MODEL/);
  assert.ok(images >= 3 && images <= 5, `${images} pictures`);
  await bench.page.click('#undo');
  await count(1); // the hole from before the check
  await bench.page.click('#redo');
  await count(2);
});

test('"after" and an answer that cannot be read leave the new model', async () => {
  await check([{ say: 'A hole in the middle.' }, hole('h2', 0)], [{ better: 'after' }]);
  await wait(500);
  assert.equal(await steps(), 3);
  await check([{ say: 'A hole at the end.' }, hole('h3', 20)], [{ verdict: 'before, I think' }]);
  await wait(500);
  assert.equal(await steps(), 4);
  await said('A hole at the end.');
});

test('a check that changes nothing is not judged', async () => {
  await idle();
  const [asked, judged] = [bench.asked.length, bench.judged.length];
  bench.answers = [[{ say: 'It matches.' }]];
  await bench.page.click('#compare');
  await soon(() => bench.asked.length > asked, 'the check is sent');
  await said('It matches.');
  await idle();
  await wait(300);
  assert.equal(bench.judged.length, judged);
});

test('words said meanwhile are answered at once and keep the new model', async () => {
  await check([{ say: 'One more hole.' }, hole('h4', 10)], [{ wait: 3000 }, { better: 'before' }]);
  const judged = bench.judged.at(-1).at;
  const from = bench.asked.length;
  bench.answers = [[{ say: 'Noted.' }]];
  await speak('the outside of it is painted blue');
  await soon(() => bench.asked.length > from, 'the words are sent');
  assert.ok(bench.asked[from].at - judged < 2500, 'they do not wait for the verdict');
  await said('Noted.');
  await wait(Math.max(0, judged + 3500 - Date.now()));
  assert.equal(await steps(), 5);
});

test('Stop waits for the verdict, and the recording has it', async () => {
  await check([{ say: 'A last hole.' }, hole('h5', -10)], [{ wait: 1500 }, { better: 'before' }]);
  await bench.page.click('#stop-recording');
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  assert.equal(await steps(), 5);
  const all = events();
  const judged = all.filter((e) => e.type === 'judged');
  assert.deepEqual(judged.map((e) => [e.better, e.kept]), [['before', true], ['after', false], ['before', true]]);
  assert.equal(all.find((e) => e.id === judged[0].cause).task, 'judge');
  assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []);
});
