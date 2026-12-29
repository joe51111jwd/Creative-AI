// With `talk-cad-pieces` on, each piece is worked out by a request of its own after the first full pass.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bench, idle, openPage, speak, steadyCamera, test, text, until, wait } from './page.js';

openPage(`(${steadyCamera})(); localStorage.setItem('talk-cad-pieces', 'true');`);
const HOME = process.env.TALK_CAD_RECORDINGS;
const events = () => readFileSync(path.join(HOME, readdirSync(HOME).sort().at(-1), 'events.ndjson'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const block = (id, x, group, h = 10) => ({ feature: { id, ...(group && { group }), type: 'extrude', at: [x, 0, 0], depth: h, shape: { kind: 'rect', w: 20, h: 20 } } });
const peg = (id, x, group) => ({ feature: { id, ...(group && { group }), type: 'cylinder', d: 4, h: 14, at: [x, 0, 0], axis: 'Z' } });
const whole = [{ say: 'Three pieces.' }, { seen: [{ picture: 1, side: 'front', open: false, pieces: ['base', 'lid', 'arm'], sure: true, boxes: { lid: [0.2, 0.2, 0.4, 0.4] } }] }, block('base', 0), block('lid', 20, 'top'), block('arm', 40, 'side')];
const asked = () => bench.asked.filter((a) => a.piece);
const kept = () => bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part.features.map((f) => f.id));
const has = (...ids) => until((want) => {
  const have = JSON.parse(localStorage.getItem('talk-cad'))?.part.features.map((f) => f.id) ?? [];
  return want.every((id) => have.includes(id));
}, ids);
async function sent(count) {
  for (let i = 0; i < 180 && asked().length < count; i++) await wait(50);
  assert.equal(asked().length, count);
}
// Turned to another side, because a scene that stands still is not kept a second time.
async function turn() {
  await bench.page.evaluate(() => (window.side = (window.side + 1) % 4));
  await until(() => document.querySelectorAll('#views button').length > 0);
}
async function newPart() {
  await bench.page.click('#new');
  await turn();
}
async function begin(pieces) {
  bench.asked.length = 0;
  bench.pieces = pieces;
  bench.looks = [whole];
  bench.answers = [[{ say: 'A rough block.' }, block('base', 0)]];
  await speak('It is a small box with a lid and an arm.');
  await sent(3);
}

test('three pieces are asked for together, the quickest shows first, and words go ahead', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  await turn();
  await begin({
    base: [{ wait: 7000 }, { say: 'The base.' }, block('base', 0, undefined, 12), peg('base_peg', 0)],
    lid: [{ wait: 1200 }, { say: 'The lid.' }, peg('lid_peg', 20, 'top'), block('base', 0, undefined, 99)],
    arm: [{ wait: 3000 }, peg('arm_peg', 40, 'side'), new Error('it broke off')],
  });
  assert.deepEqual(asked().map((a) => a.piece).sort(), ['arm', 'base', 'lid']);
  const at = asked().map((a) => a.at);
  assert.ok(Math.max(...at) - Math.min(...at) < 1000, 'none waited for another');
  assert.ok(asked().every((a) => a.images >= 2 && /MODEL: the current CAD model/.test(a.prompt)));

  const cut = asked().filter((a) => /This piece, cut from a picture/.test(a.prompt));
  assert.deepEqual(cut.map((a) => a.piece), ['lid'], 'only the lid has a box');

  bench.answers = [[{ say: 'A taller base.' }, block('base', 0, undefined, 30)]];
  await speak('Make the base much taller, up to my thumb.');
  await until(() => document.querySelector('#said').textContent === 'A taller base.');
  assert.ok(!(await kept()).includes('base_peg'), 'the words did not wait for the slowest piece');
  await has('lid_peg');
  assert.ok(!(await kept()).includes('base_peg'), 'the lid shows before the base is ready');
  await has('base_peg');
  const { features } = await bench.page.evaluate(() => JSON.parse(localStorage.getItem('talk-cad')).part);
  assert.equal(features.find((f) => f.id === 'base').depth, 30, 'what they asked for meanwhile is kept');
  assert.deepEqual(features.find((f) => f.id === 'arm'), block('arm', 40, 'side').feature);
  assert.ok(!features.some((f) => f.id === 'arm_peg'), 'a piece that failed stays as it was');
  assert.equal(await text('#said'), 'A taller base.');
});

test('each request is recorded with its piece', async () => {
  const requests = events().filter((e) => e.type === 'request' && e.task === 'piece');
  assert.deepEqual(requests.map((e) => e.piece).sort(), ['arm', 'base', 'lid']);
  assert.equal(new Set(requests.map((e) => e.file)).size, 3);
  assert.ok(events().some((e) => e.type === 'error' && e.where === 'Piece arm'));
  assert.ok(events().some((e) => e.type === 'line' && e.result === 'refused' && e.line.feature?.id === 'base'));
});

test('one undo takes back one piece', async () => {
  await idle();
  await bench.page.click('#undo');
  await until(() => !JSON.parse(localStorage.getItem('talk-cad')).part.features.some((f) => f.id === 'base_peg'));
  assert.ok((await kept()).includes('lid_peg'));
});

test('Undo and New part end the pieces still being worked out', async () => {
  const slow = { base: [{ wait: 2500 }, peg('base_peg', 0)], lid: [{ wait: 2500 }, peg('lid_peg', 20, 'top')], arm: [{ wait: 2500 }, peg('arm_peg', 40, 'side')] };
  for (const button of ['#undo', '#new']) {
    await newPart();
    await begin(slow);
    await bench.page.click(button);
    await wait(3500);
    assert.ok(!(await kept()).some((id) => id.endsWith('_peg')), button);
  }
});

test('Compare waits until the pieces are in', async () => {
  await newPart();
  await begin({ base: [{ wait: 2500 }, peg('base_peg', 0)], lid: [peg('lid_peg', 20, 'top')], arm: [peg('arm_peg', 40, 'side')] });
  const before = bench.asked.length;
  await bench.page.click('#compare');
  await until(() => document.querySelector('#said').textContent === 'I will compare it after this.');
  assert.equal(bench.asked.length, before);
  await has('base_peg');
  for (let i = 0; i < 100 && bench.asked.length === before; i++) await wait(50);
  assert.match(bench.asked[before].prompt, /They asked whether the model matches the real part/);
  await idle();
});

test('with the setting off no piece is asked for', async () => {
  await newPart();
  await bench.page.evaluate(() => localStorage.removeItem('talk-cad-pieces'));
  bench.asked.length = 0;
  bench.looks = [whole];
  bench.answers = [[{ say: 'A rough block.' }, block('base', 0)]];
  await speak('It is a small box with a lid and an arm.');
  await has('arm');
  await idle();
  await wait(1000);
  assert.equal(asked().length, 0);
  assert.deepEqual(bench.errors, ['Failed to load resource: net::ERR_INCOMPLETE_CHUNKED_ENCODING'], 'only the answer that was broken off');
});

test('Stop waits for the pieces, and pressing it again ends them', async () => {
  await bench.page.evaluate(() => localStorage.setItem('talk-cad-pieces', 'true'));
  await newPart();
  await begin({ base: [{ wait: 6000 }, peg('base_peg', 0)], lid: [{ wait: 6000 }, peg('lid_peg', 20, 'top')], arm: [{ wait: 6000 }, peg('arm_peg', 40, 'side')] });
  await bench.page.click('#stop-recording');
  await wait(1000);
  assert.match(await text('#stop-recording'), /Finishing the model/);
  await bench.page.click('#stop-recording');
  await until(() => document.querySelector('#stage').dataset.mode === 'idle');
  await wait(6000);
  assert.ok(!(await kept()).some((id) => id.endsWith('_peg')));
});
