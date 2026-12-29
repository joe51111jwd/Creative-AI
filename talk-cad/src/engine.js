// The page's side of the CAD workers. Rebuilds are coalesced: while one is
// running only the newest part waits, so a fast talker never builds a backlog.
import { clone } from './model.js';
import { trace } from './trace.js';

const FILES_IDLE = 10000; // ms the file worker is kept after its last file: it holds a whole CAD engine in memory

// One CAD worker. `onStatus` hears of its loading, and of its failure.
function startWorker(onStatus) {
  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  const waiting = new Map();
  let serial = 0;

  worker.onmessage = ({ data }) => {
    if (data.type !== 'reply') return onStatus(data);
    const job = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.error) job.no(new Error(data.error));
    else job.ok(data.out);
  };
  worker.onerror = (e) => onStatus({ type: 'failed', text: e.message || 'the CAD engine could not start' });
  return {
    call: (msg) => new Promise((ok, no) => {
      waiting.set(++serial, { ok, no });
      worker.postMessage({ ...msg, id: serial });
    }),
    busy: () => waiting.size > 0,
    end(reason) {
      worker.terminate();
      for (const job of waiting.values()) job.no(new Error(reason));
      waiting.clear();
    },
  };
}

export function createEngine({ onBuilt, onStatus }) {
  const { call } = startWorker(onStatus);
  let next = null;
  let running = null;

  // Files are made in a worker of their own, so the model keeps moving meanwhile.
  let files = null;
  let idle;
  function endFiles(reason) {
    clearTimeout(idle);
    files?.end(reason);
    files = null;
  }
  async function makeFile(msg) {
    clearTimeout(idle);
    const mine = (files ??= startWorker((m) => m.type === 'failed' && endFiles(m.text)));
    try {
      return await mine.call(msg);
    } finally {
      if (files === mine && !mine.busy()) idle = setTimeout(endFiles, FILES_IDLE);
    }
  }

  async function run() {
    while (next) {
      const job = next;
      next = null;
      try {
        const began = performance.now();
        const out = await call({ type: 'build', part: job.part, ghosts: job.ghosts });
        trace('build', { ms: +(performance.now() - began).toFixed(1), steps: job.part.features.length, also: job.causes.slice(0, -1), volume: out.volume, box: out.box, pieces: out.pieces, problems: out.problems, part: job.part }, job.causes.at(-1));
        onBuilt(out, job.part, job.still, job.theirs);
      } catch (e) {
        trace('error', { where: 'CAD engine', text: e.message, part: job.part }, job.causes.at(-1));
        onStatus({ type: 'broken', text: e.message });
      }
    }
    running = null;
  }

  return {
    // `ghosts` are the steps to light up. `still` is for changes that must not move
    // the person's view. `theirs` says in words what the person changed; it is null when
    // nothing changed and false for any other change, which a merged build then counts as.
    // Resolves once nothing is left to build.
    build(part, ghosts = [], cause = null, still = false, theirs = false) {
      next = { part: clone(part), ghosts: [...new Set([...(next?.ghosts ?? []), ...ghosts])], causes: [...(next?.causes ?? []), ...(cause ? [cause] : [])], still: still && (next?.still ?? true), theirs: next?.theirs === false ? false : theirs ?? next?.theirs ?? null };
      return (running ??= run());
    },
    settled: () => running ?? Promise.resolve(),
    export: (part, format) => makeFile({ type: 'export', part: clone(part), format }),
  };
}
