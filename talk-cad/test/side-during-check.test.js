// A side shown while the model is being compared with the pictures is studied at once, and both answers count.
import assert from 'node:assert/strict';
import { bench, idle, openPage, size, speak, steadyCamera, test, until, wait } from './page.js';

openPage(steadyCamera);

const block = [{ say: 'A block.' }, { param: 'deep', label: 'Depth', value: 20, source: 'said' }, { param: 'w', label: 'Width', value: 77, source: 'guess' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 'deep' } } }];
const peg = (id, x, depth = 3) => ({ feature: { id, type: 'extrude', at: [x, 0, 10], depth, shape: { kind: 'rect', w: 3, h: 3 } } });
const looks = () => bench.asked.filter((a) => /No new words: they/.test(a.prompt)).length;
const checks = () => bench.asked.filter((a) => /whether the model matches the real part/.test(a.prompt)).length;
const words = () => bench.asked.filter((a) => /NEW words:\n/.test(a.prompt)).length;
const names = () => bench.page.locator('#steps li').evaluateAll((all) => all.map((li) => li.dataset.step).join(' '));
const shows = (name) => until((n) => Boolean(document.querySelector(`#steps li[data-step="${n}"]`)), name);

async function more(count, from, ms = 9000) {
  for (const end = Date.now() + ms; count() === from && Date.now() < end; ) await wait(20);
  assert.equal(count(), from + 1);
}
async function show(side) {
  const before = await bench.page.evaluate(() => [...document.querySelectorAll('#views img')].at(-1)?.src);
  await bench.page.evaluate((n) => (window.side = n), side);
  await until((src) => [...document.querySelectorAll('#views img')].at(-1)?.src !== src, before);
}
// Until no side is left to study: longer than from one look to the next.
async function quiet() {
  for (let seen = -1; seen !== bench.asked.length; ) {
    seen = bench.asked.length;
    await wait(4000);
    await idle();
  }
}
// Six changed steps bring the next comparison on, which gets `answer`.
let depth = 3;
async function compared(answer) {
  await quiet();
  depth += 0.5;
  const from = checks();
  bench.answers = [[{ say: 'Six pegs.' }, ...[0, 1, 2, 3, 4, 5].map((i) => peg(`peg${i}`, i * 5 - 12, depth))], answer];
  await speak('There are six pegs on top of it');
  await more(checks, from, 15000);
}

test('a new side is studied during the comparison, and both answers are in the model', async () => {
  bench.answers = [block];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await speak('It is a small flat block');
  await shows('body');
  for (const side of [4, 5, 6]) await show(side);
  await compared([{ wait: 9000 }, { param: 'w', value: 60, source: 'guess' }, peg('fromcheck', 20)]);
  const began = Date.now();
  const from = looks();
  bench.looks = [[{ wait: 500 }, peg('fromlook', 25)]];
  await show(7);
  await more(looks, from, 7000);
  await shows('fromlook');
  assert.ok(Date.now() - began < 9000, 'the comparison is still unanswered');
  assert.ok(!(await names()).includes('fromcheck'));
  await size('Width').fill('95');
  await size('Width').press('Enter');
  await shows('fromcheck');
  await idle();
  assert.ok((await names()).includes('fromlook'));
  assert.equal(await size('Width').inputValue(), '95 mm');
});

test('words go ahead while a look and a comparison both wait, and nothing of the three is lost', async () => {
  await compared([{ wait: 7000 }, peg('checktwo', 30)]);
  const from = looks();
  bench.looks = [[{ wait: 4500 }, peg('looktwo', -20)]];
  await show(8);
  await more(looks, from, 6000);
  bench.answers = [[{ wait: 6000 }, peg('wordstwo', -25)]];
  const sent = words();
  await speak('And there is one more peg on the left');
  await more(words, sent, 2000);
  await shows('wordstwo');
  await shows('looktwo');
  await shows('checktwo');
  assert.ok((await names()).includes('wordstwo'));
});

test('Undo ends both', async () => {
  await compared([{ wait: 6000 }, peg('checkthree', 32)]);
  const from = looks();
  bench.looks = [[{ wait: 5000 }, peg('lookthree', -30)]];
  await show(9);
  await more(looks, from, 6000);
  await bench.page.click('#undo');
  await wait(7000);
  assert.doesNotMatch(await names(), /checkthree|lookthree/);
});

test('a comparison they asked for keeps its place', async () => {
  await quiet();
  const from = checks();
  bench.answers = [[{ wait: 6000 }, { say: 'It matches.' }]];
  await bench.page.click('#compare');
  await more(checks, from);
  const seen = looks();
  await show(10);
  await wait(4500); // longer than from one request to the next
  assert.equal(looks(), seen);
  await more(looks, seen);
});

test('New part ends both', async () => {
  await compared([{ wait: 6000 }, peg('checkfour', 32)]);
  const from = looks();
  bench.looks = [[{ wait: 5000 }, peg('lookfour', -30)]];
  await show(11);
  await more(looks, from, 6000);
  await speak('new part');
  await wait(7000);
  assert.equal(await bench.page.locator('#steps li').count(), 0);
});

test('pressing Stop twice ends both', async () => {
  bench.answers = [block];
  await speak('It is a small flat block');
  await shows('body');
  for (const side of [12, 13, 14]) await show(side);
  await compared([{ wait: 9000 }, peg('checkfive', 32)]);
  const from = looks();
  bench.looks = [[{ wait: 8000 }, peg('lookfive', -30)]];
  await show(15);
  await more(looks, from, 6000);
  await bench.page.click('#stop-recording');
  await wait(300);
  await bench.page.click('#stop-recording');
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  await wait(9000);
  assert.doesNotMatch(await names(), /checkfive|lookfive/);
  assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_/.test(e)), []);
});
