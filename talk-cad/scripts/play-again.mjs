// Plays a recording into the app once more as a session, to see what a change does to its speed and its model:
// the film as the camera, its sound as the microphone, and the words when they were said.
//   node scripts/play-again.mjs <recording folder> [--until seconds] [--out .eval/play-again]
// It takes as long as the session did, plus the saving, and Claude itself answers: that costs as many real calls
// as the session. So play a recording once for each change that matters, and use --until for a short try.
// The recording is only read. The new one is made in the out folder; scripts/delay.mjs puts the two side by side.
// A session without a camera is started with "Start talking". Buttons pressed in the session are not pressed again.
// The copies of the film show a face: they are in a temporary folder that is deleted at the end, however it ends.
import { execFile, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { constants, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import { refuseInside } from './read-only.mjs';
import { readEvents } from './summary.mjs';

const OUT = fileURLToPath(new URL('../.eval/play-again', import.meta.url));
const OWN = fileURLToPath(new URL('../recordings', import.meta.url));
const TAIL = 3; // seconds the last picture stays, so the film never begins again before Stop
const run = promisify(execFile);

/** What was said and typed, in milliseconds from `zero`. Guesses at the words come along, as the app acts on them too. */
export function wordsOf(events, zero = 0, end = Infinity) {
  return events
    .filter((e) => ['partial', 'words'].includes(e.type) || (e.type === 'heard' && e.via === 'typed'))
    .map((e) => ({ at: Math.max(0, e.t - zero), text: e.text, how: { partial: 'guess', words: 'said', heard: 'typed' }[e.type] }))
    .filter((w) => w.at < end);
}

/** What there is to play: which button starts it, the films with their place in time, the length in seconds and the words. */
export async function readRecording(folder, until = Infinity) {
  if (!(until > 0)) throw new Error('--until needs a number of seconds above 0');
  if (!existsSync(folder)) throw new Error(`There is no recording ${folder}`);
  const events = await readEvents(folder);
  if (!events.length) throw new Error(`There are no events in ${folder}, so it is not a recording`);
  const started = events.filter((e) => e.type === 'film-start').sort((a, b) => a.t - b.t);
  const camera = started.some((e) => e.film === 'camera');
  // Without a camera the sound is in the film of the 3D view.
  const wanted = started.filter((e) => e.film === (camera ? 'camera' : 'model'));
  const films = wanted.filter((e) => existsSync(path.join(folder, e.file))); // one that failed at once left no file
  if (!films.length) throw new Error(`The film ${wanted[0]?.file ?? 'camera-1.mp4'} is missing in ${folder}`);
  const zero = films[0].t;
  const stop = events.find((e) => e.type === 'press' && ['stop-recording', 'stop'].includes(e.control)) ?? events.find((e) => e.type === 'stop') ?? events.at(-1);
  const seconds = Math.min(until, (stop.t - zero) / 1000);
  if (!wordsOf(events).some((w) => w.how !== 'guess')) throw new Error('The recording has no words, so there is nothing to say to the app');
  const words = wordsOf(events, zero, seconds * 1000);
  if (!words.length) throw new Error(`Nothing is said in the first ${seconds} seconds. Choose a later --until.`);
  const { width = 1920, height = 1080 } = films[0];
  return {
    start: camera ? 'start' : 'talk', seconds, words, width, height,
    films: films.map((e) => ({ file: path.join(folder, e.file), at: (e.t - zero) / 1000 })).filter((f) => f.at < seconds),
  };
}

export function needFfmpeg(programs = ['ffmpeg', 'ffprobe']) {
  for (const program of programs) if (spawnSync(program, ['-version'], { stdio: 'ignore' }).error) throw new Error(`${program} is missing, which makes the copies of the film. Get it with: brew install ffmpeg`);
}

/** Gives `use` a fresh temporary folder, and deletes it afterwards: also after an error, Ctrl+C or a closed Terminal. */
export async function withCopies(use) {
  const folder = mkdtempSync(path.join(tmpdir(), 'talk-cad-play-again-'));
  const stop = new AbortController();
  const clean = () => {
    stop.abort(); // or ffmpeg goes on writing
    rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  };
  const quit = (signal) => process.exit(128 + constants.signals[signal]);
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'];
  process.on('exit', clean);
  for (const s of signals) process.on(s, quit);
  try {
    return await use(folder, stop.signal);
  } finally {
    clean();
    process.off('exit', clean);
    for (const s of signals) process.off(s, quit);
  }
}

/** The films as one: each fills the time until the next with its last picture and silence. */
export async function copyFilms({ start, films, seconds, width, height }, folder, signal) {
  const filmed = start === 'start';
  const [picture, sound] = ['camera.mjpeg', 'mic.wav'].map((name) => path.join(folder, name));
  const filters = await Promise.all(films.map(async ({ file, at }, i) => {
    const time = (films[i + 1]?.at ?? seconds + TAIL) - at;
    const { stdout } = await run('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', file], { signal });
    const heard = stdout.trim() ? `[${i}:a:0]aresample=48000,aformat=channel_layouts=mono,apad` : 'anullsrc=r=48000:cl=mono';
    return [
      ...(filmed ? [`[${i}:v:0]fps=30,scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:-1:-1,setsar=1,tpad=stop=-1:stop_mode=clone,trim=duration=${time}[v${i}]`] : []),
      `${heard},atrim=duration=${time}[a${i}]`,
    ];
  }));
  const parts = films.map((_, i) => `${filmed ? `[v${i}]` : ''}[a${i}]`).join('');
  const joined = `${parts}concat=n=${films.length}:v=${filmed ? 1 : 0}:a=1${filmed ? '[v]' : ''}[a]`;
  await run('ffmpeg', [
    '-v', 'error', '-nostdin', ...films.flatMap((f) => ['-i', f.file]), '-filter_complex', [...filters.flat(), joined].join(';'),
    ...(filmed ? ['-map', '[v]', '-c:v', 'mjpeg', '-q:v', '3', picture] : []), '-map', '[a]', sound,
  ], { signal }).catch((e) => {
    throw new Error(`ffmpeg could not copy the film: ${e.stderr?.trim() || e.message}`);
  });
  return { picture: filmed ? picture : null, sound };
}

// Runs in the page before the app: a recogniser that says what `playWords` gives it, and the moment the film begins.
function standIn(kind) {
  window.SpeechRecognition = window.webkitSpeechRecognition = class {
    static install = async () => true;
    start() {
      window.mic = this;
      setTimeout(() => this.onstart?.());
    }
    stop() {
      setTimeout(() => this.onend?.());
    }
    abort() {
      this.stop();
    }
  };
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (want) => {
    const stream = await real(want);
    if (want[kind]) window.began ??= performance.now();
    return stream;
  };
  const say = {
    guess: (text) => window.mic?.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal: false })] }),
    said: (text) => window.mic?.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal: true })] }),
    typed(text) {
      document.querySelector('#words').value = text;
      document.querySelector('#type').requestSubmit();
    },
  };
  window.playWords = (words) => {
    window.timers = words.map(({ at, text, how }) => setTimeout(() => say[how](text), window.began + at - performance.now()));
  };
}

async function playSession(page, address, { start, seconds, words }) {
  await page.addInitScript(standIn, start === 'start' ? 'video' : 'audio');
  await page.goto(address);
  await page.waitForFunction(() => /^$|did not load/.test(document.querySelector('#engine').textContent), null, { timeout: 120000 });
  await page.click(`#${start}`);
  const begun = await page.waitForFunction(() => {
    if (window.began && ['live', 'talk'].includes(document.querySelector('#stage').dataset.mode)) return { ok: true };
    const note = document.querySelector('#idle-note').textContent;
    return /could not|not allowed|No camera/.test(note) && { note };
  }, null, { timeout: 60000 }).then((h) => h.jsonValue());
  if (!begun.ok) throw new Error(`The session did not start. The page says: ${begun.note}`);
  await page.evaluate((w) => window.playWords(w), words);
  await page.evaluate((ms) => new Promise((ok) => setTimeout(ok, window.began + ms - performance.now())), seconds * 1000);
  await page.evaluate(() => {
    window.timers.forEach(clearTimeout);
    document.querySelector('#video').pause(); // the film would begin again while the last answers come in
    document.querySelector('#stop-recording:not([data-finishing]):not(:disabled)')?.click(); // unless they said so already
  });
  // As long as the app needs: it lets Claude finish and then writes the files.
  const saved = await page.waitForFunction(() => {
    const link = document.querySelector('#record a.button[href^="review.html?id="]');
    return link && { id: new URL(link.href).searchParams.get('id'), said: document.querySelector('#record h2').textContent };
  }, null, { timeout: 0, polling: 250 }).then((h) => h.jsonValue());
  if (!saved.said.startsWith('Saved')) throw new Error(`${saved.said} (${saved.id})`);
  return saved.id;
}

/** Plays the recording and gives the folder of the new one. */
export async function playAgain({ folder, until, out = OUT, log = console.log }) {
  const recording = await readRecording(folder, until);
  refuseInside(folder, out);
  const home = path.dirname(realpathSync(folder));
  for (const kept of [OWN, ...(path.basename(home) === 'recordings' ? [home] : [])]) refuseInside(kept, out, 'the folder with the real recordings');
  needFfmpeg();
  const { ask } = await import('./ask.mjs');
  const state = await ask.status();
  if (state !== 'ready') throw new Error(state === 'missing' ? 'Claude Code is not installed, and it has to answer' : 'Claude Code is signed out. Run "claude", sign in, and start this again.');
  mkdirSync(out, { recursive: true });
  process.env.TALK_CAD_RECORDINGS = path.resolve(out); // read once, when the server is loaded
  const { serve } = await import('./serve.mjs');
  const { chromium } = createRequire(import.meta.url)('playwright');

  return withCopies(async (copies, signal) => {
    log(`Copying ${recording.seconds.toFixed(0)} seconds of film`);
    const { picture, sound } = await copyFilms(recording, copies, signal);
    const server = await serve(0, ask);
    let browser;
    try {
      // As in the page tests: films in software, and no GPU buffers, or the camera freezes on a Mac once it is filmed.
      const chip = process.platform === 'darwin' ? ['--use-angle=metal', '--disable-accelerated-video-decode', '--disable-accelerated-video-encode'] : [];
      browser = await chromium.launch({
        handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false, // withCopies does, and has to come first
        args: [
          ...chip, '--auto-accept-this-tab-capture', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--disable-video-capture-use-gpu-memory-buffer',
          ...(picture ? [`--use-file-for-fake-video-capture=${picture}`] : []), `--use-file-for-fake-audio-capture=${sound}%noloop`,
        ],
      });
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      page.on('pageerror', (e) => log(`Error in the page: ${e.message}`));
      log('Playing it, which takes as long as the session did');
      return path.join(out, await playSession(page, `http://localhost:${server.address().port}/`, recording));
    } finally {
      await browser?.close();
      server.closeAllConnections();
      server.close();
      ask.close();
    }
  });
}

async function main() {
  const { values: opt, positionals: [folder] } = parseArgs({
    allowPositionals: true,
    options: { until: { type: 'string' }, out: { type: 'string', default: OUT } },
  });
  if (!folder) throw new Error('Say which recording: node scripts/play-again.mjs recordings/<id>');
  const made = await playAgain({ folder, until: opt.until === undefined ? undefined : +opt.until, out: opt.out });
  console.log(`The new recording is ${made}\nSet it beside the old one: node scripts/delay.mjs ${folder} ${made}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
