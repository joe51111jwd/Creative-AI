// A question about a known size is answered by the page itself.
import assert from 'node:assert/strict';
import { bench, idle, openPage, size, test, text, until, wait } from './page.js';

openPage();

const said = (want) => until((t) => document.querySelector('#said').textContent === t, want).catch(async () => assert.equal(await text('#said'), want));
async function type(words) {
  await bench.page.fill('#words', words);
  await bench.page.press('#words', 'Enter');
}
const block = { id: 'block', type: 'extrude', depth: 'wall', shape: { kind: 'rect', w: 60, h: 40 } };

test('the answer appears in the unit of the page, with no request, change or undo step', async () => {
  const param = (label, value, unit, source) => ({ label, value, unit, source });
  const params = { wall: param('Wall thickness', 3, 'mm', 'guess'), slot: param('Slot width', 25.4, 'mm', 'said'), ribs: param('Rib count', 5, '', 'said'), peg: param('Peg height', 8, 'mm', 'ruler') };
  const part = { name: 'Block', named: true, params, features: [block], joints: [], notes: [] };
  await bench.page.setInputFiles('#open', { name: 'part.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ part })) });
  await size('Wall thickness').waitFor();
  const undo = () => bench.page.locator('#undo').evaluate((b) => b.outerHTML);
  const before = await undo();
  await type('How thick is the wall?');
  await said('The wall thickness is 3 mm, still a guess.');
  await type('how many ribs are there');
  await said('The rib count is 5.');
  await type('how high is the peg');
  await said('The peg height is 8 mm, read from the ruler.');
  await type('show it in inches');
  await type('how wide is the slot');
  await said('The slot width is 1 in.');
  await wait(2700); // longer than the page waits before it sends words
  assert.equal(bench.asked.length, 0);
  assert.equal(await undo(), before);
  assert.equal(await size('Slot width').inputValue(), '1 in');
});

test('a size of a part made from words alone was chosen', async () => {
  await type('show it in millimetres');
  await type('new part');
  bench.answers = [[{ say: 'A plate.' }, { param: 'wall', value: 4, source: 'guess', label: 'Wall thickness' }, { feature: block }]];
  await type('Design a flat plate.');
  await until(() => document.querySelector('#said').textContent === 'A plate.');
  await idle();
  await type('what is the wall thickness');
  await said('The wall thickness is 4 mm, chosen for you.');
});
