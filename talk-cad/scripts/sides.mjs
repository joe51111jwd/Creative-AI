// Plays the camera film of a recording through src/camera.js, to see which sides the app keeps.
//   node scripts/sides.mjs recordings/<id> [--truth file.json] [--from 90 --to 150] [--out .eval/sides]
// The truth file lists moments that must be caught, in seconds of the film: {"front":[215,222]}.
// The recording is only read. The film plays in real time, and nothing goes to Claude.
import { createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pipeline } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { refuseInside } from './read-only.mjs';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const OUT = fileURLToPath(new URL('../.eval/sides', import.meta.url));
const NO_CODEC = 'this browser cannot play the film';
const LOOKS = 3; // a second; the camera looks 3.8 times when nothing holds it up

// An empty page, the app's modules, and the film in the pieces the browser asks for.
function serveFilm(film) {
  const { size } = statSync(film);
  const server = createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    if (pathname === '/') return res.writeHead(200, { 'Content-Type': 'text/html' }).end('<!DOCTYPE html><title>sides</title>');
    if (pathname === '/film') {
      const [, first, last] = /^bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '') ?? [];
      const start = Number(first ?? 0);
      const end = Math.min(size - 1, last ? Number(last) : size - 1);
      if (start > end) return res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
      res.writeHead(first ? 206 : 200, { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, ...(first && { 'Content-Range': `bytes ${start}-${end}/${size}` }) });
      return pipeline(createReadStream(film, { start, end }), res, () => {}); // the browser hangs up when it has enough
    }
    const file = path.join(SRC, path.basename(pathname));
    if (!pathname.startsWith('/src/') || !existsSync(file)) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(readFileSync(file));
  });
  return new Promise((ok, no) => server.once('error', no).listen(0, '127.0.0.1', () => ok(server)));
}

// Runs in the page. Gives every picture the camera kept, with the second of the film it shows.
async function play({ from, to, noCodec }) {
  const [{ createCamera }, { recordTo }] = await Promise.all([import('/src/camera.js'), import('/src/trace.js')]);
  const [film, video] = [0, 1].map(() => document.body.appendChild(Object.assign(document.createElement('video'), { muted: true, playsInline: true })));
  const failed = new Promise((_, no) => film.addEventListener('error', () => no(new Error(film.error.code === 4 ? noCodec : film.error.message))));
  const ready = (event) => Promise.race([failed, new Promise((ok) => film.addEventListener(event, ok, { once: true }))]);
  film.src = '/film';
  await ready('loadeddata');
  if (from) {
    film.currentTime = from;
    await ready('seeked');
  }
  const start = film.currentTime;
  if (start < from - 1) throw new Error(`The film ends at ${start.toFixed(1)} s`);
  navigator.mediaDevices.getUserMedia = async () => {
    await film.play();
    return new MediaStream(film.captureStream().getVideoTracks());
  };

  // A picture can be kept a while after it was drawn, so note when each was drawn.
  const drawn = new WeakMap();
  const { drawImage } = CanvasRenderingContext2D.prototype;
  CanvasRenderingContext2D.prototype.drawImage = function (source, ...rest) {
    if (source === video) drawn.set(this.canvas, film.currentTime);
    return drawImage.call(this, source, ...rest);
  };
  const { toBlob } = HTMLCanvasElement.prototype;
  HTMLCanvasElement.prototype.toBlob = function (done, ...rest) {
    const at = drawn.get(this);
    toBlob.call(this, (blob) => {
      drawn.set(blob, at);
      done(blob);
    }, ...rest);
  };

  let looks = 0;
  recordTo({ event: () => null, file: () => null, count: (name) => (looks += name === 'looks for a new side') });
  const kept = [];
  let sides = [];
  const camera = createCamera(video, {
    onViews(views) {
      views.forEach((shot, i) => {
        if (kept.some((k) => k.shot === shot)) return;
        const old = views.length === sides.length ? sides[i] : null;
        kept.push({ shot, at: drawn.get(shot.blob), instead: old && !views.includes(old) ? drawn.get(old.blob) : null });
      });
      sides = [...views];
    },
  });
  await camera.start();
  // The best picture of a moving scene is held for up to 1.5 seconds, so play on for a moment.
  const until = (to ?? Infinity) + 2;
  await Promise.race([failed, new Promise((ok, no) => {
    let last = { at: film.currentTime, seen: Date.now() };
    const timer = setInterval(() => {
      const at = film.currentTime;
      if (at !== last.at) last = { at, seen: Date.now() };
      const stuck = !film.ended && Date.now() - last.seen > 15000;
      if (!stuck && !film.ended && at < until) return;
      clearInterval(timer);
      if (stuck) no(new Error(`The film stopped at ${at.toFixed(1)} s`));
      else ok();
    }, 100);
  })]);
  const end = film.currentTime;
  camera.stop();
  await new Promise((ok) => setTimeout(ok, 500)); // the last pictures are still being turned into JPEGs

  const base64 = (blob) => new Promise((ok) => {
    const reader = new FileReader();
    reader.onload = () => ok(reader.result.split(',')[1]);
    reader.readAsDataURL(blob);
  });
  const pictures = kept.filter((k) => k.at <= (to ?? Infinity));
  return {
    start, end: Math.min(end, to ?? Infinity), looks: looks / (end - start),
    kept: await Promise.all(pictures.map(async ({ shot, at, instead }) => ({ at, instead, data: await base64(shot.blob) }))),
  };
}

// The bundled Chromium has no H.264, which the recordings are in; Chrome does.
async function playFilm(film, span) {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const server = await serveFilm(film);
  // As in the page tests: the Mac's chip plays only a few films at once, and one that waits for it never starts.
  const args = process.platform === 'darwin' ? ['--use-angle=metal', '--disable-accelerated-video-decode'] : [];
  try {
    for (const channel of [undefined, 'chrome']) {
      const browser = await chromium.launch({ args, channel });
      try {
        const page = await browser.newPage();
        await page.goto(`http://localhost:${server.address().port}/`);
        return await page.evaluate(play, { ...span, noCodec: NO_CODEC });
      } catch (err) {
        if (channel || !err.message.includes(NO_CODEC)) throw err;
      } finally {
        await browser.close();
      }
    }
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

function checkTruth(truth) {
  for (const [name, span] of Object.entries(truth)) {
    if (!Array.isArray(span) || span.length !== 2 || !span.every(Number.isFinite) || span[0] > span[1]) throw new Error(`The truth file needs [from, to] in seconds for "${name}"`);
  }
}

const sec = (s) => `${s.toFixed(1)} s`;

// What was kept, the longest gap and the moments of the truth file, as text.
export function describe({ start, end, looks, kept }, truth) {
  const better = kept.filter((k) => k.instead !== null).length;
  const lines = [
    `Kept ${kept.length} pictures from ${sec(start)} to ${sec(end)} of the film${better ? `, ${better} of them in place of a less sharp one` : ''}.`,
    ...kept.map((k) => `  ${sec(k.at)}${k.instead === null ? '' : `, in place of the one at ${sec(k.instead)}`}`),
  ];
  const gaps = kept.slice(1).map((k, i) => ({ from: kept[i].at, to: k.at })).sort((a, b) => b.to - b.from - (a.to - a.from));
  if (gaps.length) lines.push(`Longest gap: ${sec(gaps[0].to - gaps[0].from)}, from ${sec(gaps[0].from)} to ${sec(gaps[0].to)}.`);
  for (const [name, [from, to]] of Object.entries(truth ?? {})) {
    const inside = kept.filter((k) => k.at >= from && k.at <= to);
    const whole = from >= start && to <= end;
    const found = inside.length ? `caught at ${inside.map((k) => sec(k.at)).join(', ')}` : whole ? 'MISSED' : 'not all of it was played';
    lines.push(`${name} (${from} to ${to} s): ${found}`);
  }
  if (looks < LOOKS) lines.push(`The camera looked only ${looks.toFixed(1)} times a second, so this computer was too busy to trust these numbers.`);
  return lines.join('\n');
}

export async function sides({ folder, from = 0, to = null, truth = null, out = OUT }) {
  if (!(from >= 0) || (to !== null && !(to > from))) throw new Error('--from and --to need seconds of the film, --to the later one');
  if (truth) checkTruth(truth);
  const film = path.join(folder, 'camera-1.mp4');
  if (!existsSync(film)) throw new Error(`No camera-1.mp4 in ${folder}`);
  const span = from || to !== null ? `-${from}-${to ?? 'end'}` : '';
  const target = path.join(out, path.basename(path.resolve(folder)) + span);
  refuseInside(folder, target);
  const played = await playFilm(film, { from, to });
  played.kept.sort((a, b) => a.at - b.at);
  mkdirSync(target, { recursive: true });
  for (const name of readdirSync(target)) if (/^\d{3}-\d+\.\ds\.jpg$/.test(name)) rmSync(path.join(target, name)); // from the run before
  played.kept.forEach(({ at, data }, i) => writeFileSync(path.join(target, `${String(i + 1).padStart(3, '0')}-${at.toFixed(1)}s.jpg`), data, 'base64'));
  const text = describe(played, truth);
  writeFileSync(path.join(target, 'sides.txt'), `${text}\n`);
  return { ...played, text, target };
}

async function main() {
  const { values: opt, positionals: [folder] } = parseArgs({
    allowPositionals: true,
    options: { truth: { type: 'string' }, from: { type: 'string', default: '0' }, to: { type: 'string' }, out: { type: 'string', default: OUT } },
  });
  if (!folder) throw new Error('Say which recording: node scripts/sides.mjs recordings/<id>');
  const truth = opt.truth ? JSON.parse(readFileSync(opt.truth, 'utf8')) : null;
  const { text, target } = await sides({ folder, from: +opt.from, to: opt.to === undefined ? null : +opt.to, truth, out: opt.out });
  console.log(`${text}\nThe pictures are in ${target}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
