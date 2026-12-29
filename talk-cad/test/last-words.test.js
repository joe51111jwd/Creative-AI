// The last thing said is kept when Stop is pressed, or when listening breaks off.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bench, dimsAre, idle, openPage, speak, steps, test, until, wait } from './page.js';

openPage();
const HOME = process.env.TALK_CAD_RECORDINGS;
const kept = () => JSON.parse(readFileSync(path.join(HOME, readdirSync(HOME).sort().at(-1), 'project.json'), 'utf8'));
const block = [{ say: 'A block.' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 60, h: 20 } } }];
const hole = [{ say: 'A hole.' }, { feature: { id: 'h', type: 'hole', axis: '-Z', at: [0, 0, 10], d: 5 } }];
const sentAsNew = (words) => bench.asked.filter((a) => a.prompt.split('NEW words:\n')[1]?.includes(words)).length;
const hear = (words, isFinal) => bench.page.evaluate(([t, f]) => window.mic.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: t }], { isFinal: f })] }), [words, isFinal]);
const listening = () => until(() => document.querySelector('#mic').textContent === 'Mic on');
const saved = () => until(() => /Watch it back/.test(document.querySelector('#record').textContent));

async function start() {
  const again = bench.page.getByRole('button', { name: 'All recordings' });
  if (await again.count()) await again.click();
  await bench.page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent === '0:01');
  await listening();
}
async function record() {
  await start();
  bench.answers = [block];
  await speak('It is a small flat block.');
  await dimsAre('60 mm', '20 mm', '10 mm');
  await until(() => document.querySelector('#rough-tag').hidden);
  await idle();
}
// How the microphone behaves once it is told to stop.
const onStop = (words, { after = 300, ends = true } = {}) => bench.page.evaluate(([t, ms, end]) => {
  const { mic } = window;
  mic.stop = () => setTimeout(() => {
    if (t) mic.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: t }], { isFinal: true })] });
    if (end) mic.onend();
  }, ms);
}, [words, after, ends]);

test('a phrase cut off by the network is acted on once', async () => {
  await record();
  bench.answers = [hole];
  await hear('there is a hole in the middle', false);
  await bench.page.evaluate(() => {
    const { mic } = window;
    mic.onerror({ error: 'network' });
    mic.onend();
    mic.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: 'there is a hole in the middle' }], { isFinal: true })] });
  });
  await until(() => document.querySelectorAll('#steps li').length === 2);
  await idle();
  await wait(1500);
  assert.equal(sentAsNew('there is a hole in the middle'), 1);
});

test('the Mic button keeps a phrase that was only guessed, and listens again', async () => {
  await listening();
  await onStop('', { after: 200 });
  await hear('that end is rounded', false);
  await bench.page.evaluate(() => {
    const mic = document.querySelector('#mic');
    window.before = window.mic;
    mic.click();
    mic.click(); // off and on again before the first session has ended
  });
  await until(() => window.mic !== window.before);
  await listening();
  await wait(1000);
  await idle();
  assert.equal(sentAsNew('that end is rounded'), 1);
  await bench.page.click('#stop-recording');
  await saved();
});

test('words that arrive after Stop are modelled and in the recording', async () => {
  await record();
  await onStop('and a hole in the middle');
  await hear('and a hole', false);
  bench.answers = [hole];
  await bench.page.click('#stop-recording');
  assert.match(await bench.page.locator('#stop-recording').innerText(), /Finishing the model/);
  await saved();
  assert.equal(sentAsNew('and a hole in the middle'), 1);
  assert.equal(await steps(), 2);
  assert.equal(kept().part.features.length, 2);
  assert.ok(kept().talk.some((t) => t.text === 'and a hole in the middle'));
});

test('a microphone that never ends does not hold Stop up, and its guess is kept', async () => {
  await record();
  await onStop('', { ends: false });
  await hear('drill it through the centre', false);
  bench.answers = [hole];
  await bench.page.click('#stop-recording');
  await saved();
  assert.equal(sentAsNew('drill it through the centre'), 1);
  assert.equal(kept().part.features.length, 2);
});

test('saying "stop recording" and pressing Stop is not a second press', async () => {
  await record();
  bench.answers = [[{ wait: 1500 }, ...hole]];
  await speak('one more hole in it');
  await until(() => document.querySelector('#said').classList.contains('busy'));
  await onStop('stop recording');
  await bench.page.click('#stop-recording');
  await saved();
  assert.equal(kept().part.features.length, 2);
});

test('each way of saying it ends the recording once, and is not sent to Claude', async () => {
  const ways = ['Stop and save.', 'save and stop', 'stop the recording and save', 'stop recording and save it', 'stop and save it', 'save the recording', 'save and stop the recording', ...['stop', 'end', 'finish'].flatMap((verb) => [`${verb} the recording`, `${verb} this recording`])];
  for (const words of ways) {
    const before = readdirSync(HOME).length;
    await start();
    await speak(words);
    await saved();
    assert.equal(readdirSync(HOME).length, before + 1, words);
    assert.equal(sentAsNew(words), 0, words);
  }
});

test('a stop on the part is talk, and "stop and save" said twice is not a second press', async () => {
  await record();
  const slide = 'the slide has a stop and save some room';
  await speak(slide);
  for (const end = Date.now() + 9000; !sentAsNew(slide) && Date.now() < end;) await wait(50);
  assert.equal(sentAsNew(slide), 1);
  await idle();
  assert.equal(await bench.page.locator('#stop-recording').innerText(), 'Stop and save');
  bench.answers = [[{ wait: 1500 }, ...hole]];
  await speak('one more hole in it');
  await until(() => document.querySelector('#said').classList.contains('busy'));
  await onStop('stop and save');
  await speak('stop and save');
  await saved();
  assert.equal(kept().part.features.length, 2);
  assert.ok(!bench.asked.some((a) => a.prompt.split('NEW words:\n')[1]?.split('\n').includes('stop and save')));
});

test('words that failed are tried once more after Stop', async () => {
  await record();
  bench.answers = [new Error('gone'), hole];
  await speak('it has a bore');
  await until(() => document.querySelector('#problem span').textContent === 'Claude did not answer. Trying again.');
  await bench.page.click('#stop-recording');
  await saved();
  assert.equal(sentAsNew('it has a bore'), 2);
  assert.equal(kept().part.features.length, 2);

  await record();
  bench.answers = [[{ wait: 800 }, new Error('gone')], new Error('gone'), hole];
  await speak('it has a slot');
  await until(() => document.querySelector('#said').classList.contains('busy'));
  await bench.page.click('#stop-recording');
  await saved();
  assert.equal(sentAsNew('it has a slot'), 2);
  assert.equal(kept().part.features.length, 1);
});

test('a second press stops at once', async () => {
  await record();
  await onStop('', { ends: false });
  await bench.page.click('#stop-recording');
  const began = Date.now();
  await bench.page.click('#stop-recording');
  await until(() => document.querySelector('#stage').dataset.mode === 'idle');
  assert.ok(Date.now() - began < 1000, `${Date.now() - began} ms`);
  await saved();
  assert.equal(kept().part.features.length, 1);
  assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_|status of 502/.test(e)), []);
});
