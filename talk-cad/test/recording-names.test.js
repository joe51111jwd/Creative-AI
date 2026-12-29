// The lists of recordings say which part each one is of, and always when it was made.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { bench, openPage, test, text, until } from './page.js';

const HOME = process.env.TALK_CAD_RECORDINGS;
const [BUILT, TYPED, NEITHER] = ['20261203-101500', '20261202-111600', '20261201-121700'];
const project = { part: { name: 'Stapler', features: [{ id: 'body' }] } };
const add = (id, session, more) => {
  mkdirSync(path.join(HOME, id));
  writeFileSync(path.join(HOME, id, 'session.json'), JSON.stringify({ id, started: `2026-12-0${id[7]}T12:00:00.000Z`, ...session }));
  if (more) writeFileSync(path.join(HOME, id, 'project.json'), JSON.stringify(more));
};
add(BUILT, {}, project);
add(TYPED, { name: 'Red stapler', seconds: 65, finished: true }, project);
add(NEITHER, { seconds: 5, finished: true });

openPage();

test('the start screen shows the typed name, else that of the part, each with the date', async () => {
  await until(() => document.querySelectorAll('.sessions a').length === 3);
  const rows = await bench.page.evaluate(() => [...document.querySelectorAll('.sessions a')].map((a) => ['b', 'small', '.what + span'].map((s) => a.querySelector(s)?.textContent ?? null)));
  const [built, typed, neither] = rows;
  assert.deepEqual([built[0], built[2]], ['Stapler', 'cut off']);
  assert.match(built[1], /Dec 3/);
  assert.deepEqual([typed[0], typed[2]], ['Red stapler', '1:05']);
  assert.match(typed[1], /Dec 2/);
  assert.match(neither[0], /Dec 1/);
  assert.deepEqual(neither.slice(1), [null, '0:05']);
});

test('so does the review page, and the name of the part stays out of the person’s own', async () => {
  const names = { [BUILT]: 'Stapler', [TYPED]: 'Red stapler', [NEITHER]: '' };
  const kept = readFileSync(path.join(HOME, BUILT, 'session.json'), 'utf8');
  for (const [id, name] of Object.entries(names)) {
    await bench.page.goto(new URL(`/review.html?id=${id}`, bench.page.url()).href);
    await until(() => document.querySelector('#facts').textContent);
    const date = await bench.page.evaluate((s) => new Date(s).toLocaleString(), `2026-12-0${id[7]}T12:00:00.000Z`);
    assert.equal(await text('#title'), name ? `${name} ${date}` : date);
    assert.equal(await bench.page.evaluate(() => document.querySelector('#which').selectedOptions[0].text), name ? `${name} · ${date}` : date);
    assert.equal(await bench.page.inputValue('#name'), name === 'Stapler' ? '' : name);
    assert.equal(/cut off early/.test(await text('#facts')), id === BUILT);
  }
  assert.equal(readFileSync(path.join(HOME, BUILT, 'session.json'), 'utf8'), kept);
});
