// A check that leaves the model worse than it was is taken back.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bench, dimsAre, idle, openPage, size, speak, steadyCamera, steps, test, until, wait } from './page.js';

openPage(steadyCamera);
const HOME = process.env.TALK_CAD_RECORDINGS;
const events = () => readFileSync(path.join(HOME, readdirSync(HOME).sort().at(-1), 'events.ndjson'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const KEPT = 'I kept the earlier model, the new one did not hold together.';
const said = (t) => until((w) => document.querySelector('#said').textContent === w, t);
const count = (n) => until((want) => document.querySelectorAll('#steps li').length === want, n);
const checks = () => bench.asked.filter((a) => /whether the model matches/.test(a.prompt)).length;
const block = [{ say: 'A block.' }, { param: 'w', label: 'Width', value: 60, source: 'guess' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 20 } } }];
const peg = (id, x) => ({ feature: { id, type: 'cylinder', d: 6, h: 14, at: [x, 0, 0], axis: 'Z' } });
const hole = { feature: { id: 'h', type: 'hole', axis: '-Z', at: [10, 0, 10], d: 5 } };
async function check(...answers) {
  await idle();
  const from = checks();
  bench.answers = answers;
  await bench.page.click('#compare');
  for (let i = 0; i < 100 && checks() === from; i++) await wait(50);
  assert.equal(checks(), from + 1);
}

test('a check that leaves a loose piece is taken back', async () => {
  bench.answers = [block, [{ say: 'A peg.' }, peg('peg', -10)]];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await speak('It is a flat block.');
  await dimsAre('60 mm', '20 mm', '10 mm');
  await until(() => document.querySelector('#rough-tag').hidden);
  await idle();
  await speak('There is a peg on it.');
  await count(2);
  await check([{ say: 'A second peg.' }, peg('far', 80), { param: 'w', value: 50, source: 'guess' }]);
  await said(KEPT);
  await idle();
  await dimsAre('60 mm', '20 mm', '14 mm');
  assert.equal(await steps(), 2);
});

test('one undo then takes back what came before the check', async () => {
  await bench.page.click('#undo');
  await count(1);
  await dimsAre('60 mm', '20 mm', '10 mm');
});

test('a check that adds a hole properly stays', async () => {
  await check([{ say: 'A hole.' }, hole]);
  await count(2);
  await idle();
  await wait(300);
  assert.equal(await steps(), 2);
  await said('A hole.');
});

test('a size typed during the check is still there afterwards', async () => {
  await check([{ say: 'One more peg.' }, peg('far', 80), { wait: 2500 }]);
  await count(3);
  await size('Width').fill('70');
  await size('Width').press('Enter');
  await idle();
  await wait(300);
  assert.equal(await size('Width').inputValue(), '70 mm');
  assert.equal(await steps(), 3);
});

test('a part that sticks out counts, also when it did so before the check', async () => {
  const blade = (id, x) => ({ feature: { id, type: 'cylinder', d: 4, h: 30, at: [x, 20, 0] } });
  await idle();
  bench.answers = [[{ say: 'A case.' }, { feature: { id: 'case', type: 'extrude', at: [0, 20, 0], depth: 20, shape: { kind: 'rect', w: 30, h: 20 }, hollow: { t: 2, open: ['-Z'] } } }]];
  await speak('There is a hollow case on the side.');
  await count(4);
  await check([{ say: 'A blade.' }, blade('blade', 0)]);
  await said(KEPT);
  await idle();
  assert.equal(await steps(), 4);
  bench.answers = [[{ say: 'A blade.' }, blade('blade', 0)]];
  await speak('There is a blade in that case.');
  await count(5);
  await check([{ say: 'Another hole.' }, { feature: { ...hole.feature, id: 'h2', at: [-20, 0, 10] } }]);
  await count(6);
  await idle();
  assert.equal(await steps(), 6);
});

test('the recording has both counts, caused by the check', async () => {
  await bench.page.click('#stop-recording');
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  const all = events();
  const kept = all.filter((e) => e.type === 'kept');
  assert.equal(kept.length, 2);
  assert.deepEqual([kept[0].before, kept[0].after], [{ errors: 0, warnings: 0 }, { errors: 0, warnings: 1 }]);
  assert.equal(kept[1].after.warnings, kept[1].before.warnings + 1);
  assert.equal(all.find((e) => e.id === kept[0].cause).task, 'check');
  assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []);
});
