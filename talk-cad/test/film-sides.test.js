// A short made-up camera film goes through the real camera: which sides are kept, and which moments are caught.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, sides } from '../scripts/sides.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const dir = mkdtempSync(path.join(tmpdir(), 'talk-cad-sides-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));
const folder = path.join(dir, 'recording');

// Three sides for two seconds each, the last one the same as the first. VP9, which every Chromium can play.
async function makeFilm() {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const film = await page.evaluate(async () => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 480 });
      const g = canvas.getContext('2d');
      const began = performance.now();
      const draw = () => {
        const side = Math.floor((performance.now() - began) / 2000) % 2;
        for (let i = 0; i < 48; i++) {
          g.fillStyle = Math.sin((side + 1) * 78.233 + i * 12.9898) > 0 ? '#fff' : '#000';
          g.fillRect((i % 8) * 80, Math.floor(i / 8) * 80, 80, 80);
        }
      };
      draw();
      setInterval(draw, 50);
      const recorder = new MediaRecorder(canvas.captureStream(20), { mimeType: 'video/mp4;codecs=vp9' });
      const whole = new Promise((ok) => (recorder.ondataavailable = (e) => ok(e.data)));
      recorder.start();
      await new Promise((ok) => setTimeout(ok, 6000));
      recorder.stop();
      const bytes = new Uint8Array(await (await whole).arrayBuffer());
      return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));
    });
    mkdirSync(folder);
    writeFileSync(path.join(folder, 'camera-1.mp4'), film, 'base64');
  } finally {
    await browser.close();
  }
}

test('each side of the film is kept once, at the second it shows, and the moments are checked', async () => {
  await makeFilm();
  const before = readdirSync(folder).map((f) => [f, statSync(path.join(folder, f)).mtimeMs]);
  const out = path.join(dir, 'out');
  const { kept, text, target } = await sides({ folder, truth: { first: [0, 1.8], second: [1.8, 3.8], again: [4.3, 5.5], after: [20, 30] }, out });
  const fresh = kept.filter((k) => k.instead === null);
  assert.equal(fresh.length, 2, text);
  assert.ok(fresh[0].at < 1.8 && fresh[1].at > 1.8 && fresh[1].at < 3.8, text);
  assert.match(text, /^first .*: caught at /m);
  assert.match(text, /^second .*: caught at /m);
  assert.match(text, /^again .*: MISSED$/m);
  assert.match(text, /^after .*: not all of it was played$/m);
  assert.match(text, /^Longest gap: /m);
  assert.equal(readdirSync(target).filter((f) => f.endsWith('.jpg')).length, kept.length);
  assert.deepEqual(readdirSync(folder).map((f) => [f, statSync(path.join(folder, f)).mtimeMs]), before, 'the recording is as it was');
});

test('the text names the longest gap and the pictures that took the place of another', () => {
  const kept = [{ at: 1, instead: null }, { at: 3, instead: 1 }, { at: 9, instead: null }];
  assert.equal(describe({ start: 0, end: 12, looks: 3.8, kept }, { front: [4, 8] }), `Kept 3 pictures from 0.0 s to 12.0 s of the film, 1 of them in place of a less sharp one.
  1.0 s
  3.0 s, in place of the one at 1.0 s
  9.0 s
Longest gap: 6.0 s, from 3.0 s to 9.0 s.
front (4 to 8 s): MISSED`);
});

test('pictures never go into the recording, not even with its parent as --out', async () => {
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, 'camera-1.mp4'), '', { flag: 'a' });
  await assert.rejects(sides({ folder, out: dir }), /inside the recording/);
});
