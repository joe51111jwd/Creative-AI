// Accuracy check: renders parts of known size, has the real prompt and the real
// Claude model them from talk and pictures, then compares the two. Costs a few
// Claude calls per case. Every case runs in its own process, eight at a time
// unless --at-once says otherwise.
//   npm run eval -- [case ...] [--runs 2] [--effort low] [--check medium]
//                   [--model sonnet] [--prompt path/to/prompt.js] [--out .eval] [--shots] [--silent] [--pieces]
//                   [--cut | --whole] [--no-pictures] [--check-model opus | sonnet,opus] [--at-once 1]
// --at-once sets how many cases run side by side. A run stops modelling after 5 minutes, or after 10 when
// they go one by one or with --check-model, and 5 more for each further name there.
// With --pieces they always go one by one.
// --check adds a closing "does it match?" turn at that effort, scored apart: "shape" is the score
// before it, "shape checked" the one after it and any repair it needed. As in the app, the earlier
// model comes back when the new one has more faults, or when Claude, asked once more, says that the
// earlier one matches the photos better. "after the check" says which of these it was, and the
// scores are for the model that was left.
// --check-model has another model do that turn, and only that one: a repair after it goes to --model
// again. "check by" and "check (s)" say which model did the check and how long its answer took.
// Two names with a comma, as in --check-model sonnet,opus, compare the models from the very same start: the
// thing is modelled once, and then each does the check on a copy of that, with its own repair and its own
// decision. All that is of the model after the check then stands in the row once for each, as in
// "shape checked (opus)", and so do the times, each with the modelling they share. The files from the
// check on have the name in theirs, too: <case>-<run>-opus.json, <case>-<run>-opus-reply-3-check.txt.
// "sides sent" lists the photos that went with the check, as Claude had named them until then: "?" is
// one it was not sure of. They are chosen as in the app.
// Every photo goes out as the app sends it: whole, and brighter when the part is dark. Only when two models are judged
// is it cut to the part. What was sent is kept beside the photo, as <case>-<run>-<turn>-<photo>-<task>.jpg.
// --cut also cuts the photos of a fill, a look and a check to the part when it is found, as the app did until T-041b (TRIED.md).
// --whole sends the photos uncut and as drawn, never brighter, also to the judge and for one piece.
// The files of these two have "cut" or "whole" in their names, and their results are in rows-cut.json or rows-whole.json.
// Rows from before 2026-12-30 that have no "given" were made with cut photos: compare them with those of --cut.
// A movement goes out as the app sends it, too: six frames in one picture, <case>-<run>-<turn>-movement.jpg, with
// the words said with it, or after a rough sketch with the request that follows. One in a turn without words goes
// last in its request, with the text for a movement shown without a word, also with --silent. "limits" gives how far each
// joint goes, the true one first and then Claude's. "axis" gives how many degrees the axis of each joint is
// off the true one, whichever way it points, once the model is laid on the truth, and for a hinge also how
// far its line is from the true one, in % of the longest length of the part. It says "none" for a joint that
// is missing, and for one of the wrong kind which kind it is.
// --shots only renders the pictures, and those a look would send, without asking Claude anything.
// --silent leaves out every word, as when nobody speaks: the first pictures go out as
// "fill", the later ones as "look". Its files are named <case>-silent-<run>. The photos count as kept a few seconds
// apart in the order of the case, and go out as the app sends new sides: the newest first, with the words of
// src/turned.js, and with the last side that was known. Silent rows from before 2026-12-30 had other words and
// another order, and cannot be compared with newer ones.
// --pieces makes each piece again from its own pictures after the first full pass, as byPiece in
// src/app.js does, and adds the seconds until all are made and the shape score before and after.
// The cases then go one by one, so that four calls stay the most at once.
// "outline side", "outline front" and "outline above" compare only the filled outlines from there,
// so slanted sides and bevels show in them. They are of the last model, after --check if given.
// A thing with joints is scored with those of the model in the pose of the true part, so a lid that was only left open
// costs nothing. "as posed" is the shape score of the model as Claude left it, and "checked as posed" the same after
// the check. "pose" says so for verdict.mjs: rows of such a thing without it cannot be compared with newer ones.
// "ties" says, for a part with pieces that move each other, how much of that movement the model
// gets right: a crank that leaves its piston standing still gets 0.
// "scored from mesh" names the scores that were read off the meshes, for the CAD engine could not
// compare the solids. They are about as good, but may be a few points off on thin walls.
// "sides right" counts the photos whose side Claude named as the camera saw it, of those
// it was asked to name. Slanted photos that show two sides about equally are left out.
// "answers (clock)" gives, for each of Claude's answers, the seconds on the clock until its first
// words, its first shape and its end. "rebuilds" are all the times the model was built from them,
// in seconds of processor time and on the clock. Judge a speed-up by the processor time: other
// work on the computer, such as the other cases, makes the clock time longer.
// --no-pictures sends the words alone, as from someone without a camera: what the
// case has "told", or else the words of its turns. Its files have "words" in their names.
// It asks as the app does for a part made from words alone: "given" says "words only, as a design", and
// "instructions" says so for verdict.mjs. Rows with just "words only", from before 2026-12-29, were made with
// another request, the one for a real part, and cannot be compared with newer ones.
// A run may model for 5 minutes, or 10 with --pieces, --at-once 1 or --check-model, and 5 more
// for each further name there. Scoring does not count towards that and has 15 minutes of its own. "failed" says
// which of the two took too long. The model is saved as <case>-<run>.json each time before it is scored.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { ask } from './ask.mjs';
import { checkPictures, newSides } from './check-pictures.mjs';
import { enter, limitedRun } from './limited-run.mjs';
import { serve } from './serve.mjs';
import { makePieces, sheetsOn } from './replay.mjs';
import { KEPT, afterCheck } from './take-back.mjs';
import { minus, now, plus } from './stopwatch.mjs';
import { TRUE_POSE, WORDS_ALONE } from './verdict.mjs';
import { findPart, movementPicture, plainMesh, readyPicture } from './sheet.mjs';
import { outlineScores } from './outline-overlap.mjs';
import { axisText, limitsText, pieceScore, posedScore, throughHoles, turnMesh } from './shape-score.mjs';
import { tieScore } from './tie-score.mjs';
import { loadKernel } from '../test/load-kernel.js';
import { inWhole } from '../src/camera.js';
import { MODELS } from '../src/claude.js';
import { applySent, settleSent } from '../src/linkage.js';
import { movementText } from '../src/movement.js';
import { clone, emptyPart, lineReader, modelText } from '../src/model.js';
import { CASES, framesOf, sideOf, standing, wordTurns } from './eval-cases.mjs';

const { values: opt, positionals: only } = parseArgs({
  allowPositionals: true,
  options: {
    runs: { type: 'string', default: '1' },
    effort: { type: 'string', default: 'low' },
    model: { type: 'string', default: 'sonnet' },
    check: { type: 'string', default: '' },
    'check-model': { type: 'string', default: '' },
    prompt: { type: 'string', default: fileURLToPath(new URL('../src/prompt.js', import.meta.url)) },
    out: { type: 'string', default: '.eval' },
    shots: { type: 'boolean', default: false },
    'no-pictures': { type: 'boolean', default: false },
    pieces: { type: 'boolean', default: false },
    cut: { type: 'boolean', default: false },
    whole: { type: 'boolean', default: false },
    silent: { type: 'boolean', default: false },
    'at-once': { type: 'string', default: '8' },
    child: { type: 'string', default: '' },
  },
});
if (!/^0*[1-9]\d*$/.test(opt['at-once'])) {
  console.error(`--at-once takes a whole number from 1 up, not "${opt['at-once']}".`);
  process.exit(1);
}
if (opt.cut && opt.whole) {
  console.error('Give --cut or --whole, not both.');
  process.exit(1);
}
const checkModels = opt['check-model'] ? opt['check-model'].split(',').map((name) => name.trim()) : [opt.model];
if (checkModels.length > 1 && (checkModels.some((name) => !MODELS.includes(name)) || new Set(checkModels).size < checkModels.length)) {
  console.error(`--check-model takes one name, or different ones out of ${MODELS.join(', ')} with a comma between them, not "${opt['check-model']}".`);
  process.exit(1);
}
const atOnce = opt.pieces ? 1 : +opt['at-once'];
const wordsOnly = opt['no-pictures'];
const asDrawn = opt.whole && !wordsOnly;
const kind = wordsOnly ? '-words' : asDrawn ? '-whole' : opt.cut ? '-cut' : '';
const KEPT_EVERY = 4000; // milliseconds between two photos of a silent run
const WITH_SIDES = ['fill', 'look', 'check']; // the tasks that ask for the sides, and with --cut get photos cut to the part
const baseOf = (name, run) => join(opt.out, `${name}${kind}${opt.silent ? '-silent' : ''}-${run}`);
const asked = wordsOnly ? { given: 'words only, as a design', instructions: WORDS_ALONE } : asDrawn ? { given: 'whole pictures' } : opt.cut ? { given: 'cut pictures' } : {};
const givenFor = (c) => ({ ...asked, ...(c.truth.joints.length && { pose: TRUE_POSE }) });
mkdirSync(opt.out, { recursive: true });
const chosen = CASES.filter((c) => !only.length || only.some((o) => c.name.startsWith(o)));
if (opt.child) await runCase(chosen[0], opt.child);
else await runAll();

async function runAll() {
  const limits = { modelling: atOnce === 1 || opt['check-model'] ? 600000 + 300000 * (checkModels.length - 1) : 300000, scoring: 900000 };
  const jobs = chosen.flatMap((c) => Array.from({ length: +opt.runs }, (_, i) => ({ name: c.name, run: String(i + 1) })));
  const rows = [];
  const next = async () => {
    for (let job; (job = jobs.shift());) {
      const file = `${baseOf(job.name, job.run)}.row.json`;
      rmSync(file, { force: true });
      const args = [fileURLToPath(import.meta.url), job.name, '--child', job.run, '--effort', opt.effort, '--model', opt.model, '--check', opt.check, '--check-model', opt['check-model'], '--prompt', opt.prompt, '--out', opt.out];
      for (const flag of ['shots', 'silent', 'pieces', 'cut', 'whole', 'no-pictures']) if (opt[flag]) args.push(`--${flag}`);
      const log = await limitedRun(args, limits);
      process.stdout.write(log);
      if (existsSync(file)) rows.push(JSON.parse(readFileSync(file, 'utf8')));
      else if (!opt.shots) rows.push({ case: job.name, run: job.run, ...givenFor(CASES.find((c) => c.name === job.name)), failed: log.trim().split('\n').at(-1) });
    }
  };
  await Promise.all(Array.from({ length: Math.min(atOnce, jobs.length) }, next));
  rows.sort((a, b) => CASES.findIndex((c) => c.name === a.case) - CASES.findIndex((c) => c.name === b.case) || a.run - b.run);
  writeFileSync(join(opt.out, `rows${kind}.json`), JSON.stringify(rows, null, 1));
  if (rows.length) console.table(rows);
}

async function runCase(c, run) {
  const { buildPrompt, UNSAID_MOVEMENT } = await import(pathToFileURL(resolve(opt.prompt)).href);
  const kernel = await loadKernel();
  const { chromium } = createRequire(import.meta.url)('playwright');
  const server = await serve(0);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 960 } });
  const base = baseOf(c.name, run);
  try {
    await page.goto(`http://localhost:${server.address().port}/scripts/photo.html`);
    await page.waitForFunction(() => window.ready);
    const truthOut = kernel.build(c.truth, { fine: true });
    if (truthOut.problems.length) throw new Error(JSON.stringify(truthOut.problems));
    truthOut.body = kernel.body().clone();
    truthOut.bodies = kernel.bodies();
    const place = (part) => JSON.stringify([part.joints.map((j) => j.now), part.features.map((f) => f.id)]);
    const meshes = new Map([[place(c.truth), plainMesh(truthOut)]]); // one for each pose and set of groups; truthOut stays the true part, for the score
    let shown = '';
    const show = async (part) => {
      const at = place(part);
      if (at === shown) return;
      if (!meshes.has(at)) {
        const out = kernel.build(part, { fine: true });
        if (out.problems.length) throw new Error(`part standing at ${at}: ${JSON.stringify(out.problems)}`);
        meshes.set(at, plainMesh(out));
      }
      await page.evaluate((m) => window.setPart(m), { ...meshes.get(at), ...c.look });
      shown = at;
    };
    const turns = [];
    let kept = 0;
    let tag = ''; // of the model that checks, in the names of its files, when there are several
    // The photos as they go to Claude, each kept beside the one that was drawn.
    const ready = (task, photos) => Promise.all(photos.map(async ({ data, box, named, file }) => {
      const sent = asDrawn ? { data } : await readyPicture(page, { data, box, seen: named, cut: task === 'judge' || (opt.cut && WITH_SIDES.includes(task)) });
      writeFileSync(`${file}${tag}-${task}.jpg`, Buffer.from(sent.data, 'base64'));
      return sent;
    }));
    for (const [i, turn] of (wordsOnly ? wordTurns(c) : c.turns).entries()) {
      const photos = [];
      for (const [k, shot] of (turn.shots ?? []).entries()) {
        await show(standing(c.truth, shot));
        const [data, without] = await page.evaluate((s) => [window.shoot(s), window.shoot({ ...s, without: true })], shot);
        const file = `${base}-${i}-${k}`;
        writeFileSync(`${file}.jpg`, Buffer.from(data, 'base64'));
        photos.push({ data, file, kept: (kept += KEPT_EVERY), side: sideOf(shot), box: asDrawn ? null : await findPart(page, data, without) });
      }
      if (opt.silent) photos.reverse(); // the newest first, as in the app
      if (opt.shots) await ready('look', photos);
      let movement = null;
      if (turn.movement && !(opt.silent && turn.say)) { // one said with words is sent because of them
        const frames = [];
        for (const { at, shot } of framesOf(turn.movement)) {
          await show(standing(c.truth, shot));
          frames.push({ at, data: await page.evaluate((s) => window.shoot(s), shot) });
        }
        movement = { data: await movementPicture(page, frames), file: `${base}-${i}-movement`, unsaid: !turn.say, text: turn.say ? movementText(turn.say.slice(0, 60)) : UNSAID_MOVEMENT };
        writeFileSync(`${movement.file}.jpg`, Buffer.from(movement.data, 'base64'));
      }
      turns.push({ say: opt.silent ? undefined : turn.say, photos, movement });
    }
    if (opt.shots) return;

    // The same picture of the model that the app sends.
    const draw = sheetsOn(page);
    const sheet = () => draw(report, part);

    // From here on only Claude's model is built, so this times every rebuild of it.
    let rebuilds = { clock: 0, processor: 0 };
    const { build } = kernel;
    kernel.build = (...args) => {
      const start = now();
      try {
        return build(...args);
      } finally {
        rebuilds = plus(rebuilds, minus(now(), start));
      }
    };
    const secondsOf = (ms) => +(ms / 1000).toFixed(2);

    let part = emptyPart();
    let talk = [];
    let times = [];
    let lastAsk = '';
    let asks = [];
    let report = null;
    let sends = 0;
    const began = Date.now();
    let moved = []; // movements that no request has taken along yet
    let aside = 0; // milliseconds that only this check spends, not the app
    const checkers = opt.check ? checkModels : [opt.model];
    let [checkModel] = checkers;
    const send = async (task, pictures, photos, effort) => {
      const model = task === 'check' ? checkModel : opt.model;
      let unsaid = []; // as in the app these go last, after the model
      if (!['rough', 'repair'].includes(task)) { // a rough sketch has no joints
        const said = moved.filter((m) => !m.unsaid);
        unsaid = moved.filter((m) => m.unsaid);
        photos = photos.toSpliced(1, 0, ...said);
        pictures = pictures.toSpliced(1, 0, ...said.map((m) => m.text));
        moved = [];
      }
      const sent = await ready(task, photos);
      let images = sent.map((p) => p.data);
      pictures = pictures.map((text, k) => (sent[k]?.region ? `${text} Cut close around the part.` : text));
      if (WITH_SIDES.includes(task)) photos.forEach((p) => (p.asked = true));
      ask.warm({ model, effort, ...(opt.pieces && task === 'fill' && { ready: 5 }) }); // the app has some waiting, too
      await new Promise((ok) => setTimeout(ok, 3000));
      aside += 3000;
      if (task !== 'repair' && report && !report.empty) {
        images = [...images, await sheet()];
        pictures = [...pictures, modelText(part)];
        writeFileSync(`${base}${tag}-sheet-${sends}.jpg`, Buffer.from(images.at(-1), 'base64'));
      }
      images = [...images, ...(await ready(task, unsaid)).map((p) => p.data)];
      pictures = [...pictures, ...unsaid.map((m) => m.text)];
      const prompt = buildPrompt({ part, talk, pictures, report, task, lastAsk, asks: asks.slice(-8), units: c.units, real: !wordsOnly });
      const t0 = Date.now();
      let first = 0;
      let shapeAt = 0; // when there was first something to see
      const errors = [];
      const joints = new Map();
      const reader = lineReader((line) => {
        const res = applySent(part, line, joints);
        if (res.kind === 'error') errors.push(res.text);
        if (res.kind === 'feature') shapeAt ||= Date.now() - t0;
        if (res.kind === 'ask') asks.push((lastAsk = res.text));
        if (res.kind === 'say') talk.push({ who: 'claude', text: res.text });
        if (res.kind === 'empty') for (const n of res.numbers) if (photos[n - 1]) photos[n - 1].named = null; // it does not show the part
        if (res.kind === 'seen') {
          for (const { picture, ...shows } of res.pictures) {
            const photo = photos[picture - 1]; // the MODEL picture has none
            if (!photo || (photo.named?.sure && !shows.sure)) continue; // as in the app, a doubt does not undo what was sure
            const { region } = sent[picture - 1];
            if (region && shows.boxes) shows.boxes = Object.fromEntries(Object.entries(shows.boxes).map(([name, box]) => [name, inWhole(box, region)])); // it saw the cut, and the photo is whole
            photo.named = { ...(photo.named?.boxes && { boxes: photo.named.boxes }), ...shows }; // the boxes may be left out the second time
          }
        }
        if (res.kind === 'stop') console.log('   STOP', res.text);
      });
      const raw = await ask({
        prompt, images, effort, model,
        onText: (text) => {
          first ||= Date.now() - t0;
          reader.push(text);
        },
      });
      reader.push(raw, true);
      settleSent(part, joints);
      const took = (Date.now() - t0) / 1000;
      times.push(`${task} ${(first / 1000).toFixed(0)}/${(shapeAt / 1000).toFixed(0)}/${took.toFixed(0)}s`);
      talk.forEach((t) => delete t.fresh);
      writeFileSync(`${base}${tag}-reply-${sends++}-${task}.txt`, `${raw}\n`);
      const earlier = rebuilds;
      report = kernel.build(part, { fine: true });
      const rebuilt = minus(rebuilds, earlier);
      report.problems.push(...errors.map((text) => ({ id: null, level: 'error', text })));
      console.log(`${c.name} ${run}${tag} ${task}: first words ${(first / 1000).toFixed(1)}s, first shape ${(shapeAt / 1000).toFixed(1)}s, all ${took.toFixed(1)}s on the clock, rebuilt in ${secondsOf(rebuilt.processor)}s of processor time (${secondsOf(rebuilt.clock)}s on the clock), ${part.features.length} steps, asks "${lastAsk}"${report.problems.length ? ` PROBLEMS ${JSON.stringify(report.problems)}` : ''}`);
      if (task !== 'repair' && report.problems.some((p) => p.level === 'error')) await send('repair', [], [], effort);
      return took;
    };
    const pct = (x) => +(x * 100).toFixed(1);
    const truth = { part: c.truth, out: truthOut };
    const withBodies = (out) => ({ ...out, body: kernel.body().clone(), bodies: kernel.bodies() });
    const shape = () => {
      if (report.empty) return { size: 0, shape: 0, form: 0, asLeft: { shape: 0 }, posed: { part, out: { ...report, bodies: [] } } };
      const scores = posedScore(truth, { part, out: withBodies(report) }, (copy) => withBodies(build(copy, { fine: true })));
      if (scores.posed.part !== part) build(part, { fine: true }); // the kernel goes on with the model as it was left
      return scores;
    };
    const score = async () => {
      writeFileSync(`${base}${tag}.json`, JSON.stringify(part, null, 1));
      await enter('scoring');
      const scores = shape();
      await enter('modelling');
      return scores;
    };
    let meshed = new Set();
    // A score as it stands in `column`, noted with the solids that were read off the mesh for it.
    const scored = (column, scores, name = 'shape') => {
      if (scores.fromMesh?.[name].length) meshed.add(`${column} (${scores.fromMesh[name].join(', ')})`);
      return pct(scores[name]);
    };

    // Gives the columns that --pieces adds.
    const byPiece = async (photos) => {
      const t0 = Date.now();
      const before = scored('shape before pieces', await score());
      aside += Date.now() - t0;
      const own = await makePieces({
        shots: () => photos.toReversed().filter((p) => p.named !== null).map((p) => ({ data: p.data, seen: p.named })), // the newest comes first in a turn
        now: () => ({ part, report }),
        land: (made) => ({ part, report } = made),
        ask: (request) => ask({ ...request, model: opt.model }),
        promptFor: (task, pics, piece) => buildPrompt({ part, talk, pictures: pics.map((p) => p.text), report, task, asks: asks.slice(-8), units: c.units, piece, real: !wordsOnly }),
        sheet: asDrawn ? (...model) => draw(...model) : Object.assign((...model) => draw(...model), { cut: draw.cut, bright: async (data) => (await readyPicture(page, { data })).data }),
        kernel,
        effort: opt.effort,
        keepReply: (task, id, { raw }) => writeFileSync(`${base}-reply-${sends++}-${task}-${id}.txt`, `${raw}\n`),
      });
      if (!own) return { 'pieces remade': 'fewer than two', 'pieces made (s)': '-', 'shape before pieces': '-', 'shape after pieces': '-' };
      const seconds = +((Date.now() - began - aside) / 1000).toFixed(1);
      report = kernel.build(part, { fine: true }); // the last one built may be a version that was not kept
      console.log(`${c.name} ${run} pieces: all done after ${seconds}s${own.unchanged.map((text) => `\n   kept as it was, ${text}`).join('')}`);
      return { 'pieces remade': `${own.all - own.unchanged.length} of ${own.all} made`, 'pieces made (s)': seconds, 'shape before pieces': before, 'shape after pieces': scored('shape after pieces', await score()) };
    };

    // As in the app, the new model stays when no answer comes.
    const judge = async ({ pictures, images }) => {
      const t0 = Date.now();
      let first = 0;
      const raw = await ask({ prompt: buildPrompt({ part, pictures, task: 'judge' }), images, effort: 'low', model: opt.model, onText: () => (first ||= Date.now() - t0) }).catch((err) => {
        console.log(`   the judge did not answer: ${err.message}`);
        return '';
      });
      times.push(`judge ${(first / 1000).toFixed(0)}/0/${((Date.now() - t0) / 1000).toFixed(0)}s`);
      writeFileSync(`${base}${tag}-reply-${sends++}-judge.txt`, `${raw}\n`);
      return raw;
    };

    let pieceColumns = {};
    for (const [i, turn] of turns.entries()) {
      if (turn.movement) moved.push(turn.movement);
      if (turn.say) talk.push({ who: 'person', text: turn.say, fresh: true });
      const pics = opt.silent
        ? newSides(turns.slice(0, i + 1))
        : turn.photos.map((photo, k) => ({ photo, text: k ? 'Another view from the last few seconds.' : turn.say ? 'The camera as they spoke.' : 'The camera now.' }));
      const names = pics.map((p) => p.text);
      const shots = pics.map((p) => p.photo);
      // As in the app: words are acted on at once with one picture, and what
      // the pictures show is worked in straight after.
      if (turn.say) await send(part.features.length ? 'words' : 'rough', names.slice(0, 1), shots.slice(0, 1), opt.effort);
      if (!turn.say || turn.photos.length > 1 || turn === turns[0] || moved.length) await send(turn === turns[0] ? 'fill' : 'look', names, shots, opt.effort);
      if (opt.pieces && turn === turns[0]) pieceColumns = await byPiece(turn.photos);
      turn.shape = scored('shape by turn', await score());
    }
    const before = await score();
    const row = { case: c.name, run, ...givenFor(c), 'shape by turn': turns.map((t) => t.shape).join(' > '), shape: scored('shape', before), form: pct(before.form), ...(c.truth.joints.length && { 'as posed': scored('as posed', before.asLeft) }), ...pieceColumns };
    const photos = turns.flatMap((t) => t.photos);
    const start = { part, report, talk, times, lastAsk, asks, meshed, rebuilds, sends, photos: photos.map(({ named, asked }) => ({ named, asked })) };
    for (checkModel of checkers) {
      if (checkers.length > 1) { // each from its own copy, so that nothing of one check reaches the next
        await enter('modelling');
        tag = `-${checkModel}`;
        ({ report, lastAsk, rebuilds, sends } = start);
        [part, talk, times, asks, meshed] = [clone(start.part), structuredClone(start.talk), [...start.times], [...start.asks], new Set(start.meshed)];
        photos.forEach((p, i) => Object.assign(p, start.photos[i]));
      }
      let after = before;
      const columns = {};
      if (opt.check) {
        const sent = checkPictures(turns, { model: !report.empty });
        // Built without the clock running, as only the check needs them. Unlike `report` they leave out lines that could not be used, as in the app.
        const version = async () => {
          const built = build(part, { fine: true });
          return { part: clone(part), report: built, sheet: built.empty ? null : await draw(built, part) };
        };
        const earlier = await version();
        const took = await send('check', sent.map((p) => p.text), sent.map((p) => p.photo), opt.check);
        const decision = await afterCheck({
          before: earlier,
          after: await version(),
          photos: turns.flatMap((t) => t.photos.toReversed()).filter((p) => p.named !== null).map((p) => ({ data: p.data, seen: p.named })), // the newest comes first in a turn
          ask: async ({ pictures, images }) => {
            const real = await ready('judge', images.map((data) => photos.find((p) => p.data === data)).filter(Boolean)); // they come before the two drawings
            return judge({
              pictures: pictures.map((text, k) => (real[k]?.region ? `${text} Cut close around the part.` : text)),
              images: images.map((data, k) => real[k]?.data ?? data),
            });
          },
        });
        if (decision !== KEPT) {
          part = earlier.part;
          lastAsk = ''; // it was about the model that is gone
          report = kernel.build(part, { fine: true });
        }
        console.log(`${c.name} ${run}${tag} after the check: ${decision}`);
        after = await score();
        Object.assign(columns, { 'check by': checkModel, 'check (s)': +took.toFixed(1), 'sides sent': sent.map((p) => p.side).join(', ') || '-', 'after the check': decision, 'shape checked': scored('shape checked', after), 'form checked': pct(after.form), ...(c.truth.joints.length && { 'checked as posed': scored('checked as posed', after.asLeft) }) });
      }
      await enter('scoring');
      const { part: posedPart, out: posed } = after.posed;
      const outlines = report.empty ? { side: 0, front: 0, above: 0 } : outlineScores(truthOut, turnMesh(posed, after.turn));
      for (const [from, score] of Object.entries(outlines)) columns[`outline ${from}`] = pct(score);
      const clear = photos.filter((p) => p.asked && p.side);
      const dims = (b) => [0, 1, 2].map((k) => +(b[1][k] - b[0][k]).toFixed(1)).sort((x, y) => x - y).join(' x ');
      if (c.truth.features.some((f) => f.group)) {
        const found = pieceScore(truthOut, posed, after.poses?.());
        const list = (scores) => scores.map((s) => `${s.group || 'fixed'} ${pct(s.score)}`).join(', ') || '-';
        Object.assign(columns, { pieces: list(found.pieces), moves: list(found.moves), limits: limitsText(c.truth, part, found.moves), axis: axisText(found.moves) });
        for (const p of found.pieces) if (p.fromMesh.length) meshed.add(`piece ${p.group || 'fixed'} (${p.fromMesh.join(', ')})`);
        const ties = tieScore(c.truth, posedPart, found);
        if (ties !== null) columns.ties = pct(ties);
      }
      Object.assign(columns, {
        'sides right': `${clear.filter((p) => p.named?.side === p.side).length}/${clear.length}`,
        size: scored('size', after, 'size'),
        'scored from mesh': [...meshed].join(', ') || '-',
        openings: `${report.empty ? 0 : throughHoles(posed)}/${throughHoles(truthOut)}`,
        faces: `${report.empty ? 0 : kernel.body().faces.length}/${truthOut.body.faces.length}`,
        truth: dims(truthOut.box),
        model: report.empty ? '-' : dims(posed.box),
        guesses: Object.values(part.params).filter((p) => p.source === 'guess').length,
        'answers (clock)': times.join(', '),
        'rebuilds (processor s)': secondsOf(rebuilds.processor),
        'rebuilds (clock s)': secondsOf(rebuilds.clock),
        asks: lastAsk,
      });
      if (!report.empty) writeFileSync(`${base}${tag}-final.jpg`, Buffer.from(await sheet(), 'base64'));
      for (const [name, value] of Object.entries(columns)) row[tag && name !== 'truth' ? `${name} (${checkModel})` : name] = value;
    }
    writeFileSync(`${base}.row.json`, JSON.stringify(row));
  } finally {
    await browser.close();
    server.close();
    ask.close();
  }
}
