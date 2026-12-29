// The live camera: keeps a sharp picture of each side as the part is turned,
// and grabs the frame that goes with what was just said.

import { keepFile, tally, trace } from './trace.js';

const SIG_W = 40;
const SIG_H = 30;

// `want` adds to what is asked of the camera (a device, a frame rate).
export function createCamera(video, { onViews = () => {}, want = () => ({}) } = {}) {
  let stream = null;
  let facing = 'environment';
  let timer = 0;
  let views = [];
  let previous = null;
  let still = 0;
  let serial = 0;
  const small = document.createElement('canvas');
  small.width = SIG_W;
  small.height = SIG_H;
  const sg = small.getContext('2d', { willReadFrequently: true });

  // A tiny grey copy: enough to tell one side of the part from another.
  function signature(source) {
    sg.drawImage(source, 0, 0, SIG_W, SIG_H);
    const { data } = sg.getImageData(0, 0, SIG_W, SIG_H);
    const out = new Float32Array(SIG_W * SIG_H);
    let sum = 0;
    for (let i = 0; i < out.length; i++) sum += out[i] = data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11;
    const mean = sum / out.length;
    for (let i = 0; i < out.length; i++) out[i] -= mean; // ignore exposure changes
    return out;
  }
  const differ = (a, b) => {
    let s = 0;
    for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
    return s / a.length;
  };

  const jpeg = (canvas, q = 0.88) => new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', q));

  function paint(source, sw, sh, longest) {
    const k = Math.min(1, longest / Math.max(sw, sh));
    const c = document.createElement('canvas');
    c.width = Math.round(sw * k);
    c.height = Math.round(sh * k);
    c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
    return c;
  }

  async function shotFrom(source, sw, sh) {
    const canvas = paint(source, sw, sh, 2400);
    const blob = await jpeg(canvas);
    // Pictures are shrunk to about 1.2 megapixels on the way to Claude, which
    // blurs ruler ticks, so the middle also travels at full resolution.
    let close = null;
    if (sw * sh > 1.6e6) {
      const c = document.createElement('canvas');
      c.width = Math.round(sw / 2);
      c.height = Math.round(sh / 2);
      c.getContext('2d').drawImage(source, sw / 4, sh / 4, sw / 2, sh / 2, 0, 0, c.width, c.height);
      close = await jpeg(c, 0.9);
    }
    return { id: ++serial, blob, close, sig: signature(source), width: canvas.width, height: canvas.height, sent: false };
  }

  const live = () => Boolean(stream) && video.readyState >= 2 && video.videoWidth > 0;
  const grab = async () => {
    if (!live()) return null;
    tally('pictures taken for modelling');
    return shotFrom(video, video.videoWidth, video.videoHeight);
  };

  function keep(shot) {
    shot.url = URL.createObjectURL(shot.blob);
    shot.kept = Date.now();
    shot.event = trace('view', { view: shot.id, file: keepFile(`views/${String(shot.id).padStart(3, '0')}.jpg`, shot.blob), width: shot.width, height: shot.height });
    views.push(shot);
    if (views.length > 6) URL.revokeObjectURL(views.shift().url);
    onViews(views);
  }

  async function watch() {
    if (!live() || document.hidden) return;
    tally('looks for a new side');
    const now = signature(video);
    if (previous) still = differ(now, previous) < 3.5 ? still + 1 : 0;
    previous = now;
    // Held steady for half a second, and unlike every side already kept.
    if (still === 2 && views.every((v) => differ(v.sig, now) > 13)) keep(await grab());
  }

  return {
    get live() {
      return live();
    },
    get stream() {
      return stream;
    },
    get views() {
      return views;
    },
    async start(wanted = facing) {
      const next = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: wanted }, width: { ideal: 2560 }, height: { ideal: 1440 }, ...want() },
      });
      stream?.getTracks().forEach((t) => t.stop());
      facing = wanted;
      stream = next;
      video.srcObject = stream;
      await video.play();
      clearInterval(timer);
      timer = setInterval(watch, 260);
    },
    stop() {
      clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
      video.srcObject = null;
    },
    flip() {
      return this.start(facing === 'environment' ? 'user' : 'environment');
    },
    grab,
    async addPhoto(file) {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      const shot = await shotFrom(bitmap, bitmap.width, bitmap.height);
      bitmap.close();
      keep(shot);
      return shot;
    },
    same: (a, b) => differ(a.sig, b.sig) < 8,
    forget() {
      views.forEach((v) => URL.revokeObjectURL(v.url));
      views = [];
      onViews(views);
    },
  };
}
