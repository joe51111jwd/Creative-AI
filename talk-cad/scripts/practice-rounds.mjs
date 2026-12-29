// One practice run at a time, and two rounds for one change. Both files lie in the recordings folder, which every
// copy of the repo can share by naming it with --folder, and which git leaves out.
import { appendFileSync, existsSync, linkSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const LOCK = 'practice.lock'; // { pid, started }
const ROUNDS = 'practice-rounds.jsonl'; // a line for each finished round: { label, time, mean }
const MOST_ROUNDS = 2;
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

/** Takes the lock, or says since when another run has held it. Gives what takes it away again. */
export function lock(folder) {
  const file = path.join(folder, LOCK);
  const own = `${file}.${process.pid}`;
  const refuse = ({ pid, started }) => {
    throw new Error(`Another practice run has been under way since ${started} (process ${pid}). If that is not so, delete ${file}`);
  };
  // Linked into place when it is whole, so that nobody reads half a lock.
  const take = () => {
    writeFileSync(own, JSON.stringify({ pid: process.pid, started: new Date().toISOString() }));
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

/** Refuses a third round for the same change. Capitals and extra spaces don't make it another one. */
export function checkRounds(folder, label) {
  const file = path.join(folder, ROUNDS);
  const lines = existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean) : [];
  const same = lines.map((line) => JSON.parse(line)).filter((round) => plain(round.label) === plain(label));
  if (same.length < MOST_ROUNDS) return;
  const scores = same.map((round) => `${round.mean.toFixed(1)} (${round.time})`).join(' and ');
  throw new Error(`"${label.trim()}" has had its ${same.length} rounds, with mean scores ${scores}. Give --again to run it once more all the same`);
}

export function addRound(folder, label, mean) {
  appendFileSync(path.join(folder, ROUNDS), `${JSON.stringify({ label: label.trim(), time: new Date().toISOString(), mean: +mean.toFixed(1) })}\n`);
}
