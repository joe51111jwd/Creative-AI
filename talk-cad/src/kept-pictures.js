// Keeps the pictures of the part in this browser, so that they outlast a reload.
// Nothing is uploaded. Where the browser has no room or no such storage, they are simply not kept.

const NAME = 'talk-cad';
const PICTURES = 'pictures';
const EVERY = 1000; // ms, the shortest from one write to the next
export const FIELDS = ['id', 'blob', 'close', 'sig', 'at', 'box', 'sharp', 'width', 'height', 'sent', 'added', 'seen', 'kept'];

const result = (request) => new Promise((ok, fail) => {
  request.onsuccess = () => ok(request.result);
  request.onerror = () => fail(request.error);
});
const written = (change) => new Promise((ok, fail) => {
  change.oncomplete = ok;
  change.onabort = () => fail(change.error);
});

async function open() {
  const request = indexedDB.open(NAME, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(PICTURES, { keyPath: ['mark', 'id'] });
  return result(request);
}

// `now` gives the pictures as they are, and the mark of the part they belong to.
export function createKeptPictures(now) {
  let opened = null;
  let timer = 0;
  let writing = Promise.resolve();
  let storedMark = null; // null until something was read or written
  let stored = new Map(); // id -> the picture in the store, and what was known of it then
  const db = () => (opened ??= open());
  const noted = (views) => new Map(views.map((v) => [v.id, { shot: v, sent: v.sent, seen: v.seen }]));

  // Only what changed is written, as each picture can be a megabyte.
  async function write() {
    const base = await db();
    const { mark, views } = now();
    const other = mark !== storedMark;
    const had = other ? new Map() : stored;
    const next = noted(views);
    const changed = views.filter((v) => {
      const was = had.get(v.id);
      return was?.shot !== v || was.sent !== v.sent || was.seen !== v.seen;
    });
    const gone = [...had.keys()].filter((id) => !next.has(id));
    if (!other && !changed.length && !gone.length) return;
    const change = base.transaction(PICTURES, 'readwrite');
    const pictures = change.objectStore(PICTURES);
    if (other) pictures.clear();
    for (const id of gone) pictures.delete([mark, id]);
    for (const v of changed) pictures.put({ mark, ...Object.fromEntries(FIELDS.map((k) => [k, v[k]])) });
    await written(change);
    storedMark = mark;
    stored = next;
  }

  return {
    // To be called whenever a picture, or what is known of it, may have changed.
    changed() {
      timer ||= setTimeout(() => {
        timer = 0;
        writing = writing.then(write).catch(() => {});
      }, EVERY);
    },
    // The pictures of that part, oldest side first. A better picture has a new id but keeps its side's place.
    async read(mark) {
      try {
        const pictures = (await db()).transaction(PICTURES).objectStore(PICTURES);
        const found = await result(pictures.getAll(IDBKeyRange.bound([mark], [mark, []])));
        const shots = found.map(({ mark: _, ...shot }) => shot).sort((a, b) => a.kept - b.kept || a.id - b.id);
        if (shots.length && storedMark === null) {
          storedMark = mark;
          stored = noted(shots);
        }
        return shots;
      } catch {
        return [];
      }
    },
  };
}
