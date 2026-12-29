// A film of a drawing that moves, made and played back in a real browser.
import assert from 'node:assert/strict';
import { bench, openPage, test } from './page.js';

openPage(() => {
  // Films a square that crosses the canvas in `seconds`, and looks at the first and last picture of the film.
  window.filmSquare = async ({ seconds = 1, width = 320, height = 240, slow = 0, abortAt, ...options } = {}) => {
    const { filmOf } = await import('/src/film.js');
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    const g = canvas.getContext('2d');
    const tracks = [];
    const capture = canvas.captureStream.bind(canvas);
    canvas.captureStream = (...a) => {
      const stream = capture(...a);
      tracks.push(...stream.getTracks());
      return stream;
    };
    const times = [];
    const progress = [];
    const stop = new AbortController();
    const drawAt = (t) => {
      times.push(t);
      for (const end = performance.now() + slow; performance.now() < end; );
      g.fillStyle = '#fff';
      g.fillRect(0, 0, width, height);
      g.fillStyle = '#000';
      g.fillRect((t / seconds) * (width - 40), height / 2 - 20, 40, 40);
      if (t >= abortAt) stop.abort();
    };
    const seen = { times, progress };
    try {
      const { blob, extension } = await filmOf(canvas, drawAt, seconds, { onProgress: (p) => progress.push(p), signal: stop.signal, ...options });
      const video = Object.assign(document.createElement('video'), { muted: true, src: URL.createObjectURL(blob) });
      const once = (what) => new Promise((ok, no) => {
        video.addEventListener(what, ok, { once: true });
        video.addEventListener('error', () => no(new Error(video.error.message)), { once: true });
      });
      await once('loadeddata');
      const squareAt = async (time) => {
        const there = once('seeked');
        video.currentTime = time;
        await there;
        const look = Object.assign(document.createElement('canvas'), { width: video.videoWidth, height: video.videoHeight }).getContext('2d');
        look.drawImage(video, 0, 0);
        const row = look.getImageData(0, video.videoHeight / 2, video.videoWidth, 1).data;
        const dark = Array.from({ length: video.videoWidth }, (_, x) => x).filter((x) => row[x * 4] < 100);
        return dark.reduce((a, x) => a + x, 0) / dark.length;
      };
      const last = await squareAt(1e6); // also makes the browser find the length of a WebM
      Object.assign(seen, { extension, type: blob.type, size: [video.videoWidth, video.videoHeight], length: video.duration, last, held: await squareAt(video.duration - 0.01), first: await squareAt(0) });
    } catch (e) {
      seen.error = `${e.name}: ${e.message}`;
    }
    return { ...seen, tracks: tracks.map((t) => t.readyState) };
  };
});

const film = (options) => bench.page.evaluate((o) => window.filmSquare(o), options);

function whole(got, seconds) {
  assert.equal(got.error, undefined);
  assert.ok(got.length > seconds - 0.1 && got.length < seconds + 0.25, `${got.length} s long`);
  assert.ok(Math.abs(got.first - 20) < 8, `the square begins at ${got.first}`);
  assert.ok(Math.abs(got.last - 300) < 8, `the square ends at ${got.last}`);
  assert.ok(Math.abs(got.held - 300) < 8, `just before the end the square is at ${got.held}`);
  assert.equal(got.times[0], 0);
  assert.equal(got.times.at(-1), seconds);
  assert.ok(got.tracks.every((state) => state === 'ended'), `tracks: ${got.tracks}`);
}

test('a film has the length, the size, and the first and last pose', async () => {
  const got = await film();
  whole(got, 1);
  assert.deepEqual(got.size, [320, 240]);
  assert.equal(got.extension, got.type.startsWith('video/mp4') ? 'mp4' : 'webm');
  assert.equal(got.progress[0], 0);
  assert.equal(got.progress.at(-1), 1);
});

test('frames that are drawn late do not make the film longer', async () => {
  const got = await film({ slow: 100 });
  whole(got, 1);
  assert.ok(got.times.length < 15, `${got.times.length} frames`);
});

test('an odd size is refused', async () => {
  const got = await film({ width: 321 });
  assert.match(got.error, /even width and height.*321 x 240/);
  assert.deepEqual(got.times, []);
});

test('an aborted film stops at once', async () => {
  const got = await film({ abortAt: 0.3 });
  assert.match(got.error, /^AbortError/);
  assert.ok(got.times.at(-1) < 0.6, `drawn until ${got.times.at(-1)}`);
  assert.deepEqual(got.tracks, ['ended']);
});

test('WebM is made when the MP4 encoder fails', async () => {
  await bench.page.evaluate(() => {
    const Real = window.MediaRecorder;
    window.tried = [];
    window.MediaRecorder = class extends Real {
      static isTypeSupported = (type) => type === 'video/mp4' || Real.isTypeSupported(type);
      constructor(stream, options) {
        const broken = options.mimeType.startsWith('video/mp4');
        super(stream, broken ? { ...options, mimeType: 'video/webm' } : options);
        window.tried.push(options.mimeType);
        if (broken) setTimeout(() => {
          this.onerror(new Event('error'));
          this.stop();
        });
      }
    };
  });
  const got = await film();
  whole(got, 1);
  assert.equal(got.extension, 'webm');
  assert.ok((await bench.page.evaluate(() => window.tried)).includes('video/mp4'));
  assert.deepEqual(bench.errors, []);
});
