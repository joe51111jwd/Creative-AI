// A spoken session made of a thing in eval-cases.mjs. No browser and no Claude.
import assert from 'node:assert/strict';
import test from 'node:test';
import { CASES } from '../scripts/eval-cases.mjs';
import { wordsOf } from '../scripts/play-again.mjs';
import { scoreOf, sentencesOf, sessionOf } from '../scripts/say-case.mjs';

test('every thing gives a session that can be played, its sentences 3 to 6 s apart', () => {
  for (const c of CASES) {
    const sentences = sentencesOf(c);
    const events = sessionOf(sentences);
    const words = wordsOf(events);
    const said = words.filter((w) => w.how === 'said');
    assert.deepEqual(said.map((w) => w.text), sentences, c.name);
    said.slice(1).forEach((w, i) => assert.ok(w.at - said[i].at >= 3000 && w.at - said[i].at <= 6000, c.name));
    assert.ok(words.every((w, i) => !i || w.at >= words[i - 1].at), `${c.name}: in the order of time`);
    assert.ok(events.at(-1).t > said.at(-1).at, c.name);
  }
});

test('the true thing scores full marks, also with its lid left open, and an empty model none', async () => {
  const { truth } = CASES.find((c) => c.name === 'hinged-box');
  const open = { ...truth, joints: truth.joints.map((j) => ({ ...j, now: 80 })) };
  assert.ok((await scoreOf(truth, open)).shape > 0.99);
  assert.equal((await scoreOf(truth, { ...truth, features: [], joints: [] })).shape, 0);
});
