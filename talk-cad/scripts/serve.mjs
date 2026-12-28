// Local server: the page on http://localhost:5173, with Claude answered by the
// Claude Code CLI on this machine.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ask } from './ask.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json' };

export function serve(port = 5173, answer = ask) {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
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
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok(server)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = await serve(Number(process.env.PORT ?? 5173));
  console.log(`Talk CAD on http://localhost:${server.address().port}`);
}
