import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { replay } from '../scripts/replay.mjs';

const example = fileURLToPath(new URL('../example/', import.meta.url));
const dir = mkdtempSync(path.join(tmpdir(), 'talk-cad-replay-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));

// Pictures 001, 004, 007 and 012, kept in another order than their names.
const folder = path.join(dir, 'recording');
const ORDER = ['001', '007', '004', '012'];
mkdirSync(path.join(folder, 'views'), { recursive: true });
ORDER.forEach((name, i) => cpSync(path.join(example, `${i + 1}.jpg`), path.join(folder, 'views', `${name}.jpg`)));
writeFileSync(path.join(folder, 'events.ndjson'), [
  { type: 'words', text: 'this is the secret word' },
  ...ORDER.map((name) => ({ type: 'view', view: +name, file: `views/${name}.jpg` })),
].map((e) => JSON.stringify(e)).join('\n') + '\n{"id":9,"type":"vi');

const picture = (i) => readFileSync(path.join(example, `${i}.jpg`), 'base64');
const seen = (...sides) => ({ seen: sides.map(([n, side]) => ({ picture: n, side, open: false, pieces: [], sure: true })) });
const box = (id, z, group) => ({ feature: { id, type: 'extrude', axis: '+Z', at: [0, 0, z], shape: { kind: 'rect', w: 40, h: 20 }, depth: 5, ...(group && { group }) } });
const FILL = [{ say: 'A box.' }, seen([2, 'front'], [3, 'top']), { empty: [1] }, box('base', 0), box('lid_top', 5, 'lid')];
const LOOK = [{ say: 'The back.' }, seen([1, 'left'], [2, 'back']), box('lid_rim', 10, 'lid')];
const files = () => readdirSync(folder, { recursive: true }).sort().map((f) => [f, statSync(path.join(folder, f)).mtimeMs]);
const openSheet = async () => async () => 'SHEET';

// A stand-in for Claude that gives each kind of request its answer.
function standIn(answers) {
  const asked = [];
  const ask = async ({ prompt, images, effort, onText }) => {
    const task = prompt.includes('The current model is only a sketch') ? 'fill' : prompt.includes('The CAD kernel could not build') ? 'repair' : 'look';
    asked.push({ task, prompt, images, effort });
    const lines = answers[task];
    if (lines instanceof Error) throw lines;
    const text = lines.map((l) => JSON.stringify(l)).join('\n');
    onText(text.slice(0, 30));
    return text;
  };
  return { ask, asked };
}

test('the sides go in looks of three without words, and are counted against the truth', async () => {
  const before = files();
  const out = path.join(dir, 'out');
  const { ask, asked } = standIn({ fill: FILL, look: LOOK });
  const truth = { '001': 'none', '007': 'front', '004': 'bottom', '012': 'back' };
  const { text } = await replay({ folder, runs: 2, truth, out, ask, openSheet });

  assert.equal(text, `picture  shows   run 1    run 2
001      none    none ✓   none ✓
007      front   front ✓  front ✓
004      bottom  top ✗    top ✗
012      back    back ✓   back ✓

Named right, of the pictures that show the part: 67% (4 of 6). run 1 67% (2 of 3), run 2 67% (2 of 3)

Pieces in run 1: lid (lid_top, lid_rim), base
Pieces in run 2: lid (lid_top, lid_rim), base`);
  assert.equal(asked.length, 4);
  const [fill, look] = ['fill', 'look'].map((task) => asked.find((a) => a.task === task));
  assert.deepEqual(fill.images, [1, 2, 3].map(picture));
  assert.deepEqual(look.images, ['SHEET', picture(4)]);
  assert.match(look.prompt, /1\. MODEL: .*\n2\. A new side/);
  assert.match(look.prompt, /every step built/);
  assert.ok(asked.every((a) => !a.prompt.includes('secret word') && !a.prompt.includes('NEW words:')));
  assert.deepEqual(files(), before, 'the recording is as it was');
  assert.equal(readFileSync(path.join(out, 'recording.txt'), 'utf8'), `${text}\n`);
});

test('without a truth file the table only shows what was named', async () => {
  const { ask } = standIn({ fill: FILL, look: LOOK });
  const { text } = await replay({ folder, runs: 1, out: path.join(dir, 'plain'), ask, openSheet });
  assert.match(text, /^picture {2}run 1\n001 {6}none\n007 {6}front\n004 {6}top\n012 {6}back\n\nPieces in run 1: /);
});

test('a step that cannot be built gets one repair', async () => {
  const bad = { feature: { ...box('lid_rim', 10, 'lid').feature, depth: 'nowhere' } };
  const { ask, asked } = standIn({ fill: FILL, look: [bad], repair: [box('lid_rim', 10, 'lid')] });
  await replay({ folder, runs: 1, out: path.join(dir, 'mended'), ask, openSheet });
  assert.deepEqual(asked.map((a) => [a.task, a.images.length, a.effort]), [['fill', 3, 'low'], ['look', 2, 'low'], ['repair', 0, 'medium']]);
  assert.match(asked[2].prompt, /error in "lid_rim"/);
});

test('an answer that is given up is told and its pictures count as not right', async () => {
  const { ask } = standIn({ fill: FILL, look: Object.assign(new Error('Claude printed nothing for 30 seconds'), { code: 'slow' }) });
  const { text } = await replay({ folder, runs: 1, truth: { '007': 'front', '012': 'back' }, out: path.join(dir, 'slow'), ask, openSheet });
  assert.match(text, /\n012 {6}back {3}- ✗\n/);
  assert.match(text, /50% \(1 of 2\)/);
  assert.match(text, /No whole answer in run 1, look 012: Claude printed nothing/);
  const signedOut = standIn({ fill: Object.assign(new Error('Please log in'), { code: 'signed_out' }) });
  await assert.rejects(replay({ folder, out: path.join(dir, 'signed-out'), ask: signedOut.ask, openSheet }), { code: 'signed_out' });
});

test('it refuses to write in the recording, and a truth file with a mistake', async () => {
  const before = files();
  const link = path.join(dir, 'link');
  symlinkSync(folder, link);
  const { ask, asked } = standIn({ fill: FILL, look: LOOK });
  for (const out of [folder, path.join(folder, 'replay', 'deep'), path.join(link, 'replay')]) {
    await assert.rejects(replay({ folder, out, ask, openSheet }), /inside the recording/);
  }
  const out = path.join(dir, 'never');
  await assert.rejects(replay({ folder, out, truth: { 14: 'front' }, ask, openSheet }), /picture "14"/);
  await assert.rejects(replay({ folder, out, truth: { '001': 'fornt' }, ask, openSheet }), /"fornt"/);
  assert.equal(existsSync(out), false);
  assert.equal(asked.length, 0);
  assert.deepEqual(files(), before);
});
