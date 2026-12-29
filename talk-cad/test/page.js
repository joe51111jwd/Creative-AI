// The whole page in a real browser: a fake camera showing the example bracket,
// a stand-in microphone, and scripted answers in place of Claude.
// Call openPage() once per test file; files run side by side.
import nodeTest, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';

process.env.TALK_CAD_RECORDINGS = mkdtempSync(path.join(tmpdir(), 'talk-cad-recordings-'));
process.env.TALK_CAD_TRASH = mkdtempSync(path.join(tmpdir(), 'talk-cad-trash-')); // never the real one
const { serve } = await import('../scripts/serve.mjs');

const { chromium } = createRequire(import.meta.url)('playwright');
export const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Each step builds on the one before, so nothing after a failure is worth running.
let broken = false;
export const test = (name, run) => nodeTest(name, async (t) => {
  if (broken) return t.skip('an earlier step failed');
  broken = true;
  await run();
  broken = false;
});

// Holds an answer at `{ wait: opened }` until the test calls open(), however slow the computer is.
export function gate() {
  let open;
  const opened = new Promise((ok) => (open = ok));
  return { opened, open };
}

export const bench = {
  page: null,
  asked: [], // every request the page made
  answers: [], // what "Claude" says next to words, a check or a repair; an Error in it fails there
  quicks: [], // what it says to the quick request beside words. Like the others, an answer may be a function of the prompt
  quick: [], // every such request, with when it ended or was stopped
  looks: [], // what it says to pictures on their own
  checks: null, // what it says to a check. The page begins one by itself at a moment no test can foresee, so a file that is not about checks sets this to [], or one takes an answer meant for words
  pieces: {}, // what it says about one piece, by the name of that piece
  judged: [], // every question which of two models matches the photos better
  verdicts: [], // what it says to those
  begun: [], // the quick first request made when a part is shown without a word
  down: null, // the error every request fails with, while there is one
  state: 'ready', // whether this computer can reach it
  errors: [],
};

// Run in the page: a camera that shows picture `window.side` until told otherwise.
// From 4 on each side is a made-up pattern, for tests that need more than the four pictures.
export function steadyCamera() {
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  const canvas = Object.assign(document.createElement('canvas'), { width: 1280, height: 960 });
  const pictures = [1, 2, 3, 4].map((i) => Object.assign(new Image(), { src: `example/${i}.jpg` }));
  window.side = 0;
  navigator.mediaDevices.getUserMedia = async (want) => {
    if (!want.video) return real(want);
    await Promise.all(pictures.map((p) => p.decode()));
    setInterval(() => {
      const g = canvas.getContext('2d'); // only now, or the stream begins with an empty picture
      if (pictures[window.side]) return g.drawImage(pictures[window.side], 0, 0, 1280, 960);
      for (let i = 0; i < 48; i++) {
        g.fillStyle = Math.abs(Math.sin((window.side + 1) * 78.233 + i * 12.9898) * 43758.5453) % 1 > 0.5 ? '#fff' : '#000';
        g.fillRect((i % 8) * 160, Math.floor(i / 8) * 160, 160, 160);
      }
    }, 50);
    return canvas.captureStream(20);
  };
}

// A page counts as loaded before app.js has asked the server whether it can record. A press is lost until then, and what
// a test puts in the recording panel is drawn over. The same module again is not run again: this waits until it is through.
const started = (page) => page.evaluate(async () => {
  const app = document.querySelector('script[src="src/app.js"]');
  if (app) await import(app.src);
});

// The page records and builds live unless `build` is false. Opening it and reload() wait until it has started, goto() does not.
export function openPage(setUp, { build = true } = {}) {
  let server;
  let browser;
  before(async () => {
    const answer = async ({ prompt, images, onText, signal }) => {
      const piece = /The piece to work on: (.*)/.exec(prompt)?.[1];
      const silent = /They have just begun/.test(prompt) && !/NEW words:\n/.test(prompt);
      const judge = /\{"better":"before"\}/.test(prompt);
      const quick = /^You are the quick hand/.test(prompt);
      const entry = { prompt, piece, images: images.length, pictures: images, at: Date.now(), ended: null };
      const end = () => (entry.ended ??= Date.now());
      signal.addEventListener('abort', end);
      (quick ? bench.quick : silent ? bench.begun : judge ? bench.judged : bench.asked).push(entry);
      if (bench.down) throw bench.down;
      const given = (quick ? bench.quicks : silent ? [] : judge ? bench.verdicts : piece ? [bench.pieces[piece]] : /No new words: they/.test(prompt) ? bench.looks : bench.checks && /whether the model matches the real part/.test(prompt) ? bench.checks : bench.answers).shift() ?? [{ say: 'Nothing new.' }];
      const next = typeof given === 'function' ? given(prompt) : given;
      if (next instanceof Error) throw next;
      let text = '';
      for (const line of next) {
        if (signal.aborted) return;
        if (line instanceof Error) throw line;
        if (line.wait) {
          await (typeof line.wait === 'number' ? wait(line.wait) : line.wait);
          continue;
        }
        text += `${JSON.stringify(line)}\n`;
        onText(text);
        await wait(40);
      }
      end();
    };
    answer.status = async () => bench.state;
    server = await serve(0, answer);
    // A motion-JPEG "camera": the four pictures, each held for a while.
    const clip = path.join(mkdtempSync(path.join(tmpdir(), 'talk-cad-')), 'camera.mjpeg');
    writeFileSync(clip, Buffer.concat([1, 2, 3, 4].flatMap((i) => Array(90).fill(readFileSync(`example/${i}.jpg`)))));
    // Drawn in software, one page keeps up to four cores busy, and beside other agents' tests it then misses its time limits.
    // Films stay in software: the chip plays only a few at once, and a film that waits for it never starts.
    const chip = process.platform === 'darwin' ? ['--use-angle=metal', '--disable-accelerated-video-decode', '--disable-accelerated-video-encode'] : [];
    // Without its GPU buffers off, the fake camera freezes on a Mac once it is also being filmed.
    browser = await chromium.launch({ args: [...chip, '--auto-accept-this-tab-capture', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--disable-video-capture-use-gpu-memory-buffer', `--use-file-for-fake-video-capture=${clip}`] }).catch((e) => {
      throw /Executable doesn't exist/.test(e.message) ? new Error('The page tests need their browser. Get it once with: npx playwright install chromium') : e;
    });
    const context = await browser.newContext({ viewport: { width: 1360, height: 850 } });
    const page = (bench.page = await context.newPage());
    page.setDefaultTimeout(9000);
    page.on('pageerror', (e) => bench.errors.push(String(e)));
    // The fonts come from the internet, which may be away. The message does not say what failed to load, only its place does.
    page.on('console', (m) => m.type() === 'error' && !/^https:\/\/fonts\./.test(m.location().url) && bench.errors.push(m.text()));
    if (!build) await page.addInitScript(() => localStorage.setItem('talk-cad-record-only', true));
    await page.addInitScript(() => {
      window.SpeechRecognition = window.webkitSpeechRecognition = class {
        static install = async () => true;
        start() {
          window.mic = this;
          setTimeout(() => this.onstart?.());
        }
        stop() {
          setTimeout(() => this.onend?.());
        }
      };
      window.speakIn = async (text) => {
        const send = (t, isFinal) => window.mic.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: t }], { isFinal })] });
        send(text.slice(0, 12), false);
        await new Promise((ok) => setTimeout(ok, 120));
        send(text, true);
        return Date.now();
      };
    });
    if (setUp) await page.addInitScript(setUp);
    const reload = page.reload.bind(page);
    page.reload = async (options) => {
      const response = await reload(options);
      await started(page);
      return response;
    };
    await page.goto(`http://localhost:${server.address().port}/`);
    await started(page);
  });
  after(async () => {
    await browser?.close();
    server?.close();
  });
  }
  export const steps = () => bench.page.locator('#steps li').count();
  // Speaks a phrase into the stand-in microphone, and says when it was final.
  export const speak = (words) => bench.page.evaluate((t) => window.speakIn(t), words);
  export const idle = () => until(() => !document.querySelector('#said').classList.contains('busy'));

  export const text = (sel) => bench.page.locator(sel).innerText();
  export const until = (fn, arg) => bench.page.waitForFunction(fn, arg, { timeout: 9000 });
  export const dims = () => bench.page.locator('.dim').allInnerTexts();
  // Drags a mark on the picture being measured. Places are shares of the width and height of a 4:3 picture.
export async function dragMark([ax, ay], ...stops) {
  const { page } = bench;
  const box = await page.locator('#measure-canvas').boundingBox();
  const w = Math.min(box.width, (box.height * 4) / 3);
  const h = (w * 3) / 4;
  const at = (x, y) => [box.x + (box.width - w) / 2 + w * x, box.y + (box.height - h) / 2 + h * y];
  await page.mouse.move(...at(ax, ay));
  await page.mouse.down();
  for (const [x, y] of stops) await page.mouse.move(...at(x, y), { steps: 4 });
  await page.mouse.up();
}
// The sentence about the size of a file for printing, as it stands behind the one that says it is saved.
export const roomFor = (width, depth, height, name = 'It') => ` ${name} needs ${width} × ${depth} mm on the printer and is ${height} mm high.`;
export const size = (label) => bench.page.getByLabel(label, { exact: true });
  export async function dimsAre(...want) {
    await until((w) => JSON.stringify([...document.querySelectorAll('.dim')].map((d) => d.textContent)) === JSON.stringify(w), want).catch(async () => assert.deepEqual(await dims(), want));
}

