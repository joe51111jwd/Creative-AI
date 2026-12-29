// The accuracy check with a stand-in for Claude: what is sent with and without pictures.
// It opens a browser through 'playwright', so it runs with the page tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { chromium } from 'playwright';
import { checkPictures, newSides } from '../scripts/check-pictures.mjs';
import { CASES } from '../scripts/eval-cases.mjs';
import { limitedRun } from '../scripts/limited-run.mjs';
import { TRUE_POSE, WORDS_ALONE } from '../scripts/verdict.mjs';
import { emptyPart } from '../src/model.js';
import { movementText } from '../src/movement.js';
import { UNSAID_MOVEMENT, buildPrompt } from '../src/prompt.js';

const dir = mkdtempSync(path.join(tmpdir(), 'talk-cad-eval-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));
const out = path.join(dir, 'out');
const script = fileURLToPath(new URL('../scripts/eval.mjs', import.meta.url));

// Writes down every request, and answers each with the same cylinder. As "opus" it adds a wider
// one, and a step that needs a repair, and it talks, asks and names the first photo. Asked to judge, it says the earlier model was better.
writeFileSync(path.join(dir, 'claude'), `#!${process.execPath}
let sent = '';
const model = process.argv[process.argv.indexOf('--model') + 1];
const began = Date.now();
let waited; // how long it was there before it was asked
process.stdin.on('data', (d) => { waited ??= Date.now() - began; sent += d; }).on('end', () => {
  if (!sent) return;
  const { content } = JSON.parse(sent).message;
  const text = content.at(-1).text;
  require('node:fs').appendFileSync(process.env.REQUESTS, JSON.stringify({ model, waited, images: content.length - 1, whole: require('node:crypto').hash('sha256', sent), text }) + '\\n');
  const say = (event) => console.log(JSON.stringify({ type: 'stream_event', event }));
  const steps = [{ id: 'a', type: 'cylinder', d: 40, h: 10 }];
  if (model === 'opus') steps.push({ id: 'b', type: 'cylinder', d: 60, h: 10 }, { id: 'c', type: 'nonsense' });
  const lines = text.includes('{"better":"before"}') ? [{ better: 'before' }] : [...(model === 'opus' ? [{ say: 'Opus was here' }, { seen: [{ picture: 1, side: 'top', open: false, pieces: [], sure: true }] }, { ask: 'Did Opus ask?' }] : []), ...steps.map((feature) => ({ feature }))];
  say({ delta: { type: 'text_delta', text: lines.map((line) => JSON.stringify(line)).join('\\n') } });
  say({ delta: { stop_reason: 'end_turn' } });
});
`);
chmodSync(path.join(dir, 'claude'), 0o755);

let started = 0;
async function run(name, ...options) {
  const file = path.join(dir, `requests-${name}-${++started}`); // its own, as a run adds to what is there
  const env = { ...process.env, PATH: `${dir}${path.delimiter}${process.env.PATH}`, REQUESTS: file };
  const { stdout } = await promisify(execFile)(process.execPath, [script, name, '--out', out, ...options], { env });
  assert.ok(existsSync(file), stdout);
  const requests = readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).map(({ model, waited, images, whole, text }) => ({
    model,
    whole, // the same for two requests with the same words and pictures
    waited,
    images,
    invented: text.includes('MADE FROM WORDS ALONE'),
    asked: askedIn(text),
    words: /\nNEW words:\n(.*)/.exec(text)?.[1],
    pictures: [...text.split(/---- PICTURES ----|The pictures:/)[1].split('---- NOW ----')[0].matchAll(/^\d+\. (.*)/gm)].map((m) => m[1]),
  }));
  return { requests, stdout };
}
const askedIn = (prompt) => prompt.split('---- NOW ----')[1];
const isModel = (text) => text.startsWith('MODEL');
const row = (file) => JSON.parse(readFileSync(path.join(out, file), 'utf8'))[0];

const photo = (id, side, more) => ({ id, named: side && { side, open: false, sure: true, ...more } });
const oneEach = (photos) => photos.map((p) => ({ photos: [p] }));
const ids = (sent) => sent.map((p) => p.photo.id);

test('the check gets every different side before any comes twice, and no empty picture', () => {
  const photos = [photo(1, 'bottom'), photo(2, 'left'), photo(3, null), photo(4, 'top', { sure: false }), photo(5, 'front'), photo(6, 'front'), photo(7, null), photo(8, 'front')];
  const sent = checkPictures(oneEach(photos));
  assert.deepEqual(ids(sent), [8, 2, 1, 4, 6], 'five, as the MODEL picture is the sixth');
  assert.deepEqual(sent.map((p) => p.side), ['front', 'left', 'bottom', 'top?', 'front']);
  assert.equal(sent[0].text, 'The camera right now. This side was seen as the front, closed.');
  assert.equal(sent[3].text, 'Another side of the part, seen as the top, closed, but not sure.');
  assert.deepEqual(ids(checkPictures(oneEach(photos), { model: false })), [8, 2, 1, 4, 6, 5], 'without a model there is room for one more');
});

test('sides shown early on are not crowded out of the check by newer pictures of one side', () => {
  const photos = [photo(1, 'back'), photo(2, 'inside', { open: true }), photo(3, undefined), ...[4, 5, 6, 7, 8].map((id) => photo(id, 'front'))];
  assert.deepEqual(ids(checkPictures(oneEach(photos))), [8, 2, 1, 3, 7]);
  assert.deepEqual(checkPictures(oneEach([photo(1, null)])), []);
});

test('the check starts with the first photo of the last turn, which is its newest', () => {
  const first = { photos: [photo('a0', 'back'), photo('a1', 'back')] };
  const last = { photos: [photo('b0', 'front'), photo('b1', 'left'), photo('b2', 'left')] };
  const sent = checkPictures([first, last]);
  assert.deepEqual(ids(sent), ['b0', 'b1', 'a0', 'b2', 'a1'], 'of two pictures of one side the newer goes first, too');
  assert.match(sent[0].text, /^The camera right now\./);
  last.photos[0].named = null;
  assert.equal(ids(checkPictures([first, last]))[0], 'b1', 'the next newest when that one is empty');
});

const NEW = 'A new side of the part, not studied yet.';

test('new sides without words go newest first, with the last side Claude was sure of', () => {
  const kept = (id, seconds, side, more) => ({ ...photo(id, side, more), kept: seconds * 1000 });
  const texts = (turns) => newSides(turns).map((p) => [p.photo.id, p.text]);
  const first = { photos: [kept(2, 8), kept(1, 4)] };
  const next = { photos: [kept(4, 16), kept(3, 12)] };
  assert.deepEqual(texts([first]), [[2, `${NEW} Taken 4 s after the side kept before it.`], [1, `${NEW} Shown first: this side is the front.`]]);
  first.photos = [kept(2, 8, 'left', { sure: false }), kept(1, 4, 'front')];
  assert.deepEqual(texts([first, next]), [
    [4, `${NEW} Taken 4 s after the side kept before it.`],
    [3, `${NEW} Taken 4 s after the side kept before it.`],
    [1, 'The picture before it, 12 s earlier, seen as the front.'],
  ]);
  first.photos = [kept(2, 8, null), kept(1, 4, null)];
  assert.equal(texts([first, next])[1][1], `${NEW} Shown first: this side is the front.`, 'empty pictures do not count');
  assert.deepEqual(newSides([{ photos: [] }]), []);
});

// A stand-in for one run of the check. It can wait, or compute without hearing anything, as scoring does.
async function standIn(name, body, limits) {
  const file = path.join(dir, `${name}.mjs`);
  const result = path.join(dir, `${name}.row.json`);
  writeFileSync(file, `import { writeFileSync } from 'node:fs';
import { enter } from ${JSON.stringify(new URL('../scripts/limited-run.mjs', import.meta.url).href)};
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const compute = (ms) => { for (const end = Date.now() + ms; Date.now() < end;); };
const row = () => writeFileSync(${JSON.stringify(result)}, '{}');
console.log('started');
${body}
`);
  const log = await limitedRun([file], limits, 200);
  return { log, scored: existsSync(result) };
}

test('scoring does not count towards the limit for modelling, not even between two turns', async () => {
  const { log, scored } = await standIn('slow-scoring', "await enter('scoring'); compute(4000); await enter('modelling'); await wait(50); await enter('scoring'); compute(4000); row();", { modelling: 6000, scoring: 60000 });
  assert.equal(log, 'started\n');
  assert.ok(scored);
});

test('a run that never ends modelling is stopped, and says so', async () => {
  const { log, scored } = await standIn('endless-modelling', 'await wait(60000); row();', { modelling: 1500, scoring: 60000 });
  assert.match(log, /modelling took too long: stopped after 1\.5 s of it\n$/);
  assert.ok(!scored);
});

test('the time for modelling is for all turns together', async () => {
  const { log } = await standIn('many-turns', "for (;;) { await wait(100); await enter('scoring'); await enter('modelling'); }", { modelling: 1500, scoring: 60000 });
  assert.match(log, /modelling took too long: stopped after 1\.5 s of it\n$/);
});

test('a run that hangs while scoring is stopped too, even when it does not listen', async () => {
  const { log, scored } = await standIn('endless-scoring', "process.on('SIGTERM', () => {}); await enter('scoring'); compute(60000); row();", { modelling: 30000, scoring: 500 });
  assert.equal(log, 'started\nscoring took too long: stopped after 0.5 s of it\n');
  assert.ok(!scored);
});

test('with --no-pictures all the words go in order, with no picture but the model', async () => {
  const names = ['shape-stepped-pulley', 'shape-spoon', 'bracket-spoken']; // "told" in a list, "told" in one text, and none
  const runs = await Promise.all(names.map((name) => run(name, '--no-pictures', '--check', 'low')));
  for (const [i, { requests, stdout }] of runs.entries()) {
    const c = CASES.find((o) => o.name === names[i]);
    const words = [c.told ?? c.turns.map((t) => t.say)].flat();
    assert.deepEqual(requests.map((r) => r.words).filter(Boolean), words);
    assert.equal(requests.length, words.length + 2, 'the words, filling in the sketch, and the check');
    assert.ok(requests.every((r) => r.invented), 'each as the app asks without a camera');
    for (const [k, task] of ['rough', 'fill'].entries()) assert.equal(requests[k].asked, askedIn(buildPrompt({ part: emptyPart(), talk: [{ who: 'person', text: words[0], fresh: !k }], task, real: false })), task);
    assert.equal(requests[0].images, 0);
    for (const r of requests.slice(1)) {
      assert.equal(r.images, 1);
      assert.ok(r.pictures.length === 1 && isModel(r.pictures[0]), r.pictures.join());
    }
    assert.match(stdout, /words only/);
    assert.ok(requests.every((r) => r.model === 'sonnet'), 'the check goes to the usual model, too');
    assert.equal(JSON.parse(readFileSync(path.join(out, `${names[i]}-words-1.row.json`), 'utf8'))['check by'], 'sonnet');
    assert.equal(JSON.parse(readFileSync(path.join(out, `${names[i]}-words-1.row.json`), 'utf8')).instructions, WORDS_ALONE);
  }
});

test('with --at-once 1 a case starts when the one before it is done', async () => {
  const names = ['shape-stepped-pulley', 'shape-spoon'];
  const { requests } = await run(names[0], names[1], '--no-pictures', '--at-once', '1');
  const words = CASES.filter((c) => names.includes(c.name)).flatMap((c) => c.told ?? c.turns.map((t) => t.say));
  assert.deepEqual(requests.map((r) => r.words).filter(Boolean), words);
});

test('a bad --at-once stops with a clear message', async () => {
  for (const bad of ['0', 'two', '1.5', '']) {
    await assert.rejects(promisify(execFile)(process.execPath, [script, 'shape-spoon', '--out', out, `--at-once=${bad}`]), (err) => {
      assert.equal(err.code, 1);
      assert.equal(err.stderr.trim(), `--at-once takes a whole number from 1 up, not "${bad}".`);
      return true;
    });
  }
});

test('--cut and --whole do not go together', async () => {
  await assert.rejects(promisify(execFile)(process.execPath, [script, 'shape-spoon', '--out', out, '--cut', '--whole']), (err) => {
    assert.equal(err.stderr.trim(), 'Give --cut or --whole, not both.');
    return true;
  });
});

test('with pictures the photos go along, and the results of both are kept', async () => {
  const name = 'shape-stepped-pulley';
  const { requests } = await run(name);
  assert.deepEqual(requests.map((r) => r.words).filter(Boolean), ['can you model this']);
  assert.deepEqual(requests.map((r) => r.pictures.filter((p) => !isModel(p)).length), [1, 2, 2]);
  assert.deepEqual(requests.map((r) => r.images), [1, 3, 3]);
  assert.ok(requests.every((r) => !r.invented), 'there is a real part');
  assert.equal(row('rows.json').given, 'whole pictures, brightened');
  assert.equal(row('rows.json').instructions, undefined);
  for (const key of ['pose', 'as posed']) assert.equal(row('rows.json')[key], undefined, `${key} is only for things with joints`);
  for (const from of ['side', 'front', 'above']) assert.ok(row('rows.json')[`outline ${from}`] > 0, from);
  assert.match(row('rows.json')['answers (clock)'], /^rough \d+\/\d+\/\d+s, fill /);
  for (const kind of ['processor', 'clock']) assert.ok(row('rows.json')[`rebuilds (${kind} s)`] > 0, kind);
  assert.equal(row('rows-words.json').given, 'words only, as a design');
  for (const file of [`${name}-1.row.json`, `${name}-words-1.row.json`]) assert.ok(existsSync(path.join(out, file)), file);
});

test('with --silent the photos go with the words of the app, and a run with words keeps its own', async () => {
  const name = 'shape-stepped-pulley';
  const photosOf = ({ requests }) => requests.map((r) => r.pictures.filter((p) => !isModel(p))).filter((p) => p.length);
  const [silent, spoken] = await Promise.all([run(name, '--silent', '--model', 'opus'), run(name, '--model', 'opus')]); // Opus names the first picture of each request
  const after = `${NEW} Taken 4 s after the side kept before it.`;
  assert.deepEqual(photosOf(silent), [
    [after, `${NEW} Shown first: this side is the front.`],
    [after, after, 'The picture before it, 8 s earlier, seen as the top.'],
  ]);
  const another = 'Another view from the last few seconds.';
  assert.deepEqual(photosOf(spoken), [['The camera as they spoke.'], ['The camera as they spoke.', another], ['The camera now.', another]]);
});

test('with --check-model only the check goes to the other model, and what it made worse is taken back', async () => {
  const name = 'shape-bottle';
  const { requests } = await run(name, '--silent', '--check', 'medium', '--check-model', 'opus');
  const result = row('rows.json');
  const tasks = result['answers (clock)'].split(', ').map((t) => t.split(' ')[0]);
  assert.deepEqual(tasks.map((task, i) => `${task} ${requests[i].model}`), ['fill sonnet', 'look sonnet', 'look sonnet', 'check opus', 'repair sonnet', 'judge sonnet']);
  assert.equal(requests.length, tasks.length);
  for (const [i, r] of requests.slice(0, -1).entries()) assert.ok(r.waited > 500, `the process for ${tasks[i]} was started ahead`);
  const [now, ...others] = requests[3].pictures.filter((p) => !isModel(p));
  assert.equal(now, 'The camera right now.');
  assert.ok(others.length && others.every((p) => p === 'Another side of the part, seen a little earlier.'), others.join());
  assert.equal(result['sides sent'], [now, ...others].map(() => 'not named').join(', '));
  assert.equal(result['check by'], 'opus');
  assert.ok(result['check (s)'] >= 0);
  const { pictures, images } = requests.at(-1);
  assert.ok(images >= 3 && images <= 5 && images === pictures.length, `${images} pictures`);
  assert.match(pictures.slice(-2).join('\n'), /^BEFORE\. MODEL.*\nAFTER\. MODEL/);
  assert.equal(result['after the check'], 'taken back by the judge');
  assert.ok(result.shape > 0);
  assert.equal(result['shape checked'], result.shape);
  const left = JSON.parse(readFileSync(path.join(out, `${name}-silent-1.json`), 'utf8'));
  assert.deepEqual(left.features.map((f) => f.id), ['a']);
});

test('with two names in --check-model both check the very same model, and one row has the scores of each', async () => {
  const name = 'shape-stepped-pulley';
  // Opus first: it leaves another model, names, talk and a repair behind, and none of it may reach Sonnet.
  const { requests } = await run(name, '--check', 'medium', '--check-model', 'opus,sonnet');
  const [result, ...others] = JSON.parse(readFileSync(path.join(out, 'rows.json'), 'utf8'));
  assert.equal(others.length, 0);
  assert.deepEqual(requests.map((r) => r.model), ['sonnet', 'sonnet', 'sonnet', 'opus', 'sonnet', 'sonnet', 'sonnet'], 'rough, fill, look, check, repair and judge, then only a check');
  const [first, second] = [requests[3], requests[6]];
  assert.ok(first.images > 1);
  assert.equal(second.whole, first.whole, 'the same words and pictures');
  const named = (model) => +result[`sides right (${model})`].split('/')[0];
  assert.equal(named('sonnet'), 0, 'a name Opus gave to a photo is not there');
  const tasks = (model) => result[`answers (clock) (${model})`].split(', ').map((t) => t.split(' ')[0]);
  assert.deepEqual(tasks('opus'), ['rough', 'fill', 'look', 'check', 'repair', 'judge']);
  assert.deepEqual(tasks('sonnet'), ['rough', 'fill', 'look', 'check']);
  assert.equal(result['after the check (opus)'], 'taken back by the judge');
  assert.equal(result['after the check (sonnet)'], 'kept');
  for (const model of ['opus', 'sonnet']) {
    assert.equal(result[`check by (${model})`], model);
    assert.equal(result[`shape checked (${model})`], result.shape);
    for (const file of [`${name}-1-${model}.json`, `${name}-1-${model}-reply-3-check.txt`]) assert.ok(existsSync(path.join(out, file)), file);
  }
  assert.ok(result.shape > 0);
  assert.equal(result['shape checked'], undefined);
});

test('an unknown or doubled name in --check-model stops with a clear message', async () => {
  for (const bad of ['sonnet,opsu', 'opus,opus', 'sonnet,']) {
    await assert.rejects(promisify(execFile)(process.execPath, [script, 'shape-spoon', '--out', out, '--check-model', bad]), (err) => {
      assert.equal(err.code, 1);
      assert.equal(err.stderr.trim(), `--check-model takes one name, or different ones out of sonnet, opus, fable with a comma between them, not "${bad}".`);
      return true;
    });
  }
});

test('a movement goes along once, with the words said with it, in the words of the app', async () => {
  const { requests } = await run('moving-bottle');
  const has = (r) => r.pictures.findIndex((p) => p === movementText('it goes like this'));
  assert.deepEqual(requests.map((r) => has(r)), requests.map((r) => (r.words === 'it goes like this' ? 1 : -1)));
  assert.ok(requests.every((r) => r.images === r.pictures.length));
  assert.equal(row('rows.json').limits, 'cap: slide 0 to 40, Claude none');
  assert.equal(row('rows.json').axis, 'cap: none');
  assert.equal(row('rows.json').pose, TRUE_POSE);
  assert.equal(row('rows.json')['as posed'], row('rows.json').shape, 'a model without joints stands as it was left');
});

test('a thing turned over without a word goes along once, last, in the words of the app', async () => {
  const runs = await Promise.all([[], ['--silent']].map((options) => run('turned-over-plate', ...options)));
  for (const { requests } of runs) {
    assert.deepEqual(requests.map((r) => r.pictures.indexOf(UNSAID_MOVEMENT)), requests.map((r, i) => (i === requests.length - 1 ? r.pictures.length - 1 : -1)));
    assert.ok(isModel(requests.at(-1).pictures.at(-2)));
    assert.ok(requests.every((r) => r.images === r.pictures.length));
  }
});

test('with --shots a movement is one picture of six frames, each a step further than the last', async () => {
  const requests = path.join(dir, 'requests-shots');
  const env = { ...process.env, PATH: `${dir}${path.delimiter}${process.env.PATH}`, REQUESTS: requests };
  const shots = path.join(dir, 'shots');
  await promisify(execFile)(process.execPath, [script, 'moving-', 'turned-over-', '--shots', '--out', shots], { env });
  assert.ok(!existsSync(requests), 'Claude is not asked');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    for (const c of CASES.filter((o) => o.turns.some((t) => t.movement))) {
      const at = c.turns.findIndex((t) => t.movement);
      const got = await page.evaluate(async (data) => {
        const image = Object.assign(new Image(), { src: `data:image/jpeg;base64,${data}` });
        await image.decode();
        const g = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d');
        g.drawImage(image, 0, 0);
        const cells = [0, 1, 2, 3, 4, 5].map((i) => [(i % 3) * 480, Math.floor(i / 3) * 392]);
        const frames = cells.map(([x, y]) => g.getImageData(x, y + 32, 480, 360).data);
        const apart = (a, b) => a.filter((v, i) => i % 4 === 0 && Math.abs(v - b[i]) > 25).length;
        return {
          size: [image.width, image.height],
          captions: cells.map(([x, y]) => g.getImageData(x, y, 480, 32).data.filter((v, i) => i % 4 === 0 && v < 100).length),
          steps: frames.slice(1).map((f, i) => apart(f, frames[i])),
        };
      }, readFileSync(path.join(shots, `${c.name}-1-${at}-movement.jpg`), 'base64'));
      assert.deepEqual(got.size, [1440, 784], c.name);
      assert.ok(got.captions.every((n) => n > 20), `${c.name}: captions ${got.captions}`);
      assert.ok(got.steps.every((n) => n > 500), `${c.name}: steps ${got.steps}`);
    }
  } finally {
    await browser.close();
  }
});
