// Plays the camera film of a recording through the real watch loop, and says
// which pictures the camera code of today would keep.
//   node scripts/catch.mjs <recording folder> [--from 0:00] [--to 1:00] [--out .eval/catch] [--movements]
// With --movements it also lists the movements the camera code finds, each with a picture of its frames.
// The recording is only read. Needs Google Chrome, because plain Chromium may not play an mp4.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { refuseInside } from './read-only.mjs';
import { otherSide } from '../src/camera.js';

const OUT = fileURLToPath(new URL('../.eval/catch', import.meta.url));
const AT_ONCE = 3;
const SHORTEST = 30; // seconds; a shorter stretch is not worth a page of its own
const PICTURE = /^\d\d-\d\d\.\d(-\d+)?\.jpg$/;
const MOVEMENT = /^movement-\d\d-\d\d\.\d(-\d+)?\.jpg$/;

export function seconds(text) {
  const [, min = 0, sec] = /^(?:(\d+):)?(\d+(?:\.\d+)?)$/.exec(text) ?? [];
  if (sec === undefined) throw new Error(`"${text}" is not a time. Write it as 3:38`);
  return min * 60 + +sec;
}
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const tenths = (s) => `${clock(s)}.${Math.floor(s * 10) % 10}`;
// Named by minute and second in the film. Two can be kept in the same tenth of a second.
export function fileNames(times) {
  const used = new Map();
  return times.map((at) => {
    const tenths = Math.floor(at * 10);
    const name = `${String(Math.floor(tenths / 600)).padStart(2, '0')}-${((tenths % 600) / 10).toFixed(1).padStart(4, '0')}`;
    used.set(name, (used.get(name) ?? 0) + 1);
    return `${name}${used.get(name) > 1 ? `-${used.get(name)}` : ''}.jpg`;
  });
}

// The camera film, and when in it the recording kept a side of its own.
function readFilm(folder) {
  // The last line of an unfinished recording may be cut short.
  const events = readFileSync(path.join(folder, 'events.ndjson'), 'utf8').split('\n').flatMap((line) => {
    try {
      return [JSON.parse(line)];
    } catch {
      return [];
    }
  });
  const film = events.find((e) => e.type === 'film-start' && e.film === 'camera');
  if (!film) throw new Error(`No camera film in ${folder}`);
  // The sound can go on after the camera dropped out.
  const frames = path.join(folder, 'frames.csv');
  const lastFrame = existsSync(frames) ? Number(readFileSync(frames, 'utf8').trim().split('\n').at(-1).split(',')[1]) / 1000 : NaN;
  return { file: film.file, lastFrame: lastFrame || Infinity, had: events.filter((e) => e.type === 'view' && !e.replaces && !e.again).map((e) => (e.t - film.t) / 1000) };
}

// Run in the page.
async function openFilm(src) {
  const film = document.querySelector('#film');
  await new Promise((ok, no) => Object.assign(film, { src, onloadeddata: ok, onerror: () => no(new Error(`Chrome cannot play the film: ${film.error.message}`)) }));
  return film.duration;
}

// Run in the page. Gives the pictures kept, each with the time in the film at which it was kept:
// up to about 1.5 seconds after it was drawn, because the best one of a moving scene waits for a better one.
// With `movements`, also what the camera says has moved, asked once a second.
async function playStretch({ from, to, movements }) {
  const { createCamera } = await import('/src/camera.js');
  const { recordTo } = await import('/src/trace.js');
  const film = document.querySelector('#film');
  if (from) await new Promise((ok) => Object.assign(film, { onseeked: ok, currentTime: from }));
  navigator.mediaDevices.getUserMedia = async () => film.captureStream();
  let kept = [];
  let looks = 0;
  recordTo({
    count: (name) => (looks += name === 'looks for a new side'),
    file: (name) => name,
    event(type, { view, replaces }) {
      if (type === 'view') kept = [...kept.filter((k) => k.id !== replaces), { id: view, at: film.currentTime }];
    },
  });
  const camera = createCamera(document.querySelector('#camera'), { onViews: (views) => (kept.at(-1).shot = views.find((v) => v.id === kept.at(-1).id)) });
  await film.play();
  await camera.start();
  let [last, since] = [film.currentTime, Date.now()];
  const played = [[since, last]]; // which moment of the film was on at which time
  const asked = [];
  let next = last + 1;
  while (film.currentTime < to && !film.ended) {
    await new Promise((ok) => setTimeout(ok, 50));
    played.push([Date.now(), film.currentTime]);
    if (movements && film.currentTime >= next) {
      asked.push(camera.movement());
      next = film.currentTime + 1;
    }
    if (film.currentTime !== last) [last, since] = [film.currentTime, Date.now()];
    else if (Date.now() - since > 15000) throw new Error(`The film stopped at ${last} seconds`);
  }
  if (movements) asked.push(camera.movement()); // before it forgets the last second
  camera.stop();
  film.pause();
  await new Promise((ok) => setTimeout(ok, 500)); // the last one may still be turned into a JPEG
  const base64 = (blob) => new Promise((ok) => {
    const reader = Object.assign(new FileReader(), { onload: () => ok(reader.result.split(',')[1]) });
    reader.readAsDataURL(blob);
  });
  const inFilm = (at) => (played.findLast(([time]) => time <= at) ?? played[0])[1];
  const moved = (await Promise.all(asked)).filter(Boolean);
  return { looks, moved: await Promise.all(moved.map(async (blob) => ({ start: inFilm(blob.at[0]), end: inFilm(blob.at.at(-1)), frames: blob.at.length, data: await base64(blob) }))), kept: await Promise.all(kept.map(async ({ at, shot }) => ({ at, data: await base64(shot.blob), sig: [...shot.sig], window: shot.at }))) };
}

// Each stretch starts without knowing what the ones before it kept, so leave out what they already show.
export function join(stretches) {
  const all = [];
  for (const kept of stretches) {
    const before = [...all];
    all.push(...kept.filter((k) => before.every((b) => otherSide(k.sig, b.sig, k.window))));
  }
  return all;
}

// The camera is asked again while it still remembers a movement, so many answers are about the same one.
// Of those that share at least half of the shorter one, only the longest stays. One that goes on for
// longer than the camera remembers gives several, so that each picture shows the whole time it stands for.
export function joinMovements(answers) {
  const long = (m) => m.end - m.start;
  const shared = (a, b) => Math.min(a.end, b.end) - Math.max(a.start, b.start);
  const all = [];
  for (const m of answers.toSorted((a, b) => long(b) - long(a) || b.frames - a.frames)) {
    if (all.every((kept) => shared(kept, m) < long(m) / 2)) all.push(m);
  }
  return all.sort((a, b) => a.start - b.start);
}

// `pages` is how many stretches are played side by side.
export async function catchSides({ folder, from = 0, to = Infinity, out = OUT, pages, movements = false }) {
  refuseInside(folder, out);
  const { file, lastFrame, had } = readFilm(folder);
  const id = path.basename(path.resolve(folder));
  // The server only hands out recordings from this folder, and reads it once, when it is loaded.
  process.env.TALK_CAD_RECORDINGS = path.dirname(path.resolve(folder));
  const { serve } = await import('./serve.mjs');
  const { chromium } = createRequire(import.meta.url)('playwright');
  const server = await serve(0);
  let browser;
  try {
    // The chip plays only a few films at once, and one that waits for it never starts.
    browser = await chromium.launch({ channel: 'chrome', args: ['--disable-accelerated-video-decode', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])] });
    const home = `http://localhost:${server.address().port}`;
    const open = async () => {
      const page = await browser.newPage();
      await page.goto(`${home}/src/camera.js`); // any address of the server will do
      // Both are in sight: Chrome shows fewer pictures of a film that is not.
      await page.setContent('<style>video { width: 45vw }</style><video id="film" muted></video><video id="camera" muted></video>');
      return { page, length: await page.evaluate(openFilm, `/rec/${id}/file/${file}`) };
    };
    const first = await open();
    const end = Math.min(to, lastFrame, first.length);
    if (!(end > from)) throw new Error(`The film ends at ${clock(Math.min(lastFrame, first.length))}, so there is nothing between --from and --to`);
    const count = pages ?? Math.min(AT_ONCE, Math.ceil((end - from) / SHORTEST));
    const step = (end - from) / count;
    const played = await Promise.all(Array.from({ length: count }, async (_, i) => {
      const { page } = i ? await open() : first;
      return page.evaluate(playStretch, { from: from + i * step, to: from + (i + 1) * step, movements });
    }));
    const kept = join(played.map((p) => p.kept));

    const pictures = path.join(out, id);
    mkdirSync(pictures, { recursive: true });
    for (const old of readdirSync(pictures)) if (PICTURE.test(old)) rmSync(path.join(pictures, old));
    const names = fileNames(kept.map((k) => k.at));
    kept.forEach((k, i) => writeFileSync(path.join(pictures, names[i]), Buffer.from(k.data, 'base64')));
    const moved = joinMovements(played.flatMap((p) => p.moved));
    const movedNames = fileNames(moved.map((m) => m.start)).map((name) => `movement-${name}`);
    if (movements) for (const old of readdirSync(pictures)) if (MOVEMENT.test(old)) rmSync(path.join(pictures, old));
    moved.forEach((m, i) => writeFileSync(path.join(pictures, movedNames[i]), Buffer.from(m.data, 'base64')));
    const times = [from, ...kept.map((k) => k.at), end];
    const gaps = times.slice(1).map((t, i) => ({ start: times[i], long: t - times[i] }));
    const gap = gaps.reduce((a, b) => (b.long > a.long ? b : a));
    const before = had.filter((t) => t >= from && t < end).length;
    const text = [
      `${id} from ${clock(from)} to ${clock(end)}, ${(played.reduce((sum, p) => sum + p.looks, 0) / (end - from)).toFixed(1)} looks a second`,
      `Kept now: ${kept.length}, ${((kept.length * 60) / (end - from)).toFixed(1)} a minute`,
      `Longest gap: ${gap.long.toFixed(1)} seconds, from ${clock(gap.start)}`,
      `Kept by the recording itself: ${before}`,
      `At: ${kept.map((k) => clock(k.at)).join(' ')}`,
      ...(movements ? [`Movements: ${moved.length}`, ...moved.map((m, i) => `  ${tenths(m.start)} to ${tenths(m.end)}, ${m.frames} frames, ${movedNames[i]}`)] : []),
      `Pictures in ${pictures}`,
    ].join('\n');
    return { text, times: kept.map((k) => k.at), end, pictures, movements: moved.map(({ start, end: until, frames }, i) => ({ start, end: until, frames, name: movedNames[i] })) };
  } finally {
    await browser?.close();
    server.close();
  }
}

async function main() {
  const { values: opt, positionals: [folder] } = parseArgs({
    allowPositionals: true,
    options: { from: { type: 'string', default: '0:00' }, to: { type: 'string' }, out: { type: 'string', default: OUT }, movements: { type: 'boolean', default: false } },
  });
  if (!folder) throw new Error('Say which recording: node scripts/catch.mjs <recording folder>');
  console.log((await catchSides({ folder, from: seconds(opt.from), to: opt.to && seconds(opt.to), out: opt.out, movements: opt.movements })).text);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
