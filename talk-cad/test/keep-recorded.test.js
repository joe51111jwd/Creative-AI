// After Stop the recorded part stays until its recording is saved, whatever else is opened or begun.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bench, dimsAre, gate, idle, openPage, speak, test, text, until } from './page.js';

openPage();
const HOME = process.env.TALK_CAD_RECORDINGS;
const folder = () => path.join(HOME, readdirSync(HOME).sort().at(-1));
const project = () => JSON.parse(readFileSync(path.join(folder(), 'project.json'), 'utf8'));
const box = (name, w) => ({ name, named: true, params: {}, features: [{ id: 'b', type: 'extrude', depth: 10, shape: { kind: 'rect', w, h: 20 } }] });
const block = [{ rename: 'Recorded block' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 60, h: 20 } } }];
const hole = { feature: { id: 'h', type: 'hole', axis: '-Z', at: [0, 0, 10], d: 5 } };
const said = (words) => until((want) => document.querySelector('#said').textContent === want, words)
  .catch(async () => assert.equal(await text('#said'), words));
const clearSaid = () => bench.page.evaluate(() => (document.querySelector('#said').textContent = ''));
const menuOpen = () => bench.page.locator('#save').evaluate((el) => el.open);
const openMenu = () => bench.page.locator('#save').evaluate((el) => (el.open = true));

const openFile = async () => {
  await openMenu();
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part: box('From a file', 44) })) });
};
const openEarlier = async () => {
  await openMenu();
  await bench.page.locator('#earlier').evaluate((el) => (el.open = true));
  await bench.page.locator('#earlier-list li button', { hasText: 'Earlier box' }).first().click();
};
const pressNew = () => bench.page.click('#new');
const type = async (words) => {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
};
const typeNew = () => type('new part');
const NEXT = ['new part, it is a round lid 40 mm wide', 'New part. This is a round lid 40 mm wide.', 'new part and make it 40 mm wide', 'new part, a round lid', 'start a new project', 'New project. This is a round lid 40 mm wide.'];
const typeMore = NEXT.map((words) => () => type(words));
const sent = (words) => bench.asked.concat(bench.quick).some((a) => a.prompt.includes(words));

async function allRefused(open, begin, height) {
  for (const [attempt, sentence] of [[openFile, open], [openEarlier, open], [pressNew, begin], ...[typeNew, ...typeMore].map((typed) => [typed, begin])]) {
    await clearSaid();
    await attempt();
    await said(sentence);
    assert.equal(await menuOpen(), false);
    assert.equal(await bench.page.locator('#part-name').inputValue(), 'Recorded block');
    await dimsAre('60 mm', '20 mm', height);
  }
}

test('while the model is finished, no other part takes the place of the recorded one', async () => {
  const { page } = bench;
  await page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part: box('Earlier box', 33) })) });
  await dimsAre('33 mm', '20 mm', '10 mm');
  await pressNew();
  await page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent === '0:01');
  bench.answers = [block];
  await speak('It is a small flat block.');
  await dimsAre('60 mm', '20 mm', '10 mm');
  await until(() => document.querySelector('#rough-tag').hidden);
  await idle();
  const answer = gate();
  bench.answers = [[{ wait: answer.opened }, hole]];
  await speak('there is a hole in the middle');
  await until(() => document.querySelector('#said').classList.contains('busy'));
  await page.evaluate(() => { // the CAD files wait for letGo(), so that the saving can be looked at too
    const send = Worker.prototype.postMessage;
    const held = [];
    window.letGo = () => {
      Worker.prototype.postMessage = send;
      held.forEach((go) => go());
    };
    Worker.prototype.postMessage = function (msg, ...rest) {
      if (msg.type !== 'export') return send.call(this, msg, ...rest);
      held.push(() => send.call(this, msg, ...rest));
    };
  });
  await page.click('#stop-recording');
  const still = 'The recording is still being finished. Press Stop again to end it now, then';
  await allRefused(`${still} open the other part.`, `${still} start the new part.`, '10 mm');
  bench.answers.push([{ feature: { ...block[1].feature, depth: 25 } }]); // for what is said before the new part, which is still about this one
  await type('The top edge feels too low. New part. It is a round lid 40 mm wide.');
  await said(`${still} start the new part.`);
  answer.open();
});

test('nor while its files are saved', async () => {
  await dimsAre('60 mm', '20 mm', '25 mm');
  await until(() => document.querySelector('#stop-recording')?.textContent === 'Saving the files');
  const still = 'The recording is still being saved. Wait a moment, then';
  await allRefused(`${still} open the other part.`, `${still} start the new part.`, '25 mm');
  await bench.page.evaluate(() => window.letGo());
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  await said('');
});

test('the recording holds the recorded part, with what was said last', () => {
  assert.equal(project().part.name, 'Recorded block');
  assert.deepEqual(project().part.features.map((f) => f.id), ['body', 'h']);
  assert.equal(project().part.features[0].depth, 25);
  assert.ok(sent('The top edge feels too low'));
  assert.ok(!sent('round lid') && !sent('40 mm wide'));
  assert.ok(!project().talk.some((t) => /new (part|project)|lid|40 mm/i.test(t.text)));
  assert.match(readFileSync(path.join(folder(), 'model.step'), 'utf8'), /ISO-10303/);
  assert.deepEqual(readdirSync(path.join(folder(), 'parts')), []);
});

test('once it is saved, all of them work again', async () => {
  await openFile();
  await dimsAre('44 mm', '20 mm', '10 mm');
  await openEarlier();
  await dimsAre('33 mm', '20 mm', '10 mm');
  for (const begin of [pressNew, typeNew]) {
    await begin();
    await until(() => !document.querySelector('#steps li'));
    await openFile();
    await dimsAre('44 mm', '20 mm', '10 mm');
  }
  await type(NEXT[0]); // with more after it, Claude gets the whole sentence, as ever
  for (const end = Date.now() + 9000; !sent(NEXT[0]) && Date.now() < end;) await bench.page.waitForTimeout(50);
  assert.ok(sent(NEXT[0]));
  assert.equal(project().part.name, 'Recorded block');
  assert.deepEqual(bench.errors, []);
});
