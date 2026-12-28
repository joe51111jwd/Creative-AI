// The page's side of the CAD worker. Rebuilds are coalesced: while one is
// running only the newest part waits, so a fast talker never builds a backlog.
import { clone } from './model.js';

export function createEngine({ onBuilt, onStatus }) {
  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  const waiting = new Map();
  let serial = 0;
  let next = null;
  let running = null;

  worker.onmessage = ({ data }) => {
    if (data.type !== 'reply') return onStatus(data);
    const job = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.error) job.no(new Error(data.error));
    else job.ok(data.out);
  };
  worker.onerror = (e) => onStatus({ type: 'failed', text: e.message || 'the CAD engine could not start' });
  const call = (msg) => new Promise((ok, no) => {
    waiting.set(++serial, { ok, no });
    worker.postMessage({ ...msg, id: serial });
  });

  async function run() {
    while (next) {
      const job = next;
      next = null;
      try {
        onBuilt(await call({ type: 'build', part: job.part, ghosts: job.ghosts }), job.part);
      } catch (e) {
        onStatus({ type: 'broken', text: e.message });
      }
    }
    running = null;
  }

  return {
    // `ghosts` are the steps to light up. Resolves once nothing is left to build.
    build(part, ghosts = []) {
      next = { part: clone(part), ghosts: [...new Set([...(next?.ghosts ?? []), ...ghosts])] };
      return (running ??= run());
    },
    settled: () => running ?? Promise.resolve(),
    export: (part, format) => call({ type: 'export', part: clone(part), format }),
  };
}
