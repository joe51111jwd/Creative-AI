// Renders the four pictures the built-in example shows in place of a camera.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { serve } from './serve.mjs';
import { loadKernel } from '../test/load-kernel.js';
import { applyLine, emptyPart } from '../src/model.js';
import { EXAMPLE } from '../src/example.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const part = emptyPart();
for (const beat of EXAMPLE) for (const line of beat.lines) applyLine(part, line);
const out = (await loadKernel()).build(part, { fine: true });
if (out.problems.length) throw new Error(JSON.stringify(out.problems));

const SHOTS = [
  { eye: [95, -190, 125], look: [2, -34, -8], fov: 30, rule: { at: [-62, -26, 0], rot: [0, 0, 0] } },
  { eye: [30, -215, 45], look: [0, 0, 17], fov: 26, rule: { at: [36, 14, 0], rot: [90, 0, 90], len: 60 } },
  { eye: [-20, -90, 190], look: [0, -4, 4], fov: 30, rule: { at: [-50, -8, 4], rot: [0, 0, 0] } },
  { eye: [-130, -150, 85], look: [0, 0, 10], fov: 28 },
];
const server = await serve(0);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 960 } });
await page.goto(`http://localhost:${server.address().port}/scripts/photo.html`);
await page.waitForFunction(() => window.ready);
await page.evaluate((m) => window.setPart(m), { vertices: [...out.vertices], normals: [...out.normals], triangles: [...out.triangles] });
mkdirSync('example', { recursive: true });
for (const [i, shot] of SHOTS.entries()) {
  writeFileSync(`example/${i + 1}.jpg`, Buffer.from(await page.evaluate((s) => window.shoot(s), shot), 'base64'));
}
await browser.close();
server.close();
