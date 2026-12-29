// Asks Claude through the Claude Code CLI already signed in on this machine.
// Used by the local server and by the accuracy check; the published page uses
// the artifact runtime instead.
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { GUIDE, QUICK_GUIDE, WORDS_GUIDE } from '../src/prompt.js';

const IDLE = 10 * 60000; // a process started ahead is let go after this long unused
const SILENCE = 30000; // an answer is given up after this long without a sign of life; while it thinks, the CLI prints every second or two

// Where the installers put it, for a Terminal that does not have it on its path.
function command() {
  const places = [...(process.env.PATH ?? '').split(path.delimiter), path.join(homedir(), '.local/bin'), path.join(homedir(), '.claude/local'), '/opt/homebrew/bin', '/usr/local/bin'];
  return places.filter(Boolean).map((dir) => path.join(dir, 'claude')).find((file) => existsSync(file)) ?? null;
}

const SYSTEM = 'You answer inside a web page. Follow the instructions in the message exactly.';

const fail = (code, message) => Object.assign(new Error(message), { code });
function reason(message) {
  // Ahead of the sign-in, as the advice that comes with it names /login.
  if (/issue with the selected model|not available with the Claude\b.*\bplan/i.test(message)) return 'no_model';
  if (/log ?in|logged|authenticat|oauth|401/i.test(message)) return 'signed_out';
  if (/rate.?limit|too many requests/i.test(message)) return 'rate_limited';
  // Other limits, such as how long an answer may get, do not pass by waiting.
  if (/usage limit|(hour|session|daily|weekly|opus|sonnet|fable) limit|(hit|reached) your ([\w-]+ )?limit|limit\b.*\bresets\b/i.test(message)) return 'usage_limit';
  return 'failed';
}

// The guide of the app that a prompt starts with, or '' for any other prompt.
const guideOf = (prompt) => [GUIDE, WORDS_GUIDE, QUICK_GUIDE].find((guide) => prompt.startsWith(guide)) ?? '';

function start({ model, effort, guide }) {
  const file = command();
  if (!file) throw fail('missing', 'Claude Code is not installed');
  const args = [
    '-p', '--model', model, '--effort', effort, '--tools', '', '--no-session-persistence',
    // Only the page's own message counts: no project notes, settings or connectors.
    '--setting-sources', '', '--strict-mcp-config',
    '--input-format', 'stream-json', '--output-format', 'stream-json', '--include-partial-messages', '--verbose',
    // The cache only matches from the start, and pictures come first in the
    // message, so what never changes goes ahead of them here.
    '--system-prompt', guide ? `${SYSTEM}\n\n${guide}` : SYSTEM,
  ];
  const child = spawn(file, args, { cwd: tmpdir(), stdio: ['pipe', 'pipe', 'pipe'] });
  child.log = '';
  // A character may be split between two pieces.
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (d) => (child.log += d));
  child.on('error', (e) => (child.log += e.message));
  child.stdin.on('error', () => {}); // it ended early; 'close' says why
  return child;
}

// Starting the CLI takes over a second, so some are started ahead of need: a
// new part takes two at once, the rough shape and the full answer. One more
// waits with the quick guide, for the quick answer to a sentence. The others hold
// the long guide asked for last, as a part stays real or made from words alone,
// or the one for the kind of part that the page says comes next.
const READY = 2;
const MOST_READY = 5; // four pieces side by side, and the words said meanwhile
const QUICK_READY = 1;
let ahead = [];
let longGuide = GUIDE;
const keyOf = ({ model, effort, guide }) => `${model} ${effort} ${guide}`;
const alive = (one) => one.child.exitCode === null && !one.child.killed;
function drop(some) {
  for (const one of some) {
    clearTimeout(one.timer);
    one.child.kill();
  }
  ahead = ahead.filter((one) => !some.includes(one));
}
function warm({ model = 'sonnet', effort = 'low', ready = READY, real } = {}) {
  if (real !== undefined) longGuide = real ? GUIDE : WORDS_GUIDE;
  const kinds = [[longGuide, Math.min(ready, MOST_READY)], [QUICK_GUIDE, QUICK_READY]].map(([guide, count]) => ({ guide, count, key: keyOf({ model, effort, guide }) }));
  drop(ahead.filter((one) => !kinds.some((kind) => kind.key === one.key) || !alive(one)));
  try {
    for (const { guide, count, key } of kinds) {
      for (let have = ahead.filter((one) => one.key === key).length; have < count; have++) {
        const one = { key, child: start({ model, effort, guide }) };
        one.timer = setTimeout(() => drop([one]), IDLE).unref();
        ahead.push(one);
      }
    }
  } catch {
    /* status() tells the page what is missing */
  }
}
function take(wanted) {
  const one = ahead.find((o) => o.key === keyOf(wanted) && alive(o));
  if (!one) return start(wanted);
  clearTimeout(one.timer);
  ahead = ahead.filter((o) => o !== one);
  return one.child;
}

export function ask({ prompt, images = [], effort = 'low', model = 'sonnet', onText = () => {}, signal, silence = SILENCE }) {
  return new Promise((resolve, reject) => {
    // Another guide (eval --prompt) must not be answered under one of these as well.
    const guide = guideOf(prompt);
    if (guide && guide !== QUICK_GUIDE) longGuide = guide;
    const child = take({ model, effort, guide });
    let text = '';
    let buf = '';
    let over = false;
    let timer;
    const stop = () => {
      clearTimeout(timer);
      child.kill();
    };
    signal?.addEventListener('abort', stop, { once: true });
    const finish = () => {
      over = true;
      clearTimeout(timer);
    };
    const refuse = (why, code = reason(why)) => {
      if (over) return;
      finish();
      // Those started ahead still hold the old sign-in.
      if (code === 'signed_out') drop([...ahead]);
      reject(fail(code, why));
    };
    const heard = () => {
      clearTimeout(timer);
      if (over || signal?.aborted) return;
      timer = setTimeout(() => {
        refuse(`Claude printed nothing for ${silence / 1000} seconds`, 'slow');
        child.kill('SIGKILL'); // one that hangs may not listen to less
      }, silence);
    };
    heard();
    child.stderr.on('data', heard);
    child.stdout.on('data', (d) => {
      heard();
      buf += d;
      const lines = buf.split('\n');
      buf = lines.pop();
      for (const line of lines) {
        if (!line.trim()) continue;
        let msg;
        try {
          msg = JSON.parse(line);
        } catch {
          /* a warning, say */
        }
        if (!msg) {
          child.log += `${line}\n`; // it may explain a failure
          continue;
        }
        const delta = msg.type === 'stream_event' && msg.event?.delta;
        if (delta?.type === 'text_delta') {
          text += delta.text;
          onText(text);
        }
        // The answer is over here. The CLI goes on for seconds to sum the turn
        // up for itself, which would only hold back the next change.
        const ended = msg.type === 'stream_event' && msg.event?.delta?.stop_reason;
        if (text && (ended === 'end_turn' || ended === 'max_tokens')) {
          finish();
          resolve(text);
          child.kill();
        }
        if (msg.type === 'result') {
          if (msg.is_error || !text) refuse(String(msg.result || 'no answer'));
          else {
            finish();
            resolve(text);
          }
        }
      }
    });
    child.on('close', (code) => {
      signal?.removeEventListener('abort', stop);
      refuse(child.log.trim() || `claude ended with ${code}`); // does nothing once answered
    });
    const content = images.map((data) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } }));
    content.push({ type: 'text', text: guide ? prompt.slice(guide.length).trimStart() : prompt });
    child.stdin.end(`${JSON.stringify({ type: 'user', message: { role: 'user', content } })}\n`);
  });
}
ask.warm = warm;
ask.close = () => drop([...ahead]); // or they keep this program from ending

// 'ready', 'missing' or 'signed_out'. A CLI too old to say counts as ready.
ask.status = () => new Promise((resolve) => {
  const file = command();
  if (!file) return resolve('missing');
  execFile(file, ['auth', 'status'], { cwd: tmpdir(), timeout: 8000 }, (_, out) => {
    try {
      resolve(JSON.parse(out).loggedIn === false ? 'signed_out' : 'ready');
    } catch {
      resolve('ready');
    }
  });
});
