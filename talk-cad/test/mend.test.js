// A design made from words alone is checked by itself when the kernel still warns of something.
import assert from 'node:assert/strict';
import { bench, dimsAre, gate, idle, openPage, speak, steps, test, text, until, wait } from './page.js';

openPage();

const block = (id, x, more) => ({ feature: { id, type: 'extrude', depth: 20, at: [x, 0, 0], shape: { kind: 'rect', w: 40, h: 20 }, ...more } });
const lone = [{ say: 'A block.' }, block('base', 0)];
const design = (x) => [{ say: 'Two pieces.' }, block('base', 0), block('slab', x, { group: 'slab' }), { wait: 800 }]; // the warning is in before it ends, so an overlap has its one repair first
const repaired = [{ say: 'I see nothing to mend.' }];
const checks = (from) => bench.asked.slice(from).filter((a) => /They asked you to check the design/.test(a.prompt));
const checked = async (from) => {
  for (let i = 0; i < 180 && !checks(from).length; i++) await wait(50);
  assert.equal(checks(from).length, 1);
};
const OVERLAP = /"slab" and the fixed body run through each other by about 10 mm/;

// Says what to make: a sketch, the full design with its second piece at `x`, and what comes after that.
async function make(x, ...after) {
  await bench.page.click('#new');
  await until(() => !document.querySelector('#steps li'));
  const from = bench.asked.length;
  bench.answers = [lone, design(x), ...after];
  await speak('Make me two blocks.');
  await until(() => document.querySelectorAll('#steps li').length === 2);
  return from;
}

test('a design without warnings is not checked', async () => {
  await bench.page.click('#talk');
  await until(() => document.querySelector('#mic').getAttribute('aria-pressed') === 'true');
  const from = await make(60);
  await idle();
  await wait(3000);
  assert.equal(bench.asked.length - from, 2);
});

test('pieces that run through each other are checked once, and what is mended stays', async () => {
  const from = await make(30, repaired, [{ say: 'I moved the slab away.' }, block('slab', 60, { group: 'slab' })]);
  await checked(from);
  assert.match(checks(from)[0].prompt, OVERLAP);
  await dimsAre('100 mm', '20 mm', '20 mm');
  await idle();
  await wait(3000);
  assert.equal(bench.asked.length - from, 4);
});

test('a check that leaves more warnings is taken back, and is not tried again', async () => {
  const from = await make(30, repaired, [{ say: 'One more.' }, block('post', -30, { group: 'post' })]);
  await checked(from);
  await until(() => /I kept the earlier model/.test(document.querySelector('#log').textContent));
  await idle();
  assert.equal(await steps(), 2);
  await wait(3000);
  assert.equal(checks(from).length, 1);
});

test('a sentence spoken during the check is answered first', async () => {
  const held = gate();
  const from = await make(30, repaired, [{ wait: held.opened }, { say: 'I moved the slab away.' }, block('slab', 60, { group: 'slab' })], [{ say: 'Named it.' }, { rename: 'Pair' }]);
  await checked(from);
  await speak('Call it a pair of blocks.');
  await until(() => /Named it/.test(document.querySelector('#log').textContent));
  assert.doesNotMatch(await text('#log'), /I moved the slab away/);
  held.open();
  await dimsAre('100 mm', '20 mm', '20 mm');
  await idle();
  await wait(1000);
  assert.equal(checks(from).length, 1);
  assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_/.test(e)), []);
});
