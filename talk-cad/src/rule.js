// The steel rule under the model. Its marks measure the model, and while someone
// talks they stand up out of it, so that it shows it is listening.

const AIR = 40; // of its height above the edge, where the marks rise
const SPEED = 90; // marks a second that a sound runs along the rule
const KEPT = 160; // how many moments back it remembers
const TICK = 1000 / SPEED;
const FALL = 0.86; // how much of a sound is left one moment later

export function createRule(canvas) {
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let scale = null; // where zero is, how many pixels a millimetre takes, and whether it reads in inches
  let loudness = null; // how loud it is now, from 0 to 1, while it listens
  let past = []; // how loud it was, newest first
  let last = 0;

  function resize() {
    canvas.width = Math.round(canvas.clientWidth * devicePixelRatio);
    canvas.height = Math.round(canvas.clientHeight * devicePixelRatio);
  }

  function draw() {
    const g = canvas.getContext('2d');
    const dpr = devicePixelRatio;
    const w = canvas.width / dpr;
    const h = canvas.height / dpr - AIR;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h + AIR);
    if (!scale || !(scale.perMm > 0)) return;
    const style = getComputedStyle(canvas);
    const { zero, perMm, inch } = scale;
    const base = inch ? 25.4 : 1;
    const ladder = inch ? [1 / 16, 1 / 8, 1 / 4, 1 / 2, 1, 2, 6, 12, 60, 120] : [0.1, 0.5, 1, 5, 10, 50, 100, 500, 1000, 5000];
    const at = Math.max(0, ladder.findIndex((s) => s * base * perMm >= 5));
    const minor = ladder[at];
    const big = ladder.find((s) => s * base * perMm >= 46) ?? ladder.at(-1);
    const step = minor * base * perMm;
    g.font = `600 14px ${style.fontFamily}`;
    g.textBaseline = 'alphabetic';
    for (let i = Math.ceil(-zero / step); zero + i * step < w; i++) {
      const v = i * minor;
      const major = Math.abs(v / big - Math.round(v / big)) < 1e-6;
      const mid = Math.abs((2 * v) / big - Math.round((2 * v) / big)) < 1e-6;
      const x = Math.round((zero + i * step) * dpr) / dpr;
      g.fillStyle = style.color;
      g.globalAlpha = v < 0 ? 0.35 : 1;
      g.fillRect(x, AIR, 1, major ? h * 0.62 : mid ? h * 0.42 : h * 0.26);
      if (major) g.fillText(String(Math.abs(+v.toFixed(2))), x + 5, AIR + h * 0.78);
      const loud = past[Math.floor((x / w) * KEPT)] ?? 0;
      if (loud < 0.02) continue;
      g.fillStyle = '#fff';
      g.globalAlpha = 0.35 + 0.65 * loud;
      const tall = loud * (AIR - 2) * (major ? 1 : mid ? 0.8 : 0.6);
      g.fillRect(x, AIR - tall, major ? 2 : 1.5, tall);
    }
    g.globalAlpha = 1;
  }

  function move(now) {
    const steps = Math.min(KEPT, Math.floor((now - last) / TICK));
    if (steps > 0) {
      last += steps * TICK;
      if (now - last > 1000) last = now; // the page was asleep
      const loud = still.matches ? 0 : Math.min(1, loudness?.() ?? 0);
      for (let i = 0; i < steps; i++) past.unshift(Math.max(loud, (past[0] ?? 0) * FALL));
      past.length = Math.min(past.length, KEPT);
      if (past.some((p) => p >= 0.02)) draw();
      else if (past.length) {
        past = [];
        draw();
      }
    }
    if (loudness || past.length) requestAnimationFrame(move);
    else last = 0;
  }

  return {
    resize,
    // Called each time the model is drawn, so that zero stays on its left edge.
    measure(now) {
      scale = now;
      draw();
    },
    // `loud()` tells how loud it is, or null when nobody is listened to.
    listen(loud) {
      loudness = loud;
      if (!loud || last) return;
      last = performance.now();
      requestAnimationFrame(move);
    },
  };
}
