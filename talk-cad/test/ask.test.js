import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ask } from '../scripts/ask.mjs';
import { serve } from '../scripts/serve.mjs';
import { errorCopy, resetTime } from '../src/claude.js';
import { emptyPart } from '../src/model.js';
import { buildPrompt, GUIDE, QUICK_GUIDE, WORDS_GUIDE } from '../src/prompt.js';

// A stand-in 'claude' that writes down what it was started with and sent. Like
// the real one, it reads its sign-in once, when it starts.
const dir = mkdtempSync(path.join(tmpdir(), 'talk-cad-ask-'));
const before = process.env.PATH;
const signIn = path.join(dir, 'sign-in');
writeFileSync(signIn, 'in');

// Where the processes write that they have started. One that is told to stop may still get to it, so those started
// after a new round began write in a file of their own.
let rounds = 0;
let starts;
function newRound() {
  ask.close();
  starts = path.join(dir, `starts-${++rounds}`);
  writeFileSync(starts, '');
  process.env.ASK_TEST_STARTS = starts;
}
newRound();
writeFileSync(path.join(dir, 'claude'), `#!${process.execPath}
if (process.argv[2] === 'auth') return console.log('{"loggedIn":true}');
const fs = require('node:fs');
const signedIn = fs.readFileSync(${JSON.stringify(signIn)}, 'utf8') === 'in';
fs.appendFileSync(process.env.ASK_TEST_STARTS, [${JSON.stringify(QUICK_GUIDE)}, ${JSON.stringify(WORDS_GUIDE)}].map((guide, i) => process.argv.some((arg) => arg.includes(guide)) && 'qw'[i]).find(Boolean) || 'x'); // 'q' for the quick guide, 'w' for the one for words alone
let sent = '';
process.stdin.on('data', (d) => (sent += d)).on('end', () => {
  if (!sent) return;
  if (!signedIn) return console.log(JSON.stringify({ type: 'result', is_error: true, result: 'Failed to authenticate. API Error: 401' }));
  fs.writeFileSync(${JSON.stringify(dir)} + '/' + process.pid + '.json', JSON.stringify({ args: process.argv.slice(2), sent: JSON.parse(sent) }));
  if (sent.includes('Warn first.')) console.log('warning: something');
  if (sent.includes('Then fail.')) return;
  const refusal = /Refuse: (.*?)"/.exec(sent)?.[1];
  if (refusal) return console.log(JSON.stringify({ type: 'result', is_error: true, result: refusal }));
  if (sent.includes('Hang.')) return process.on('SIGTERM', () => {}) && setInterval(() => {}, 1000);
  const split = (to, line) => {
    const bytes = Buffer.from(line + '\\n');
    const middle = bytes.indexOf('°') + 1;
    to.write(bytes.subarray(0, middle));
    setTimeout(() => to.write(bytes.subarray(middle)), 200); // or the two are read as one
  };
  if (sent.includes('Split the answer.')) {
    split(process.stdout, JSON.stringify({ type: 'stream_event', event: { delta: { type: 'text_delta', text: 'turned 90° left' } } }));
    return setTimeout(() => console.log(JSON.stringify({ type: 'result' })), 400);
  }
  if (sent.includes('Split the complaint.')) return split(process.stderr, 'too hot: 90° inside');
  const say = (event) => console.log(JSON.stringify({ type: 'stream_event', event }));
  const answer = () => {
    say({ delta: { type: 'text_delta', text: 'done' } });
    say({ delta: { stop_reason: 'end_turn' } });
  };
  if (!sent.includes('Think.')) return answer();
  let thoughts = 0;
  const thinking = setInterval(() => {
    if (++thoughts < 10) return thoughts % 2 ? say({ type: 'ping' }) : console.error('still here');
    clearInterval(thinking);
    answer();
  }, 400);
});
`);
chmodSync(path.join(dir, 'claude'), 0o755);
process.env.PATH = `${dir}${path.delimiter}${before}`;
test.after(() => {
  ask.close();
  process.env.PATH = before;
  delete process.env.ASK_TEST_STARTS;
  rmSync(dir, { recursive: true, force: true });
});

async function sentBy(request) {
  assert.equal(await ask(request), 'done');
  const [file] = readdirSync(dir).filter((f) => f.endsWith('.json'));
  const { args, sent } = JSON.parse(readFileSync(path.join(dir, file)));
  rmSync(path.join(dir, file));
  return { system: args[args.indexOf('--system-prompt') + 1], content: sent.message.content };
}

// The processes started since the last look at them, such as 'qxx', once there are this many.
async function startedNow(count) {
  const now = () => readFileSync(starts, 'utf8');
  for (let i = 0; i < 300 && now().length < count; i++) await new Promise((ok) => setTimeout(ok, 50));
  await new Promise((ok) => setTimeout(ok, 300)); // one too many would show up here
  const all = [...now()].sort().join('');
  writeFileSync(starts, '');
  return all;
}

// On a busy computer a process can take seconds to start, which is no silence of a running one.
async function startedAhead(ready = 1) {
  newRound();
  ask.warm({ ready });
  return startedNow(ready + 1); // and the quick one
}

const prompt = buildPrompt({ part: emptyPart(), talk: [{ who: 'you', text: 'a 40 mm “cube” é', fresh: true }] });
const quick = buildPrompt({ part: emptyPart(), talk: [{ who: 'you', text: 'make it 40 mm wide', fresh: true }], task: 'quick' });

for (const way of ['started on demand', 'started ahead']) {
  test(`the guide goes in the system prompt, not the message: ${way}`, async () => {
    if (way === 'started ahead') ask.warm();
    const { system, content } = await sentBy({ prompt, images: ['AAAA'] });
    assert.ok(system.startsWith('You answer inside a web page.'));
    assert.ok(system.endsWith(GUIDE));
    assert.deepEqual(content.map((c) => c.type), ['image', 'text']);
    assert.ok(!content[1].text.includes(GUIDE.slice(0, 100)));
    assert.equal(`${GUIDE}\n\n${content[1].text}`, prompt, 'the rest arrives whole');
  });
}

test('a prompt with another guide arrives whole, without ours beside it', async () => {
  ask.warm();
  const { system, content } = await sentBy({ prompt: 'Say hello.' });
  assert.ok(!system.includes(GUIDE) && !system.includes(QUICK_GUIDE));
  assert.equal(content[0].text, 'Say hello.');
});

test('a quick and a normal prompt each take the process that waits with their own guide', async () => {
  assert.equal(await startedAhead(2), 'qxx');
  for (const [asked, guide, letter] of [[quick, QUICK_GUIDE, 'q'], [prompt, GUIDE, 'x']]) {
    const { system, content } = await sentBy({ prompt: asked });
    assert.ok(system.endsWith(`\n\n${guide}`));
    assert.equal(`${guide}\n\n${content[0].text}`, asked, 'the rest arrives whole');
    assert.equal(await startedNow(0), '', 'none was started for it');
    ask.warm();
    assert.equal(await startedNow(1), letter, 'only the one taken is started again');
  }
});

test('a part made from words alone is answered by a process that waits with its own guide', async () => {
  await startedAhead(2);
  const alone = buildPrompt({ part: emptyPart(), talk: [{ who: 'you', text: 'a hook for a rail', fresh: true }], real: false });
  await sentBy({ prompt: alone });
  assert.equal(await startedNow(1), 'w', 'the first one is started for it');
  ask.warm();
  assert.equal(await startedNow(2), 'ww', 'they take the place of those with the other guide');
  await sentBy({ prompt: quick });
  ask.warm();
  assert.equal(await startedNow(1), 'q', 'a quick answer in between changes nothing');
  const { system, content } = await sentBy({ prompt: alone });
  assert.ok(system.endsWith(`\n\n${WORDS_GUIDE}`));
  assert.equal(`${WORDS_GUIDE}\n\n${content[0].text}`, alone, 'the rest arrives whole');
  assert.equal(await startedNow(0), '', 'none was started for it');
  await sentBy({ prompt });
  assert.equal(await startedNow(1), 'x');
  ask.warm();
  assert.equal(await startedNow(2), 'xx', 'and back again for a real part');
});

test('the page says which kind of part comes next, and its first request finds a process waiting', async () => {
  const server = await serve(0, ask);
  const page = async (query = '') => assert.deepEqual(await (await fetch(`http://localhost:${server.address().port}/claude${query}`)).json(), { state: 'ready' });
  const alone = buildPrompt({ part: emptyPart(), talk: [{ who: 'you', text: 'a hook for a rail', fresh: true }], real: false });
  try {
    await sentBy({ prompt }); // the last one was about a real part
    assert.equal(await startedAhead(2), 'qxx');
    for (const [real, asked, guide, letter] of [[0, alone, WORDS_GUIDE, 'w'], [1, prompt, GUIDE, 'x']]) {
      await page(`?real=${real}`);
      assert.equal(await startedNow(2), letter.repeat(2), 'they take the place of those with the other guide');
      for (const query of ['', '?real=', '?real=2', '?ahead=2']) await page(query);
      assert.equal(await startedNow(0), '', 'without the setting they stay');
      const { system } = await sentBy({ prompt: asked });
      assert.ok(system.endsWith(`\n\n${guide}`));
      assert.equal(await startedNow(0), '', 'none was started for it');
      await page();
      assert.equal(await startedNow(1), letter, 'and the next one has the same guide');
    }
  } finally {
    server.close();
  }
});

test('a quick prompt does not take a process with the long guide', async () => {
  await startedAhead(2);
  await sentBy({ prompt: quick });
  const { system } = await sentBy({ prompt: quick });
  assert.ok(system.endsWith(QUICK_GUIDE));
  assert.equal(await startedNow(1), 'q');
});

test('after a sign-in failure the next try uses the new sign-in', async () => {
  writeFileSync(signIn, 'out');
  await startedAhead(2);
  await assert.rejects(ask({ prompt }), { code: 'signed_out' });
  writeFileSync(signIn, 'in');
  await sentBy({ prompt });
  await sentBy({ prompt: quick });
});

test('more are started ahead when the page asks for them, up to five and the quick one', async () => {
  newRound();
  ask.warm({ ready: 50 });
  assert.equal(await startedNow(6), 'qxxxxx');
  ask.warm();
  assert.equal(await startedNow(0), '');
  ask.close();
});

test('an answer that never comes is given up, and its process is gone', async () => {
  await startedAhead();
  await assert.rejects(ask({ prompt: `${prompt} Hang.`, silence: 3000 }), { code: 'slow' });
  const [file] = readdirSync(dir).filter((f) => f.endsWith('.json'));
  const pid = Number(path.basename(file, '.json'));
  rmSync(path.join(dir, file));
  const running = () => {
    try {
      return process.kill(pid, 0);
    } catch {
      return false;
    }
  };
  // On a busy computer a killed process can take seconds to go. One that ignored the signal would never go.
  for (let i = 0; i < 300 && running(); i++) await new Promise((ok) => setTimeout(ok, 50));
  assert.equal(running(), false);
});

test('one that prints a line now and then is not cut off', async () => {
  await startedAhead();
  const began = Date.now();
  await sentBy({ prompt: `${prompt} Think.`, silence: 3000 });
  assert.ok(Date.now() - began > 3500, 'it took longer than the limit');
});

test('a character split between two pieces of what the CLI prints arrives whole', async () => {
  assert.equal(await ask({ prompt: 'Split the answer.' }), 'turned 90° left');
  await assert.rejects(ask({ prompt: 'Split the complaint.' }), { message: 'too hot: 90° inside' });
});

test('a line that is not JSON is passed over', async () => {
  assert.equal(await ask({ prompt: 'Warn first.' }), 'done');
});

test('a line that is not JSON explains a failure', async () => {
  await assert.rejects(ask({ prompt: 'Warn first. Then fail.' }), { message: 'warning: something' });
});

for (const [message, code] of [
  ["You've hit your limit, resets 3pm", 'usage_limit'],
  ['5-hour limit reached ∙ resets 3pm', 'usage_limit'],
  ['Claude AI usage limit reached', 'usage_limit'],
  ["You've reached your Fable limit for this week.", 'usage_limit'],
  ['Claude Opus is not available with the Claude Pro plan. If you have updated your subscription plan recently, run /logout and /login for the plan to take effect.', 'no_model'],
  ["There's an issue with the selected model (opus). It may not exist or you may not have access to it.", 'no_model'],
  ['This request would exceed your rate limit', 'rate_limited'],
  ['Too many requests', 'rate_limited'],
  ['The answer exceeded the output token limit', 'failed'],
]) {
  test(`"${message}" counts as ${code}`, async () => {
    await assert.rejects(ask({ prompt: `Refuse: ${message}` }), { code, message });
  });
}

test('the page says when the usage limit ends, if the message does', () => {
  const copy = (message) => errorCopy({ code: 'usage_limit', message });
  assert.equal(copy("You've hit your limit, resets 3pm"), 'You have reached your Claude usage limit for now. It is back at 3pm. The recording carries on.');
  assert.match(copy('limit reached, resets at 15:00'), /It is back at 15:00\./);
  assert.match(copy('limit reached, resets 3:30PM (Nowhere/Else)'), /It is back at 3:30pm \(Nowhere\/Else\)\./);
  for (const message of [undefined, 'usage limit reached', 'limit reached, resets Jan 5, 3pm', 'limit reached, resets 5 days from now']) {
    assert.equal(copy(message), 'You have reached your Claude usage limit for now. The recording carries on.');
  }
});

test('the time until the limit ends follows the time zone of the message', () => {
  const now = Date.UTC(2026, 0, 5, 14, 30, 10);
  const wait = (message) => resetTime(message, now).wait / 1000;
  assert.equal(wait('resets 3pm (UTC)'), 1790);
  assert.equal(wait('resets at 15:00 UTC'), 1790);
  assert.equal(wait('resets 10am (America/New_York)'), 1790);
  assert.equal(wait('resets 2pm (UTC)'), 24 * 3600 - 1810);
  assert.equal(wait('resets 12am (UTC)'), 9.5 * 3600 - 10);
  assert.equal(resetTime('resets 3pm (Nowhere/Else)', now).wait, null);
});
