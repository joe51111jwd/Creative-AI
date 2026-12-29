import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ask } from '../scripts/ask.mjs';
import { emptyPart } from '../src/model.js';
import { buildPrompt, GUIDE } from '../src/prompt.js';

// A stand-in 'claude' that writes down what it was started with and sent. Like
// the real one, it reads its sign-in once, when it starts.
const dir = mkdtempSync(path.join(tmpdir(), 'talk-cad-ask-'));
const before = process.env.PATH;
const [signIn, starts] = ['sign-in', 'starts'].map((f) => path.join(dir, f));
writeFileSync(signIn, 'in');
writeFileSync(starts, '');
writeFileSync(path.join(dir, 'claude'), `#!${process.execPath}
const fs = require('node:fs');
const signedIn = fs.readFileSync(${JSON.stringify(signIn)}, 'utf8') === 'in';
fs.appendFileSync(${JSON.stringify(starts)}, 'x');
let sent = '';
process.stdin.on('data', (d) => (sent += d)).on('end', () => {
  if (!sent) return;
  if (!signedIn) return console.log(JSON.stringify({ type: 'result', is_error: true, result: 'Failed to authenticate. API Error: 401' }));
  fs.writeFileSync(${JSON.stringify(dir)} + '/' + process.pid + '.json', JSON.stringify({ args: process.argv.slice(2), sent: JSON.parse(sent) }));
  const say = (event) => console.log(JSON.stringify({ type: 'stream_event', event }));
  say({ delta: { type: 'text_delta', text: 'done' } });
  say({ delta: { stop_reason: 'end_turn' } });
});
`);
chmodSync(path.join(dir, 'claude'), 0o755);
process.env.PATH = `${dir}${path.delimiter}${before}`;
test.after(() => {
  ask.close();
  process.env.PATH = before;
  rmSync(dir, { recursive: true, force: true });
});

async function sentBy(request) {
  assert.equal(await ask(request), 'done');
  const [file] = readdirSync(dir).filter((f) => f.endsWith('.json'));
  const { args, sent } = JSON.parse(readFileSync(path.join(dir, file)));
  rmSync(path.join(dir, file));
  return { system: args[args.indexOf('--system-prompt') + 1], content: sent.message.content };
}

const prompt = buildPrompt({ part: emptyPart(), talk: [{ who: 'you', text: 'a 40 mm “cube” é', fresh: true }] });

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
  assert.ok(!system.includes(GUIDE));
  assert.equal(content[0].text, 'Say hello.');
});

test('after a sign-in failure the next try uses the new sign-in', async () => {
  ask.close();
  writeFileSync(signIn, 'out');
  writeFileSync(starts, '');
  ask.warm();
  for (let i = 0; i < 100 && readFileSync(starts, 'utf8').length < 2; i++) await new Promise((ok) => setTimeout(ok, 50));
  await assert.rejects(ask({ prompt }), { code: 'signed_out' });
  writeFileSync(signIn, 'in');
  await sentBy({ prompt });
});
