// Tells whether the pieces fit on a 3D printer, and whether the model fits in a box or a cube.
// Plain logic with no DOM and no kernel: the boxes around the pieces come from the engine.
import { MM, groupMeant, inUnit, isBody, isNameIn, isShortName, isWhole, onlyBought, readSizes, withoutAfter } from './model.js';

const USUAL_PRINTER = [220, 220, 250]; // mm
const SMALLEST_BED = 40; // mm: no printer is smaller, and none is this many inches wide, so "220 by 220" is in mm on any page
const SLACK = 0.05; // mm that a side may be over, as measured boxes are not exact
const NAMED = 5; // more pieces than this are too much to listen to

const ASKS_FIT = [
  /^(?:will|would|does|do|can|could) (?<piece>.+?) (?:still )?fit (?<place>.+)$/,
  /^(?:is|are) (?<piece>.+?) going to fit (?<place>.+)$/,
  /^(?:is|are) (?<piece>.+?) small enough (?:for|to (?:fit|print)) (?<place>.+)$/,
  /^(?:is|are) (?<piece>.+?) (?<over>too (?:big|large|long)) (?:for|to (?:fit|print)) (?<place>.+)$/,
];
const EACH_PIECE = /^(?:they|(?:(?:all|each) (?:of )?)?(?:the|its) pieces|(?:each|every) piece)$/;
const ALL_OF_IT = /^(?:it all|all of it|everything)$/;

// Where it has to fit, with every size as "#".
const DIMS = '#(?: by #){0,2}';
const PRINTER = "(?:(?:3d )?printer(?:'?s)?(?: bed)?|(?:3d )?print(?:ing)? bed|(?:build|print) (?:plate|volume|area))";
const ON = '(?:(?:on|onto|in|into|inside|within) )?(?:(?:an?|the|my|our) )?';
const IN = '(?:(?:in|into|inside|within) )?(?:(?:an?|my|our) )?'; // "the box" is mostly a piece
const OF = '(?:(?:of|with|that is|measuring) )?';
const PLACES = [
  ['printer', `${ON}(?<noun>${PRINTER})`],
  ['printer', `${ON}${DIMS} (?:square )?(?:${PRINTER}|bed)`],
  ['printer', `${ON}(?:${PRINTER}|bed) ${OF}${DIMS}`],
  ['printer', `${ON}${PRINTER} with an? (?:${DIMS} (?:${PRINTER}|bed)|(?:${PRINTER}|bed) of ${DIMS})`],
  ['cube', `${IN}(?:${DIMS} cube|cube ${OF}${DIMS})`],
  ['box', `${IN}(?:${DIMS} box|box ${OF}${DIMS})`],
  ['box', `(?:in|into|inside|within) ${DIMS}`],
].map(([kind, place]) => [kind, new RegExp(`^${place}$`)]);

// The room that such words give: { kind, sides, given }, with three `sides` in mm and how many of them were `given`, or null.
// A number without a unit has that of the last one, or else `unit`, the one on screen.
function roomIn(place, part, unit) {
  const { words, sizes } = readSizes(place.replace(/(\d)\s*[x×]\s*(?=\.?\d)/g, '$1 by '));
  if (sizes.some((size) => size.unit === 'deg')) return null;
  const shape = words.map((word, i) => (sizes.some(({ from }) => from === i) ? '#' : sizes.some(({ from, to }) => from < i && i < to) ? null : word)).filter(Boolean).join(' ');
  const [kind, noun] = PLACES.map(([name, pattern]) => [name, pattern.exec(shape)]).filter(([, m]) => m).map(([name, m]) => [name, m.groups?.noun])[0] ?? [];
  if (!kind) return null;
  if (!sizes.length) return isNameIn(noun.replace(/'?s\b/, ''), part) ? null : { kind, sides: USUAL_PRINTER, given: 0 };
  const said = sizes.at(-1).unit;
  const sides = sizes.map(({ value, unit: own }) => value * MM[own ?? said ?? (kind === 'printer' && value >= SMALLEST_BED ? 'mm' : unit)]);
  const given = sides.length;
  if (kind === 'printer') {
    if (Math.min(...sides) < SMALLEST_BED) return null;
    const [wide, deep = wide, high = Math.min(wide, deep)] = sides;
    return { kind, sides: [wide, deep, high], given };
  }
  if (Math.min(...sides) <= 0) return null;
  if (kind === 'cube' && given === 1) return { kind, sides: [sides[0], sides[0], sides[0]], given };
  return given === 3 ? { kind: 'box', sides, given } : null;
}

// What a whole sentence in plain words such as "will it fit on my printer" or "does the lid fit in a 200 mm cube" asks:
// { name, group, room, over }, with name and group both null for the whole part, and `over` when it asks whether it is too big.
// Null for anything else, such as "does the lid fit in the base", and for a piece that is not there or, on a printer, one that is bought.
export function fitsAsked(plain, part, unit = 'mm') {
  const { piece, place, over } = ASKS_FIT.map((pattern) => pattern.exec(withoutAfter(plain))?.groups).find(Boolean) ?? {};
  const room = place ? roomIn(place, part, unit) : null;
  if (!room || piece === 'this') return null; // "this" may be what they hold
  const asked = { name: null, group: null, room, over: Boolean(over) };
  if (EACH_PIECE.test(piece)) return room.kind === 'printer' ? asked : null; // in a box they may be meant one by one or together
  if (ALL_OF_IT.test(piece) || isWhole(piece, part) || isShortName(piece, part)) return asked;
  const name = piece.replace(/^(?:the|that|my) /, '');
  const group = name === piece ? null : groupMeant(name, part);
  if (group === null || (room.kind === 'printer' && onlyBought(shownIn(group, part), part))) return null;
  return { ...asked, name, group };
}

const shownIn = (group, part) => part.features.filter((f) => (f.group ?? '') === group && !f.off);

// What has to be measured for fitsAsked(), as [{ name, group }]: for a printer each piece that is not bought, as those are printed apart.
// The group is null for the box around the whole model, and the name is null for what goes by "it".
export function toFit({ name, group, room }, part) {
  if (group !== null || room.kind !== 'printer') return [{ name, group }];
  const groups = [...new Set(part.features.filter((f) => !f.off && (isBody(f) || f.type === 'spring')).map((f) => f.group ?? ''))];
  return groups.filter((one) => !onlyBought(shownIn(one, part), part))
    .map((one) => ({ name: groups.length > 1 ? one.replaceAll('_', ' ').toLowerCase().replace(/^the /, '') || 'fixed body' : null, group: one }));
}

const longestFirst = (sides) => sides.toSorted((a, b) => b - a);
const fitsIn = (sides, room) => longestFirst(sides).every((side, k) => side <= longestFirst(room)[k] + SLACK);
const listed = (all) => new Intl.ListFormat('en-GB').format(all);

// "220 by 220 by 250 mm"
function inOne(sides, unit) {
  const all = sides.map((side) => inUnit(side, unit));
  return all.map((side, i) => (i < all.length - 1 ? side.replace(/ [a-z]+$/, '') : side)).join(' by ');
}

function roomSaid({ kind, sides, given }, unit) {
  if (kind === 'cube') return `in a cube of ${inUnit(sides[0], unit)}`;
  if (kind === 'box') return `in a box of ${inOne(sides, unit)}`;
  if (!given) return `on a usual printer of ${inOne(sides, unit)}`;
  return given === 3 ? `on a printer of ${inOne(sides, unit)}` : `on a bed of ${inOne(sides.slice(0, 2), unit)}`;
}

function assumedIn({ kind, sides, given }, unit) {
  if (kind !== 'printer' || given === 3) return '';
  return given ? ` I assumed that it prints ${inUnit(sides[2], unit)} high.` : ' I assumed that size.';
}

// "it is 300 by 40 by 20 mm, 80 mm too long". With the longest side along the longest of the room, and so on, the least is over.
function tooBig(sides, room, unit) {
  const [own, most] = [sides, room].map(longestFirst);
  const over = own.flatMap((side, k) => (side > most[k] + SLACK ? [`${inUnit(side - most[k], unit)} too ${['long', 'wide', 'high'][k]}`] : []));
  return `${inOne(own, unit)}, ${listed(over)}`;
}

// The answer to fitsAsked(), with what toFit() gives and the `box` measured around each, null when that could not be done:
// "No, the arm does not fit on a bed of 220 by 220 mm: it is 300 by 40 by 20 mm, 80 mm too long."
export function fitsSaid({ room, over }, pieces, unit) {
  if (!pieces.length) return 'Nothing in it is printed, so it needs no printer.';
  const the = ({ name }) => (name === null ? 'it' : `the ${name}`);
  const measured = pieces.filter(({ box }) => box).map((piece) => ({ ...piece, sides: piece.box[1].map((v, k) => v - piece.box[0][k]) }));
  const [where, assumed] = [roomSaid(room, unit), assumedIn(room, unit)];
  const big = measured.filter(({ sides }) => !fitsIn(sides, room.sides));
  const no = over ? 'Yes' : 'No';
  if (big.length === 1) return `${no}, ${the(big[0])} does not fit ${where}: it is ${tooBig(big[0].sides, room.sides, unit)}.${assumed}`;
  if (big.length) {
    const each = big.slice(0, NAMED).map((piece) => ` The ${piece.name} is ${tooBig(piece.sides, room.sides, unit)}.`);
    const more = big.length - each.length;
    return `${no}, ${big.length} pieces do not fit ${where}.${each.join('')}${more ? ` ${more} more ${more > 1 ? 'are' : 'is'} too big.` : ''}${assumed}`;
  }
  const missing = pieces.filter(({ box }) => !box);
  if (missing.length) return `${listed(missing.map(the)).replace(/^./, (c) => c.toUpperCase())} could not be measured.`;
  const [x, y, high] = room.sides;
  const turned = room.kind === 'printer' ? measured.filter(({ sides }) => sides[2] > high + SLACK || !fitsIn(sides.slice(0, 2), [x, y])) : [];
  const turn = turned.length ? ` Turn ${turned.length > NAMED ? `${turned.length} of them` : listed(turned.map(the))} another way up for that.` : '';
  return `${over ? 'No' : 'Yes'}, ${pieces.length > 1 ? 'each piece fits' : `${the(pieces[0])} fits`} ${where}.${turn}${assumed}`;
}
