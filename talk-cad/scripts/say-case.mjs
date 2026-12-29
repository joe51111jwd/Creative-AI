// Makes a spoken session of a thing in eval-cases.mjs, to time the app on more than the recordings there are,
// and scores what the app made of it against the true thing.
//   node scripts/say-case.mjs shape-bottle --out .eval/say/bottle [--words lines.txt]
//   node scripts/play-again.mjs .eval/say/bottle            plays it, with real Claude answers
//   node scripts/say-case.mjs shape-bottle --score .eval/play-again/<id>
// The words are the `told` of the case, or what its turns say, one sentence at a time. A file with one sentence
// on each line takes their place. Nothing is shown to the app: it is a session from words alone.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { loadKernel } from '../test/load-kernel.js';
import { CASES, wordTurns } from './eval-cases.mjs';
import { posedScore } from './shape-score.mjs';

const WORD = 370; // milliseconds to say one
const [LEAST, MOST] = [3000, 6000]; // from the end of one sentence to the end of the next
const AFTER = 45000; // the session goes on this long after the last sentence, for the answers

export const sentencesOf = (c) => wordTurns(c).flatMap(({ say }) => say.split(/(?<=[.!?])\s+/));

/** The events of a recording in which these sentences are said. The guesses at the words grow while each is spoken. */
export function sessionOf(sentences) {
  const events = [{ t: 0, type: 'session' }, { t: 0, type: 'film-start', film: 'model', file: 'model-1.mp4' }];
  let t = 1000;
  for (const text of sentences) {
    const words = text.split(' ');
    const long = Math.min(MOST, Math.max(LEAST, words.length * WORD));
    for (let n = 2; n < words.length; n += 2) events.push({ t: Math.round(t + (long * n) / words.length), type: 'partial', text: words.slice(0, n).join(' ') });
    t += long;
    events.push({ t, type: 'words', text });
  }
  return [...events, { t: t + AFTER, type: 'stop' }].map((e, i) => ({ id: i + 1, ...e }));
}

/** The scores of a model against the true thing, from 0 to 1, as `npm run eval` gives them. */
export async function scoreOf(truth, part) {
  const kernel = await loadKernel();
  const build = (p) => {
    const out = kernel.build(p, { fine: true });
    return out.empty ? { ...out, bodies: [] } : { ...out, body: kernel.body().clone(), bodies: kernel.bodies() };
  };
  const [real, made] = [build(truth), build(part)];
  if (made.empty) return { shape: 0, form: 0, size: 0 };
  const { shape, form, size } = posedScore({ part: truth, out: real }, { part, out: made }, build);
  return { shape, form, size };
}

async function main() {
  const { values: opt, positionals: [name] } = parseArgs({ allowPositionals: true, options: { out: { type: 'string' }, words: { type: 'string' }, score: { type: 'string' } } });
  const c = CASES.find((one) => one.name === name);
  if (!c) throw new Error(`Name a thing: ${CASES.map((one) => one.name).join(', ')}`);
  if (opt.score) {
    const { part } = JSON.parse(readFileSync(path.join(opt.score, 'project.json'), 'utf8'));
    return console.log(Object.entries(await scoreOf(c.truth, part)).map(([what, n]) => `${what} ${(n * 100).toFixed(1)}`).join(', '));
  }
  if (!opt.out) throw new Error('Say where the session goes with --out, or what to score with --score');
  const sentences = opt.words ? readFileSync(opt.words, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean) : sentencesOf(c);
  const events = sessionOf(sentences);
  mkdirSync(opt.out, { recursive: true });
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono', '-t', String(events.at(-1).t / 1000), path.join(opt.out, 'model-1.mp4')]);
  writeFileSync(path.join(opt.out, 'events.ndjson'), events.map((e) => `${JSON.stringify(e)}\n`).join(''));
  console.log(`${sentences.length} sentences in ${opt.out}. Play them: node scripts/play-again.mjs ${opt.out}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
