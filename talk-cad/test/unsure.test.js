// What else a sentence may have been goes from the microphone to Claude and into the recording.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bench, dimsAre, idle, openPage, speak, test, until, wait } from './page.js';

openPage();
const HOME = process.env.TALK_CAD_RECORDINGS;
const block = [{ say: 'A block.' }, { feature: { id: 'body', type: 'extrude', depth: 10, shape: { kind: 'rect', w: 60, h: 20 } } }];
const hear = (...versions) => bench.page.evaluate((all) => window.mic.onresult({ resultIndex: 0, results: [Object.assign(all.map((transcript) => ({ transcript })), { isFinal: true })] }), versions);
const said = 'there is a grew along the top';
const line = `${said}\nmay also have been: "there is a groove along the top" / "there is a crew along the top"\n`;

async function sent(list, words) {
  for (let i = 0; i < 160; i++) {
    const found = list.find((a) => a.prompt.split(/NEW words.*:\n/).at(-1).startsWith(words));
    if (found) return found.prompt;
    await wait(50);
  }
  return assert.fail(`never sent: ${words}`);
}

test('both requests, the talk and the recording hold the other versions', async () => {
  await bench.page.click('#start');
  await until(() => document.querySelector('.clock')?.textContent === '0:01');
  await until(() => document.querySelector('#mic').textContent === 'Mic on');
  bench.answers = [block];
  await speak('It is a small flat block.');
  await dimsAre('60 mm', '20 mm', '10 mm');
  await idle();
  await hear(said, 'there is a groove along the top', 'there is a crew along the top');
  assert.ok((await sent(bench.quick, said)).includes(line));
  assert.ok((await sent(bench.asked, said)).includes(line));
  await idle();
  await hear('zoom in and there is a rib in the corner', 'zoom in and there is a crib in the corner');
  assert.doesNotMatch(await sent(bench.asked, 'there is a rib in the corner'), /also have been/, 'only a part of the sentence went on');
  await idle();
  await bench.page.click('#stop-recording');
  await until(() => /Watch it back/.test(document.querySelector('#record').textContent));

  const others = ['there is a groove along the top', 'there is a crew along the top'];
  const home = path.join(HOME, readdirSync(HOME).sort().at(-1));
  const events = readFileSync(path.join(home, 'events.ndjson'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(events.find((e) => e.type === 'words' && e.text === said).others, others);
  const talks = readdirSync(path.join(home, 'requests')).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(path.join(home, 'requests', f), 'utf8')).talk);
  assert.deepEqual(talks.flatMap((talk) => talk ?? []).find((t) => t.text === said).others, others);
});
