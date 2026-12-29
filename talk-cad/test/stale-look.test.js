// The page waits a moment before it asks for something by itself. What it was going to ask for may be done by then.
import assert from 'node:assert/strict';
import { bench, gate, idle, openPage, speak, steadyCamera, test, until, wait } from './page.js';

openPage(`(${steadyCamera})();
  // A CAD engine that takes window.slow ms longer over everything.
  window.Worker = class extends Worker {
    postMessage(...given) { setTimeout(() => super.postMessage(...given), window.slow ?? 0); }
  };
  // While window.busy is set, the timers with which the page looks again what to ask for (RETRY) run out but are not heard, as on a busy computer.
  const [set, clear, held] = [window.setTimeout.bind(window), window.clearTimeout.bind(window), new Map()];
  window.setTimeout = (run, ms, ...rest) => {
    const id = set(() => (window.busy && ms === 200 ? held.set(id, run) : run(...rest)), ms);
    return id;
  };
  window.clearTimeout = (id) => (held.delete(id), clear(id));
  window.rested = () => {
    window.busy = false;
    for (const [id, run] of [...held]) if (held.delete(id)) run();
  };`);

const block = (id, x, w = 40) => ({ feature: { id, type: 'extrude', depth: 20, at: [x, 0, 0], shape: { kind: 'rect', w, h: 20 } } });
const isFill = (a) => /The current model is only a sketch/.test(a.prompt);
const names = () => bench.page.locator('#steps li').evaluateAll((all) => all.map((li) => li.dataset.step).sort());
async function comes(what) {
  for (const end = Date.now() + 9000; !what() && Date.now() < end; ) await wait(20);
  assert.ok(what(), String(what));
}

// A sentence overtakes the full version of a sketch, which then lands while that sentence is still thought through.
async function fillLandsDuringWords(answersToFill) {
  const from = bench.asked.length;
  const asked = () => bench.asked.slice(from);
  const [fill, first, again] = [gate(), gate(), gate()];
  bench.answers = [[{ say: 'A block.' }, block('base', 0)]];
  bench.looks = [];
  bench[answersToFill].push([{ wait: fill.opened }, { say: 'All of it.' }, block('base', 0, 50), block('arm', 45)]);
  bench.answers.push([{ say: 'Glad you like it.' }], [{ wait: first.opened }], [{ wait: again.opened }, { say: 'A longer arm.' }, block('arm', 55, 60)]);
  await speak('Two blocks in a row.');
  await comes(() => asked().some(isFill));
  await speak('That looks nice.');
  await until(() => document.querySelector('#said').textContent === 'Glad you like it.');
  await wait(500); // that answer is over, and the page looks again and again whether the sketch can be filled in
  await speak('The arm is longer.');
  await comes(() => asked().length === 4);
  await wait(3300); // longer than from one look to the next, or that alone would hold a second one back
  await bench.page.evaluate(() => Object.assign(window, { slow: 1500, busy: true })); // so the sentence goes out again during the rebuild
  fill.open();
  await comes(() => asked().length > 4);
  await bench.page.evaluate(() => ((window.slow = 0), window.rested()));
  await wait(4000); // longer than it waits before it asks by itself, and than the rebuild, which such a request would wait for
  const since = asked().slice(4);
  again.open();
  first.open();
  await until(() => document.querySelector('#said').textContent === 'A longer arm.');
  await idle();
  assert.equal(since.length, 1, 'only the sentence is asked again');
  assert.match(since[0].prompt, /NEW words:\nThe arm is longer/);
  assert.ok(since[0].prompt.includes('"arm"'), 'about the full version');
  assert.equal(asked().filter(isFill).length, 1, 'the sketch is filled in once');
  assert.deepEqual(await names(), ['arm', 'base']);
}

test('a part made from words is not designed a second time beside the words', async () => {
  await bench.page.click('#talk');
  await until(() => document.querySelector('#mic').getAttribute('aria-pressed') === 'true');
  await fillLandsDuringWords('answers');
});

test('nor is a real part studied again when no new side was shown', async () => {
  await bench.page.click('#stop-recording');
  await until(() => document.querySelector('#stage').dataset.mode === 'idle' && !document.querySelector('#start').disabled);
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await until(() => !document.querySelector('#steps li') && document.querySelector('#views img'));
  await fillLandsDuringWords('looks');
  assert.deepEqual(bench.errors, []);
});
