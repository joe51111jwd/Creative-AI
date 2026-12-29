// Makes a page reload enough to update. The server runs as a child of a small
// process that only starts it again, so it can end itself to load new code.
import { execFile, spawn, spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const at = (...names) => path.join(root, ...names);
const SERVER = at('scripts/serve.mjs');
const AGAIN = 75; // the exit code that asks for a new start
const QUIET = 20000; // a recording writes twice a second; after this long without, its page is gone

// Pages get this while they wait. It opens the real one when that is there.
export const WAITING = `<!doctype html><meta charset="utf-8"><title>Talk CAD is updating</title>
<body style="font: 18px/1.5 system-ui; max-width: 32em; margin: 20vh auto; padding: 0 1em">
<p>Talk CAD is updating. This page opens by itself when the new version is running.</p>
<p>A recording or an answer from Claude that is still under way is finished first.</p>
<script>
setInterval(() => fetch(location.href).then((r) => r.ok && location.reload(), () => {}), 500);
</script>`;

const read = (file) => {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return '';
  }
};
const changed = (file) => statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0;

// The server's own file and everything of ours it imports, src/ included.
function codeFiles(file = SERVER, found = new Set()) {
  if (found.has(file)) return found;
  found.add(file);
  for (const [, to] of read(file).matchAll(/\bfrom '(\.[^']+)'/g)) codeFiles(path.resolve(path.dirname(file), to), found);
  return found;
}

const packages = (file) => JSON.parse(read(file) || '{}').packages ?? {};

// Brings node_modules/ and vendor/ in line with package-lock.json and vendor.mjs.
function prepare() {
  const npm = (...args) => spawnSync('npm', args, { cwd: root, stdio: 'inherit' }).status === 0;
  const installed = at('node_modules/.package-lock.json');
  const have = packages(installed);
  const same = Object.entries(packages(at('package-lock.json'))).every(([name, p]) => !name || p.optional || have[name]?.version === p.version);
  if (!same) console.log('Getting the libraries this version needs. This takes a minute.');
  let ok = same || npm('ci', '--no-fund', '--no-audit');
  // vendor.mjs writes the notice last, so its date says when vendor/ was made.
  const made = changed(at('vendor/NOTICE.txt'));
  const missing = !changed(at('vendor/opencascade.wasm'));
  if (ok && (missing || made < Math.max(changed(installed), changed(at('scripts/vendor.mjs'))))) ok = npm('run', '--silent', 'vendor');
  if (!ok) console.error('The libraries could not be updated. Talk CAD goes on with the ones it has. Check the internet connection and start it again.');
}

// Call before listening: gets the libraries ready and remembers what this
// server was started from.
export function followCode() {
  const files = [...codeFiles(), at('package-lock.json'), at('scripts/vendor.mjs')];
  const code = () => files.map(read).join('\0');
  const vendor = () => {
    try {
      return readdirSync(at('vendor')).map((f) => `${f} ${changed(at('vendor', f))}`).join();
    } catch {
      return '';
    }
  };
  const oldCode = code();
  prepare();
  const oldVendor = vendor();

  let open = 0; // answers from Claude and writes to disk under way
  const recordings = new Map(); // id: when it last wrote
  const busy = () => open > 0 || [...recordings.values()].some((t) => Date.now() - t < QUIET);
  // Half-saved or broken code must not take down a server that works.
  const loads = () => new Promise((ok) => {
    execFile(process.execPath, [SERVER, '--check'], { timeout: 20000 }, (err, _, log) => {
      if (err) console.error(`The new version does not start, so the old one goes on:\n${log.trim() || err.message}`);
      ok(!err);
    });
  });

  return {
    note(req, res, url) {
      if (req.method !== 'POST') return;
      open++;
      const [, area, id, action] = url.pathname.split('/');
      const recording = area === 'rec' && action === 'write';
      if (recording) recordings.set(id, Date.now());
      res.on('close', () => {
        open--;
        if (recording) recordings.set(id, Date.now());
        if (area === 'rec' && action === 'finish') recordings.delete(id);
      });
    },
    busy,
    due: async () => (code() !== oldCode || vendor() !== oldVendor) && (busy() || loads()),
    restart: () => process.exit(AGAIN),
  };
}

export function keepRunning(args) {
  // The channel closes when this process ends, however it ends, and takes the server with it.
  const child = spawn(process.execPath, [SERVER, ...args], { stdio: ['inherit', 'inherit', 'inherit', 'ipc'] });
  child.on('exit', (code) => {
    if (code === AGAIN) keepRunning(args.filter((a) => a !== '--open'));
    else process.exit(code ?? 1);
  });
}
