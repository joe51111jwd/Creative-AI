// Makes a practice set out of a recording: the best picture of each side, and an answer file to fill in by hand.
//   node scripts/practice-from.mjs <recording folder> <name>
// The set is the new folder practice-<name> beside the recording, with whole/<side>.jpg and answer.json.
// The recording is only read, and a folder that is already there is left alone. Makes no Claude calls.
// RECORDINGS.md has the steps before and after, outline-score.mjs the format of the answer.
import { constants, copyFileSync, existsSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readEvents } from './summary.mjs';

const MOST = 10; // pictures in a set

/** The places of an answer file that are still empty. A set with any of them is not ready to be scored. */
export function toFillIn(answer) {
  const { outlines, parts } = answer;
  return [
    ...(outlines && (!Object.keys(outlines).length || Object.values(outlines).some((points) => !points?.length)) ? ['outlines'] : []),
    ...(Array.isArray(parts) && !parts.length ? ['parts'] : []), // without `parts` at all, only the shape is scored
  ];
}

// The kept pictures with what Claude saw in them: { file, box, side, open, sure, sharp }.
function namedViews(events, folder) {
  const views = new Map();
  for (const e of events) {
    if (e.type === 'view' && e.file) {
      // As in the app: a better picture of a side takes over what was seen in the one it replaces.
      views.set(e.view, { seen: views.get(e.replaces)?.seen, t: e.t, box: e.box, file: path.join('views', path.basename(e.file)) });
      views.delete(e.replaces);
    }
    const view = e.type === 'seen' && views.get(e.view);
    if (view && (e.sure || !view.seen?.sure)) view.seen = e;
  }
  // How sharp a kept picture is was not noted, but it was for the stills, two in each second.
  const stills = events.filter((e) => e.type === 'still');
  const sharpAt = (t) => stills.reduce((best, s) => (Math.abs(s.taken - t) < Math.abs((best?.taken ?? Infinity) - t) ? s : best), null)?.sharp ?? 0;
  return [...views.values()]
    .filter((v) => v.seen && existsSync(path.join(folder, v.file)))
    .map(({ seen, t, box, file }) => ({ file, box, side: seen.side, open: Boolean(seen.open), sure: Boolean(seen.sure), sharp: sharpAt(t) }));
}

/** The best picture of each side, closed and open. When there are too many, a side with no other picture goes first. */
export function pickSides(views, most = MOST) {
  const better = (a, b) => b.sure - a.sure || b.sharp - a.sharp;
  const best = [...Map.groupBy(views, (v) => `${v.side}${v.open ? '_open' : ''}`)].map(([name, same]) => ({ name, ...same.toSorted(better)[0] }));
  const extra = (v) => best.some((o) => o !== v && o.side === v.side && (better(o, v) || o.open - v.open) < 0);
  return best.toSorted((a, b) => extra(a) - extra(b) || better(a, b)).slice(0, most);
}

/** Makes the set, and gives its folder and pictures. */
export async function practiceFrom(recording, name) {
  if (!/^[\p{L}\p{N}][\p{L}\p{N}_-]*$/u.test(name)) throw new Error(`"${name}" can't be the name of a set. Use letters, digits, - and _`);
  const folder = path.resolve(recording);
  const set = path.join(path.dirname(folder), `practice-${name}`);
  if (existsSync(set)) throw new Error(`${set} is already there and was left as it is. Choose another name`);
  const events = await readEvents(folder);
  if (!events.length) throw new Error(`${folder} is not a recording: it has no events`);
  const picked = pickSides(namedViews(events, folder));
  if (!picked.length) throw new Error('Claude named no side in any kept picture of this recording. Only recordings made while building live have that, and none from before the app noted it');

  mkdirSync(set);
  mkdirSync(path.join(set, 'whole'));
  const pictures = picked.map(({ name: side, file, box, sure }) => ({ file: `whole/${side}.jpg`, from: file, sure, ...(box && { box }) }));
  for (const { file, from } of pictures) copyFileSync(path.join(folder, from), path.join(set, file), constants.COPYFILE_EXCL);
  const answer = { what: '', recording: path.basename(folder), pictures, tilt_deg: 0, outlines: {}, width_over_length: {}, parts: [] };
  writeFileSync(path.join(set, 'answer.json'), `${JSON.stringify(answer, null, 2)}\n`, { flag: 'wx' });
  return { set, pictures };
}

const describe = ({ set, pictures }) => `Made ${set} with ${pictures.length} pictures:
${pictures.map(({ file, from, sure }) => `  ${file} from ${from}${sure ? '' : ', but Claude was not sure of the side: look at it'}`).join('\n')}

Still to fill in by hand, in answer.json:
  what               what the thing is, and which picture you traced
  outlines           each piece as [x, y] points in the pixels of one picture, seen from the side and at rest
  tilt_deg           how far it slopes down to the right in that picture
  width_over_length  the width of each piece, divided by the length of the whole outline
  parts              what a good model has, such as { "label": "hollow lid", "hollow": true }
The top of scripts/outline-score.mjs explains them. Until the outlines and parts are in, the set is not ready to be scored.
The set is private: never commit or upload it.`;

async function main() {
  const [recording, name, ...rest] = process.argv.slice(2);
  if (!name || rest.length) throw new Error('Usage: node scripts/practice-from.mjs <recording folder> <name>');
  console.log(describe(await practiceFrom(recording, name)));
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
