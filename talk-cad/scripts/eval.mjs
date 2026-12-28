// Accuracy check: renders parts of known size beside a ruler, has the real
// prompt and the real Claude model them from talk and pictures, then compares
// solids. Costs a few Claude calls per case. Usage: npm run eval [case ...]
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as r from 'replicad';
import { ask } from './ask.mjs';
import { serve } from './serve.mjs';
import { loadKernel } from '../test/load-kernel.js';
import { applyLine, emptyPart, lineReader } from '../src/model.js';
import { buildPrompt } from '../src/prompt.js';
import { CASES } from './eval-cases.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const kernel = await loadKernel();
const only = process.argv.slice(2);
mkdirSync('.eval', { recursive: true });

// Best overlap over the 24 ways to turn one box onto another, so a model in a
// different orientation is not marked wrong for that.
function overlap(a, b) {
  const centre = (s) => {
    const [p, q] = s.boundingBox.bounds;
    return s.clone().translate(p.map((v, i) => -(v + q[i]) / 2));
  };
  const A = centre(a);
  const va = r.measureVolume(A);
  const vb = r.measureVolume(b);
  let best = 0;
  const ups = [[0, [1, 0, 0]], [90, [1, 0, 0]], [180, [1, 0, 0]], [270, [1, 0, 0]], [90, [0, 1, 0]], [270, [0, 1, 0]]];
  for (const [deg, axis] of ups) {
    for (let k = 0; k < 4; k++) {
      const B = centre(b.clone().rotate(deg, [0, 0, 0], axis).rotate(90 * k, [0, 0, 0], [0, 0, 1]));
      const both = r.measureVolume(A.intersect(B));
      best = Math.max(best, both / (va + vb - both));
    }
  }
  return best;
}

const server = await serve(0);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 960 } });
await page.goto(`http://localhost:${server.address().port}/scripts/photo.html`);
await page.waitForFunction(() => window.ready);

const table = [];
for (const c of CASES.filter((x) => !only.length || only.includes(x.name))) {
  const truthOut = kernel.build(c.truth, { fine: true });
  if (truthOut.problems.length) throw new Error(JSON.stringify(truthOut.problems));
  const truth = kernel.body().clone();
  await page.evaluate((m) => window.setPart(m), { vertices: [...truthOut.vertices], normals: [...truthOut.normals], triangles: [...truthOut.triangles] });
  const part = emptyPart();
  const talk = [];
  let lastAsk = '';
  let report = null;
  const send = async (task, pictures, images) => {
    const prompt = buildPrompt({ part, talk, pictures, report, task, lastAsk, units: c.units });
    const t0 = Date.now();
    let first = 0;
    const errors = [];
    const reader = lineReader((line) => {
      const res = applyLine(part, line);
      if (res.kind === 'error') errors.push(res.text);
      if (res.kind === 'ask') lastAsk = res.text;
      if (res.kind === 'say') talk.push({ who: 'claude', text: res.text });
      if (res.kind === 'stop') console.log('   STOP', res.text);
    });
    const raw = await ask({
      prompt, images, effort: 'low',
      onText: (text) => {
        first ||= Date.now() - t0;
        reader.push(text);
      },
    });
    reader.push(raw, true);
    talk.forEach((t) => delete t.fresh);
    writeFileSync(`.eval/${c.name}-${talk.length}-${task}.txt`, `${raw}\n`);
    report = kernel.build(part);
    report.problems.push(...errors.map((text) => ({ id: null, level: 'error', text })));
    console.log(`   ${task}: first words ${(first / 1000).toFixed(1)}s, all ${((Date.now() - t0) / 1000).toFixed(1)}s, ${part.features.length} steps, asks "${lastAsk}"${report.problems.length ? ` PROBLEMS ${JSON.stringify(report.problems)}` : ''}`);
  };
  console.log(c.name);
  for (const [i, turn] of c.turns.entries()) {
    const images = [];
    for (const shot of turn.shots ?? []) images.push(await page.evaluate((s) => window.shoot(s), shot));
    images.forEach((data, k) => writeFileSync(`.eval/${c.name}-${i}-${k}.jpg`, Buffer.from(data, 'base64')));
    if (turn.say) talk.push({ who: 'person', text: turn.say, fresh: true });
    await send(turn.say ? 'talk' : 'look', images.map((_, k) => (k ? 'Another view from the last few seconds.' : 'The camera as they spoke.')), images);
    if (report.problems.some((p) => p.level === 'error')) await send('repair', [], []);
  }
  const score = report.empty ? 0 : overlap(truth, kernel.body());
  const dims = (b) => b.map((_, i) => i && 0) && [0, 1, 2].map((k) => +(b[1][k] - b[0][k]).toFixed(1)).sort((x, y) => x - y).join(' x ');
  table.push({ case: c.name, overlap: `${(score * 100).toFixed(1)}%`, truth: dims(truthOut.box), model: report.empty ? '-' : dims(report.box), guesses: Object.values(part.params).filter((p) => p.source === 'guess').length });
  writeFileSync(`.eval/${c.name}.json`, JSON.stringify(part, null, 1));
}
console.table(table);
await browser.close();
server.close();
