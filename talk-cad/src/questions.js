// Which of the sentences that wait for an answer go to Claude together. Many small questions side by side are
// answered much sooner than one big one, so only what makes no sense apart shares a question.
import { answersYesNo, onlyFiller, plainWords } from './model.js';

const JOIN = 5000; // the same as in app.js: how soon the next phrase must be heard to belong to the one before
const MOST = 3; // sentences in a question
const MOST_WITH_HALVES = 5; // the same, when it would otherwise end in half a sentence

const oneOf = (list) => `(?:${list.join('|')})`;
const BE = ['is', 'are', 'was', 'were', 'be', 'should'];

// No sentence ends in one of these.
const NEVER_LAST = new RegExp(`(?:^| )${oneOf(['an?', 'the', 'my', 'your', 'our', 'their', 'its', 'and', 'or', 'but', 'if', 'because', 'than', 'i', 'we', 'they',
  "(?:it|that|there|here|what|where)'s", "i'm", "(?:we|you|they)'re", "(?:i|we|you|it|they)'(?:ll|d)"])}$`);
// Nor in these, unless they ask or tell what, where or how something is: "show me where the lid is", "what is it for".
const SELDOM_LAST = new RegExp(`(?:^| )${oneOf([...BE, 'of', 'with', 'from', 'to', 'for', 'at', 'into', 'between', 'about'])}$`);
const TURNED_ROUND = new RegExp(`(?:^| )(?:what|which|who|where|how)(?:'s)? (?:.+ )?(?:it|this|that|these|those|they|you|we|i|(?:the|an?|my|your|our|their) .+) ${oneOf([...BE, '(?:.+ )?(?:with|from|to|for|at|about)', '(?:.+ )?(?:made|out) of'])}$`);

// What people say ahead of anything, also of a new subject: "and then the bottle needs a cap".
const OPENING = /^(?:(?:and|but|so|then|also|well|oh|okay|ok|um|uh|yeah|no|actually|maybe|just|now|i think|i guess|i mean|you know) )+/;
const UNIT = '(?:mm|cm|m|millimet(?:er|re)s?|centimet(?:er|re)s?|met(?:er|re)s?|inch(?:es)?|degrees?|percent)';
const NUMBER = '(?:[\\d.,/½¼¾⅛⅜⅝⅞]+(?: \\d+/\\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|half an?|a quarter|a couple of|a few)';
// No sentence starts with one of these.
const NEVER_FIRST = new RegExp(`^(?:of(?! course)|than|or|because|which (?:is|are|has|have|goes|go)|whose|with|until|except|so that|${UNIT}|(?:about |around )?${NUMBER} ?(?:${UNIT}|feet|foot|by|x)|(?:wide|long|deep|high|tall|thick|across|apart)(?= (?:and|at|by|from|on|in)(?: |$)|$))(?: |$)`);
// These start the end of a sentence, "on the left side", or a new one: "on the left side there's a button".
const PLACE = /^(?:in|on|at|from|to|into|by|for|as|under|over|above|below|behind|between|near|next to|along|around|inside|outside|through) /;
const CLAUSE = /(?:^| )(?:\S+'(?:s|re|m|ll|d|ve)|is|are|was|were|has|have|had|needs?|should|must|can|could|will|would|goes|go|comes?|sits?|i|we|you|they|there|make|put|add|give|want|move|remove|cut|use|let|turn|drill|keep|show|try|do|does|looks?)(?: |$)/;

// "It's 12 mm wide", "they go all the way through", "make it rounder", "that should be thicker". "That's a bottle" shows something new.
const SAME_THING = /^(?:\S+ )?(?:it|its|it's|it'll|they|they're|them|their)(?: |$)|^that(?:'s| is| one| has| goes| should| needs)(?! (?:an?|the|my|our) )(?: |$)/;

const plain = (text) => plainWords(text).replace(/[^\p{L}\p{N}"']+$/u, '');

function isCutOff(text) {
  const said = plain(text);
  return NEVER_LAST.test(said) || (SELDOM_LAST.test(said) && !TURNED_ROUND.test(said));
}

function startsInside(text) {
  const said = plain(text).replace(OPENING, '');
  return NEVER_FIRST.test(said) || (PLACE.test(said) && !CLAUSE.test(said));
}

const isSpoken = (t) => t.at !== undefined;

// With another step clicked, "it" is another thing.
const goesOn = (last, next) => SAME_THING.test(plain(next.text).replace(OPENING, '')) && (!next.clicked || next.clicked === last.clicked);

/**
 * The waiting sentences in groups, in the order they were said. Each group is one question.
 * A remark like "okay" goes with the sentence before it, or with the first one when nothing came before. Only remarks
 * make no question at all, but "yeah" is a sentence when it answers the question in `asked`.
 */
export function questionsFrom(waiting, asked = '') {
  const groups = [];
  let early = []; // remarks ahead of the first sentence
  let last = null; // the sentence before
  let heardAt = 0; // when that was said, or a remark after it
  let size = 0; // sentences in the last group, without the remarks
  for (const t of waiting) {
    if (isSpoken(t) && onlyFiller(t.text) && !answersYesNo(t.text, asked)) {
      (groups.at(-1) ?? early).push(t);
      heardAt = t.at;
      continue;
    }
    const near = last && isSpoken(last) && isSpoken(t) && t.at - heardAt <= JOIN;
    const halves = near && (isCutOff(last.text) || startsInside(t.text));
    if (halves ? size < MOST_WITH_HALVES : near && size < MOST && goesOn(last, t)) {
      groups.at(-1).push(t);
      size++;
    } else {
      groups.push([...early, t]);
      early = [];
      size = 1;
    }
    last = t;
    heardAt = t.at;
  }
  return groups;
}
