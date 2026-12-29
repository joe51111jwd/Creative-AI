// A practice set made from a small invented recording.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { readAnswer } from '../scripts/outline-score.mjs';
import { pickSides, toFillIn } from '../scripts/practice-from.mjs';

const script = path.join(import.meta.dirname, '../scripts/practice-from.mjs');
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const view = (id, t, more) => ({ type: 'view', t, view: id, file: `views/00${id}.jpg`, ...more });
const seen = (id, side, open = false, sure = true) => ({ type: 'seen', t: 9000, view: id, side, open, sure });
const still = (taken, sharp) => ({ type: 'still', t: taken + 20, taken, sharp });

function recording(t, events) {
  const home = mkdtempSync(path.join(tmpdir(), 'talk-cad-practice-from-'));
  t.after(() => rmSync(home, { recursive: true }));
  const folder = path.join(home, '20260102-030405');
  mkdirSync(path.join(folder, 'views'), { recursive: true });
  for (const e of events) if (e.type === 'view') writeFileSync(path.join(folder, e.file), `picture ${e.view}`);
  writeFileSync(path.join(folder, 'events.ndjson'), `${events.map((e) => JSON.stringify(e)).join('\n')}\n{"type":"se`);
  return { home, folder };
}

const contents = (dir) => readdirSync(dir, { recursive: true }).sort().map((f) => {
  const file = path.join(dir, f);
  return [f, statSync(file).mtimeMs, statSync(file).isFile() && readFileSync(file, 'utf8')];
});

test('a recording becomes a set with one picture of each side and an answer to fill in, once', (t) => {
  const box = [0.1, 0.2, 0.3, 0.4];
  const { home, folder } = recording(t, [
    still(1000, 50), still(2000, 90), still(3000, 20), still(4000, 99),
    view(1, 1010), view(2, 2010, { box }), view(3, 3010), view(4, 4010), view(5, 5000), view(6, 6000),
    seen(1, 'front'), seen(2, 'front'), seen(3, 'front', true), seen(4, 'front', false, false),
    seen(5, 'top'), seen(5, 'left', false, false), seen(null, 'back'),
    view(7, 7000, { replaces: 5 }),
  ]);
  const before = contents(folder);
  const first = run(folder, 'box');
  assert.equal(first.status, 0, first.stderr);
  const set = path.join(home, 'practice-box');
  const pictures = Object.fromEntries(readdirSync(path.join(set, 'whole')).map((f) => [f, readFileSync(path.join(set, 'whole', f), 'utf8')]));
  assert.deepEqual(pictures, { 'front.jpg': 'picture 2', 'front_open.jpg': 'picture 3', 'top.jpg': 'picture 7' });
  const answer = JSON.parse(readFileSync(path.join(set, 'answer.json'), 'utf8'));
  assert.deepEqual(answer.pictures.find((p) => p.file === 'whole/front.jpg'), { file: 'whole/front.jpg', from: 'views/002.jpg', sure: true, box });
  assert.deepEqual(toFillIn(answer), ['outlines', 'parts']);
  assert.throws(() => readAnswer(answer), /no outlines/);
  assert.match(first.stdout, /Still to fill in by hand[^]*outlines[^]*parts/);

  const made = contents(set);
  const second = run(folder, 'box');
  assert.equal(second.status, 1);
  assert.match(second.stderr, /already there/);
  assert.deepEqual(contents(set), made);
  assert.deepEqual(contents(folder), before);
});

test('with too many, a second picture of a side goes before the only one of another', () => {
  const shot = (side, open, sharp, sure = true) => ({ side, open, sharp, sure });
  const names = (views, most) => pickSides(views, most).map((v) => v.name);
  assert.deepEqual(names([shot('front', false, 9), shot('front', true, 8), shot('top', false, 1), shot('back', false, 5, false)], 3), ['front', 'top', 'back']);
  const sides = ['front', 'back', 'left', 'right', 'top', 'bottom', 'inside'];
  const all = names(sides.flatMap((side) => [shot(side, false, 0), shot(side, true, 0)]));
  assert.equal(all.length, 10);
  assert.deepEqual(all.slice(0, 7), sides);
});

test('an answer is ready once its places are filled in', () => {
  const lid = [[0, 0], [9, 0], [9, 9]];
  assert.deepEqual(toFillIn({ outlines: { lid, box: [] }, parts: [{ label: 'lid', joint: 'hinge' }] }), ['outlines']);
  assert.deepEqual(toFillIn({ outlines: { lid }, parts: [{ label: 'lid', joint: 'hinge' }] }), []);
  assert.deepEqual(toFillIn({ what: 'outlines at the top level, and no parts to look for', lid }), []);
});

test('nothing is made from a recording without named sides, or under a name that leads elsewhere', (t) => {
  const { home, folder } = recording(t, [view(1, 1000)]);
  assert.match(run(folder, 'box').stderr, /named no side/);
  assert.match(run(folder, '../box').stderr, /can't be the name/);
  assert.match(run(path.join(home, 'gone'), 'box').stderr, /not a recording/);
  assert.match(run(folder).stderr, /^Usage/);
  assert.equal(existsSync(path.join(home, 'practice-box')), false);
});
