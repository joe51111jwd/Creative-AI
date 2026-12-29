import init from 'replicad-opencascadejs';
import * as replicad from 'replicad';
import { createKernel } from '../src/kernel.js';

// `wrap` may stand in for parts of replicad, to watch what the kernel calls.
let ready;
export async function loadKernel(wrap) {
  ready ??= (async () => {
    // The STEP writer prints its transfer statistics; keep them out of the output.
    replicad.setOC(await init({ print: () => {}, printErr: () => {} }));
  })();
  await ready;
  return createKernel(wrap ? { ...replicad, ...wrap(replicad) } : replicad);
}
