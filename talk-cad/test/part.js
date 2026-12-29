// Lets the tests of one file run side by side: with PART=2/4 only every fourth one runs, from the second on.
import nodeTest from 'node:test';

const [mine, parts] = (process.env.PART ?? '1/1').split('/').map(Number);
const leavesSlowOut = process.env.PART && !process.env.GITHUB_ACTIONS;
let count = 0;

export const test = (...args) => count++ % parts === mine - 1 && nodeTest(...args);
/** For a test of more than a second. The quick tests leave it to GitHub; running its file runs it too. */
test.slow = (...args) => !leavesSlowOut && test(...args);
