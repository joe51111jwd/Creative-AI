// A running server takes on its own new code when the page is reloaded, but
// not while something is being recorded or answered.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { appendFileSync, chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'talk-cad-update-')));
const at = (...names) => path.join(dir, ...names);
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

// A copy of the app with stand-ins for npm, which writes down what it was asked, and for claude.
for (const name of ['scripts', 'src', 'index.html', 'package.json', 'package-lock.json']) cpSync(path.join(app, name), at(name), { recursive: true });
for (const name of ['bin', 'node_modules', 'vendor']) mkdirSync(at(name));
copyFileSync(at('package-lock.json'), at('node_modules/.package-lock.json'));
for (const name of ['opencascade.wasm', 'NOTICE.txt']) writeFileSync(at('vendor', name), '');
const program = (name, code) => {
  writeFileSync(at('bin', name), `#!${process.execPath}\n${code}`);
  chmodSync(at('bin', name), 0o755);
};
program('npm', `import fs from 'node:fs';
fs.appendFileSync('npm.log', process.argv.slice(2).join(' ') + '\\n');
if (process.argv[2] === 'ci') fs.writeFileSync('node_modules/.package-lock.json', fs.readFileSync('package-lock.json'));
else fs.writeFileSync('vendor/NOTICE.txt', '');`);
program('claude', `process.stdin.resume().on('end', () => setTimeout(() => {
  for (const delta of [{ type: 'text_delta', text: 'done' }, { stop_reason: 'end_turn' }]) console.log(JSON.stringify({ type: 'stream_event', event: { delta } }));
}, 1500));`);

const port = await new Promise((ok) => {
  const s = createServer().listen(0, '127.0.0.1', () => {
    const { port } = s.address();
    s.close(() => ok(port));
  });
});
const url = `http://localhost:${port}`;
const env = { ...process.env, PORT: port, PATH: `${at('bin')}${path.delimiter}${process.env.PATH}`, TALK_CAD_RECORDINGS: at('recordings') };
const server = spawn(process.execPath, [at('scripts/serve.mjs')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
for (const out of [server.stdout, server.stderr]) out.on('data', (d) => (log += d));
const starts = () => log.split('Talk CAD is running').length - 1;
test.after(async () => {
  server.kill();
  await wait(300);
  rmSync(dir, { recursive: true, force: true });
});

for (let n = 0; n < 100 && !starts(); n++) await wait(100);
assert.equal(starts(), 1, `the server did not start:\n${log}`);

const load = () => fetch(url, { signal: AbortSignal.timeout(5000) }).then((r) => r.status, () => 0);
// What the page does after a reload: ask again until the real page is there.
async function reload() {
  for (let n = 0; n < 100; n++) {
    if ((await load()) === 200) return;
    await wait(100);
  }
  assert.fail(`the page did not come back:\n${log}`);
}
const post = (to, body) => fetch(url + to, { method: 'POST', body: JSON.stringify(body) }).then((r) => r.json());
const edit = (file, from, to) => {
  const old = readFileSync(at(file), 'utf8');
  assert.ok(old.includes(from), `${file} has no ${from}`);
  writeFileSync(at(file), old.replace(from, to));
};
// Changes what summarize() gives, so an answer shows which code made it.
const setSummary = (to) => {
  const file = at('scripts/summary.mjs');
  const old = readFileSync(file, 'utf8').replace(/export const summarize = .*\n/, '');
  writeFileSync(file, `${old.replace('export async function summarize(', 'async function summarizeReal(')}export const summarize = async () => ({ made: '${to}' });\n`);
};

let id;
const summary = () => fetch(`${url}/rec/${id}/summary`).then((r) => r.json()).then((s) => s.made);
const write = () => post(`/rec/${id}/write?file=events.ndjson&at=0`, {});

test('a reload without changes does not start the server again', async () => {
  assert.equal(await load(), 200);
  assert.equal(await load(), 200);
  assert.equal(starts(), 1);
  assert.ok(!existsSync(at('npm.log')));
});

test('a change to summary.mjs is in effect after a reload', async () => {
  ({ id } = await post('/rec/new', {}));
  setSummary('first');
  await reload();
  assert.equal(await summary(), 'first');
  assert.equal(starts(), 2);
});

test('a change during a recording waits until that is saved', async () => {
  ({ id } = await post('/rec/new', {}));
  await write();
  setSummary('second');
  assert.equal(await load(), 503);
  await write();
  assert.equal(await load(), 503);
  assert.equal(await summary(), 'first');
  assert.equal(starts(), 2);
  assert.deepEqual(await post(`/rec/${id}/finish`, { seconds: 1 }), { made: 'first' });
  await reload();
  assert.equal(await summary(), 'second');
});

test('a change during an answer from Claude waits until that is there', async () => {
  const answer = fetch(`${url}/ask`, { method: 'POST', body: JSON.stringify({ prompt: 'Hello', images: [] }) }).then((r) => r.text());
  await wait(200);
  setSummary('third');
  assert.equal(await load(), 503);
  assert.equal(await answer, 'done');
  await reload();
  assert.equal(await summary(), 'third');
});

test('in a browser, one reload ends at the real page', async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(url);
    const title = await page.title();
    setSummary('fourth');
    await page.reload();
    assert.equal(await page.title(), 'Talk CAD is updating');
    await page.waitForFunction((t) => document.title === t, title, { timeout: 10000 });
    assert.equal(await summary(), 'fourth');
  } finally {
    await browser.close();
  }
});

test('new libraries are fetched first', async () => {
  edit('package-lock.json', '"version": "0.182.0"', '"version": "0.182.1"');
  await reload();
  assert.equal(readFileSync(at('npm.log'), 'utf8'), 'ci --no-fund --no-audit\nrun --silent vendor\n');
});

test('code that does not start leaves the old server running', async () => {
  const before = starts();
  appendFileSync(at('scripts/summary.mjs'), 'export const = ;\n');
  assert.equal(await load(), 200);
  assert.equal(await summary(), 'fourth');
  assert.equal(starts(), before);
  assert.match(log, /does not start, so the old one goes on/);
});
