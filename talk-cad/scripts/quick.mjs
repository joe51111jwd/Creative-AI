// The quick tests that a change can break, in a few seconds. The page tests, and once more all of these, run on GitHub.
//   npm run test:quick
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { promisify } from 'node:util';
import { affected, readProject } from './affected.mjs';

const BASE = 'refs/heads/claude/talk-cad';
const ALWAYS = 'test/short.test.js';
const LONGEST = 'test/kernel.test.js'; // the CAD engine: more work than all the others together
const PARTS = 2; // of the longest, on GitHub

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
const project = readProject();
const tests = [...new Set([...affected(changed, project), ALWAYS])];
const [engine, light] = [true, false].map((uses) => tests.filter((f) => project.get(f).includes("from './load-kernel.js'") === uses));
const longest = engine.filter((f) => f === LONGEST);
const others = engine.filter((f) => f !== LONGEST);
/** Each process spends seconds on loading and warming up the engine, so on a Mac full of agents they share one. */
const engineRuns = process.env.GITHUB_ACTIONS
  ? [...(others.length ? [run(['--test', ...others])] : []), ...longest.flatMap((f) => Array.from({ length: PARTS }, (_, i) => run(['--test', f], { PART: `${i + 1}/${PARTS}` })))]
  : engine.length ? [run(['--test', '--test-isolation=none', ...others, ...longest])] : [];
const runs = await Promise.all([
  ...changed.filter((f) => /\.m?js$/.test(f) && existsSync(f)).map((f) => run(['--check', f])),
  run(['--test', ...light]),
  ...engineRuns,
]);
const failed = runs.filter((r) => !r.ok);
const total = (what) => runs.reduce((sum, r) => sum + Number(new RegExp(`^ℹ ${what} (\\d+)`, 'm').exec(r.said)?.[1] ?? 0), 0);
const left = total('skipped') ? ` GitHub also runs the other ${total('skipped')} engine tests.` : '';
for (const { said } of failed) console.log(said);
console.log(failed.length ? 'The quick tests fail.' : `All ${total('pass')} quick tests that this change can break pass.${left}`);
process.exitCode = failed.length ? 1 : 0;
