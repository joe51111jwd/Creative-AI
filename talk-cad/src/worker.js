// The CAD kernel lives here so rebuilding never freezes the camera or the page.
import init from '../vendor/opencascade.js';
import * as replicad from '../vendor/replicad.js';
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

const ready = (async () => {
  const engine = await WebAssembly.compile(await download(new URL('../vendor/opencascade.wasm', import.meta.url)));
  replicad.setOC(await init({
    print: () => {},
    printErr: () => {},
    instantiateWasm: (imports, done) => {
      WebAssembly.instantiate(engine, imports).then(done);
      return {};
    },
  }));
  return createKernel(replicad);
})();
ready.then(() => postMessage({ type: 'ready' }), (err) => postMessage({ type: 'failed', text: err.message }));

onmessage = async ({ data }) => {
  const { id, type } = data;
  try {
    const kernel = await ready;
    if (type === 'build') {
      const out = kernel.build(data.part, { ghosts: data.ghosts, later: true, onStep: (step) => postMessage({ type: 'step', id: step }) });
      const move = out.empty ? [] : [out.vertices, out.normals, out.triangles, out.lines].map((a) => a.buffer);
      postMessage({ type: 'reply', id, out }, move);
    } else if (type === 'check') {
      postMessage({ type: 'reply', id, out: kernel.check() });
    } else if (type === 'export') {
      kernel.build(data.part, { forFile: true });
      if (!kernel.body()) throw new Error('there is nothing to export yet');
      postMessage({ type: 'reply', id, out: data.format === 'step' ? kernel.step(data.part.name) : kernel.stl() });
    }
  } catch (err) {
    postMessage({ type: 'reply', id, error: err?.message || 'the CAD engine stopped' });
  }
};
