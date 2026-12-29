// Which of the last frames of the camera show a movement, and how they are laid out in one picture.
// Plain logic with no DOM. A frame holds `at`, its time in ms, and `sig`, its signature from the camera.

export const MOST = 6;
const DIFFERENT = 12; // average change of the quarter of the cells that changed most; a part held steady stays below, as with DETAIL in camera.js

// How different two frames look. A small lid changes only a few cells, so the quiet rest does not count.
function change({ sig: a }, { sig: b }) {
  const cells = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) cells[i] = Math.abs(a[i] - b[i]);
  cells.sort();
  const quiet = a.length - Math.ceil(a.length / 4);
  let sum = 0;
  for (let i = quiet; i < a.length; i++) sum += cells[i];
  return sum / (a.length - quiet);
}
const differ = (a, b) => change(a, b) >= DIFFERENT;

// The frames from the last one before the movement to the first one after it, or null when nothing moved.
// Compared with the ends and not one with the next, so that a slow movement counts too.
function moving(frames) {
  const first = frames.findIndex((f) => differ(f, frames[0]));
  if (first < 0) return null;
  const start = frames.findLastIndex((f, i) => i < first && differ(f, frames[first]));
  const last = frames.findLastIndex((f) => differ(f, frames.at(-1)));
  // Settled halfway back, the last frame can look like all the others: then it ends where it had gone furthest.
  const furthest = () => {
    const far = frames.map((f) => change(f, frames[0]));
    return far.indexOf(Math.max(...far));
  };
  const end = last < 0 ? furthest() : frames.findIndex((f, i) => i > last && differ(f, frames[last]));
  return frames.slice(start, Math.max(first, end) + 1);
}

// Up to 6 frames of the movement, in order, from where it starts to where it ends. They are spread by
// how much changed, and each looks different from the one before it. Null when nothing moved.
export function pickMovement(frames) {
  const all = moving(frames);
  if (!all) return null;
  const poses = [all[0]];
  for (const f of all) if (differ(f, poses.at(-1))) poses.push(f);
  const end = all.at(-1);
  if (differ(end, poses.at(-1))) poses.push(end);
  else if (differ(end, poses.at(-2))) poses[poses.length - 1] = end;
  if (poses.length <= MOST) return poses;

  const way = [0]; // how much had changed by each pose
  for (let i = 1; i < poses.length; i++) way.push(way[i - 1] + change(poses[i - 1], poses[i]));
  const last = poses.length - 1;
  const chosen = [0];
  for (let k = 1; k < MOST - 1; k++) {
    const off = (i) => Math.abs(way[i] - (way[last] * k) / (MOST - 1));
    // Something that goes round looks the same again after each turn.
    const fits = (i) => differ(poses[i], poses[chosen.at(-1)]) && (k < MOST - 2 || differ(poses[i], poses[last]));
    const open = [...poses.keys()].filter((i) => i > chosen.at(-1) && i <= last - (MOST - 1 - k) && fits(i));
    if (open.length) chosen.push(open.reduce((a, b) => (off(b) < off(a) ? b : a)));
  }
  return [...chosen, last].map((i) => poses[i]);
}

// Where each picture goes, as [column, row], from left to right in at most two rows.
export function inRows(count) {
  const columns = count > MOST / 2 ? Math.ceil(count / 2) : count;
  return Array.from({ length: count }, (_, i) => [i % columns, Math.floor(i / columns)]);
}

// What stands above each picture: its number and its time from the first one.
export const captions = (frames) => frames.map((f, i) => `${i + 1}  ${((f.at - frames[0].at) / 1000).toFixed(1)} s`);

// What Claude is told about the picture. `quote` is what was said with the movement.
export const movementText = (quote) => `A MOVEMENT picture, for "${quote}": the frames of one movement in order, from left to right and then the row below, each under its number and its time from the first one.`;
