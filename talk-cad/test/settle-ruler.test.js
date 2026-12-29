// Settling in words a size that a ruler in a picture disagrees with.
import assert from 'node:assert/strict';
import { bench, openPage, size, test, text, until, wait } from './page.js';

openPage();

const param = (label, value, ruler) => ({ label, value, unit: 'mm', source: 'said', ...(ruler && { conflict: { value: ruler, unit: 'mm', source: 'ruler' } }) });
const said = (want) => until((t) => document.querySelector('#said').textContent === t, want).catch(async () => assert.equal(await text('#said'), want));
const notes = () => bench.page.locator('#sizes .conflict').count();
async function type(words) {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
}
async function open(width, depth) {
  const params = { width: param('Overall width', 60, width), depth: param('Overall depth', 40, depth), height: param('Height', 10) };
  const features = [{ id: 'block', type: 'extrude', depth: 'height', shape: { kind: 'rect', w: 'width', h: 'depth' } }];
  const part = { name: 'Block', named: true, params, features, joints: [], notes: [] };
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await until((n) => document.querySelectorAll('#sizes .conflict').length === n, [width, depth].filter(Boolean).length);
}

test('"use the ruler" and "keep mine" settle the one open size, and Undo takes each back', async () => {
  await open(62);
  const width = size('Overall width');
  const isOpen = async () => {
    await bench.page.locator('#sizes .conflict').waitFor();
    assert.equal(await width.inputValue(), '60 mm');
    assert.match(await text('#sizes .conflict'), /The ruler looked like 62 mm\./);
  };
  await isOpen();
  await type('Use the ruler');
  await said('Overall width is 62 mm.');
  assert.equal(await width.inputValue(), '62 mm');
  assert.equal(await notes(), 0);
  await type('undo');
  await isOpen();
  await type('keep mine');
  await said('Kept 60 mm for the overall width.');
  assert.equal(await width.inputValue(), '60 mm');
  assert.equal(await notes(), 0);
  await type('undo');
  await isOpen();
  await wait(2700); // longer than the page waits before it sends words
  assert.equal(bench.asked.length, 0);
});

test('with two open sizes a name is needed', async () => {
  await open(62, 43);
  await type('use the ruler');
  await said('Say for which size, as in "use the ruler for the overall width": overall width or overall depth.');
  assert.equal(await notes(), 2);
  assert.equal(await size('Overall width').inputValue(), '60 mm');
  assert.equal(await size('Overall depth').inputValue(), '40 mm');
  await type('use the ruler for the depth');
  await said('Overall depth is 43 mm.');
  assert.equal(await notes(), 1);
  await type('keep my width');
  await said('Kept 60 mm for the overall width.');
  assert.equal(await notes(), 0);
  await wait(2700);
  assert.equal(bench.asked.length, 0);
});
