// The quick tests that a change can break, in a few seconds. The page tests, and once more all of these, run on GitHub.
//   npm run test:quick
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { promisify } from 'node:util';
import { affected, readProject } from './affected.mjs';

const BASE = 'refs/heads/claude/talk-cad';
const PARTS = process.env.GITHUB_ACTIONS ? 2 : 1; // each one spends about 6 s of processor time on warming up the engine
const SPLIT = 'test/kernel.test.js'; // the CAD engine: more work than all the others together

const call = promisify(execFile);
const git = async (...args) => (await call('git', args, { env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' } })).stdout.split('\n').filter(Boolean);

/** What is different from the branch everything goes into. Nothing at all when git can't say. */
async function changes() {
  try {
    return (await Promise.all([git('diff', '--name-only', '--relative', BASE), git('ls-files', '--others', '--exclude-standard')])).flat();
  } catch {
    return [];
  }
}

function run(args, env = {}) {
  return new Promise((done) => {
    const child = spawn(process.execPath, args, { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let said = '';
    for (const from of [child.stdout, child.stderr]) from.on('data', (text) => (said += text));
    child.on('close', (code) => done({ ok: code === 0, said }));
  });
}

const changed = await changes();
const tests = affected(changed, readProject());
const light = tests.filter((f) => f !== SPLIT);
const runs = await Promise.all([
  ...changed.filter((f) => /\.m?js$/.test(f) && existsSync(f)).map((f) => run(['--check', f])),
  ...(light.length ? [run(['--test', ...light])] : []),
  ...(tests.includes(SPLIT) ? Array.from({ length: PARTS }, (_, i) => run(['--test', SPLIT], { PART: `${i + 1}/${PARTS}` })) : []),
]);
const failed = runs.filter((r) => !r.ok);
const total = (what) => runs.reduce((sum, r) => sum + Number(new RegExp(`^ℹ ${what} (\\d+)`, 'm').exec(r.said)?.[1] ?? 0), 0);
const left = total('skipped') ? ` GitHub also runs the other ${total('skipped')} engine tests.` : '';
for (const { said } of failed) console.log(said);
console.log(failed.length ? 'The quick tests fail.' : `All ${total('pass')} quick tests that this change can break pass.${left}`);
process.exitCode = failed.length ? 1 : 0;
