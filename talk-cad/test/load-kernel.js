import init from 'replicad-opencascadejs';
import * as replicad from 'replicad';
import { createKernel } from '../src/kernel.js';

let ready;
export function loadKernel() {
  ready ??= (async () => {
    // The STEP writer prints its transfer statistics; keep them out of the output.
    replicad.setOC(await init({ print: () => {}, printErr: () => {} }));
    return createKernel(replicad);
  })();
  return ready;
}
