// Accuracy check: renders parts of known size, has the real prompt and the real
// Claude model them from talk and pictures, then compares the two. Costs a few
// Claude calls per case. Every case runs in its own process, eight at a time.
//   npm run eval -- [case ...] [--runs 2] [--effort low] [--check medium]
//                   [--model sonnet] [--prompt path/to/prompt.js] [--out .eval] [--shots] [--silent]
// --check adds a closing "does it match?" turn at that effort, scored apart.
// --shots only renders the pictures, without asking Claude anything.
// --silent leaves out every word, as when nobody speaks: the first pictures go out as
// "fill", the later ones as "look". Its files are named <case>-silent-<run>.
// "sides right" counts the photos whose side Claude named as the camera saw it, of those
// it was asked to name. Slanted photos that show two sides about equally are left out.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { ask } from './ask.mjs';
import { serve } from './serve.mjs';
import { drawSheet, plainMesh } from './sheet.mjs';
import { shapeScore, throughHoles } from './shape-score.mjs';
import { loadKernel } from '../test/load-kernel.js';
import { applyLine, emptyPart, hasInside, lineReader, modelText } from '../src/model.js';
import { CASES, sideOf } from './eval-cases.mjs';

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
    silent: { type: 'boolean', default: false },
    child: { type: 'string', default: '' },
  },
});
mkdirSync(opt.out, { recursive: true });
const chosen = CASES.filter((c) => !only.length || only.some((o) => c.name.startsWith(o)));
const baseOf = (name, run) => join(opt.out, `${name}${opt.silent ? '-silent' : ''}-${run}`);
if (opt.child) await runCase(chosen[0], opt.child);
else await runAll();

async function runAll() {
  const jobs = chosen.flatMap((c) => Array.from({ length: +opt.runs }, (_, i) => ({ name: c.name, run: String(i + 1) })));
  const rows = [];
  const next = async () => {
    for (let job; (job = jobs.shift());) {
      const file = `${baseOf(job.name, job.run)}.row.json`;
      rmSync(file, { force: true });
      const args = [fileURLToPath(import.meta.url), job.name, '--child', job.run, '--effort', opt.effort, '--model', opt.model, '--check', opt.check, '--prompt', opt.prompt, '--out', opt.out];
      const child = spawn(process.execPath, [...args, ...(opt.shots ? ['--shots'] : []), ...(opt.silent ? ['--silent'] : [])], { timeout: 300000 });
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
  const base = baseOf(c.name, run);
  try {
    await page.goto(`http://localhost:${server.address().port}/scripts/photo.html`);
    await page.waitForFunction(() => window.ready);
    const truthOut = kernel.build(c.truth, { fine: true });
    if (truthOut.problems.length) throw new Error(JSON.stringify(truthOut.problems));
    truthOut.body = kernel.body().clone();
    await page.evaluate((m) => window.setPart(m), plainMesh(truthOut));
    const turns = [];
    for (const [i, turn] of c.turns.entries()) {
      const photos = [];
      for (const shot of turn.shots ?? []) photos.push({ data: await page.evaluate((s) => window.shoot(s), shot), side: sideOf(shot) });
      photos.forEach(({ data }, k) => writeFileSync(`${base}-${i}-${k}.jpg`, Buffer.from(data, 'base64')));
      turns.push({ say: opt.silent ? undefined : turn.say, photos });
    }
    if (opt.shots) return;

    // The same picture of the model that the app sends.
    const sheet = () => drawSheet(page, report, hasInside(part));

    const part = emptyPart();
    const talk = [];
    const times = [];
    let lastAsk = '';
    const asks = [];
    let report = null;
    let sends = 0;
    const send = async (task, pictures, photos, effort) => {
      let images = photos.map((p) => p.data);
      if (['fill', 'look', 'check'].includes(task)) photos.forEach((p) => (p.asked = true)); // the tasks that ask for the sides
      ask.warm({ model: opt.model, effort }); // the app has one waiting, too
      await new Promise((ok) => setTimeout(ok, 3000));
      if (task !== 'repair' && report && !report.empty) {
        images = [...images, await sheet()];
        pictures = [...pictures, modelText(part)];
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
        if (res.kind === 'seen') {
          for (const { picture, side, sure } of res.pictures) {
            const photo = photos[picture - 1]; // the MODEL picture has none
            if (photo && (sure || !photo.named?.sure)) photo.named = { side, sure }; // as in the app, a doubt does not undo what was sure
          }
        }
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
      const names = turn.photos.map((_, k) => (k ? 'Another view from the last few seconds.' : turn.say ? 'The camera as they spoke.' : 'The camera now.'));
      // As in the app: words are acted on at once with one picture, and what
      // the pictures show is worked in straight after.
      if (turn.say) await send(part.features.length ? 'words' : 'rough', names.slice(0, 1), turn.photos.slice(0, 1), opt.effort);
      if (!turn.say || turn.photos.length > 1 || turn === turns[0]) await send(turn === turns[0] ? 'fill' : 'look', names, turn.photos, opt.effort);
      turn.shape = pct(shape().shape);
    }
    const before = shape();
    let after = before;
    const row = { case: c.name, run, 'shape by turn': turns.map((t) => t.shape).join(' > '), shape: pct(before.shape), form: pct(before.form) };
    if (opt.check) {
      const views = turns.flatMap((t) => t.photos).slice(-5);
      await send('check', views.map((_, k) => (k ? 'Another side of the part, seen earlier.' : 'The camera now.')), views, opt.check);
      after = shape();
      Object.assign(row, { 'shape checked': pct(after.shape), 'form checked': pct(after.form) });
    }
    const clear = turns.flatMap((t) => t.photos).filter((p) => p.asked && p.side);
    const dims = (b) => [0, 1, 2].map((k) => +(b[1][k] - b[0][k]).toFixed(1)).sort((x, y) => x - y).join(' x ');
    Object.assign(row, {
      'sides right': `${clear.filter((p) => p.named?.side === p.side).length}/${clear.length}`,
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
