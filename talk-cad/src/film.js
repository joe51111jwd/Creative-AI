// Makes a film without sound of anything that can be drawn on a canvas at a given time.
import { filmTypes } from './recorder.js';

const SILENT = [
  'video/mp4;codecs=avc1.64002A', 'video/mp4;codecs=avc1.640033', 'video/mp4;codecs=avc1.640034',
  'video/mp4;codecs=vp09.00.51.08', 'video/mp4',
  'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm',
];
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
// A canvas is filmed when the page is painted, so a picture drawn over before that is never in the film.
// A hidden page is not painted, and must not hold things up.
const painted = () => Promise.race([new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))), wait(500)]);

/**
 * Films `canvas` while `drawAt(t)` draws it, with t in seconds from 0 up to and including `seconds`.
 * It takes as long as the film lasts. `onProgress` gets the share that is done, from 0 to 1.
 * Gives { blob, extension }, and throws the signal's reason when that is aborted.
 */
export async function filmOf(canvas, drawAt, seconds, { fps = 30, onProgress, signal } = {}) {
  const { width, height } = canvas;
  if (width % 2 || height % 2) throw new Error(`A film needs an even width and height, but the picture is ${width} x ${height} pixels.`);
  signal?.throwIfAborted();
  // An encoder can still fail on a type that the browser says it has. Then the next one is tried.
  for (const mimeType of filmTypes({ width, height, frameRate: fps }, SILENT)) {
    const blob = await record(canvas, drawAt, seconds, { mimeType, fps, onProgress, signal });
    if (blob) return { blob, extension: blob.type.startsWith('video/mp4') ? 'mp4' : 'webm' };
  }
  throw new Error('This browser cannot make a film of this picture.');
}

// Null when the encoder fails.
async function record(canvas, drawAt, seconds, { mimeType, fps, onProgress, signal }) {
  drawAt(0); // before the stream is made, or the film can begin with an empty picture
  const stream = canvas.captureStream(0); // a frame only when asked, so that none is left out
  const [track] = stream.getVideoTracks();
  try {
    const videoBitsPerSecond = Math.round(Math.min(45e6, Math.max(6e6, canvas.width * canvas.height * fps * 0.16)));
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond });
    const parts = [];
    let failed = false;
    recorder.ondataavailable = (e) => parts.push(e.data);
    recorder.onerror = () => (failed = true);
    const stopped = new Promise((ok) => (recorder.onstop = ok));
    let took = 0; // how long the newest drawing took, in seconds
    const film = (t) => {
      const from = performance.now();
      drawAt(t);
      took = (performance.now() - from) / 1000;
      track.requestFrame();
      onProgress?.(seconds > 0 ? t / seconds : 1);
    };
    try {
      recorder.start();
      film(0);
      await painted();
      const began = performance.now();
      const clock = () => Math.min(seconds, (performance.now() - began) / 1000);
      for (let t = 0; t < seconds && !failed; ) {
        const next = (Math.floor(clock() * fps) + 1) / fps;
        // With no time left for one more drawing before it, the last pose is next, begun early enough to be ready at the end.
        const last = next + 2 * took >= seconds;
        await wait(((last ? seconds - took : next) - clock()) * 1000);
        signal?.throwIfAborted();
        film((t = last ? seconds : clock()));
      }
      if (!failed) {
        // A WebM ends when its last frame begins, so that one may never be seen. The last pose is filmed twice.
        await painted();
        await wait(1000 / fps);
        signal?.throwIfAborted();
        film(seconds);
      }
      await painted();
      await wait(50); // the last frame is still on its way to the encoder
      signal?.throwIfAborted();
    } finally {
      if (recorder.state !== 'inactive') recorder.stop();
    }
    await stopped;
    signal?.throwIfAborted();
    const blob = new Blob(parts, { type: recorder.mimeType || mimeType });
    return failed || !blob.size ? null : blob;
  } finally {
    track.stop();
  }
}
