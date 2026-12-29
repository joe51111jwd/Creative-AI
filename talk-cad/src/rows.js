// How pieces are laid out side by side on the bed of a printer. Plain logic with no DOM and no kernel.

export const PIECE_GAP = 5; // mm between the pieces in a file that has them side by side

// Where each { width, depth } goes when they are laid out in rows, as the [x, y] of its corner nearest [0, 0]: the deepest
// first, in rows no wider than the side of a square with the area of them all, or than the widest, with `gap` between any two.
export function inRows(sizes, gap) {
  const area = sizes.reduce((sum, { width, depth }) => sum + (width + gap) * (depth + gap), 0);
  const full = Math.max(Math.sqrt(area), ...sizes.map((s) => s.width));
  const places = [];
  let [x, y, next] = [0, 0, 0];
  for (const i of sizes.map((_, k) => k).sort((a, b) => sizes[b].depth - sizes[a].depth)) {
    const { width, depth } = sizes[i];
    if (x + width > full) [x, y] = [0, next];
    places[i] = [x, y];
    x += width + gap;
    next = Math.max(next, y + depth + gap);
  }
  return places;
}

// The [width, depth] that all of them need together when they are laid out like that.
export function roomInRows(sizes) {
  const places = inRows(sizes, PIECE_GAP);
  return ['width', 'depth'].map((side, k) => Math.max(...sizes.map((size, i) => places[i][k] + size[side])));
}
