// The disk side of recording: one folder per session under recordings/.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, mkdir, open, readFile, readdir, rename, rm, stat, statfs, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { readSession, summarize } from './summary.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const HOME = path.resolve(process.env.TALK_CAD_RECORDINGS ?? path.join(root, 'recordings'));
const TYPES = { mp4: 'video/mp4', webm: 'video/webm', jpg: 'image/jpeg', json: 'application/json', ndjson: 'text/plain; charset=utf-8', csv: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8', txt: 'text/plain; charset=utf-8' };
const ID = /^\d{8}-\d{6}(-\d+)?$/;
const QUIET = 30000; // a recording that has not written for this long is over, finished or not
const FILE = /^([a-z]+\/)?[a-z0-9-]+\.[a-z0-9]+$/;

const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
export const version = (() => {
  try {
    return { commit: git('rev-parse', '--short', 'HEAD'), edited: Boolean(git('status', '--porcelain', '--', '.')) };
  } catch {
    return { commit: null, edited: null };
  }
})();
// Asked anew each time, because updates land while this keeps running.
function latest() {
  try {
    return { number: Number(git('rev-list', '--count', 'HEAD', '--', '.')), updated: Number(git('log', '-1', '--format=%ct', '--', '.')) * 1000 };
  } catch {
    return {};
  }
}

async function body(req) {
  const parts = [];
  for await (const c of req) parts.push(c);
  return Buffer.concat(parts);
}
const swap = async (dir, more) => {
  const all = { ...(await readSession(dir)), ...more };
  // Written beside the old one and then swapped in, so a full disk or a power cut never leaves half a file.
  const fresh = path.join(dir, `session-${randomUUID()}.tmp`);
  try {
    await writeFile(fresh, `${JSON.stringify(all, null, 2)}\n`, { flush: true });
    await rename(fresh, path.join(dir, 'session.json'));
  } catch (e) {
    await rm(fresh, { force: true }).catch(() => {});
    throw e;
  }
  return all;
};
// One at a time, in the order they came, so an older text never lands on a newer one.
let last = Promise.resolve();
const patch = (dir, more) => (last = last.catch(() => {}).then(() => swap(dir, more)));
// What the app built in this recording, or nothing when there is no such file, it is damaged or no step was made.
async function partName(dir) {
  try {
    const { part } = JSON.parse(await readFile(path.join(dir, 'project.json'), 'utf8'));
    const name = part.features.length > 0 && part.name.trim();
    return name ? { part: name } : {};
  } catch {
    return {};
  }
}
async function free() {
  const { bavail, bsize } = await statfs(HOME);
  return bavail * bsize;
}

const lastWrite = new Map(); // id: when it last wrote, until it is finished

const there = (file) => lstat(file).then(() => true, (e) => {
  if (e.code === 'ENOENT') return false;
  throw e;
});
/** Moves a recording to the Trash whole, or throws and leaves it where it is. */
async function toTrash(id) {
  const trash = process.env.TALK_CAD_TRASH ?? (process.platform === 'darwin' ? path.join(homedir(), '.Trash') : null);
  if (!trash) throw new Error('Only a Mac has a Trash that Talk CAD can use. Nothing was moved.');
  // Another name is still one of a recording, and free here too, so it can be put back as it is.
  const [day, time] = id.split('-');
  try {
    let name = id;
    for (let n = 2; await there(path.join(trash, name)) || (name !== id && await there(path.join(HOME, name))); n++) name = `${day}-${time}-${n}`;
    await rename(path.join(HOME, id), path.join(trash, name));
  } catch (e) {
    const why = { EXDEV: 'it is on another disk', EPERM: 'there is no permission', EACCES: 'there is no permission', ENOENT: 'it was not found' }[e.code] ?? e.message;
    throw new Error(`The Trash cannot be used: ${why}. Nothing was moved.`);
  }
}

export async function record(req, res, url) {
  const send = (code, data) => {
    res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(data ?? {}));
  };
  let parts;
  try {
    parts = url.pathname.split('/').map(decodeURIComponent);
  } catch {
    return send(400);
  }
  const [, , id, action, ...rest] = parts;
  await mkdir(HOME, { recursive: true });
  try {
    if (id === 'info') return send(200, { home: HOME, free: await free(), updates: true, ...version, ...latest() });
    if (id === 'list') {
      const ids = (await readdir(HOME)).filter((d) => ID.test(d)).sort().reverse();
      return send(200, await Promise.all(ids.map(async (d) => {
        const dir = path.join(HOME, d);
        const [session, part] = await Promise.all([readSession(dir), partName(dir)]);
        return { ...session, ...part, id: d };
      })));
    }
    if (id === 'new' && req.method === 'POST') {
      const about = JSON.parse(await body(req));
      const d = new Date();
      const two = (n) => String(n).padStart(2, '0');
      const stamp = `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
      let name = stamp;
      for (let n = 2; ; n++) {
        try {
          await mkdir(path.join(HOME, name));
          break;
        } catch (e) {
          if (e.code !== 'EEXIST') throw e;
          name = `${stamp}-${n}`;
        }
      }
      const dir = path.join(HOME, name);
      lastWrite.set(name, Date.now());
      for (const sub of ['stills', 'views', 'requests', 'models', 'parts']) await mkdir(path.join(dir, sub));
      await patch(dir, { id: name, started: d.toISOString(), finished: false, app: version, ...about });
      return send(200, { id: name, folder: dir, free: await free() });
    }

    if (!ID.test(id ?? '')) return send(404);
    const dir = path.join(HOME, id);
    if (!(await stat(dir).catch(() => null))) return send(404, { error: 'This recording is not here any more.' });

    if (req.method === 'POST' && action === 'write') {
      lastWrite.set(id, Date.now());
      const file = url.searchParams.get('file') ?? '';
      if (!FILE.test(file)) return send(400);
      const data = await body(req);
      const f = await open(path.join(dir, file), 'r+').catch(() => open(path.join(dir, file), 'w'));
      try {
        await f.write(data, 0, data.length, Number(url.searchParams.get('at')) || 0);
      } finally {
        await f.close();
        lastWrite.set(id, Date.now());
      }
      return send(200);
    }
    if (req.method === 'POST' && action === 'finish') {
      await patch(dir, { ...JSON.parse(await body(req)), finished: true });
      lastWrite.delete(id);
      return send(200, await summarize(dir));
    }
    if (req.method === 'POST' && action === 'notes') {
      const { name = '', notes = '' } = JSON.parse(await body(req));
      await patch(dir, { name: String(name), notes: String(notes) });
      return send(200, await summarize(dir));
    }
    if (req.method === 'POST' && action === 'trash') {
      if (Date.now() - lastWrite.get(id) < QUIET) return send(409, { error: 'This recording is still being written. Stop it first, or try again in half a minute.' });
      await toTrash(id);
      lastWrite.delete(id);
      return send(200);
    }
    if (req.method === 'POST' && action === 'reveal') {
      if (process.platform === 'darwin') spawn('open', [dir], { stdio: 'ignore', detached: true }).unref();
      return send(200, { folder: dir });
    }
    if (req.method === 'GET' && action === 'summary') return send(200, await summarize(dir));
    if (req.method === 'GET' && action === 'file') {
      const file = rest.join('/');
      if (!FILE.test(file)) return send(400);
      const size = (await stat(path.join(dir, file)).catch(() => null))?.size;
      if (size === undefined) return send(404);
      // Video players ask for pieces, or cannot skip around.
      const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
      const from = m ? (m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]))) : 0;
      const to = m?.[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
      if (m && from >= size) return res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
      res.writeHead(m ? 206 : 200, {
        'Content-Type': TYPES[file.split('.').at(-1)] ?? 'application/octet-stream', 'Content-Length': Math.max(0, to - from + 1), 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store',
        ...(m && { 'Content-Range': `bytes ${from}-${to}/${size}` }),
      });
      if (!size) return res.end();
      return createReadStream(path.join(dir, file), { start: from, end: to }).on('error', () => res.destroy()).pipe(res);
    }
    return send(404);
  } catch (e) {
    console.error(`recording: ${e.message}`);
    if (!res.headersSent) send(e.code === 'ENOSPC' ? 507 : 500, { error: e.message });
    else res.destroy();
  }
}
