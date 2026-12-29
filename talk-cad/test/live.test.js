// What a first-time user gets on their own computer: press Start, talk, and the
// part builds there and then, with the whole session recorded alongside.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bench, dimsAre, gate, idle, openPage, speak, steadyCamera, steps, test, text, until, wait } from './page.js';

openPage(`(${steadyCamera})();
  // A CAD engine that takes window.slow ms longer over everything.
  window.Worker = class extends Worker {
    postMessage(...given) { setTimeout(() => super.postMessage(...given), window.slow ?? 0); }
  };`);
const HOME = process.env.TALK_CAD_RECORDINGS;
const events = () => readFileSync(path.join(HOME, readdirSync(HOME).sort().at(-1), 'events.ndjson'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
// One size is known, so a real width does not scale the rest along.
const block = (w) => [{ say: 'A rough block.' }, { param: 'deep', value: 20, source: 'said' }, { param: 'w', value: w, source: 'guess' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 'deep' } } }];

const hole = { feature: { id: 'h', type: 'hole', axis: '-Z', at: [0, 0, 10], d: 5 } };
const wordsSent = () => bench.asked.filter((a) => /NEW words:\n/.test(a.prompt)).length;
const looks = () => bench.asked.filter((a) => /No new words: they/.test(a.prompt)).length;
async function show(side) {
  const kept = await bench.page.locator('#views button').count();
  await bench.page.evaluate((n) => (window.side = n), side);
  await until((n) => document.querySelectorAll('#views button').length > n, kept);
}

test('the first words make a rough shape at once, and the pictures then fill it in', async () => {
  bench.answers = [block(77)];
  bench.looks = [[{ wait: 1500 }, { say: 'Adding the hole.' }, hole]];
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await speak('It is a small flat block with a hole in it.');
  await dimsAre('77 mm', '20 mm', '10 mm');
  await until(() => !document.querySelector('#rough-tag').hidden);
  assert.equal(await steps(), 1);
  await until(() => document.querySelectorAll('#steps li').length === 2);
  await until(() => document.querySelector('#rough-tag').hidden);
});

test('what they say while it studies the pictures is done at once, and neither is lost', async () => {
  await idle();
  const body = (h) => ({ feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h } } });
  const second = { feature: { id: 'second', type: 'hole', axis: '-Z', at: [20, 0, 10], d: 4 } };
  bench.looks = [[{ wait: 5000 }, { say: 'There is another hole.' }, { param: 'w', value: 70, source: 'guess' }, body(24), second]];
  bench.answers = [[{ say: 'Longer and deeper.' }, { param: 'w', value: 90, source: 'said' }, body(30)]];
  const from = looks();
  const sent = wordsSent();
  await show(1);
  for (let i = 0; i < 100 && looks() === from; i++) await wait(100);
  const began = Date.now();
  await speak('Stretch it both ways out to where my thumb is.');
  await dimsAre('90 mm', '30 mm', '10 mm');
  assert.ok(Date.now() - began < 3000, `${Date.now() - began} ms`);
  assert.equal(await steps(), 2);
  await until(() => document.querySelectorAll('#steps li').length === 3);
  await idle();
  await dimsAre('90 mm', '30 mm', '10 mm');
  assert.equal(looks(), from + 1, 'the pictures were not studied twice');
  await wait(1500);
  assert.equal(wordsSent(), sent + 1, 'the words were not asked for again');
  await bench.page.click('#undo');
  await until(() => document.querySelectorAll('#steps li').length === 2);
  await dimsAre('90 mm', '30 mm', '10 mm');
});

test('what the pictures show goes in line by line, also after they spoke', async () => {
  await idle();
  const count = await steps();
  const boss = (id, x) => ({ feature: { id, type: 'extrude', at: [x, 0, 10], depth: 2, shape: { kind: 'circle', d: 4 } } });
  bench.looks = [[{ wait: 5000 }, { say: 'Two bosses.' }, { param: 'w', value: 70, source: 'said' }, boss('one', -10), { wait: 2000 }, { param: 'w', value: 71, source: 'said' }, boss('two', 10)]];
  bench.answers = [[{ say: 'Longer.' }, { param: 'w', value: 95, source: 'said' }]];
  const from = looks();
  await show(2);
  for (let i = 0; i < 150 && looks() === from; i++) await wait(100);
  assert.equal(looks(), from + 1);
  await speak('Stretch it out to where my finger is.');
  await dimsAre('95 mm', '30 mm', '10 mm');
  await until((n) => document.querySelectorAll('#steps li').length === n, count + 1);
  await dimsAre('95 mm', '30 mm', '12 mm');
  assert.equal(await steps(), count + 1, 'the first is on screen before the second is sent');
  await until((n) => document.querySelectorAll('#steps li').length === n, count + 2);
  await idle();
  await dimsAre('95 mm', '30 mm', '12 mm');
  const all = events();
  const look = all.filter((e) => e.type === 'request' && e.task === 'look').at(-1);
  assert.equal(all.filter((e) => e.type === 'landed' && e.cause === look.id).length, 1);
});

test('new words still go ahead of a look that has come back but changed nothing yet', async () => {
  await idle();
  await speak('new part');
  const third = { feature: { id: 'third', type: 'hole', axis: '-Z', at: [-20, 0, 10], d: 4 } };
  bench.looks = [[{ say: 'Nothing to add.' }], [{ wait: 4000 }, { say: 'Looking closer.' }, { wait: 5000 }, { param: 'w', value: 72, source: 'said' }, third]];
  bench.answers = [block(77), [{ say: 'Noted.' }], [{ say: 'Longer still.' }, { param: 'w', value: 99, source: 'said' }]];
  const from = looks();
  await speak('It is a small flat block.');
  for (let i = 0; i < 100 && looks() === from; i++) await wait(100);
  await show(3); // only now, or it is studied along with the sketch
  for (let i = 0; i < 100 && looks() < from + 2; i++) await wait(100);
  assert.equal(looks(), from + 2, 'the sketch was filled in, and then a side was studied');
  await speak('That is the plain side.');
  await until(() => document.querySelector('#said').textContent === 'Looking closer.');
  await speak('Stretch it a little more, to my thumb.');
  await dimsAre('99 mm', '20 mm', '10 mm');
  assert.equal(await steps(), 1);
  await until((n) => document.querySelectorAll('#steps li').length === n, 2);
  await idle();
  await dimsAre('99 mm', '20 mm', '10 mm');
  const all = events();
  const look = all.filter((e) => e.type === 'request' && e.task === 'look').at(-1);
  assert.equal(all.filter((e) => e.type === 'overtaken' && e.cause === look.id).length, 2);
  assert.equal(all.filter((e) => e.type === 'landed' && e.cause === look.id).length, 1);
});

// How often a sentence was sent as something new to act on.
const sentAsNew = (words) => bench.asked.filter((a) => a.prompt.split('NEW words:\n')[1]?.includes(words)).length;
const caption = (words) => until((w) => document.querySelector('#said').textContent === w, words);
// A new block, with a slow look at its pictures under way that finds a hole.
async function slowLook(...answers) {
  await idle();
  await speak('new part');
  bench.answers = [block(77), ...answers];
  bench.looks = [[{ wait: 5000 }, { say: 'There is a hole.' }, hole]];
  const from = looks();
  await speak('It is a small flat block.');
  await dimsAre('77 mm', '20 mm', '10 mm');
  for (let i = 0; i < 50 && looks() === from; i++) await wait(100);
  assert.equal(looks(), from + 1);
}
async function landed(count) {
  await until((n) => document.querySelectorAll('#steps li').length === n, count);
  await idle();
  await wait(1500); // longer than it waits before asking about words
  await idle();
}

test('words that changed nothing are not asked again once the pictures land', async () => {
  await slowLook([{ say: 'Noted, the back.' }]);
  await speak('That is more the back.');
  await caption('Noted, the back.');
  await landed(2);
  assert.equal(sentAsNew('That is more the back.'), 1);
});

test('words that changed a size are asked once more, and the size holds', async () => {
  const wider = [{ say: 'Wider.' }, { param: 'w', value: 90, source: 'said' }];
  await slowLook(wider, wider);
  await speak('Out to where my finger is.');
  await dimsAre('90 mm', '20 mm', '10 mm');
  await landed(2);
  assert.equal(sentAsNew('Out to where my finger is.'), 2);
  await dimsAre('90 mm', '20 mm', '10 mm');
});

test('a size set on the spot is kept without asking', async () => {
  await slowLook();
  await speak('Make the w 85 mm.');
  await dimsAre('85 mm', '20 mm', '10 mm');
  await landed(2);
  assert.equal(sentAsNew('Make the w 85 mm.'), 0);
  await dimsAre('85 mm', '20 mm', '10 mm');
});

test('a size set on the spot is asked for when the pictures land without it', async () => {
  const lip = (value, source) => [{ say: `A lip of ${value}.` }, { param: 'lip', value, source }, { feature: { id: 'lip_step', type: 'extrude', depth: 'lip', at: [0, 0, 10], shape: { kind: 'rect', w: 10, h: 10 } } }];
  await slowLook(lip(3, 'guess'), lip(6, 'said'));
  await speak('There is a raised bit on top.');
  await dimsAre('77 mm', '20 mm', '13 mm');
  await speak('Make the lip 6 mm.');
  await dimsAre('77 mm', '20 mm', '16 mm');
  await landed(3);
  assert.equal(sentAsNew('Make the lip 6 mm.'), 1);
  assert.equal(sentAsNew('There is a raised bit on top.'), 2);
  await dimsAre('77 mm', '20 mm', '16 mm');
});

test('a typed change by an amount is made without a request', async () => {
  await idle();
  await speak('new part');
  bench.answers = [[{ param: 'w', value: 160, source: 'guess', label: 'Overall length' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 20 } } }]];
  bench.looks = [];
  await speak('It is a small flat block.');
  await dimsAre('160 mm', '20 mm', '10 mm');
  await until(() => document.querySelector('#rough-tag').hidden);
  await idle();
  await bench.page.fill('#words', 'make the length 10 mm longer');
  await bench.page.press('#words', 'Enter');
  await caption('Overall length is 170 mm.');
  await dimsAre('170 mm', '20 mm', '10 mm');
  await wait(1500); // longer than it waits before asking about words
  assert.equal(sentAsNew('make the length 10 mm longer'), 0);
});

test('the whole part is made bigger without a request, and one undo brings it back', async () => {
  const from = bench.asked.length;
  await bench.page.fill('#words', 'the whole thing is twice as big');
  await bench.page.press('#words', 'Enter');
  await caption('Everything is twice as big.');
  await dimsAre('340 mm', '40 mm', '20 mm');
  await wait(1500); // longer than it waits before asking about words
  assert.equal(bench.asked.slice(from).filter((a) => /^NEW words:/m.test(a.prompt)).length, 0);
  await bench.page.click('#undo');
  await dimsAre('170 mm', '20 mm', '10 mm');
});

test('"double the size" is about the whole part, but goes to Claude right after one size was changed', async () => {
  await idle();
  await speak('new part');
  const plate = [{ say: 'A plate with a hole.' }, { param: 'w', value: 60, source: 'said', label: 'Overall length' }, { param: 'd', value: 6, source: 'said', label: 'Hole diameter' },
    { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'w', h: 20 } } }, { feature: { id: 'hole', type: 'hole', axis: '-Z', at: [0, 0, 10], d: 'd' } }];
  bench.answers = [plate];
  bench.looks = [];
  await speak('It is a plate with a hole.');
  await dimsAre('60 mm', '20 mm', '10 mm');
  await until(() => document.querySelector('#rough-tag').hidden);
  await idle();
  const type = async (words) => {
    await bench.page.fill('#words', words);
    await bench.page.press('#words', 'Enter');
  };
  await type('double the size');
  await caption('Everything is twice as big.');
  await dimsAre('120 mm', '40 mm', '20 mm');
  await wait(1500); // longer than it waits before asking about words
  await type('double the size');
  await dimsAre('240 mm', '80 mm', '40 mm');
  await wait(1500);
  assert.equal(sentAsNew('double the size'), 0);
  await bench.page.click('#undo');
  await dimsAre('120 mm', '40 mm', '20 mm');
  await bench.page.click('#undo');
  await dimsAre('60 mm', '20 mm', '10 mm');

  await type('make the hole 8 mm');
  await caption('Hole diameter is 8 mm.');
  bench.answers = [[{ say: 'A 16 mm hole.' }, { param: 'd', value: 16, source: 'said' }]];
  await type('double the size');
  await caption('A 16 mm hole.');
  await idle();
  assert.equal(sentAsNew('double the size'), 1);
  await dimsAre('60 mm', '20 mm', '10 mm');

  // Claude changed only the hole, so this may be about the hole as well.
  bench.answers = [[{ say: 'Back to 8 mm.' }, { param: 'd', value: 8, source: 'said' }]];
  await type('halve the size');
  await caption('Back to 8 mm.');
  await idle();
  assert.equal(sentAsNew('halve the size'), 1);
  await dimsAre('60 mm', '20 mm', '10 mm');
});

test('a slow look at the old scale does not land once the whole part is scaled', async () => {
  await slowLook();
  await speak('Make it twice as big.');
  await dimsAre('154 mm', '40 mm', '20 mm');
  await wait(6000); // longer than the look takes
  assert.equal(await bench.page.locator('#steps li').count(), 1);
  await dimsAre('154 mm', '40 mm', '20 mm');
});

test('a guess changed by an amount is asked for when the pictures land with the old one', async () => {
  await slowLook([{ say: 'Longer.' }, { param: 'w', value: 87, source: 'guess' }]);
  await speak('Add 10 mm to the w.');
  await dimsAre('87 mm', '20 mm', '10 mm');
  await landed(2);
  assert.equal(sentAsNew('Add 10 mm to the w.'), 1);
  await dimsAre('87 mm', '20 mm', '10 mm');
});

// A block that is filled in, with words that take a while to answer and a new side shown during them.
// `meanwhile` comes after the words are sent and before that side.
async function sideDuringWords(answer, look, meanwhile) {
  await idle();
  await bench.page.evaluate(() => (window.side = 1));
  await wait(1500); // a side that lies still already is not kept for the new part
  await speak('new part');
  await until(() => !document.querySelector('#steps li, #views button'));
  await show(0); // known before the words, or it gets a look of its own during the next ones
  bench.answers = [block(77), answer];
  bench.looks = [];
  await speak('It is a small flat block.');
  await dimsAre('77 mm', '20 mm', '10 mm');
  await until(() => document.querySelector('#rough-tag').hidden);
  await idle();
  await wait(3000); // since the last look
  bench.looks = [look];
  const from = looks();
  const sent = wordsSent();
  await speak('Out to where my finger is.');
  for (let i = 0; i < 50 && wordsSent() === sent; i++) await wait(50);
  await meanwhile?.();
  await show(1);
  for (let i = 0; i < 60 && looks() === from; i++) await wait(50);
  assert.equal(looks(), from + 1, 'the new side is studied');
}

test('a side shown while words are answered is studied next to them', async () => {
  const [words, pictures] = [gate(), gate()];
  await sideDuringWords([{ wait: words.opened }, { say: 'Wider.' }, { param: 'w', value: 90, source: 'said' }], [{ wait: pictures.opened }, { say: 'There is a hole.' }, hole]);
  await dimsAre('77 mm', '20 mm', '10 mm'); // the words are still being answered
  assert.ok(await bench.page.evaluate(() => document.querySelector('#said').classList.contains('busy')));
  words.open();
  await dimsAre('90 mm', '20 mm', '10 mm');
  await until(() => !document.querySelector('#said').classList.contains('busy'));
  assert.equal(await steps(), 1, 'the pictures are still being studied');
  bench.answers = [[{ say: 'Wider still.' }, { param: 'w', value: 95, source: 'said' }]];
  await speak('And a little more, to my thumb.');
  await dimsAre('95 mm', '20 mm', '10 mm');
  assert.equal(await steps(), 1, 'the words did not wait for the pictures');
  pictures.open();
  await landed(2);
  await dimsAre('95 mm', '20 mm', '10 mm');
  const all = events();
  const said = all.findLast((e) => e.type === 'heard' && e.text === 'Out to where my finger is.');
  const look = all.find((e) => e.type === 'request' && e.task === 'look' && e.t > said.t);
  assert.ok(look.pictures >= 2, 'the side and the model');
  assert.equal(all.filter((e) => e.type === 'landed' && e.cause === look.id).length, 1);
});

test('that look is told which sentences are being answered, with their stand-ins', async () => {
  const words = gate();
  let id;
  bench.quicks = [(prompt) => {
    id = /The id of a new step is "(\w+)"/.exec(prompt)[1];
    return [{ feature: { id, type: 'extrude', at: [0, 0, 9], depth: 6, shape: { kind: 'circle', d: 8 } } }];
  }];
  await sideDuringWords([{ wait: words.opened }, { say: 'Wider.' }, { param: 'w', value: 90, source: 'said' }], [{ say: 'Nothing new.' }], async () => {
    await until(() => document.querySelectorAll('#steps li').length === 2);
    const quick = bench.quick.length;
    bench.answers = [[{ wait: words.opened }, { say: 'Nothing new.' }]];
    await speak('And there is a groove along it.');
    for (let i = 0; i < 60 && bench.quick.length === quick; i++) await wait(50);
  });
  const { prompt } = bench.asked.findLast((a) => /No new words: they/.test(a.prompt));
  assert.ok(prompt.includes(`at this moment:\n- Out to where my finger is. (stand-ins: "${id}")\n- And there is a groove along it.\n`), prompt.split('---- THE CONVERSATION ----')[1]);
  assert.doesNotMatch(prompt, /NEW words:\n/);
  await wait(800); // until it is on disk
  const { file } = events().findLast((e) => e.type === 'request' && e.task === 'look');
  const saved = JSON.parse(readFileSync(path.join(HOME, readdirSync(HOME).sort().at(-1), file), 'utf8'));
  assert.deepEqual(saved.others, [{ text: 'Out to where my finger is.', ids: [id] }, { text: 'And there is a groove along it.', ids: [] }]);
  words.open();
  await dimsAre('90 mm', '20 mm', '10 mm');
  await idle();
});

test('when that look fails, the words go on', async () => {
  await sideDuringWords([{ wait: 4000 }, { say: 'Wider.' }, { param: 'w', value: 90, source: 'said' }], [new Error('dropped')]);
  await dimsAre('90 mm', '20 mm', '10 mm');
  assert.equal(await bench.page.locator('#problem').isVisible(), false);
});

test('a new part drops that look', async () => {
  await sideDuringWords([{ wait: 4000 }, { say: 'Wider.' }, { param: 'w', value: 90, source: 'said' }], [{ wait: 2000 }, { say: 'There is a hole.' }, hole]);
  await speak('new part');
  await wait(4500);
  assert.equal(await steps(), 0);
});

// A block, and an answer that is all in while the CAD engine takes 4 s over each rebuild of it.
async function slowRebuild(...after) {
  await idle();
  await speak('new part');
  bench.answers = [block(77)];
  bench.looks = [];
  const seen = looks();
  await speak('It is a small flat block.');
  for (let i = 0; i < 200 && looks() === seen; i++) await wait(20);
  assert.equal(looks(), seen + 1, 'the sketch is being filled in');
  await idle();
  await dimsAre('77 mm', '20 mm', '10 mm');
  await bench.page.evaluate(() => (window.slow = 4000));
  bench.answers = [[{ say: 'Wider, with a peg.' }, { param: 'w', value: 90, source: 'said' }, peg(0), { ask: 'How tall is the peg?' }], ...after];
  const replied = () => events().some((e) => e.type === 'reply' && /How tall is the peg/.test(e.text) && !old.has(e.id));
  const old = new Set(events().map((e) => e.id));
  await speak('Stretch it to my thumb, and there is a peg.');
  for (let i = 0; i < 100 && !replied(); i++) await wait(20);
  assert.ok(replied());
}
const peg = (depth) => ({ feature: { id: 'peg', type: 'extrude', at: [0, 0, 10], depth, shape: { kind: 'rect', w: 5, h: 5 } } });
const mended = [{ say: 'Mended the peg.' }, peg(3)];
const repairs = (from) => events().slice(from).filter((e) => e.type === 'request' && e.task === 'repair');

test('words said during a long rebuild go ahead of it, and nothing of the answer is lost', async () => {
  const from = events().length;
  const earlier = bench.asked.length;
  await slowRebuild([{ say: 'A hole at the end.' }, { ...hole, feature: { ...hole.feature, at: [30, 0, 10] } }], mended);
  const spoken = await speak('It has a hole at that end.');
  const sent = () => bench.asked.slice(earlier).find((a) => a.prompt.split('NEW words:\n')[1]?.includes('It has a hole at that end.'));
  for (let i = 0; i < 100 && !sent(); i++) await wait(20);
  assert.ok(sent()?.at - spoken < 1000, `${sent()?.at - spoken} ms`);
  assert.ok(/still being built/.test(sent().prompt), 'the kernel report is marked as older');
  await bench.page.evaluate(() => (window.slow = 0));
  await caption('Mended the peg.');
  await idle();
  await dimsAre('90 mm', '20 mm', '13 mm');
  assert.equal(await steps(), 3);
  assert.equal(await text('#ask-text'), 'How tall is the peg?');
  await wait(1500);
  assert.equal(sentAsNew('Stretch it to my thumb, and there is a peg.'), 1);
  assert.equal(sentAsNew('It has a hole at that end.'), 1);
  assert.equal(repairs(from).length, 1);
  const all = events().slice(from);
  const [first, second] = all.filter((e) => e.type === 'request' && e.task === 'words');
  assert.ok(all.some((e) => e.type === 'overtaken' && e.task === 'rebuild' && e.cause === first.id));
  const kept = all.filter((e) => e.type === 'model' && e.cause === first.id);
  assert.equal(kept.length, 1);
  assert.deepEqual(JSON.parse(readFileSync(path.join(HOME, readdirSync(HOME).sort().at(-1), kept[0].part), 'utf8')).features.map((f) => f.id), ['body', 'peg']);
  assert.ok(second.t < all.find((e) => e.type === 'build' && e.cause && e.part.features.some((f) => f.id === 'peg')).t, 'sent before the rebuild was done');
});

test('a size set on the spot during a long rebuild leaves the repair and the question', async () => {
  const from = events().length;
  await slowRebuild(mended);
  await speak('Make the w 85 mm.');
  await caption('w is 85 mm.');
  await bench.page.evaluate(() => (window.slow = 0));
  await caption('Mended the peg.');
  await idle();
  await dimsAre('85 mm', '20 mm', '13 mm');
  await wait(1500); // for the recording to be written
  assert.equal(repairs(from).length, 1);
  assert.equal(await text('#ask-text'), 'How tall is the peg?');
});

test('it was recorded too, with what led to what', async () => {
  await idle();
  await wait(800);
  await bench.page.click('#stop-recording');
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  const all = events();
  const sent = all.filter((e) => e.type === 'request');
  assert.ok(['rough', 'fill', 'look', 'words'].every((task) => sent.some((e) => e.task === task)));
  assert.ok(sent.every((e) => e.sent));
  assert.equal(sent[0].cause, all.find((e) => e.type === 'heard').id);
  assert.ok(all.some((e) => e.type === 'overtaken') && all.some((e) => e.type === 'landed') && all.some((e) => e.type === 'model'));
});

test('each request keeps its own model, also when words are answered during a slow look', () => {
  const all = events();
  const request = (id) => all.find((e) => e.type === 'request' && e.id === id);
  const first = (e) => (e.task === 'repair' ? first(request(e.cause)) : e);
  const number = (e) => e.file.match(/(\d+)\.\w+$/)[1];
  const models = all.filter((e) => e.type === 'model');
  for (const e of models) assert.equal(number(e), number(first(request(e.cause))));
  assert.equal(new Set(models.map((e) => e.file)).size, models.length, 'no model was written over');

  const landed = all.find((e) => e.type === 'landed');
  const look = request(landed.cause);
  const words = all.find((e) => e.type === 'request' && e.task === 'words' && e.t > look.t && e.t < landed.t);
  const kept = readdirSync(path.join(HOME, readdirSync(HOME).sort().at(-1), 'models'));
  for (const e of [look, words]) for (const type of ['jpg', 'json']) assert.ok(kept.includes(`${number(e)}.${type}`), `${number(e)}.${type}`);
});

test('a saved part is carried on in another recording when they ask for it', async () => {
  const note = bench.page.locator('#start-note');
  assert.match(await text('#start-note'), /Start begins a new part. The last one is saved./);
  const before = readdirSync(HOME).length;
  const count = await steps();
  assert.ok(count > 0);
  await bench.page.getByRole('button', { name: 'Carry on with this part' }).click();
  await until(() => document.querySelector('.clock')?.textContent === '0:01');
  assert.equal(readdirSync(HOME).length, before + 1);
  assert.equal(await note.isVisible(), false);
  assert.equal(await steps(), count);
  bench.answers = [[{ say: 'Longer.' }, { param: 'w', value: 81, source: 'said' }]];
  bench.looks = [];
  const from = looks();
  await speak('Stretch it out to my other finger.');
  await dimsAre('81 mm', '20 mm', '13 mm');
  assert.equal(await steps(), count);
  assert.match(bench.asked.findLast((a) => /NEW words:\n.*my other finger/.test(a.prompt)).prompt, /Earlier:\n[^]*there is a peg/);
  await show(5); // the others are known from the recording before
  for (let i = 0; i < 100 && looks() === from; i++) await wait(100);
  assert.ok(looks() > from, 'new sides are studied again');
  await idle();
  await bench.page.click('#stop-recording');
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  assert.equal(await note.isVisible(), true);
});

test('the next recording starts a new part', async () => {
  await bench.page.getByRole('button', { name: 'All recordings' }).click();
  await bench.page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent === '0:01');
  assert.equal(await steps(), 0);
});

test('a refusal takes the rough shape away as well', async () => {
  bench.answers = [block(66)];
  bench.looks = [[{ wait: 1500 }, { stop: 'I will not model that.' }]];
  await speak('something it must not model');
  await dimsAre('66 mm', '20 mm', '10 mm');
  await until(() => document.querySelector('#said').textContent === 'I will not model that.');
  await dimsAre('', '', '');
  assert.equal(await steps(), 0);
  assert.equal(await bench.page.locator('#rough-tag').isVisible(), false);
});

test('pressing Stop lets the model finish first', async () => {
  await bench.page.click('#stop-recording');
  await bench.page.getByRole('button', { name: 'All recordings' }).click();
  await bench.page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent === '0:01');
  bench.answers = [block(55)];
  bench.looks = [[{ wait: 2500 }, { say: 'Adding the hole.' }, hole]];
  await speak('A small block with a hole.');
  await dimsAre('55 mm', '20 mm', '10 mm');
  await bench.page.click('#stop-recording');
  await until(() => /Finishing the model/.test(document.querySelector('#stop-recording')?.textContent));
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  assert.equal(await steps(), 2);
  const kept = JSON.parse(readFileSync(path.join(HOME, readdirSync(HOME).sort().at(-1), 'project.json'), 'utf8'));
  assert.equal(kept.part.features.length, 2, 'the finished model is in the recording');
});

test('the recording is safe within 10 seconds of Stop, however long the model takes', async () => {
  await bench.page.getByRole('button', { name: 'All recordings' }).click();
  await bench.page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent === '0:01');
  bench.answers = [block(55)];
  bench.looks = [[{ wait: 12000 }, { say: 'Adding the hole.' }, hole]];
  const from = looks();
  await speak('A small block with a hole.');
  await dimsAre('55 mm', '20 mm', '10 mm');
  const pressed = Date.now();
  await bench.page.click('#stop-recording');
  await until(() => document.querySelector('#stop-recording')?.textContent === 'Recording saved. Finishing the model. Press to stop now');
  assert.ok(Date.now() - pressed < 10000, `${Date.now() - pressed} ms`);
  assert.deepEqual(JSON.parse(saved('project.json')).part.features.map((f) => f.id), ['body']);
  const films = (type) => events().filter((e) => e.type === type).map((e) => e.file).sort();
  assert.ok(films('film-start').some((f) => f.startsWith('camera-')));
  assert.deepEqual(films('film-end'), films('film-start'), 'the films have ended');
  const film = saved(films('film-end')[0]).length;
  assert.ok(film > 0);
  for (let i = 0; i < 400 && !/Watch it back/.test(await text('#record')); i++) await wait(50);
  assert.match(await text('#record'), /Watch it back/);
  assert.equal(looks(), from + 1);
  assert.deepEqual(JSON.parse(saved('project.json')).part.features.map((f) => f.id), ['body', 'h']);
  assert.match(saved('model.step'), /CYLINDRICAL_SURFACE/);
  assert.equal(saved(films('film-end')[0]).length, film, 'nothing was filmed after that');
  const all = events();
  const stop = all.findIndex((e) => e.type === 'stop');
  assert.equal(all.filter((e) => e.type === 'stop').length, 1);
  assert.ok(all.slice(stop).some((e) => e.type === 'model'), 'what happened after Stop is written down');
});

// Records a small block, and returns with another side kept but not studied, as words are still being worked on.
async function keepOneMore() {
  await bench.page.getByRole('button', { name: 'All recordings' }).click();
  await bench.page.evaluate(() => (window.side = 0));
  await bench.page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent === '0:01');
  await show(1);
  bench.answers = [block(55)];
  bench.looks = [];
  await speak('A small block.');
  await dimsAre('55 mm', '20 mm', '10 mm');
  await until(() => document.querySelector('#rough-tag').hidden);
  await idle();
  bench.answers = [[{ wait: 4000 }, { say: 'Noted.' }]];
  await speak('that corner is a bit rounder');
  for (let i = 0; i < 100 && !/a bit rounder/.test(bench.asked.at(-1).prompt); i++) await wait(50);
  await show(2);
}
const saved = (file) => readFileSync(path.join(HOME, readdirSync(HOME).sort().at(-1), file), 'utf8');

test('a side kept just before Stop is studied once, and what it shows is saved', async () => {
  await keepOneMore();
  const from = looks();
  bench.looks = [[{ wait: 1000 }, { say: 'Adding the hole.' }, hole]];
  await bench.page.click('#stop-recording');
  await until(() => /Finishing the model/.test(document.querySelector('#stop-recording')?.textContent));
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  assert.equal(looks(), from + 1);
  assert.deepEqual(JSON.parse(saved('project.json')).part.features.map((f) => f.id), ['body', 'h']);
  assert.match(saved('model.step'), /CYLINDRICAL_SURFACE/);
  assert.ok(saved('model.stl').length > 12 * 50, 'more than a plain block');
  const all = events();
  const last = all.filter((e) => e.type === 'request').slice(-2);
  assert.deepEqual(last.map((e) => e.task), ['look', 'check']);
  for (const { task, file } of last) {
    const { pictures } = JSON.parse(saved(file));
    assert.ok(pictures.some((p) => all.find((e) => e.id === p.taken)?.type === 'view'), `the kept side was sent for the ${task}`);
    assert.ok(!pictures.some((p) => /right now/.test(p.text)), `not the person pressing Stop for the ${task}`);
  }
});

test('a second press during that look saves at once without it', async () => {
  await keepOneMore();
  const from = looks();
  bench.looks = [[{ wait: 6000 }, { say: 'Adding the hole.' }, hole]];
  await bench.page.click('#stop-recording');
  for (let i = 0; i < 180 && looks() === from; i++) await wait(50);
  assert.equal(looks(), from + 1);
  const pressed = Date.now();
  await bench.page.click('#stop-recording');
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  assert.ok(Date.now() - pressed < 5000, `${Date.now() - pressed} ms`);
  assert.deepEqual(JSON.parse(saved('project.json')).part.features.map((f) => f.id), ['body']);
  assert.equal(looks(), from + 1);
});

test('without Claude Code signed in, it says so before anything is recorded', async () => {
  bench.state = 'missing';
  await bench.page.reload();
  await until(() => /Claude Code is not installed/.test(document.body.innerText));
  assert.match(await text('#record'), /Only record/);
});
