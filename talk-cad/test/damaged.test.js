// One damaged recording must not hide the others, and can still be opened.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { bench, openPage, test, text, until } from './page.js';

const HOME = process.env.TALK_CAD_RECORDINGS;
const [GOOD, EMPTY, MISSING, CUT] = ['20261201-101500', '20261202-111600', '20261203-121700-2', '20261204-131800'];
const event = `${JSON.stringify({ id: 1, t: 4000, type: 'heard', text: 'It is a stapler', via: 'voice' })}\n`;
for (const id of [GOOD, EMPTY, MISSING, CUT]) {
  mkdirSync(path.join(HOME, id));
  writeFileSync(path.join(HOME, id, 'events.ndjson'), event);
}
const good = { id: GOOD, started: '2026-12-01T10:15:00.000Z', name: 'Shelf bracket', seconds: 4, finished: true };
writeFileSync(path.join(HOME, GOOD, 'session.json'), JSON.stringify(good));
writeFileSync(path.join(HOME, EMPTY, 'session.json'), '');
writeFileSync(path.join(HOME, CUT, 'session.json'), '{ "id": "2026');

openPage();
const rec = (where, options) => fetch(new URL(`/rec/${where}`, bench.page.url()), options);

test('the list holds every recording, each with a date', async () => {
  const r = await rec('list');
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), [
    { id: CUT, started: new Date(2026, 11, 4, 13, 18, 0).toISOString() },
    { id: MISSING, started: new Date(2026, 11, 3, 12, 17, 0).toISOString() },
    { id: EMPTY, started: new Date(2026, 11, 2, 11, 16, 0).toISOString() },
    good,
  ]);
  await until(() => document.querySelectorAll('.sessions a').length === 4);
  assert.doesNotMatch(await text('.sessions'), /Invalid Date/);
});

test('a damaged recording is summed up from its events', async () => {
  for (const id of [EMPTY, MISSING, CUT]) {
    const r = await rec(`${id}/summary`);
    assert.equal(r.status, 200, id);
    const { seconds, events } = await r.json();
    assert.deepEqual([seconds, events], [4, { heard: 1 }], id);
  }
});

test('the review page opens a damaged recording', async () => {
  for (const id of [EMPTY, MISSING]) {
    await bench.page.goto(new URL(`/review.html?id=${id}`, bench.page.url()).href);
    await until(() => /It is a stapler/.test(document.querySelector('#story').textContent));
    assert.match(await text('#title'), /2026/);
  }
});

test('saving notes makes session.json whole again and leaves nothing else behind', async () => {
  const r = await rec(`${EMPTY}/notes`, { method: 'POST', body: JSON.stringify({ name: 'Stapler', notes: '' }) });
  assert.equal(r.status, 200);
  const kept = JSON.parse(readFileSync(path.join(HOME, EMPTY, 'session.json'), 'utf8'));
  assert.deepEqual(kept, { id: EMPTY, started: new Date(2026, 11, 2, 11, 16, 0).toISOString(), name: 'Stapler', notes: '' });
  assert.deepEqual(readdirSync(path.join(HOME, EMPTY)).sort(), ['SUMMARY.md', 'events.ndjson', 'session.json', 'summary.json']);
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_/.test(e)), []));
