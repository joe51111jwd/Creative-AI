// A check compares the model with every side that was shown, not only with the newest pictures.
import assert from 'node:assert/strict';
import { bench, idle, openPage, speak, steadyCamera, test, until, wait } from './page.js';

openPage(steadyCamera);

const SHOWN = ['bottom', 'inside', null, null, null, null, ...Array(6).fill('front')];
const captions = (request) => request.prompt.split('---- PICTURES ----')[1].split('---- NOW ----')[0].trim().split('\n');

test('a check holds the front, bottom and inside after six more pictures of the front', async () => {
  const { page } = bench;
  const files = await page.evaluate((n) => Array.from({ length: n }, (_, k) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 480 });
    const g = canvas.getContext('2d');
    for (let i = 0; i < 48; i++) {
      g.fillStyle = Math.sin((k + 1) * 78.233 + i * 12.9898) * 43758.5453 % 1 > 0 ? '#fff' : '#000';
      g.fillRect((i % 8) * 80, Math.floor(i / 8) * 80, 80, 80);
    }
    return canvas.toDataURL('image/jpeg').split(',')[1];
  }), SHOWN.length);
  const says = (from, to, ...more) => [{ say: 'I see it.' }, { seen: SHOWN.slice(from, to).flatMap((side, i) => (side ? [{ picture: i + 1, side, open: side === 'inside', pieces: [], sure: true }] : [])) }, ...more];
  // Six photos fit in the first look, and five once there is a model to go with them.
  bench.looks = [says(0, 6, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 77, h: 20 } } }), says(6, 11), says(11, 12)];
  await page.setInputFiles('#photo', files.map((data, i) => ({ name: `${i}.jpg`, mimeType: 'image/jpeg', buffer: Buffer.from(data, 'base64') })));
  for (let i = 0; i < 300 && bench.asked.length < 3; i++) await wait(50);
  await idle();
  assert.equal(bench.asked.length, 3, `all photos are studied: ${JSON.stringify(bench.asked.map(captions))}`);

  await page.click('#compare');
  for (let i = 0; i < 100 && bench.asked.length < 4; i++) await wait(50);
  const check = bench.asked[3];
  assert.match(check.prompt, /whether the model matches the real part/);
  const list = captions(check);
  assert.equal(check.images, 6);
  for (const side of ['front, closed', 'bottom, closed', 'inside, open']) assert.equal(list.filter((l) => l.includes(`seen as the ${side}.`)).length, 1, list.join('\n'));
  assert.equal(list.filter((l) => /seen a little earlier/.test(l)).length, 2, list.join('\n'));
  assert.deepEqual(bench.errors, []);
});

test('sides known only from pictures sent with sentences count too, until a picture is removed', async () => {
  const { page } = bench;
  const strip = () => page.evaluate(() => document.querySelectorAll('#views img').length);
  const together = () => bench.asked.find((a) => a.prompt.includes('whether the model matches') && captions(a).filter((l) => l.includes('Another side')).length >= 4 && !captions(a).some((l) => l.includes('The camera right now')));
  await page.reload();
  await page.click('#new');
  bench.asked.length = 0;
  bench.looks = [];
  bench.answers = [[{ say: 'A block.' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 77, h: 20 } } }]];
  await page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await until(() => document.querySelector('#views img'));
  await speak('It is a plain block');
  await until(() => document.querySelectorAll('#steps li').length === 1);
  await idle();
  // The camera looks for sides to keep only while the page is visible, and a sentence gets its picture all the same.
  const name = async (picture, side, keeps) => {
    const before = await strip();
    await page.evaluate(([n, hidden]) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
      window.side = n;
    }, [picture, !keeps]);
    if (keeps) await until((n) => document.querySelectorAll('#views img').length > n, before);
    else await wait(600); // until the video shows it
    const from = bench.asked.length;
    bench.answers = [[{ say: 'Noted.' }, { seen: [{ picture: 1, side, open: false, pieces: ['body'], sure: true }] }]];
    await speak(`it has corner number ${picture}`);
    for (let i = 0; i < 160 && bench.asked.length === from; i++) await wait(50);
    await idle();
    if (!keeps) assert.equal(await strip(), before, `the ${side} is not kept`);
  };
  await name(5, 'front', true);
  await name(6, 'left', true);
  await name(7, 'back', false);
  assert.ok(!together(), 'too few are known');
  await name(8, 'bottom', false);
  for (let i = 0; i < 200 && !together(); i++) await wait(50);
  assert.ok(together(), `one goes out: ${JSON.stringify(bench.asked.map(captions))}`);
  const list = captions(together());
  for (const side of ['front', 'left', 'back', 'bottom']) assert.equal(list.filter((l) => l.includes(`seen as the ${side}, closed`)).length, 1, list.join('\n'));
  await idle();

  await page.locator('#views button').nth((await strip()) - 1).click(); // the left, kept last
  await page.click('#remove-picture');
  const from = bench.asked.length;
  await page.click('#compare');
  for (let i = 0; i < 100 && bench.asked.length === from; i++) await wait(50);
  const later = captions(bench.asked[from]);
  assert.ok(!later.some((l) => l.includes('seen as the left')), later.join('\n'));
  assert.ok(later.some((l) => l.includes('seen as the back')), later.join('\n'));
  assert.ok(bench.asked[from].images <= 6);
  assert.deepEqual(bench.errors.filter((e) => !/fonts\./.test(e)), []);
});
