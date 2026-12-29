// Filming the screen when the browser's encoder will not have it: another type
// is used, a huge display is made smaller, and the 3D view is the last resort. It
// also takes over when screen sharing is stopped.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bench, openPage, test, text, until, wait } from './page.js';

const HOME = process.env.TALK_CAD_RECORDINGS;

openPage(() => {
  window.fails = () => false; // which types the screen's encoder refuses
  window.tried = [];
  // Fails the way Chrome does: it starts, then gives up with nothing written.
  class Broken {
    state = 'inactive';
    start() {
      this.state = 'recording';
      setTimeout(() => {
        this.onstart?.();
        this.onerror?.({ error: new Error('Encoder initialization failed.') });
        this.state = 'inactive';
        this.ondataavailable?.({ data: new Blob() });
        this.onstop?.();
      });
    }
    stop() {}
  }
  window.MediaRecorder = new Proxy(window.MediaRecorder, {
    construct(Real, [stream, options]) {
      if (stream !== window.shared) return new Real(stream, options);
      window.tried.push(options.mimeType);
      return window.fails(options.mimeType) ? new Broken() : new Real(stream, options);
    },
  });
  const ask = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getDisplayMedia = async (options) => {
    window.asked = options;
    return (window.shared = window.retina ? window.retina() : await ask(options));
  };
}, { build: false });

// Records for a moment and gives back what was kept.
async function record(midway = () => {}) {
  await bench.page.evaluate(() => (window.tried = []));
  await bench.page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent > '0:01');
  await midway();
  await wait(1500);
  const problem = await text('#problem');
  await bench.page.click('#stop-recording');
  await bench.page.getByRole('button', { name: 'All recordings' }).click();
  const id = readdirSync(HOME).sort().at(-1);
  const { films } = JSON.parse(readFileSync(path.join(HOME, id, 'summary.json'), 'utf8'));
  return {
    id, problem, tried: await bench.page.evaluate(() => window.tried),
    films: films.filter((f) => !f.file.startsWith('camera')),
    files: readdirSync(path.join(HOME, id)).filter((f) => /^(screen|model)-/.test(f)),
    events: readFileSync(path.join(HOME, id, 'events.ndjson'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)),
  };
}

test('when the first film type fails, the next one is used and one film is kept', async () => {
  await bench.page.evaluate(() => (window.fails = (type) => type === window.tried[0]));
  const { tried, films, files, events } = await record();
  assert.equal(tried.length, 2);
  assert.notEqual(tried[0], tried[1]);
  assert.equal(films.length, 1);
  assert.ok(films[0].seconds > 1, `${films[0].seconds} s`);
  assert.deepEqual(files, [films[0].file]);
  assert.equal(events.find((e) => e.type === 'film-start' && e.film === 'screen').mimeType, tried[1]);
  assert.equal(events.filter((e) => e.type === 'error' && e.where === 'film screen').length, 1);
});

test('a 5120 by 2348 screen is filmed no wider than 2560, in proportion', async () => {
  await bench.page.evaluate(() => {
    window.fails = () => false;
    window.retina = () => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 5120, height: 2348 });
      const g = canvas.getContext('2d');
      setInterval(() => {
        g.fillStyle = `hsl(${performance.now() % 360} 80% 50%)`;
        g.fillRect(0, 0, 5120, 2348);
      }, 100);
      // A real shared tab is captured again at the new size; a canvas has to be told.
      const stream = canvas.captureStream(30);
      const [track] = stream.getVideoTracks();
      const limit = track.applyConstraints.bind(track);
      track.applyConstraints = async (want) => {
        const by = Math.min(1, want.width.max / canvas.width, want.height.max / canvas.height);
        Object.assign(canvas, { width: Math.round(canvas.width * by), height: Math.round(canvas.height * by) });
        g.fillRect(0, 0, canvas.width, canvas.height);
        await limit(want);
        await new Promise((ok) => setTimeout(ok, 500)); // a full-size picture still on its way would start the film
      };
      return stream;
    };
  });
  const { id, tried, films, files } = await record();
  const { width, height, frameRate } = await bench.page.evaluate(() => window.asked.video);
  assert.deepEqual([width.max, height.max], [2560, 1440]);
  assert.equal(frameRate.max, 10); // the camera film needs the encoder more
  assert.match(tried[0], /avc1\.640033/); // 2560 by 1174 is too big for level 4.2
  assert.equal(films.length, 1);
  assert.deepEqual(files, [films[0].file]);
  // The size in the film itself, not what the browser said it would be.
  const size = await bench.page.evaluate((src) => new Promise((ok, no) => {
    const v = Object.assign(document.createElement('video'), { src, onloadeddata: () => ok([v.videoWidth, v.videoHeight]), onerror: () => no(v.error) });
  }), `/rec/${id}/file/${films[0].file}`);
  assert.ok(size[0] <= 2560 && size[1] <= 1440, size.join(' by '));
  assert.ok(Math.abs(size[0] / size[1] - 5120 / 2348) < 0.02, size.join(' by '));
});

test('when no film type works for the screen, the 3D view is filmed and the page says so', async () => {
  await bench.page.evaluate(() => {
    window.retina = null;
    window.fails = () => true;
  });
  const { tried, films, files, problem, events } = await record();
  assert.ok(tried.length > 1);
  assert.equal(new Set(tried).size, tried.length, 'no type is tried twice');
  assert.deepEqual(films.map((f) => f.file.split('-')[0]), ['model']);
  assert.deepEqual(files, [films[0].file]);
  assert.match(problem, /could not film the page/);
  assert.equal(events.filter((e) => e.type === 'shown' && /could not film the page/.test(e.text)).length, 1);
});

test('when screen sharing is stopped, the 3D view is filmed from there and the page says so', async () => {
  await bench.page.evaluate(() => {
    window.fails = () => false;
    window.retina = () => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 });
      const g = canvas.getContext('2d');
      const paint = () => {
        g.fillStyle = `hsl(${performance.now() % 360} 80% 50%)`;
        g.fillRect(0, 0, 1280, 720);
      };
      paint();
      setInterval(paint, 100);
      const stream = canvas.captureStream(30);
      const [track] = stream.getVideoTracks();
      const limit = track.applyConstraints.bind(track);
      track.applyConstraints = async (want) => {
        await limit(want);
        await new Promise((ok) => setTimeout(ok, 500)); // filmed any sooner, a new canvas makes the encoder complain
      };
      const stop = track.stop.bind(track);
      // Told every time it ends, so that a normal stop is seen to be left alone too.
      track.stop = () => {
        stop();
        track.dispatchEvent(new Event('ended'));
      };
      return stream;
    };
  });
  const stopped = await record(async () => {
    await bench.page.evaluate(() => {
      const [track] = window.shared.getVideoTracks();
      track.stop();
      track.dispatchEvent(new Event('ended')); // a second time changes nothing
    });
    await until(() => /Screen sharing was stopped\. The 3D view is being filmed instead\./.test(document.querySelector('#problem').textContent));
  });
  const without = ({ events }) => events.filter((e) => e.type === 'no-screen').map((e) => e.text);
  assert.match(stopped.problem, /Screen sharing was stopped/);
  assert.deepEqual(without(stopped), ['screen sharing was stopped; the 3D view is filmed instead']);
  assert.deepEqual(stopped.files.map((f) => f.split('.')[0]).sort(), ['model-1', 'screen-1']);

  const normal = await record();
  assert.doesNotMatch(normal.problem, /being filmed instead/);
  assert.deepEqual(without(normal), []);
  assert.deepEqual(normal.files.map((f) => f.split('.')[0]), ['screen-1']);
  assert.ok(!normal.events.some((e) => e.type === 'shown' && /sharing was stopped/.test(e.text)));
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_/.test(e)), []));
