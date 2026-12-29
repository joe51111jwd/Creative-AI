// Bodies that Claude made hollow though no picture and no word shows their inside.
import { OF_AN_INSIDE } from './prompt.js';

// Things that are hollow by their name. "In case" and "in that case" are no case.
const HOLLOW_THING = /\b(shells?|tubes?|tubing|pipes?|hoses?|box|boxes|(?<!\b(?:in|that|this|any) )cases?|casing|housings?|enclosures?|containers?|cups?|mugs?|bowls?|bottles?|jars?|vases?|pots?|buckets?|trays?|drawers?|sleeves?)\b/i;
const speaksOfInside = (text) => OF_AN_INSIDE.test(text) || HOLLOW_THING.test(text);

const LEFT_SOLID = /^it was left solid|^"hollow" was left out/;
const isHollow = (f, problems) => !f.off && Boolean(f.hollow) && !problems.some((p) => p.id === f.id && (p.level === 'error' || LEFT_SOLID.test(p.text)));

// The steps that were really built hollow on a guess. `seen` is what each kept picture shows, `said` what the person said.
export function hollowGuesses({ part, report, seen, said = [] }) {
  if (!report || seen.some((s) => s?.side === 'inside' || s?.open) || said.some(speaksOfInside)) return [];
  return part.features.filter((f) => isHollow(f, report.problems ?? []));
}

export const hollowQuestion = (name) => `I made the ${name} hollow without seeing inside. Is it hollow, or solid?`;
