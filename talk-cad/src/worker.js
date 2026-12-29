// The CAD kernel lives here so rebuilding never freezes the camera or the page.
import init from '../vendor/opencascade.js';
import * as replicad from '../vendor/replicad.js';
import { watched } from './crash.js';
import { createKernel } from './kernel.js';

const WASM_BYTES = 22942327; // the server may not send a Content-Length

async function download(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`could not load the CAD engine (${res.status})`);
  const out = new Uint8Array(WASM_BYTES);
  const reader = res.body.getReader();
  let at = 0;
  let told = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    out.set(value, at);
    at += value.length;
    if (at - told > 400000) {
      told = at;
      postMessage({ type: 'progress', loaded: at, total: WASM_BYTES });
    }
  }
  return out.subarray(0, at);
}

// Told at once, while the page still knows the step: it ends this worker, whatever the kernel makes of the error.
const crashed = (err) => postMessage({ type: 'crash', text: err.message });

const ready = (async () => {
  const engine = await WebAssembly.compile(await download(new URL('../vendor/opencascade.wasm', import.meta.url)));
  replicad.setOC(await init({
    print: () => {},
    printErr: () => {},
    instantiateWasm: (imports, done) => {
      WebAssembly.instantiate(engine, imports).then(({ exports }) => done({ exports: watched(exports, crashed) }));
      return {};
    },
  }));
  return createKernel(replicad);
})();
ready.then(() => postMessage({ type: 'ready' }), (err) => postMessage({ type: 'failed', text: err.message }));

// Lets the messages that came in meanwhile go first. A timer would add 4 ms each time.
const { port1, port2 } = new MessageChannel();
const letGo = () => new Promise((ok) => {
  port1.onmessage = ok;
  port2.postMessage(null);
});

const ALIVE = 1000; // ms between two signs of life of a long look, which may take longer than the page waits for one step

let stop = null; // ends the look under way, and answers it

// Works in small pieces, so that a newer part does not wait for the whole look: check(), pose() or touch().
async function look(kernel, id, type) {
  let over = false;
  const answer = (out) => {
    over = true;
    stop = null;
    postMessage({ type: 'reply', id, out });
  };
  stop = () => answer({ stopped: true });
  try {
    const steps = kernel[type]();
    let told = performance.now();
    for (;;) {
      await letGo();
      if (over) return;
      const { done, value } = steps.next();
      if (done) return answer({ problems: value });
      if (type !== 'check' && performance.now() - told > ALIVE) {
        told = performance.now();
        postMessage({ type: 'step', id: type });
      }
    }
  } catch (err) {
    stop = null; // it is answered with the error
    throw err;
  }
}

onmessage = async ({ data }) => {
  const { id, type } = data;
  try {
    const kernel = await ready;
    if (type === 'build') {
      stop?.(); // before the first step is named, as the page takes that for the call it waits for
      const onStep = (step) => postMessage({ type: 'step', id: step });
      const out = kernel.build(data.part, { ghosts: data.ghosts, later: !data.whole, singly: data.singly, onStep, onRow: () => onStep(null) });
      const move = out.empty ? [] : [out.vertices, out.normals, out.triangles, out.lines].map((a) => a.buffer);
      postMessage({ type: 'reply', id, out }, move);
    } else if (['check', 'pose', 'touch'].includes(type)) {
      await look(kernel, id, type);
    } else if (type === 'pick') {
      postMessage({ type: 'reply', id, out: kernel.pick(data.group, data.point) });
    } else if (type === 'size') {
      postMessage({ type: 'reply', id, out: kernel.sizeOf(data.group) });
    } else if (type === 'masses') {
      postMessage({ type: 'reply', id, out: kernel.masses() });
    } else if (type === 'toBuy') {
      postMessage({ type: 'reply', id, out: kernel.toBuy(data.part) });
    } else if (type === 'export') {
      const bought = data.toPrint ? kernel.buildToPrint(data.part) : void kernel.build(data.part, { forFile: true });
      if (!kernel.body()) throw new Error('there is nothing to export yet');
      const print = { stl: () => kernel.stl(), pieces: () => kernel.stlApart(), flat: () => kernel.stlApart({ centred: true }), '3mf': () => ({ data: kernel.threeMf(data.part) }) };
      const write = { step: () => kernel.step(data.part.name), stl: () => kernel.stl().data, '3mf': () => kernel.threeMf(data.part), glb: () => kernel.glb(data.part), moving: () => kernel.moving(data.part) };
      postMessage({ type: 'reply', id, out: data.toPrint ? { ...print[data.format](), bought, pieces: kernel.bodies().length } : write[data.format]() });
    }
  } catch (err) {
    postMessage({ type: 'reply', id, error: err?.message || 'the CAD engine stopped' });
  }
};
