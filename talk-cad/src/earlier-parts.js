// Keeps the parts someone finished in this browser, newest first, for when their undo steps are gone.
// Each is what openProject() takes, with its name and the time it was left, and without its pictures.

import { jointsNamed, plainWords, stepsNamed } from './model.js';

export const MOST = 10;

const GO_ON = '(?:go on|carry on|continue|keep going)';
const ASKS_LAST = new RegExp('^(?:(?:open (?:my|the) (?:last|previous|earlier)|go back to (?:my|the) (?:last|previous)) part'
  + `|(?:open|continue|${GO_ON} (?:with|working on)) (?:my|the) (?:last|previous|earlier) (?:part|model|one)`
  + `|(?:${GO_ON}(?: from| with)?|pick up(?: from)?) where (?:i|we) left off)$`);
const ASKS_NAMED = /^(?:open|go back to) the (.+?)(?: again)?$/;

const ASKS_LIST = /^(?:(?:show(?: me)?|list|open) (?:all )?(?:of )?(?:my|the) ((?:earlier|older|old|previous) (?:part|model)s)|list (?:all )?(?:of )?my (parts)|what (?:(?:parts|models) )?(?:did i make|have i made) (?:before|earlier))$/;

const spoken = (name) => name.replace(/[-_\s]+/g, ' ').trim();
// "Open the lid" is about the part on screen when that has a lid. The name of that whole part may be an earlier one's too.
const isOnPart = (name, part) => stepsNamed(name, part).length > 0 || jointsNamed(name, { ...part, name: '' }).length > 0 || (part.joints ?? []).some((j) => spoken(j.id).toLowerCase() === name);
// A name as it is left in plain words, which have lost their capitals, their full stops and an "again" at the end.
const inPlain = (name) => spoken(plainWords(`open the ${name.trim().replace(/^the /i, '')}`)).slice('open the '.length);

// Whether a whole sentence in plain words asks for the part before this one, without its name.
export const asksLast = (words, part) => ASKS_LAST.test(words) && !isOnPart(words.replace(/^.* (?=\S+ (?:part|model|one)$)/, ''), part);

// Whether such a sentence means that part only when nothing else is said: in "make the first hole 4 mm and go on with the last one" it is a hole.
export const asksLastAlone = (words) => ASKS_LAST.test(words) && /(?: one| left off)$/.test(words);

// Whether a whole sentence in plain words asks which parts there are to go back to. A step named "old part" is on the part on screen.
export function asksList(words, part) {
  const asked = ASKS_LIST.exec(words);
  const name = asked?.[1] ?? asked?.[2];
  return Boolean(asked) && !(name && [name, name.slice(0, -1)].some((one) => isOnPart(one, part)));
}

// The entry of `list`, newest first, that a whole sentence in plain words asks to open, or null. `part` is the one on screen.
export function earlierAsked(words, list, part) {
  if (asksLast(words, part)) return list[0] ?? null;
  const [, said] = ASKS_NAMED.exec(words) ?? [];
  if (!said || isOnPart(spoken(said), part)) return null;
  return list.find(({ name }) => name && inPlain(name) === spoken(said)) ?? null;
}

// `store` reads and writes one value by its key, and `set` says whether there was room for it.
// `asText` gives what makes two parts the same one.
export function createEarlierParts(store, key, asText = JSON.stringify) {
  const list = () => {
    const kept = store.get(key);
    return Array.isArray(kept) ? kept : [];
  };
  return {
    list,
    // Those that are not the same as this one, which may be listed too after an undo.
    besides: (part) => list().filter((p) => asText(p.part) !== asText(part)),
    // False when there is no room for even this one, and then those there were stay.
    add(entry) {
      const same = asText(entry.part);
      const parts = [entry, ...list().filter((p) => asText(p.part) !== same)].slice(0, MOST);
      while (parts.length && !store.set(key, parts)) parts.pop();
      return parts.length > 0;
    },
    remove(time) {
      store.set(key, list().filter((p) => p.time !== time));
    },
    // Back to its place by its time. False when there is no room, and then the others stay as they are.
    putBack(entry) {
      const parts = list();
      const same = asText(entry.part);
      if (parts.some((p) => asText(p.part) === same)) return true; // left once more since then
      if (parts.length >= MOST) return false;
      return store.set(key, [...parts, entry].sort((a, b) => b.time - a.time));
    },
    // Drops the oldest, one at a time, until `write` works. When it never does, they all stay.
    makeRoom(write) {
      const parts = list();
      for (let left = parts.length - 1; left >= 0; left--) {
        store.set(key, parts.slice(0, left));
        if (write()) return true;
      }
      if (parts.length) store.set(key, parts);
      return false;
    },
  };
}
