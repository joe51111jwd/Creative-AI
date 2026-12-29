// Claude says which side each picture shows, and the recording keeps it.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bench, idle, openPage, speak, steadyCamera, test, until, wait } from './page.js';

openPage(steadyCamera);

const HOME = process.env.TALK_CAD_RECORDINGS;
const events = () => readFileSync(path.join(HOME, readdirSync(HOME)[0], 'events.ndjson'), 'utf8').split('\n').slice(0, -1).map((l) => JSON.parse(l));
const of = (type) => events().filter((e) => e.type === type);
async function written(type, count) {
  for (let i = 0; i < 160 && of(type).length < count; i++) await wait(50);
  assert.equal(of(type).length, count, type);
  return of(type);
}
const block = [{ say: 'A rough block.' }, { param: 'w', value: 77, source: 'guess' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 20 } } }];
const turnTo = (side) => bench.page.evaluate((n) => (window.side = n), side);
const keeps = (count) => until((n) => document.querySelectorAll('#views button').length === n, count);
const looks = () => bench.asked.filter((a) => /No new words: they/.test(a.prompt));
async function nextLook(from) {
  for (let i = 0; i < 200 && looks().length === from; i++) await wait(50);
  assert.equal(looks().length, from + 1);
}
const front = { picture: 1, side: 'front', open: false, pieces: ['body'], sure: true };
const taskOf = (seen) => of('request').find((e) => e.id === seen.cause)?.task;
const told = ({ picture, side, open, pieces, sure }) => ({ picture, side, open, pieces, sure });

test('what a look says of a picture is kept with its side', async () => {
  bench.answers = [block];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await keeps(1);
  await speak('It is a small flat block.');
  await until(() => document.querySelectorAll('#steps li').length === 1 && document.querySelector('#rough-tag').hidden);
  await idle();
  const from = looks().length;
  // 2 is the MODEL picture and 99 is none, so neither has a side.
  bench.looks = [[{ wait: 500 }, { say: 'I see the front.' }, { seen: [front, { ...front, picture: 2 }, { ...front, picture: 99 }] }]];
  await turnTo(1);
  await keeps(2);
  await nextLook(from);
  const [seen] = await written('seen', 1);
  assert.deepEqual(told(seen), front);
  assert.equal(seen.view, of('view').at(-1).view);
  assert.equal(taskOf(seen), 'fill', 'the first look after a rough shape');
  await idle();
});

test('it also counts when words overtook the look that says so', async () => {
  const from = looks().length;
  const inside = { picture: 1, side: 'inside', open: true, pieces: ['body', 'lid'], sure: false };
  bench.looks = [[{ wait: 3000 }, { say: 'I see the inside.' }, { seen: [inside] }]];
  bench.answers = [[{ say: 'Noted.' }, { wait: 5000 }]];
  await turnTo(2);
  await keeps(3);
  await nextLook(from);
  await speak('that corner is a bit rounder');
  await until(() => document.querySelector('#said').textContent === 'Noted.');
  assert.equal(of('seen').length, 1, 'the look is still being answered');
  const seen = (await written('seen', 2))[1];
  assert.deepEqual(told(seen), inside);
  assert.equal(seen.view, of('view').at(-1).view);
  assert.equal(taskOf(seen), 'look');
  assert.equal(of('overtaken').at(-1).cause, seen.cause);
  assert.ok(!of('landed').some((e) => e.cause === seen.cause), 'it did not wait for the words to be answered');
  assert.deepEqual(bench.errors, []);
});
