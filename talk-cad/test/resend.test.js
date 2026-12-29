import { test } from './part.js';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { resend } from '../scripts/resend.mjs';
import { loadKernel } from './load-kernel.js';
import { movementText } from '../src/movement.js';
import { GUIDE, buildPrompt } from '../src/prompt.js';
import { emptyPart, modelText } from '../src/model.js';

const dir = mkdtempSync(path.join(tmpdir(), 'talk-cad-resend-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));

const box = (id, more) => ({ id, type: 'extrude', axis: '+Z', at: [0, 0, 0], shape: { kind: 'rect', w: 60, h: 30 }, depth: 20, ...more });
const HOLLOW = box('arm', { group: 'top', hollow: { t: 2, open: '-Z' } });
const SPRING = { id: 'coil', type: 'spring', axis: '+Z', at: [0, 0, 5], d: 8, wire: 1, h: 10, turns: 4 };
const part = { name: 'Stapler', params: {}, features: [box('arm', { group: 'top' })], joints: [], notes: [] };
const request = {
  part, unfinished: [], report: { empty: false, box: [[-30, -15, 0], [30, 15, 20]], volume: 36000, pieces: 1, problems: [] },
  talk: [{ who: 'claude', text: 'Hold it up.' }, { who: 'person', text: 'The arm is hollow', fresh: true }],
  pictures: [{ file: 'requests/004-1.jpg', text: 'The camera right now.' }, { file: 'requests/004-2.jpg', text: 'MODEL: the current CAD model from four sides. Not a photo.' }],
  task: 'words', lastAsk: 'How long is it?', asks: ['How long is it?'], units: 'in', effort: 'low', sent: true, prompt: 'OLD PROMPT',
};

const folder = path.join(dir, 'recording');
mkdirSync(path.join(folder, 'requests'), { recursive: true });
const save = (number, value) => writeFileSync(path.join(folder, 'requests', `${number}.json`), JSON.stringify(value));
save('004', request);
save('005', { ...request, task: 'piece' });
save('006', { ...request, pictures: [{ file: 'requests/006-1.jpg', text: 'Gone.' }] });
writeFileSync(path.join(folder, 'requests', '004-1.jpg'), 'camera');
writeFileSync(path.join(folder, 'requests', '004-2.jpg'), 'old model');

const base64 = (text) => Buffer.from(text).toString('base64');
const files = () => readdirSync(folder, { recursive: true }).sort().map((f) => [f, statSync(path.join(folder, f)).mtimeMs]);
const openSheet = async () => async (report, p) => base64(`drawn ${p.features.map((f) => `${f.id}${f.hollow ? ' hollow' : ''}`).join(', ')}`);

// A stand-in for Claude that gives its answers in turn, the last one again and again.
function standIn(...answers) {
  const asked = [];
  const ask = async (given) => {
    const answer = answers[Math.min(asked.length, answers.length - 1)];
    asked.push(given);
    if (answer instanceof Error) throw answer;
    return answer.map((line) => JSON.stringify(line)).join('\n');
  };
  return { ask, asked };
}

test('a saved request goes out with the instructions and the drawing of today', async () => {
  const before = files();
  const out = path.join(dir, 'out');
  const { ask, asked } = standIn([{ say: 'Hollow now.' }, { feature: HOLLOW }]);
  const { text } = await resend({ folder, numbers: ['004'], runs: 2, out, ask, openSheet });

  const run = (n) => `004 run ${n}\n  hollow: top (arm)\n  inside solid material or sticking out: nothing\n  could not be built: nothing`;
  assert.equal(text, `${run(1)}\n\n${run(2)}`);
  assert.equal(asked.length, 2);
  const [{ prompt, images, effort }] = asked;
  assert.ok(prompt.startsWith(GUIDE) && !prompt.includes('OLD PROMPT'));
  assert.match(prompt, /NEW words:\nThe arm is hollow/);
  assert.match(prompt, /they mean inches/);
  assert.match(prompt, /1\. The camera right now\.\n2\. MODEL: the current CAD model from six sides\. Not a photo\./);
  assert.deepEqual(images, [base64('camera'), base64('drawn arm')]);
  assert.equal(effort, 'low');
  const saved = (name) => readFileSync(path.join(out, `recording-004-${name}`), 'utf8');
  for (const n of [1, 2]) {
    assert.equal(saved(`${n}-before.jpg`), 'drawn arm');
    assert.equal(saved(`${n}-after.jpg`), 'drawn arm hollow');
  }
  assert.deepEqual(files(), before, 'the recording is as it was');
});

test('what is wrong gets one repair, and what is left is told', async () => {
  const wrong = [{ say: 'A spring.' }, { feature: SPRING }, { feature: { ...HOLLOW, id: 'lid', depth: 'nowhere' } }];
  const { ask, asked } = standIn(wrong);
  const { text } = await resend({ folder, numbers: ['004'], runs: 1, out: path.join(dir, 'wrong'), ask, openSheet });
  assert.deepEqual(asked.map((a) => [a.images.length, a.effort]), [[2, 'low'], [0, 'medium']]);
  assert.match(asked[1].prompt, /error in "lid"/);
  assert.doesNotMatch(asked[1].prompt, /NEW words:/);
  assert.match(text, /hollow: nothing\n/);
  assert.match(text, /sticking out: "coil" lies inside the solid of "arm"/);
  assert.match(text, /could not be built: "lid": /);
});

test('an answer that is given up is told', async () => {
  const { ask } = standIn(Object.assign(new Error('Claude printed nothing for 30 seconds'), { code: 'slow' }));
  const { text } = await resend({ folder, numbers: ['004'], runs: 1, out: path.join(dir, 'slow'), ask, openSheet });
  assert.match(text, /no whole answer, words: Claude printed nothing/);
});

test('at most four runs go at a time', async () => {
  let [now, most] = [0, 0];
  const ask = async () => {
    most = Math.max(most, ++now);
    await new Promise((done) => setTimeout(done, 30));
    now--;
    return '{"say":"Fine."}';
  };
  const { runs } = await resend({ folder, numbers: ['004'], runs: 6, out: path.join(dir, 'many'), ask, openSheet });
  assert.equal(runs.length, 6);
  assert.ok(most <= 4, `${most} at once`);
});

test('a part made from words alone goes out as one, also in the repair and without pictures', async () => {
  const WORDS_ALONE = /MADE FROM WORDS ALONE/;
  const alone = { ...request, part: emptyPart(), report: null, pictures: [], real: false };
  const { real, ...older } = alone;
  const wrong = [{ feature: box('lid', { depth: 'nowhere' }) }];
  const go = async (value) => {
    save('010', value);
    const { ask, asked } = standIn(wrong, [{ feature: box('lid') }]);
    const { text, runs } = await resend({ folder, numbers: ['010'], runs: 1, out: path.join(dir, 'alone'), ask, openSheet });
    assert.deepEqual(asked.map((a) => a.images), [[], []], 'the answer and its repair');
    assert.match(text, /could not be built: nothing/);
    assert.deepEqual(runs[0].part.features.map((f) => f.id), ['lid']);
    return asked.map((a) => a.prompt);
  };
  for (const prompt of await go(alone)) assert.match(prompt, WORDS_ALONE);
  for (const prompt of await go(older)) assert.doesNotMatch(prompt, WORDS_ALONE);
});

const movement = path.join(dir, 'movement-00-12.0.jpg');
writeFileSync(movement, 'six frames');

const HINGE = { id: 'arm_turn', group: 'arm', axis: '+Y', at: [-30, 0, 0], min: 0, max: 40, now: 10 };
const SLIDE = { id: 'tray_slide', type: 'slide', group: 'tray', axis: '-X', min: 0, max: 25, now: 0 };
const moving = { ...part, features: [box('arm', { group: 'arm' }), box('tray', { group: 'tray', at: [0, 0, -30] })], joints: [HINGE] };
const [CAMERA, MODEL] = request.pictures;
save('007', { ...request, part: moving, pictures: [CAMERA, { ...CAMERA, text: 'A closer cut of that same picture, around the part, for small details.' }, { ...CAMERA, text: 'The arm, as they showed it earlier.' }, MODEL] });
save('008', { ...request, pictures: [CAMERA, ...Array(5).fill({ ...CAMERA, text: 'Another side of the part.' })] });

test('without a movement exactly the saved request goes out, and no joints are told', async () => {
  const { ask, asked } = standIn([{ say: 'Fine.' }]);
  const { text, runs } = await resend({ folder, numbers: ['004'], runs: 1, out: path.join(dir, 'plain'), ask, openSheet });
  const report = (await loadKernel()).build(part, { fine: true });
  const { talk, unfinished, task, lastAsk, asks, units } = request;
  assert.equal(asked[0].prompt, buildPrompt({ part, talk, unfinished, pictures: [CAMERA.text, modelText(part)], report, task, lastAsk, asks, units }));
  assert.deepEqual(asked[0].images, [base64('camera'), base64('drawn arm')]);
  assert.doesNotMatch(text, /joints/);
  assert.equal('moves' in runs[0], false);
});

test('a movement goes out once, as in the app, and the joints before and after are told', async () => {
  const before = files();
  const answer = [{ joint: { ...HINGE, max: 70, now: 60 } }, { joint: SLIDE }, { tie: { id: 'push', joints: ['arm_turn', 'tray_slide'], ratio: 0.25 } }, { feature: box('lid', { depth: 'nowhere' }) }];
  const { ask, asked } = standIn(answer, [{ say: 'Mended.' }]);
  const { text, runs } = await resend({ folder, numbers: ['007'], runs: 1, out: path.join(dir, 'moved'), movement, ask, openSheet });

  assert.equal(asked.length, 2, 'the answer and its repair');
  const [{ prompt, images }, repair] = asked;
  assert.deepEqual(images, ['camera', 'camera', 'six frames', 'camera', 'drawn arm, tray'].map(base64));
  assert.equal(prompt.split(`3. ${movementText('it goes like this')}`).length, 2);
  assert.match(prompt, /NEW words:\nThe arm is hollow\nit goes like this\n/);
  assert.match(prompt, /WHEN ONE PIECE MOVES ANOTHER/);
  assert.deepEqual(repair.images, []);
  assert.doesNotMatch(repair.prompt, /NEW words:|A MOVEMENT picture, for/);

  assert.ok(text.includes('  joints before:\n    arm_turn: hinge, group arm, axis +Y, point [-30, 0, 0], min 0, max 40, now 10\n  joints after:\n    arm_turn: hinge, group arm, axis +Y, point [-30, 0, 0], min 0, max 70, now 60\n    tray_slide: slide, group tray, axis -X, min 0, max 25, now 15\n    tie push: joints arm_turn and tray_slide, ratio 0.25'), text);
  assert.deepEqual(runs[0].moves.before, { joints: [HINGE], ties: [] });
  assert.deepEqual(files(), before, 'the recording is as it was');
});

test('a movement takes the place of the last picture when there are six', async () => {
  const { ask, asked } = standIn([{ say: 'Fine.' }]);
  const { text } = await resend({ folder, numbers: ['008'], runs: 1, out: path.join(dir, 'full'), movement, ask, openSheet });
  assert.deepEqual(asked[0].images, ['camera', 'six frames', ...Array(4).fill('camera')].map(base64));
  assert.match(text, /joints before: none\n  joints after: none/);
});

test('a movement makes a part from words alone a real one, as starting the camera does', async () => {
  save('011', { ...request, pictures: [], real: false });
  const { ask, asked } = standIn([{ say: 'Fine.' }]);
  await resend({ folder, numbers: ['011'], runs: 1, out: path.join(dir, 'shown'), movement, ask, openSheet });
  assert.deepEqual(asked[0].images, [base64('six frames')]);
  assert.doesNotMatch(asked[0].prompt, /MADE FROM WORDS ALONE/);
});

test('requests that never carry a movement are refused', async () => {
  const { ask, asked } = standIn([]);
  const out = path.join(dir, 'refused');
  const go = (more) => resend({ folder, numbers: ['009'], out, movement, ask, openSheet, ...more });
  for (const task of ['rough', 'repair', 'judge']) {
    save('009', { ...request, task });
    await assert.rejects(go(), new RegExp(`009 has the task "${task}", which never carries a movement`));
  }
  await assert.rejects(go({ numbers: ['005'] }), /one piece only/);
  save('009', { ...request, pictures: [CAMERA, { ...CAMERA, text: 'A closer cut of picture 1, for small details and for reading a ruler.' }] });
  await assert.rejects(go(), /without the camera/);
  await assert.rejects(go({ numbers: ['004'], movement: path.join(dir, 'gone.jpg') }), /no movement picture .*gone\.jpg/);
  await assert.rejects(go({ numbers: ['004'], out: path.join(folder, 'resend') }), /inside the recording/);
  assert.equal(existsSync(out), false);
  assert.equal(asked.length, 0);
});

test('it refuses to write in the recording, and requests it cannot send', async () => {
  const before = files();
  const { ask, asked } = standIn([]);
  const out = path.join(dir, 'never');
  const go = (more) => resend({ folder, numbers: ['004'], out, ask, openSheet, ...more });
  await assert.rejects(go({ out: path.join(folder, 'resend') }), /inside the recording/);
  await assert.rejects(go({ numbers: ['004', '099'] }), /no request "099"/);
  await assert.rejects(go({ numbers: ['005'] }), /one piece only/);
  await assert.rejects(go({ numbers: ['006'] }), /006-1\.jpg of request 006 is missing/);
  await assert.rejects(go({ runs: 0 }), /--runs/);
  assert.equal(existsSync(out), false);
  assert.equal(asked.length, 0);
  assert.deepEqual(files(), before);
});
