// A photo shown while talking does not end the listening: only the recording's own Stop does.
import assert from 'node:assert/strict';
import { bench, idle, openPage, speak, steps, test, until, wait } from './page.js';

openPage();

const PEG = [{ say: 'A peg.' }, { feature: { id: 'peg', type: 'cylinder', d: 6, h: 6, at: [0, 0, 0], axis: 'Z' } }];
const visible = (sel) => bench.page.locator(sel).isVisible();
const mode = (want) => until((m) => document.querySelector('#stage').dataset.mode === m, want);
const inStrip = (count) => until((n) => document.querySelectorAll('#views img').length === n, count);
const addPhoto = async () => {
  await bench.page.setInputFiles('#more', 'example/2.jpg');
  await mode('photo');
  await inStrip(1);
};
const removePhoto = async () => {
  await bench.page.locator('#views button').first().click();
  await mode('measure');
  await bench.page.click('#remove-picture');
};
async function stillListens() {
  assert.equal(await bench.page.getAttribute('#mic', 'aria-pressed'), 'true');
  assert.equal(await visible('#stop'), false);
  assert.equal(await visible('#stop-recording'), true);
}

test('a photo added while talking leaves the mic on, with one way to stop', async () => {
  await bench.page.click('#talk');
  await mode('talk');
  await until(() => document.querySelector('#mic').getAttribute('aria-pressed') === 'true');
  bench.looks = [PEG];
  await addPhoto();
  await stillListens();
  await until(() => document.querySelectorAll('#steps li').length === 1);
  await idle();
});

test('words that fail beside the photo are tried again by themselves', async () => {
  const words = 'Put a groove around it.';
  const times = () => bench.asked.filter((a) => a.prompt.includes(`NEW words:\n${words}`)).length;
  bench.answers = [new Error('gone'), [{ say: 'A groove.' }]];
  await speak(words);
  for (let i = 0; i < 180 && times() < 2; i++) await wait(50);
  assert.equal(times(), 2);
  await idle();
});

test('New part begins a new one and goes on listening, pressed or said, also while measuring', async () => {
  const { page } = bench;
  const ways = {
    pressed: () => page.click('#new'),
    measuring: async () => {
      await page.click('#freeze');
      await mode('measure');
      await page.click('#new');
    },
    said: () => speak('New part.'),
  };
  for (const [way, begin] of Object.entries(ways)) {
    if (way !== 'pressed') await addPhoto();
    await begin();
    await mode('talk');
    await inStrip(0);
    assert.equal(await steps(), 0, way);
    assert.equal(await visible('#measure'), false, way);
    await stillListens();
  }
});

test('without its only photo it goes back to talking, and the photo can come back', async () => {
  await addPhoto();
  await removePhoto();
  await mode('talk');
  await inStrip(0);
  await stillListens();
  await bench.page.click('#bring-back');
  await mode('photo');
  await inStrip(1);
  await stillListens();
});

test('Stop and save still ends it', async () => {
  await bench.page.click('#stop-recording');
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));
  await mode('idle');
  assert.equal(await bench.page.getAttribute('#mic', 'aria-pressed'), 'false');
  assert.equal(await visible('#talk'), true);
});

test('the page logged no errors but the one answer that failed', () => {
  const errors = bench.errors.filter((e) => !/fonts\.|ERR_/.test(e));
  assert.equal(errors.length, 1, errors.join('\n'));
  assert.match(errors[0], /status of 502/);
});
