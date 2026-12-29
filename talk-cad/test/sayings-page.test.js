// The list of what you can say: by button, typed and spoken, for each kind of part, and at phone width.
import assert from 'node:assert/strict';
import { bench, dimsAre, idle, openPage, size, speak, test, text, until } from './page.js';

openPage();

const CASE = [
  { say: 'A box with a lid.' },
  { feature: { id: 'body', type: 'extrude', depth: 30, shape: { kind: 'rect', w: 60, h: 40 } } },
  { feature: { id: 'cover', type: 'extrude', group: 'lid', at: [0, 0, 30], depth: 4, shape: { kind: 'rect', w: 60, h: 40 } } },
  { joint: { id: 'lid_hinge', group: 'lid', type: 'hinge', axis: '-X', at: [0, 20, 30], min: 0, max: 100, now: 0 } },
];
const list = () => bench.page.locator('#sayings ul'); // at phone width the section around it has no height
const opens = () => list().waitFor({ state: 'visible' });
const closes = () => list().waitFor({ state: 'hidden' });
const type = async (words) => {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
};

test('the button opens the list, and Escape, a press outside and a second press close it', async () => {
  const { page } = bench;
  await dimsAre('60 mm', '40 mm', '35 mm');
  for (const close of [() => page.keyboard.press('Escape'), () => page.click('#part-name'), () => page.click('#what-to-say')]) {
    await page.click('#what-to-say');
    await opens();
    await until(() => /make the overall width 70 mm/.test(document.querySelector('#sayings').textContent)); // once the example has played
    assert.match(await text('#sayings'), /make the overall width 70 mm[\s\S]*show it in inches[\s\S]*show me the back[\s\S]*new part/);
    assert.doesNotMatch(await text('#sayings'), /Start with|undo|open it|pull it|take it apart|light o|never mind|mark that|stop listening/);
    assert.equal(await page.getAttribute('#what-to-say', 'aria-expanded'), 'true');
    await close();
    await closes();
  }
});

test('typing "show it in inches" changes the size boxes, asks Claude nothing and leaves the example alone', async () => {
  const width = (want) => until((w) => document.querySelector('#size-width')?.value === w, want);
  await width('60 mm');
  await type('show it in inches');
  await width('2.362 in');
  await closes();
  await type('use mm');
  await width('60 mm');
  await type('inches please');
  await width('2.362 in');
  await type('I want millimetres');
  await width('60 mm');
  await bench.page.waitForTimeout(500);
  assert.equal(bench.asked.length, 0);
  assert.equal(await bench.page.locator('#sample-tag').isVisible(), true);
});

test('typing "mute" says how to turn the mic on, and leaves the example alone', async () => {
  await type('mute');
  await until(() => document.querySelector('#said').textContent === 'The mic is off. Press Mic to turn it on again.');
  await bench.page.waitForTimeout(300); // a request would go out after 100 ms
  assert.equal(bench.asked.length, 0);
  assert.equal(await bench.page.locator('#sample-tag').isVisible(), true);
});

test('looking at the example leaves it on screen, and describing a part replaces it', async () => {
  const { page } = bench;
  const stays = async (words) => {
    await page.waitForTimeout(300); // a request would go out after 100 ms
    assert.equal(await page.locator('#sample-tag').isVisible(), true, words);
    assert.equal(bench.asked.length, 0, words);
  };
  for (const words of ['show me the back', 'zoom in', 'show me the inside', 'show me the front and zoom out']) {
    await type(words);
    await stays(words);
    await dimsAre('60 mm', '40 mm', '35 mm');
  }
  assert.equal(await page.getAttribute('#inside', 'aria-pressed'), 'true');
  await type('close the cut');
  await stays('close the cut');
  assert.equal(await page.getAttribute('#inside', 'aria-pressed'), 'false');
  await type('use inches');
  await stays('use inches');
  assert.equal(await text('#units'), 'in');
  await type('use millimeters');
  await stays('use millimeters');
  await dimsAre('60 mm', '40 mm', '35 mm');

  bench.answers = [[{ say: 'A box.' }], [{ say: 'A box.' }]];
  await type('it is a box 40 mm wide');
  await page.locator('#sample-tag').waitFor({ state: 'hidden' });
  await until(() => document.querySelectorAll('#steps li').length === 0);

  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await dimsAre('60 mm', '40 mm', '35 mm');
  await type('show me the back and it is a box 40 mm wide');
  await page.locator('#sample-tag').waitFor({ state: 'hidden' });
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await dimsAre('60 mm', '40 mm', '35 mm');
  bench.asked.length = 0;
});

test('a change of size is made to the example on the spot, and any other words start a new part', async () => {
  const { page } = bench;
  const wall = (want) => until((w) => document.querySelector('#size-wall')?.value === w, want);
  const said = (want) => until((w) => document.querySelector('#said').textContent === w, want);
  await type('make it 80 mm wide');
  await said('Overall width is 80 mm.');
  await dimsAre('80 mm', '40 mm', '35 mm');
  await type('make the wall 3 mm');
  await said('Wall thickness is 3 mm.');
  await wall('3 mm');
  await type('make it twice as big');
  await said('Everything is twice as big.');
  await dimsAre('160 mm', '80 mm', '70 mm');
  await page.waitForTimeout(300); // a request would go out after 100 ms
  assert.equal(await page.locator('#sample-tag').isVisible(), true);
  await page.click('#undo');
  await dimsAre('80 mm', '40 mm', '35 mm');
  await wall('3 mm');
  await page.click('#undo');
  await wall('4 mm');
  await page.click('#undo');
  await dimsAre('60 mm', '40 mm', '35 mm');
  assert.equal(await page.locator('#undo').isDisabled(), true);
  assert.equal(await page.locator('#sample-tag').isVisible(), true);
  assert.equal(bench.asked.length, 0);

  bench.answers = [[{ say: 'A hook.' }]];
  await type('A hook for a 25 mm rail');
  await page.locator('#sample-tag').waitFor({ state: 'hidden' });
  await said('A hook.');
  assert.equal(bench.asked.length, 1);
  assert.equal(await page.locator('#steps li').count(), 0);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await dimsAre('60 mm', '40 mm', '35 mm');
  bench.asked.length = 0;
});

test('"check it" asks Claude only about a model of their own, and leaves the example alone', async () => {
  const { page } = bench;
  const nothing = async () => {
    await until(() => document.querySelector('#said').textContent === 'There is no model to check yet. Say what you want made, or show a part.');
    await page.waitForTimeout(500); // a request would go out after 100 ms
    assert.equal(bench.asked.length, 0);
  };
  await type('check it');
  await nothing();
  assert.equal(await page.locator('#sample-tag').isVisible(), true);
  await dimsAre('60 mm', '40 mm', '35 mm');
  await type('new part');
  await page.locator('#sample-tag').waitFor({ state: 'hidden' });
  await until(() => !document.querySelector('#said').textContent.startsWith('There is no model'));
  await type('check it');
  await nothing();

  bench.answers = [CASE.slice(0, 2)];
  await type('it is a box 60 mm wide');
  await until(() => document.querySelectorAll('#steps li').length === 1);
  await idle();
  const checks = () => bench.asked.filter((a) => /They asked you to check the design/.test(a.prompt)).length;
  assert.equal(checks(), 0);
  await type('check it');
  for (let i = 0; i < 100 && !checks(); i++) await page.waitForTimeout(50);
  await idle();
  await page.waitForTimeout(500);
  assert.equal(checks(), 1);

  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await dimsAre('60 mm', '40 mm', '35 mm');
  bench.asked.length = 0;
});

test('letters, threads and resizing all of it are listed only with a model of their own, and each resizing example changes the size at once', async () => {
  const { page } = bench;
  const NEW = /All of it|Letters and threads|bit bigger|keep the proportions|raised letters|screw lid/;
  const look = async () => {
    await type('help');
    await opens();
    return text('#sayings');
  };
  const length = (want) => until((w) => document.querySelector('#size-length')?.value === w, want);
  assert.doesNotMatch(await look(), NEW);
  await type('new part');
  await page.locator('#sample-tag').waitFor({ state: 'hidden' });
  const empty = await look();
  assert.doesNotMatch(empty, NEW);
  assert.match(empty, /^\s*Start with/);
  assert.doesNotMatch(empty, /make the wall|undo|show me the|zoom/);
  const hints = await page.locator('#hints button').allTextContents();
  assert.equal(hints.length, 4);
  for (const words of hints.slice(0, 3)) assert.ok(empty.includes(words), words);

  bench.answers = [[
    { param: 'length', value: 100, unit: 'mm', source: 'said', label: 'Overall length' },
    { feature: { id: 'body', type: 'extrude', depth: 30, shape: { kind: 'rect', w: 'length', h: 40 } } },
  ]];
  await type('it is a block 100 mm long');
  await length('100 mm');
  await idle();
  const asked = bench.asked.length;
  assert.match(await look(), /All of it[\s\S]*make it a bit bigger[\s\S]*make it 200 mm long and keep the proportions[\s\S]*Letters and threads[\s\S]*put JAMES 24 on the front in raised letters[\s\S]*give it a screw lid/);
  await type('make it a bit bigger');
  await length('110 mm');
  await type('make it 200 mm long and keep the proportions');
  await length('200 mm');
  assert.doesNotMatch(await look(), /keep the proportions/); // it is that long now
  await type('show it in inches');
  assert.match(await look(), /make it 8 inches long and keep the proportions/);
  await type('make it 8 inches long and keep the proportions');
  await length('8 in');
  assert.equal(bench.asked.length, asked);

  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await dimsAre('60 mm', '40 mm', '35 mm');
  bench.asked.length = 0;
});

test('undo, redo, hide and show work on the example and leave it on screen', async () => {
  const { page } = bench;
  const does = async (words, said) => {
    await type(words);
    await until((w) => document.querySelector('#said').textContent.startsWith(w), said);
    assert.equal(await page.locator('#sample-tag').isVisible(), true, words);
  };
  const widen = async () => {
    await size('Overall width').fill('80');
    await size('Overall width').press('Enter');
    await dimsAre('80 mm', '40 mm', '35 mm');
  };
  await does('undo', 'Nothing to undo.');
  await widen();
  await does('undo', 'Overall width is back to 60 mm.');
  await dimsAre('60 mm', '40 mm', '35 mm');
  await does('redo', 'Overall width is back to 80 mm.');
  await dimsAre('80 mm', '40 mm', '35 mm');
  await does('hide the back hole', 'The back hole is hidden.');
  await does('show everything', 'Everything is back.');
  await does('hide the back hole and zoom in', 'The back hole is hidden.');
  await does('undo everything', 'Took back the last 4 changes.');
  await dimsAre('60 mm', '40 mm', '35 mm');
  await does('never mind', '');
  await page.waitForTimeout(300); // a request would go out after 100 ms
  assert.equal(await page.locator('#sample-tag').isVisible(), true);
  assert.equal(bench.asked.length, 0);

  bench.answers = [[{ say: 'A box.' }]];
  await type('undo and it is a box 40 mm wide');
  await page.locator('#sample-tag').waitFor({ state: 'hidden' });
  await until(() => document.querySelectorAll('#steps li').length === 0);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await dimsAre('60 mm', '40 mm', '35 mm');
  bench.asked.length = 0;
});

test('the open list follows an undo, a redo, a confirmed guess and the making of a film', async () => {
  const { page } = bench;
  const listed = (words, on) => until(([w, want]) => !document.querySelector('#sayings').hidden && document.querySelector('#sayings').textContent.includes(`\u201c${w}\u201d`) === want, [words, on]);
  await type('make it 80 mm wide');
  await dimsAre('80 mm', '40 mm', '35 mm');
  await type('help');
  await listed('redo', false);
  await page.press('#undo', 'Enter'); // a press with the mouse would close the list
  await listed('redo', true);
  await page.press('#redo', 'Enter');
  await listed('redo', false);

  const params = { length: { label: 'Overall length', value: 100, unit: 'mm', source: 'guess' } };
  const block = { id: 'body', type: 'extrude', depth: 30, shape: { kind: 'rect', w: 'length', h: 40 } };
  const part = { name: 'Box', named: true, params, features: [block, CASE[2].feature], joints: [CASE[3].joint], notes: [] };
  await page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await size('Overall length').waitFor();
  await idle();
  await type('help');
  await listed('all the sizes are right', true);
  await page.getByLabel("That's right: Overall length", { exact: true }).press('Enter');
  await listed('all the sizes are right', false);

  await listed('save a film of it moving', true);
  const whileMade = await page.evaluate(() => {
    document.querySelector('[data-save=film]').click();
    return document.querySelector('#sayings').textContent;
  });
  assert.doesNotMatch(whileMade, /save a film/);
  await listed('save a film of it moving', true);

  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await dimsAre('60 mm', '40 mm', '35 mm');
  bench.asked.length = 0;
});

test('typing "help" opens it and leaves the example alone, and "help me make a phone stand" goes to Claude', async () => {
  const { page } = bench;
  await type('help');
  await opens();
  await page.waitForTimeout(500); // a request would go out after 100 ms
  assert.equal(bench.asked.length, 0);
  assert.equal(await page.locator('#sample-tag').isVisible(), true);

  bench.answers = [[{ say: 'A phone stand.' }]];
  await type('help me make a phone stand');
  await closes();
  await page.locator('#sample-tag').waitFor({ state: 'hidden' });
  await page.waitForTimeout(500);
  await idle();
  assert.equal(bench.asked.length, 1);
  assert.match(bench.asked[0].prompt, /help me make a phone stand/);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await dimsAre('60 mm', '40 mm', '35 mm');
  bench.asked.length = 0;
});

test('typing the question opens it, asks Claude nothing and leaves the example alone', async () => {
  for (const words of ['How does this work?', 'What now?']) {
    await type(words);
    await opens();
    await bench.page.keyboard.press('Escape');
    await closes();
  }
  await type('What can I say?');
  await opens();
  await bench.page.waitForTimeout(500); // a request would go out after 100 ms
  assert.equal(bench.asked.length, 0);
  assert.equal(await bench.page.locator('#sample-tag').isVisible(), true);
});

test('the open list gets the light when the camera goes on', async () => {
  const { page } = bench;
  bench.answers = [CASE];
  assert.equal(await list().isVisible(), true);
  await page.press('#start', 'Enter'); // a press with the mouse would close the list
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await opens();
  assert.match(await text('#sayings'), /light on/);
});

test('a part with a hinge has the line on opening, and a recording has its own', async () => {
  await speak('It is a box with a hinged lid.');
  await until(() => !document.querySelector('#joints').hidden && !document.querySelector('#apart').hidden);
  await idle();
  await speak('what can you do');
  await opens();
  assert.match(await text('#sayings'), /open it halfway[\s\S]*take it apart[\s\S]*mark that/);
  for (const words of ['the lid only opens 90 degrees', 'the lid opens the wrong way', 'move the body 5 mm to the left', 'remove the lid']) assert.ok((await text('#sayings')).includes(words), words);
  for (const words of ['how do I use this', 'what do I do now']) {
    await speak('zoom in');
    await closes();
    await speak(words);
    await opens();
  }
  await bench.page.waitForTimeout(500); // a request would go out after 100 ms
  assert.ok(!bench.asked.some((a) => /what can (you do|i say)|how do i use this|what do i do now/i.test(a.prompt.split('NEW words:\n')[1]?.split('\n\n')[0] ?? '')));
});

test('the open list follows the playing', async () => {
  const { page } = bench;
  assert.match(await text('#sayings'), /show me how it works[\s\S]*save the project/);
  assert.doesNotMatch(await text('#sayings'), /slower/);
  await page.press('#play', 'Enter'); // a press with the mouse would close the list
  await until(() => /slower/.test(document.querySelector('#sayings').textContent));
  assert.doesNotMatch(await text('#sayings'), /show me how it works/);
  await page.press('#play', 'Enter');
  await until(() => !/slower/.test(document.querySelector('#sayings').textContent));
});

test('"stop listening" is listed only while the mic is on', async () => {
  const { page } = bench;
  assert.match(await text('#sayings'), /stop listening/);
  await page.press('#mic', 'Enter');
  await until(() => document.querySelector('#mic').textContent === 'Mic off' && !/stop listening/.test(document.querySelector('#sayings').textContent));
  await page.press('#mic', 'Enter');
  await until(() => document.querySelector('#mic').textContent === 'Mic on' && /stop listening/.test(document.querySelector('#sayings').textContent));
  await opens();
});

test('"mute the mic" turns it off and says how to turn it on, and a mute button goes to Claude', async () => {
  const { page } = bench;
  await until(() => !/^(0:00)?$/.test(document.querySelector('.clock')?.textContent ?? '')); // from then on the page knows that the recording has a microphone
  const before = bench.asked.length + bench.quick.length;
  await speak('mute the mic');
  await until(() => document.querySelector('#mic').textContent === 'Mic off');
  assert.equal(await text('#said'), 'The mic is off, but your voice is still being recorded. Press Mic to turn it on again.');
  await page.waitForTimeout(500); // a request would go out after 100 ms
  assert.equal(bench.asked.length + bench.quick.length, before);

  await page.click('#mic');
  await until(() => document.querySelector('#mic').textContent === 'Mic on' && !document.querySelector('#said').textContent.startsWith('The mic is off'));
  bench.answers = [[{ say: 'A mute button.' }]];
  await speak('Mute button on the left side');
  await until(() => document.querySelector('#said').textContent === 'A mute button.');
  await idle();
  assert.equal(await text('#mic'), 'Mic on');
  assert.match(bench.asked.at(-1).prompt, /Mute button on the left side/);
  await speak('what can you do');
  await opens();
});

test('it leaves the camera and the model in sight, and the next sentence closes it', async () => {
  const boxes = () => bench.page.evaluate(() => Object.fromEntries(['#sayings ul', '#stage', '#model'].map((q) => {
    const { left, right, top, bottom } = document.querySelector(q).getBoundingClientRect();
    return [q, { left, right, top, bottom }];
  })));
  const apart = (a, b) => a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1;
  const wide = await boxes();
  assert.ok(apart(wide['#sayings ul'], wide['#stage']) && apart(wide['#sayings ul'], wide['#model']), JSON.stringify(wide));
  await speak('zoom in');
  await closes();
  await bench.page.setViewportSize({ width: 390, height: 844 });
  await speak('show me the commands');
  await opens();
  const phone = await boxes();
  const box = phone['#sayings ul'];
  assert.ok(box.left >= 0 && box.right <= 390 && box.top >= 0 && box.bottom <= 844 && box.bottom - box.top > 100, JSON.stringify(box));
  assert.ok(apart(box, phone['#stage']), JSON.stringify(phone));
  await speak('zoom out');
  await closes();
});

test('after "mute", typing "unmute" turns the mic on again and asks Claude nothing', async () => {
  const { page } = bench;
  const pressed = (want) => until((w) => document.querySelector('#mic').getAttribute('aria-pressed') === w, want);
  const before = bench.asked.length + bench.quick.length;
  await type('mute');
  await pressed('false');
  await type('unmute');
  await pressed('true');
  await type('unmute');
  await until(() => document.querySelector('#said').textContent === 'The mic is on already.');
  await page.waitForTimeout(500); // a request would go out after 100 ms
  assert.equal(bench.asked.length + bench.quick.length, before);
});

test('typing "turn on the mic" on the start screen begins to listen, and with a step called "mic" it goes to Claude', async () => {
  const { page } = bench;
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  const before = bench.asked.length;
  await type('turn on the mic');
  await until(() => document.querySelector('#mic').getAttribute('aria-pressed') === 'true' && document.querySelector('#stage').dataset.mode === 'talk');
  await page.waitForTimeout(500); // a request would go out after 100 ms
  assert.equal(bench.asked.length, before);

  bench.answers = [[{ say: 'A mic.' }, { feature: { id: 'mic', type: 'extrude', depth: 30, shape: { kind: 'circle', d: 20 } } }], [{ say: 'It has no switch.' }]];
  await type('a round mic, 20 mm wide');
  await until(() => document.querySelectorAll('#steps li').length === 1);
  await idle();
  await type('turn on the mic');
  await until(() => document.querySelector('#said').textContent === 'It has no switch.');
  assert.match(bench.asked.at(-1).prompt, /turn on the mic/);
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
