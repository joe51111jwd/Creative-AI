// Practice on two invented sets, a box and a box with a lid, with a stand-in for Claude.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { findSets, practice } from '../scripts/practice.mjs';
import { addRound, checkRounds, lock } from '../scripts/practice-rounds.mjs';

const dir = mkdtempSync(path.join(tmpdir(), 'talk-cad-practice-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));
const LOCK = path.join(dir, 'practice.lock');
process.env.TALK_CAD_PRACTICE_LOCK = LOCK; // never the real one, which a practice may hold right now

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
makeSet(folder, 'plain', { ...PLAIN, pictures: [{ file: 'whole/1.jpg', box: [0.1, 0.2, 0.3, 0.4] }] }, EIGHT, 'whole');
makeSet(folder, 'lidded', {
  outlines: { box: outline(300, 420), lid: outline(260, 300) },
  parts: [{ label: 'a lid that turns', joint: 'hinge' }],
  requests: [{ task: 'fill', pictures: ['side'] }, { task: 'check', pictures: ['top', 'side'] }],
}, ['side', 'top'], 'whole');
mkdirSync(path.join(folder, 'a-recording', 'views'), { recursive: true });

const step = (id, depth) => ({ feature: { id, type: 'extrude', axis: '+Z', depth, shape: { kind: 'rect', w: 100, h: 60 } } });
const base64 = (text) => Buffer.from(text).toString('base64');
const openSheet = async () => Object.assign(async () => 'SHEET', { ready: async (data, box) => base64(`${Buffer.from(data, 'base64')} ready${box ? ` ${box}` : ''}`) });
const files = () => readdirSync(folder, { recursive: true }).filter((f) => f !== 'practice-rounds.jsonl').sort().map((f) => [f, statSync(path.join(folder, f)).mtimeMs]);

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
  const rows = await practice({ label: 'as it is', folder, out, ask, openSheet, say: (line) => said.push(line) });

  assert.deepEqual(rows.map((r) => [r.case, r.run]), ['lidded', 'plain'].flatMap((name) => [1, 2, 3].map((run) => [name, run])));
  const [lidded, plain] = [rows[0].score, rows[3].score];
  assert.ok(plain > 98, `${plain}`);
  assert.ok(lidded > 20 && lidded < 65, `${lidded}`); // the box without its lid
  for (const row of rows) {
    assert.deepEqual(Object.keys(row), ['case', 'run', 'given', 'score', 'seconds']);
    assert.equal(row.given, 'whole pictures, brightened');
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
  const six = EIGHT.slice(0, 6).map((p) => `plain whole ${p} ready${p === '1' ? ' 0.1,0.2,0.3,0.4' : ''}`);
  assert.equal(asked.length, 3 * 3 + 3 * 2);
  assert.deepEqual(sent('plain', 'fill').map((a) => a.images), Array(3).fill(six));
  assert.deepEqual(sent('plain', 'look')[0].images, ['SHEET', 'plain whole 7 ready', 'plain whole 10 ready']);
  assert.deepEqual(sent('plain', 'check')[0].images, ['SHEET', ...six]);
  assert.deepEqual(sent('lidded', 'check')[0].images, ['SHEET', 'lidded whole top ready', 'lidded whole side ready']);
  assert.ok(asked.every((a) => !a.prompt.includes('NEW words:')));
});

test('other pictures take the places of a set\'s own in the same requests, and are only read', async () => {
  const pictures = path.join(dir, 'others');
  const add = (set, names) => {
    mkdirSync(path.join(pictures, set), { recursive: true });
    for (const n of names) writeFileSync(path.join(pictures, set, `${n}.jpg`), `other ${n}`);
  };
  add('lidded', ['10', '2', '30']);
  const { ask, asked } = standIn();
  const rows = await practice({ label: 'other pictures', folder, pictures, runs: 1, out: path.join(dir, 'swapped'), ask, openSheet, say() {} });
  assert.deepEqual(rows.map((r) => r.case), ['lidded'], 'only the set with other pictures runs');
  assert.equal(rows[0].given, 'other pictures');
  assert.ok(rows[0].score > 20 && rows[0].score < 65, `${rows[0].score}`); // scored as with its own pictures
  assert.deepEqual(asked.map((a) => [a.task, a.images]), [['fill', ['other 2']], ['check', ['SHEET', 'other 10', 'other 2']]]);

  await assert.rejects(practice({ label: 'other pictures', folder, pictures, out: path.join(pictures, 'out'), ask, openSheet }), /only read/);
  add('plain', ['1', '2']);
  assert.throws(() => findSets(folder, pictures), /plain .*need 8 pictures and --pictures has 2/);
  assert.throws(() => findSets(folder, path.join(folder, 'plain')), /with the name of the set/);
  assert.throws(() => findSets(folder, path.join(dir, 'nowhere')), /There is no folder/);
});

test('what could not be built gets one repair', async () => {
  const { ask, asked } = standIn([step('box', 30), step('bad', 'no_such_size')]);
  await practice({ label: 'repair', folder, runs: 1, out: path.join(dir, 'repair'), ask, openSheet, say() {} });
  assert.deepEqual(asked.filter((a) => a.task === 'repair').map((a) => [a.images, a.effort]), Array(2).fill([[], 'medium']));
});

test('--cut sends the pictures of cut/ and --whole those as filmed, and each keeps its files apart', async () => {
  const both = path.join(dir, 'both-kinds');
  for (const kind of ['cut', 'whole']) makeSet(both, 'plain', PLAIN, ['1'], kind);
  const out = path.join(dir, 'both');
  const go = async (more) => {
    const { ask, asked } = standIn();
    const rows = await practice({ label: 'the same label', folder: both, runs: 1, out, ask, openSheet, say() {}, ...more });
    return [rows[0].given, ...new Set(asked.flatMap((a) => a.images).filter((i) => i !== 'SHEET'))];
  };
  assert.deepEqual(await go(), ['whole pictures, brightened', 'plain whole 1 ready']);
  assert.deepEqual(await go({ cut: true }), ['cut pictures', 'plain cut 1']);
  assert.deepEqual(await go({ whole: true }), ['whole pictures', 'plain whole 1']);
  assert.deepEqual(readdirSync(out).sort(), ['plain-1.json', 'plain-cut-1.json', 'plain-whole-1.json', 'rows-cut.json', 'rows-whole.json', 'rows.json']);

  assert.throws(() => findSets(folder, undefined, { cut: true }), /lidded has no pictures in cut\//);
  assert.throws(() => findSets(both, undefined, { cut: true, whole: true }), /only one of/);
  assert.throws(() => findSets(both, both, { cut: true }), /only one of/);
});

test('a set with only cut pictures is sent with those, and a line says so', async () => {
  const other = path.join(dir, 'only-cut');
  makeSet(other, 'odd', PLAIN, ['front']);
  makeSet(other, 'usual', PLAIN, ['front'], 'whole');
  const { ask, asked } = standIn();
  const said = [];
  const rows = await practice({ label: 'only cut', folder: other, runs: 1, out: path.join(dir, 'only-cut-out'), ask, openSheet, say: (line) => said.push(line) });
  assert.deepEqual(rows.map((r) => [r.case, r.given]), [['odd', 'cut pictures'], ['usual', 'whole pictures, brightened']]);
  assert.deepEqual(asked.filter((a) => a.task === 'fill').map((a) => a.images[0]).sort(), ['odd cut front', 'usual whole front ready']);
  assert.match(said[1], /^No pictures in whole\/, so those in cut\/ are sent, .*: odd$/);
  assert.throws(() => findSets(other, undefined, { whole: true }), /odd has no pictures in whole\//);
});

test('rounds with different pictures are not counted together, and old ones count as cut', () => {
  const home = mkdtempSync(path.join(dir, 'given-'));
  const old = JSON.stringify({ label: 'a change', time: '2026-12-29T10:00:00.000Z', mean: 50 });
  writeFileSync(path.join(home, 'practice-rounds.jsonl'), `${old}\n${old}\n`);
  checkRounds(home, 'a change', 'whole pictures, brightened');
  assert.throws(() => checkRounds(home, 'a change', 'cut pictures'), /has had its 2 rounds with cut pictures/);
  addRound(home, 'a change', 'whole pictures, brightened', 60);
  checkRounds(home, 'a change', 'whole pictures, brightened');
  addRound(home, 'a change', 'whole pictures, brightened', 61);
  assert.throws(() => checkRounds(home, 'a change', 'whole pictures, brightened'), /scores 60\.0 .* and 61\.0 /);
  checkRounds(home, 'a change', 'whole pictures');
});

const gone = () => spawnSync(process.execPath, ['--version']).pid;

test('a second run at the same time is refused, and a lock left behind is taken over', async () => {
  const { ask, asked } = standIn();
  const go = (out) => practice({ label: 'locked', folder, runs: 1, out: path.join(dir, out), ask, openSheet, say() {} });
  const first = go('one');
  const { pid, started } = JSON.parse(readFileSync(LOCK, 'utf8'));
  assert.equal(pid, process.pid);
  await assert.rejects(go('two'), (err) => err.message.includes(`under way since ${started} (process ${pid})`));
  assert.equal((await first).length, 2);
  assert.equal(asked.length, 5, 'the refused run asked nothing');

  writeFileSync(LOCK, JSON.stringify({ pid: gone(), started }));
  assert.equal((await go('one')).length, 2);
  assert.ok(!existsSync(LOCK));
});

test('the lock is gone after Control-C, and after a kill it is taken over', async () => {
  const home = mkdtempSync(path.join(dir, 'signals-'));
  const script = `import { lock } from ${JSON.stringify(new URL('../scripts/practice-rounds.mjs', import.meta.url).href)};
    lock(${JSON.stringify(home)}); console.log('held'); setInterval(() => {}, 1000);`;
  const end = async (signal) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: ['ignore', 'pipe', 'inherit'] });
    await once(child.stdout, 'data');
    assert.throws(() => lock(home), new RegExp(`process ${child.pid}\\)`));
    child.kill(signal);
    return (await once(child, 'exit'))[0];
  };
  assert.equal(await end('SIGINT'), 130);
  assert.ok(!existsSync(LOCK));
  await end('SIGKILL');
  assert.ok(existsSync(LOCK));
  lock(home)();
  assert.deepEqual(readdirSync(dir).filter((f) => f.startsWith('practice.lock')), []);
});

test('a run on another folder is refused with the time and the folder of the first, until that one is over', async () => {
  const [one, two] = ['one-', 'two-'].map((name) => mkdtempSync(path.join(dir, name)));
  const { ask, asked } = standIn();
  makeSet(two, 'plain', PLAIN, ['1']);
  const go = () => practice({ label: 'elsewhere', folder: two, runs: 1, out: path.join(dir, 'elsewhere'), ask, openSheet, say() {} });

  const unlock = lock(path.relative('', one));
  const { started } = JSON.parse(readFileSync(LOCK, 'utf8'));
  await assert.rejects(go(), (err) => err.message.includes(`since ${started} (process ${process.pid}) in the folder ${one}.`));
  assert.equal(asked.length, 0);
  unlock();
  assert.equal((await go()).length, 1);

  writeFileSync(LOCK, JSON.stringify({ pid: gone(), started, folder: one }));
  assert.equal((await go()).length, 1);
  assert.ok(!existsSync(LOCK));
});

test('without another place given, the lock has one place for the user, whatever TMPDIR says', () => {
  const place = (env) => {
    const script = `import { lockPlace } from ${JSON.stringify(new URL('../scripts/practice-rounds.mjs', import.meta.url).href)}; console.log(lockPlace());`;
    const { TALK_CAD_PRACTICE_LOCK, ...rest } = process.env;
    return spawnSync(process.execPath, ['--input-type=module', '-e', script], { cwd: dir, env: { ...rest, ...env }, encoding: 'utf8' }).stdout.trim();
  };
  const usual = place({});
  assert.ok(path.isAbsolute(usual), usual);
  assert.ok(path.basename(usual).includes(String(userInfo().uid)), usual);
  if (process.platform !== 'win32') assert.equal(place({ TMPDIR: dir }), usual);
  assert.equal(place({ TALK_CAD_PRACTICE_LOCK: LOCK }), LOCK);
});

test('a third round with one label is refused with the scores of the first two, unless it is asked for', async () => {
  const { ask, asked } = standIn();
  const go = (more) => practice({ label: 'Darker  pictures', folder, runs: 1, out: path.join(dir, 'rounds'), ask, openSheet, say() {}, ...more });
  await assert.rejects(go({ label: undefined }), /--label/);
  await assert.rejects(go({ label: ' ' }), /--label/);
  addRound(folder, 'darker pictures', 'whole pictures, brightened', 41.26);
  const rows = await go();
  const rounds = readFileSync(path.join(folder, 'practice-rounds.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line));
  const last = rounds.at(-1);
  assert.deepEqual(Object.keys(last), ['label', 'given', 'time', 'mean']);
  assert.ok(Math.abs(last.mean - (rows[0].score + rows[1].score) / 2) < 0.06, `${last.mean}`);

  const before = asked.length;
  await assert.rejects(go(), (err) => err.message.includes('41.3 (') && err.message.includes(`${last.mean.toFixed(1)} (`) && err.message.includes('--again'));
  assert.equal(asked.length, before);
  assert.ok(!existsSync(LOCK));
  checkRounds(folder, 'another change', 'whole pictures, brightened');
  assert.equal((await go({ again: true })).length, 2);
});

test('it stops and says so when Claude is missing, signed out or at its limit', async () => {
  const out = path.join(dir, 'stopped');
  const go = (ask) => practice({ label: 'stopped', folder, out, ask, openSheet, say() {} });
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
  assert.ok(!existsSync(LOCK));
  assert.ok(!readFileSync(path.join(folder, 'practice-rounds.jsonl'), 'utf8').includes('stopped'), 'no round without all its scores');
});

test('a set that cannot be used and a place inside the recordings are refused at once', async () => {
  const { ask, asked } = standIn();
  await assert.rejects(practice({ label: 'inside', folder, out: path.join(folder, 'plain', 'out'), ask, openSheet }), /only read/);
  const other = path.join(dir, 'other');
  makeSet(other, 'odd', { ...PLAIN, requests: [{ task: 'fill', pictures: ['back'] }] }, ['front']);
  assert.throws(() => findSets(other), /answer\.json of odd .*"back", which is not there/);
  assert.throws(() => findSets(path.join(folder, 'plain')), /No practice set/);
  assert.equal(asked.length, 0);
});
