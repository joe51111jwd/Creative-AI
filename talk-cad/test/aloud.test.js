// Read aloud beside an open mic: the page must not take its own voice for the person's.
import assert from 'node:assert/strict';
import { bench, dimsAre, idle, openPage, speak, test, until, wait } from './page.js';

// A voice that reads until it is cut off, and reports that a moment later, as browsers do.
openPage(() => {
  window.voiced = [];
  window.cutOff = 0;
  let now = null;
  window.SpeechSynthesisUtterance = class {
    constructor(text) {
      this.text = text;
    }
  };
  Object.defineProperty(window, 'speechSynthesis', {
    value: {
      speak(u) {
        now = u;
        window.voiced.push(u.text);
      },
      cancel() {
        const old = now;
        now = null;
        if (old) setTimeout(() => {
          window.cutOff++;
          old.onerror?.({ error: 'interrupted' });
        }, 100);
      },
    },
  });
});

const FIRST = 'How wide is the bottom plate?';
const SECOND = 'Show me the back near your ruler.';
// Until something is modelled, the page puts in a question of its own.
const BLOCK = [{ say: 'A block.' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 77, h: 20 } } }];
const sent = () => bench.asked.filter((a) => /NEW words:\n/.test(a.prompt)); // the camera's own looks don't count
const type = async (words) => {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
};
const reads = (words) => until((w) => window.voiced.at(-1) === w, words);
const cuts = (n) => until((w) => window.cutOff === w, n);
const dropped = async (words) => {
  const from = sent().length;
  const before = await bench.page.evaluate(() => document.querySelector('#heard').textContent);
  await speak(words);
  assert.equal(await bench.page.evaluate(() => document.querySelector('#heard').textContent), before);
  await wait(2500); // longer than the page waits before it sends words
  assert.equal(sent().length, from, 'its own words are not sent');
};
const goesThrough = async (words) => {
  const from = sent().length;
  await speak(words);
  for (let i = 0; i < 80 && sent().length === from; i++) await wait(100);
  assert.ok(sent()[from]?.prompt.includes(`NEW words:\n${words}`), 'the person is heard');
  await idle();
};

test('a question that cuts in is still known as the page talking 2 seconds later', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live' && document.querySelector('#mic').getAttribute('aria-pressed') === 'true');
  bench.answers = [BLOCK];
  await type('It is a flat block.');
  await dimsAre('77 mm', '20 mm', '10 mm');
  await idle();
  await bench.page.click('#aloud');
  bench.answers = [[{ say: 'Noted.' }, { ask: FIRST }], [{ say: 'Noted too.' }, { ask: SECOND }]];
  await type('There is a mark on it.');
  await reads(FIRST);
  await idle();
  const cut = await bench.page.evaluate(() => window.cutOff);
  await type('It is made of steel.');
  await reads(SECOND);
  await cuts(cut + 1);
  await idle();
  await wait(2000);
  await dropped(SECOND);
});

test('a real sentence goes through while the page is talking', () => goesThrough('There are two holes in it.'));

test('the words of the question that was cut off are dropped for a moment, then heard', async () => {
  const cut = await bench.page.evaluate(() => window.cutOff);
  bench.answers = [[{ say: 'Noted again.' }, { ask: FIRST }]];
  await type('It is quite heavy.');
  await reads(FIRST);
  await cuts(cut + 1);
  await dropped(SECOND);
  await goesThrough(SECOND);
});

test('switching Read aloud off in the middle of a sentence does the same', async () => {
  await reads(FIRST);
  const cut = await bench.page.evaluate(() => window.cutOff);
  await bench.page.click('#aloud');
  await dropped(FIRST);
  assert.equal(await bench.page.evaluate(() => window.cutOff), cut + 1);
  await goesThrough(FIRST);
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
