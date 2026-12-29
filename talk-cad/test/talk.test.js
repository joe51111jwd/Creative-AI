// Talking to CAD: something new is made from words alone, with no camera and no part.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { bench, dimsAre, idle, openPage, speak, steadyCamera, steps, test, text, until, wait } from './page.js';

openPage(steadyCamera);

const box = [{ say: 'A plain box.' }, { rename: 'Small box' }, { param: 'w', value: 80, unit: 'mm', source: 'said', label: 'Width' }, { param: 'wall', value: 3, unit: 'mm', source: 'guess', label: 'Wall' },
  { feature: { id: 'body', type: 'extrude', depth: 30, shape: { kind: 'rect', w: 'w', h: 50 } } }];
const hole = [{ say: 'Putting a hole in it.' }, { feature: { id: 'hole', type: 'hole', axis: '-Z', at: [0, 0, 30], d: 'wall*2' } }];
const mode = () => bench.page.evaluate(() => document.querySelector('#stage').dataset.mode);
const session = () => {
  const home = process.env.TALK_CAD_RECORDINGS;
  return path.join(home, readdirSync(home).filter((name) => /^\d/.test(name)).sort().at(-1));
};
// How many marks stand up above the edge of the rule.
const raised = () => bench.page.evaluate(() => {
  const rule = document.querySelector('#rule');
  const { data } = rule.getContext('2d').getImageData(0, Math.round(36 * devicePixelRatio), rule.width, 1);
  return data.filter((v, i) => i % 4 === 3 && v > 0).length;
});

// Notes in `window.asked` what the page asks the browser for, until it is loaded again.
const noteAsked = () => bench.page.evaluate(() => {
  window.asked = [];
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = (want) => (window.asked.push(Object.keys(want).join()), real(want));
  navigator.mediaDevices.getDisplayMedia = () => (window.asked.push('screen'), Promise.reject(new Error('no')));
});

// Which kind of part the page told the server to expect, since the last look: 0 for one made from words alone, 1 for a real one.
let kinds = [];
const expected = () => kinds.splice(0).join();

test('one press listens, and no camera is asked for', async () => {
  const { page } = bench;
  page.on('request', (req) => {
    const real = new URL(req.url()).searchParams.get('real');
    if (real !== null) kinds.push(real);
  });
  await noteAsked();
  await page.click('#talk');
  await until(() => document.querySelector('#mic').getAttribute('aria-pressed') === 'true');
  assert.equal(await mode(), 'talk');
  assert.equal(expected(), '0');
  assert.equal(await text('#ask-text'), 'What should we make?');
  assert.deepEqual(await page.evaluate(() => window.asked), ['audio']);
  for (const hidden of ['#look', '#freeze', '#light', '.glance', '#start']) assert.equal(await page.locator(hidden).isVisible(), false, hidden);
});

test('the marks of the rule stand up while someone talks', async () => {
  await bench.page.evaluate(() => window.mic.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: 'a box' }], { isFinal: false })] }));
  for (let i = 0; i < 50 && !(await raised()); i++) await wait(20);
  assert.ok(await raised());
});

test('the first words make a sketch, and it is then designed properly', async () => {
  bench.answers = [box];
  bench.looks = [];
  const before = bench.asked.length;
  await speak('Make me a box that is 80 wide.');
  await dimsAre('80 mm', '50 mm', '30 mm');
  await idle();
  await until(() => document.querySelector('#rough-tag').hidden);
  const asked = bench.asked.slice(before);
  assert.equal(asked.length, 2);
  for (const { prompt, images } of asked) {
    assert.match(prompt, /---- MADE FROM WORDS ALONE ----/);
    assert.equal(asked[0].images, 0, `${images} pictures`);
  }
  assert.match(asked[1].prompt, /Now design the thing properly/);
});

const from = (name) => bench.page.evaluate((id) => document.querySelector(`#size-${id}`).parentNode.querySelector('.from').textContent, name);

test('a size Claude picked is a choice and not a guess', async () => {
  assert.deepEqual([await from('w'), await from('wall')], ['you said', 'chosen for you']);
  assert.equal(await text('#guess-count'), '');
  assert.equal(await bench.page.locator('#sizes .guess').count(), 0);
});

test('what was said stays on screen as a conversation', async () => {
  bench.answers = [hole];
  await speak('Put a hole in the middle.');
  await until(() => document.querySelectorAll('#steps li').length === 2);
  await idle();
  assert.deepEqual(await bench.page.evaluate(() => [...document.querySelectorAll('#log li')].map((li) => [li.className, li.textContent])), [
    ['you', 'Make me a box that is 80 wide.'], ['cad', 'A plain box.'], ['cad', 'Nothing new.'], ['you', 'Put a hole in the middle.'], ['cad', 'Putting a hole in it.'],
  ]);
});

test('"check it" has the design reviewed, also when it has to wait for an answer', async () => {
  const from = bench.asked.length;
  let answer;
  bench.answers = [[{ wait: new Promise((ok) => (answer = ok)) }, { say: 'Noted.' }], [{ say: 'The design holds up.' }]];
  await speak('It will stand on a shelf.');
  for (let i = 0; i < 100 && bench.asked.length === from; i++) await wait(50);
  await speak('Check it');
  await until(() => document.querySelector('#said').textContent === 'I will check it after this.');
  answer();
  await until(() => document.querySelector('#said').textContent === 'The design holds up.');
  await idle();
  assert.equal(bench.asked.length, from + 2);
  const { prompt } = bench.asked.at(-1);
  assert.match(prompt, /They asked you to check the design/);
  assert.doesNotMatch(prompt, /They asked whether the model matches the real part/);
});

test('it is filmed all the time, also while nothing moves and when the window changes size', async () => {
  const films = () => readdirSync(session()).filter((f) => /^model-/.test(f));
  const size = () => films().reduce((sum, f) => sum + statSync(path.join(session(), f)).size, 0);
  const grows = async (from) => {
    for (let i = 0; i < 180 && size() <= from; i++) await wait(50);
    assert.ok(size() > from);
  };
  await grows(0);
  await bench.page.setViewportSize({ width: 1500, height: 900 });
  await grows(size());
  await grows(size() + 1000);
  assert.equal(films().length, 1);
});

test('stopping saves the session with its sound', async () => {
  await bench.page.click('#stop-recording');
  await until(() => /Press to stop now|Watch it back/.test(document.querySelector('#record').textContent));
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  assert.equal(await mode(), 'idle');
  const files = readdirSync(session());
  assert.ok(files.some((f) => /^model-1\.(mp4|webm)$/.test(f)), files.join());
  assert.ok(!files.some((f) => /^(camera|screen)-/.test(f)), files.join());
  assert.ok(files.includes('SUMMARY.md') && files.includes('model.step'));
  assert.match(readFileSync(path.join(session(), 'SUMMARY.md'), 'utf8'), /- Camera: none was filmed/);
  assert.match(readFileSync(path.join(session(), 'events.ndjson'), 'utf8'), /"text":"Put a hole in the middle\."/);
});

test('Carry on goes on by talking, with the part still made from words', async () => {
  const { page } = bench;
  await page.evaluate(() => (window.asked = []));
  await page.click('#carry-on');
  await until(() => document.querySelector('#stage').dataset.mode !== 'idle');
  assert.equal(await mode(), 'talk');
  assert.deepEqual(await page.evaluate(() => window.asked), ['audio']);
  assert.equal(await steps(), 2);
  const before = bench.asked.length;
  await speak('Make it look a bit friendlier.');
  for (let i = 0; i < 100 && bench.asked.length === before; i++) await wait(50);
  assert.match(bench.asked[before].prompt, /---- MADE FROM WORDS ALONE ----/);
  await idle();
  assert.equal(await steps(), 2);
  assert.equal(await text('#guess-count'), '');
  await page.click('#stop-recording');
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
});

test('it can be played back with its sound, without an empty camera picture', async () => {
  const { page } = bench;
  await page.getByRole('link', { name: 'Watch it back' }).click();
  await until(() => document.querySelector('#screen')?.readyState >= 1);
  assert.equal(await page.locator('#camera').isVisible(), false);
  assert.equal(await page.evaluate(() => document.querySelector('#screen').muted), false);
  assert.match(await text('#facts'), /^No camera · \d+ requests$/);
  await page.goBack();
  await until(() => document.querySelectorAll('#steps li').length === 2);
});

test('both Carry on buttons go on with a part made from words without the camera', async () => {
  const { page } = bench;
  await noteAsked();
  for (const button of ['#carry-on-start', '#carry-on']) {
    await page.evaluate(() => (window.asked.length = 0));
    await page.click(button);
    await until(() => document.querySelector('#stage').dataset.mode !== 'idle' || document.querySelector('#idle-note').textContent);
    assert.equal(await mode(), 'talk', button);
    assert.equal(expected().at(-1), '0', button);
    assert.deepEqual(await page.evaluate(() => window.asked), ['audio'], button);
    assert.equal(await steps(), 2, button);
    await page.click('#stop-recording');
    await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).invented), true, button);
    assert.equal(await text('#guess-count'), '', button);
  }
});

test('the mic goes on with the part on screen, and Start talking begins a new one', async () => {
  const { page } = bench;
  await page.click('#mic');
  await until(() => document.querySelector('#stage').dataset.mode === 'talk');
  assert.equal(await steps(), 2);
  await page.click('#stop-recording');
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  await page.click('#talk');
  await until(() => document.querySelector('#stage').dataset.mode === 'talk');
  assert.equal(await steps(), 0);
  assert.equal(await page.locator('#log li').count(), 0);
});

test('changing one size leaves the ones Claude chose as they are', async () => {
  const { page } = bench;
  bench.answers = [[{ say: 'A hook.' }, { param: 'reach', value: 60, unit: 'mm', source: 'guess', label: 'Reach' }, { param: 'plate', value: 40, unit: 'mm', source: 'guess', label: 'Plate' },
    { feature: { id: 'arm', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'reach', h: 'plate' } } }]];
  await speak('Make me a hook for the wall.');
  await dimsAre('60 mm', '40 mm', '10 mm');
  await idle();
  await until(() => document.querySelector('#rough-tag').hidden);
  const ways = {
    'Claude is asked': async () => {
      bench.answers = [[{ say: 'Longer.' }, { param: 'reach', value: 80, unit: 'mm', source: 'said' }]];
      await speak('Make the hook a bit longer.');
    },
    'the size is said': () => speak('The reach is 80 mm.'),
    'the size is typed': async () => {
      await page.fill('#size-reach', '80 mm');
      await page.press('#size-reach', 'Enter');
    },
  };
  for (const [way, change] of Object.entries(ways)) {
    await change();
    await until(() => document.querySelector('#size-reach').value === '80 mm');
    await idle();
    assert.equal(await page.inputValue('#size-plate'), '40 mm', way);
    await dimsAre('80 mm', '40 mm', '10 mm');
    await page.click('#undo');
    await dimsAre('60 mm', '40 mm', '10 mm');
  }
});

test('"check it" has the design itself checked, with the model as the only picture', async () => {
  const { page } = bench;
  bench.answers = [[{ say: 'The plate was too thin, so I made it thicker.' }, { feature: { id: 'arm', type: 'extrude', depth: 14, shape: { kind: 'rect', w: 'reach', h: 'plate' } } }]];
  const before = bench.asked.length;
  await speak('Check it');
  await dimsAre('60 mm', '40 mm', '14 mm');
  await idle();
  await wait(500); // a judge would be asked right after it
  const asked = bench.asked.slice(before);
  assert.equal(asked.length, 1);
  assert.match(asked[0].prompt, /They asked you to check the design/);
  assert.match(asked[0].prompt, /---- PICTURES ----\n\n1\. MODEL: [^\n]*\n\n---- NOW ----/);
  assert.equal(asked[0].images, 1);
  assert.equal(bench.judged.length, 0);
  await page.click('#undo');
  await dimsAre('60 mm', '40 mm', '10 mm');
});

const count = (n) => until((want) => document.querySelectorAll('#steps li').length === want, n);
const hookIsChosen = async () => {
  await until(() => document.querySelector('#size-reach'));
  assert.equal(await from('reach'), 'chosen for you');
  assert.equal(await text('#guess-count'), '');
};
const nextIsFromWords = async () => {
  const before = bench.asked.length;
  bench.answers = [[{ say: 'Noted.' }]];
  await speak('The hook is for a coat.');
  await until(() => document.querySelector('#said').textContent === 'Noted.');
  await idle();
  assert.match(bench.asked[before].prompt, /---- MADE FROM WORDS ALONE ----/);
};

test('undoing "New part" brings a part back as made from words alone', async () => {
  await speak('New part');
  await count(0);
  await speak('Undo');
  await count(1);
  await hookIsChosen();
  await nextIsFromWords();
});

test('undoing the opening of a project does too, and a redo leaves the project as it was', async () => {
  const { page } = bench;
  const part = { name: 'Peg', params: { d: { value: 6, unit: 'mm', source: 'guess', label: 'Thickness' } }, features: [{ id: 'peg', type: 'cylinder', d: 'd', h: 9, at: [0, 0, 0], axis: 'Z' }] };
  const pegIsGuessed = async () => {
    await until(() => document.querySelector('#size-d'));
    assert.equal(await text('#guess-count'), '1 still a guess');
  };
  await page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await pegIsGuessed();
  await page.click('#undo');
  await hookIsChosen();
  await page.click('#redo');
  await pegIsGuessed();
  await speak('Undo');
  await hookIsChosen();
  await nextIsFromWords();
});

test('with the camera on, Claude is told about a real part again', async () => {
  const { page } = bench;
  await page.click('#stop-recording');
  await until(() => document.querySelector('#stage').dataset.mode === 'idle' && !document.querySelector('#start').disabled);
  expected();
  await page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  assert.equal(expected(), '1');
  bench.answers = [box];
  const before = bench.asked.length;
  await speak('It is a box.');
  await dimsAre('80 mm', '50 mm', '30 mm');
  assert.doesNotMatch(bench.asked[before].prompt, /MADE FROM WORDS ALONE/);
  assert.equal(await text('#guess-count'), '1 still a guess');
  await idle();
  await page.click('#stop-recording');
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  await page.click('#carry-on');
  await until(() => document.querySelector('#stage').dataset.mode !== 'idle');
  assert.equal(await mode(), 'live');
  assert.equal(expected(), '1');
  assert.equal(await steps(), 1);
  assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_/.test(e)), []);
});

test('a part made with the camera stays a real one when the mic alone goes on with it', async () => {
  const { page } = bench;
  await idle();
  await page.click('#stop-recording');
  await until(() => document.querySelector('#stage').dataset.mode === 'idle' && !document.querySelector('#talk').disabled);
  await page.click('#mic');
  await until(() => document.querySelector('#stage').dataset.mode === 'talk');
  assert.equal(expected(), '1');
});

test('a part made with the camera comes back as a real one, also after one made by talking', async () => {
  const { page } = bench;
  await idle();
  await page.click('#stop-recording');
  await until(() => document.querySelector('#stage').dataset.mode === 'idle' && !document.querySelector('#talk').disabled);
  await page.click('#talk');
  await until(() => document.querySelector('#stage').dataset.mode === 'talk');
  await count(0);
  bench.answers = [[{ say: 'A hook.' }, { param: 'reach', value: 60, unit: 'mm', source: 'guess', label: 'Reach' }, { feature: { id: 'arm', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 'reach', h: 40 } } }]];
  await speak('Make me a hook for the wall.');
  await until(() => document.querySelector('#size-reach'));
  await idle();
  await until(() => document.querySelector('#rough-tag').hidden);
  await hookIsChosen();
  await page.click('#undo');
  await count(0);
  await page.click('#undo');
  await until(() => document.querySelector('#size-wall'));
  assert.equal(await text('#guess-count'), '1 still a guess');
  await page.click('#redo');
  await count(0);
  await page.click('#redo');
  await hookIsChosen();
});
