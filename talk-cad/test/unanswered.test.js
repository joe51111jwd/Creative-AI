// Words that Claude had not answered yet are sent after a reload, one time.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bench, gate, idle, openPage, steps, test, until, wait } from './page.js';

openPage();

const PEG = { feature: { id: 'peg', type: 'cylinder', d: 6, h: 6, at: [0, 0, 0], axis: 'Z' } };
const news = (words) => bench.asked.filter((a) => a.prompt.split('NEW words:\n')[1]?.startsWith(`${words}\n`)).length;
const total = () => bench.asked.length + bench.begun.length + bench.judged.length;
const type = async (words) => {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
};
async function sent(words, times) {
  for (let i = 0; i < 100 && news(words) < times; i++) await wait(50);
  assert.equal(news(words), times);
}
// Types words whose answer never comes.
async function unanswered(words) {
  bench.answers = [[{ wait: gate().opened }]];
  await type(words);
  await sent(words, 1);
}
async function reloadSendsNothing() {
  const from = total();
  await bench.page.reload();
  await wait(4000);
  assert.equal(total(), from);
}

test('the first words about a part are sent once more after a reload', async () => {
  await unanswered('it is a small peg');
  bench.answers = [[{ say: 'A peg.' }, PEG]];
  await bench.page.reload();
  await sent('it is a small peg', 2);
  await until(() => document.querySelectorAll('#steps li').length === 1);
  await idle();
  await wait(3000); // and filled in, as after any first sketch
  await idle();
  assert.equal(news('it is a small peg'), 2);
});

test('once answered, a reload sends nothing', async () => {
  await reloadSendsNothing();
  assert.equal(await steps(), 1);
});

test('a saved project does not tell that they wait, and cancelled words are not sent', async () => {
  const { page } = bench;
  await unanswered('make it twice as long');
  await page.click('#save summary');
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('[data-save=json]')]);
  const { talk } = JSON.parse(readFileSync(await file.path(), 'utf8'));
  assert.deepEqual(talk.at(-1), { who: 'person', text: 'make it twice as long' });
  assert.ok(talk.every((t) => !('fresh' in t)));
  await type('never mind');
  await reloadSendsNothing();
});

test('with "Only record, do not build" they wait until it builds again', async () => {
  const { page } = bench;
  const onlyRecord = (on) => page.evaluate((v) => localStorage.setItem('talk-cad-record-only', v), on);
  await unanswered('round the top');
  await onlyRecord(true);
  await reloadSendsNothing();
  await onlyRecord(false);
  await page.reload();
  await sent('round the top', 2);
  await idle();
  await reloadSendsNothing();
});

test('words sent before the page is ready are not lost', async () => {
  const { page } = bench;
  const ready = gate();
  await page.route('**/rec/info', async (route) => {
    await ready.opened;
    await route.continue();
  });
  await page.goto(page.url()); // reload() waits until it is ready
  const { origin } = new URL(page.url());
  await type('there is a groove around it');
  await wait(500);
  assert.equal(page.url(), `${origin}/`, 'the browser did not send the form itself');
  assert.equal(news('there is a groove around it'), 0);
  ready.open();
  await sent('there is a groove around it', 1);
  await idle();
  assert.equal(await page.inputValue('#words'), '');
  await page.unroute('**/rec/info');
  await reloadSendsNothing();
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_/.test(e)), []));
