import { test } from './part.js';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makePieces, replay } from '../scripts/replay.mjs';
import { emptyPart } from '../src/model.js';
import { buildPrompt } from '../src/prompt.js';
import { loadKernel } from './load-kernel.js';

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
  ...ORDER.map((name, i) => ({ type: 'view', t: 1000 + i * 4000, view: +name, file: `views/${name}.jpg` })),
].map((e) => JSON.stringify(e)).join('\n') + '\n{"id":9,"type":"vi');

const picture = (i) => readFileSync(path.join(example, `${i}.jpg`), 'base64');
const seen = (...sides) => ({ seen: sides.map(([n, side]) => ({ picture: n, side, open: false, pieces: [], sure: true })) });
const box = (id, z, group) => ({ feature: { id, type: 'extrude', axis: '+Z', at: [0, 0, z], shape: { kind: 'rect', w: 40, h: 20 }, depth: 5, ...(group && { group }) } });
const FILL = [{ say: 'A box.' }, seen([2, 'front'], [1, 'top']), { empty: [3] }, box('base', 0), box('lid_top', 5, 'lid')];
const LOOK = [{ say: 'The back.' }, seen([1, 'left'], [2, 'back'], [3, 'top']), box('lid_rim', 10, 'lid')];
const files = () => readdirSync(folder, { recursive: true }).sort().map((f) => [f, statSync(path.join(folder, f)).mtimeMs]);
const openSheet = async () => async () => 'SHEET';

// A stand-in for Claude that gives each kind of request its answer.
function standIn(answers) {
  const asked = [];
  const ask = async ({ prompt, images, effort, onText }) => {
    const piece = prompt.match(/The piece to work on: (.*)/)?.[1];
    const task = piece ? 'piece' : prompt.includes('The current model is only a sketch') ? 'fill' : prompt.includes('The CAD kernel could not build') ? 'repair' : 'look';
    asked.push({ task, piece, prompt, images, effort });
    const lines = piece ? await answers.piece(piece) : answers[task];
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

  assert.equal(text.split('\n\nRun 1: ')[0], `picture  shows   run 1    run 2
001      none    none ✓   none ✓
007      front   front ✓  front ✓
004      bottom  top ✗    top ✗
012      back    back ✓   back ✓

Named right, of the pictures that show the part: 67% (4 of 6). run 1 67% (2 of 3), run 2 67% (2 of 3)

Pieces in run 1: lid (lid_top, lid_rim), base
Pieces in run 2: lid (lid_top, lid_rim), base`);
  assert.match(text, /\nRun 2: first full pass after \d+\.\d s, every piece made after \d+\.\d s, .*\nRun 2: 3 steps, kernel errors 0, warnings \d+/);
  assert.doesNotMatch(text, /on their own/);
  assert.deepEqual(readFileSync(path.join(out, 'recording-2.jpg')), Buffer.from('SHEET', 'base64'));
  assert.equal(asked.length, 4);
  const [fill, look] = ['fill', 'look'].map((task) => asked.find((a) => a.task === task));
  assert.deepEqual(fill.images, [3, 2, 1].map(picture));
  assert.deepEqual(look.images, ['SHEET', picture(4), picture(3)]);
  assert.match(look.prompt, /1\. MODEL: .*\n2\. A new side/);
  assert.match(look.prompt, /every step built/);
  assert.ok(asked.every((a) => !a.prompt.includes('secret word') && !a.prompt.includes('NEW words:')));
  assert.deepEqual(files(), before, 'the recording is as it was');
  assert.equal(readFileSync(path.join(out, 'recording.txt'), 'utf8'), `${text}\n`);
});

// The numbered notes on the pictures in a prompt, without the one on the model.
const notes = (prompt) => prompt.split('\n').filter((l) => /^\d+\. (A new side|The picture before)/.test(l)).map((l) => l.replace(/^\d+\. /, ''));
const NEW = 'A new side of the part, not studied yet.';

test('each side goes with its time and the last known side before it, as in the app', async () => {
  const turned = path.join(dir, 'turned');
  mkdirSync(path.join(turned, 'views'), { recursive: true });
  // Picture 4 is a better one of side 2, so it counts from when that was kept.
  const events = [[1, 1000], [2, 6000], [3, 14000], [4, 15000, 2], [5, 30400], [6, 41000], [7, 50000]].map(([view, t, replaces]) => ({ type: 'view', view, t, file: `views/00${view}.jpg`, ...(replaces && { replaces }) }));
  events.forEach((e) => writeFileSync(path.join(turned, e.file), `picture ${e.view}`));
  writeFileSync(path.join(turned, 'events.ndjson'), events.map((e) => JSON.stringify(e)).join('\n'));
  const data = (...names) => names.map((n) => Buffer.from(`picture ${n}`).toString('base64'));
  const unsure = (n, side) => ({ seen: [{ picture: n, side, open: false, pieces: [], sure: false }] });
  // The first look has 4, 2 and 1, and is only sure of 1. The second has the model, 6, 5, 3 and 1.
  const { ask, asked } = standIn({
    fill: [unsure(1, 'left'), unsure(2, 'left'), seen([3, 'front']), box('base', 0)],
    look: [{ empty: [2] }, seen([3, 'top']), unsure(5, 'back')],
  });
  const { runs } = await replay({ folder: turned, runs: 1, out: path.join(dir, 'turned-out'), ask, openSheet });

  assert.deepEqual(asked.map((a) => a.images), [data(4, 2, 1), ['SHEET', ...data(6, 5, 3, 1)], ['SHEET', ...data(7, 5)]]);
  assert.deepEqual(asked.map((a) => notes(a.prompt)), [
    [`${NEW} Taken 5 s after the side kept before it.`, `${NEW} Taken 5 s after the side kept before it.`, `${NEW} Shown first: this side is the front.`],
    [
      `${NEW} Taken 11 s after the side kept before it.`,
      `${NEW} Taken 16 s after the side kept before it.`,
      `${NEW} Taken 8 s after the side kept before it.`,
      'The picture before it, 40 s earlier, seen as the front.',
    ],
    // Picture 6 did not show the part, so the time runs from 5.
    [`${NEW} Taken 20 s after the side kept before it.`, 'The picture before it, 20 s earlier, seen as the top.'],
  ]);
  assert.equal(runs[0].named['001'], 'front', 'a doubt does not undo what was sure');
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
  assert.deepEqual(asked.map((a) => [a.task, a.images.length, a.effort]), [['fill', 3, 'low'], ['look', 3, 'low'], ['repair', 0, 'medium']]);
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

const NAMES = ['base', 'lid', 'arm', 'foot', 'cap', 'knob'];
const groupOf = (name) => (name === 'base' ? undefined : `${name}_group`);
const peg = (name) => box(`${name}_peg`, NAMES.indexOf(name) * 5, groupOf(name));
const SIX = [
  { seen: [{ picture: 2, side: 'front', open: false, pieces: NAMES, sure: true, boxes: { lid: [0.2, 0.2, 0.4, 0.4] } }] }, { empty: [1, 3] },
  ...NAMES.map((name, i) => box(name, i * 5, groupOf(name))),
];

test('with --pieces each piece is asked for once, four at a time, and goes in whole or not at all', async () => {
  let [now, most] = [0, 0];
  const piece = async (name) => {
    most = Math.max(most, ++now);
    await new Promise((ok) => setTimeout(ok, 50));
    now--;
    if (name === 'cap') throw new Error('it broke off');
    if (name === 'arm') return [peg(name), { feature: { ...peg(name).feature, id: 'arm_bad', depth: 'nowhere' } }];
    if (name === 'foot') return [peg(name), { feature: { id: 'foot_bad', type: 'nonsense', group: groupOf(name) } }];
    if (name === 'knob') return [peg(name), { ...box('base', 0), feature: { ...box('base', 0).feature, depth: 99 } }];
    return [{ say: 'Done.' }, peg(name)];
  };
  const { ask, asked } = standIn({ fill: SIX, look: LOOK.slice(0, 2), piece });
  const cuts = [];
  const cutting = async () => Object.assign(async () => 'SHEET', { cut: async (data, at) => cuts.push([data, at]) && 'CUT' });
  const out = path.join(dir, 'pieces');
  const { text, runs } = await replay({ folder, runs: 2, out, ask, openSheet: cutting, pieces: true });

  assert.equal(most, 4);
  assert.deepEqual(asked.map((a) => a.task), [1, 2].flatMap(() => ['fill', ...NAMES.map(() => 'piece'), 'look']), 'the later sides wait for the pieces');
  const own = asked.slice(1, 7);
  assert.deepEqual(own.map((a) => a.piece).sort(), NAMES.toSorted());
  assert.deepEqual(own.find((a) => a.piece === 'lid').images, ['CUT', 'SHEET']);
  assert.deepEqual(own.find((a) => a.piece === 'base').images, [picture(2), 'SHEET'], 'no box, so the whole picture');
  assert.deepEqual(cuts[0], [picture(2), [0.2, 0.2, 0.4, 0.4]]);
  assert.match(own.find((a) => a.piece === 'lid').prompt, /1\. This piece, cut from a picture of the part, seen as the front, closed\.\n2\. MODEL: /);

  const { features } = runs[0].part;
  assert.deepEqual(features.map((f) => f.id).filter((id) => !NAMES.includes(id)).sort(), ['base_peg', 'knob_peg', 'lid_peg']);
  assert.equal(features.find((f) => f.id === 'base').depth, 5, 'a piece does not change another');
  assert.match(text, /first full pass after \d+\.\d s, every piece made after \d+\.\d s/);
  assert.ok(runs[0].seconds.pieces > runs[0].seconds.first);
  assert.match(text, /Run 1: 9 steps, kernel errors 0, .*[^]*Run 1: 6 pieces asked for on their own\n/);
  assert.match(text, /kept as it was, cap: it broke off/);
  assert.match(text, /kept as it was, arm: the new version could not be built/);
  assert.match(text, /kept as it was, foot: /);
  assert.ok(existsSync(path.join(out, 'recording-pieces-1.jpg')));
});

test('pictures that cannot be cut close are sent whole, and the output says so', async () => {
  const { ask, asked } = standIn({ fill: SIX, look: LOOK.slice(0, 2), piece: (name) => [peg(name)] });
  const { text } = await replay({ folder, runs: 1, out: path.join(dir, 'whole'), ask, openSheet, pieces: true });
  assert.deepEqual(asked.find((a) => a.piece === 'lid').images, [picture(2), 'SHEET']);
  assert.match(text, /6 pieces asked for on their own, with 1 pictures sent whole that could not be cut close/);
});

test('a part with fewer than two pieces is not made piece by piece, and a picture nobody named goes as a side', async () => {
  const { ask, asked } = standIn({ piece: (name) => [peg(name)] });
  const run = async (...names) => {
    let part = { ...emptyPart(), features: names.map((name, i) => box(name, i * 5, groupOf(name)).feature) };
    const kernel = await loadKernel();
    let report = kernel.build(part);
    const own = await makePieces({
      shots: () => [{ data: 'PHOTO' }],
      now: () => ({ part, report }),
      land: (made) => ({ part, report } = made),
      ask,
      promptFor: (task, pics, piece) => buildPrompt({ part, task, piece, report, pictures: pics.map((p) => p.text) }),
      sheet: await openSheet(),
      kernel,
    });
    return { own, steps: part.features.map((f) => f.id).sort() };
  };
  assert.deepEqual(await run('base'), { own: null, steps: ['base'] });
  assert.equal(asked.length, 0);
  assert.deepEqual(await run('base', 'lid'), { own: { all: 2, asked: 2, whole: 0, unchanged: [] }, steps: ['base', 'base_peg', 'lid', 'lid_peg'] });
  assert.deepEqual(asked[0].images, ['PHOTO', 'SHEET']);
  assert.match(asked[0].prompt, /1\. A side of the part\.\n2\. MODEL: /);
});
