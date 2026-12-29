// The quick tests: everything that needs no browser, in a few seconds. The page tests run on GitHub.
//   npm run test:quick
import { spawn } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';

const PARTS = 4;
const SPLIT = 'test/kernel.test.js'; // the CAD engine: more work than all the others together

const quick = readdirSync('test').filter((f) => f.endsWith('.test.js')).map((f) => `test/${f}`).filter((f) => !readFileSync(f, 'utf8').includes('page.js'));

function run(files, env = {}) {
  return new Promise((done) => {
    const child = spawn(process.execPath, ['--test', ...files], { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let said = '';
    for (const from of [child.stdout, child.stderr]) from.on('data', (text) => (said += text));
    child.on('close', (code) => done({ ok: code === 0, said }));
  });
}

const runs = await Promise.all([
  run(quick.filter((f) => f !== SPLIT)),
  ...Array.from({ length: PARTS }, (_, i) => run([SPLIT], { PART: `${i + 1}/${PARTS}` })),
]);
const failed = runs.filter((r) => !r.ok);
const passed = runs.reduce((sum, r) => sum + Number(/^ℹ pass (\d+)/m.exec(r.said)?.[1] ?? 0), 0);
for (const { said } of failed) console.log(said);
console.log(failed.length ? 'The quick tests fail.' : `All ${passed} quick tests pass.`);
process.exitCode = failed.length ? 1 : 0;
