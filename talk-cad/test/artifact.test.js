// The paths that only run inside Claude's viewer, against a stand-in for its
// runtime that follows the documented calls.
import assert from 'node:assert/strict';
import { EXAMPLE } from '../src/example.js';
import { bench, dimsAre, idle, openPage, steps, test, until } from './page.js';

openPage(() => {
  const seen = (window.seen = { samples: [], saved: [], startedInClick: null });
  const on = {};
  window.dictate = (t) => {
    on.partial({ text: t.slice(0, 8) });
    on.final({ text: t });
  };
  window.replies = [];
  window.refusal = null; // what every request fails with, while there is one
  const sample = async (prompt, o) => {
    seen.samples.push({ prompt, blobs: (o.images ?? []).map((b) => b.type), effort: o.effort, cache: o.cache });
    const quick = prompt.startsWith('You are the quick hand'); // it goes out beside the words, and the reply is for those
    if (window.refusal) throw window.refusal;
    const reply = (!quick && window.replies.shift()) || [{ say: 'Nothing new.' }];
    let out = '';
    for (const line of reply) {
      const delta = `${JSON.stringify(line)}\n`;
      out += delta;
      await new Promise((ok) => setTimeout(ok, 20));
      o.onText({ text: out, delta });
    }
    return { text: out, truncated: false };
  };
  sample.limits = async () => ({ maxPromptBytes: 262144, images: { maxCount: 4 } });
  const parts = {
    sample,
    dictation: {
      start: async () => {
        seen.startedInClick = navigator.userActivation.isActive;
        on.state({ state: 'listening' });
      },
      stop: async () => on.state({ state: 'idle', reason: 'stopped' }),
      onPartial: (f) => (on.partial = f),
      onFinal: (f) => (on.final = f),
      onState: (f) => (on.state = f),
    },
    downloads: { save: async ({ filename, data }) => seen.saved.push([filename, data.size, (await data.text()).slice(0, 12)]) },
  };
  window.claude = { use: async (name) => (await new Promise((ok) => setTimeout(ok, 150)), parts[name] ?? null) };
});

const say = (words, ...replies) => bench.page.evaluate(([w, r]) => (window.replies.push(...r), window.dictate(w)), [words, replies]);
const seen = () => bench.page.evaluate(() => window.seen);

test('dictated words and camera pictures reach Claude, and the answer builds the part', async () => {
  await dimsAre('60 mm', '40 mm', '35 mm');
  await bench.page.click('#start');
  await until(() => document.querySelector('#mic').getAttribute('aria-pressed') === 'true');
  assert.equal((await seen()).startedInClick, true);
  await say(EXAMPLE[0].said, EXAMPLE[0].lines);
  await dimsAre('60 mm', '40 mm', '45 mm');
  const [first] = (await seen()).samples;
  assert.match(first.prompt, /NEW words:\nOkay, this is a bracket/);
  assert.ok(first.blobs.length >= 1 && first.blobs.length <= 4 && first.blobs.every((t) => t === 'image/jpeg'));
  assert.deepEqual([first.effort, first.cache], ['low', false]);
});

test('files go out through the viewer', async () => {
  await idle();
  await bench.page.locator('#save').evaluate((d) => (d.open = true));
  await bench.page.click('[data-save=step]');
  await until(() => /Saved/.test(document.querySelector('#save-result').textContent));
  const [[name, size, head]] = (await seen()).saved;
  assert.equal(name, 'shelf-bracket.step');
  assert.ok(size > 5000);
  assert.equal(head, 'ISO-10303-21');
  await bench.page.keyboard.press('Escape');
});

test('declining Claude is explained and nothing is lost', async () => {
  await bench.page.evaluate(() => (window.refusal = { code: 'not_granted', message: '' }));
  await say('there is a slot in the side as well');
  // A look the page began by itself may be refused first, and the words then take that message away until they are refused too.
  await until(() => window.seen.samples.some(({ prompt }) => !prompt.startsWith('You are the quick hand') && /NEW words:\nthere is a slot/i.test(prompt))
    && /not allowed for this page/.test(document.querySelector('#problem span').textContent));
  assert.equal(await steps(), 1);
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
