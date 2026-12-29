// Which tests a change can break. A file counts as used where another one names it,
// so an import, a page's script, a server started by a test and a note that a test reads all count.
// What a note itself names does not: it runs nothing.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const CODE = /\.(m?js|html|css|json)$/;
const NOTE = /\.(md|txt)$/;
const FOLDERS = ['.', 'src', 'scripts', 'test'];

export function readProject(root = '.') {
  const files = FOLDERS.flatMap((dir) => readdirSync(path.join(root, dir)).filter((f) => CODE.test(f) || NOTE.test(f)).map((f) => path.posix.join(dir, f)));
  return new Map(files.filter((f) => !f.startsWith('package')).map((f) => [f, NOTE.test(f) ? '' : readFileSync(path.join(root, f), 'utf8')]));
}

const opensBrowser = (text) => /['"](playwright|puppeteer)/.test(text);
const withoutComments = (text) => text.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');

/** For every file, the ones it names. Tests don't count: one that mentions another doesn't run it. */
function mentions(project) {
  const known = Map.groupBy([...project.keys()].filter((f) => !f.endsWith('.test.js')), (f) => path.posix.basename(f));
  const named = (text) => new Set(withoutComments(text).match(/[\w-]+(\.[\w-]+)*\.(m?js|html|css|json|md|txt)\b/g));
  return new Map([...project].map(([f, text]) => [f, [...named(text)].flatMap((name) => known.get(name) ?? [])]));
}

function usedBy(start, links) {
  const seen = new Set([start]);
  for (const file of seen) for (const other of links.get(file)) seen.add(other);
  return seen;
}

/** The quick test files to run for these changed files. All of them where it isn't clear what a change touches. */
export function affected(changed, project) {
  const links = mentions(project);
  const tests = [...project.keys()].filter((f) => f.endsWith('.test.js')).map((test) => ({ test, uses: usedBy(test, links) }));
  const quick = tests.filter(({ test, uses }) => ![test, ...uses].some((f) => f.startsWith('test/') && opensBrowser(project.get(f))));
  const all = quick.map(({ test }) => test);
  if (!changed.length || changed.some((f) => !NOTE.test(f) && !tests.some(({ uses }) => uses.has(f)))) return all;
  return quick.filter(({ uses }) => changed.some((f) => uses.has(f))).map(({ test }) => test);
}
