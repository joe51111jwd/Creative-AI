// A part that opens: the model on screen takes the position the real one is held in.
import assert from 'node:assert/strict';
import { bench, dimsAre, idle, openPage, speak, steps, test, until, wait } from './page.js';

openPage();
const slab = (id, z, more) => ({ feature: { id, type: 'extrude', at: [0, 0, z], depth: 10, shape: { kind: 'rect', w: 60, h: 20 }, ...more } });
const hinge = (now) => ({ joint: { id: 'pivot', group: 'arm', axis: '-Y', at: [-30, 0, 10], min: 0, max: 90, now } });
const fills = () => bench.asked.filter((a) => /The current model is only a sketch/.test(a.prompt)).length;

test('an angle seen in the pictures opens the model, also when words overtake it', async () => {
  bench.answers = [[{ say: 'Two halves.' }, slab('base', 0), slab('arm', 10, { group: 'arm' }), hinge(0)]];
  bench.looks = [[{ wait: 4000 }, { say: 'You opened it.' }, hinge(90)]];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await speak('It is a stapler.');
  await dimsAre('60 mm', '20 mm', '20 mm');
  for (let i = 0; i < 50 && !fills(); i++) await wait(100);
  assert.equal(fills(), 1);
  await speak('This is the side with the logo.');
  await dimsAre('70 mm', '20 mm', '70 mm');
  assert.ok(bench.asked.some((a) => /NEW words:\nThis is the side/.test(a.prompt) && /"now":0\}/.test(a.prompt)), 'the words went out before the angle came in');
  assert.equal(await steps(), 2);
});

test('an answer to words that only sets the angle turns the model', async () => {
  await idle();
  for (const [now, ...size] of [[0, '60 mm', '20 mm', '20 mm'], [90, '70 mm', '20 mm', '70 mm']]) {
    bench.answers = [[{ say: 'Turning it.' }, hinge(now)]];
    await speak(`I am moving it to ${now ? 'open' : 'shut'} now.`);
    await dimsAre(...size);
    await idle();
  }
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
