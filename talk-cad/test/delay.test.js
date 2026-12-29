// How long a sentence took to change the model, counted from the events of a recording.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { delays, table } from '../scripts/delay.mjs';

const SCRIPT = fileURLToPath(new URL('../scripts/delay.mjs', import.meta.url));

const EVENTS = [
  { id: 1, t: 1000, type: 'heard', text: 'It is a box' },
  { id: 2, t: 2000, type: 'heard', text: 'with a lid' },
  { id: 3, t: 2500, type: 'heard', text: 'Okay' },
  { id: 4, t: 3000, type: 'request', task: 'words', file: 'requests/001.json', cause: 1, causes: [1, 2] },
  { id: 5, t: 3500, type: 'build', steps: 0, ms: 1 }, // nothing led to it
  { id: 6, t: 4000, type: 'line', cause: 4 },
  { id: 7, t: 5000, type: 'build', steps: 1, ms: 10, cause: 6 },
  { id: 8, t: 6000, type: 'reply', cause: 4, first_ms: 800, ms: 3000, text: '{"a":1}' },
  { id: 9, t: 7000, type: 'request', task: 'quick', file: 'requests/002.json', cause: 7, causes: [7] },
  { id: 10, t: 8000, type: 'build', steps: 2, ms: 40, cause: 9 }, // too late to count for 1 and 2
  { id: 11, t: 9000, type: 'reply', cause: 9, first_ms: 0, ms: 2000, text: '' },
];

test('a sentence counts until the first build it led to, over any number of steps', () => {
  const d = delays(EVENTS, new Map([['requests/001.json', 50]]));
  assert.equal(d.first, 5000);
  assert.deepEqual(d.change, { middle: 3500, worst: 4000 });
  assert.deepEqual(d.rebuild, { middle: 10, worst: 40 });
  assert.deepEqual(d.tasks, {
    words: { answers: 1, first: { middle: 800, worst: 800 }, end: { middle: 3000, worst: 3000 }, prompt: { middle: 50, worst: 50 }, answer: { middle: 7, worst: 7 }, aside: null },
    quick: { answers: 1, first: null, end: { middle: 2000, worst: 2000 }, prompt: null, answer: { middle: 0, worst: 0 }, aside: null },
  });
});

test('a sentence that changed nothing is counted apart', () => {
  const d = delays(EVENTS);
  assert.deepEqual([d.unchanged, d.heard], [1, 3]);
  assert.equal(delays([EVENTS[2]]).change, null);
});

// One sentence, and what followed from it.
const group = (text, ...after) => delays([{ id: 1, t: 0, type: 'heard', text }, ...after.map((e, i) => ({ id: i + 2, t: i + 1, ...e }))]).sentences[0].nothing;
const answered = (...results) => [{ type: 'request', task: 'words', cause: 1, causes: [1] }, ...results.map((result) => ({ type: 'line', result, cause: 2 })), { type: 'reply', cause: 2, ms: 1, text: '{}' }];

test('remarks, pointing, commands and what was answered in words ask for no change', () => {
  for (const text of ['Um', 'Okay so', "Oh, that's a lot better"]) assert.equal(group(text), 'remark', text);
  for (const text of ['Like this', 'So you can see those', "I'm trying to show you here", 'Going back to this view', 'Okay, look at that right there']) assert.equal(group(text), 'pointing', text);
  assert.equal(group('undo that', { type: 'command', cause: 1 }, { type: 'build', cause: 2, ms: 1 }), 'command');
  assert.equal(group('The the circles on the', ...answered('say', 'ask')), 'answered in words');
});

test('in doubt a sentence asks for a change', () => {
  for (const text of ['Make it like this', 'This hole here', '5 mm like that', 'Not like this', 'Back to that', "That's the side profile", 'One more here', 'It opens like this']) assert.equal(group(text), null, text);
  for (const text of ['Make it rounder', 'The lid is 5 mm', 'The wall is too thin']) assert.equal(group(text, ...answered('say', 'ask')), null, text);
  for (const results of [['say', 'note'], ['say', 'error'], ['say', 'param'], []]) assert.equal(group('The circles', ...answered(...results)), null, results.join());
  assert.equal(group('The circles', ...answered('say').slice(0, 2)), null, 'no whole answer');
  assert.equal(group('The circles', ...answered('say'), { type: 'request', task: 'words', cause: 1 }), null, 'asked about once more');
  assert.equal(group('hide the lid and make it red', { type: 'command', cause: 1 }, { type: 'request', task: 'words', cause: 1 }), null);
  const shared = delays([{ id: 1, t: 0, type: 'heard', text: 'The circles' }, { id: 3, t: 0, type: 'heard', text: 'on the staple part' }, { id: 2, t: 1, type: 'request', task: 'words', cause: 1, causes: [1, 3] }, { id: 4, t: 2, type: 'line', result: 'say', cause: 2 }, { id: 5, t: 3, type: 'reply', cause: 2, ms: 1 }]);
  assert.equal(shared.askingNothing, 0);
});

test('"okay" after a yes or no question may ask for a change', () => {
  const after = (text) => delays([{ id: 1, t: 0, type: 'shown', where: 'ask', text }, { id: 2, t: 1, type: 'heard', text: 'Okay' }]).askingNothing;
  assert.deepEqual([after('Should the lid be round?'), after('Turn it slowly.')], [0, 1]);
});

// A look, and when what happened to it happened. Its answer changes the model unless `text` says otherwise.
const FEATURE = '{"say":"A lid."}\n{"feature":{"id":"lid","type":"extrude"}}';
const look = (id, { overtaken, reply, landed, dropped, task = 'look', text = FEATURE }) => [
  { id, t: id, type: 'request', task },
  ...Object.entries({ overtaken, reply, landed, dropped }).filter(([, t]) => t !== undefined)
    .map(([type, t], i) => ({ id: id + i + 1, t, type, cause: id, ...(type === 'reply' ? { first_ms: 1, ms: 2, text } : { task }) })),
];
const inOrder = (...some) => some.flat().sort((a, b) => a.t - b.t);
const waitRows = (events) => table([['one', delays(events)]]).split('\n').filter((l) => l.startsWith('  finished')).map((l) => l.trim().split(/ {3,}/));

test('a finished answer that was put aside waits until it lands', () => {
  const waited = look(10, { overtaken: 1000, reply: 2000, landed: 47000 });
  const atOnce = look(20, { overtaken: 1000, landed: 3000, reply: 5000 });
  const never = look(50000, { overtaken: 51000, reply: 52000 });
  assert.deepEqual(delays(inOrder(waited, atOnce, never)).tasks.look.aside, { all: 3, wait: { middle: 22500, worst: 45000 }, never: 1, notNeeded: 0 });
  assert.deepEqual(waitRows(inOrder(waited, atOnce, never)), [['finished, then waited', '22.5 / 45.0 s'], ['finished, never went in', '1 of 3'], ['finished, not needed', '0 of 3']]);
  assert.deepEqual(waitRows(never)[0], ['finished, then waited', '-']);
  assert.deepEqual(delays(look(10, { reply: 2000, landed: 30000 })).tasks.look.aside.wait, { middle: 28000, worst: 28000 }, 'begun beside another request');
});

test('an answer that was replaced or changes nothing is not one that never went in', () => {
  const aside = (...some) => delays(inOrder(...some)).tasks.look.aside;
  const old = look(10, { overtaken: 1000, reply: 2000 });
  assert.deepEqual(aside(old, look(3000, { reply: 4000 })), { all: 1, wait: null, never: 0, notNeeded: 1 });
  assert.equal(aside(old, look(3000, { reply: 4000, task: 'words' })).never, 1, 'another kind does not replace it');
  assert.equal(aside(look(10, { overtaken: 1000, reply: 2000, dropped: 3000 })).notNeeded, 1);
  assert.equal(aside(look(10, { overtaken: 1000, reply: 2000, text: '{"say":"Looks right."}\n{"note":"It has a lid"}' })).notNeeded, 1);
});

test('an answer that was not put aside has no rows about waiting', () => {
  assert.deepEqual(waitRows(look(10, { reply: 2000 })), []);
  assert.deepEqual(waitRows([...look(10, { reply: 2000 }), { id: 90, t: 2100, type: 'overtaken', task: 'rebuild', cause: 10 }]), []);
  assert.deepEqual(waitRows(look(10, { overtaken: 1000 })), [], 'never finished');
});

test('two recordings stand side by side, a cut-off last line is left out, and nothing is written', (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'talk-cad-delay-'));
  t.after(() => rmSync(root, { recursive: true }));
  const make = (name, events, end = '') => {
    const dir = path.join(root, name);
    mkdirSync(path.join(dir, 'requests'), { recursive: true });
    writeFileSync(path.join(dir, 'events.ndjson'), events.map((e) => `${JSON.stringify(e)}\n`).join('') + end);
    writeFileSync(path.join(dir, 'requests', '001.json'), JSON.stringify({ prompt: 'x'.repeat(50) }));
    return dir;
  };
  const dirs = [make('one', EVENTS), make('two', EVENTS.slice(0, 7), '{"id":12,"t":9500,"type":"heard","te')];
  const before = readdirSync(root, { recursive: true });
  const rows = execFileSync(process.execPath, [SCRIPT, ...dirs], { encoding: 'utf8' }).trimEnd().split('\n').map((l) => l.trim().split(/ {3,}/));
  assert.deepEqual(rows.slice(0, 8), [
    ['middle / worst', 'one', 'two'],
    ['first model', '5.0 s', '5.0 s'],
    ['sentence to change', '3.5 / 4.0 s', '3.5 / 4.0 s'],
    ['sentences that changed nothing', '1 of 3', '1 of 3'],
    ['asks for a change: to change', '3.5 / 4.0 s', '3.5 / 4.0 s'],
    ['asks for a change: changed nothing', '0 of 2', '0 of 2'],
    ['asks for no change', '1 of 3', '1 of 3'],
    ['rebuild', '10 / 40 ms', '6 / 10 ms'],
  ]);
  assert.deepEqual(rows.find((r) => r[0] === 'letters of the prompt'), ['letters of the prompt', '50 / 50', '-']);
  const listed = execFileSync(process.execPath, [SCRIPT, '--list', dirs[0]], { encoding: 'utf8' }).split('\n\n')[1].trimEnd().split('\n').map((l) => l.trim().split(/ {3,}/));
  assert.deepEqual(listed, [
    ['one'],
    ['asks for', 'seconds', 'changed by', 'sentence'],
    ['change', '4.0', 'words', 'It is a box'],
    ['change', '3.0', 'words', 'with a lid'],
    ['none: remark', '-', '-', 'Okay'],
  ]);
  assert.deepEqual(readdirSync(root, { recursive: true }), before);
});
