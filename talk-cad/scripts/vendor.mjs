// Puts the two third-party libraries the page needs into vendor/.
// Only the libraries are bundled; the app's own code is served as written.
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, statSync, writeFileSync } from 'node:fs';

mkdirSync('vendor', { recursive: true });
const shared = { bundle: true, format: 'esm', minify: true, legalComments: 'none', target: 'es2022', logLevel: 'warning' };

await build({ ...shared, stdin: { contents: "export * from 'replicad';", resolveDir: '.' }, outfile: 'vendor/replicad.js' });
await build({
  ...shared,
  stdin: { contents: "export { default } from 'replicad-opencascadejs';", resolveDir: '.' },
  outfile: 'vendor/opencascade.js',
  platform: 'browser',
  external: ['fs', 'path', 'url', 'module', 'node:*', 'worker_threads', 'crypto'],
});
await build({
  ...shared,
  stdin: {
    contents: "export * from 'three'; export { OrbitControls } from 'three/addons/controls/OrbitControls.js'; export { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';",
    resolveDir: '.',
  },
  outfile: 'vendor/three.js',
});
copyFileSync('node_modules/replicad-opencascadejs/dist/replicad_single.wasm', 'vendor/opencascade.wasm');
writeFileSync(
  'vendor/NOTICE.txt',
  [
    'replicad 1.2.2, MIT, https://github.com/sgenoud/replicad',
    'replicad-opencascadejs 1.2.1 (Open CASCADE Technology), LGPL-2.1, https://github.com/sgenoud/replicad',
    'three.js 0.182.0, MIT, https://github.com/mrdoob/three.js',
    '',
  ].join('\n'),
);
for (const f of ['replicad.js', 'opencascade.js', 'three.js', 'opencascade.wasm']) console.log(f, (statSync(`vendor/${f}`).size / 1e6).toFixed(2), 'MB');
