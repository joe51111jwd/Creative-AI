// Local server: the page on http://localhost:4747, recordings written to
// recordings/, and Claude (when asked for) answered by the Claude Code CLI.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ask } from './ask.mjs';
import { HOME, record } from './record-store.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json' };

export function serve(port = 4747, answer = ask) {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    // Only this page may use it: not another website, nor a name pointed at this machine.
    const own = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? '');
    const from = req.headers.origin;
    if (!own || (from && from !== `http://${req.headers.host}`)) return res.writeHead(403).end();
    if (url.pathname.startsWith('/rec/')) return record(req, res, url);
    if (req.method === 'POST' && url.pathname === '/ask') {
      let body = '';
      for await (const chunk of req) body += chunk;
      const stop = new AbortController();
      res.on('close', () => stop.abort());
      let sent = 0;
      try {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.flushHeaders(); // or Chrome quietly resends the request when it fails
        const { prompt, images, effort } = JSON.parse(body);
        await answer({
          prompt, images, effort, signal: stop.signal,
          onText: (text) => {
            res.write(text.slice(sent));
            sent = text.length;
          },
        });
        res.end();
      } catch (err) {
        if (!stop.signal.aborted) console.error(err.message);
        res.destroy();
      }
      return;
    }
    const file = path.join(root, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
    if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
    try {
      const data = await readFile(file);
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(data);
    } catch {
      res.writeHead(404).end('not found');
    }
  });
  // Loopback only: /ask spends this machine's Claude sign-in.
  return new Promise((ok, no) => server.once('error', no).listen(port, '127.0.0.1', () => ok(server)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 4747);
  const address = `http://localhost:${port}`;
  let running = false;
  try {
    await serve(port);
  } catch (e) {
    if (e.code !== 'EADDRINUSE') throw e;
    running = await fetch(`${address}/rec/info`).then((r) => r.ok, () => false);
    if (!running) {
      console.error(`Another program is using port ${port}. Start Talk CAD on another one: PORT=4848 ./start.command`);
      process.exit(1);
    }
  }
  console.log(`Talk CAD is ${running ? 'already ' : ''}running: ${address}\nRecordings are saved in ${HOME}${running ? '' : '\nKeep this window open while you record. Press Control-C to quit.'}`);
  if (process.argv.includes('--open') && process.platform === 'darwin') {
    spawn('open', ['-a', 'Google Chrome', address], { stdio: 'ignore' }).on('exit', (code) => code && spawn('open', [address]));
  }
}
