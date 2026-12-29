// The camera film of a recording, played through the watch loop in the installed Chrome.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { catchSides, fileNames, seconds } from '../scripts/catch.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const dir = mkdtempSync(path.join(tmpdir(), 'talk-cad-catch-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));

const folder = path.join(dir, '20260101-120000');
mkdirSync(folder);
writeFileSync(path.join(folder, 'events.ndjson'), [
  { t: 200, type: 'film-start', film: 'screen', file: 'screen-1.mp4' },
  { t: 500, type: 'film-start', film: 'camera', file: 'camera-1.mp4' },
  { t: 600, type: 'view', view: 0, again: true }, // from the recording before
  { t: 900, type: 'view', view: 1 },
  { t: 1900, type: 'view', view: 2, replaces: 1 },
  { t: 7000, type: 'view', view: 3 },
  { t: 60000, type: 'view', view: 4 },
].map((e) => JSON.stringify(e)).join('\n') + '\n{"id":9,"type":"vi');
const files = () => readdirSync(folder).sort().map((f) => [f, statSync(path.join(folder, f)).mtimeMs]);

// Three patterns of blocks. A busy computer films nothing for seconds on end, so each stays until
// three more parts of about a second are written. Gives how long before the end of the film each began.
async function makeFilm() {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--disable-accelerated-video-encode'] });
  try {
    const page = await browser.newPage();
    const { film, began } = await page.evaluate(async () => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 360 });
      const g = canvas.getContext('2d');
      let side = 0;
      const draw = () => {
        g.fillStyle = '#000';
        g.fillRect(0, 0, 640, 360);
        g.fillStyle = ['#f44', '#4b4', '#88f'][side];
        for (let i = 0; i < 40; i++) if (Math.sin((side + 1) * 78.233 + i * 12.9898) > 0) g.fillRect((i % 8) * 80, Math.floor(i / 8) * 80, 80, 80);
      };
      draw();
      setInterval(draw, 50);
      const recorder = new MediaRecorder(canvas.captureStream(20), { mimeType: 'video/mp4;codecs=avc1.64002A', videoKeyFrameIntervalDuration: 1000 }); // as the app films
      const parts = [];
      let written = () => {};
      recorder.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data);
        written();
      };
      recorder.start(1000);
      const changes = [];
      for (side = 0; side < 3; side++) {
        draw();
        changes.push(performance.now());
        const enough = parts.length + 3;
        while (parts.length < enough) await new Promise((ok) => (written = ok));
      }
      side = 2;
      const stopped = performance.now();
      await new Promise((ok) => {
        recorder.onstop = ok;
        recorder.stop();
      });
      const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
      let text = '';
      for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
      return { film: btoa(text), began: changes.map((t) => (stopped - t) / 1000) };
    });
    writeFileSync(path.join(folder, 'camera-1.mp4'), Buffer.from(film, 'base64'));
    return began;
  } finally {
    await browser.close();
  }
}

let made;
const scenesOf = () => (made ??= makeFilm());

test('three scenes give three pictures at their times, also when a scene is cut in two', async () => {
  const scenes = await scenesOf();
  const before = files();
  const out = path.join(dir, 'out');
  const { text, times, end, pictures } = await catchSides({ folder, out, pages: 2 });
  assert.equal(times.length, 3, text);
  times.forEach((t, i) => {
    const began = i && end - scenes[i];
    assert.ok(t > began - 0.3 && t < began + 2.5, `picture ${i + 1} at ${t} s, its scene began at ${began} s`);
  });
  assert.match(text, /Kept now: 3, /);
  assert.match(text, /Longest gap: \d+\.\d seconds/);
  assert.match(text, /Kept by the recording itself: 2\n/);
  const names = readdirSync(pictures).sort();
  assert.deepEqual(names, fileNames(times));
  for (const name of names) assert.deepEqual([...readFileSync(path.join(pictures, name)).subarray(0, 2)], [0xff, 0xd8]);
  assert.deepEqual(files(), before, 'the recording is as it was');
});

test('asked for movements, it lists when the scene changed, with a picture beside those of the sides', async () => {
  const scenes = await scenesOf();
  const before = files();
  const out = path.join(dir, 'moved');
  const old = path.join(out, path.basename(folder), 'movement-59-59.0.jpg');
  mkdirSync(path.dirname(old), { recursive: true });
  writeFileSync(old, 'from the run before');
  const { text, times, end, pictures, movements } = await catchSides({ folder, out, pages: 1, movements: true });
  for (const began of scenes.slice(1).map((s) => end - s)) {
    assert.ok(movements.some((m) => m.start > began - 8 && m.start < began + 0.3 && m.end > began - 0.3), `nothing moved at ${began} s\n${text}`);
  }
  assert.ok(movements.every((m) => m.frames >= 2 && m.end > m.start && m.end <= end + 0.5), text);
  assert.match(text, /Movements: \d+\n {2}0:\d\d\.\d to 0:\d\d\.\d, \d frames, movement-/);
  assert.deepEqual(readdirSync(pictures).sort(), [...fileNames(times), ...movements.map((m) => m.name)].sort());
  for (const { name } of movements) assert.deepEqual([...readFileSync(path.join(pictures, name)).subarray(0, 2)], [0xff, 0xd8]);
  assert.deepEqual(files(), before, 'the recording is as it was');
});

test('pictures of the same moment get a file each', () => {
  assert.deepEqual(fileNames([4.21, 4.28, 218.5]), ['00-04.2.jpg', '00-04.2-2.jpg', '03-38.5.jpg']);
});

test('it refuses to write in the recording, and a time that is none', async () => {
  const inside = path.join(folder, 'catch');
  await assert.rejects(catchSides({ folder, out: inside }), /inside the recording/);
  assert.equal(existsSync(inside), false);
  assert.equal(seconds('3:38.5'), 218.5);
  assert.throws(() => seconds('soon'), /not a time/);
});
