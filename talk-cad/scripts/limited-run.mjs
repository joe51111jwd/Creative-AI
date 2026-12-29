// Runs a script of its own process with one limit for modelling and another for scoring, so that slow
// scoring never costs a run that Claude has already answered. The script starts out modelling, and
// says with enter() when it goes over to the other.
import { spawn } from 'node:child_process';

const GRACE = 5000; // a script that is busy computing does not get to hear the first, polite signal

/** For the script: from here on it is 'modelling' or 'scoring'. Resolves once that is sent, as scoring may block everything after it. */
export const enter = (phase) => new Promise((done) => (process.send ? process.send({ phase }, () => done()) : done()));

/** Gives all that the script printed. When a limit, in milliseconds, ended it, the last line says which. */
export function limitedRun(args, limits, grace = GRACE) {
  return new Promise((done) => {
    const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
    const left = { ...limits }; // each is for all the times in that phase together
    let log = '';
    let over = '';
    let phase;
    let since;
    let timer;
    const go = (next) => {
      if (over) return;
      clearTimeout(timer);
      if (phase) left[phase] -= Date.now() - since;
      phase = next;
      since = Date.now();
      timer = setTimeout(() => {
        over = `${phase} took too long: stopped after ${limits[phase] / 1000} s of it`;
        child.kill();
        timer = setTimeout(() => child.kill('SIGKILL'), grace);
      }, left[phase]);
    };
    go('modelling');
    child.on('message', (message) => go(message.phase));
    for (const from of [child.stdout, child.stderr]) from.setEncoding('utf8').on('data', (text) => (log += text));
    child.on('error', (err) => (log += `${err.message}\n`));
    child.on('close', () => {
      clearTimeout(timer);
      done(over ? `${log.trimEnd()}\n${over}\n`.trimStart() : log);
    });
  });
}
