// Accuracy check: renders parts of known size, has the real prompt and the real
// Claude model them from talk and pictures, then compares the two. Costs a few
// Claude calls per case. Every case runs in its own process, eight at a time.
//   npm run eval -- [case ...] [--runs 2] [--effort low] [--check medium]
//                   [--model sonnet] [--prompt path/to/prompt.js] [--out .eval] [--shots]
// --check adds a closing "does it match?" turn at that effort, scored apart.
// --shots only renders the pictures, without asking Claude anything.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { ask } from './ask.mjs';
import { serve } from './serve.mjs';
import { shapeScore, throughHoles } from './shape-score.mjs';
import { loadKernel } from '../test/load-kernel.js';
import { applyLine, emptyPart, lineReader } from '../src/model.js';
import { CASES } from './eval-cases.mjs';

const { values: opt, positionals: only } = parseArgs({
  allowPositionals: true,
  options: {
    runs: { type: 'string', default: '1' },
    effort: { type: 'string', default: 'low' },
    model: { type: 'string', default: 'sonnet' },
    check: { type: 'string', default: '' },
    prompt: { type: 'string', default: fileURLToPath(new URL('../src/prompt.js', import.meta.url)) },
    out: { type: 'string', default: '.eval' },
    shots: { type: 'boolean', default: false },
    child: { type: 'string', default: '' },
  },
});
mkdirSync(opt.out, { recursive: true });
const chosen = CASES.filter((c) => !only.length || only.some((o) => c.name.startsWith(o)));
if (opt.child) await runCase(chosen[0], opt.child);
else await runAll();

async function runAll() {
  const jobs = chosen.flatMap((c) => Array.from({ length: +opt.runs }, (_, i) => ({ name: c.name, run: String(i + 1) })));
  const rows = [];
  const next = async () => {
    for (let job; (job = jobs.shift());) {
      const file = join(opt.out, `${job.name}-${job.run}.row.json`);
      rmSync(file, { force: true });
      const args = [fileURLToPath(import.meta.url), job.name, '--child', job.run, '--effort', opt.effort, '--model', opt.model, '--check', opt.check, '--prompt', opt.prompt, '--out', opt.out];
      const child = spawn(process.execPath, opt.shots ? [...args, '--shots'] : args, { timeout: 300000 });
      let log = '';
      child.stdout.on('data', (d) => (log += d));
      child.stderr.on('data', (d) => (log += d));
      await new Promise((done) => child.on('close', done));
      process.stdout.write(log);
      if (existsSync(file)) rows.push(JSON.parse(readFileSync(file, 'utf8')));
      else if (!opt.shots) rows.push({ case: job.name, run: job.run, failed: log.trim().split('\n').at(-1) });
    }
  };
  await Promise.all(Array.from({ length: 8 }, next));
  rows.sort((a, b) => CASES.findIndex((c) => c.name === a.case) - CASES.findIndex((c) => c.name === b.case) || a.run - b.run);
  writeFileSync(join(opt.out, 'rows.json'), JSON.stringify(rows, null, 1));
  if (rows.length) console.table(rows);
}

async function runCase(c, run) {
  const { buildPrompt } = await import(pathToFileURL(resolve(opt.prompt)).href);
  const kernel = await loadKernel();
  const { chromium } = createRequire(import.meta.url)('playwright');
  const server = await serve(0);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 960 } });
  const base = join(opt.out, `${c.name}-${run}`);
  try {
    await page.goto(`http://localhost:${server.address().port}/scripts/photo.html`);
    await page.waitForFunction(() => window.ready);
    const truthOut = kernel.build(c.truth, { fine: true });
    if (truthOut.problems.length) throw new Error(JSON.stringify(truthOut.problems));
    truthOut.body = kernel.body().clone();
    const mesh = (m) => ({ vertices: [...m.vertices], normals: [...m.normals], triangles: [...m.triangles], lines: [...m.lines], box: m.box });
    await page.evaluate((m) => window.setPart(m), mesh(truthOut));
    const turns = [];
    for (const [i, turn] of c.turns.entries()) {
      const images = [];
      for (const shot of turn.shots ?? []) images.push(await page.evaluate((s) => window.shoot(s), shot));
      images.forEach((data, k) => writeFileSync(`${base}-${i}-${k}.jpg`, Buffer.from(data, 'base64')));
      turns.push({ say: turn.say, images });
    }
    if (opt.shots) return;

    // The same four-view picture of the model that the app sends.
    const sheet = async () => {
      const data = await page.evaluate(async (m) => {
        if (!window.viewer) {
          const { createViewer } = await import('/src/viewer.js');
          const box = document.body.appendChild(document.createElement('div'));
          box.style.cssText = 'position:relative;width:400px;height:300px';
          const [canvas, ruler] = [0, 1].map(() => box.appendChild(document.createElement('canvas')));
          window.viewer = createViewer({ canvas, ruler, labels: box.appendChild(document.createElement('div')) });
        }
        const typed = { ...m, vertices: new Float32Array(m.vertices), normals: new Float32Array(m.normals), triangles: new Uint32Array(m.triangles), lines: new Float32Array(m.lines) };
        window.viewer.show({ empty: false, problems: [], ghosts: {}, ...typed });
        const blob = await window.viewer.sheet();
        const bytes = new Uint8Array(await blob.arrayBuffer());
        return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));
      }, mesh(report));
      return data;
    };

    const part = emptyPart();
    const talk = [];
    const times = [];
    let lastAsk = '';
    const asks = [];
    let report = null;
    let sends = 0;
    const send = async (task, pictures, images, effort) => {
      ask.warm({ model: opt.model, effort }); // the app has one waiting, too
      await new Promise((ok) => setTimeout(ok, 3000));
      if (task !== 'repair' && report && !report.empty) {
        images = [...images, await sheet()];
        pictures = [...pictures, 'MODEL: the current CAD model from four sides. Not a photo.'];
        writeFileSync(`${base}-sheet-${sends}.jpg`, Buffer.from(images.at(-1), 'base64'));
      }
      const prompt = buildPrompt({ part, talk, pictures, report, task, lastAsk, asks: asks.slice(-8), units: c.units });
      const t0 = Date.now();
      let first = 0;
      let seen = 0; // when there was first something to see
      const errors = [];
      const reader = lineReader((line) => {
        const res = applyLine(part, line);
        if (res.kind === 'error') errors.push(res.text);
        if (res.kind === 'feature') seen ||= Date.now() - t0;
        if (res.kind === 'ask') asks.push((lastAsk = res.text));
        if (res.kind === 'say') talk.push({ who: 'claude', text: res.text });
        if (res.kind === 'stop') console.log('   STOP', res.text);
      });
      const raw = await ask({
        prompt, images, effort, model: opt.model,
        onText: (text) => {
          first ||= Date.now() - t0;
          reader.push(text);
        },
      });
      reader.push(raw, true);
      const took = (Date.now() - t0) / 1000;
      times.push(`${task} ${(first / 1000).toFixed(0)}/${(seen / 1000).toFixed(0)}/${took.toFixed(0)}s`);
      talk.forEach((t) => delete t.fresh);
      writeFileSync(`${base}-reply-${sends++}-${task}.txt`, `${raw}\n`);
      report = kernel.build(part, { fine: true });
      report.problems.push(...errors.map((text) => ({ id: null, level: 'error', text })));
      console.log(`${c.name} ${run} ${task}: first words ${(first / 1000).toFixed(1)}s, first shape ${(seen / 1000).toFixed(1)}s, all ${took.toFixed(1)}s, ${part.features.length} steps, asks "${lastAsk}"${report.problems.length ? ` PROBLEMS ${JSON.stringify(report.problems)}` : ''}`);
      if (task !== 'repair' && report.problems.some((p) => p.level === 'error')) await send('repair', [], [], effort);
    };
    const pct = (x) => +(x * 100).toFixed(1);
    const shape = () => (report.empty ? { size: 0, shape: 0, form: 0 } : shapeScore(truthOut, { ...report, body: kernel.body() }));

    for (const turn of turns) {
      if (turn.say) talk.push({ who: 'person', text: turn.say, fresh: true });
      const names = turn.images.map((_, k) => (k ? 'Another view from the last few seconds.' : turn.say ? 'The camera as they spoke.' : 'The camera now.'));
      // As in the app: words are acted on at once with one picture, and what
      // the pictures show is worked in straight after.
      if (turn.say) await send(part.features.length ? 'words' : 'rough', names.slice(0, 1), turn.images.slice(0, 1), opt.effort);
      if (!turn.say || turn.images.length > 1 || turn === turns[0]) await send(turn === turns[0] ? 'fill' : 'look', names, turn.images, opt.effort);
      turn.shape = pct(shape().shape);
    }
    const before = shape();
    let after = before;
    const row = { case: c.name, run, 'shape by turn': turns.map((t) => t.shape).join(' > '), shape: pct(before.shape), form: pct(before.form) };
    if (opt.check) {
      const views = turns.flatMap((t) => t.images).slice(-5);
      await send('check', views.map((_, k) => (k ? 'Another side of the part, seen earlier.' : 'The camera now.')), views, opt.check);
      after = shape();
      Object.assign(row, { 'shape checked': pct(after.shape), 'form checked': pct(after.form) });
    }
    const dims = (b) => [0, 1, 2].map((k) => +(b[1][k] - b[0][k]).toFixed(1)).sort((x, y) => x - y).join(' x ');
    Object.assign(row, {
      size: pct(after.size),
      openings: `${report.empty ? 0 : throughHoles(report)}/${throughHoles(truthOut)}`,
      faces: `${report.empty ? 0 : kernel.body().faces.length}/${truthOut.body.faces.length}`,
      truth: dims(truthOut.box),
      model: report.empty ? '-' : dims(report.box),
      guesses: Object.values(part.params).filter((p) => p.source === 'guess').length,
      times: times.join(', '),
      asks: lastAsk,
    });
    writeFileSync(`${base}.json`, JSON.stringify(part, null, 1));
    if (!report.empty) writeFileSync(`${base}-final.jpg`, Buffer.from(await sheet(), 'base64'));
    writeFileSync(`${base}.row.json`, JSON.stringify(row));
  } finally {
    await browser.close();
    server.close();
    ask.close();
  }
}
