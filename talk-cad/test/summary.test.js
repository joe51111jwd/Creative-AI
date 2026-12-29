// The summary of a recording says what was going on at each marked problem.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { summarize } from '../scripts/summary.mjs';

async function summaryOf(t, events) {
  const dir = mkdtempSync(path.join(tmpdir(), 'talk-cad-summary-'));
  t.after(() => rmSync(dir, { recursive: true }));
  writeFileSync(path.join(dir, 'events.ndjson'), events.map((e, i) => `${JSON.stringify({ id: i + 1, ...e })}\n`).join(''));
  await summarize(dir);
  const md = readFileSync(path.join(dir, 'SUMMARY.md'), 'utf8');
  return {
    md,
    marks: JSON.parse(readFileSync(path.join(dir, 'summary.json'), 'utf8')).marks,
    story: md.split('## What led to what\n')[1].split('\n\n## Files')[0].split('\n'),
    lines: md.split('## Problems the person marked\n')[1].split('\n\n## Sides Claude saw')[0].split('\n'),
  };
}

const sidesIn = (md) => md.split('## Sides Claude saw\n')[1].split('\n\n## Errors')[0].split('\n');

test('each mark says what was said, what the model was, and what was asked', async (t) => {
  const { marks, lines } = await summaryOf(t, [
    { t: 900, taken: 900, type: 'still', file: 'stills/000001.jpg', sharp: 1 },
    { t: 1000, type: 'heard', text: 'It is a stapler', via: 'voice' },
    { t: 2000, type: 'mark' },
    { id: 50, t: 7500, type: 'request', task: 'rough', file: 'requests/001.json', sent: true },
    { t: 9000, type: 'build', steps: 2, ms: 5, problems: [{ id: 'arm_round', level: 'warning', text: 'only 7 of 26 edges could take the fillet' }, { id: null, level: 'warning', text: 'the part is in 2 separate pieces' }] },
    { t: 9200, type: 'check', ms: 900, problems: [{ id: 'blade', level: 'warning', text: 'it sticks out' }] },
    { t: 9500, type: 'reply', cause: 50, ms: 2000 },
    { t: 9600, type: 'model', cause: 50, file: 'models/001.jpg' },
    { t: 20000, taken: 20000, type: 'still', file: 'stills/000002.jpg', sharp: 1 },
    { t: 21000, type: 'heard', text: 'The hinge is wrong', via: 'voice' },
    { t: 22000, type: 'mark' },
    { t: 26000, type: 'heard', text: 'It should be at the back', via: 'voice' },
    { t: 28000, type: 'heard', text: 'Too late to count', via: 'voice' },
    { t: 29000, type: 'build', steps: 2, ms: 5, problems: [] },
    { t: 29500, type: 'model', file: 'models/002.jpg' },
  ]);
  assert.deepEqual(lines, [
    '- `0:02.0` see stills/000001.jpg',
    '  - Words: `0:01.0` "It is a stapler"',
    '  - Model: nothing built yet',
    '- `0:22.0` see stills/000002.jpg',
    '  - Words: `0:21.0` "The hinge is wrong", `0:26.0` "It should be at the back"',
    '  - Model: models/001.jpg',
    '  - Last request: rough (requests/001.json), answered by then',
    '  - Build problems: arm_round: only 7 of 26 edges could take the fillet; whole part: the part is in 2 separate pieces; blade: it sticks out',
  ]);
  assert.deepEqual(marks[0], { t: 2000, still: 'stills/000001.jpg', words: [{ t: 1000, text: 'It is a stapler' }], model: null, model_replaced: null, request: null, problems: [] });
  assert.equal(marks[1].model, 'models/001.jpg');
  assert.deepEqual(marks[1].request, { file: 'requests/001.json', task: 'rough', sent: true, answered: true });
  assert.deepEqual(marks[1].problems.map((p) => p.id), ['arm_round', null, 'blade']);
});

test('a late answer and a model picture that was written over are pointed out', async (t) => {
  const { marks, lines } = await summaryOf(t, [
    { t: 1000, type: 'model', file: 'models/002.jpg' },
    { id: 50, t: 2000, type: 'request', task: 'look', file: 'requests/003.json', sent: true },
    { t: 3000, type: 'mark' },
    { t: 4000, type: 'reply', cause: 50, ms: 2000 },
    { t: 5000, type: 'model', file: 'models/002.jpg' },
  ]);
  assert.deepEqual(lines.slice(1), [
    '  - Model: models/002.jpg (this picture was replaced at `0:05.0`, after the mark)',
    '  - Last request: look (requests/003.json), not answered by then',
  ]);
  assert.equal(marks[0].model_replaced, 5000);
});

test('a recording with no model events still summarises', async (t) => {
  const { marks, lines } = await summaryOf(t, [
    { id: 50, t: 1000, type: 'request', task: 'talk', file: 'requests/001.json', sent: false },
    { t: 40000, type: 'mark' },
  ]);
  assert.deepEqual(lines, ['- `0:40.0` see no still', '  - Model: nothing built yet', '  - Last request: talk (requests/001.json), written down but not sent']);
  assert.equal(marks[0].model, null);
});

test('the summary names the sides Claude saw and the pictures it named no side for', async (t) => {
  const { md, story } = await summaryOf(t, [
    { t: 500, type: 'view', view: 0, file: 'views/000.jpg', again: true, side: 'back' },
    { t: 1000, type: 'view', view: 1, file: 'views/001.jpg' },
    { t: 2000, type: 'view', view: 14, file: 'views/014.jpg' },
    { t: 3000, type: 'view', view: 15, file: 'views/015.jpg', replaces: 1 },
    { id: 50, t: 4000, type: 'request', task: 'look', pictures: 3, file: 'requests/001.json', sent: true },
    { t: 5000, type: 'seen', cause: 50, picture: 2, view: 14, side: 'front', open: false, pieces: [], sure: false },
    { t: 6000, type: 'seen', cause: 50, picture: 2, view: 14, side: 'front', open: false, pieces: [], sure: true },
    { t: 7000, type: 'seen', cause: 50, picture: 3, view: null, side: 'inside', open: true, pieces: [], sure: false },
    { t: 8000, type: 'overtaken', cause: 50, task: 'look' },
    { t: 9000, type: 'kept', cause: 50, before: { errors: 0, warnings: 1 }, after: { errors: 2, warnings: 3 } },
    { t: 9500, type: 'judged', cause: 50, better: 'before', kept: true },
    { t: 9800, type: 'dropped', cause: 50, task: 'fill', lines: 3, why: 'words have redesigned the sketch since' },
  ]);
  assert.deepEqual(story.slice(-7), [
    '  - `0:05.0` #6 Claude saw the front in picture 2 (views/014.jpg), closed, not sure',
    '  - `0:06.0` #7 Claude saw the front in picture 2 (views/014.jpg), closed',
    '  - `0:07.0` #8 Claude saw the inside in picture 3, open, not sure',
    '  - `0:08.0` #9 Put aside for new words: look',
    '  - `0:09.0` #10 Kept the earlier model: 0 errors and 1 warnings before the check, 2 and 3 after',
    '  - `0:09.5` #11 Claude judged which model matches the pictures better: before, so the earlier one was kept',
    '  - `0:09.8` #12 Dropped the late fill: words have redesigned the sketch since',
  ]);
  assert.deepEqual(sidesIn(md), [
    '- front: first seen for sure at `0:06.0` in views/014.jpg',
    '- inside: never for sure, first guessed at `0:07.0` in picture 3, which was not kept',
    '',
    'Kept pictures it named no side for:',
    '- `0:01.0` views/001.jpg, replaced by views/015.jpg',
    '- `0:03.0` views/015.jpg',
  ]);
});

test('a recording from before sides were noted says so', async (t) => {
  const { md } = await summaryOf(t, [{ t: 1000, type: 'view', view: 1, file: 'views/001.jpg' }]);
  assert.deepEqual(sidesIn(md), [
    '- none',
    '',
    'Kept pictures it named no side for:',
    '- `0:01.0` views/001.jpg',
    '',
    'This recording notes no side at all. Recordings from before the app noted them look the same.',
  ]);
});

// The least of an MP4 that still says how many pictures are in it.
function mp4(frames) {
  const box = (name, ...inside) => {
    const body = Buffer.concat(inside);
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length + 8);
    head.write(name, 4, 'latin1');
    return Buffer.concat([head, body]);
  };
  const numbers = (...n) => Buffer.concat(n.map((x) => Buffer.from(Uint32Array.of(x).buffer).swap32()));
  return Buffer.concat([
    box('moov', box('trak', box('tkhd', numbers(0, 0, 0, 1)), box('hdlr', Buffer.from('vide')))),
    box('moof', box('traf', box('tfhd', numbers(0, 1)), box('trun', numbers(0, frames)))),
  ]);
}

test('a camera film that lost many of the frames shown is called a problem', async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'talk-cad-summary-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const films = [['camera', 'camera-1.mp4', 0, 10000], ['camera', 'camera-2.mp4', 10000, 20000], ['screen', 'screen-1.mp4', 0, 20000]];
  writeFileSync(path.join(dir, 'events.ndjson'), films.flatMap(([film, file, from, to]) => [
    { t: from, type: 'film-start', film, file, width: 1920, height: 1080 }, { t: to, type: 'film-end', film, file },
  ]).map((e, i) => `${JSON.stringify({ id: i + 1, ...e })}\n`).join(''));
  writeFileSync(path.join(dir, 'frames.csv'), `frame,t_ms\n${Array.from({ length: 600 }, (_, i) => `${i + 1},${(i + 0.5) * 100 / 3}\n`).join('')}`);
  writeFileSync(path.join(dir, 'camera-1.mp4'), mp4(70));
  writeFileSync(path.join(dir, 'camera-2.mp4'), mp4(290));
  writeFileSync(path.join(dir, 'screen-1.mp4'), mp4(100));
  const out = await summarize(dir);
  assert.deepEqual(out.films.map((f) => [f.frames, f.shown]), [[70, 300], [290, 300], [100, null]]);
  const md = readFileSync(path.join(dir, 'SUMMARY.md'), 'utf8');
  assert.match(md, /- camera-1\.mp4: .*\n  - \*\*PROBLEM: this film is jerky\.\*\* It holds only 70 of the 300 camera frames/);
  assert.equal(md.match(/PROBLEM: this film/g).length, 1);
});

test('the story shows the model after each answer, under its own request', async (t) => {
  const { story } = await summaryOf(t, [
    { id: 50, t: 1000, type: 'request', task: 'rough', pictures: 1, file: 'requests/001.json', sent: true },
    { id: 60, t: 2000, type: 'request', task: 'words', pictures: 2, file: 'requests/002.json', sent: true },
    { id: 61, t: 3000, type: 'model', cause: 60, file: 'models/002.jpg', part: 'models/002.json' },
    { id: 51, t: 4000, type: 'model', cause: 50, file: 'models/001.jpg', part: 'models/001.json' },
  ]);
  assert.deepEqual(story, [
    '- `0:01.0` #50 Asked Claude to rough, with 1 pictures (requests/001.json)',
    '  - `0:04.0` #51 Model after this answer (models/001.jpg)',
    '- `0:02.0` #60 Asked Claude to words, with 2 pictures (requests/002.json)',
    '  - `0:03.0` #61 Model after this answer (models/002.jpg)',
  ]);
});

test('of two answers that share a model file, the earlier is marked as replaced', async (t) => {
  const { story } = await summaryOf(t, [
    { id: 50, t: 1000, type: 'request', task: 'rough', pictures: 1, file: 'requests/001.json', sent: true },
    { id: 60, t: 2000, type: 'request', task: 'words', pictures: 2, file: 'requests/002.json', sent: true },
    { id: 61, t: 3000, type: 'model', cause: 60, file: 'models/002.jpg' },
    { id: 51, t: 4000, type: 'model', cause: 50, file: 'models/002.jpg' },
  ]);
  assert.deepEqual(story.filter((l) => /Model/.test(l)), [
    '  - `0:04.0` #51 Model after this answer (models/002.jpg)',
    '  - `0:03.0` #61 Model after this answer (models/002.jpg), but this picture was replaced at `0:04.0`',
  ]);
});
