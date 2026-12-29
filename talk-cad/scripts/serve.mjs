// Local server: the page on http://localhost:4747, recordings written to
// recordings/, and Claude answered by the Claude Code CLI.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MODELS, USUAL } from '../src/claude.js';
import { ask } from './ask.mjs';
import { HOME, record, version } from './record-store.mjs';
import { toJpeg } from './to-jpeg.mjs';
import { WAITING, followCode, keepRunning } from './update.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json' };

export function serve(port = 4747, answer = ask, update = null) {
  const handle = async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    // Only this page may use it: not another website, nor a name pointed at this machine.
    const own = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? '');
    const from = req.headers.origin;
    if (!own || (from && from !== `http://${req.headers.host}`)) return res.writeHead(403).end();
    update?.note(req, res, url);
    if (url.pathname.startsWith('/rec/')) return record(req, res, url);
    if (req.method === 'POST' && url.pathname === '/jpeg') return toJpeg(req, res);
    // The page asks this when it opens and when a session starts. `real` says whether that is about a real part (1) or one made from words alone (0).
    if (url.pathname === '/claude') {
      const state = (await answer.status?.()) ?? 'ready';
      if (state === 'ready') answer.warm?.({ ready: Number(url.searchParams.get('ahead')) || undefined, real: { 0: false, 1: true }[url.searchParams.get('real')] });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ state }));
    }
    if (req.method === 'POST' && url.pathname === '/ask') {
      let body = '';
      req.setEncoding('utf8'); // a character may be split between two chunks
      for await (const chunk of req) body += chunk;
      const stop = new AbortController();
      res.on('close', () => stop.abort());
      let sent = 0;
      try {
        const { prompt, images, effort, model = USUAL } = JSON.parse(body);
        if (!MODELS.includes(model)) { // it ends up on a command line
          res.writeHead(400, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ code: 'unknown_model', message: 'That model is not one of those known here' }));
        }
        const askOf = (which) => {
          res.setHeader('X-Model', which);
          return answer({
            prompt, images, effort, model: which, signal: stop.signal,
            onText: (text) => {
              if (!res.headersSent) res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
              res.write(text.slice(sent));
              sent = text.length;
            },
          });
        };
        const answering = askOf(model);
        answer.warm?.(); // for whatever is said next
        await answering.catch((err) => {
          const away = err.code === 'no_model' || err.code === 'usage_limit'; // the limit may be that model's own
          if (model === USUAL || !away || res.headersSent || stop.signal.aborted) throw err;
          console.error(`${model}: ${err.message}. Asking ${USUAL} instead.`);
          return askOf(USUAL);
        });
        res.end();
      } catch (err) {
        if (!stop.signal.aborted) console.error(err.message);
        if (res.headersSent || stop.signal.aborted) return res.destroy();
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ code: err.code ?? 'failed', message: err.message }));
      }
      return;
    }
    let name;
    try {
      name = decodeURIComponent(url.pathname);
    } catch {
      return res.writeHead(400).end('bad address');
    }
    const file = path.join(root, name === '/' ? 'index.html' : name);
    if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
    if (update && path.extname(file) === '.html' && await update.due()) {
      if (!update.busy()) {
        res.on('close', () => {
          answer.close?.();
          update.restart();
        });
      }
      res.writeHead(503, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store', Connection: 'close' });
      return res.end(WAITING);
    }
    try {
      const data = await readFile(file);
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(data);
    } catch {
      res.writeHead(404).end('not found');
    }
  };
  // A mistake in one request must not end the server: a recording may be running.
  const server = createServer((req, res) => handle(req, res).catch((err) => {
    console.error(err.message);
    if (res.headersSent) res.destroy();
    else res.writeHead(500).end();
  }));
  // Loopback only: /ask spends this machine's Claude sign-in.
  return new Promise((ok, no) => server.once('error', no).listen(port, '127.0.0.1', () => ok(server)));
}

const started = process.argv[1] === fileURLToPath(import.meta.url) && !process.argv.includes('--check');
if (started && !process.send) keepRunning(process.argv.slice(2));
else if (started) {
  process.on('disconnect', () => process.exit());
  const port = Number(process.env.PORT ?? 4747);
  const address = `http://localhost:${port}`;
  let running = false;
  try {
    await serve(port, ask, followCode());
  } catch (e) {
    if (e.code !== 'EADDRINUSE') throw e;
    running = await fetch(`${address}/rec/info`).then((r) => r.ok && r.json(), () => false);
    if (!running) {
      console.error(`Another program is using port ${port}. Start Talk CAD on another one: PORT=4848 ./start.command`);
      process.exit(1);
    }
    // One from before it could update itself goes on running the code it was started with.
    if (!running.updates && running.commit !== version.commit) {
      console.error('An older Talk CAD is still running in another Terminal window. Close that window, then start this again.');
      process.exit(1);
    }
  }
  console.log(`Talk CAD is ${running ? 'already ' : ''}running: ${address}\nRecordings are saved in ${HOME}${running ? '' : '\nKeep this window open while you record. Press Control-C to quit.'}`);
  if (process.argv.includes('--open') && process.platform === 'darwin') {
    spawn('open', ['-a', 'Google Chrome', address], { stdio: 'ignore' }).on('exit', (code) => code && spawn('open', [address]));
  }
}
