// Read aloud beside an open mic: the page must not take its own voice for the person's.
import assert from 'node:assert/strict';
import { bench, dimsAre, idle, openPage, size, speak, test, until, wait } from './page.js';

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

const pressed = (on) => until((w) => document.querySelector('#aloud').getAttribute('aria-pressed') === w, String(on));
const reload = async () => {
  await bench.page.reload();
  await until((w) => document.querySelector('#ask-text').textContent === w, FIRST);
};

test('typing "read aloud" switches it on without asking Claude', async () => {
  const from = sent().length;
  await pressed(false);
  await type('read aloud');
  await pressed(true);
  await reads(FIRST);
  await wait(500); // a request would go out after 100 ms
  assert.equal(sent().length, from);
});

test('an open question is read out and shown again without asking Claude, and stays open', async () => {
  const from = sent().length;
  for (const words of ['what was the question', 'say that again']) {
    const before = await bench.page.evaluate(() => window.voiced.length);
    await type(words);
    await until((n) => window.voiced.length === n, before + 1);
    await reads(FIRST);
    assert.deepEqual(await bench.page.evaluate(() => ['#said', '#ask-text'].map((id) => document.querySelector(id).textContent)), [FIRST, FIRST]);
  }
  await wait(500);
  assert.equal(sent().length, from);
  assert.ok(await bench.page.isVisible('#ask'));
});

test('it is still on after a reload, which reads nothing out by itself', async () => {
  await reload();
  await pressed(true);
  assert.deepEqual(await bench.page.evaluate(() => window.voiced), []);
});

test('"stop reading" cuts the sentence off, and it stays off after a reload', async () => {
  const from = sent().length;
  await type('read it to me');
  await reads(FIRST);
  await type('stop reading');
  await pressed(false);
  await cuts(1);
  await wait(500);
  assert.equal(sent().length, from);
  await reload();
  await wait(500);
  await pressed(false);
});

const ON = ['read out loud', 'read it out loud', 'read the answers aloud', 'read the answers out loud', 'turn read aloud on', 'Talk to me.'];
const OFF = ['stop reading out loud', 'stop talking', 'quiet', 'shush', 'Don’t read aloud.', 'turn read aloud off', 'Okay, be quiet!'];

test('other words for it switch it on and off too, without asking Claude', async () => {
  const from = sent().length;
  for (const [i, off] of OFF.entries()) {
    await type(ON[i % ON.length]);
    await pressed(true);
    await reads(FIRST);
    const cut = await bench.page.evaluate(() => window.cutOff);
    await type(off);
    await pressed(false);
    await cuts(cut + 1);
  }
  await wait(500);
  assert.equal(sent().length, from);
});

test('"be quiet" with it off and "talk to me" with it on are no commands, so Claude gets them', async () => {
  const goesToClaude = async (words) => {
    const from = sent().length;
    bench.answers = [[{ say: 'Noted.' }, { ask: FIRST }]];
    await type(words);
    for (let i = 0; i < 80 && sent().length === from; i++) await wait(100);
    assert.ok(sent()[from]?.prompt.includes(`NEW words:\n${words}`), words);
    await idle();
  };
  await goesToClaude('be quiet');
  await pressed(false);
  await type('read aloud');
  await pressed(true);
  await goesToClaude('talk to me');
  await pressed(true);
  await type('stop reading');
  await pressed(false);
  await bench.page.reload(); // the next test counts what is read out from here
  await until((w) => document.querySelector('#ask-text').textContent === w, FIRST);
});

const ANSWERS = [
  ['how thick is the wall', 'The wall thickness is 3 mm.'],
  ['how big is it', 'It is 60 mm long, 40 mm wide and 3 mm high.'],
  ['how big is the lid', 'The lid is 30 mm long, 20 mm wide and 2 mm high.'],
  ['use cm', 'I can show sizes in millimetres or inches. You can say sizes in centimetres too.'],
  ['save it', 'Say which: STEP, STL, 3MF, GLB or project.'],
];
const shows = (words) => until((w) => document.querySelector('#said').textContent === w, words);
const open = async (part) => {
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part: { name: 'Box', named: true, joints: [], notes: [], ...part } })) });
  await size('Wall thickness').waitFor();
};

test('with Read aloud off, answers are only shown', async () => {
  const slab = (id, depth, w, h, more) => ({ id, type: 'extrude', depth, shape: { kind: 'rect', w, h }, ...more });
  await open({
    params: { wall: { label: 'Wall thickness', value: 3, unit: 'mm', source: 'said' } },
    features: [slab('block', 'wall', 60, 40), slab('plate', 2, 30, 20, { group: 'lid' })],
    joints: [{ id: 'lid_hinge', group: 'lid', axis: '+X', at: [0, 0, 0], min: 0, max: 90, now: 0 }],
  });
  for (const [words, answer] of ANSWERS) {
    await type(words);
    await shows(answer);
  }
  assert.deepEqual(await bench.page.evaluate(() => window.voiced), []);
});

test('with it on, the answers to what they ask are read out', async () => {
  await type('read aloud');
  await pressed(true);
  for (const [words, answer] of ANSWERS) {
    await type(words);
    await reads(answer);
  }
});

test('an answer that the mic hears back is not taken as theirs', async () => {
  await bench.page.click('#mic');
  await until(() => document.querySelector('#mic').getAttribute('aria-pressed') === 'true');
  await type(ANSWERS[1][0]);
  await reads(ANSWERS[1][1]);
  await dropped(ANSWERS[1][1]);
});

test('asked which size the ruler is right about, they can answer in the words shown', async () => {
  const param = (label, value, conflict) => ({ label, value, unit: 'mm', source: 'said', conflict: { value: conflict, unit: 'mm' } });
  await open({
    params: { wall: param('Wall thickness', 3, 4), width: param('Overall width', 60, 62) },
    features: [{ id: 'block', type: 'extrude', depth: 'wall', shape: { kind: 'rect', w: 'width', h: 40 } }],
  });
  await type('use the ruler');
  await shows('Say for which size, as in "use the ruler for the wall thickness": wall thickness or overall width.');
  await reads('Say for which size: wall thickness or overall width.');
  await speak('use the ruler for the wall thickness');
  await shows('Wall thickness is 4 mm.');
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
