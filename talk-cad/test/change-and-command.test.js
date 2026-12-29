// A change of a size and a command in one sentence: both happen, and Claude is not asked.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bench, dimsAre, idle, openPage, test, until, wait } from './page.js';

openPage();

const part = {
  name: 'Block',
  named: true,
  params: { thick: { value: 3, unit: 'mm', label: 'Wall thickness', source: 'said' } },
  features: [{ id: 'body', type: 'extrude', depth: 'thick', shape: { kind: 'rect', w: 60, h: 20 } }],
};
const wallIs = (mm) => dimsAre('60 mm', '20 mm', `${mm} mm`);
async function type(words) {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
}
// All in one go: a slow computer takes longer to type the next than the page waits before it sends words.
const typeTogether = (...all) => bench.page.evaluate((sentences) => {
  for (const words of sentences) {
    document.querySelector('#words').value = words;
    document.querySelector('#type').requestSubmit();
  }
}, all);
async function undone() {
  await type('undo');
  await wallIs(3);
}
// Until the answer is all in, "undo" cancels the words it is for instead of taking back the change before them.
async function answered() {
  await until(() => document.querySelector('#said').textContent === 'Nothing new.');
  await idle();
}
const labels = () => bench.page.locator('.dim').evaluateAll((all) => all.map((el) => (el.hidden ? null : Math.round(el.getBoundingClientRect().left))));
// Where the labels are once the view has stopped moving. They shift when it turns or zooms.
async function settled() {
  for (let last = null, now; ; last = now) {
    now = JSON.stringify(await labels());
    if (now === last) return now;
    await wait(300);
  }
}

test('a part with a wall size is opened', async () => {
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await wallIs(3);
});

for (const [words, what] of [['make the wall 4 mm and show me the back', 'turns'], ['make the wall 4 mm then zoom in', 'zooms']]) {
  test(`"${words}" changes the wall and ${what} the view`, async () => {
    await type('make the wall 4 mm');
    await wallIs(4);
    const alone = await settled();
    await undone();
    await type(words);
    await wallIs(4);
    assert.notEqual(await settled(), alone, 'the view stayed');
    await undone();
  });
}

test('"make the wall 4 mm and save it as an STL" saves the new wall', async () => {
  const saved = bench.page.waitForEvent('download');
  await type('make the wall 4 mm and save it as an STL');
  const file = await saved;
  assert.equal(file.suggestedFilename(), 'block.stl');
  const data = readFileSync(await file.path());
  const heights = [];
  for (let at = 84; at < data.length; at += 50) for (const corner of [12, 24, 36]) heights.push(data.readFloatLE(at + corner + 8));
  assert.ok(Math.abs(Math.max(...heights) - Math.min(...heights) - 4) < 1e-3);
  await wallIs(4);
  await undone();
  await wait(2700); // longer than the page waits before it sends words
  assert.equal(bench.asked.length, 0);
});

test('"no, 4 mm" corrects the size just changed, as one undo step', async () => {
  await type('make the wall 5 mm');
  await wallIs(5);
  await type('no, 4 mm');
  await wallIs(4);
  await until(() => document.querySelector('#said').textContent === 'Wall thickness is 4 mm.');
  await type('undo');
  await wallIs(5);
  await wait(2700); // longer than the page waits before it sends words
  assert.equal(bench.asked.length, 0);
  await type('no, 4 mm'); // after an undo it is about nothing known
  for (let i = 0; i < 90 && !bench.asked.length; i++) await wait(100);
  assert.match(bench.asked.at(-1)?.prompt ?? '', /NEW words:\nno, 4 mm\n/);
  await answered();
  await wallIs(5);
  await undone();
});

test('"a bit more" and "a little less" go on from the size just changed, one undo step each', async () => {
  const asked = bench.asked.length;
  await type('make the wall thicker');
  await wallIs(3.6);
  await type('a bit more');
  await wallIs(4);
  await until(() => document.querySelector('#said').textContent === 'Wall thickness is 4 mm.');
  await type('a little less');
  await wallIs(3.8);
  await type('undo');
  await wallIs(4);
  await type('undo');
  await wallIs(3.6);
  await undone();
  await wait(2700); // longer than the page waits before it sends words
  assert.equal(bench.asked.length, asked);
});

test('"put the length back to what it was" keeps the change made in between, as one undo step', async () => {
  const long = { ...part, params: { ...part.params, long: { value: 160, unit: 'mm', label: 'Overall length', source: 'said' } } };
  long.features = [{ ...part.features[0], shape: { kind: 'rect', w: 'long', h: 20 } }];
  const sizesAre = (length, wall) => dimsAre(`${length} mm`, '20 mm', `${wall} mm`);
  const open = (opened) => bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part: opened })) });
  const asked = bench.asked.length;
  await open(long);
  await sizesAre(160, 3);
  await type('make the length 170');
  await sizesAre(170, 3);
  await type('make the wall 4 mm');
  await sizesAre(170, 4);
  await type('put the length back to what it was');
  await sizesAre(160, 4);
  await until(() => document.querySelector('#said').textContent === 'Overall length is 160 mm.');
  await type('undo');
  await sizesAre(170, 4);
  await wait(2700); // longer than the page waits before it sends words
  assert.equal(bench.asked.length, asked);
  await open(part);
  await wallIs(3);
});

test('with another sentence between the two, the correction goes to Claude', async () => {
  await type('make the wall 5 mm');
  await wallIs(5);
  const asked = bench.asked.length;
  await typeTogether('the edges look nice and sharp', 'no, 4 mm');
  const correction = () => bench.asked.slice(asked).some((a) => /NEW words:\nno, 4 mm\n/.test(a.prompt));
  for (let i = 0; i < 90 && !correction(); i++) await wait(100);
  assert.ok(correction());
  await answered();
  await wallIs(5);
  await undone();
});

test('a condition, a question or second thoughts after the size go to Claude whole', async () => {
  for (const words of ['make the wall 4 mm but keep the back', 'increase the wall by 1 mm? Zoom in', 'make the wall 4 mm, never mind']) {
    const asked = bench.asked.length;
    await type(words);
    for (let i = 0; i < 90 && bench.asked.length === asked; i++) await wait(100);
    assert.ok(bench.asked.at(-1)?.prompt.split('NEW words:\n')[1]?.split('\n').includes(words), words);
    await answered();
    await wallIs(3);
  }
  assert.deepEqual(bench.errors, []);
});
