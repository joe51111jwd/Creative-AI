import assert from 'node:assert/strict';
import { EXAMPLE } from '../src/example.js';
import { bench, dimsAre, gate, idle, openPage, size, speak, steps, test, text, until, wait } from './page.js';

openPage(`// A CAD engine that takes window.slow ms longer over everything.
  window.Worker = class extends Worker {
    postMessage(...given) { setTimeout(() => super.postMessage(...given), window.slow ?? 0); }
  };`);
bench.checks = [];
const spoken = (from = 0) => bench.asked.slice(from).filter((a) => /NEW words:\n/.test(a.prompt)); // a look at the pictures only mentions them
const heard = (words) => until((t) => document.querySelector('#heard').textContent === t && !document.querySelector('#heard').classList.contains('partial'), words);

test('the camera and mic start, and the example makes way', async () => {
  await dimsAre('60 mm', '40 mm', '35 mm');
  assert.equal(bench.asked.length, 0, 'nothing is sent to Claude before the person starts');
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live' && document.querySelector('#mic').getAttribute('aria-pressed') === 'true');
  assert.equal(await bench.page.locator('#sample-tag').isVisible(), false);
  assert.match(await text('#ask'), /Hold the part up/);
});

test('words and pictures become a model while they talk', async () => {
  bench.answers = [EXAMPLE[0].lines];
  await speak(EXAMPLE[0].said);
  await dimsAre('60 mm', '40 mm', '45 mm');
  assert.match(spoken().at(-1).prompt, /NEW words:\nOkay, this is a bracket/);
  assert.ok(spoken().at(-1).images >= 1, 'the camera picture goes along');
  await until(() => /Stand the ruler/.test(document.querySelector('#ask').textContent));
  assert.match(await text('#guess-count'), /2 still guesses/);
});

test('a bare number answers the question without asking Claude', async () => {
  const from = bench.asked.length;
  await idle();
  await speak('Thirty-five millimeters.');
  await dimsAre('60 mm', '40 mm', '35 mm');
  await speak('Make the wall thickness four millimeters');
  await until(() => document.querySelector('#guess-count').textContent === '');
  assert.equal(await size('Wall thickness').inputValue(), '4 mm');
  assert.equal(spoken(from).length, 0);
});

test('what is said during an answer is sent in the next one', async () => {
  bench.answers = [EXAMPLE[2].lines, EXAMPLE[3].lines];
  await speak(EXAMPLE[2].said);
  await until(() => document.querySelectorAll('#steps li').length > 1);
  await speak(EXAMPLE[3].said);
  await until(() => document.querySelectorAll('#steps li').length === 4);
  assert.match(spoken().at(-1).prompt, /NEW words:\nThe outside corners/);
  assert.equal(await bench.page.locator('#steps em').count(), 0, 'every step built');
});

// The numbered captions of the pictures that went with a request.
const captions = ({ prompt }) => prompt.split('---- PICTURES ----')[1].split('---- NOW ----')[0].trim().split('\n');
const nextSpoken = async (from) => {
  for (let i = 0; i < 160 && spoken(from).length === 0; i++) await wait(50);
  return spoken(from)[0];
};
// Holds one of the example pictures in front of the camera.
const show = (n) => bench.page.evaluate(async (src) => {
  const picture = Object.assign(new Image(), { src });
  await picture.decode();
  const proto = CanvasRenderingContext2D.prototype;
  const draw = (window.drawForReal ??= proto.drawImage);
  proto.drawImage = function (from, ...at) {
    return draw.call(this, from instanceof HTMLVideoElement ? picture : from, ...at);
  };
}, `example/${n}.jpg`);
const showCamera = () => bench.page.evaluate(() => {
  CanvasRenderingContext2D.prototype.drawImage = window.drawForReal;
});

test('a single sentence goes with only the picture taken as it ended', async () => {
  await idle();
  const from = bench.asked.length;
  bench.answers = [[{ say: 'One heard.' }]];
  await speak('I would like it a bit smoother.');
  const one = await nextSpoken(from);
  const [main, ...rest] = captions(one);
  assert.equal(main, '1. The camera as they finished saying "I would like it a bit smoother.".');
  assert.ok(rest.every((c) => /A closer cut of that same picture/.test(c)) && rest.length <= 1, rest.join());
  assert.equal(one.images, 1 + rest.length);
  await until(() => document.querySelector('#said').textContent === 'One heard.');
});

test('sentences said during an answer each bring their own picture in a request of their own', async () => {
  await idle();
  const from = bench.asked.length;
  bench.answers = [[{ wait: 2500 }, { say: 'Done waiting.' }], [{ say: 'Heard.' }], [{ say: 'Heard.' }]];
  await speak('Give me a moment with this.');
  assert.ok(await nextSpoken(from));
  const next = bench.asked.length;
  await show(1);
  await speak('I would see through right here.');
  await wait(300);
  await show(2);
  await speak('And there is a spring in there.');
  for (let i = 0; i < 160 && spoken(next).length < 2; i++) await wait(50);
  const words = ['I would see through right here.', 'And there is a spring in there.'];
  const each = words.map((w) => spoken(next).find((a) => a.prompt.includes(`NEW words:\n${w}\n`)));
  for (const [i, request] of each.entries()) {
    const texts = captions(request);
    assert.ok(texts[0].includes(`finished saying "${words[i]}"`), texts[0]);
    assert.equal(texts.filter((t) => /finished saying/.test(t)).length, 1);
    assert.equal(request.images, texts.length);
  }
  await until(() => document.querySelector('#said').textContent === 'Heard.');
  await showCamera();
});

test('spoken undo and redo', async () => {
  await idle();
  await speak('Undo that.');
  await until(() => document.querySelectorAll('#steps li').length === 3);
  await speak('Put it back');
  await until(() => document.querySelectorAll('#steps li').length === 4);
});

const lump = (id, x) => ({ feature: { id, type: 'sphere', at: [x, 0, 60], d: 9 } });
const stepsAre = (n) => until((want) => document.querySelectorAll('#steps li').length === want, n);
const notes = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part.notes);

test('undo passes over an answer that only left a note', async () => {
  await idle();
  bench.answers = [[{ say: 'Added a ball.' }, lump('ball', 0)]];
  await answered('there is a ball on top', 'Added a ball.');
  await stepsAre(5);
  bench.answers = [[{ say: 'I will remember.' }, { note: 'It holds a shelf.' }]]; // only now, or the repair of the loose ball takes it
  await answered('it holds up a shelf', 'I will remember.');
  assert.ok((await notes()).includes('It holds a shelf.'));
  await speak('Undo that.');
  await stepsAre(4);
});

test('an answer that only leaves a note keeps Redo', async () => {
  bench.answers = [[{ say: 'Good to know.' }, { note: 'It is painted.' }]];
  await answered('it is painted by the way', 'Good to know.');
  assert.ok((await notes()).includes('It is painted.'));
  assert.equal(await bench.page.locator('#redo').isDisabled(), false);
  await bench.page.click('#redo');
  await stepsAre(5);
  await bench.page.click('#undo');
  await stepsAre(4);
});

test('a note and a step in one answer are taken back together', async () => {
  const before = await notes();
  bench.answers = [[{ note: 'It has a knob.' }, lump('knob', 20), { say: 'Added a knob.' }]];
  await answered('there is a knob beside it', 'Added a knob.');
  await stepsAre(5);
  assert.ok((await notes()).includes('It has a knob.'));
  await speak('Undo that.');
  await stepsAre(4);
  assert.deepEqual(await notes(), before);
});

test('a refusal takes back the note before it', async () => {
  const before = await notes();
  bench.answers = [[{ note: 'It is odd.' }, { stop: 'Not that one.' }]];
  await answered('something else it must not model', 'Not that one.');
  assert.deepEqual(await notes(), before);
});

test('a step the kernel cannot build is sent back once', async () => {
  const from = bench.asked.length;
  bench.answers = [
    [{ say: 'Rounding more.' }, { feature: { id: 'big_round', type: 'fillet', r: 90, edges: { dir: 'X' } } }],
    [{ remove: 'big_round' }],
  ];
  await speak('round the long edges a lot more');
  await until(() => /Rounding more/.test(document.querySelector('#said').textContent));
  await idle();
  assert.equal(await steps(), 4);
  const repairs = bench.asked.slice(from).filter((a) => /could not build/.test(a.prompt));
  assert.equal(repairs.length, 1);
  assert.match(repairs[0].prompt, /error in "big_round"/);
});

const tooRound = [{ say: 'Rounding more.' }, { feature: { id: 'big_round', type: 'fillet', r: 90, edges: { dir: 'X' } } }, { ask: 'How round is it?' }];
const repairs = () => bench.asked.filter((a) => /could not build/.test(a.prompt)).length;
const repairBegins = async (from) => {
  for (let i = 0; i < 100 && repairs() === from; i++) await wait(50);
  assert.equal(repairs(), from + 1);
};

test('words go ahead of a repair that has changed nothing yet', async () => {
  await idle();
  const from = repairs();
  bench.answers = [tooRound, [{ wait: 5000 }, { remove: 'big_round' }], [{ say: 'Longer.' }, { param: 'width', value: 75, source: 'said' }]];
  await speak('round the long edges far too much');
  await repairBegins(from);
  assert.equal(await text('#ask-text'), 'How round is it?', 'its question is not held back by the repair');
  const began = Date.now();
  await speak('Stretch it out to where my thumb is.');
  await until(() => document.querySelector('#said').textContent === 'Longer.');
  await until(() => [...document.querySelectorAll('.dim')].some((d) => d.textContent === '75 mm'));
  assert.ok(Date.now() - began < 3000, `${Date.now() - began} ms`);
  const next = spoken().at(-1).prompt;
  assert.match(next, /NEW words:\nStretch it out/, 'the words already answered are not new again');
  assert.match(next, /error in "big_round"/);
  await idle();
  await wait(5000);
  assert.equal(await steps(), 5, 'the dropped repair never lands');
  assert.equal(await bench.page.locator('#steps em').count(), 1, 'the refused step still shows its problem');
  await speak('Undo that.');
  await until(() => ![...document.querySelectorAll('.dim')].some((d) => d.textContent === '75 mm'));
  assert.equal(await steps(), 5);
  await speak('Undo that.');
  await until(() => document.querySelectorAll('#steps li').length === 4);
});

const thickness = async (want) => {
  for (let i = 0; i < 60 && (await size('Wall thickness').inputValue()) !== want; i++) await wait(50);
  assert.equal(await size('Wall thickness').inputValue(), want);
};

test('a plain size change does not wait for a repair either', async () => {
  const from = repairs();
  bench.answers = [tooRound, [{ wait: 5000 }, { remove: 'big_round' }]];
  await speak('round the long edges far too much');
  await repairBegins(from);
  const asked = spoken().length;
  const began = Date.now();
  await speak('Make the wall thickness three millimeters');
  await thickness('3 mm');
  await idle();
  assert.ok(Date.now() - began < 1500, `${Date.now() - began} ms`);
  assert.equal(spoken().length, asked);
  await speak('Undo that.');
  await thickness('4 mm');
  await speak('Undo that.');
  await until(() => document.querySelectorAll('#steps li').length === 4);
});

test('once a repair has changed the part, words wait for it to end', async () => {
  await idle();
  const from = repairs();
  const smaller = { feature: { ...tooRound[1].feature, r: 0.5 } };
  bench.answers = [tooRound, [{ remove: 'big_round' }, { wait: 2500 }, smaller], [{ say: 'Heard you.' }]];
  await speak('round the long edges far too much');
  await repairBegins(from);
  await until(() => document.querySelectorAll('#steps li').length === 4);
  const asked = spoken().length;
  await speak('And tell me when it is done.');
  await wait(1500);
  assert.equal(spoken().length, asked, 'nothing is asked while the repair is half applied');
  await until(() => document.querySelector('#said').textContent === 'Heard you.');
  assert.equal(await steps(), 5);
  await idle();
  await speak('Undo that.');
  await until(() => document.querySelectorAll('#steps li').length === 4);
});

const partNow = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part);
// The bracket's base again, with an outline that crosses itself and without the width it was made with.
const crossed = (y) => ({ feature: { id: 'body', label: 'L-shaped body', type: 'extrude', axis: '+X', both: true, at: [0, 0, 0], depth: 60, shape: { kind: 'path', start: [-20, 0], to: [[20, 0], [-20, y], [20, y]] } } });
const badBase = [{ say: 'Reshaping it.' }, crossed(35), { remove: 'width' }, { feature: { id: 'bump', type: 'sphere', at: [0, -10, 8], d: 9 } }];
const KEPT = 'I kept the earlier L-shaped body, because the new version could not be built.';
const baseIsBack = async (before) => {
  await dimsAre('60 mm', '40 mm', '35 mm');
  assert.equal(await bench.page.locator('#steps em').count(), 0, 'no step shows a problem');
  assert.equal(await steps(), 5, 'the rest of the answer stays');
  const now = await partNow();
  assert.deepEqual(now.features[0], before.features[0]);
  assert.deepEqual(now.params, before.params, 'the size only the earlier version used is back');
};

test('a step keeps its last good version when the new one and its repair both fail', async () => {
  await idle();
  const [from, before] = [repairs(), await partNow()];
  bench.answers = [badBase, [crossed(30)]];
  await answered('the body has another outline', KEPT);
  assert.equal(repairs(), from + 1);
  await baseIsBack(before);
  await bench.page.click('#undo');
  await stepsAre(4);
  assert.deepEqual(await partNow(), before, 'one Undo takes the whole answer back');
});

test('the last good version is kept too when words drop the repair', async () => {
  await idle();
  const [from, before] = [repairs(), await partNow()];
  bench.answers = [badBase, [{ wait: 5000 }, crossed(30)], [{ say: 'Heard you.' }]];
  await speak('the body has another outline');
  await repairBegins(from);
  const { length } = bench.asked;
  await answered('And tell me when it is done.', 'Heard you.');
  assert.ok(bench.asked[length].prompt.includes(KEPT), 'Claude is told');
  await baseIsBack(before);
  await speak('Undo that.');
  await stepsAre(4);
  assert.deepEqual(await partNow(), before);
});

// The words go out while the answer is all in and its rebuild is not, so the next answer brings the repair.
const wordsBeforeRebuild = async (next) => {
  await idle();
  const [from, before] = [repairs(), await partNow()];
  await bench.page.evaluate(() => (window.slow = 3000));
  bench.answers = [badBase, next, [crossed(30)]];
  await speak('the body has another outline');
  await stepsAre(5);
  await wait(400);
  await speak('And tell me when it is done.');
  await until(() => document.querySelector('#said').textContent === 'Heard you.');
  assert.equal(repairs(), from, 'the words went first');
  await bench.page.evaluate(() => (window.slow = 0));
  await until((t) => document.querySelector('#said').textContent === t, KEPT);
  await idle();
  assert.equal(repairs(), from + 1);
  await baseIsBack(before);
  return before;
};

test('the last good version is kept too when words go ahead of the rebuild', async () => {
  const before = await wordsBeforeRebuild([{ say: 'Heard you.' }]);
  await speak('Undo that.');
  await stepsAre(4);
  assert.deepEqual(await partNow(), before);
});

test('undoing only the words that went ahead does not bring the broken step back', async () => {
  const before = await wordsBeforeRebuild([{ say: 'Heard you.' }, { rename: 'Bent bracket' }]);
  await bench.page.click('#undo');
  await until((name) => document.querySelector('#part-name').value === name, before.name);
  await baseIsBack(before);
  await bench.page.click('#undo');
  await stepsAre(4);
  assert.deepEqual(await partNow(), before);
});

test('a dropped connection keeps the words and offers another try', async () => {
  bench.answers = [new Error('gone'), [{ say: 'Added a rib.' }, { note: 'rib added' }]];
  await speak('there is a rib in the corner');
  await bench.page.locator('#retry').waitFor();
  await speak('Um');
  await heard('Um');
  await bench.page.click('#retry');
  await until(() => document.querySelector('#said').textContent === 'Added a rib.');
  assert.match(spoken().at(-1).prompt, /NEW words:\nthere is a rib in the corner/);
});

test('a refusal leaves the part untouched', async () => {
  await idle();
  bench.answers = [[{ feature: { id: 'oops', type: 'sphere', at: [0, 0, 60], d: 9 } }, { stop: 'I will not model that.' }]];
  await bench.page.fill('#words', 'something it must not model');
  await bench.page.click('#type [type=submit]');
  await until(() => document.querySelector('#said').textContent === 'I will not model that.');
  assert.equal(await steps(), 4);
});

test('filler is shown but not sent, unless it is typed', async () => {
  await idle();
  const from = bench.asked.length;
  await speak('Um');
  await heard('Um');
  await speak('Okay, so');
  await heard('Okay, so');
  await wait(2000);
  assert.equal(spoken(from).length, 0);
  await bench.page.fill('#words', 'okay');
  await bench.page.click('#type [type=submit]');
  for (let i = 0; i < 40 && !spoken(from).length; i++) await wait(100);
  assert.equal(spoken(from).length, 1);
  assert.match(spoken(from)[0].prompt, /NEW words:\nokay/);
});

test('filler neither holds up nor joins the words before it', async () => {
  await idle();
  const from = bench.asked.length;
  bench.answers = [[{ ask: 'Is the hole all the way through?' }]];
  await bench.page.evaluate(async () => {
    await window.speakIn('the hole looks deep');
    await window.speakIn('Um'); // begun before the words have left
  });
  await until(() => /all the way through/.test(document.querySelector('#ask').textContent));
  await idle();
  assert.equal(spoken(from).length, 1);
  assert.match(spoken(from)[0].prompt, /NEW words:\nthe hole looks deep/);
  assert.doesNotMatch(spoken(from)[0].prompt, /^Um$/m);
});

test('"yeah" is sent when it answers a yes or no question', async () => {
  const from = bench.asked.length;
  await speak('Um');
  await heard('Um');
  await wait(2000);
  assert.equal(spoken(from).length, 0);
  await speak('Yeah');
  for (let i = 0; i < 40 && !spoken(from).length; i++) await wait(100);
  assert.equal(spoken(from).length, 1);
  assert.match(spoken(from)[0].prompt, /NEW words:\nYeah/);
});

test('an answer to words without a question leaves the one on screen, and Claude is told what it asked', async () => {
  await idle();
  const from = bench.asked.length;
  bench.answers = [
    [{ say: 'Noted.' }, { ask: 'Show me the underside.' }],
    [{ say: 'Wider.' }, { param: 'width', value: 64, source: 'said' }],
    [{ say: 'Noted again.' }],
  ];
  await speak('there is a mark on the bottom');
  await until(() => document.querySelector('#ask-text').textContent === 'Show me the underside.');
  await idle();
  await speak('Stretch it out to where my finger is.');
  await until(() => [...document.querySelectorAll('.dim')].some((d) => d.textContent === '64 mm'));
  await idle();
  assert.equal(await text('#ask-text'), 'Show me the underside.');
  await speak('and the mark is quite faint');
  await until(() => document.querySelector('#said').textContent === 'Noted again.');
  assert.match(spoken(from).at(-1).prompt, /You have already asked, oldest first:\n(- .*\n)*- Is the hole all the way through\?\n(- .*\n)*- Show me the underside\.\n/);
});

test('a session saved before the questions were listed still opens', async () => {
  await idle();
  const kept = await bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')));
  assert.ok(kept.asks.length >= 2 && kept.asks.length <= 8);
  delete kept.asks;
  await bench.page.setInputFiles('#open', { name: 'old.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(kept)) });
  await until(() => document.querySelectorAll('#steps li').length === 4);
  assert.equal(await text('#ask-text'), 'Show me the underside.');
  const from = bench.asked.length;
  bench.answers = [[{ say: 'Fine.' }, { ask: 'Show me the inside corner.' }]];
  await speak('there is a mark on the bottom');
  await until(() => document.querySelector('#ask-text').textContent === 'Show me the inside corner.');
  assert.doesNotMatch(spoken(from).at(-1).prompt, /You have already asked/);
});

const together = (prompt) => /read them together:\n([^]*?)\n\nNEW words:/.exec(prompt)?.[1] ?? null;
const answered = async (words, say) => {
  await speak(words);
  await until((t) => document.querySelector('#said').textContent === t, say);
  await idle();
  return spoken().at(-1).prompt;
};

test('a finished sentence is sent at once, spoken or typed', async () => {
  await idle();
  const from = bench.asked.length;
  const sent = async (count) => {
    for (let i = 0; i < 100 && spoken(from).length < count; i++) await wait(20);
    assert.equal(spoken(from).length, count);
    return spoken(from).at(-1).at;
  };
  const final = await speak('there is a scratch near the bend');
  const spokenTook = (await sent(1)) - final;
  assert.ok(spokenTook < 300, `${spokenTook} ms`);
  await idle();
  await bench.page.fill('#words', 'the scratch is a long one');
  const typed = await bench.page.evaluate(() => {
    document.querySelector('#type [type=submit]').click();
    return Date.now();
  });
  const typedTook = (await sent(2)) - typed;
  assert.ok(typedTook < 300, `${typedTook} ms`);
});

test('two phrases back to back go out in one request when they belong together', async () => {
  const sent = async (...phrases) => {
    await idle();
    const from = bench.asked.length;
    await bench.page.evaluate(async (all) => {
      for (const words of all) await window.speakIn(words);
    }, phrases);
    await wait(1500);
    return spoken(from).map((a) => a.prompt.split('NEW words:\n')[1].split('\n\n')[0]).sort();
  };
  assert.deepEqual(await sent('there is a dent on the left', 'it is 4 mm deep'), ['there is a dent on the left\nit is 4 mm deep']);
  assert.deepEqual(await sent('there is a dent on the left', 'and a dent on the right'), ['and a dent on the right', 'there is a dent on the left']);
});

test('a sentence cut in two is read as one', async () => {
  await idle();
  await wait(5200); // clear of what was said before
  const from = bench.asked.length;
  bench.answers = [[{ say: 'Which ones?' }, { note: 'It has circles.' }, { ask: 'Which circles do you mean?' }], [{ say: 'The staple part?' }]];
  assert.equal(together(await answered('the circles on the', 'Which ones?')), null);
  const second = await answered('staple part', 'The staple part?');
  assert.equal(together(second), 'the circles on the');
  assert.match(second, /NEW words:\nstaple part\n/, 'the first half is not new again');
  await wait(1000);
  assert.equal(spoken(from).length, 2, 'no extra request');
});

test('a hesitation keeps a cut sentence waiting for its other half', async () => {
  await idle();
  await wait(5200);
  const from = bench.asked.length;
  bench.answers = [[{ say: 'Which circles?' }]];
  await answered('the circles on the', 'Which circles?');
  await wait(3000);
  await speak('And');
  await heard('And');
  await wait(3000);
  await idle();
  bench.answers = [[{ say: 'That staple part?' }]]; // only now, as a check during the pause would take it
  assert.equal(together(await answered('staple part', 'That staple part?')), 'the circles on the');
  assert.equal(spoken(from).length, 2, 'the hesitation is not sent');
});

test('an unfinished phrase is forgotten after a while', async () => {
  await wait(5200);
  bench.answers = [[{ say: 'Go on.' }], [{ say: 'What about it?' }]];
  await answered('the circles on the', 'Go on.');
  await wait(5200);
  assert.equal(together(await answered('staple part', 'What about it?')), null);
});

test('an unfinished phrase is forgotten once something changes', async () => {
  await wait(5200);
  bench.answers = [[{ say: 'Go on then.' }], [{ say: 'Wider now.' }, { param: 'width', value: 66, source: 'said' }], [{ say: 'Is it?' }], [{ say: 'Fine then.' }], [{ say: 'Sure.' }]];
  await answered('the circles on the', 'Go on then.');
  assert.equal(together(await answered('stretch it to my finger', 'Wider now.')), 'the circles on the');
  assert.equal(together(await answered('staple part', 'Is it?')), null, 'neither the old half nor the words that changed the model');
  await speak('Make the wall thickness five millimeters');
  await thickness('5 mm');
  assert.equal(together(await answered('that side there', 'Fine then.')), null, 'nor over a change made on the spot');
  await speak('Undo that.');
  await thickness('4 mm');
  assert.equal(together(await answered('this side here', 'Sure.')), null, 'nor over an undo');
  await speak('Undo that.');
  await until(() => ![...document.querySelectorAll('.dim')].some((d) => d.textContent === '66 mm'));
});

test('the first real length from Claude scales the guesses it has not sent itself, and one undo takes it all back', async () => {
  await idle();
  await bench.page.click('#new');
  const guess = (param, value, label) => ({ param, value, unit: 'mm', source: 'guess', label });
  bench.answers = [
    [
      guess('length', 170, 'Overall length'), guess('width', 40, 'Overall width'), guess('height', 10, 'Overall height'),
      { feature: { id: 'plate', type: 'extrude', depth: 'height', shape: { kind: 'rect', w: 'length', h: 'width' } } }, { say: 'A plate.' },
    ],
    [{ param: 'length', value: 85, unit: 'mm', source: 'said' }, { say: 'Half as long.' }],
    [guess('width', 30), { param: 'length', value: 85, unit: 'mm', source: 'said' }, { say: 'Narrower too.' }],
  ];
  await answered('there is a plate', 'A plate.');
  await dimsAre('170 mm', '40 mm', '10 mm');
  await answered('the plate is 85 millimeters long', 'Half as long.');
  await dimsAre('85 mm', '20 mm', '5 mm');
  await bench.page.click('#undo');
  await dimsAre('170 mm', '40 mm', '10 mm');
  await answered('it is 85 millimeters long and a bit narrower', 'Narrower too.');
  await dimsAre('85 mm', '30 mm', '5 mm');
  await bench.page.click('#undo');
  await dimsAre('170 mm', '40 mm', '10 mm');
});

test('showing sides without a word gets them modelled', async () => {
  await idle();
  await bench.page.click('#new');
  const from = bench.asked.length;
  for (let i = 0; i < 80 && bench.asked.length === from; i++) await wait(200);
  assert.match(bench.asked[from]?.prompt ?? '', /No new words: they are showing you the part/);
  assert.ok(bench.asked[from].images >= 1);
  assert.doesNotMatch(bench.asked[from].prompt, /You have already asked/, 'a new part starts with no questions asked');
});

const looksFrom = (from) => bench.asked.slice(from).filter((a) => /No new words: they/.test(a.prompt));
const tryingAgain = () => until(() => document.querySelector('#problem span').textContent === 'Claude did not answer. Trying again.');

test('a look that failed is tried again without a word or a press', async () => {
  await idle();
  await bench.page.click('#new');
  const from = bench.asked.length;
  bench.looks = [new Error('gone'), [{ say: 'A ball.' }, lump('ball', 0)]];
  await tryingAgain();
  assert.equal(await bench.page.locator('#retry').isVisible(), true);
  await stepsAre(1);
  await until(() => document.querySelector('#problem').hidden);
  const [failed, next] = looksFrom(from);
  assert.ok(next.at - failed.at >= 2900, `${next.at - failed.at} ms`);
});

test('words during the wait go first', async () => {
  await idle();
  await bench.page.click('#new');
  bench.looks = [new Error('gone')];
  await tryingAgain();
  const from = bench.asked.length;
  bench.answers = [[{ say: 'A peg.' }, lump('peg', 0)]];
  await speak('it is a round peg');
  await stepsAre(1);
  assert.match(bench.asked[from].prompt, /NEW words:\nit is a round peg/);
  assert.equal(await bench.page.locator('#problem').isVisible(), false);
});

test('words that failed are asked again without a press', async () => {
  await idle();
  await bench.page.click('#new');
  const from = bench.asked.length;
  bench.answers = [Object.assign(new Error('overloaded'), { code: 'failed' }), [{ say: 'A knob.' }, lump('knob', 0)]];
  await speak('it is a round knob');
  await tryingAgain();
  assert.equal(await bench.page.locator('#retry').isVisible(), true);
  await stepsAre(1);
  await until(() => document.querySelector('#problem').hidden);
  const [failed, next, ...more] = spoken(from);
  for (const { prompt } of [failed, next]) assert.match(prompt, /NEW words:\nit is a round knob/);
  assert.ok(next.at - failed.at >= 2900, `${next.at - failed.at} ms`);
  assert.equal(more.length, 0);
});

test('a look that ends during that wait does not cut it short', async () => {
  await idle();
  await bench.page.click('#new');
  const look = gate();
  const from = bench.asked.length;
  bench.looks = [[{ wait: look.opened }, { say: 'Nothing to add.' }]];
  bench.answers = [[{ say: 'A pin.' }, lump('pin', 0)], new Error('gone')];
  await speak('it is a round pin');
  for (let i = 0; i < 90 && !looksFrom(from).length; i++) await wait(100);
  await speak('it has a second pin');
  await tryingAgain();
  look.open();
  for (let i = 0; i < 90 && spoken(from).length < 3; i++) await wait(100);
  const [, failed, next] = spoken(from);
  assert.match(next.prompt, /NEW words:\nit has a second pin/);
  assert.ok(next.at - failed.at >= 2900, `${next.at - failed.at} ms`);
});

test('undo cancels words that wait to be asked again', async () => {
  await idle();
  bench.answers = [new Error('gone')];
  await speak('it has a second knob');
  await tryingAgain();
  const from = bench.asked.length;
  await bench.page.click('#undo');
  await until(() => document.querySelector('#problem').hidden);
  await wait(3500);
  assert.equal(spoken(from).length, 0);
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/ERR_INCOMPLETE_CHUNKED|status of 502|fonts\./.test(e)), []));
