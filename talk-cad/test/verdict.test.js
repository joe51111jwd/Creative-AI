// The script that says whether a change is kept, with made-up scores.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { TRUE_POSE, WORDS_ALONE, addLine, describe, judge } from '../scripts/verdict.mjs';

const rows = (things, key = 'shape') => Object.entries(things).flatMap(([name, scores]) => scores.map((s, i) => ({ case: name, run: String(i + 1), ...(s === null ? { failed: 'timed out' } : { [key]: s }) })));
const before = { lever: [60, 62, 61], clamp: [70, 71, 72], bottle: [80, 82, 81] };
const verdict = (after, from = before, blind = ['bottle']) => judge(rows(from), rows(after), blind);

test('a clear gain is kept, and the blind mean is the score', () => {
  const r = verdict({ lever: [70, 72, 71], clamp: [75, 76, 77], bottle: [80, 81, 82] });
  assert.equal(r.verdict, 'keep');
  assert.deepEqual([r.practice.before, r.practice.after, r.blind.before, r.blind.after], [66, 73.5, 81, 81]);
  assert.deepEqual(r.practice.things.map((t) => t.name), ['lever', 'clamp']);
  assert.match(describe(r), /Practice things\n  lever: 61\.0 \(spread 2\.0, 3 runs\) > 71\.0[\s\S]*Blind things\n  bottle[\s\S]*Score \(blind mean\): 81\.0 > 81\.0\nVerdict: keep\./);
});

test('a gain no larger than the spread is dropped, and so is a loss', () => {
  const same = verdict({ lever: [62, 64, 63], clamp: [72, 73, 74], bottle: [80, 82, 81] });
  assert.equal(same.verdict, 'drop');
  assert.match(same.reason, /up by 2\.0 on average, no more than the 2\.0/);
  const unsteady = verdict({ lever: [61, 90, 62], clamp: [70, 71, 72], bottle: [80, 82, 81] });
  assert.equal(unsteady.verdict, 'drop');
  assert.match(verdict({ ...before, lever: [50, 51, 52] }).reason, /down by 5\.0 on average\.$/);
});

test('a gain on the practice things does not make up for a worse blind thing', () => {
  const r = verdict({ lever: [90, 91, 92], clamp: [90, 91, 92], bottle: [77, 78, 79] });
  assert.equal(r.verdict, 'drop');
  assert.match(r.reason, /blind thing bottle went down by 3\.0, more than the 2\.0/);
  assert.equal(verdict({ lever: [90, 91, 92], clamp: [90, 91, 92], bottle: [78, 79, 80] }).verdict, 'keep');
  // One blind thing that gains does not hide another that loses.
  const two = judge(rows({ ...before, spoon: [50, 50, 50] }), rows({ lever: [90, 90, 90], clamp: [90, 90, 90], bottle: [70, 70, 70], spoon: [99, 99, 99] }), ['bottle', 'spoon']);
  assert.equal(two.verdict, 'drop');
});

test('a failed run counts as 0, also when it makes a blind thing unsteady', () => {
  const r = verdict({ lever: [90, 91, 92], clamp: [90, 91, 92], bottle: [81, null, 81] });
  assert.equal(r.blind.after, 54);
  assert.equal(r.verdict, 'drop');
  // A run that is stopped before it prints anything leaves an empty reason.
  const silent = rows(before).map((row) => (row.case === 'bottle' && row.run === '2' ? { case: 'bottle', run: '2', failed: '' } : row));
  assert.equal(judge(rows(before), silent, ['bottle']).blind.after, 161 / 3);
});

test('too few runs, a missing thing or no blind thing give no verdict', () => {
  const better = { lever: [90, 91, 92], clamp: [90, 91, 92], bottle: [80, 82, 81] };
  const unknown = (r, reason) => {
    assert.equal(r.verdict, 'unknown');
    assert.match(r.reason, reason);
    assert.match(describe(r), /Verdict: cannot tell\./);
  };
  unknown(verdict({ ...better, clamp: [90, 91] }), /clamp has only 2 of the 3 runs it needs after/);
  unknown(verdict({ lever: better.lever, bottle: better.bottle }), /clamp is missing from the rows after/);
  unknown(verdict({ ...better, spoon: [1, 2, 3] }), /spoon is missing from the rows before/);
  unknown(verdict(better, before, ['botle']), /botle is missing/);
  unknown(verdict(better, before, []), /No blind thing/);
  unknown(verdict(better, before, Object.keys(before)), /no practice thing/);
});

test('rows with a score count like rows with a shape, and a row with neither is refused', () => {
  const after = { lever: [90, 91, 92], clamp: [90, 91, 92], bottle: [80, 82, 81] };
  assert.deepEqual(judge(rows(before, 'score'), rows(after, 'score'), ['bottle']), verdict(after));
  assert.throws(() => judge([{ case: 'lever', run: '1' }], [], []), /Run 1 of lever has no score/);
});

test('rows asked for in two ways are not compared', () => {
  const after = { lever: [90, 91, 92], clamp: [90, 91, 92], bottle: [80, 82, 81] };
  const designed = (things) => rows(things).map((row) => ({ ...row, given: 'words only', instructions: WORDS_ALONE }));
  const old = rows(before).map((row) => ({ ...row, given: 'words only' })); // from before the rows said which way it was
  const r = judge(old, designed(after), ['bottle']);
  assert.equal(r.verdict, 'unknown');
  assert.match(r.reason, /^lever was asked for with different instructions.*: as for a real part before the change, made from words alone after it\.$/);
  assert.equal(judge(designed(before), designed(after), ['bottle']).verdict, 'keep');
  const mixed = [...rows(after).slice(0, -1), ...designed(after).slice(-1)];
  assert.match(judge(rows(before), mixed, ['bottle']).reason, /^bottle .* as for a real part and made from words alone after it/);
});

test('rows made with different pictures are not compared', () => {
  const after = { lever: [90, 91, 92], clamp: [90, 91, 92], bottle: [80, 82, 81] };
  const made = (things, given) => rows(things).map((row) => ({ ...row, given }));
  const whole = 'whole pictures, brightened';
  const r = judge(rows(before), made(after, whole), ['bottle']); // the old rows do not say that theirs were cut
  assert.equal(r.verdict, 'unknown');
  assert.equal(r.reason, "lever was made with different pictures, so its scores can't be compared: cut pictures before the change, whole pictures, brightened after it.");
  assert.match(judge(made(before, 'whole pictures'), made(after, whole), ['bottle']).reason, /^lever was made with different pictures/);
  const mixed = [...made(after, whole).slice(0, -1), ...made(after, 'cut pictures').slice(-1)];
  assert.match(judge(made(before, whole), mixed, ['bottle']).reason, /^bottle was made with different pictures.* whole pictures, brightened and cut pictures after it\.$/);
  assert.deepEqual(judge(made(before, whole), made(after, whole), ['bottle']), verdict(after));
  assert.deepEqual(judge(rows(before), made(after, 'cut pictures'), ['bottle']), verdict(after));
});

test('rows scored as the model was left are not compared with those in the pose of the true part', () => {
  const after = { lever: [90, 91, 92], clamp: [90, 91, 92], bottle: [80, 82, 81] };
  const posed = (things) => rows(things).map((row) => (row.case === 'bottle' ? { ...row, pose: TRUE_POSE } : row)); // the others have no joints
  const r = judge(rows(before), posed(after), ['bottle']);
  assert.equal(r.verdict, 'unknown');
  assert.match(r.reason, /^bottle was scored in different poses.*: as it was left before the change, as in the true part after it\.$/);
  assert.equal(judge(posed(before), posed(after), ['bottle']).verdict, 'keep');
});

test('the log gains one line each time', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'talk-cad-verdict-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const file = (name, data) => {
    writeFileSync(path.join(dir, name), JSON.stringify(data));
    return path.join(dir, name);
  };
  const log = path.join(dir, 'tried.md');
  const from = file('before.json', rows(before));
  const run = (after, note) => execFileSync(process.execPath, [fileURLToPath(new URL('../scripts/verdict.mjs', import.meta.url)), from, file('after.json', rows(after)), '--blind', 'bottle', '--note', note, '--log', log], { encoding: 'utf8' });
  assert.match(run({ lever: [90, 91, 92], clamp: [90, 91, 92], bottle: [80, 82, 81] }, 'More light | any object'), /Verdict: keep\./);
  run(before, 'Nothing new');
  run({ lever: [90, 91, 92], bottle: [80, 82, 81] }, 'One left out');
  const lines = readFileSync(log, 'utf8').trimEnd().split('\n');
  assert.equal(lines.length, 5);
  assert.match(lines[2], /^\| \d{4}-\d\d-\d\d \| More light \\\| any object \| 66\.0 > 91\.0 \| 81\.0 > 81\.0 \| kept \|$/);
  assert.match(lines[3], /\| Nothing new \| 66\.0 > 66\.0 \| 81\.0 > 81\.0 \| dropped \|$/);
  assert.match(lines[4], /\| One left out \| 66\.0 > - \| 81\.0 > 81\.0 \| cannot tell \|$/);
});

test('a log that begins with other notes keeps them', () => {
  const text = addLine('# Tried\n\nNotes.', verdict(before), '', '2026-01-02');
  assert.match(text, /^# Tried\n\nNotes\.\n\n\| Date .*\n\| --- .*\n\| 2026-01-02 \| - \| 66\.0 > 66\.0 \|/);
});
