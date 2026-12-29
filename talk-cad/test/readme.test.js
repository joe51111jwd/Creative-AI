// The README's list of what you can do: each thing once, and every sentence it gives is one the app knows.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { asOpenOrClose, fileAsked, filesAsked, movesTogether, nameToSave, openedPartly, pieceFileAsked, plainWords, resetAsked, slidTo, turnedPartly, turnedTo, turnedUpOrDown, withThe } from '../src/model.js';
import { aimAsked } from '../src/aim.js';
import { centerAsked, closerAsked, fitAsked, insideAsked, overAsked, sideShown, turnAsked, viewAsked } from '../src/sides.js';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const entries = [...read('README.md').matchAll(/^- \*\*(.+?):\*\* (.+)$/gm)].map(([, name, text]) => ({ name, text }));

test('the README says each thing you can do once', () => {
  const names = entries.map(({ name }) => name);
  assert.ok(names.length > 5);
  assert.deepEqual(names, [...new Set(names)]);
});

// Combining changes can leave two versions of one point or row, which then say different things.
const twice = (names) => names.filter((name, i) => names.indexOf(name) !== i);

test('no list in the README has two points that start with the same bold words, or without bold ones the same four words', () => {
  const lists = read('README.md').match(/(?:^- .*\n?)+/gm).map((list) => list.trim().split('\n'));
  assert.ok(lists.some((points) => points.some((point) => point.startsWith('- **Stop and save**'))));
  const start = (point) => point.match(/^- \*\*(.+?):?\*\*/)?.[1] ?? point.split(' ').slice(1, 5).join(' ');
  for (const points of lists) assert.deepEqual(twice(points.map(start)), []);
});

test('no two paragraphs or list items of the README begin with the same 60 letters', () => {
  const readme = read('README.md');
  const written = (text) => text.replace(/^```[\s\S]*?^```$/gm, '').split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('|'));
  const doubled = (text) => twice(written(text).map((line) => line.slice(0, 60)));
  assert.deepEqual(doubled(readme), []);
  for (const line of written(readme)) assert.deepEqual(doubled(`${readme}\n${line}\n`), [line.slice(0, 60)]);
});

test('the README has one table row for each file', () => {
  const files = [...read('README.md').matchAll(/^\| (`[^|]+) \|/gm)].flatMap(([, cell]) => [...cell.matchAll(/`(?:src\/)?([\w-]+\.js)`/g)].map(([, file]) => file));
  assert.ok(files.includes('shades.js') && files.includes('viewer.js'));
  assert.deepEqual(twice(files), []);
});

test('what the README says you can say to the 3D view, about reading aloud, and to save a file, is matched by the code', () => {
  const table = [...read('src/app.js').matchAll(/^const (?:WHOLE_)?COMMANDS = \[\n([\s\S]*?)^\];/gm)].map(([, rows]) => rows).join('');
  const patterns = [...table.matchAll(/^ {2}\[\/(\^.+?\$)\/, /gm)].map(([, source]) => new RegExp(source));
  assert.ok(patterns.length > 5);
  const part = { name: 'Box', params: {}, features: [{ id: 'cover', group: 'lid' }, { id: 'base', group: 'base' }], joints: [{ id: 'lid', group: 'lid', type: 'hinge', axis: 'Y', at: [0, 0, 0], min: 0, max: 90, now: 0 }] };
  const sliding = { ...part, features: [{ id: 'tray', group: 'tray' }], joints: [{ id: 'tray_slide', group: 'tray', type: 'slide', axis: '+X', min: 0, max: 40, now: 0 }] };
  const turns = ['crank', 'elbow', 'wrist', 'arm'];
  const turning = { ...part, features: turns.map((group) => ({ id: group, group })), joints: turns.map((group) => ({ ...part.joints[0], id: `${group}_hinge`, group })) };
  const upright = { ...part, features: [{ id: 'base', group: 'base' }], joints: [{ ...part.joints[0], id: 'base_turn', group: 'base', axis: '+Z' }] };
  const gripping = { ...turning, features: ['arm', 'gripper'].map((group) => ({ id: group, group, type: 'extrude' })), joints: [turning.joints[3], { ...turning.joints[0], id: 'gripper_tilt', group: 'gripper', on: 'arm' }] };
  const known = (words) => fileAsked(words) || filesAsked(words) || nameToSave(words) || pieceFileAsked(words, part) || viewAsked(words) || turnAsked(words) || overAsked(words) || fitAsked(words) || closerAsked(words, words, part) || centerAsked(words) || insideAsked(words) || sideShown(words) || openedPartly(words, part) || slidTo(words, sliding) || turnedTo(words, turning) || movesTogether(words, (said) => turnedTo(said, turning)) || turnedTo(words, upright) || turnedPartly(words, turning) || turnedUpOrDown(words, turning, () => [[10, 0, 0], [30, 5, 5]]) || aimAsked(words, gripping) || resetAsked(words, part) || patterns.some((p) => p.test(asOpenOrClose(withThe(words, words, part) ?? words, part)));
  assert.ok(!known('open sesame'));
  for (const name of ['Turn it', 'Look closer', 'Open it', 'Look inside', 'Take it apart', 'Hear it', 'Mute it', 'Save it']) {
    const said = [...entries.find((e) => e.name === name).text.matchAll(/"([^"]+)"/g)].map(([, words]) => words);
    assert.ok(said.length > 1, name);
    for (const words of said) assert.ok(known(plainWords(words)), `${name}: "${words}"`);
  }
  // Only Claude can make these, so no command of the page may catch them.
  const asked = [...entries.find((e) => e.name === 'Ask for a thread or letters').text.matchAll(/"([^"]+)"/g)].map(([, words]) => words);
  assert.ok(asked.length > 1);
  for (const words of asked) assert.ok(!known(plainWords(words)), words);
});

test('both notes name the voice among what may leave the computer', () => {
  const building = read('README.md').split('\n').find((line) => line.startsWith('- **Building**'));
  for (const text of [building, read('RECORDINGS.md')]) assert.match(text, /voice[^.]* to its maker/);
});
