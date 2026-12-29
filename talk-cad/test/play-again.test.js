// The parts of playing a recording again that need no browser and no Claude.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { copyFilms, needFfmpeg, playAgain, readRecording, withCopies, wordsOf } from '../scripts/play-again.mjs';

const EVENTS = [
  { id: 1, t: 0, type: 'session' },
  { id: 2, t: 100, type: 'film-start', film: 'camera', file: 'camera-1.mp4', width: 64, height: 48 },
  { id: 3, t: 1100, type: 'partial', text: 'It is' },
  { id: 4, t: 2100, type: 'words', text: 'It is a box' },
  { id: 5, t: 2101, type: 'heard', via: 'voice', text: 'It is a box' },
  { id: 6, t: 4100, type: 'heard', via: 'typed', text: '20 mm wide' },
  { id: 7, t: 6100, type: 'press', control: 'stop-recording' },
  { id: 8, t: 9100, type: 'press', control: 'stop-recording' },
  { id: 9, t: 9200, type: 'stop' },
];

function recording(t, events = EVENTS, files = ['camera-1.mp4']) {
  const root = mkdtempSync(path.join(tmpdir(), 'talk-cad-again-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const folder = path.join(root, 'recordings', '20260101-120000');
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, 'events.ndjson'), events.map((e) => `${JSON.stringify(e)}\n`).join(''));
  for (const f of files) writeFileSync(path.join(folder, f), '');
  return folder;
}

test('the words come with their times from the start of the film, each once', async (t) => {
  const words = [{ at: 1000, text: 'It is', how: 'guess' }, { at: 2000, text: 'It is a box', how: 'said' }, { at: 4000, text: '20 mm wide', how: 'typed' }];
  assert.deepEqual(wordsOf(EVENTS, 100), words);
  const folder = recording(t);
  const whole = await readRecording(folder);
  assert.deepEqual([whole.start, whole.seconds, whole.words], ['start', 6, words], 'it ends at the first press of Stop');
  const short = await readRecording(folder, 3);
  assert.deepEqual([short.seconds, short.words.length], [3, 2]);
  assert.equal((await readRecording(folder, 60)).seconds, 6, 'no longer than the recording');
});

test('a session without a camera starts with talking', async (t) => {
  const events = EVENTS.map((e) => (e.type === 'film-start' ? { ...e, film: 'model', file: 'model-1.mp4' } : e));
  assert.equal((await readRecording(recording(t, events, ['model-1.mp4']))).start, 'talk');
});

test('a camera that came back goes on at its own time, and one that never filmed is passed over', async (t) => {
  const more = (file, at) => ({ id: 20 + at, t: at, type: 'film-start', film: 'camera', file });
  const { films } = await readRecording(recording(t, [...EVENTS, more('camera-2.mp4', 2100), more('camera-3.mp4', 3100)], ['camera-1.mp4', 'camera-3.mp4']));
  assert.deepEqual(films.map((f) => [path.basename(f.file), f.at]), [['camera-1.mp4', 0], ['camera-3.mp4', 3]]);
});

test('it says plainly what is missing', async (t) => {
  await assert.rejects(readRecording('/no/such/folder'), /There is no recording/);
  await assert.rejects(readRecording(recording(t, [])), /no events/);
  await assert.rejects(readRecording(recording(t, EVENTS, [])), /The film camera-1\.mp4 is missing/);
  await assert.rejects(readRecording(recording(t, EVENTS.filter((e) => !['words', 'heard'].includes(e.type)))), /has no words/);
  await assert.rejects(readRecording(recording(t), 0.5), /Nothing is said in the first 0\.5 seconds/);
  await assert.rejects(readRecording(recording(t), NaN), /--until needs/);
  assert.throws(() => needFfmpeg(['no-such-ffmpeg']), /no-such-ffmpeg is missing.*brew install ffmpeg/);
});

test('nothing is written in the recording or beside it', async (t) => {
  const folder = recording(t);
  await assert.rejects(playAgain({ folder, out: path.join(folder, 'new') }), /inside the recording/);
  await assert.rejects(playAgain({ folder, out: path.dirname(folder) }), /real recordings/);
  assert.deepEqual(readdirSync(path.dirname(folder)), [path.basename(folder)]);
  assert.deepEqual(readdirSync(folder).sort(), ['camera-1.mp4', 'events.ndjson']);
});

test('the copies are deleted at the end and after an error', async () => {
  let used;
  const fill = (folder) => writeFileSync(path.join((used = folder), 'camera.mjpeg'), 'a face');
  await withCopies(async (folder) => fill(folder));
  assert.ok(!existsSync(used));
  await assert.rejects(withCopies(async (folder) => {
    fill(folder);
    throw new Error('the browser broke');
  }), /the browser broke/);
  assert.ok(!existsSync(used));
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  test(`the copies are deleted after ${signal}`, async () => {
    const script = `import { writeFileSync } from 'node:fs';
      import { withCopies } from ${JSON.stringify(new URL('../scripts/play-again.mjs', import.meta.url).href)};
      await withCopies(async (folder) => {
        writeFileSync(folder + '/camera.mjpeg', 'a face');
        console.log(folder);
        await new Promise((ok) => setTimeout(ok, 60000));
      });`;
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: ['ignore', 'pipe', 'inherit'] });
    const ended = new Promise((ok) => child.on('close', ok));
    const folder = String(await new Promise((ok) => child.stdout.once('data', ok))).trim();
    assert.ok(existsSync(path.join(folder, 'camera.mjpeg')));
    child.kill(signal);
    assert.equal(await ended, signal === 'SIGINT' ? 130 : 143);
    assert.ok(!existsSync(folder));
  });
}

const noFfmpeg = spawnSync('ffmpeg', ['-version']).error && 'ffmpeg is not installed';
test('films with and without sound become one camera and one microphone of the whole length', { skip: noFfmpeg }, async (t) => {
  const folder = recording(t, EVENTS, []);
  const make = (name, ...sound) => {
    const file = path.join(folder, name);
    const made = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=64x48:rate=10:duration=1', ...sound, file], { encoding: 'utf8' });
    assert.equal(made.status, 0, made.stderr);
    return file;
  };
  const films = [{ file: make('camera-1.mp4', '-f', 'lavfi', '-i', 'sine=duration=1'), at: 0 }, { file: make('camera-2.mp4'), at: 2 }];
  await withCopies(async (copies, signal) => {
    const { picture, sound } = await copyFilms({ start: 'start', films, seconds: 3, width: 64, height: 48 }, copies, signal);
    const pictures = readFileSync(picture).toString('latin1').split('\xff\xd8\xff').length - 1;
    assert.ok(Math.abs(pictures - 180) <= 2, `${pictures} pictures in 6 seconds`);
    const seconds = readFileSync(sound).length / 2 / 48000;
    assert.ok(Math.abs(seconds - 6) < 0.05, `${seconds} seconds of sound`);
  });
});
