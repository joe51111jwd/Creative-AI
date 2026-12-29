// Whether the accuracy check keeps what its last comparison did, with made-up answers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FAULTS, JUDGED, KEPT, afterCheck } from '../scripts/take-back.mjs';
import { applyLine, emptyPart } from '../src/model.js';

function model(sheet, d, problems = []) {
  const part = emptyPart();
  if (d) assert.equal(applyLine(part, { feature: { id: 'a', type: 'cylinder', d, h: 10 } }).kind, 'feature');
  return { part, report: { problems }, sheet };
}
const seen = (side, sure = true) => ({ side, sure });
const photos = [{ data: 'old front', seen: seen('front') }, { data: 'front', seen: seen('front') }, { data: 'top', seen: seen('top', false) }, { data: 'left', seen: seen('left') }, { data: 'back', seen: seen('back') }];
const loose = { id: null, level: 'warning', text: 'the part is in 2 separate pieces that do not touch' };

async function decide(answer, given = {}) {
  const asked = [];
  const ask = async (request) => {
    asked.push(request);
    return answer;
  };
  return { result: await afterCheck({ before: model('old', 40), after: model('new', 60), photos, ask, ...given }), asked };
}

test('"before" brings the earlier part back, anything else keeps the new one', async () => {
  assert.equal((await decide('{"better":"before"}')).result, JUDGED);
  for (const answer of ['{"better":"after"}', '{"better":"same"}', '{"verdict":"before"}', 'before, I think']) assert.equal((await decide(answer)).result, KEPT, answer);
});

test('the judge gets one photo of each of three sides, and then the two models', async () => {
  const { asked } = await decide('{"better":"after"}');
  assert.equal(asked.length, 1);
  assert.deepEqual(asked[0].images, ['back', 'left', 'front', 'old', 'new']);
  assert.equal(asked[0].pictures[0], 'A photo of the real part, seen as the back.');
  assert.match(asked[0].pictures[3], /^BEFORE\. MODEL: /);
  assert.match(asked[0].pictures[4], /^AFTER\. MODEL: /);
  const unnamed = await decide('{"better":"after"}', { photos: [{ data: 'one' }] });
  assert.equal(unnamed.asked[0].pictures[0], 'A photo of the real part.');
});

test('a new part with more faults goes back without asking', async () => {
  const { result, asked } = await decide('{"better":"after"}', { after: model('new', 60, [loose]) });
  assert.deepEqual([result, asked.length], [FAULTS, 0]);
  const same = await decide('{"better":"after"}', { before: model('old', 40, [loose]), after: model('new', 60, [loose]) });
  assert.deepEqual([same.result, same.asked.length], [KEPT, 1]);
});

test('nothing is asked when nothing changed, or there is nothing to compare', async () => {
  for (const given of [{ after: model('new', 40) }, { photos: [] }, { before: model(null, 0), after: model('new', 60, [loose]) }]) {
    const { result, asked } = await decide('{"better":"before"}', given);
    assert.deepEqual([result, asked.length], [KEPT, 0]);
  }
});
