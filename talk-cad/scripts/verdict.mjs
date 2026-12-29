// Says whether a change helps every object or only the one it was tuned on. It compares the
// scores from before and after the change, and asks Claude nothing.
//   node scripts/verdict.mjs <before rows.json> <after rows.json> --blind name,name
//                            [--note "why it should help any object"] [--log file.md]
// The rows are those `npm run eval -- --runs 3` leaves in .eval/rows.json. Copy that file before the
// second round, which writes over it. Rows with a `score` in place of a `shape` count the same.
// --blind names the things that are only scored, never looked at or tuned on. All others are practice.
// Rows of one thing that were asked for with different instructions, as `npm run eval` notes in them, give no verdict.
// The same goes for rows made with different pictures, as `given` says in them, and for rows of a thing with joints from before and after its models were scored in the pose of the true part.
// --log adds one line to a Markdown table of what was tried.
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const RUNS = 3; // with fewer runs of a thing, chance can't be told from a change
/** The `instructions` of a row whose model was designed from words alone. A row without any was asked for as a copy of a real part. */
export const WORDS_ALONE = 'made from words alone';
const REAL_PART = 'as for a real part';
/** The `pose` of a row whose model was scored with its joints as in the true part. A row without any was scored as Claude left it, or has no joints. */
export const TRUE_POSE = 'as in the true part';
const AS_LEFT = 'as it was left';
/** The `given` of a row made with photos cut to the part. A row without any is from when that was the default. */
const CUT = 'cut pictures';
const HEAD = '| Date | What was tried | Practice | Blind | Verdict |\n| --- | --- | --- | --- | --- |\n';
const WORDS = { keep: 'kept', drop: 'dropped', unknown: 'cannot tell' };

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const more = (a, b) => a - b > 1e-9; // adding up decimals leaves tiny differences
const show = (x) => (x === null ? '-' : x.toFixed(1));
const change = ({ before, after }) => `${show(before)} > ${show(after)}`;

function scoreOf(row) {
  if (row.failed !== undefined) return 0; // empty when the run was stopped before it printed anything
  const score = row.score ?? row.shape;
  if (!Number.isFinite(score)) throw new Error(`Run ${row.run} of ${row.case} has no score and does not say that it failed`);
  return score;
}

// What has to be the same in all rows of a thing before they can be compared.
const WAYS = [
  { of: (row) => row.instructions ?? REAL_PART, differ: 'asked for with different instructions' },
  { of: (row) => row.given ?? CUT, differ: 'made with different pictures' },
  { of: (row) => row.pose ?? AS_LEFT, differ: 'scored in different poses' },
];
const waysOf = (rows, name, of) => [...new Set(rows.filter((r) => r.case === name).map(of))];

function side(rows, name) {
  const scores = rows.filter((r) => r.case === name).map(scoreOf);
  return scores.length ? { runs: scores.length, mean: mean(scores), spread: Math.max(...scores) - Math.min(...scores) } : null;
}

/**
 * The rule. A spread is the best run less the worst one.
 * Practice: the mean gain has to be more than the mean spread, where each thing counts with the larger of its two.
 * Blind: no thing may lose more than its spread before the change, so a change that makes it unsteady is no excuse.
 * Gives { verdict: 'keep' | 'drop' | 'unknown', reason, practice, blind }, the last two with their things and mean scores.
 */
export function judge(beforeRows, afterRows, blindNames) {
  const names = [...new Set([...beforeRows, ...afterRows].map((r) => r.case).concat(blindNames))];
  const things = names.map((name) => ({ name, before: side(beforeRows, name), after: side(afterRows, name) }));
  const group = (all) => {
    const score = (when) => (all.length && all.every((t) => t[when]) ? mean(all.map((t) => t[when].mean)) : null);
    return { things: all, before: score('before'), after: score('after') };
  };
  const practice = group(things.filter((t) => !blindNames.includes(t.name)));
  const blind = group(things.filter((t) => blindNames.includes(t.name)));
  const say = (verdict, reason) => ({ verdict, reason, practice, blind });

  if (!practice.things.length) return say('unknown', 'There is no practice thing to compare.');
  if (!blind.things.length) return say('unknown', 'No blind thing was named, so nothing shows whether it helps other objects.');
  for (const { name } of things) for (const { of, differ } of WAYS) {
    const [before, after] = [beforeRows, afterRows].map((rows) => waysOf(rows, name, of));
    if (new Set([...before, ...after]).size > 1) return say('unknown', `${name} was ${differ}, so its scores can't be compared: ${before.join(' and ') || 'no rows'} before the change, ${after.join(' and ') || 'no rows'} after it.`);
  }
  for (const { name, ...t } of things) {
    for (const when of ['before', 'after']) {
      if (!t[when]) return say('unknown', `${name} is missing from the rows ${when} the change.`);
      if (t[when].runs < RUNS) return say('unknown', `${name} has only ${t[when].runs} of the ${RUNS} runs it needs ${when} the change.`);
    }
  }

  const worse = blind.things.find((t) => more(t.before.mean - t.after.mean, t.before.spread));
  if (worse) return say('drop', `The blind thing ${worse.name} went down by ${show(worse.before.mean - worse.after.mean)}, more than the ${show(worse.before.spread)} its runs differed before.`);
  const gain = practice.after - practice.before;
  const noise = mean(practice.things.map((t) => Math.max(t.before.spread, t.after.spread)));
  const moved = `The practice things went ${gain < 0 ? 'down' : 'up'} by ${show(Math.abs(gain))} on average`;
  if (!more(gain, noise)) return say('drop', gain < 0 ? `${moved}.` : `${moved}, no more than the ${show(noise)} their runs differ among themselves.`);
  return say('keep', `${moved}, more than the ${show(noise)} their runs differ among themselves, and no blind thing got worse by more than its spread.`);
}

export function describe({ verdict, reason, practice, blind }) {
  const one = (s) => (s ? `${show(s.mean)} (spread ${show(s.spread)}, ${s.runs} runs)` : 'missing');
  const list = (title, { things }) => [title, ...things.map((t) => `  ${t.name}: ${one(t.before)} > ${one(t.after)}`)];
  return [
    ...list('Practice things', practice),
    `  mean: ${change(practice)}`,
    ...list('Blind things', blind),
    `Score (blind mean): ${change(blind)}`,
    `Verdict: ${verdict === 'unknown' ? WORDS.unknown : verdict}. ${reason}`,
  ].join('\n');
}

/** The text of the log with one more line. The table is begun where the text does not end in one. */
export function addLine(text, { verdict, practice, blind }, note, date) {
  const cell = (s) => s.replace(/\s+/g, ' ').trim().replaceAll('|', '\\|') || '-';
  const old = text.trimEnd();
  const inTable = old.split('\n').at(-1).startsWith('|');
  return `${old}${old && (inTable ? '\n' : '\n\n')}${inTable ? '' : HEAD}| ${date} | ${cell(note)} | ${change(practice)} | ${change(blind)} | ${WORDS[verdict]} |\n`;
}

function main() {
  const { values: opt, positionals: files } = parseArgs({
    allowPositionals: true,
    options: { blind: { type: 'string', default: '' }, note: { type: 'string', default: '' }, log: { type: 'string' } },
  });
  if (files.length !== 2) throw new Error('Give two files: the rows before the change and the rows after it');
  const [before, after] = files.map((f) => JSON.parse(readFileSync(f, 'utf8')));
  const result = judge(before, after, opt.blind.split(',').map((s) => s.trim()).filter(Boolean));
  console.log(describe(result));
  if (opt.log) writeFileSync(opt.log, addLine(existsSync(opt.log) ? readFileSync(opt.log, 'utf8') : '', result, opt.note, new Date().toLocaleDateString('sv-SE'))); // year-month-day
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
