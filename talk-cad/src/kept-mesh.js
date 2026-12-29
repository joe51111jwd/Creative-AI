// Keeps the finished mesh of the last part in this browser, so that the part shows at once when it is opened again.
// Nothing is uploaded. Where the browser has no room or no such storage, it is simply not kept.

const NAME = 'talk-cad-mesh';
const VERSION = 1; // one more whenever viewer.show() needs other fields: what was kept before is then dropped
const MESHES = 'meshes';
const LAST = 'last';
const REST = 3000; // ms without a new model before it is written, as a detailed one takes many megabytes
const FIELDS = ['box', 'groups', 'springs', 'vertices', 'normals', 'triangles', 'lines'];

const done = (request) => new Promise((ok, fail) => {
  request.onsuccess = () => ok(request.result);
  request.onerror = () => fail(request.error);
});

async function open() {
  const request = indexedDB.open(NAME, VERSION);
  request.onupgradeneeded = () => {
    const base = request.result;
    if (base.objectStoreNames.contains(MESHES)) base.deleteObjectStore(MESHES);
    base.createObjectStore(MESHES);
  };
  return done(request);
}

/** All that decides the shape: the steps, the sizes, and where the pieces stand. */
export const shapeOf = (part) => JSON.stringify([part.features, part.params, part.joints ?? [], part.ties ?? []]);

// `now` gives the mesh on show as build() of the engine returned it and the `shape` of its part, or null when that is not to be kept.
export function createKeptMesh(now) {
  let opened = null;
  let timer = 0;
  let written = null; // the shape this page wrote last
  const store = async (mode) => (await (opened ??= open())).transaction(MESHES, mode).objectStore(MESHES);

  async function write() {
    const meshes = await store('readwrite');
    const kept = now();
    if (!kept || kept.shape === written) return;
    await done(meshes.put({ shape: kept.shape, mesh: Object.fromEntries(FIELDS.map((k) => [k, kept.mesh[k]])) }, LAST));
    written = kept.shape;
  }

  return {
    // To be called whenever another model shows.
    changed() {
      clearTimeout(timer);
      timer = setTimeout(() => write().catch(() => {}), REST);
    },
    // The mesh of exactly that shape, or null.
    async read(shape) {
      try {
        const kept = await done((await store('readonly')).get(LAST));
        return kept?.shape === shape ? kept.mesh : null;
      } catch {
        return null;
      }
    },
  };
}
