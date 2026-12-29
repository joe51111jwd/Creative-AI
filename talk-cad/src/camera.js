// The live camera: keeps a sharp picture of each side as the part is turned,
// and grabs the frame that goes with what was just said.

import { keepFile, tally, trace } from './trace.js';

const SIG_W = 40;
const SIG_H = 30;
const MOST_VIEWS = 6;
const FADE = 0.8; // each look, so a change is down to a tenth after 2.6 seconds
const SAME = 8; // two pictures closer than this show the same scene; a small part held up can add as little as this
const MOVED = 6; // average change in the window; camera noise stays well below
const OTHER = 13; // two whole views further apart than this show different sides
const DETAIL = 12; // the same for the window around the part; held steady in a real session it stayed under 10.2
const GATHERED = 0.4; // share of all change that the window holds when one thing moved; spread evenly it is a quarter

// Which picture to let go of for the newest: the oldest Claude has seen, or else the
// oldest the camera kept. -1 when only added photos are left that it has not seen.
export function leastNeeded(views) {
  const old = views.slice(0, -1);
  const seen = old.findIndex((v) => v.sent);
  return seen < 0 ? old.findIndex((v) => !v.added) : seen;
}

// Where to cut the close-up: the half-width, half-height window holding the
// most change, as fractions of the frame. The middle when nothing moved much.
export function closeWindow(change, cols = SIG_W, rows = SIG_H) {
  const w = cols / 2;
  const h = rows / 2;
  const middle = { x: 0.25, y: 0.25 };
  if (!change) return middle;
  const windows = [];
  for (let y = 0; y <= rows - h; y++) {
    for (let x = 0; x <= cols - w; x++) {
      let sum = 0;
      let sx = 0;
      let sy = 0;
      for (let j = y; j < y + h; j++) {
        for (let i = x; i < x + w; i++) {
          const c = change[j * cols + i];
          sum += c;
          sx += c * (i + 0.5);
          sy += c * (j + 0.5);
        }
      }
      windows.push({ x, y, sum, cx: sx / sum - w / 2, cy: sy / sum - h / 2 });
    }
  }
  const nearest = (list, x, y) => list.reduce((a, b) => (Math.hypot(b.x - x, b.y - y) < Math.hypot(a.x - x, a.y - y) ? b : a));
  const most = Math.max(...windows.map((v) => v.sum));
  if (!(most / (w * h) > MOVED)) return middle;
  // Many windows can hold a small part whole: take the one it sits in the middle of.
  const good = windows.filter((v) => v.sum >= most * 0.97);
  const { cx, cy } = nearest(good, cols / 4, rows / 4);
  const best = nearest(good, cx, cy);
  // Windows go cell by cell; settle the last half cell, but stay in the frame.
  const settle = (to, from, end) => Math.min(end, Math.max(0, from - 0.5, Math.min(from + 0.5, to)));
  return { x: settle(cx, best.x, cols - w) / cols, y: settle(cy, best.y, rows - h) / rows };
}

// The same window when it tells where the part is: null when nothing moved, or everything did.
export function partWindow(change) {
  const at = closeWindow(change);
  let inside = 0;
  eachCell(at, (i) => (inside += change[i]));
  const all = change.reduce((sum, c) => sum + c, 0);
  return inside / WINDOW > MOVED && inside / all >= GATHERED ? at : null;
}

const WINDOW = (SIG_W / 2) * (SIG_H / 2);
function eachCell(at, visit) {
  const x = Math.round(at.x * SIG_W);
  const y = Math.round(at.y * SIG_H);
  for (let j = y; j < y + SIG_H / 2; j++) for (let i = x; i < x + SIG_W / 2; i++) visit(j * SIG_W + i);
}

function differ(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return s / a.length;
}

// Whether something changed around the part, however small it is in the whole view.
function detailDiffers(a, b, at) {
  let mean = 0;
  eachCell(at, (i) => (mean += (a[i] - b[i]) / WINDOW)); // ignore a change of light
  let s = 0;
  eachCell(at, (i) => (s += Math.abs(a[i] - b[i] - mean)));
  return s / WINDOW > DETAIL;
}

// Whether two signatures show different sides. Without a window only the whole view counts.
export const otherSide = (a, b, at) => differ(a, b) > OTHER || (!!at && detailDiffers(a, b, at));

// `want` adds to what is asked of the camera (a device, a frame rate).
export function createCamera(video, { onViews = () => {}, want = () => ({}) } = {}) {
  let stream = null;
  let facing = 'environment';
  let timer = 0;
  let views = [];
  let empty = []; // signatures of scenes known to show no part
  let previous = null;
  const change = new Float32Array(SIG_W * SIG_H); // how much each cell changed lately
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

  const alike = (a, b) => differ(a.sig, b.sig) < SAME;
  // A picture does not stand for a kept side whose detail it lacks, or that side would never be sent.
  const same = (shot, side) => alike(shot, side) && !(side.at && detailDiffers(shot.sig, side.sig, side.at));

  const jpeg = (canvas, q = 0.88) => new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', q));

  function paint(source, sw, sh, longest) {
    const k = Math.min(1, longest / Math.max(sw, sh));
    const c = document.createElement('canvas');
    c.width = Math.round(sw * k);
    c.height = Math.round(sh * k);
    c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
    return c;
  }

  async function shotFrom(source, sw, sh, at = closeWindow()) {
    const canvas = paint(source, sw, sh, 2400);
    // Pictures are shrunk to about 1.2 megapixels on the way to Claude, which
    // blurs small details and ruler ticks, so the part also travels at full
    // resolution. Both are drawn before waiting, or the video would move on.
    let cut = null;
    if (sw * sh > 1.6e6) {
      cut = document.createElement('canvas');
      cut.width = Math.round(sw / 2);
      cut.height = Math.round(sh / 2);
      cut.getContext('2d').drawImage(source, Math.round(sw * at.x), Math.round(sh * at.y), cut.width, cut.height, 0, 0, cut.width, cut.height);
    }
    const sig = signature(source);
    const [blob, close] = await Promise.all([jpeg(canvas), cut && jpeg(cut, 0.9)]);
    return { id: ++serial, blob, close, sig, width: canvas.width, height: canvas.height, sent: false };
  }

  // The video keeps its last frame when the camera drops out, so ask the track too.
  // A phone used as the camera mutes its track when it pauses.
  const live = () => {
    const track = stream?.getVideoTracks()[0];
    return track?.readyState === 'live' && !track.muted && video.readyState >= 2 && video.videoWidth > 0;
  };
  const grab = async () => {
    if (!live()) return null;
    tally('pictures taken for modelling');
    const at = partWindow(change);
    return Object.assign(await shotFrom(video, video.videoWidth, video.videoHeight, closeWindow(change)), { at });
  };

  function keep(shot) {
    shot.url = URL.createObjectURL(shot.blob);
    shot.kept = Date.now();
    shot.event = trace('view', { view: shot.id, file: keepFile(`views/${String(shot.id).padStart(3, '0')}.jpg`, shot.blob), width: shot.width, height: shot.height });
    views.push(shot);
    while (views.length > MOST_VIEWS) {
      const i = leastNeeded(views);
      if (i < 0) break;
      URL.revokeObjectURL(views.splice(i, 1)[0].url);
    }
    onViews(views);
  }

  function forgetMovement() {
    previous = null;
    still = 0;
    change.fill(0);
  }

  async function watch() {
    if (!live()) return forgetMovement();
    if (document.hidden) return;
    tally('looks for a new side');
    const now = signature(video);
    if (previous) {
      still = differ(now, previous) < 3.5 ? still + 1 : 0;
      for (let i = 0; i < change.length; i++) change[i] = change[i] * FADE + Math.abs(now[i] - previous[i]);
    }
    previous = now;
    // Held steady for half a second, and unlike every side already kept.
    if (still !== 2) return;
    const at = partWindow(change);
    if (views.every((v) => otherSide(now, v.sig, at)) && empty.every((sig) => differ(sig, now) >= SAME)) keep(await grab());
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
      forgetMovement();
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
      shot.added = true;
      keep(shot);
      return shot;
    },
    same,
    // As far as is known: only scenes Claude found no part in count as empty.
    shows: (shot) => !empty.some((sig) => differ(sig, shot.sig) < SAME),
    // The picture shows no part: its side goes, and the same scene is not kept again.
    // An added photo that only looks like it stays until Claude has seen it.
    drop(shot) {
      const gone = views.filter((v) => v === shot || ((!v.added || v.sent) && alike(v, shot)));
      empty.push(shot.sig, ...gone.map((v) => v.sig));
      if (!gone.length) return;
      gone.forEach((v) => URL.revokeObjectURL(v.url));
      views = views.filter((v) => !gone.includes(v));
      onViews(views);
    },
    forget() {
      empty = [];
      views.forEach((v) => URL.revokeObjectURL(v.url));
      views = [];
      onViews(views);
    },
  };
}
