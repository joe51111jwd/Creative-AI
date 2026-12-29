// A question for a side is not put when that side was seen meanwhile, and goes once the side is seen.
import assert from 'node:assert/strict';
import { bench, gate, idle, openPage, speak, steadyCamera, test, text, until, wait } from './page.js';

openPage(steadyCamera);

const TOP = 'Tip it so I can see the top, looking straight down.';
const RULER = 'Lay a ruler along the bottom edge, end to end.';
const block = [{ say: 'A block.' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 77, h: 20 } } }];
const seen = (side) => ({ seen: [{ picture: 1, side, open: false, pieces: ['body'], sure: true }] });
const ticked = (side) => until((name) => Boolean(document.querySelector(`.sides .seen[data-side="${name}"]`)), side);
const says = (words) => until((t) => document.querySelector('#said').textContent === t, words);
const looks = () => bench.asked.filter((a) => /No new words: they/.test(a.prompt)).length;

let side = 3;
async function look(...answer) {
  const from = looks();
  bench.looks = [answer];
  await bench.page.evaluate((n) => (window.side = n), ++side);
  for (let i = 0; i < 240 && looks() === from; i++) await wait(50);
  assert.equal(looks(), from + 1);
}
async function begin() {
  bench.answers = [block];
  await speak('It is a small flat block.');
  await until(() => document.querySelectorAll('#steps li').length === 1 && document.querySelector('#rough-tag').hidden);
  await idle();
}
// A look asks this, and before its answer is in they show and name a side.
async function askedLate(question, name) {
  const { opened, open } = gate();
  await look({ wait: opened }, { say: 'Looked.' }, { ask: question, params: [] });
  await speak(`This is the ${name}`);
  await ticked(name);
  open();
  await says('Looked.');
  await idle();
}

test('a side seen while the look was being answered is not asked for', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await begin();
  await askedLate(TOP, 'top');
  assert.notEqual(await text('#ask-text'), TOP);
});

test('a ruler along the edge of a side seen meanwhile is', async () => {
  await askedLate(RULER, 'bottom');
  assert.equal(await text('#ask-text'), RULER);
});

test('a question for a side goes when a picture shows it, and not before', async () => {
  await bench.page.click('#new');
  await begin();
  await look({ ask: TOP, params: [] });
  await until((t) => document.querySelector('#ask-text').textContent === t, TOP);
  await idle();
  await look(seen('front'));
  await ticked('front');
  await idle();
  assert.equal(await text('#ask-text'), TOP);
  await look(seen('top'));
  await ticked('top');
  await until(() => document.querySelector('#ask').hidden);
  await idle();
});

test('a question for a ruler stays when a picture shows that side', async () => {
  await speak('It is made of steel'); // looks that change nothing would stop
  await idle();
  await look({ ask: RULER, params: [] });
  await until((t) => document.querySelector('#ask-text').textContent === t, RULER);
  await idle();
  await look(seen('bottom'));
  await ticked('bottom');
  await idle();
  assert.equal(await text('#ask-text'), RULER);
  assert.deepEqual(bench.errors, []);
});
