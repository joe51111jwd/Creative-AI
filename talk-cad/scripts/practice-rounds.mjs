// One practice run at a time, and two rounds for one change with the same pictures. The lock has one place for the whole computer and user, as
// runs slow each other down whatever folder they practise on. The list of rounds lies in the recordings folder, which
// every copy of the repo can share by naming it with --folder, and which git leaves out.
import { appendFileSync, existsSync, linkSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import path from 'node:path';

const ROUNDS = 'practice-rounds.jsonl'; // a line for each finished round: { label, given, time, mean }
const MOST_ROUNDS = 2;
const GIVEN_BEFORE = 'cut pictures'; // in rounds that don't say, from before 2026-12-30
const SIGNALS = { SIGHUP: 1, SIGINT: 2, SIGTERM: 15 };

const plain = (label) => label.trim().replace(/\s+/g, ' ').toLowerCase();

function isRunning(pid) {
  if (!(pid > 0)) return false;
  try {
    process.kill(pid, 0); // only asks whether it is there
    return true;
  } catch (err) {
    return err.code === 'EPERM'; // someone else's
  }
}

function holder(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) ?? {};
  } catch {
    return {}; // gone by now, or not a lock of ours
  }
}

/** Where the lock lies: { pid, started, folder }. Not in $TMPDIR, which can differ from one agent to the next. */
export function lockPlace() {
  const usual = path.join(process.platform === 'win32' ? tmpdir() : '/tmp', `talk-cad-practice-${userInfo().uid}.lock`);
  return path.resolve(process.env.TALK_CAD_PRACTICE_LOCK || usual);
}

/** Takes the lock for a run on this folder, or says since when and where another has held it. Gives what takes it away again. */
export function lock(folder) {
  const file = lockPlace();
  const own = `${file}.${process.pid}`;
  const refuse = ({ pid, started, folder: where }) => {
    throw new Error(`Another practice run has been under way since ${started} (process ${pid}) in the folder ${where}. If that is not so, delete ${file}`);
  };
  // Linked into place when it is whole, so that nobody reads half a lock.
  const take = () => {
    writeFileSync(own, JSON.stringify({ pid: process.pid, started: new Date().toISOString(), folder: path.resolve(folder) }));
    try {
      linkSync(own, file);
      return true;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
      return false;
    } finally {
      rmSync(own, { force: true });
    }
  };
  while (!take()) {
    const held = holder(file);
    if (isRunning(held.pid)) refuse(held);
    // Moved away before it is deleted: another run may have taken over the same lock a moment ago.
    const old = `${own}.old`;
    try {
      renameSync(file, old);
    } catch (err) {
      if (err.code === 'ENOENT') continue;
      throw err;
    }
    const moved = holder(old);
    if (isRunning(moved.pid)) {
      renameSync(old, file);
      refuse(moved);
    }
    rmSync(old, { force: true });
  }

  const remove = () => rmSync(file, { force: true });
  const end = (signal) => process.exit(128 + SIGNALS[signal]); // which removes the lock, and closes the browser
  process.once('exit', remove);
  for (const signal of Object.keys(SIGNALS)) process.once(signal, end);
  return () => {
    process.off('exit', remove);
    for (const signal of Object.keys(SIGNALS)) process.off(signal, end);
    remove();
  };
}

export function checkLabel(label) {
  if (typeof label !== 'string' || !label.trim() || label.trim().length > 60) throw new Error('Name the change you are trying in a few words, 60 letters at most: --label "darker pictures"');
}

/** Refuses a third round for the same change with the same pictures `given`. Capitals and extra spaces don't make it another one. */
export function checkRounds(folder, label, given) {
  const file = path.join(folder, ROUNDS);
  const lines = existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean) : [];
  const same = lines.map((line) => JSON.parse(line)).filter((round) => plain(round.label) === plain(label) && (round.given ?? GIVEN_BEFORE) === given);
  if (same.length < MOST_ROUNDS) return;
  const scores = same.map((round) => `${round.mean.toFixed(1)} (${round.time})`).join(' and ');
  throw new Error(`"${label.trim()}" has had its ${same.length} rounds with ${given}, with mean scores ${scores}. Give --again to run it once more all the same`);
}

export function addRound(folder, label, given, mean) {
  appendFileSync(path.join(folder, ROUNDS), `${JSON.stringify({ label: label.trim(), given, time: new Date().toISOString(), mean: +mean.toFixed(1) })}\n`);
}
