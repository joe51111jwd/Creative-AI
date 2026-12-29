// Practice on two invented sets, a box and a box with a lid, with a stand-in for Claude.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { findSets, practice } from '../scripts/practice.mjs';

const dir = mkdtempSync(path.join(tmpdir(), 'talk-cad-practice-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));

const outline = (top, bottom) => [[100, top], [500, top], [500, bottom], [100, bottom]];
function makeSet(folder, name, answer, pictures, kind = 'cut') {
  mkdirSync(path.join(folder, name, kind), { recursive: true });
  writeFileSync(path.join(folder, name, 'answer.json'), JSON.stringify(answer));
  for (const p of pictures) writeFileSync(path.join(folder, name, kind, `${p}.jpg`), `${name} ${kind} ${p}`);
}
const folder = path.join(dir, 'recordings');
const EIGHT = ['1', '2', '3', '4', '5', '6', '7', '10'];
const PLAIN = { outlines: { box: outline(300, 420) }, width_over_length: { box: 0.6 } };
makeSet(folder, 'plain', PLAIN, EIGHT);
makeSet(folder, 'plain', PLAIN, ['1'], 'whole');
makeSet(folder, 'lidded', {
  outlines: { box: outline(300, 420), lid: outline(260, 300) },
  parts: [{ label: 'a lid that turns', joint: 'hinge' }],
  requests: [{ task: 'fill', pictures: ['side'] }, { task: 'check', pictures: ['top', 'side'] }],
}, ['side', 'top'], 'whole');
mkdirSync(path.join(folder, 'a-recording', 'views'), { recursive: true });

const step = (id, depth) => ({ feature: { id, type: 'extrude', axis: '+Z', depth, shape: { kind: 'rect', w: 100, h: 60 } } });
const openSheet = async () => async () => 'SHEET';
const files = () => readdirSync(folder, { recursive: true }).sort().map((f) => [f, statSync(path.join(folder, f)).mtimeMs]);

// The first answer is a box of the right size, or `first`. The later ones change nothing.
function standIn(first = [step('box', 30)]) {
  const asked = [];
  const ask = async ({ prompt, images, effort }) => {
    const task = prompt.includes('The current model is only a sketch') ? 'fill' : prompt.includes('The CAD kernel could not build') ? 'repair' : prompt.includes('They asked whether the model matches') ? 'check' : 'look';
    asked.push({ task, prompt, effort, images: images.map((data) => (data === 'SHEET' ? data : Buffer.from(data, 'base64').toString())) });
    return (task === 'fill' ? first : [{ say: 'It matches.' }]).map((line) => JSON.stringify(line)).join('\n');
  };
  return { ask, asked };
}

test('both sets are found, run three times and scored, and nothing is written into them', async () => {
  const before = files();
  const out = path.join(dir, 'out');
  const { ask, asked } = standIn();
  const said = [];
  const rows = await practice({ folder, out, ask, openSheet, say: (line) => said.push(line) });

  assert.deepEqual(rows.map((r) => [r.case, r.run]), ['lidded', 'plain'].flatMap((name) => [1, 2, 3].map((run) => [name, run])));
  const [lidded, plain] = [rows[0].score, rows[3].score];
  assert.ok(plain > 98, `${plain}`);
  assert.ok(lidded > 20 && lidded < 65, `${lidded}`); // the box without its lid
  for (const row of rows) {
    assert.deepEqual(Object.keys(row), ['case', 'run', 'score', 'seconds']);
    assert.equal(row.score, row.case === 'plain' ? plain : lidded);
    assert.ok(row.seconds >= 0);
  }
  assert.deepEqual(JSON.parse(readFileSync(path.join(out, 'rows.json'), 'utf8')), rows);
  assert.deepEqual(readdirSync(out).sort(), ['lidded-1.json', 'lidded-2.json', 'lidded-3.json', 'plain-1.json', 'plain-2.json', 'plain-3.json', 'rows.json']);
  assert.equal(JSON.parse(readFileSync(path.join(out, 'plain-2.json'), 'utf8')).features[0].id, 'box');
  assert.deepEqual(files(), before, 'the sets are as they were');

  assert.equal(said.length, 1 + 6 + 2);
  assert.match(said[1], /^lidded run 1: [\d.]+ out of 100, fill [\d.]+ s, check [\d.]+ s, built in [\d.]+ s of processor time \([\d.]+ s on the clock\), missing: lid, a lid that turns$/);
  assert.match(said[4], /^plain run 1: .* fill .* look .* check .* missing: nothing$/);
  assert.equal(said[8], `plain: mean ${plain.toFixed(1)}, spread 0.0, runs 3`);

  const sent = (set, task) => asked.filter((a) => a.task === task && a.images.some((i) => i.startsWith(set)));
  const six = EIGHT.slice(0, 6).map((p) => `plain cut ${p}`);
  assert.equal(asked.length, 3 * 3 + 3 * 2);
  assert.deepEqual(sent('plain', 'fill').map((a) => a.images), Array(3).fill(six));
  assert.deepEqual(sent('plain', 'look')[0].images, ['SHEET', 'plain cut 7', 'plain cut 10']);
  assert.deepEqual(sent('plain', 'check')[0].images, ['SHEET', ...six]);
  assert.deepEqual(sent('lidded', 'check')[0].images, ['SHEET', 'lidded whole top', 'lidded whole side']);
  assert.ok(asked.every((a) => !a.prompt.includes('NEW words:')));
});

test('what could not be built gets one repair', async () => {
  const { ask, asked } = standIn([step('box', 30), step('bad', 'no_such_size')]);
  await practice({ folder, runs: 1, out: path.join(dir, 'repair'), ask, openSheet, say() {} });
  assert.deepEqual(asked.filter((a) => a.task === 'repair').map((a) => [a.images, a.effort]), Array(2).fill([[], 'medium']));
});

test('a second run at the same time is refused, and a lock left behind does not count', async () => {
  const out = path.join(dir, 'locked');
  const { ask, asked } = standIn();
  const go = () => practice({ folder, runs: 1, out, ask, openSheet, say() {} });
  const first = go();
  await assert.rejects(go(), /Another practice run is under way/);
  assert.equal((await first).length, 2);
  assert.equal(asked.length, 5, 'the refused run asked nothing');

  writeFileSync(path.join(out, 'lock'), String(spawnSync(process.execPath, ['--version']).pid));
  assert.equal((await go()).length, 2);
  assert.ok(!existsSync(path.join(out, 'lock')));
});

test('it stops and says so when Claude is missing, signed out or at its limit', async () => {
  const out = path.join(dir, 'stopped');
  const go = (ask) => practice({ folder, out, ask, openSheet, say() {} });
  const without = (status) => Object.assign(() => assert.fail('asked all the same'), { status: async () => status });
  await assert.rejects(go(without('missing')), /not installed/);
  await assert.rejects(go(without('signed_out')), /signed out/);

  const { ask } = standIn();
  let calls = 0;
  await assert.rejects(go(async (request) => {
    if (++calls > 11) throw Object.assign(new Error('resets at 5pm'), { code: 'usage_limit' });
    return ask(request);
  }), /^Error: Stopped with [1-5] of 6 runs finished: Claude is at its usage limit \(resets at 5pm\)$/);
  assert.ok(calls <= 15, `${calls}`); // no more than the four that were under way
  assert.ok(JSON.parse(readFileSync(path.join(out, 'rows.json'), 'utf8')).length < 6, 'the finished runs are kept');
  assert.ok(!existsSync(path.join(out, 'lock')));
});

test('a set that cannot be used and a place inside the recordings are refused at once', async () => {
  const { ask, asked } = standIn();
  await assert.rejects(practice({ folder, out: path.join(folder, 'plain', 'out'), ask, openSheet }), /only read/);
  const other = path.join(dir, 'other');
  makeSet(other, 'odd', { ...PLAIN, requests: [{ task: 'fill', pictures: ['back'] }] }, ['front']);
  assert.throws(() => findSets(other), /answer\.json of odd .*"back", which is not there/);
  assert.throws(() => findSets(path.join(folder, 'plain')), /No practice set/);
  assert.equal(asked.length, 0);
});
