// A step the CAD engine never finishes, or that takes it down: the worker is
// real, but from that step on nothing more is heard from it. After a step that is
// only slow, the rest is heard a second later.
import assert from 'node:assert/strict';
import { bench, dimsAre, idle, openPage, size, speak, steadyCamera, steps, test, text, until, wait } from './page.js';

const hardSteps = () => {
  localStorage.setItem('talk-cad-build-limit', 3000);
  window.workers = 0;
  window.calls = []; // what the workers were asked, and how each ended
  const hard = (id, peg) => id === 'crash' || (id === 'endless' && [6, 8].includes(peg)); // 7 is no trouble
  window.Worker = class extends Worker {
    constructor(...args) {
      super(...args);
      window.workers++;
      this.addEventListener('message', ({ data }) => data.type === 'reply' && window.calls.push(`${data.out?.stopped ? 'stopped' : 'answered'} ${this.types[data.id]}`));
      let held = null;
      this.addEventListener('message', (e) => {
        if (this.gone || held) {
          held?.push(e.data);
          return e.stopImmediatePropagation();
        }
        if (e.data.type === 'step' && e.data.id?.startsWith('slow')) {
          held = [];
          setTimeout(() => {
            const late = held;
            held = null;
            for (const data of late) this.dispatchEvent(new MessageEvent('message', { data })); // the next slow step holds the rest again
          }, 1000);
        }
        if (e.data.type !== 'step' || !hard(e.data.id, this.peg)) return;
        this.gone = true;
        if (e.data.id === 'crash') setTimeout(() => this.dispatchEvent(new ErrorEvent('error', { message: 'out of memory' })));
      });
    }
    postMessage(msg, ...rest) {
      (this.types ??= {})[msg.id] = msg.type;
      window.calls.push(msg.type);
      if (msg.type === 'check') {
        if (['held', 'overtaken'].includes(window.checks)) {
          (window.held ??= []).push(() => super.postMessage(msg, ...rest));
          return window.onCheck?.();
        }
        if (window.checks === 'endless') {
          this.gone = true;
          window.checks = null;
        }
      } else {
        this.peg = msg.part.params.peg?.value;
        if (window.checks === 'overtaken' && window.held?.length) { // the check has only just begun when this comes, however fast it is
          window.checks = null;
          window.held.splice(0).forEach((go) => go());
        }
      }
      super.postMessage(msg, ...rest);
    }
  };
};
// With one side to see the page never compares by itself, which would take an answer meant for words and may start a worker.
openPage(`(${steadyCamera})(); (${hardSteps})();`);

const peg = (id, d, x) => ({ feature: { id, type: 'cylinder', d, h: 12, at: [x, 0, 0] } });
const says = (id) => bench.page.locator('#steps li', { hasText: id }).locator('em').allTextContents();
const workers = () => bench.page.evaluate(() => window.workers);
const repairs = () => bench.asked.filter((a) => /could not build/.test(a.prompt));
const LATE = 'took too long to build, so it was left out';

test('the rest of the part shows, and the step says why it is missing', async () => {
  await dimsAre('60 mm', '40 mm', '35 mm');
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  bench.answers = [[
    { say: 'A plate with pegs.' }, { param: 'peg', value: 6, source: 'guess', label: 'Peg width' },
    { feature: { id: 'plate', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 50, h: 20 } } },
    peg('endless', 'peg', 0), peg('after', 8, 21),
  ]];
  await speak('It is a plate with two pegs.');
  await until((t) => [...document.querySelectorAll('#steps em')].some((e) => e.textContent === t), LATE);
  await dimsAre('50 mm', '20 mm', '12 mm'); // 12 is the peg that comes after
  assert.deepEqual([await steps(), await says('endless'), await says('after')], [3, [LATE], []]);
  assert.equal(await workers(), 2);
  assert.equal(await text('#engine'), '');
});

test('the next sentence reaches Claude, and the step is not tried again', async () => {
  await idle();
  bench.answers = [[{ say: 'Longer.' }, { feature: { id: 'plate', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 70, h: 20 } } }]];
  await speak('the plate is a good bit longer than that');
  await dimsAre('70 mm', '20 mm', '12 mm');
  await idle();
  assert.match(bench.asked.map((a) => a.prompt).join(), /NEW words:\nthe plate is a good bit longer/);
  assert.deepEqual(await says('endless'), [LATE]);
  assert.equal(await workers(), 2);
});

test('undo works, and so does saving', async () => {
  await speak('Undo that.');
  await dimsAre('50 mm', '20 mm', '12 mm');
  await bench.page.locator('#save').evaluate((d) => (d.open = true));
  await bench.page.click('[data-save=stl]');
  await until(() => /^Saved/.test(document.querySelector('#save-result').textContent));
  await bench.page.keyboard.press('Escape');
  assert.equal(await workers(), 3); // one more, for the file
});

test('it is tried again once one of its sizes changes', async () => {
  await size('Peg width').fill('7');
  await size('Peg width').press('Enter');
  await until(() => !document.querySelector('#steps em'));
  assert.equal(await workers(), 3);
});

test('a size of their own that a step never finishes with is said, and Undo takes it back', async () => {
  await idle();
  await size('Peg width').fill('8');
  await size('Peg width').press('Enter');
  await until(() => /^The endless cannot be built with that size\. Undo takes it back\.$/.test(document.querySelector('#said').textContent));
  assert.deepEqual(await says('endless'), [LATE]);
  await bench.page.click('#undo');
  await until(() => !document.querySelector('#steps em'));
  assert.equal(await workers(), 4);
});

test('a step that crashes the engine is left out too, and Claude is told', async () => {
  await idle();
  const from = repairs().length;
  bench.answers = [[{ say: 'One more peg.' }, peg('crash', 5, -21)], [{ remove: 'crash' }]];
  await speak('there is another peg on the other end');
  await until(() => /One more peg/.test(document.querySelector('#said').textContent));
  await idle();
  assert.equal(repairs().length, from + 1);
  assert.match(repairs().at(-1).prompt, /error in "crash": stopped the CAD engine, so it was left out/);
  assert.equal(await steps(), 3);
  assert.equal(await workers(), 5);
  await dimsAre('50 mm', '20 mm', '12 mm');
});

test('steps that together pass the limit all stay, as each is within it', async () => {
  await idle();
  bench.answers = [[{ say: 'Five thin pegs.' }, peg('slow1', 3, -20), peg('slow2', 3, -14), peg('slow3', 3, -8), peg('slow4', 3, 10), peg('slow5', 4, 26)]];
  await speak('there are five thin pegs on it as well');
  await dimsAre('53 mm', '20 mm', '12 mm'); // the last peg stands out 3
  assert.deepEqual([await steps(), await bench.page.locator('#steps em').allTextContents()], [8, []]);
  assert.equal(await workers(), 5);
});

const POKES = '"blade" sticks out through the wall of "case"';

test('a part that sticks out shows first, its warning follows, and the next request has it', async () => {
  await idle();
  await bench.page.evaluate(() => (window.checks = 'held'));
  bench.answers = [[
    { say: 'A case with a blade.' }, { param: 'case_h', value: 20, source: 'guess', label: 'Case height' },
    { feature: { id: 'case', type: 'extrude', at: [0, 20, 0], depth: 'case_h', shape: { kind: 'rect', w: 30, h: 20 }, hollow: { t: 2, open: ['-Z'] } } },
    { feature: { id: 'blade', type: 'cylinder', d: 6, h: 35, at: [0, 20, 0] } },
  ]];
  await speak('there is a hollow case on the side with a blade in it');
  await dimsAre('53 mm', '40 mm', '35 mm');
  assert.deepEqual(await says('blade'), []);
  await wait(700); // the view has come to rest
  const place = () => bench.page.evaluate(() => [...document.querySelectorAll('.dim')].map((d) => d.style.transform));
  const before = await place();
  await bench.page.evaluate(() => {
    window.checks = null;
    window.held.splice(0).forEach((go) => go());
  });
  await until((t) => [...document.querySelectorAll('#steps em')].some((e) => e.textContent === t), POKES);
  assert.deepEqual(await place(), before);
  await idle();
  const from = bench.asked.length;
  await speak('the outside of it is painted blue');
  for (let i = 0; i < 100 && bench.asked.length === from; i++) await wait(50);
  assert.ok(bench.asked[from].prompt.includes(`warning in "blade": ${POKES}`));
  assert.equal(await workers(), 5);
});

test('a check that never ends only loses its warnings, also when a change waits behind it', async () => {
  await idle();
  const tall = async (mm) => {
    await size('Case height').fill(mm);
    await size('Case height').press('Enter');
  };
  const quiet = async () => assert.deepEqual([await steps(), await bench.page.locator('#steps em').allTextContents(), await bench.page.locator('#problem span').textContent()], [10, [], '']);
  const hang = () => bench.page.evaluate(() => (window.checks = 'endless'));
  await hang();
  await tall('22');
  await until(() => window.workers === 6);
  await until(() => document.querySelector('#engine').textContent === '');
  await quiet();
  await hang();
  await tall('24');
  await until(() => window.checks === null);
  await tall('45');
  await dimsAre('53 mm', '40 mm', '45 mm');
  assert.equal(await workers(), 7);
  await quiet();
  await tall('20');
  await until((t) => [...document.querySelectorAll('#steps em')].some((e) => e.textContent === t), POKES);
  assert.equal(await workers(), 7);
});

test('a change that comes during a long check is built before that check could have ended', async () => {
  await idle();
  const pins = Array.from({ length: 12 }, (_, i) => ({ feature: { id: `pin${i}`, type: 'cylinder', d: 1, h: 35, at: [i - 5.5, 26, 0] } }));
  bench.answers = [[{ say: 'A row of pins.' }, ...pins]];
  await speak('there is a row of twelve thin pins in the case');
  const warned = () => until(() => [...document.querySelectorAll('#steps em')].filter((e) => /sticks out through/.test(e.textContent)).length === 13);
  await warned();
  await idle();
  await size('Case height').fill('22');
  await size('Case height').evaluate((input) => {
    window.calls = [];
    window.checks = 'overtaken';
    window.onCheck = () => {
      window.onCheck = null;
      setTimeout(() => {
        input.value = '24';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      });
    };
  });
  await size('Case height').press('Enter');
  await until(() => window.calls.includes('answered check'));
  assert.deepEqual(await bench.page.evaluate(() => window.calls), [
    'build', 'answered build', 'check', 'build', 'stopped check', 'answered build', 'check', 'answered check',
  ]);
  await warned();
  assert.equal(await size('Case height').inputValue(), '24 mm');
  assert.equal(await workers(), 7);
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []));
