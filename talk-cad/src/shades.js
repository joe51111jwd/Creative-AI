// The colour of each piece, the same wherever it is shown or named. Plain data
// with no DOM and no three.js, for the kernel, the page and the tests alike.

// The first is for the fixed body alone. None is near the orange that marks cut material in viewer.js.
export const SHADES = [
  { name: 'grey', color: '#cfd6dc' },
  { name: 'blue', color: '#8fb8f0' },
  { name: 'green', color: '#94d3a2' },
  { name: 'pink', color: '#f0a0c8' },
  { name: 'teal', color: '#7fd4d4' },
  { name: 'purple', color: '#bd9ff0' },
  { name: 'lime', color: '#c3e07a' },
];

// The shade of each group of a part, with '' for the fixed body. Hidden steps count too, so
// that hiding one changes no colour.
export function shadesOf({ features }) {
  const [fixed, ...others] = SHADES;
  const groups = new Set(features.map((f) => f.group).filter(Boolean));
  return new Map([['', fixed], ...[...groups].map((group, i) => [group, others[i % others.length]])]);
}
