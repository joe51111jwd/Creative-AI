// Measuring on a frozen picture: two marks on the ruler set the scale, two
// marks on the part read the size. Works for anything in the ruler's plane.

const GRAB = 34; // finger reach in px

export function createMeasure({ canvas, onChange }) {
  const g = canvas.getContext('2d');
  let image = null;
  let marks = null; // in picture pixels: [ruler a, ruler b, part a, part b]
  let held = -1;
  let fit = null;
  let known = 10; // mm between the ruler marks, or null while that is not understood
  let moved = [false, false]; // whether a ruler mark and a part mark were dragged on this picture

  const span = (i) => Math.hypot(marks[i].x - marks[i + 1].x, marks[i].y - marks[i + 1].y);
  // Where the marks start says nothing about the part, so a pair counts only once it was dragged.
  const placed = () => marks && { ruler: moved[0] && span(0) > 1, part: moved[1] };
  const value = () => (known && placed()?.ruler && placed().part ? (span(2) / span(0)) * known : null);
  const tell = () => onChange(value(), placed());

  function layout() {
    const { clientWidth: w, clientHeight: h } = canvas;
    canvas.width = Math.round(w * devicePixelRatio);
    canvas.height = Math.round(h * devicePixelRatio);
    const k = Math.min(w / image.width, h / image.height);
    fit = { k, x: (w - image.width * k) / 2, y: (h - image.height * k) / 2, w, h };
  }
  const toScreen = (p) => [fit.x + p.x * fit.k, fit.y + p.y * fit.k];

  function line(i, color) {
    const [a, b] = [toScreen(marks[i]), toScreen(marks[i + 1])];
    const n = Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2;
    for (const [width, style] of [[5, 'rgba(0,0,0,.55)'], [2, color]]) {
      g.lineWidth = width;
      g.strokeStyle = style;
      g.beginPath();
      g.moveTo(...a);
      g.lineTo(...b);
      for (const p of [a, b]) {
        g.moveTo(p[0] - Math.cos(n) * 15, p[1] - Math.sin(n) * 15);
        g.lineTo(p[0] + Math.cos(n) * 15, p[1] + Math.sin(n) * 15);
      }
      g.stroke();
    }
    for (const p of [a, b]) {
      g.beginPath();
      g.arc(p[0], p[1], 9, 0, 7);
      g.lineWidth = 3;
      g.strokeStyle = color;
      g.fillStyle = 'rgba(0,0,0,.25)';
      g.fill();
      g.stroke();
    }
  }

  // A magnifier beside the finger, so a mark can sit exactly on a ruler tick.
  function loupe() {
    const m = marks[held];
    const [sx, sy] = toScreen(m);
    const r = 62;
    const x = Math.max(r + 6, Math.min(fit.w - r - 6, sx));
    const y = sy > r * 2 + 40 ? sy - r - 40 : sy + r + 40;
    const zoom = Math.max(fit.k * 4, 1.5);
    g.save();
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fillStyle = '#000';
    g.fill();
    g.clip();
    g.drawImage(image, m.x - r / zoom, m.y - r / zoom, (2 * r) / zoom, (2 * r) / zoom, x - r, y - r, 2 * r, 2 * r);
    g.strokeStyle = held < 2 ? '#fff' : '#ff5b1f';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(x - r, y);
    g.lineTo(x - 5, y);
    g.moveTo(x + 5, y);
    g.lineTo(x + r, y);
    g.moveTo(x, y - r);
    g.lineTo(x, y - 5);
    g.moveTo(x, y + 5);
    g.lineTo(x, y + r);
    g.stroke();
    g.restore();
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.lineWidth = 3;
    g.strokeStyle = '#fff';
    g.stroke();
  }

  function draw() {
    if (!image) return;
    g.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    g.fillStyle = '#101214';
    g.fillRect(0, 0, fit.w, fit.h);
    g.drawImage(image, fit.x, fit.y, image.width * fit.k, image.height * fit.k);
    line(0, '#ffffff');
    line(2, '#ff5b1f');
    if (held >= 0) loupe();
  }

  const at = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (!image) return;
    const p = at(e);
    let best = GRAB;
    marks.forEach((m, i) => {
      const [x, y] = toScreen(m);
      const d = Math.hypot(x - p.x, y - p.y);
      if (d < best) {
        best = d;
        held = i;
      }
    });
    if (held < 0) return;
    canvas.setPointerCapture(e.pointerId);
    draw();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (held < 0) return;
    const p = at(e);
    marks[held] = {
      x: Math.max(0, Math.min(image.width, (p.x - fit.x) / fit.k)),
      y: Math.max(0, Math.min(image.height, (p.y - fit.y) / fit.k)),
    };
    moved[held >> 1] = true;
    draw();
    tell();
  });
  const drop = () => {
    held = -1;
    draw();
  };
  canvas.addEventListener('pointerup', drop);
  canvas.addEventListener('pointercancel', drop);
  const watch = new ResizeObserver(() => {
    if (image && canvas.clientWidth) {
      layout();
      draw();
    }
  });
  watch.observe(canvas);

  function close() {
    image?.close();
    image = marks = null;
    held = -1;
    moved = [false, false];
  }

  return {
    async open(blob) {
      close();
      tell();
      image = await createImageBitmap(blob);
      const { width: w, height: h } = image;
      marks = [{ x: w * 0.3, y: h * 0.68 }, { x: w * 0.5, y: h * 0.68 }, { x: w * 0.3, y: h * 0.42 }, { x: w * 0.7, y: h * 0.42 }];
      layout();
      draw();
      tell();
    },
    close,
    setKnown(mm) {
      known = mm;
      tell();
    },
  };
}
