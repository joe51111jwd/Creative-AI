// Pieces that run into each other, hang loose or float in the air are told between the sizes and the steps, in plain words, also while the list of steps is closed.
import assert from 'node:assert/strict';
import { bench, dimsAre, gate, idle, openPage, size, test, until, wait } from './page.js';

openPage();

const block = (id, at, more) => ({ id, type: 'extrude', at, depth: 20, shape: { kind: 'rect', w: 40, h: 20 }, ...more });
const base = block('base', [0, 0, 0]);
const roll = (x) => block('roll', [x, 0, 0], { group: 'paper_roll' });
const arm = (x) => [block('arm', [0, 60, 0], { group: 'arm' }), block('tip', [x, 60, 0], { group: 'arm' })];
const mm = (label, value) => ({ label, value, unit: 'mm', source: 'said' });
const params = { roll_x: mm('Roll place', 30), tip_x: mm('Tip place', 60) };
const type = async (label, value) => {
  await size(label).fill(value);
  await size(label).press('Enter');
};
const open = (...features) => bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part: { params, joints: [], notes: [], features } })) });
const told = async (...lines) => {
  const now = () => bench.page.evaluate(() => [...document.querySelectorAll('#faults li')].map((row) => row.textContent));
  await until((w) => JSON.stringify([...document.querySelectorAll('#faults li')].map((row) => row.textContent)) === w, JSON.stringify(lines)).catch(async () => assert.deepEqual(await now(), lines));
};
const heading = () => bench.page.locator('#steps-box summary').textContent();
const stepsOpen = (open) => bench.page.evaluate((want) => (document.querySelector('#steps-box').open = want), open);
const isClosed = async () => assert.equal(await bench.page.evaluate(() => document.querySelector('#steps-box').open), false);
const OVERLAP = 'The paper roll and the fixed body run into each other by about 10 mm.';
const LOOSE = '2 separate pieces of the arm do not touch each other.';

test('two pieces that overlap and one that hangs loose each get a line that shows while the steps are closed', async () => {
  await idle();
  await open(base, roll('roll_x'), ...arm('tip_x'));
  await told(OVERLAP, LOOSE);
  await isClosed();
  for (const line of [OVERLAP, LOOSE]) assert.equal(await bench.page.getByText(line).isVisible(), true);
  assert.equal(await heading(), 'Steps', 'only the problems of single steps count there');
});

test('a line stays in place while it stays the same, and goes when the fault is gone', async () => {
  await bench.page.evaluate(() => {
    window.line = document.querySelector('#faults li');
    window.moved = 0;
    new MutationObserver((changes) => (window.moved += changes.filter((c) => [...c.removedNodes].includes(window.line)).length)).observe(document.querySelector('#faults'), { childList: true });
  });
  await type('Tip place', '40'); // the tip now meets the arm
  await told(OVERLAP);
  assert.deepEqual(await bench.page.evaluate(() => [window.line.isConnected, window.moved]), [true, 0]);
  await type('Roll place', '60');
  await told();
  assert.equal(await bench.page.locator('#faults').evaluate((list) => list.offsetHeight), 0);
  await dimsAre('100 mm', '80 mm', '20 mm');
});

test('a hidden piece runs into nothing', async () => {
  await type('Roll place', '30');
  await told(OVERLAP);
  await stepsOpen(true);
  await bench.page.locator('#steps li[data-step="roll"]').getByRole('button', { name: 'Hide' }).click();
  await told();
  await stepsOpen(false);
});

const line = (text) => bench.page.locator('#faults').getByRole('button', { name: text, exact: true });
const kept = () => bench.page.evaluate(() => [localStorage.getItem('talk-cad'), localStorage.getItem('talk-cad-undo'), document.querySelector('#undo').disabled, document.querySelector('#redo')?.disabled]);
const litBy = async (press) => {
  const n = await bench.page.evaluate(() => window.lit.length);
  await press();
  await until((had) => window.lit.length > had, n);
  return bench.page.evaluate(() => window.lit.at(-1));
};

test('pressing a line lights up all steps of the pieces it names, and changes nothing', async () => {
  await bench.page.evaluate(() => {
    window.lit = [];
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (msg, ...rest) {
      if (msg.type === 'build') window.lit.push({ ghosts: msg.ghosts, features: msg.part.features });
      return post.call(this, msg, ...rest);
    };
  });
  const hole = { id: 'hole', type: 'hole', axis: '-Z', d: 4, at: [-10, 0, 20] };
  const lid = block('lid', [0, 0, 20], { depth: 5 });
  const spare = block('spare', [0, 0, 25], { off: true });
  const features = [base, hole, lid, spare, roll('roll_x'), ...arm('tip_x')];
  params.tip_x.value = 60;
  await open(...features);
  await told(OVERLAP, LOOSE);
  await idle();
  const before = await kept();
  assert.deepEqual(await litBy(() => line(OVERLAP).click()), { ghosts: ['base', 'lid', 'roll'], features });
  assert.deepEqual(await litBy(() => line(LOOSE).press('Enter')), { ghosts: ['arm', 'tip'], features });
  await told(OVERLAP, LOOSE);
  assert.deepEqual(await kept(), before);
});

test('a line keeps the focus when the unit changes, and still lights up its own pieces', async () => {
  await line(OVERLAP).focus();
  await bench.page.evaluate(() => document.querySelector('#units').click());
  const inches = OVERLAP.replace('10 mm', '0.394 in');
  await told(inches, LOOSE);
  assert.equal(await bench.page.evaluate(() => document.activeElement.textContent), inches);
  assert.deepEqual((await litBy(() => bench.page.keyboard.press('Enter'))).ghosts, ['base', 'lid', 'roll']);
  await bench.page.evaluate(() => document.querySelector('#units').click());
  await told(OVERLAP, LOOSE);
});

const fix = () => bench.page.locator('#fix');
const lone = [{ say: 'A block.' }, { feature: base }];
const slab = (x) => ({ feature: block('slab', [x, 0, 0], { group: 'slab' }) });
const nothing = [{ say: 'I see nothing to mend.' }];
const SLAB = 'The slab and the fixed body run into each other by about 10 mm.';
const checks = () => bench.asked.filter((a) => /They asked you to check the design/.test(a.prompt));

test('Fix it stands under the lines of a part made from words, and has one check mend it', async () => {
  await bench.page.click('#new');
  await until(() => !document.querySelector('#steps li'));
  assert.equal(await fix().isVisible(), false);
  bench.answers = [lone, [{ say: 'Two pieces.' }, { feature: base }, slab(30), { wait: 800 }], nothing, nothing]; // the last two are the repair and the check that come by themselves
  await bench.page.fill('#words', 'Make me two blocks.');
  await bench.page.press('#words', 'Enter');
  await told(SLAB);
  for (let i = 0; i < 180 && !checks().length; i++) await wait(50);
  assert.equal(checks().length, 1);
  await idle();
  await isClosed();
  assert.equal(await bench.page.getByText(SLAB).isVisible(), true);
  assert.equal(await bench.page.locator('#compare').isVisible(), false);
  const held = gate();
  bench.answers = [[{ wait: held.opened }, { say: 'I moved the slab away.' }, slab(60)]];
  await fix().click();
  await until(() => document.querySelector('#fix').disabled);
  held.open();
  await told();
  await until(() => document.querySelector('#fix').hidden);
  await idle();
  assert.equal(checks().length, 2);
  assert.match(checks()[1].prompt, /"slab" and the fixed body run through each other by about 10 mm/);
});

test('undo takes back what it mended, and the button returns', async () => {
  await bench.page.click('#undo');
  await told(SLAB);
  assert.equal(await fix().isVisible(), true);
  assert.equal(await fix().isEnabled(), true);
});

const say = async (words) => {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
};
// The request that these words lead to, and whether it is a check.
const askedBy = async (words, answer) => {
  await idle();
  const before = bench.asked.length;
  const checked = checks().length;
  bench.answers = [answer];
  await say(words);
  for (let i = 0; i < 100 && bench.asked.length === before; i++) await wait(50);
  await idle();
  return { prompt: bench.asked[before].prompt, checks: checks().length - checked };
};
const asSentence = async (words, answer = [{ say: 'Which one?' }]) => {
  const { prompt, checks: checked } = await askedBy(words, answer);
  assert.equal(checked, 0, words);
  assert.ok(prompt.includes(words), words);
  assert.match(prompt, /^NEW words/m);
};

test('typing "fix it" has one check mend it, as the button does', async () => {
  const { prompt, checks: checked } = await askedBy('fix it', [{ say: 'I moved the slab away.' }, slab(60)]);
  await told(0);
  assert.equal(checked, 1);
  assert.match(prompt, /"slab" and the fixed body run through each other by about 10 mm/);
  assert.match(prompt, /fix it/);
});

test('without a fault, with more words, after a question or after a click on a step, Claude gets the sentence', async () => {
  await asSentence('fix it');
  await bench.page.click('#undo');
  await told(1, SLAB);
  const { x, y, width, height } = await bench.page.locator('#view').boundingBox();
  await bench.page.mouse.click(x + width / 2, y + height / 2);
  await until(() => /^(base|slab)\b/i.test(document.querySelector('#said').textContent));
  await asSentence('fix this');
  await bench.page.mouse.click(x + 20, y + height - 20); // beside the model, so no step is meant any more
  await asSentence('fix the hole at 5 mm', [{ say: 'There is no hole.' }, { ask: 'Where is the hole?' }]);
  await asSentence('fix it');
  await told(1, SLAB);
});

test('the button keeps the focus while the lines change', async () => {
  await fix().focus();
  await bench.page.evaluate(() => document.querySelector('#units').click());
  await until(() => / in\.$/.test(document.querySelector('#faults li')?.textContent));
  assert.equal(await bench.page.evaluate(() => document.activeElement.id), 'fix');
});

test('it is not there while only recording', async () => {
  const only = (on) => bench.page.evaluate((want) => {
    const box = document.querySelector('#record input[type=checkbox]');
    if (box.checked !== want) box.click();
  }, on);
  await only(true);
  await until(() => document.querySelector('#fix').hidden);
  await only(false);
  await until(() => !document.querySelector('#fix').hidden);
});

const disc = (z) => ({ id: 'disc', type: 'cylinder', group: 'turn_table', at: [0, 0, z], d: 16, h: 5 });
const floats = (gap) => `The turn table floats in the air, ${gap} away from the fixed body.`;

test('a piece that floats in the air gets a line with the gap in the unit of the page, and Fix it', async () => {
  params.disc_z = mm('Disc height', 30);
  await open(base, disc('disc_z'));
  await told(floats('10 mm'));
  assert.equal(await fix().isVisible(), true);
  await bench.page.click('#units');
  await told(floats('0.394 in'));
  await bench.page.click('#units');
  await told(floats('10 mm'));
  await type('Disc height', '20'); // it now lies on the block
  await told();
  assert.equal(await fix().isVisible(), false);
});

test('what floats together is told in one line, and nothing is told while it is hidden', async () => {
  const cap = block('cap', [0, 0, 35], { group: 'cap' });
  await open(base, disc(30), cap);
  await told('The turn table and the cap float in the air together: the turn table is 10 mm away from the fixed body.');
  await open(base, disc(30));
  await told(floats('10 mm'));
  await stepsOpen(true);
  await bench.page.locator('#steps li[data-step="disc"]').getByRole('button', { name: 'Hide' }).click();
  await told();
  assert.equal(await fix().isVisible(), false);
  await stepsOpen(false);
});

test('a step that cannot be built is counted at the steps, and a fault beside it is not', async () => {
  await open(base, disc(30), block('peg', [0, 0, 20], { depth: 0 }));
  await told(floats('10 mm'));
  assert.equal(await heading(), 'Steps, 1 with a problem');
});

test('Fix it tells Claude which pieces float', async () => {
  await idle();
  await open(base, disc(30), block('cap', [0, 0, 35], { group: 'cap' }));
  await until(() => / float in the air together: /.test(document.querySelector('#faults li')?.textContent));
  const before = bench.asked.length;
  bench.answers = [[{ say: 'I put them on the block.' }, { feature: disc(20) }, { feature: block('cap', [0, 0, 25], { group: 'cap' }) }]];
  await fix().click();
  await told();
  await idle();
  assert.match(bench.asked[before].prompt, /"turn_table" and "cap" float in the air together, nothing holds them: "turn_table" is 10 mm away from the fixed body/);
});

test('the page logged no errors', () => assert.deepEqual(bench.errors, []));
