// A sentence shows as a quick stand-in at once, and the full answer takes its place.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bench, dimsAre, gate, idle, openPage, speak, steadyCamera, steps, test, until, wait } from './page.js';

openPage(`(${steadyCamera})()`);
const HOME = process.env.TALK_CAD_RECORDINGS;
const events = () => readFileSync(path.join(HOME, readdirSync(HOME).sort().at(-1), 'events.ndjson'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));

const block = [{ say: 'A block.' }, { param: 'w', value: 77, source: 'guess' }, { param: 'deep', value: 20, source: 'said' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 'deep' } } }];
const idIn = (prompt) => /\b(new_\d+)"/.exec(prompt.split('---- NOW ----')[1])[1];
const boss = (id, depth) => ({ feature: { id, type: 'extrude', at: [0, 0, 9], depth: depth + 1, shape: { kind: 'circle', d: 8 } } });
const standIn = (prompt) => [boss(idIn(prompt), 5), boss(`${idIn(prompt)}_2`, 4), { say: 'A boss.' }];
const hole = (id) => ({ feature: { id, type: 'hole', axis: '-Z', at: [25, 0, 10], d: 5 } });
const count = (n) => until((want) => document.querySelectorAll('#steps li').length === want, n);
const ids = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part.features.map((f) => f.id));
const undo = () => bench.page.click('#undo');

test('a stand-in shows within 3 s, the full answer takes its place, and one undo takes back both', async () => {
  bench.answers = [block];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await speak('It is a small flat block.');
  await dimsAre('77 mm', '20 mm', '10 mm');
  await until(() => document.querySelector('#rough-tag').hidden);
  await idle();
  assert.equal(bench.quick.length, 0, 'the first sketch is quick enough by itself');

  bench.quicks = [standIn];
  bench.answers = [(prompt) => [{ wait: 4000 }, { say: 'A tall boss.' }, boss(idIn(prompt), 12)]];
  const began = Date.now();
  await speak('There is a round boss in the middle of it.');
  await dimsAre('77 mm', '20 mm', '15 mm');
  assert.ok(Date.now() - began < 3000, `${Date.now() - began} ms`);
  await count(3);
  await dimsAre('77 mm', '20 mm', '22 mm');
  await count(2);
  await idle();
  const id = idIn(bench.quick.at(-1).prompt);
  assert.deepEqual(await ids(), ['body', id]);
  assert.equal(idIn(bench.asked.findLast((a) => /NEW words:\n/.test(a.prompt)).prompt), id);
  assert.equal(bench.quick.at(-1).images, 0);
  await undo();
  await count(1);
  await dimsAre('77 mm', '20 mm', '10 mm');
  await wait(800); // for the recording to be written
  const all = events();
  const request = all.find((e) => e.type === 'request' && e.task === 'quick');
  assert.ok(all.some((e) => e.type === 'reply' && e.cause === request.id));
});

test('a remark about the app adds nothing, not even a step to undo', async () => {
  await idle();
  const disabled = await bench.page.locator('#undo').isDisabled();
  bench.quicks = [standIn];
  bench.answers = [[{ wait: 2500 }, { say: 'Noted as a wish.' }]];
  await speak('We need some sort of a ring light feature.');
  await count(3);
  await until(() => document.querySelector('#said').textContent === 'Noted as a wish.');
  await count(1);
  await idle();
  assert.deepEqual(await ids(), ['body']);
  assert.equal(await bench.page.locator('#undo').isDisabled(), disabled);
});

test('a size they said stays, and a late quick answer changes nothing', async () => {
  bench.quicks = [[{ param: 'w', value: 90, source: 'said' }]];
  bench.answers = [[{ wait: 1500 }, { say: 'Longer.' }]];
  await speak('Stretch it out to where my thumb is.');
  await dimsAre('90 mm', '20 mm', '10 mm');
  await until(() => document.querySelector('#said').textContent === 'Longer.');
  await idle();
  await dimsAre('90 mm', '20 mm', '10 mm');

  const late = gate();
  bench.quicks = [(prompt) => [{ wait: late.opened }, ...standIn(prompt)]];
  bench.answers = [[{ say: 'A hole.' }, hole('side_hole')]];
  await speak('There is a hole near the edge of it.');
  await count(2);
  late.open();
  await wait(600);
  await idle();
  assert.deepEqual(await ids(), ['body', 'side_hole']);
  await undo();
  await count(1);
});

test('when the full answer fails the stand-in stays, and the next try takes its place', async () => {
  await idle();
  const asked = bench.quick.length;
  bench.quicks = [standIn];
  bench.answers = [[{ wait: 1500 }, new Error('gone')], (prompt) => [{ say: 'A tall boss.' }, boss(idIn(prompt), 12)]];
  await speak('There is a round boss in the middle of it.');
  await count(3);
  await until(() => /Trying again/.test(document.querySelector('#problem').textContent));
  await count(3);
  await dimsAre('90 mm', '20 mm', '22 mm');
  await count(2);
  await idle();
  assert.equal(bench.quick.length, asked + 1);
  assert.deepEqual(await ids(), ['body', idIn(bench.quick.at(-1).prompt)]);
  await undo();
  await count(1);
});

test('one undo while the full answer is still coming takes the stand-in back and stops both', async () => {
  await idle();
  bench.quicks = [standIn];
  bench.answers = [(prompt) => [{ wait: 2500 }, boss(idIn(prompt), 12)]];
  await speak('There is a round boss in the middle of it.');
  await count(3);
  await undo();
  await count(1);
  await wait(3000);
  assert.deepEqual(await ids(), ['body']);
  await dimsAre('90 mm', '20 mm', '10 mm');
  assert.deepEqual(bench.errors.filter((e) => !/502/.test(e)), []); // the answer that failed above
});
