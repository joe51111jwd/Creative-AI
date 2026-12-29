// All engine tests together are minutes of work, and GitHub runs them after every push. On this Mac, where many agents
// test at the same time, each file that uses the engine runs what is new or changed, and the others for a few seconds.
//   ALL=1 node --test test/kernel.test.js                        all of them
//   node --test --test-name-pattern="spring" test/kernel.test.js the ones with that name
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import nodeTest from 'node:test';

const BASE = 'refs/heads/claude/talk-cad';
const SECONDS = Number(process.env.ENGINE_SECONDS ?? 8);
const { PART, GITHUB_ACTIONS, ALL } = process.env;
/** With PART=2/4 only every fourth test runs, from the second on, so four processes can share a file. */
const [mine, parts] = (PART ?? '1/1').split('/').map(Number);
const runsAll = GITHUB_ACTIONS || ALL || process.execArgv.some((arg) => arg.startsWith('--test-name-pattern'));

/** The test file as it is on the branch everything goes into. When git can't say, every test counts as new. */
function fileOnBase() {
  const { dir, base } = path.parse(process.argv[1]);
  try {
    return execFileSync('git', ['show', `${BASE}:./${base}`], { cwd: dir, encoding: 'utf8', maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return '';
  }
}

const before = runsAll ? '' : fileOnBase();
let count = 0;
let start;

/** Processor time and not time on the clock, so a busy Mac tests as much as a quiet one. */
function isOver() {
  start ??= process.cpuUsage();
  const { user, system } = process.cpuUsage(start);
  return (user + system) / 1e6 > SECONDS;
}

const adder = (slow) => (name, run) => {
  if (count++ % parts !== mine - 1) return;
  const leaves = !runsAll && before.includes(String(run));
  nodeTest(name, (t) => (leaves && (isOver() || slow) ? t.skip('GitHub runs it') : run(t)));
};

export const test = adder(false);
/** For a test of more than a second. */
test.slow = adder(true);
test.after = nodeTest.after;
