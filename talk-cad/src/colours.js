// Tells whether a sentence only wants another colour, such as "make it red" or "paint the lid blue". The app has none to set.

import { isNameIn, stepsNamed } from './model.js';

export const NO_COLOURS = 'I cannot set colours. The shades only tell the pieces apart. For a print, the colour comes from the filament.';

const NAMES = 'red|orange|yellow|green|blue|purple|violet|pink|brown|black|white|gr[ea]y|gold|silver|beige|turquoise|teal|cyan|magenta|navy';
const ONE = `(?:(?:light|dark|bright|pale|deep) )?(?:${NAMES})`;
const COLOUR = `${ONE}(?:(?: and)? ${ONE})*`; // also "navy blue" and "black and white"
const WORD = 'colou?r';
const WHAT = '(?:(?:all of )?(?:it|this|that|them|these|those)(?: all)?|everything|(?:the|this|that|these|those|my|its) (?<name>.+?))';
const AS = `(?:(?:in )?${COLOUR}|(?:in )?an? (?:${COLOUR}|different|another|new|other) ${WORD}|another ${WORD})`;

const START = /^(?:(?:can|could|may) (?:i|we)|(?:i|we) (?:want|need|would like) to|(?:i'd|we'd) like to) /;
const WISHES = [
  `(?:change|set|make) (?:the|its) ${WORD}(?: of ${WHAT})?(?: (?:(?:in)?to )?${COLOUR})?`, // first, as "colour of the lid" is no name
  `(?:make|paint|${WORD}|turn) ${WHAT} (?:look )?${AS}`,
  `(?:change|set|turn) ${WHAT} (?:in)?to ${COLOUR}`,
  `give ${WHAT} ${AS}`,
  `(?:(?:i|we) (?:want|would like)|(?:i'd|we'd) like) ${WHAT} (?:to be )?${AS}`,
  `(?:can|could) ${WHAT} be ${AS}`,
  `${WHAT} (?:should|must|has to|needs to) be ${AS}`,
].map((wish) => new RegExp(`^${wish}$`));

// In "make the lid thicker, red" more is wanted than a colour, so a longer name has to be on the part.
const PLAIN_NAME = new RegExp(`^(?:(?:whole|entire|${COLOUR}) )?[\\w'-]+$`);
const isName = (name, part) => PLAIN_NAME.test(name) || stepsNamed(name, part).length > 0;

// The words for a colour in a sentence, each in both spellings.
const COLOUR_WORDS = new RegExp(`\\b(?:${NAMES}|${WORD})\\b`, 'g');
const spellings = (word) => (/^gr/.test(word) ? ['grey', 'gray'] : /^col/.test(word) ? ['colour', 'color'] : [word]);

// With a "red button" or a "colour wheel" on the part, those words may mean that.
function isOnPart(word, part) {
  const sizes = Object.entries(part.params ?? {}).map(([id, { label }]) => ({ id, label }));
  return isNameIn(word, { name: part.name, features: [...part.features, ...sizes, ...(part.joints ?? [])] });
}

/** Whether these plain words are a wish for a colour and nothing else, or null. */
export function colourAsked(words, part) {
  const said = words.replace(START, '');
  const wish = WISHES.map((pattern) => pattern.exec(said)).find(Boolean);
  if (!wish) return null;
  const { name } = wish.groups;
  if (name && !name.split(/ and the /).every((one) => isName(one, part))) return null;
  return said.match(COLOUR_WORDS).flatMap(spellings).some((word) => isOnPart(word, part)) ? null : true;
}
